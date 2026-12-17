/**
 * Escolhe o provedor de LIVE: Daily (nativo RN) → LiveKit (fallback embed).
 */
import {
  isLiveKitConfigured,
  createLiveKitSession,
  joinLiveKitSession,
  joinLiveKitAsGuest,
} from './livekitService';
import {
  isDailyConfigured,
  createDailyRoom,
  createDailyMeetingToken,
  ensureDailyRoomNoPrejoin,
  buildDailyEmbedUrl,
  deleteDailyRoom,
} from './dailyService';

export type LiveProviderName = 'livekit' | 'daily' | 'local';

export type PreparedLiveRoom = {
  provider: LiveProviderName;
  roomName: string;
  roomUrl: string;
  /** Token de reunião Daily (join nativo). */
  token?: string;
  /** URL Prebuilt (só fallback). Preferir NativeDailyCall + roomUrl/token. */
  embedUrl: string;
};

export function getPreferredLiveProvider(): LiveProviderName {
  // Daily RN SDK = LIVE dentro do app (sem Safari)
  if (isDailyConfigured()) return 'daily';
  if (isLiveKitConfigured()) return 'livekit';
  return 'local';
}

export function isAnyLiveProviderConfigured(): boolean {
  return getPreferredLiveProvider() !== 'local';
}

export async function prepareHostLiveRoom(params: {
  roomName: string;
  displayName: string;
}): Promise<PreparedLiveRoom> {
  const preferred = getPreferredLiveProvider();

  if (preferred === 'daily') {
    const room = await createDailyRoom(params.roomName);
    await ensureDailyRoomNoPrejoin(room.name).catch(() => {});
    const token = await createDailyMeetingToken({
      roomName: room.name,
      userName: params.displayName,
      isOwner: true,
      enablePrejoinUi: false,
      canSend: true,
      startVideoOff: false,
      startAudioOff: false,
    });
    return {
      provider: 'daily',
      roomName: room.name,
      roomUrl: room.url,
      token,
      embedUrl: buildDailyEmbedUrl(room.url, params.displayName, true, token),
    };
  }

  if (preferred === 'livekit') {
    const session = await createLiveKitSession({
      roomName: params.roomName,
      displayName: params.displayName,
      asHost: true,
    });
    return {
      provider: 'livekit',
      roomName: session.roomName,
      roomUrl: session.url,
      embedUrl: session.embedUrl,
    };
  }

  throw new Error(
    'Nenhum provedor de LIVE configurado. Defina EXPO_PUBLIC_DAILY_API_KEY (recomendado) ou EXPO_PUBLIC_LIVEKIT_URL.'
  );
}

export async function prepareViewerLiveRoom(params: {
  roomName: string;
  roomUrl?: string;
  provider?: LiveProviderName;
  displayName: string;
}): Promise<PreparedLiveRoom> {
  const isDailyRoom =
    params.provider === 'daily' || !!params.roomUrl?.includes('daily.co');

  // Nunca manda viewer Daily pra LiveKit (sala vazia = tela preta)
  if (isDailyRoom && params.roomUrl) {
    await ensureDailyRoomNoPrejoin(params.roomName).catch(() => {});
    let token: string | undefined;
    try {
      token = await createDailyMeetingToken({
        roomName: params.roomName,
        userName: params.displayName,
        isOwner: false,
        enablePrejoinUi: false,
        canSend: true,
        startVideoOff: true,
        startAudioOff: true,
      });
    } catch (e) {
      console.warn('Daily viewer token falhou, entrando sem token:', e);
    }
    return {
      provider: 'daily',
      roomName: params.roomName,
      roomUrl: params.roomUrl,
      token,
      embedUrl: buildDailyEmbedUrl(params.roomUrl, params.displayName, false, token),
    };
  }

  const provider = params.provider || getPreferredLiveProvider();

  if (provider === 'livekit' && isLiveKitConfigured()) {
    const session = await joinLiveKitSession({
      roomName: params.roomName,
      displayName: params.displayName,
    });
    return {
      provider: 'livekit',
      roomName: session.roomName,
      roomUrl: session.url,
      embedUrl: session.embedUrl,
    };
  }

  if (params.roomUrl) {
    let token: string | undefined;
    try {
      token = await createDailyMeetingToken({
        roomName: params.roomName,
        userName: params.displayName,
        isOwner: false,
        enablePrejoinUi: false,
        canSend: true,
        startVideoOff: true,
        startAudioOff: true,
      });
    } catch {
      // ignore
    }
    return {
      provider: 'daily',
      roomName: params.roomName,
      roomUrl: params.roomUrl,
      token,
      embedUrl: buildDailyEmbedUrl(params.roomUrl, params.displayName, false, token),
    };
  }

  throw new Error('Sala de LIVE indisponível para assistir.');
}

/** Viewer aprovado como convidado: publica câmera na mesma sala (grid multi-pessoa). */
export async function prepareGuestLiveRoom(params: {
  roomName: string;
  roomUrl?: string;
  provider?: LiveProviderName;
  displayName: string;
}): Promise<PreparedLiveRoom> {
  const provider = params.provider || getPreferredLiveProvider();

  if (provider === 'livekit' || (!params.roomUrl?.includes('daily.co') && isLiveKitConfigured())) {
    const session = await joinLiveKitAsGuest({
      roomName: params.roomName,
      displayName: params.displayName,
    });
    return {
      provider: 'livekit',
      roomName: session.roomName,
      roomUrl: session.url,
      embedUrl: session.embedUrl,
    };
  }

  if (params.roomUrl) {
    await ensureDailyRoomNoPrejoin(params.roomName).catch(() => {});
    let token: string | undefined;
    try {
      token = await createDailyMeetingToken({
        roomName: params.roomName,
        userName: params.displayName,
        isOwner: false,
        enablePrejoinUi: false,
        canSend: true,
        startVideoOff: false,
        startAudioOff: false,
      });
    } catch {
      // ignore
    }
    return {
      provider: 'daily',
      roomName: params.roomName,
      roomUrl: params.roomUrl,
      token,
      embedUrl: buildDailyEmbedUrl(params.roomUrl, params.displayName, true, token),
    };
  }

  throw new Error('Sala de LIVE indisponível para convidado.');
}

export async function cleanupHostLiveRoom(provider: LiveProviderName, roomName: string) {
  if (provider === 'daily') {
    await deleteDailyRoom(roomName).catch(() => {});
  }
  // LiveKit: salas efêmeras; nada a deletar no client
}
