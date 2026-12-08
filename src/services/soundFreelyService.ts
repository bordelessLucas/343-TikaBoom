/**
 * SoundFreely — música free com atribuição obrigatória.
 * Docs: https://soundfreely.com/developers
 * Usa streamUrl (não downloadUrl) para prévia e posts — sem re-host.
 */
import { SoundFreely, SoundFreelyError } from '@soundfreely/client';
import type { TrackSummary } from '@soundfreely/client';
import type { SoundCategory, SoundTrack } from '../lib/soundCatalog';

const sf = new SoundFreely();

const COLORS = ['#C0F93C', '#FF2D75', '#7B2FFF', '#00C2FF', '#FFB020', '#3DDC97', '#FF5C39', '#AA00FF'];
const EMOJIS = ['🎵', '🎧', '🎹', '🎸', '🎷', '🥁', '🎤', '✨'];

function hashSlug(slug: string): number {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function mapCategory(track: TrackSummary): SoundCategory {
  const tags = [...(track.moods || []), ...(track.genres || []), track.category?.slug || ''].map((t) =>
    t.toLowerCase()
  );
  const has = (...keys: string[]) => keys.some((k) => tags.some((t) => t.includes(k)));
  if (has('chill', 'calm', 'relax', 'ambient', 'lofi', 'lo-fi', 'soft')) return 'chill';
  if (has('dance', 'party', 'disco', 'house', 'edm')) return 'dance';
  if (has('epic', 'cinematic', 'heroic', 'dramatic', 'trailer')) return 'epic';
  if (has('energy', 'energetic', 'upbeat', 'intense', 'sport', 'workout')) return 'energy';
  if (has('pop', 'indie', 'folk', 'acoustic')) return 'pop';
  return 'trending';
}

export function mapSoundFreelyTrack(track: TrackSummary): SoundTrack {
  const i = hashSlug(track.slug);
  return {
    id: `sf-${track.slug}`,
    title: track.title,
    artist: 'SoundFreely',
    category: mapCategory(track),
    duration: track.durationSec || 0,
    url: track.streamUrl,
    color: COLORS[i % COLORS.length],
    emoji: EMOJIS[i % EMOJIS.length],
    credit: track.credit,
    pageUrl: track.url,
    source: 'soundfreely',
  };
}

export function isSoundFreelyId(id?: string | null): boolean {
  return !!id && id.startsWith('sf-');
}

function friendlyError(e: unknown): Error {
  if (e instanceof SoundFreelyError) {
    if (e.status === 429) {
      const wait = e.retryAfter ? ` Aguarde ~${e.retryAfter}s.` : '';
      return new Error(`Muitas buscas no SoundFreely.${wait}`);
    }
    return new Error(e.message || 'Erro no SoundFreely');
  }
  if (e instanceof Error) return e;
  return new Error('Não foi possível carregar o SoundFreely');
}

export const soundFreelyService = {
  async listPopular(limit = 20): Promise<SoundTrack[]> {
    try {
      const { data } = await sf.tracks.list({ sort: 'popular', limit, page: 1 });
      return (data || []).map(mapSoundFreelyTrack);
    } catch (e) {
      throw friendlyError(e);
    }
  },

  async search(q: string, limit = 20): Promise<SoundTrack[]> {
    const query = q.trim();
    if (!query) return this.listPopular(limit);
    try {
      const { data } = await sf.tracks.list({
        q: query,
        sort: 'relevance',
        limit,
        page: 1,
      });
      return (data || []).map(mapSoundFreelyTrack);
    } catch (e) {
      throw friendlyError(e);
    }
  },
};
