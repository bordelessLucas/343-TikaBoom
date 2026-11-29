import { supabase, auth } from '../lib/supabase';
import {
  buildPixPayload,
  detectCardBrand,
  onlyDigits,
  type CardBrand,
} from '../lib/brPayments';

/**
 * Depósitos (Pix e cartão).
 *
 * Hoje roda em MODO DEMO: o gateway abaixo (`demoGateway`) simula a cobrança e o servidor só
 * aceita isso enquanto `app_settings.payment_mode = 'demo'`.
 *
 * Para integrar o gateway próprio:
 *  1) crie uma Edge Function que cria a cobrança no gateway e insere em `wallet_deposits`
 *     (service_role), devolvendo `{ id, pixCode, pixExpiresAt }`;
 *  2) implemente `PaymentGateway` chamando essa função e troque `gateway` no fim do bloco;
 *  3) no webhook de pagamento aprovado, chame `wallet_confirm_deposit(id, ref)` (service_role);
 *  4) `update app_settings set value = 'live' where key = 'payment_mode'`.
 * A UI (Deposit.tsx) não muda: ela só fala com `paymentService`.
 */

export const DEPOSIT_MIN_CENTS = 500; // R$ 5,00
export const DEPOSIT_MAX_CENTS = 500_000; // R$ 5.000,00
export const DEPOSIT_PRESETS_CENTS = [1000, 2500, 5000, 10000];

/** Cartão final 0002 simula pagamento recusado no modo demo. */
export const DEMO_DECLINED_LAST4 = '0002';

export type PaymentMode = 'demo' | 'live';
export type DepositMethod = 'pix' | 'card';
export type DepositStatus = 'pending' | 'paid' | 'failed' | 'expired';

export type Deposit = {
  id: string;
  amountCents: number;
  method: DepositMethod;
  status: DepositStatus;
  pixCode: string | null;
  pixExpiresAt: number | null;
  cardBrand: CardBrand | null;
  cardLast4: string | null;
  failureReason: string | null;
  createdAt: number;
};

export type CardPayInput = {
  number: string;
  holder: string;
  expiry: string;
  cvv: string;
};

export class PaymentError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'PaymentError';
    this.code = code;
  }
}

export function paymentErrorMessage(message?: string): { code: string; message: string } {
  const m = message ?? '';
  if (m.includes('NOT_AUTHENTICATED')) return { code: 'AUTH', message: 'Faça login para continuar.' };
  if (m.includes('INVALID_AMOUNT'))
    return { code: 'AMOUNT', message: 'Valor fora do limite permitido para depósito.' };
  if (m.includes('USE_GATEWAY') || m.includes('DEMO_DISABLED'))
    return { code: 'MODE', message: 'Este meio de pagamento não está disponível agora.' };
  if (m.includes('DEPOSIT_NOT_FOUND')) return { code: 'NOT_FOUND', message: 'Depósito não encontrado.' };
  if (/does not exist|schema cache|Could not find the function/i.test(m))
    return {
      code: 'SETUP',
      message: 'Pagamentos ainda não foram ativados no servidor (rode a migration de pagamentos).',
    };
  if (/network|fetch|timeout/i.test(m))
    return { code: 'NETWORK', message: 'Sem conexão. Verifique a internet e tente de novo.' };
  return { code: 'UNKNOWN', message: m || 'Não foi possível concluir a operação.' };
}

function fail(error: { message?: string }): never {
  const { code, message } = paymentErrorMessage(error.message);
  throw new PaymentError(code, message);
}

function mapDeposit(r: any): Deposit {
  return {
    id: r.id,
    amountCents: Number(r.amount_cents),
    method: r.method,
    status: r.status,
    pixCode: r.pix_code ?? null,
    pixExpiresAt: r.pix_expires_at ? new Date(r.pix_expires_at).getTime() : null,
    cardBrand: (r.card_brand as CardBrand) ?? null,
    cardLast4: r.card_last4 ?? null,
    failureReason: r.failure_reason ?? null,
    createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
  };
}

/* ------------------------------ Gateway (abstração) ------------------------------ */

