import { useCallback, useEffect, useRef, useState } from 'react';
import { liveLikesService, isTapPersisted } from '../services/liveLikesService';

type Options = {
  liveId: string | null | undefined;
  /** Assina o total em tempo real (host e espectadores) */
  enabled?: boolean;
  /** Pode enviar toques (espectador). Host só acompanha. */
  canTap?: boolean;
  initialTotal?: number;
  /** Toques de outras pessoas chegando (para soltar corações) */
  onRemoteTaps?: (count: number) => void;
  /** Servidor encerrou a live ou recusou */
  onBlocked?: (reason: string) => void;
};

/** Teto local: ~20 toques/s sustentados, rajada de 30 */
const LOCAL_CAPACITY = 30;
const LOCAL_REFILL_PER_SEC = 20;
const FLUSH_DELAY_MS = 700;
const FLUSH_NOW_AT = 40;

/**
 * Tap Tap: contagem otimista local + envio em lotes (RPC live_tap)
 * + total em tempo real. O número exibido nunca diminui.
 */
export function useLiveTaps({
  liveId,
  enabled = true,
  canTap = true,
  initialTotal = 0,
  onRemoteTaps,
  onBlocked,
}: Options) {
  const persisted = !!liveId && isTapPersisted(liveId);

  const [total, setTotal] = useState(initialTotal);
  const [myTaps, setMyTaps] = useState(0);

  const serverRef = useRef(initialTotal);
  const lastSeenRef = useRef<number | null>(null);
  const pendingRef = useRef(0);
  const inflightRef = useRef(0);
  const ownCreditRef = useRef(0);
  const shownRef = useRef(initialTotal);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushingRef = useRef(false);
  const blockedRef = useRef(false);
  const bucketRef = useRef({ tokens: LOCAL_CAPACITY, at: Date.now() });

  const remoteCb = useRef(onRemoteTaps);
  const blockedCb = useRef(onBlocked);
  remoteCb.current = onRemoteTaps;
  blockedCb.current = onBlocked;

  const recompute = useCallback(() => {
    const computed = serverRef.current + pendingRef.current + inflightRef.current;
    if (computed > shownRef.current) {
      shownRef.current = computed;
      setTotal(computed);
    }
  }, []);

  const onServerTotal = useCallback(
    (t: number) => {
      if (!Number.isFinite(t)) return;
      const last = lastSeenRef.current;
      if (last === null) {
        lastSeenRef.current = t;
        serverRef.current = Math.max(serverRef.current, t);
        recompute();
        return;
      }
      if (t <= last) return;
      const delta = t - last;
      lastSeenRef.current = t;
      const remote = Math.max(0, delta - ownCreditRef.current);
      ownCreditRef.current = Math.max(0, ownCreditRef.current - delta);
      serverRef.current = Math.max(serverRef.current, t);
      recompute();
      if (remote > 0) remoteCb.current?.(remote);
    },
    [recompute]
  );

  const flush = useCallback(async () => {
    if (!liveId || !persisted || flushingRef.current || blockedRef.current) return;
    if (pendingRef.current <= 0) return;

    flushingRef.current = true;
    const n = Math.min(pendingRef.current, 100);
    pendingRef.current -= n;
    inflightRef.current += n;
    ownCreditRef.current += n;
    try {
      const res = await liveLikesService.tap(liveId, n);
      if (res.applied < n) {
        ownCreditRef.current = Math.max(0, ownCreditRef.current - (n - res.applied));
      }
      inflightRef.current -= n;
      onServerTotal(res.liveTotal);
    } catch (e: any) {
      inflightRef.current -= n;
      ownCreditRef.current = Math.max(0, ownCreditRef.current - n);
      const msg = String(e?.message || '');
      if (/LIVE_ENDED|HOST_CANNOT_TAP|NOT_AUTHENTICATED/.test(msg)) {
        blockedRef.current = true;
        pendingRef.current = 0;
        blockedCb.current?.(msg);
      }
    } finally {
      flushingRef.current = false;
      recompute();
      if (pendingRef.current > 0 && !blockedRef.current) {
        flushTimerRef.current = setTimeout(flush, FLUSH_DELAY_MS);
      }
    }
  }, [liveId, persisted, onServerTotal, recompute]);

  const scheduleFlush = useCallback(() => {
    if (pendingRef.current >= FLUSH_NOW_AT) {
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
      flush();
      return;
    }
    if (flushTimerRef.current) return;
    flushTimerRef.current = setTimeout(() => {
      flushTimerRef.current = null;
      flush();
    }, FLUSH_DELAY_MS);
  }, [flush]);

  /** Registra toques. Retorna quantos foram aceitos (para animar so esses). */
  const tap = useCallback(
    (count = 1): number => {
      if (!canTap || blockedRef.current) return 0;

      const now = Date.now();
      const b = bucketRef.current;
      b.tokens = Math.min(LOCAL_CAPACITY, b.tokens + ((now - b.at) / 1000) * LOCAL_REFILL_PER_SEC);
      b.at = now;
      const accepted = Math.min(count, Math.floor(b.tokens));
      if (accepted <= 0) return 0;
      b.tokens -= accepted;

      setMyTaps((v) => v + accepted);
      if (persisted) {
        pendingRef.current += accepted;
        scheduleFlush();
      } else {
        serverRef.current += accepted;
      }
      recompute();
      return accepted;
    },
    [canTap, persisted, recompute, scheduleFlush]
  );

  // Reinicia ao trocar de live
  useEffect(() => {
    serverRef.current = initialTotal;
    lastSeenRef.current = null;
    pendingRef.current = 0;
    inflightRef.current = 0;
    ownCreditRef.current = 0;
    shownRef.current = initialTotal;
    blockedRef.current = false;
    setTotal(initialTotal);
    setMyTaps(0);
    // initialTotal so vale na troca de live
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveId]);

  // Total em tempo real
  useEffect(() => {
    if (!enabled || !liveId || !persisted) return;
    return liveLikesService.subscribeTotal(liveId, onServerTotal);
  }, [enabled, liveId, persisted, onServerTotal]);

  // Descarrega o que sobrou ao sair
  useEffect(() => {
    return () => {
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
      flush();
    };
  }, [flush]);

  return { total, myTaps, tap, persisted };
}
