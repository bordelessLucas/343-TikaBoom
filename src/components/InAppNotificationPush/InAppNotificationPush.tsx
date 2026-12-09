import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import { notificationsService, type Notification } from '../../services/notificationsService';
import { useToast } from '../ActionToast/ActionToast';

const PREFS_KEY = '@tikaboom_notification_prefs';

type NotificationPrefs = {
  notificationsEnabled?: boolean;
  pushNotifications?: boolean;
  commentsNotifications?: boolean;
  likesNotifications?: boolean;
  messagesNotifications?: boolean;
};

function formatNotification(notification: Notification): string {
  const user = `@${notification.actorUsername}`;
  switch (notification.type) {
    case 'follow': return `${user} começou a seguir você.`;
    case 'post': return `${user} publicou um novo vídeo.`;
    case 'message': return `${user}: ${notification.messageText || 'enviou uma mensagem.'}`;
    case 'like': return `${user} curtiu seu vídeo.`;
    case 'comment': return `${user} comentou: ${notification.commentText || 'novo comentário'}`;
    case 'share': return `${user} compartilhou seu vídeo.`;
  }
}

function isEnabled(notification: Notification, prefs: NotificationPrefs): boolean {
  if (prefs.notificationsEnabled === false || prefs.pushNotifications === false) return false;
  if (notification.type === 'comment') return prefs.commentsNotifications !== false;
  if (notification.type === 'like' || notification.type === 'share') return prefs.likesNotifications !== false;
  if (notification.type === 'message') return prefs.messagesNotifications !== false;
  return true;
}

/** Escuta inserções no banco e mostra o push interno enquanto o app está aberto. */
export function InAppNotificationPush() {
  const toast = useToast();

  useEffect(() => {
    let unsubscribe = () => {};
    let disposed = false;
    let startVersion = 0;
    const start = async () => {
      const version = ++startVersion;
      const { data } = await supabase.auth.getUser();
      const userId = data.user?.id;
      if (!userId || disposed || version !== startVersion) return;
      unsubscribe = notificationsService.subscribeToUserNotifications(userId, async (notification) => {
        try {
          const raw = await AsyncStorage.getItem(PREFS_KEY);
          const prefs: NotificationPrefs = raw ? JSON.parse(raw) : {};
          if (isEnabled(notification, prefs)) toast.show(formatNotification(notification), 'info');
        } catch {
          toast.show(formatNotification(notification), 'info');
        }
      });
    };

    start();
    const { data: authListener } = supabase.auth.onAuthStateChange(() => {
      unsubscribe();
      unsubscribe = () => {};
      start();
    });
    return () => {
      disposed = true;
      startVersion += 1;
      unsubscribe();
      authListener.subscription.unsubscribe();
    };
  }, [toast]);

  return null;
}
