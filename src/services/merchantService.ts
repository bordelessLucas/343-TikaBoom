import { auth, supabase } from '../lib/supabase';

export type MerchantAccount = {
  userId: string;
  storeName: string;
  status: 'pending' | 'approved' | 'suspended';
};

export const merchantService = {
  async getMine(): Promise<MerchantAccount | null> {
    const userId = auth.currentUser?.uid;
    if (!userId) return null;
    const { data, error } = await supabase
      .from('merchant_profiles')
      .select('user_id, store_name, status')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data
      ? { userId: data.user_id, storeName: data.store_name, status: data.status }
      : null;
  },
};
