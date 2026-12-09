import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import { pushNotificationsService } from '../../services/pushNotificationsService';

const PREFS_KEY = '@tikaboom_notification_prefs';

/** Registra o token do aparelho ao abrir o app e depois de autenticar. */
export function PushRegistration() {
  useEffect(() => {
    const register = async () => {
      const raw = await AsyncStorage.getItem(PREFS_KEY);
      const prefs = raw ? JSON.parse(raw) : {};
      if (prefs.notificationsEnabled === false || prefs.pushNotifications === false) return;
      await pushNotificationsService.registerCurrentDevice().catch(() => {});
    };

    register();
    const { data } = supabase.auth.onAuthStateChange(() => register());
    return () => data.subscription.unsubscribe();
  }, []);

  return null;
}
