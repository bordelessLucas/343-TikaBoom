import { supabase, auth } from '../lib/supabase';
import { mapLiveGuest } from '../lib/mappers';
import type { LiveGuest, LiveGuestStatus } from '../types/models';
import { authService } from './authService';

/** Teto técnico mesmo com max_guests = 0 (ilimitado na config) */
export const LIVE_GUESTS_HARD_CAP = 16;

export function effectiveGuestLimit(maxGuests: number): number {
  if (!maxGuests || maxGuests <= 0) return LIVE_GUESTS_HARD_CAP;
  return Math.min(maxGuests, LIVE_GUESTS_HARD_CAP);
}

function requireUser() {
  const user = auth.currentUser;
  if (!user) throw new Error('Faça login para continuar.');
  return user;
}

export const liveGuestsService = {
  async requestJoin(liveId: string): Promise<LiveGuest> {
    const user = requireUser();
    const profile = await authService.getUserProfile(user.uid);

    const { data: existing } = await supabase
      .from('live_guests')
      .select('*')
      .eq('live_id', liveId)
      .eq('user_id', user.uid)
      .maybeSingle();

    if (existing) {
      if (existing.status === 'approved' || existing.status === 'pending') {
        return mapLiveGuest(existing);
      }
      // reabrir pedido se rejeitado/saiu
      const { data, error } = await supabase
        .from('live_guests')
        .update({
          status: 'pending',
          decided_at: null,
          display_name: profile?.displayName || user.email?.split('@')[0] || 'Usuário',
          username: profile?.username || 'user',
          photo_url: profile?.photoURL || null,
        })
        .eq('id', existing.id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return mapLiveGuest(data);
    }

    const { data, error } = await supabase
      .from('live_guests')
      .insert({
        live_id: liveId,
        user_id: user.uid,
        display_name: profile?.displayName || user.email?.split('@')[0] || 'Usuário',
        username: profile?.username || 'user',
        photo_url: profile?.photoURL || null,
        status: 'pending',
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return mapLiveGuest(data);
  },

  async getMyGuest(liveId: string): Promise<LiveGuest | null> {
    const user = auth.currentUser;
    if (!user) return null;
    const { data, error } = await supabase
      .from('live_guests')
      .select('*')
      .eq('live_id', liveId)
      .eq('user_id', user.uid)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapLiveGuest(data) : null;
  },

  async listByLive(liveId: string, status?: LiveGuestStatus): Promise<LiveGuest[]> {
    let q = supabase.from('live_guests').select('*').eq('live_id', liveId).order('created_at', { ascending: true });
    if (status) q = q.eq('status', status);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data || []).map(mapLiveGuest);
  },

  async countApproved(liveId: string): Promise<number> {
    const { count, error } = await supabase
      .from('live_guests')
      .select('id', { count: 'exact', head: true })
      .eq('live_id', liveId)
      .eq('status', 'approved');
    if (error) throw new Error(error.message);
    return count || 0;
  },

  async accept(liveId: string, guestUserId: string, maxGuests: number): Promise<LiveGuest> {
    const user = requireUser();
    const { data: live } = await supabase.from('lives').select('host_id, max_guests').eq('id', liveId).maybeSingle();
    if (!live || live.host_id !== user.uid) throw new Error('Só o host pode aceitar.');

    const limit = effectiveGuestLimit(maxGuests ?? live.max_guests ?? 4);
    const approved = await this.countApproved(liveId);
    if (approved >= limit) {
      throw new Error(`Limite de ${limit} convidados atingido. Aumente o limite ou remova alguém.`);
    }

    const { data, error } = await supabase
      .from('live_guests')
      .update({ status: 'approved', decided_at: new Date().toISOString() })
      .eq('live_id', liveId)
      .eq('user_id', guestUserId)
      .eq('status', 'pending')
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return mapLiveGuest(data);
  },

  async reject(liveId: string, guestUserId: string): Promise<void> {
    const user = requireUser();
    const { data: live } = await supabase.from('lives').select('host_id').eq('id', liveId).maybeSingle();
    if (!live || live.host_id !== user.uid) throw new Error('Só o host pode recusar.');

    const { error } = await supabase
      .from('live_guests')
      .update({ status: 'rejected', decided_at: new Date().toISOString() })
      .eq('live_id', liveId)
      .eq('user_id', guestUserId);

    if (error) throw new Error(error.message);
  },

  async leave(liveId: string): Promise<void> {
    const user = requireUser();
    const { error } = await supabase
      .from('live_guests')
      .update({ status: 'left', decided_at: new Date().toISOString() })
      .eq('live_id', liveId)
      .eq('user_id', user.uid);
    if (error) throw new Error(error.message);
  },

  async removeGuest(liveId: string, guestUserId: string): Promise<void> {
    const user = requireUser();
    const { data: live } = await supabase.from('lives').select('host_id').eq('id', liveId).maybeSingle();
    if (!live || live.host_id !== user.uid) throw new Error('Só o host pode remover.');

    const { error } = await supabase
      .from('live_guests')
      .update({ status: 'left', decided_at: new Date().toISOString() })
      .eq('live_id', liveId)
      .eq('user_id', guestUserId);
    if (error) throw new Error(error.message);
  },

  async setMaxGuests(liveId: string, maxGuests: number): Promise<void> {
    const user = requireUser();
    const n = Math.max(0, Math.min(99, Math.floor(maxGuests)));
    const { error } = await supabase
      .from('lives')
      .update({ max_guests: n })
      .eq('id', liveId)
      .eq('host_id', user.uid);
    if (error) throw new Error(error.message);
  },

  subscribeLiveGuests(liveId: string, onChange: (guests: LiveGuest[]) => void): () => void {
    const reload = async () => {
      try {
        onChange(await this.listByLive(liveId));
      } catch {
        // ignore
      }
    };

    const channel = supabase
      .channel(`live_guests:${liveId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'live_guests', filter: `live_id=eq.${liveId}` },
        () => reload()
      )
      .subscribe();

    reload();

    return () => {
      supabase.removeChannel(channel);
    };
  },
};
