import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

const FAVORITES_KEY = '@tikaboom_sound_favorites';

let audioModeReady = false;

/** Garante que o áudio toca mesmo com o iPhone no silencioso e mistura com outros sons. */
export async function ensureAudioMode(): Promise<void> {
  if (audioModeReady) return;
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
    });
    audioModeReady = true;
  } catch {
    // não bloqueia a reprodução
  }
}

/* ------------------------------------------------------------------ */
/* Favoritos                                                           */
/* ------------------------------------------------------------------ */

export async function loadFavoriteSounds(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(FAVORITES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveFavoriteSounds(ids: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

/* ------------------------------------------------------------------ */
/* Prévia na galeria (um único player compartilhado)                    */
/* ------------------------------------------------------------------ */

type PreviewState = { playingId: string | null; loadingId: string | null };
type Listener = (s: PreviewState) => void;

let previewPlayer: AudioPlayer | null = null;
let previewSub: { remove: () => void } | null = null;
let state: PreviewState = { playingId: null, loadingId: null };
const listeners = new Set<Listener>();

function emit(next: Partial<PreviewState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l(state));
}

export const soundPreview = {
  getState: () => state,

  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    listener(state);
    return () => {
      listeners.delete(listener);
    };
  },

  async toggle(id: string, url: string): Promise<void> {
    if (state.playingId === id || state.loadingId === id) {
      this.stop();
      return;
    }
    await ensureAudioMode();
    try {
      emit({ loadingId: id, playingId: null });
      if (!previewPlayer) {
        previewPlayer = createAudioPlayer(url);
      } else {
        previewPlayer.pause();
        previewPlayer.replace(url);
      }
      previewSub?.remove();
      previewSub = previewPlayer.addListener('playbackStatusUpdate', (status) => {
        if (status.didJustFinish) {
          emit({ playingId: null, loadingId: null });
          return;
        }
        if (state.loadingId === id && status.playing) {
          emit({ playingId: id, loadingId: null });
        }
      });
      previewPlayer.loop = true;
      previewPlayer.volume = 1;
      previewPlayer.play();
      // fallback: se o status não vier, considera tocando
      setTimeout(() => {
        if (state.loadingId === id) emit({ playingId: id, loadingId: null });
      }, 2500);
    } catch {
      emit({ playingId: null, loadingId: null });
    }
  },

  stop(): void {
    try {
      previewPlayer?.pause();
    } catch {
      // ignore
    }
    emit({ playingId: null, loadingId: null });
  },

  release(): void {
    const p = previewPlayer;
    previewPlayer = null;
    try {
      previewSub?.remove();
    } catch {
      // ignore
    }
    previewSub = null;
    if (p) {
      try {
        p.pause();
        p.volume = 0; // remove() sozinho não para o áudio nativo
      } catch {
        // ignore
      }
      try {
        p.remove();
      } catch {
        // ignore
      }
    }
    emit({ playingId: null, loadingId: null });
  },
};

/* ------------------------------------------------------------------ */
/* Player de trilha (gravação e feed)                                  */
/* ------------------------------------------------------------------ */

export interface TrackPlayer {
  play: (fromStart?: boolean) => void;
  pause: () => void;
  release: () => void;
}

/**
 * Todos os players de trilha ativos.
 * IMPORTANTE: no expo-audio, `player.remove()` NÃO para o áudio — o player nativo só
 * pausa quando o objeto é coletado pelo GC. Por isso sempre pausamos antes de remover
 * e mantemos esta lista para conseguir calar tudo de uma vez.
 */
const activeTracks = new Set<TrackPlayer>();

/** Para imediatamente qualquer música tocando (feed, gravação e prévia da galeria). */
export function stopAllSounds(): void {
  Array.from(activeTracks).forEach((t) => t.release());
  soundPreview.release();
}

/** Cria um player independente da prévia (usado na gravação e no feed). */
export function createTrackPlayer(url: string, opts?: { volume?: number; loop?: boolean }): TrackPlayer {
  void ensureAudioMode();
  let player: AudioPlayer | null = null;
  try {
    player = createAudioPlayer(url);
    player.loop = opts?.loop ?? true;
    player.volume = opts?.volume ?? 1;
  } catch {
    player = null;
  }
  const track: TrackPlayer = {
    play(fromStart = false) {
      try {
        if (fromStart) void player?.seekTo(0);
        player?.play();
      } catch {
        // ignore
      }
    },
    pause() {
      try {
        player?.pause();
      } catch {
        // ignore
      }
    },
    release() {
      activeTracks.delete(track);
      const p = player;
      player = null;
      if (!p) return;
      try {
        p.pause();
        p.volume = 0; // garante silêncio até o player nativo ser liberado
      } catch {
        // ignore
      }
      try {
        p.remove();
      } catch {
        // ignore
      }
    },
  };
  activeTracks.add(track);
  return track;
}
