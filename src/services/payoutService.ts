import { supabase, auth } from '../lib/supabase';
import { normalizePixKey, type PixKeyType } from '../lib/brPayments';

/** Conta de recebimento (Pix) e saques com aprovação do admin. */

export type PayoutAccount = {
  pixKeyType: PixKeyType;
  pixKey: string;
  holderName: string;
  holderDocument: string | null;
};

export type WithdrawalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type Withdrawal = {
  id: string;
  amountCents: number;
  status: WithdrawalStatus;
  pixKeyType: PixKeyType;
  pixKey: string;
  holderName: string;
  holderDocument: string | null;
  rejectReason: string | null;
  createdAt: number;
  reviewedAt: number | null;
};

export type AdminWithdrawal = Withdrawal & {
  userId: string;
  userName: string;
  username: string;
};

export class PayoutError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'PayoutError';
    this.code = code;
  }
}

export function payoutErrorMessage(message?: string): { code: string; message: string } {
  const m = message ?? '';
  const table: [string, string, string][] = [
    ['NOT_AUTHENTICATED', 'AUTH', 'Faça login para continuar.'],
    ['INVALID_AMOUNT', 'AMOUNT', 'Informe um valor válido para o saque.'],
    ['INSUFFICIENT_FUNDS', 'INSUFFICIENT', 'Saldo insuficiente para este saque.'],
    ['NO_PAYOUT_ACCOUNT', 'NO_ACCOUNT', 'Cadastre a conta Pix que vai receber o saque.'],
    ['TOO_MANY_PENDING', 'TOO_MANY', 'Você já tem 3 saques em análise. Aguarde a resposta antes de pedir outro.'],
    ['NOT_PENDING', 'NOT_PENDING', 'Este saque já foi respondido.'],
    ['WITHDRAWAL_NOT_FOUND', 'NOT_FOUND', 'Saque não encontrado.'],
    ['NOT_ADMIN', 'NOT_ADMIN', 'Apenas administradores podem fazer isso.'],
  ];
  for (const [needle, code, text] of table) {
    if (m.includes(needle)) return { code, message: text };
  }
  if (/does not exist|schema cache|Could not find the function/i.test(m)) {
    return {
      code: 'SETUP',
      message: 'Saques ainda não foram ativados no servidor (rode a migration de pagamentos).',
    };
  }
  if (/network|fetch|timeout/i.test(m)) {
    return { code: 'NETWORK', message: 'Sem conexão. Verifique a internet e tente de novo.' };
  }
  return { code: 'UNKNOWN', message: m || 'Não foi possível concluir a operação.' };
}

function fail(error: { message?: string }): never {
  const { code, message } = payoutErrorMessage(error.message);
  throw new PayoutError(code, message);
}

function mapWithdrawal(r: any): Withdrawal {
  return {
    id: r.id,
    amountCents: Number(r.amount_cents),
    status: r.status,
    pixKeyType: r.pix_key_type,
    pixKey: r.pix_key,
    holderName: r.holder_name,
    holderDocument: r.holder_document ?? null,
    rejectReason: r.reject_reason ?? null,
    createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
    reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).getTime() : null,
  };
}

let channelSeq = 0;

function subscribeTable(table: string, onChange: () => void): () => void {
  channelSeq += 1;
  const channel = supabase
    .channel(`payout_${table}_${channelSeq}_${Date.now()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange())
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

export const payoutService = {
  async getAccount(): Promise<PayoutAccount | null> {
    const user = auth.currentUser;
    if (!user) return null;
    const { data, error } = await supabase
      .from('payout_accounts')
      .select('*')
      .eq('user_id', user.uid)
      .maybeSingle();
    if (error) fail(error);
    if (!data) return null;
    return {
      pixKeyType: data.pix_key_type,
      pixKey: data.pix_key,
      holderName: data.holder_name,
      holderDocument: data.holder_document ?? null,
    };
  },

  async saveAccount(input: {
    pixKeyType: PixKeyType;
    pixKey: string;
    holderName: string;
    holderDocument?: string | null;
  }): Promise<void> {
    const user = auth.currentUser;
    if (!user) throw new PayoutError('AUTH', 'Faça login para continuar.');
    const { error } = await supabase.from('payout_accounts').upsert(
      {
        user_id: user.uid,
        pix_key_type: input.pixKeyType,
        pix_key: normalizePixKey(input.pixKeyType, input.pixKey),
        holder_name: input.holderName.trim(),
        holder_document: input.holderDocument ? input.holderDocument.replace(/\D/g, '') : null,
      },
      { onConflict: 'user_id' }
    );
    if (error) fail(error);
  },

  async removeAccount(): Promise<void> {
    const user = auth.currentUser;
    if (!user) return;
    const { error } = await supabase.from('payout_accounts').delete().eq('user_id', user.uid);
    if (error) fail(error);
  },

  /** Valida no servidor: só passa se o saldo cobrir o valor. O valor fica reservado até a decisão. */
  async requestWithdrawal(amountCents: number): Promise<Withdrawal> {
    const { data, error } = await supabase.rpc('wallet_request_withdrawal', {
      p_amount_cents: amountCents,
    });
    if (error) fail(error);
    return mapWithdrawal(data);
  },

  async cancelWithdrawal(id: string): Promise<Withdrawal> {
    const { data, error } = await supabase.rpc('wallet_cancel_withdrawal', { p_id: id });
    if (error) fail(error);
    return mapWithdrawal(data);
  },

  async listMine(limit = 30): Promise<Withdrawal[]> {
    const user = auth.currentUser;
    if (!user) return [];
    const { data, error } = await supabase
      .from('wallet_withdrawals')
      .select('*')
      .eq('user_id', user.uid)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) fail(error);
    return (data || []).map(mapWithdrawal);
  },

  subscribeMine(onChange: () => void) {
    return subscribeTable('wallet_withdrawals', onChange);
  },

  /* ----------------------------------- Admin ----------------------------------- */

  async adminList(status: WithdrawalStatus | null = null): Promise<AdminWithdrawal[]> {
    const { data, error } = await supabase.rpc('admin_list_withdrawals', { p_status: status });
    if (error) fail(error);
    return ((data as any[]) || []).map((r) => ({
      ...mapWithdrawal(r),
      userId: r.user_id,
      userName: r.user_name ?? r.username ?? 'Usuário',
      username: r.username ?? '',
    }));
  },

  async adminReview(id: string, approve: boolean, reason?: string): Promise<void> {
    const { error } = await supabase.rpc('admin_review_withdrawal', {
      p_id: id,
      p_approve: approve,
      p_reason: reason?.trim() || null,
    });
    if (error) fail(error);
  },
};
