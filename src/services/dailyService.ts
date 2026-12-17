/**
 * Daily.co — salas de vídeo para LIVE (WebView / Prebuilt).
 *
 * 1) https://dashboard.daily.co → API key
 * 2) EXPO_PUBLIC_DAILY_API_KEY no .env
 */

import Constants from 'expo-constants';

const DAILY_API = 'https://api.daily.co/v1';

export function getDailyApiKey(): string {
  const fromEnv = (process.env.EXPO_PUBLIC_DAILY_API_KEY || '').trim();
  if (fromEnv) return fromEnv;
  const fromExtra = (Constants.expoConfig?.extra?.dailyApiKey || '').trim();
  return fromExtra;
}

export function isDailyConfigured(): boolean {
  return getDailyApiKey().length > 10;
}

export function getDailyDomain(): string {
  const d = (process.env.EXPO_PUBLIC_DAILY_DOMAIN || '').trim();
  if (d) return d.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return '';
}

export type DailyRoom = {
  name: string;
  url: string;
};

type CreateRoomOpts = {
  /** private = só quem tem meeting token entra (câmeras CFTV) */
  privacy?: 'public' | 'private';
};

/** Cria sala sem pré-join (sem "Enter your name") */
export async function createDailyRoom(
  roomName: string,
  opts: CreateRoomOpts = {}
): Promise<DailyRoom> {
  const apiKey = getDailyApiKey();
  if (!apiKey) {
    throw new Error('Daily não configurado. Adicione EXPO_PUBLIC_DAILY_API_KEY no .env');
  }

  const safeName = roomName.slice(0, 60).replace(/[^a-zA-Z0-9_-]/g, '-');
  const privacy = opts.privacy ?? 'public';

  const res = await fetch(`${DAILY_API}/rooms`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: safeName,
      privacy,
      properties: {
        exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
        enable_chat: false,
        start_video_off: false,
        start_audio_off: privacy === 'private',
        enable_screenshare: false,
        // Sem pré-join — join nativo via Daily RN SDK
        enable_prejoin_ui: false,
        // Menos UI do Daily — controles ficam no app TikaBoom
        enable_people_ui: false,
        enable_network_ui: false,
        enable_emoji_reactions: false,
        enable_hand_raising: false,
        owner_only_broadcast: false,
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    if (res.status === 400 && text.toLowerCase().includes('already')) {
      const existing = await getDailyRoom(safeName);
      await ensureDailyRoomNoPrejoin(safeName).catch(() => {});
      return existing;
    }
    throw new Error(`Daily criar sala falhou (${res.status}): ${text}`);
  }

  const data = await res.json();
  return { name: data.name, url: data.url };
}

/** Sala privada para câmera de segurança do usuário */
export async function createPrivateCameraRoom(roomName: string): Promise<DailyRoom> {
  return createDailyRoom(roomName, { privacy: 'private' });
}

/** Garante que salas antigas também fiquem sem pré-join */
export async function ensureDailyRoomNoPrejoin(roomName: string): Promise<void> {
  const apiKey = getDailyApiKey();
  if (!apiKey) return;
  await fetch(`${DAILY_API}/rooms/${encodeURIComponent(roomName)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        enable_prejoin_ui: false,
        start_video_off: false,
        start_audio_off: false,
        enable_chat: false,
        enable_people_ui: false,
        enable_network_ui: false,
        enable_emoji_reactions: false,
        enable_hand_raising: false,
        owner_only_broadcast: false,
      },
    }),
  }).catch(() => {});
}

export async function getDailyRoom(roomName: string): Promise<DailyRoom> {
  const apiKey = getDailyApiKey();
  const res = await fetch(`${DAILY_API}/rooms/${encodeURIComponent(roomName)}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) {
    throw new Error(`Daily sala não encontrada: ${roomName}`);
  }
  const data = await res.json();
  return { name: data.name, url: data.url };
}

/** Token com user_name → pula "Enter your name" e identifica o participante */
export async function createDailyMeetingToken(params: {
  roomName: string;
  userName: string;
  isOwner?: boolean;
  /** Viewer: false pra não pedir nome. Host: true pra liberar câmera com toque. */
  enablePrejoinUi?: boolean;
  /** false = só assiste (sem câmera). true = pode publicar (host/convidado). */
  canSend?: boolean;
  startVideoOff?: boolean;
  startAudioOff?: boolean;
}): Promise<string> {
  const apiKey = getDailyApiKey();
  if (!apiKey) throw new Error('Daily não configurado');

  const canSend = params.canSend !== false;
  const startVideoOff = params.startVideoOff ?? false;
  const startAudioOff = params.startAudioOff ?? false;

  const res = await fetch(`${DAILY_API}/meeting-tokens`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        room_name: params.roomName,
        user_name: (params.userName || 'TikaBoom').slice(0, 40),
        is_owner: !!params.isOwner,
        enable_screenshare: false,
        start_video_off: startVideoOff,
        start_audio_off: startAudioOff,
        enable_prejoin_ui: params.enablePrejoinUi ?? false,
        permissions: {
          canSend: canSend
            ? true
            : [],
        },
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Daily token falhou (${res.status}): ${text}`);
  }

  const data = await res.json();
  if (!data?.token) throw new Error('Daily token vazio');
  return data.token as string;
}

export async function deleteDailyRoom(roomName: string): Promise<void> {
  const apiKey = getDailyApiKey();
  if (!apiKey) return;
  await fetch(`${DAILY_API}/rooms/${encodeURIComponent(roomName)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${apiKey}` },
  }).catch(() => {});
}

export async function listDailyRooms(): Promise<DailyRoom[]> {
  const apiKey = getDailyApiKey();
  if (!apiKey) return [];

  const res = await fetch(`${DAILY_API}/rooms?limit=50`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) {
    console.warn('Daily list rooms failed:', res.status);
    return [];
  }
  const data = await res.json();
  const rooms = (data.data || data || []) as any[];
  return rooms
    .filter((r) => r?.name && r?.url && String(r.name).startsWith('tb_'))
    .map((r) => ({ name: r.name as string, url: r.url as string }));
}

/** URL do Prebuilt com nome + token (sem pedido de nome no meio da tela) */
export function buildDailyEmbedUrl(
  roomUrl: string,
  userName: string,
  isOwner: boolean,
  meetingToken?: string
): string {
  const url = new URL(roomUrl);
  const name = (userName || 'TikaBoom').slice(0, 40);
  url.searchParams.set('userName', name);
  if (meetingToken) {
    url.searchParams.set('t', meetingToken);
  }
  if (isOwner) {
    url.searchParams.set('showLeaveButton', 'false');
  }
  return url.toString();
}
