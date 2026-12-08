import { supabase, auth } from '../lib/supabase';
import { uploadLocalFile } from '../lib/storageUpload';
import type { RealGiftCategoryId, RealGiftItem } from '../lib/realGiftCatalog';
import type { SoundCategory, SoundTrack } from '../lib/soundCatalog';
import { adminService } from './adminService';

/* ------------------------------------------------------------------ */
/* Tipos e mapeamento                                                  */
/* ------------------------------------------------------------------ */

export type CatalogRealGift = RealGiftItem & {
  active: boolean;
  sortOrder: number;
  imagePath?: string | null;
  videoPath?: string | null;
};

export type CatalogSound = SoundTrack & {
  active: boolean;
  sortOrder: number;
  storagePath?: string | null;
  createdBy?: string | null;
  uploaderName?: string | null;
};

/** Presente de live com vídeo de efeito (cadastrado pelo admin). price = moedas. */
export type CatalogLiveGift = {
  id: string;
  name: string;
  price: number;
  imageUrl: string;
  imagePath?: string | null;
  videoUrl: string;
  videoPath?: string | null;
  active: boolean;
  sortOrder: number;
};

const mapGift = (r: any): CatalogRealGift => ({
  id: r.id,
  name: r.name,
  category: r.category as RealGiftCategoryId,
  priceCents: r.price_cents,
  emoji: r.emoji || '🎁',
  swatch: r.swatch || '#2B2D42',
  imageUrl: r.image_url ?? null,
  imagePath: r.image_path ?? null,
  videoUrl: r.video_url ?? null,
  videoPath: r.video_path ?? null,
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
  createdBy: r.created_by ?? null,
  uploaderName: r.uploader_name ?? null,
});

const mapLiveGift = (r: any): CatalogLiveGift => ({
  id: r.id,
  name: r.name,
  price: r.price,
  imageUrl: r.image_url,
  imagePath: r.image_path ?? null,
  videoUrl: r.video_url,
  videoPath: r.video_path ?? null,
  active: r.active !== false,
  sortOrder: r.sort_order ?? 0,
});

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'item';

