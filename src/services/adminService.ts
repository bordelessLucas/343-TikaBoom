import { supabase, auth } from '../lib/supabase';

let cache: { uid: string; value: boolean } | null = null;

export const adminService = {
  /** Consulta o servidor (RPC is_app_admin). Resultado é cacheado por usuário. */
  async isAdmin(force = false): Promise<boolean> {
    const uid = auth.currentUser?.uid;
    if (!uid) return false;
    if (!force && cache && cache.uid === uid) return cache.value;
    try {
      const { data, error } = await supabase.rpc('is_app_admin');
      if (error) throw error;
      const value = data === true;
      cache = { uid, value };
      return value;
    } catch {
      // Migration ainda não aplicada ou sem rede: trata como não-admin (sem cachear)
      return false;
    }
  },

  clearCache() {
    cache = null;
  },
};
