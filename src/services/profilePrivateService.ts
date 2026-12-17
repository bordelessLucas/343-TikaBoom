import { supabase, auth } from '../lib/supabase';
import { onlyDigits } from '../lib/brPayments';
import * as FileSystem from 'expo-file-system/legacy';
import { toByteArray } from 'base64-js';

export type KycStatus = 'none' | 'pending' | 'submitted' | 'verified' | 'rejected';

export type ProfilePrivate = {
  userId: string;
  phone?: string;
  cpf?: string;
  birthDate?: string;
  kycSelfieUrl?: string;
  kycStatus: KycStatus;
  kycSubmittedAt?: string;
};

function mapRow(row: any): ProfilePrivate {
  return {
    userId: row.user_id,
    phone: row.phone || undefined,
    cpf: row.cpf || undefined,
    birthDate: row.birth_date || undefined,
    kycSelfieUrl: row.kyc_selfie_url || undefined,
    kycStatus: (row.kyc_status as KycStatus) || 'none',
    kycSubmittedAt: row.kyc_submitted_at || undefined,
  };
}

async function uriToBytes(uri: string): Promise<Uint8Array> {
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return toByteArray(base64);
}

export const profilePrivateService = {
  async getMine(): Promise<ProfilePrivate | null> {
    const uid = auth.currentUser?.uid;
    if (!uid) return null;
    const { data, error } = await supabase
      .from('profile_private')
      .select('*')
      .eq('user_id', uid)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapRow(data) : null;
  },

  /** Falta telefone ou nascimento — completar após login. */
  needsProfileCompletion(p: ProfilePrivate | null): boolean {
    if (!p) return true;
    return !p.phone || onlyDigits(p.phone).length < 11 || !p.birthDate;
  },

  /** Saque exige CPF + selfie enviada. */
  isKycReadyForWithdraw(p: ProfilePrivate | null): boolean {
    if (!p?.cpf || onlyDigits(p.cpf).length !== 11) return false;
    if (!p.kycSelfieUrl) return false;
    return ['submitted', 'verified', 'pending'].includes(p.kycStatus);
  },

  async upsertMine(input: {
    phoneDigits?: string;
    cpfDigits?: string | null;
    birthDateIso?: string;
  }): Promise<ProfilePrivate> {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Faça login.');

    if (input.cpfDigits) {
      const { data: other } = await supabase
        .from('profile_private')
        .select('user_id')
        .eq('cpf', input.cpfDigits)
        .neq('user_id', uid)
        .maybeSingle();
      if (other) throw new Error('Este CPF já está cadastrado em outra conta.');
    }

    const payload: Record<string, unknown> = {
      user_id: uid,
      updated_at: new Date().toISOString(),
    };
    if (input.phoneDigits !== undefined) payload.phone = input.phoneDigits || null;
    if (input.cpfDigits !== undefined) payload.cpf = input.cpfDigits || null;
    if (input.birthDateIso !== undefined) payload.birth_date = input.birthDateIso || null;

    const { data, error } = await supabase
      .from('profile_private')
      .upsert(payload, { onConflict: 'user_id' })
      .select('*')
      .single();
    if (error) {
      if (String(error.message).toLowerCase().includes('cpf')) {
        throw new Error('Este CPF já está cadastrado.');
      }
      throw new Error(error.message);
    }
    return mapRow(data);
  },

  async submitKycSelfie(localUri: string, cpfDigits: string): Promise<ProfilePrivate> {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Faça login.');
    if (!cpfDigits || cpfDigits.length !== 11) throw new Error('Informe um CPF válido antes da selfie.');

    const path = `${uid}/selfie_${Date.now()}.jpg`;
    const bytes = await uriToBytes(localUri);
    const { error: upErr } = await supabase.storage.from('kyc').upload(path, bytes, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    if (upErr) throw new Error(upErr.message || 'Falha no upload da selfie.');

    const { data, error } = await supabase
      .from('profile_private')
      .upsert(
        {
          user_id: uid,
          cpf: cpfDigits,
          kyc_selfie_url: path,
          kyc_status: 'submitted',
          kyc_submitted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapRow(data);
  },
};