const fileExt = (nameOrUri: string, fallback: string) => {
  const clean = nameOrUri.split('?')[0];
  const ext = (clean.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return ext && ext.length <= 5 ? ext : fallback;
};

const imageMime = (ext: string) => (ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg');
const videoMime = (ext: string) => (ext === 'mov' ? 'video/quicktime' : 'video/mp4');

async function removeFromBucket(bucket: 'catalog' | 'sounds', paths: (string | null | undefined)[]) {
  const list = paths.filter(Boolean) as string[];
  if (list.length === 0) return;
  try {
    await supabase.storage.from(bucket).remove(list);
  } catch {
    // arquivo órfão não impede a operação
  }
}

/** Mensagens amigáveis para erros comuns do servidor */
function friendly(e: any, fallback: string): Error {
  const msg: string = e?.message || '';
  if (/SOUND_LIMIT/.test(msg)) return new Error('Você atingiu o limite de 20 músicas enviadas. Exclua alguma para enviar outra.');
  if (/row-level security|permission denied|not authorized/i.test(msg)) {
    return new Error('Sem permissão para esta ação.');
  }
  if (/exceeded the maximum allowed size|too large|413/i.test(msg)) {
    return new Error('Arquivo muito grande para enviar.');
  }
  if (/mime|not supported|invalid.*type/i.test(msg)) {
    return new Error('Formato de arquivo não aceito.');
  }
  return new Error(msg || fallback);
}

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
  /** Nova foto escolhida na galeria do celular (uri local) */
  newImageUri?: string;
  /** Remover a foto atual (volta para emoji + cor) */
  removeImage?: boolean;
  /** Foto atual (para apagar o arquivo antigo ao trocar) */
  currentImagePath?: string | null;
  /** Novo vídeo de efeito (uri local) */
  newVideoUri?: string;
  /** Remover vídeo atual (efeito volta para ícone animado) */
  removeVideo?: boolean;
  currentVideoPath?: string | null;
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
    const name = input.name.trim();
    if (!name) throw new Error('Informe o nome do presente.');

    const row: Record<string, any> = {
      name,
      category: input.category,
      price_cents: Math.max(0, Math.round(input.priceCents)),
      emoji: input.emoji.trim() || '🎁',
      swatch: input.swatch,
    };
    if (input.active !== undefined) row.active = input.active;

    const id = input.id || `${slug(name)}_${Date.now().toString(36)}`;

    // Foto / vídeo: envia antes de gravar, para nunca ficar com URL quebrada
    let uploadedImagePath: string | null = null;
    let uploadedVideoPath: string | null = null;
    if (input.newImageUri) {
      const ext = fileExt(input.newImageUri, 'jpg');
      uploadedImagePath = `gifts/real/${id}_${Date.now().toString(36)}.${ext}`;
      try {
        row.image_url = await uploadLocalFile({
          bucket: 'catalog',
          path: uploadedImagePath,
          uri: input.newImageUri,
          contentType: imageMime(ext),
        });
        row.image_path = uploadedImagePath;
      } catch (e) {
        throw friendly(e, 'Não foi possível enviar a foto.');
      }
    } else if (input.removeImage) {
      row.image_url = null;
      row.image_path = null;
    }

    if (input.newVideoUri) {
      const ext = fileExt(input.newVideoUri, 'mp4');
      uploadedVideoPath = `gifts/real/${id}_fx_${Date.now().toString(36)}.${ext}`;
      try {
        row.video_url = await uploadLocalFile({
          bucket: 'catalog',
          path: uploadedVideoPath,
          uri: input.newVideoUri,
          contentType: videoMime(ext),
        });
        row.video_path = uploadedVideoPath;
      } catch (e) {
        await removeFromBucket('catalog', [uploadedImagePath]);
        throw friendly(e, 'Não foi possível enviar o vídeo do efeito.');
      }
    } else if (input.removeVideo) {
      row.video_url = null;
      row.video_path = null;
    }

    try {
      if (input.id) {
        const { error } = await supabase.from('real_gift_catalog').update(row).eq('id', input.id);
        if (error) throw error;
      } else {
        const { data: last } = await supabase
          .from('real_gift_catalog')
          .select('sort_order')
          .order('sort_order', { ascending: false })
          .limit(1)
          .maybeSingle();
        const { error } = await supabase
          .from('real_gift_catalog')
          .insert({ ...row, id, sort_order: ((last as any)?.sort_order ?? 0) + 1 });
        if (error) throw error;
      }
    } catch (e) {
      await removeFromBucket('catalog', [uploadedImagePath, uploadedVideoPath]);
      throw friendly(e, 'Não foi possível salvar.');
    }

    const stale: (string | null | undefined)[] = [];
    if (uploadedImagePath || input.removeImage) stale.push(input.currentImagePath);
    if (uploadedVideoPath || input.removeVideo) stale.push(input.currentVideoPath);
    await removeFromBucket('catalog', stale);
  },

  async setActive(id: string, active: boolean): Promise<void> {
    const { error } = await supabase.from('real_gift_catalog').update({ active }).eq('id', id);
    if (error) throw friendly(error, 'Não foi possível alterar.');
  },

  async remove(item: Pick<CatalogRealGift, 'id' | 'imagePath' | 'videoPath'>): Promise<void> {
    const { error } = await supabase.from('real_gift_catalog').delete().eq('id', item.id);
    if (error) throw friendly(error, 'Não foi possível excluir.');
    await removeFromBucket('catalog', [item.imagePath, item.videoPath]);
  },
};

/* ------------------------------------------------------------------ */
/* Presentes de live (com vídeo)                                       */
/* ------------------------------------------------------------------ */

export type LiveGiftInput = {
  id?: string;
  name: string;
  /** moedas (1 moeda = R$ 0,01) */
  price: number;
  newImageUri?: string;
  newVideoUri?: string;
  current?: Pick<CatalogLiveGift, 'imagePath' | 'videoPath' | 'imageUrl' | 'videoUrl'>;
};