interface PaymentGateway {
  createPixCharge(amountCents: number): Promise<Deposit>;
  chargeCard(amountCents: number, card: CardPayInput): Promise<Deposit>;
  /** Só existe no modo demo: simula o cliente pagando o Pix no app do banco. */
  simulatePixPaid?(depositId: string): Promise<Deposit>;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Chave Pix fictícia do modo demo (formato válido, mas não pertence a ninguém).
const DEMO_PIX_KEY = '00000000-0000-4000-8000-00000000d3a0';

async function fetchDeposit(id: string): Promise<Deposit> {
  const { data, error } = await supabase.from('wallet_deposits').select('*').eq('id', id).single();
  if (error) fail(error);
  return mapDeposit(data);
}

const demoGateway: PaymentGateway = {
  async createPixCharge(amountCents) {
    // o BR Code é gerado aqui só na demonstração; com gateway real ele vem da cobrança do gateway
    const txid = `TKB${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const pixCode = buildPixPayload({
      key: DEMO_PIX_KEY,
      merchantName: 'TikaBoom Demo',
      merchantCity: 'Sao Paulo',
      amountCents,
      txid,
    });
    const { data, error } = await supabase.rpc('wallet_create_deposit', {
      p_amount_cents: amountCents,
      p_method: 'pix',
      p_pix_code: pixCode,
    });
    if (error) fail(error);
    return mapDeposit(data);
  },

  async chargeCard(amountCents, card) {
    const digits = onlyDigits(card.number);
    const brand = detectCardBrand(digits);
    const last4 = digits.slice(-4);

    const { data, error } = await supabase.rpc('wallet_create_deposit', {
      p_amount_cents: amountCents,
      p_method: 'card',
      p_card_brand: brand,
      p_card_last4: last4,
    });
    if (error) fail(error);
    const created = mapDeposit(data);

    await sleep(1400); // dá tempo da animação "processando" parecer real
    const approve = last4 !== DEMO_DECLINED_LAST4;
    const { error: settleError } = await supabase.rpc('wallet_demo_settle_deposit', {
      p_deposit_id: created.id,
      p_approve: approve,
      p_reason: approve ? null : 'O banco emissor recusou a transação',
    });
    if (settleError) fail(settleError);
    return fetchDeposit(created.id);
  },

  async simulatePixPaid(depositId) {
    await sleep(900);
    const { error } = await supabase.rpc('wallet_demo_settle_deposit', {
      p_deposit_id: depositId,
      p_approve: true,
    });
    if (error) fail(error);
    return fetchDeposit(depositId);
  },
};

// Troque aqui pela implementação do gateway real quando ela existir.
const gateway: PaymentGateway = demoGateway;

/* ---------------------------------- Serviço ---------------------------------- */

let channelSeq = 0;

export const paymentService = {
  async getMode(): Promise<PaymentMode> {
    const { data, error } = await supabase.rpc('payment_mode');
    if (error) return 'demo';
    return data === 'live' ? 'live' : 'demo';
  },

  createPixCharge(amountCents: number) {
    this.assertAmount(amountCents);
    return gateway.createPixCharge(amountCents);
  },

  payWithCard(amountCents: number, card: CardPayInput) {
    this.assertAmount(amountCents);
    return gateway.chargeCard(amountCents, card);
  },

  /** Disponível apenas no modo demo. */
  simulatePixPaid(depositId: string) {
    if (!gateway.simulatePixPaid) {
      throw new PaymentError('MODE', 'A simulação só existe no modo demonstração.');
    }
    return gateway.simulatePixPaid(depositId);
  },

  get canSimulate() {
    return !!gateway.simulatePixPaid;
  },

  getDeposit: fetchDeposit,

  assertAmount(amountCents: number) {
    if (!auth.currentUser) throw new PaymentError('AUTH', 'Faça login para continuar.');
    if (amountCents < DEPOSIT_MIN_CENTS || amountCents > DEPOSIT_MAX_CENTS) {
      throw new PaymentError('AMOUNT', 'Valor fora do limite permitido para depósito.');
    }
  },

  /** Notifica quando o depósito muda de status (ex.: webhook do gateway confirmou o Pix). */
  subscribeDeposit(id: string, onChange: (d: Deposit) => void): () => void {
    channelSeq += 1;
    const channel = supabase
      .channel(`deposit_${id}_${channelSeq}_${Date.now()}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'wallet_deposits', filter: `id=eq.${id}` },
        (payload) => onChange(mapDeposit(payload.new))
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  },
};
