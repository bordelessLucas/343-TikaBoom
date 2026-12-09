import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { auth, supabase } from '../lib/supabase';

// Mantido no app.json em expo.extra.eas.projectId. Evita carregar outro módulo
// nativo apenas para obter um valor fixo usado pelo Expo Push.
const EAS_PROJECT_ID = '85e4aec4-6920-43bf-ad42-b913136fbab5';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export const pushNotificationsService = {
  async registerCurrentDevice(): Promise<{ token?: string; reason?: string }> {
    const user = auth.currentUser;
    if (!user) return { reason: 'Faça login para ativar notificações push.' };
    if (Platform.OS === 'web') return { reason: 'Push externo está disponível apenas no aplicativo mobile.' };
    if (!Device.isDevice) return { reason: 'Use um celular físico para receber notificações push.' };

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Padrão',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        sound: 'default',
      });
    }

    let status = (await Notifications.getPermissionsAsync()).status;
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return { reason: 'Permissão de notificações não concedida.' };

    const token = (await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID })).data;
    const { error } = await supabase.from('push_tokens').upsert(
      { token, user_id: user.uid, platform: Platform.OS, updated_at: new Date().toISOString() },
      { onConflict: 'token' }
    );
    if (error) throw new Error(error.message);
    return { token };
  },
};
