import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

const DEVICE_KEY = '@tikaboom_signup_attempts';
const MAX_DEVICE = 5;
const WINDOW_MS = 60 * 60 * 1000;

type DeviceWindow = { at: number[] };

/** Rate limit no aparelho + no servidor (hash do e-mail). */
export async function assertSignupAllowed(email: string): Promise<void> {
  const now = Date.now();
  let device: DeviceWindow = { at: [] };
  try {
    const raw = await AsyncStorage.getItem(DEVICE_KEY);
    if (raw) device = JSON.parse(raw);
  } catch {
    device = { at: [] };
  }
  device.at = (device.at || []).filter((t) => now - t < WINDOW_MS);
  if (device.at.length >= MAX_DEVICE) {
    throw new Error('Muitas tentativas de cadastro neste aparelho. Espere cerca de 1 hora.');
  }

  const { data, error } = await supabase.rpc('check_signup_rate_limit', {
    p_email: email.trim().toLowerCase(),
  });
  if (error) {
    // Se a RPC ainda não existir, não bloqueia o cadastro — só o limite local
    console.warn('signup rate limit rpc:', error.message);
  } else if (data === false) {
    throw new Error('Muitas tentativas com este e-mail. Espere cerca de 1 hora e tente de novo.');
  }

  device.at.push(now);
  await AsyncStorage.setItem(DEVICE_KEY, JSON.stringify(device));
}
