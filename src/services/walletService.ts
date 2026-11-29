import { supabase, auth } from '../lib/supabase';

/**
 * 1 moeda de presente de efeito = R$ 0,01 (1 centavo).
 * Ex.: "Uau" (100 moedas) = R$ 1,00 · "Leão Alado" (50.000 moedas) = R$ 500,00.
 * Para mudar a cotação, altere só esta constante.
 */
export const COIN_VALUE_CENTS = 1;

export const coinsToCents = (coins: number) => Math.round(coins * COIN_VALUE_CENTS);

export const formatCents = (cents: number): string =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export class InsufficientFundsError extends Error {
  balanceCents: number;
  requiredCents: number;
  constructor(balanceCents: number, requiredCents: number) {
    super('Saldo insuficiente');
    this.name = 'InsufficientFundsError';
    this.balanceCents = balanceCents;
    this.requiredCents = requiredCents;
  }
}

export type WalletTransaction = {
  id: string;
  type: 'deposit' | 'spend' | 'refund' | 'earned' | 'withdrawal';
  amountCents: number; // assinado
  balanceAfterCents: number;
  description: string;
  createdAt: number;
};

function isInsufficient(err: { message?: string } | null | undefined) {
  return !!err?.message && err.message.includes('INSUFFICIENT_FUNDS');
}

function friendlyError(message?: string): string {
  if (!message) return 'Não foi possível concluir a operação.';
  if (message.includes('NOT_AUTHENTICATED')) return 'Faça login para continuar.';
  if (message.includes('INVALID_AMOUNT')) return 'Valor inválido.';
  if (message.includes('ORDER_NOT_PAYABLE')) return 'Este pedido não pode mais ser pago.';
  if (message.includes('wallet_') && message.includes('does not exist')) {
    return 'Carteira ainda não está ativada no servidor (rode a migration da carteira).';
  }
  return message;
}

export const walletService = {
  /** Saldo atual em centavos (0 se não tiver nada depositado). */
  async getBalanceCents(): Promise<number> {
    if (!auth.currentUser) return 0;
    const { data, error } = await supabase.rpc('wallet_balance');
    if (error) throw new Error(friendlyError(error.message));
    return Number(data ?? 0);
  },

  /**
   * Desconta do saldo depositado. Se o saldo não cobrir o valor, lança InsufficientFundsError
   * (nada é cobrado). Retorna o novo saldo em centavos.
   */
  async spend(params: {
    amountCents: number;
    description: string;
    refType?: string;
    refId?: string;
  }): Promise<number> {
    if (!auth.currentUser) throw new Error('Faça login para continuar.');
    const { data, error } = await supabase.rpc('wallet_spend', {
      p_amount_cents: params.amountCents,
      p_description: params.description,
      p_ref_type: params.refType ?? null,
      p_ref_id: params.refId ?? null,
    });
    if (error) {
      if (isInsufficient(error)) {
        const balance = await this.getBalanceCents().catch(() => 0);
        throw new InsufficientFundsError(balance, params.amountCents);
      }
      throw new Error(friendlyError(error.message));
    }
    return Number(data ?? 0);
  },

  /** Paga um pedido de presente real com o saldo. */
  async payRealGiftOrder(orderId: string, priceCents: number): Promise<number> {
    const { data, error } = await supabase.rpc('wallet_pay_real_gift', { p_order_id: orderId });
    if (error) {
      if (isInsufficient(error)) {
        const balance = await this.getBalanceCents().catch(() => 0);
        throw new InsufficientFundsError(balance, priceCents);
      }
      throw new Error(friendlyError(error.message));
    }
    return Number(data ?? 0);
  },

  /** Avisa quando o extrato do usuário muda (depósito confirmado, saque recusado etc.). */
  subscribeChanges(onChange: () => void): () => void {
    const user = auth.currentUser;
    if (!user) return () => {};
    const channel = supabase
      .channel(`wallet_tx_${user.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'wallet_transactions', filter: `user_id=eq.${user.uid}` },
        () => onChange()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  },

  async listTransactions(limit = 50): Promise<WalletTransaction[]> {
    const user = auth.currentUser;
    if (!user) return [];
    const { data, error } = await supabase
      .from('wallet_transactions')
      .select('*')
      .eq('user_id', user.uid)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(friendlyError(error.message));
    return (data || []).map((r: any) => ({
      id: r.id,
      type: r.type,
      amountCents: Number(r.amount_cents),
      balanceAfterCents: Number(r.balance_after_cents),
      description: r.description ?? '',
      createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
    }));
  },
};
