import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, auth } from '../lib/supabase';
import { giftProfileService } from './giftProfileService';
import { walletService, InsufficientFundsError } from './walletService';
import type { RealGiftItem } from '../lib/realGiftCatalog';

export type RealGiftStatus =
  | 'pending_payment'
  | 'paid'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type RealGiftOrder = {
  id: string;
  senderId: string;
  recipientId: string;
  liveId?: string;
  itemId: string;
  itemName: string;
  category: string;
  priceCents: number;
  size?: string;
  message?: string;
  status: RealGiftStatus;
  createdAt: number;
};

export type RealGiftRecipient = {
  id: string;
  name: string;
  username: string;
  photoURL?: string;
  /** preenchido quando o presente é enviado a partir de uma live */
  liveId?: string;
};

const RECIPIENT_KEY = '@tikaboom_real_gift_recipient';
const PENDING_LIVE_FX_KEY = '@tikaboom_real_gift_live_fx';

export type PendingLiveGiftEffect = {
  id: string;
  name: string;
  imageUri?: string;
  videoUri?: string;
  emoji?: string;
  swatch?: string;
  senderName?: string;
  targetName?: string;
  isRealGift: true;
};

export const STATUS_LABEL: Record<RealGiftStatus, string> = {
  pending_payment: 'Aguardando pagamento',
  paid: 'Pago',
  processing: 'Em preparo',
  shipped: 'Enviado',
  delivered: 'Entregue',
  cancelled: 'Cancelado',
};

function mapOrder(row: any): RealGiftOrder {
  return {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    liveId: row.live_id ?? undefined,
    itemId: row.item_id,
    itemName: row.item_name,
    category: row.category,
    priceCents: row.price_cents,
    size: row.size ?? undefined,
    message: row.message ?? undefined,
    status: row.status,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  };
}

function requireUser() {
  const user = auth.currentUser;
  if (!user) throw new Error('Faça login para continuar.');
  return user;
}

export const realGiftService = {
  /** Prepara a galeria: destinatário pré-selecionado (opcional) e tela de retorno */
  async setEntry(entry: {
    recipient?: RealGiftRecipient | null;
    backTo?: string;
    preferredItemId?: string | null;
  }): Promise<void> {
    await AsyncStorage.setItem(
      RECIPIENT_KEY,
      JSON.stringify({
        recipient: entry.recipient ?? null,
        backTo: entry.backTo ?? 'Settings',
        preferredItemId: entry.preferredItemId ?? null,
      })
    );
  },

  async consumeEntry(): Promise<{
    recipient: RealGiftRecipient | null;
    backTo: string;
    preferredItemId: string | null;
  }> {
    const raw = await AsyncStorage.getItem(RECIPIENT_KEY);
    await AsyncStorage.removeItem(RECIPIENT_KEY);
    if (!raw) return { recipient: null, backTo: 'Settings', preferredItemId: null };
    try {
      const parsed = JSON.parse(raw);
      return {
        recipient: parsed.recipient ?? null,
        backTo: parsed.backTo || 'Settings',
        preferredItemId: parsed.preferredItemId ?? null,
      };
    } catch {
      return { recipient: null, backTo: 'Settings', preferredItemId: null };
    }
  },

  /** Guarda o efeito para tocar ao voltar para a live */
  async queueLiveEffect(effect: PendingLiveGiftEffect): Promise<void> {
    await AsyncStorage.setItem(PENDING_LIVE_FX_KEY, JSON.stringify(effect));
  },

  async consumeLiveEffect(): Promise<PendingLiveGiftEffect | null> {
    const raw = await AsyncStorage.getItem(PENDING_LIVE_FX_KEY);
    await AsyncStorage.removeItem(PENDING_LIVE_FX_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PendingLiveGiftEffect;
    } catch {
      return null;
    }
  },

  async canReceive(recipientId: string): Promise<boolean> {
    return giftProfileService.acceptsRealGifts(recipientId);
  },

  async send(params: {
    item: RealGiftItem;
    recipient: RealGiftRecipient;
    size?: string;
    message?: string;
  }): Promise<RealGiftOrder> {
    const user = requireUser();
    if (params.recipient.id === user.uid) {
      throw new Error('Você não pode enviar presente para si mesmo.');
    }

    const accepts = await giftProfileService.acceptsRealGifts(params.recipient.id);
    if (!accepts) {
      throw new Error(
        `${params.recipient.name} ainda não ativou o recebimento de presentes reais.`
      );
    }

    // Saldo depositado: sem dinheiro suficiente, nada é criado nem cobrado
    const balance = await walletService.getBalanceCents();
    if (balance < params.item.priceCents) {
      throw new InsufficientFundsError(balance, params.item.priceCents);
    }

    const { data, error } = await supabase
      .from('real_gift_orders')
      .insert({
        sender_id: user.uid,
        recipient_id: params.recipient.id,
        live_id: params.recipient.liveId || null,
        item_id: params.item.id,
        item_name: params.item.name,
        category: params.item.category,
        price_cents: params.item.priceCents,
        size: params.size || null,
        message: params.message?.trim() || null,
        status: 'pending_payment',
      })
      .select('*')
      .single();

    if (error) {
      if (/ITEM_UNAVAILABLE/.test(error.message)) {
        throw new Error('Este presente não está mais disponível. Atualize a galeria e escolha outro.');
      }
      throw new Error(error.message);
    }
    const order = mapOrder(data);

    // Desconta do saldo e marca o pedido como pago (atômico no servidor)
    try {
      await walletService.payRealGiftOrder(order.id, order.priceCents);
    } catch (e) {
      // não deixa pedido "fantasma" sem pagamento
      await supabase
        .from('real_gift_orders')
        .update({ status: 'cancelled' })
        .eq('id', order.id)
        .eq('sender_id', user.uid)
        .eq('status', 'pending_payment');
      throw e;
    }
    return { ...order, status: 'paid' };
  },

  async listSent(): Promise<RealGiftOrder[]> {
    const user = requireUser();
    const { data, error } = await supabase
      .from('real_gift_orders')
      .select('*')
      .eq('sender_id', user.uid)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return (data || []).map(mapOrder);
  },

  async listReceived(): Promise<RealGiftOrder[]> {
    const user = requireUser();
    const { data, error } = await supabase
      .from('real_gift_orders')
      .select('*')
      .eq('recipient_id', user.uid)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return (data || []).map(mapOrder);
  },

  async cancel(orderId: string): Promise<void> {
    const user = requireUser();
    const { error } = await supabase
      .from('real_gift_orders')
      .update({ status: 'cancelled' })
      .eq('id', orderId)
      .eq('sender_id', user.uid)
      .eq('status', 'pending_payment');
    if (error) throw new Error(error.message);
  },
};
