/**
 * Catálogo da galeria de áudios.
 *
 * Por enquanto usa músicas livres (SoundHelix, https://www.soundhelix.com — uso gratuito).
 * Para adicionar suas próprias músicas:
 *   1. Coloque o .mp3 em `assets/sounds/` (ex.: assets/sounds/minha_musica.mp3)
 *   2. Adicione uma entrada abaixo com `source: require('../../assets/sounds/minha_musica.mp3')`
 *      e, se quiser que ela seja usada nos posts, `url` com o link público (upload no Supabase Storage),
 *      pois o feed dos outros usuários precisa de uma URL para tocar o som.
 */

export type SoundCategory = 'trending' | 'pop' | 'chill' | 'energy' | 'epic' | 'dance';

export interface SoundTrack {
  id: string;
  title: string;
  artist: string;
  category: SoundCategory;
  /** Duração aproximada em segundos (apenas informativa) */
  duration: number;
  /** URL pública – é o que fica salvo no post */
  url: string;
  /** Cor da capa gerada */
  color: string;
  emoji: string;
}

const sh = (n: number) => `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${n}.mp3`;

export const SOUND_CATEGORIES: { key: 'all' | 'favorites' | SoundCategory; label: string }[] = [
  { key: 'all', label: 'Para você' },
  { key: 'favorites', label: 'Favoritos' },
  { key: 'trending', label: 'Em alta' },
  { key: 'pop', label: 'Pop' },
  { key: 'dance', label: 'Dance' },
  { key: 'energy', label: 'Energia' },
  { key: 'chill', label: 'Chill' },
  { key: 'epic', label: 'Épico' },
];

export const SOUND_CATALOG: SoundTrack[] = [
  { id: 'sh-1', title: 'Boom Boom Tika', artist: 'SoundHelix', category: 'trending', duration: 360, url: sh(1), color: '#FF2D75', emoji: '🔥' },
  { id: 'sh-2', title: 'Neon Nights', artist: 'SoundHelix', category: 'dance', duration: 330, url: sh(2), color: '#7B2FFF', emoji: '🌃' },
  { id: 'sh-3', title: 'Verão Eterno', artist: 'SoundHelix', category: 'pop', duration: 300, url: sh(3), color: '#FFB020', emoji: '☀️' },
  { id: 'sh-4', title: 'Pulse', artist: 'SoundHelix', category: 'energy', duration: 320, url: sh(4), color: '#00C2FF', emoji: '⚡' },
  { id: 'sh-5', title: 'Slow Motion', artist: 'SoundHelix', category: 'chill', duration: 340, url: sh(5), color: '#3DDC97', emoji: '🌿' },
  { id: 'sh-6', title: 'Cinematic Rise', artist: 'SoundHelix', category: 'epic', duration: 310, url: sh(6), color: '#FF5C39', emoji: '🎬' },
  { id: 'sh-7', title: 'Groove do Dia', artist: 'SoundHelix', category: 'pop', duration: 350, url: sh(7), color: '#FF77E9', emoji: '💃' },
  { id: 'sh-8', title: 'Festa Total', artist: 'SoundHelix', category: 'dance', duration: 370, url: sh(8), color: '#E91E63', emoji: '🎉' },
  { id: 'sh-9', title: 'Madrugada', artist: 'SoundHelix', category: 'chill', duration: 330, url: sh(9), color: '#5C6BC0', emoji: '🌙' },
  { id: 'sh-10', title: 'Ritmo Quente', artist: 'SoundHelix', category: 'trending', duration: 345, url: sh(10), color: '#FF3D00', emoji: '🥁' },
  { id: 'sh-11', title: 'Ondas', artist: 'SoundHelix', category: 'chill', duration: 360, url: sh(11), color: '#26C6DA', emoji: '🌊' },
  { id: 'sh-12', title: 'Heroico', artist: 'SoundHelix', category: 'epic', duration: 300, url: sh(12), color: '#FFC107', emoji: '🦸' },
  { id: 'sh-13', title: 'Turbo', artist: 'SoundHelix', category: 'energy', duration: 320, url: sh(13), color: '#00E676', emoji: '🚀' },
  { id: 'sh-14', title: 'Pista Cheia', artist: 'SoundHelix', category: 'dance', duration: 335, url: sh(14), color: '#AA00FF', emoji: '🪩' },
  { id: 'sh-15', title: 'Viral Beat', artist: 'SoundHelix', category: 'trending', duration: 310, url: sh(15), color: '#FF1744', emoji: '📈' },
  { id: 'sh-16', title: 'Brisa Leve', artist: 'SoundHelix', category: 'pop', duration: 325, url: sh(16), color: '#F48FB1', emoji: '🌸' },
  { id: 'sh-17', title: 'Final Boss', artist: 'SoundHelix', category: 'epic', duration: 315, url: sh(17), color: '#D500F9', emoji: '👑' },
];

export function getSoundById(id?: string | null): SoundTrack | undefined {
  if (!id) return undefined;
  return SOUND_CATALOG.find((s) => s.id === id);
}

export function formatSoundDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