export const liveGiftCatalogService = {
  async list(includeInactive = false): Promise<CatalogLiveGift[]> {
    let q = supabase.from('live_gifts').select('*').order('sort_order').order('created_at');
    if (!includeInactive) q = q.eq('active', true);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []).map(mapLiveGift);
  },

  subscribe: (onChange: () => void) => subscribeTable('live_gifts', onChange),

  async save(input: LiveGiftInput): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Faça login para continuar.');
    const name = input.name.trim();
    if (!name) throw new Error('Informe o nome do presente.');
    if (!Number.isFinite(input.price) || input.price <= 0) throw new Error('Informe um preço válido.');
    if (!input.id && (!input.newImageUri || !input.newVideoUri)) {
      throw new Error('Escolha a imagem e o vídeo do efeito.');
    }

    const id = input.id || `lg_${slug(name)}_${Date.now().toString(36)}`;
    const stamp = Date.now().toString(36);
    const row: Record<string, any> = { name, price: Math.round(input.price) };
    const uploaded: string[] = [];
    const stale: (string | null | undefined)[] = [];

    try {
      if (input.newImageUri) {
        const ext = fileExt(input.newImageUri, 'jpg');
        const path = `gifts/live/${id}_cover_${stamp}.${ext}`;
        row.image_url = await uploadLocalFile({
          bucket: 'catalog',
          path,
          uri: input.newImageUri,
          contentType: imageMime(ext),
        });
        row.image_path = path;
        uploaded.push(path);
        stale.push(input.current?.imagePath);
      }
      if (input.newVideoUri) {
        const ext = fileExt(input.newVideoUri, 'mp4');
        const path = `gifts/live/${id}_fx_${stamp}.${ext}`;
        row.video_url = await uploadLocalFile({
          bucket: 'catalog',
          path,
          uri: input.newVideoUri,
          contentType: videoMime(ext),
        });
        row.video_path = path;
        uploaded.push(path);
        stale.push(input.current?.videoPath);
      }

      if (input.id) {
        const { error } = await supabase.from('live_gifts').update(row).eq('id', input.id);
        if (error) throw error;
      } else {
        const { data: last } = await supabase
          .from('live_gifts')
          .select('sort_order')
          .order('sort_order', { ascending: false })
          .limit(1)
          .maybeSingle();
        const { error } = await supabase
          .from('live_gifts')
          .insert({ ...row, id, created_by: uid, sort_order: ((last as any)?.sort_order ?? 0) + 1 });
        if (error) throw error;
      }
    } catch (e) {
      await removeFromBucket('catalog', uploaded);
      throw friendly(e, 'Não foi possível salvar o presente.');
    }

    await removeFromBucket('catalog', stale);
  },

  async setActive(id: string, active: boolean): Promise<void> {
    const { error } = await supabase.from('live_gifts').update({ active }).eq('id', id);
    if (error) throw friendly(error, 'Não foi possível alterar.');
  },

  async remove(g: Pick<CatalogLiveGift, 'id' | 'imagePath' | 'videoPath'>): Promise<void> {
    const { error } = await supabase.from('live_gifts').delete().eq('id', g.id);
    if (error) throw friendly(error, 'Não foi possível excluir.');
    await removeFromBucket('catalog', [g.imagePath, g.videoPath]);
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

/** Teto de tamanho para envio por usuário comum (admin pode até o limite do bucket) */
export const USER_SOUND_MAX_BYTES = 15 * 1024 * 1024;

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

  /**
   * Envia o arquivo e cadastra a música. Vale para qualquer usuário logado:
   * admin grava em `library/`, usuário comum em `users/<id>/`. Entra no catálogo de todos.
   */
  async upload(params: {
    uri: string;
    fileName: string;
    contentType: string;
    sizeBytes?: number;
    meta: SoundMetaInput;
  }): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Faça login para continuar.');
    const title = params.meta.title.trim();
    if (!title) throw new Error('Informe o título da música.');

    const admin = await adminService.isAdmin();
    if (!admin && params.sizeBytes && params.sizeBytes > USER_SOUND_MAX_BYTES) {
      throw new Error('Arquivo muito grande. O limite é 15 MB por música.');
    }

    const ext = fileExt(params.fileName, 'mp3');
    const id = `snd_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const path = admin ? `library/${id}.${ext}` : `users/${uid}/${id}.${ext}`;

    let url: string;
    try {
      url = await uploadLocalFile({
        bucket: 'sounds',
        path,
        uri: params.uri,
        contentType: params.contentType || 'audio/mpeg',
        upsert: false,
      });
    } catch (e) {
      throw friendly(e, 'Não foi possível enviar o arquivo.');
    }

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
      await removeFromBucket('sounds', [path]);
      throw friendly(error, 'Não foi possível salvar a música.');
    }
  },

  async updateMeta(id: string, meta: SoundMetaInput): Promise<void> {
    const title = meta.title.trim();
    if (!title) throw new Error('Informe o título da música.');
    const { error } = await supabase
      .from('sounds')
      .update({ title, artist: meta.artist.trim(), category: meta.category, emoji: SOUND_EMOJIS[meta.category] || '🎵' })
      .eq('id', id);
    if (error) throw friendly(error, 'Não foi possível salvar.');
  },

  async setActive(id: string, active: boolean): Promise<void> {
    const { error } = await supabase.from('sounds').update({ active }).eq('id', id);
    if (error) throw friendly(error, 'Não foi possível alterar.');
  },

  /** Admin apaga qualquer uma; usuário comum só as que ele enviou (garantido por RLS). */
  async remove(sound: Pick<CatalogSound, 'id' | 'storagePath'>): Promise<void> {
    const { error } = await supabase.from('sounds').delete().eq('id', sound.id);
    if (error) throw friendly(error, 'Não foi possível excluir.');
    await removeFromBucket('sounds', [sound.storagePath]);
  },
};
