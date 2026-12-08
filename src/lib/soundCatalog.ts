/**
 * Catálogo da galeria de áudios.
 *
 * - Mixkit Stock Music: royalty-free, uso comercial em apps/redes (sem atribuição obrigatória).
 *   Licença: https://mixkit.co/license/#musicFree
 * - SoundHelix: mantido como biblioteca anterior (uso gratuito dos exemplos).
 *
 * Novas faixas oficiais: adicione aqui E na migration `sounds` (ou via Painel Admin).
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
  /** Linha de atribuição (ex.: SoundFreely) — obrigatória quando a licença exige */
  credit?: string;
  /** Página da faixa (fonte externa) */
  pageUrl?: string;
  /** Origem da faixa no picker */
  source?: 'local' | 'soundfreely' | 'upload';
}

const sh = (n: number) => `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${n}.mp3`;
const mk = (id: number) => `https://assets.mixkit.co/music/${id}/${id}.mp3`;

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

/** Mixkit primeiro (mais “música de verdade”); SoundHelix preservado no final. */
export const SOUND_CATALOG: SoundTrack[] = [
  // —— Mixkit (royalty-free) ——
  { id: 'mk-745', title: 'House Vibez', artist: 'Lily J', category: 'trending', duration: 150, url: mk(745), color: '#FF2D75', emoji: '🔥' },
  { id: 'mk-403', title: 'NBA Type Beat', artist: 'Arulo', category: 'trending', duration: 140, url: mk(403), color: '#FF1744', emoji: '📈' },
  { id: 'mk-841', title: 'Tonight', artist: 'Michael Ramir C.', category: 'trending', duration: 155, url: mk(841), color: '#7B2FFF', emoji: '✨' },
  { id: 'mk-371', title: 'Cat Walk', artist: 'Arulo', category: 'dance', duration: 145, url: mk(371), color: '#E91E63', emoji: '🐱' },
  { id: 'mk-621', title: 'Ukulele Smile', artist: 'Mixkit', category: 'pop', duration: 130, url: mk(621), color: '#FFB020', emoji: '☀️' },
  { id: 'mk-5', title: 'Happy Days', artist: 'Mixkit', category: 'pop', duration: 120, url: mk(5), color: '#F48FB1', emoji: '😊' },
  { id: 'mk-1116', title: 'Pick It Up', artist: 'Mixkit', category: 'energy', duration: 135, url: mk(1116), color: '#00E676', emoji: '🚀' },
  { id: 'mk-851', title: 'Me and You', artist: 'Mixkit', category: 'chill', duration: 160, url: mk(851), color: '#3DDC97', emoji: '💚' },
  { id: 'mk-420', title: 'Acid Party', artist: 'Arulo', category: 'dance', duration: 150, url: mk(420), color: '#AA00FF', emoji: '🪩' },
  { id: 'mk-676', title: 'Epical Drums', artist: 'Grigoriy Nuzhny', category: 'epic', duration: 140, url: mk(676), color: '#FFC107', emoji: '🥁' },
  { id: 'mk-706', title: 'Games Music', artist: 'Grigoriy Nuzhny', category: 'energy', duration: 130, url: mk(706), color: '#00C2FF', emoji: '🎮' },
  { id: 'mk-64', title: 'Dark Shadows', artist: 'Ahjay Stelino', category: 'epic', duration: 155, url: mk(64), color: '#5C6BC0', emoji: '🌑' },
  { id: 'mk-76', title: 'Epic Games', artist: 'Ahjay Stelino', category: 'epic', duration: 145, url: mk(76), color: '#FF5C39', emoji: '🎬' },
  { id: 'mk-565', title: 'Fallen', artist: 'Eugenio Mininni', category: 'chill', duration: 170, url: mk(565), color: '#26C6DA', emoji: '🌊' },
  { id: 'mk-270', title: 'Shark Thank', artist: 'Arulo', category: 'energy', duration: 125, url: mk(270), color: '#00BCD4', emoji: '⚡' },
  { id: 'mk-464', title: 'Sci-Fi Score', artist: 'Arulo', category: 'epic', duration: 150, url: mk(464), color: '#D500F9', emoji: '🛸' },
  { id: 'mk-399', title: 'Billy the Kid', artist: 'Arulo', category: 'trending', duration: 135, url: mk(399), color: '#FF3D00', emoji: '🤠' },
  { id: 'mk-370', title: 'Sparta', artist: 'Arulo', category: 'epic', duration: 140, url: mk(370), color: '#FF6D00', emoji: '⚔️' },
  { id: 'mk-791', title: 'Cupcakes', artist: 'Mixkit', category: 'pop', duration: 125, url: mk(791), color: '#FF77E9', emoji: '🧁' },
  { id: 'mk-813', title: "It's April", artist: 'Mixkit', category: 'chill', duration: 145, url: mk(813), color: '#81C784', emoji: '🌸' },
  { id: 'mk-51', title: 'Sports Highlights', artist: 'Mixkit', category: 'energy', duration: 130, url: mk(51), color: '#FFAB00', emoji: '🏆' },
  { id: 'mk-871', title: 'Fright Night', artist: 'Michael Ramir C.', category: 'epic', duration: 150, url: mk(871), color: '#7E57C2', emoji: '🦇' },
  { id: 'mk-892', title: 'Vampires in the City', artist: 'Michael Ramir C.', category: 'dance', duration: 155, url: mk(892), color: '#EC407A', emoji: '🌃' },
  { id: 'mk-686', title: 'Drum March', artist: 'Grigoriy Nuzhny', category: 'energy', duration: 135, url: mk(686), color: '#FF7043', emoji: '📣' },

  // —— SoundHelix (biblioteca anterior — mantida) ——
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
