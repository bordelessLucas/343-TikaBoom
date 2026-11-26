import { supabase, auth } from '../lib/supabase';
import { uploadLocalFile } from '../lib/storageUpload';
import type { RealGiftCategoryId, RealGiftItem } from '../lib/realGiftCatalog';
import type { SoundCategory, SoundTrack } from '../lib/soundCatalog';

/* ------------------------------------------------------------------ */
/* Mapeamento                                                          */
/* ------------------------------------------------------------------ */

export type CatalogRealGift = RealGiftItem & { active: boolean; sortOrder: number };
export type CatalogSound = SoundTrack & { active: boolean; sortOrder: number; storagePath?: string | null };

const mapGift = (r: any): CatalogRealGift => ({
  id: r.id,
  name: r.name,
  category: r.category as RealGiftCategoryId,
  priceCents: r.price_cents,
  emoji: r.emoji || '🎁',
  swatch: r.swatch || '#2B2D42',
  active: r.active !== false,
  sortOrder: r.sort_order ?? 0,
});

const mapSound = (r: any): CatalogSound => ({
  id: r.id,
  title: r.title,
  artist: r.artist || '',
  category: r.category as SoundCategory,
  duration: r.duration ?? 0,
  url: r.url,
  color: r.color || '#7B2FFF',
  emoji: r.emoji || '🎵',
  active: r.active !== false,
  sortOrder: r.sort_order ?? 0,
  storagePath: r.storage_path ?? null,
});

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'item';

/* ------------------------------------------------------------------ */
/* Realtime genérico                                                   */
/* ------------------------------------------------------------------ */

let channelSeq = 0;

function subscribeTable(table: string, onChange: () => void): () => void {
  channelSeq += 1;
  const channel = supabase
    .channel(`catalog_${table}_${channelSeq}_${Date.now()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange())
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

/* ------------------------------------------------------------------ */
/* Presentes reais                                                     */
/* ------------------------------------------------------------------ */

export type RealGiftInput = {
  id?: string;
  name: string;
  category: RealGiftCategoryId;
  priceCents: number;
  emoji: string;
  swatch: string;
  active?: boolean;
};

export const realGiftCatalogService = {
  async list(includeInactive = false): Promise<CatalogRealGift[]> {
    let q = supabase.from('real_gift_catalog').select('*').order('sort_order').order('created_at');
    if (!includeInactive) q = q.eq('active', true);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []).map(mapGift);
  },

  subscribe: (onChange: () => void) => subscribeTable('real_gift_catalog', onChange),

  async save(input: RealGiftInput): Promise<void> {
    const row = {
      name: input.name.trim(),
      category: input.category,
      price_cents: Math.max(0, Math.round(input.priceCents)),
      emoji: input.emoji.trim() || '🎁',
      swatch: input.swatch,
      ...(input.active === undefined ? {} : { active: input.active }),
    };
    if (!row.name) throw new Error('Informe o nome do presente.');

    if (input.id) {
      const { error } = await supabase.from('real_gift_catalog').update(row).eq('id', input.id);
      if (error) throw error;
      return;
    }

    const { data: last } = await supabase
      .from('real_gift_catalog')
      .select('sort_order')
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    const { error } = await supabase.from('real_gift_catalog').insert({
      ...row,
      id: `${slug(row.name)}_${Date.now().toString(36)}`,
      sort_order: ((last as any)?.sort_order ?? 0) + 1,
    });
    if (error) throw error;
  },

  async setActive(id: string, active: boolean): Promise<void> {
    const { error } = await supabase.from('real_gift_catalog').update({ active }).eq('id', id);
    if (error) throw error;
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('real_gift_catalog').delete().eq('id', id);
    if (error) throw error;
  },
};

/* ------------------------------------------------------------------ */
/* Sons                                                                */
/* ------------------------------------------------------------------ */

export type SoundMetaInput = {
  title: string;
  artist: string;
  category: SoundCategory;
};

const SOUND_COLORS = ['#FF2D75', '#7B2FFF', '#FFB020', '#00C2FF', '#3DDC97', '#FF5C39', '#E91E63', '#5C6BC0', '#26C6DA', '#D500F9'];
const SOUND_EMOJIS: Record<SoundCategory, string> = {
  trending: '🔥',
  pop: '🎤',
  dance: '🪩',
  energy: '⚡',
  chill: '🌿',
  epic: '🎬',
};

export const soundCatalogService = {
  async list(includeInactive = false): Promise<CatalogSound[]> {
    let q = supabase.from('sounds').select('*').order('sort_order').order('created_at');
    if (!includeInactive) q = q.eq('active', true);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []).map(mapSound);
  },

  subscribe: (onChange: () => void) => subscribeTable('sounds', onChange),

  /** Envia o arquivo para o bucket `sounds` e cadastra a música (vale para todos os usuários). */
  async upload(params: {
    uri: string;
    fileName: string;
    contentType: string;
    meta: SoundMetaInput;
  }): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Faça login para continuar.');
    const title = params.meta.title.trim();
    if (!title) throw new Error('Informe o título da música.');

    const ext = (params.fileName.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
    const id = `snd_${Date.now().toString(36)}`;
    const path = `library/${id}.${ext}`;

    const url = await uploadLocalFile({
      bucket: 'sounds',
      path,
      uri: params.uri,
      contentType: params.contentType || 'audio/mpeg',
      upsert: false,
    });

    const { data: last } = await supabase
      .from('sounds')
      .select('sort_order')
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();

    const { error } = await supabase.from('sounds').insert({
      id,
      title,
      artist: params.meta.artist.trim(),
      category: params.meta.category,
      duration: 0,
      url,
      storage_path: path,
      color: SOUND_COLORS[Math.floor(Math.random() * SOUND_COLORS.length)],
      emoji: SOUND_EMOJIS[params.meta.category] || '🎵',
      sort_order: ((last as any)?.sort_order ?? 0) + 1,
      created_by: uid,
    });
    if (error) {
      await supabase.storage.from('sounds').remove([path]).catch(() => {});
      throw error;
    }
  },

  async updateMeta(id: string, meta: SoundMetaInput): Promise<void> {
    const title = meta.title.trim();
    if (!title) throw new Error('Informe o título da música.');
    const { error } = await supabase
      .from('sounds')
      .update({ title, artist: meta.artist.trim(), category: meta.category, emoji: SOUND_EMOJIS[meta.category] || '🎵' })
      .eq('id', id);
    if (error) throw error;
  },

  async setActive(id: string, active: boolean): Promise<void> {
    const { error } = await supabase.from('sounds').update({ active }).eq('id', id);
    if (error) throw error;
  },

  async remove(sound: Pick<CatalogSound, 'id' | 'storagePath'>): Promise<void> {
    const { error } = await supabase.from('sounds').delete().eq('id', sound.id);
    if (error) throw error;
    if (sound.storagePath) {
      await supabase.storage.from('sounds').remove([sound.storagePath]).catch(() => {});
    }
  },
};
