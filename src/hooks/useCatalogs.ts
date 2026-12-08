import { useCallback, useEffect, useState } from 'react';
import { REAL_GIFT_ITEMS } from '../lib/realGiftCatalog';
import { SOUND_CATALOG } from '../lib/soundCatalog';
import {
  liveGiftCatalogService,
  realGiftCatalogService,
  soundCatalogService,
  type CatalogLiveGift,
  type CatalogRealGift,
  type CatalogSound,
} from '../services/catalogService';

const FALLBACK_GIFTS: CatalogRealGift[] = REAL_GIFT_ITEMS.map((g, i) => ({ ...g, active: true, sortOrder: i }));
const FALLBACK_SOUNDS: CatalogSound[] = SOUND_CATALOG.map((s, i) => ({ ...s, active: true, sortOrder: i }));

type Options = {
  /** Admin: inclui itens desativados */
  includeInactive?: boolean;
  /** Só carrega/assina quando true (ex.: modal aberto) */
  enabled?: boolean;
};

/**
 * Catálogo de presentes reais vindo do servidor.
 * Atualiza sozinho (realtime) quando o admin altera; usa o catálogo local só se o servidor falhar.
 */
export function useRealGiftCatalog({ includeInactive = false, enabled = true }: Options = {}) {
  const [items, setItems] = useState<CatalogRealGift[]>(FALLBACK_GIFTS);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      setItems(await realGiftCatalogService.list(includeInactive));
    } catch {
      // mantém o que já temos (cache/fallback)
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    if (!enabled) return;
    reload();
    const unsub = realGiftCatalogService.subscribe(reload);
    return unsub;
  }, [enabled, reload]);

  return { items, loading, reload };
}

/** Presentes de live com vídeo cadastrados pelo admin (somam à galeria que já existe no app). */
export function useLiveGiftCatalog({ includeInactive = false, enabled = true }: Options = {}) {
  const [gifts, setGifts] = useState<CatalogLiveGift[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      setGifts(await liveGiftCatalogService.list(includeInactive));
    } catch {
      // sem rede ou migration pendente: segue só com a galeria local
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    if (!enabled) return;
    reload();
    const unsub = liveGiftCatalogService.subscribe(reload);
    return unsub;
  }, [enabled, reload]);

  return { gifts, loading, reload };
}

/** Une catálogo local (Mixkit + SoundHelix) com uploads do servidor/admin. */
function mergeSoundCatalog(server: CatalogSound[]): CatalogSound[] {
  const map = new Map<string, CatalogSound>();
  FALLBACK_SOUNDS.forEach((s, i) => {
    map.set(s.id, { ...s, sortOrder: s.sortOrder ?? i });
  });
  // Servidor vence em conflito (admin pode editar/desativar)
  server.forEach((s) => {
    map.set(s.id, s);
  });
  return Array.from(map.values()).sort(
    (a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.title.localeCompare(b.title)
  );
}

/** Biblioteca de sons: local ampliado + servidor, com realtime. */
export function useSoundCatalog({ includeInactive = false, enabled = true }: Options = {}) {
  const [tracks, setTracks] = useState<CatalogSound[]>(FALLBACK_SOUNDS);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const server = await soundCatalogService.list(includeInactive);
      const merged = mergeSoundCatalog(server).filter((s) =>
        includeInactive ? true : s.active !== false
      );
      setTracks(merged);
    } catch {
      setTracks(FALLBACK_SOUNDS);
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    if (!enabled) return;
    reload();
    const unsub = soundCatalogService.subscribe(reload);
    return unsub;
  }, [enabled, reload]);

  return { tracks, loading, reload };
}
