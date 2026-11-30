import { supabase } from '../lib/supabase';

export type TapResult = {
  /** Toques aceitos pelo servidor (o balde anti-spam pode aparar parte) */
  applied: number;
  liveTotal: number;
  myTotal: number;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Só lives com linha no banco (uuid) gravam o Tap Tap; daily_/lk_/live_ ficam locais */
export function isTapPersisted(liveId: string): boolean {
  return UUID_RE.test(liveId || '');
}

export const liveLikesService = {
  async tap(liveId: string, count: number): Promise<TapResult> {
    const { data, error } = await supabase.rpc('live_tap', {
      p_live_id: liveId,
      p_count: Math.max(1, Math.min(100, Math.floor(count))),
    });
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    return {
      applied: Number(row?.applied) || 0,
      liveTotal: Number(row?.live_total) || 0,
      myTotal: Number(row?.my_total) || 0,
    };
  },

  async getTotal(liveId: string): Promise<number> {
    const { data } = await supabase.from('lives').select('like_count').eq('id', liveId).maybeSingle();
    return Number(data?.like_count) || 0;
  },

  /** Total em tempo real (Realtime + sondagem de segurança a cada 5s). */
  subscribeTotal(liveId: string, onTotal: (total: number) => void): () => void {
    let alive = true;
    const push = (n: number) => {
      if (alive && Number.isFinite(n)) onTotal(n);
    };

    liveLikesService.getTotal(liveId).then(push).catch(() => {});

    const channel = supabase
      .channel(`live-likes:${liveId}:${Date.now()}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'lives', filter: `id=eq.${liveId}` },
        (payload: any) => push(Number(payload?.new?.like_count))
      )
      .subscribe();

    const poll = setInterval(() => {
      liveLikesService.getTotal(liveId).then(push).catch(() => {});
    }, 5000);

    return () => {
      alive = false;
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  },
};
