import { supabase } from '../lib/supabase';
import { mapNotification } from '../lib/mappers';
import type { Notification } from '../types/models';

export type { Notification };

/** UUID v4 compatível com RN (Hermes nem sempre tem crypto.randomUUID). */
function newNotificationId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export const notificationsService = {
  async createNotification(
    notification: Omit<Notification, 'id' | 'createdAt'>,
    options: { sendPush?: boolean } = {}
  ): Promise<string> {
    try {
      const payload: Record<string, unknown> = {
        user_id: notification.userId,
        type: notification.type,
        actor_id: notification.actorId,
        actor_username: notification.actorUsername,
        read: notification.read || false,
      };

      if (notification.actorPhotoURL?.trim()) {
        payload.actor_photo_url = notification.actorPhotoURL;
      }
      if (notification.postId) payload.post_id = notification.postId;
      if (notification.postTitle) payload.post_title = notification.postTitle;
      if (notification.commentText) payload.comment_text = notification.commentText;
      if (notification.messageText) payload.message_text = notification.messageText;

      // Gera id no cliente: evita depender do RETURNING/SELECT após insert
      // (a notificação é do destinatário; o ator só passa no WITH CHECK de insert).
      const id = newNotificationId();
      payload.id = id;

      const { error } = await supabase.from('notifications').insert(payload);
      if (error) throw error;

      // A Edge Function busca os tokens do destinatário e envia ao Expo.
      // A falha de push não invalida a notificação já salva no aplicativo.
      if (options.sendPush !== false) {
        this.deliverPush(id).catch((pushError) =>
          console.warn('Push externo não enviado:', pushError)
        );
      }
      return id;
    } catch (error: any) {
      console.error('Erro ao criar notificação:', error);
      throw new Error(error.message || 'Erro ao criar notificação');
    }
  },

  async deliverPush(notificationId: string): Promise<void> {
    const { error } = await supabase.functions.invoke('send-push-notification', {
      body: { notificationId },
    });
    if (error) throw new Error(error.message || 'Não foi possível enviar o push externo.');
  },

  async getUserNotifications(userId: string, limitCount: number = 50): Promise<Notification[]> {
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limitCount);
      if (error) throw error;
      return (data || []).map(mapNotification);
    } catch (error: any) {
      console.error('Erro ao buscar notificações:', error?.message);
      return [];
    }
  },

  async markAsRead(notificationId: string): Promise<void> {
    const { error } = await supabase
      .from('notifications')
      .update({ read: true })
      .eq('id', notificationId);
    if (error) throw new Error(error.message || 'Erro ao marcar notificação como lida');
  },

  async markAllAsRead(userId: string): Promise<void> {
    const { error } = await supabase
      .from('notifications')
      .update({ read: true })
      .eq('user_id', userId)
      .eq('read', false);
    if (error) throw new Error(error.message || 'Erro ao marcar todas as notificações como lidas');
  },

  async getUnreadCount(userId: string): Promise<number> {
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('id')
        .eq('user_id', userId)
        .eq('read', false);
      if (error) throw error;
      return data?.length || 0;
    } catch {
      return 0;
    }
  },

  subscribeToUserNotifications(
    userId: string,
    callback: (notification: Notification) => void
  ): () => void {
    const channel = supabase
      .channel(`notifications:push:${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => callback(mapNotification(payload.new))
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  },
};
