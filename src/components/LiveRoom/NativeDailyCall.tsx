/**
 * LIVE nativa via Daily RN SDK (createCallObject + DailyMediaView).
 * Android: SurfaceView fica ATRÁS de Views opacas/elevation — wrappers transparentes + absoluteFill.
 */
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  StyleProp,
  Platform,
  Dimensions,
} from 'react-native';
import Constants from 'expo-constants';

type DailyParticipant = {
  session_id: string;
  local: boolean;
  user_name?: string;
  video?: boolean;
  audio?: boolean;
  videoTrack?: any;
  audioTrack?: any;
  tracks?: {
    video?: { state?: string; track?: any; persistentTrack?: any };
    audio?: { state?: string; track?: any; persistentTrack?: any };
  };
};

export type LiveChatMessage = {
  id: string;
  from: string;
  text: string;
  at: number;
};

export type LiveRoomPerson = {
  sessionId: string;
  userName: string;
  local: boolean;
  publishing: boolean;
};

export type NativeDailyCallHandle = {
  cycleCamera: () => Promise<void>;
  setTorch: (on: boolean) => Promise<boolean>;
  sendChat: (text: string) => boolean;
  setPublishing: (on: boolean) => Promise<void>;
};

type Props = {
  roomUrl: string;
  token?: string | null;
  userName?: string;
  /** Host / convidado: publica câmera+mic. Viewer: só assiste. */
  publish?: boolean;
  style?: StyleProp<ViewStyle>;
  onJoined?: () => void;
  onError?: (message: string) => void;
  onLeft?: () => void;
  /** Remotes na sala (exclui local) — útil para contagem ao vivo */
  onRemoteCountChange?: (count: number) => void;
  onParticipantsChange?: (people: LiveRoomPerson[]) => void;
  onChatMessage?: (msg: LiveChatMessage) => void;
};

function isExpoGo(): boolean {
  return Constants.appOwnership === 'expo';
}

function pickTrack(
  participant: DailyParticipant | undefined,
  kind: 'video' | 'audio'
): any | null {
  if (!participant) return null;
  const legacy = kind === 'video' ? participant.videoTrack : participant.audioTrack;
  if (legacy) return legacy;
  const state = participant.tracks?.[kind];
  if (!state) return null;
  if (state.state === 'playable' && state.track) return state.track;
  return state.persistentTrack || state.track || null;
}

export const NativeDailyCall = forwardRef<NativeDailyCallHandle, Props>(function NativeDailyCall(
  {
    roomUrl,
    token,
    userName,
    publish = false,
    style,
    onJoined,
    onError,
    onLeft,
    onRemoteCountChange,
    onParticipantsChange,
    onChatMessage,
  },
  ref
) {
  const callRef = useRef<any>(null);
  const [participants, setParticipants] = useState<DailyParticipant[]>([]);
  const [status, setStatus] = useState<'booting' | 'joining' | 'joined' | 'error'>('booting');
  const [errorMsg, setErrorMsg] = useState('');
  const [DailyMediaView, setDailyMediaView] = useState<React.ComponentType<any> | null>(null);
  const [layout, setLayout] = useState(() => {
    const { width, height } = Dimensions.get('window');
    return { width, height };
  });
  const chatCb = useRef(onChatMessage);
  chatCb.current = onChatMessage;
  const remoteCb = useRef(onRemoteCountChange);
  remoteCb.current = onRemoteCountChange;
  const peopleCb = useRef(onParticipantsChange);
  peopleCb.current = onParticipantsChange;
  const publishRef = useRef(publish);
  publishRef.current = publish;

  useImperativeHandle(ref, () => ({
    async cycleCamera() {
      const call = callRef.current;
      if (!call) throw new Error('Câmera ainda não conectou.');
      if (typeof call.cycleCamera === 'function') {
        await call.cycleCamera();
        return;
      }
      throw new Error('Virar câmera não disponível neste aparelho.');
    },
    async setTorch(on: boolean) {
      const call = callRef.current;
      if (!call) return false;
      try {
        if (typeof call.setCamera === 'function') {
          // Algumas builds Daily expõem torch via setCamera / updateInputSettings
          await call.setCamera({ torch: on }).catch(() => null);
        }
        if (typeof call.updateInputSettings === 'function') {
          await call.updateInputSettings({ video: { settings: { torch: on } } }).catch(() => null);
        }
        // Fallback experimental
        if (typeof (call as any).setLocalVideoTorch === 'function') {
          await (call as any).setLocalVideoTorch(on);
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    sendChat(text: string) {
      const call = callRef.current;
      const trimmed = text.trim();
      if (!call || !trimmed) return false;
      try {
        call.sendAppMessage(
          { type: 'live_chat', text: trimmed.slice(0, 240), from: userName || 'TikaBoom' },
          '*'
        );
        return true;
      } catch {
        return false;
      }
    },
    async setPublishing(on: boolean) {
      const call = callRef.current;
      if (!call) return;
      await call.setLocalVideo(on);
      await call.setLocalAudio(on);
    },
  }));

  useEffect(() => {
    let cancelled = false;
    let call: any = null;

    const syncParticipants = (c: any) => {
      try {
        const map = c.participants?.() || {};
        const list = Object.values(map) as DailyParticipant[];
        if (!cancelled) {
          setParticipants(list);
          const remotes = list.filter((p) => !p.local).length;
          remoteCb.current?.(remotes);
          peopleCb.current?.(
            list.map((p) => ({
              sessionId: p.session_id,
              userName: (p.user_name || 'Espectador').slice(0, 40),
              local: !!p.local,
              publishing: !!pickTrack(p, 'video'),
            }))
          );
        }
      } catch {
        // ignore
      }
    };

    (async () => {
      if (!roomUrl) {
        setStatus('error');
        setErrorMsg('Sala sem URL');
        return;
      }

      if (isExpoGo()) {
        const msg =
          'LIVE nativa não roda no Expo Go. Instale o APK TikaBoom (build EAS) para transmitir e assistir dentro do app.';
        setStatus('error');
        setErrorMsg(msg);
        onError?.(msg);
        return;
      }

      try {
        setStatus('joining');
        const DailyMod = await import('@daily-co/react-native-daily-js');
        const Daily = DailyMod.default;
        const MediaView = DailyMod.DailyMediaView;
        if (cancelled) return;
        setDailyMediaView(() => MediaView);

        const shouldPublish = publishRef.current;
        // Evita dois CallObjects (StrictMode / remount rápido) — crash nativo no Android
        if (callRef.current) {
          try {
            await callRef.current.leave().catch(() => {});
            callRef.current.destroy();
          } catch {
            // ignore
          }
          callRef.current = null;
        }
        call = Daily.createCallObject({
          audioSource: shouldPublish,
          videoSource: shouldPublish,
        });
        callRef.current = call;

        const events = [
          'joined-meeting',
          'participant-joined',
          'participant-updated',
          'participant-left',
          'track-started',
          'track-stopped',
        ] as const;

        for (const ev of events) {
          call.on(ev, () => syncParticipants(call));
        }

        call.on('app-message', (ev: any) => {
          const data = ev?.data;
          if (!data || data.type !== 'live_chat' || typeof data.text !== 'string') return;
          const from =
            (typeof data.from === 'string' && data.from) ||
            ev?.fromId ||
            'Espectador';
          chatCb.current?.({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            from: String(from).slice(0, 40),
            text: data.text.slice(0, 240),
            at: Date.now(),
          });
        });

        call.on('error', (ev: any) => {
          const msg = ev?.errorMsg || ev?.error?.msg || 'Erro na conexão Daily';
          if (!cancelled) {
            setStatus('error');
            setErrorMsg(msg);
            onError?.(msg);
          }
        });

        await call.join({
          url: roomUrl.split('?')[0],
          token: token || undefined,
          userName: (userName || 'TikaBoom').slice(0, 40),
          startVideoOff: !shouldPublish,
          startAudioOff: !shouldPublish,
        });

        if (cancelled) {
          try {
            await call.leave();
            call.destroy();
          } catch {
            // ignore
          }
          return;
        }

        if (shouldPublish) {
          try {
            await call.setLocalVideo(true);
            await call.setLocalAudio(true);
          } catch (e) {
            console.warn('Daily setLocalVideo/Audio:', e);
          }
        }

        syncParticipants(call);
        setStatus('joined');
        onJoined?.();
      } catch (e: any) {
        const msg =
          e?.message ||
          'Falha ao iniciar Daily nativo. Use o APK EAS (não Expo Go).';
        console.warn('NativeDailyCall:', e);
        if (!cancelled) {
          setStatus('error');
          setErrorMsg(msg);
          onError?.(msg);
        }
      }
    })();

    return () => {
      cancelled = true;
      const c = callRef.current || call;
      callRef.current = null;
      if (c) {
        c.leave()
          .catch(() => {})
          .finally(() => {
            try {
              c.destroy();
            } catch {
              // ignore
            }
            onLeft?.();
          });
      }
    };
    // publish muda sem derrubar a sala — ver effect abaixo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomUrl, token, userName]);

  useEffect(() => {
    const call = callRef.current;
    if (!call || status !== 'joined') return;
    call.setLocalVideo(publish).catch((e: unknown) => {
      console.warn('Daily setLocalVideo:', e);
    });
    call.setLocalAudio(publish).catch((e: unknown) => {
      console.warn('Daily setLocalAudio:', e);
    });
  }, [publish, status]);

  const tiles = useMemo(() => {
    const localP = participants.find((p) => p.local);
    const remotesWithVideo = participants.filter((p) => !p.local && !!pickTrack(p, 'video'));
    // Android: DailyMediaView com track null pode crashar o processo.
    if (publish && localP) return [localP, ...remotesWithVideo];
    if (remotesWithVideo.length) return remotesWithVideo;
    return [];
  }, [participants, publish]);

  if (status === 'error') {
    return (
      <View style={[styles.root, styles.center, style]}>
        <Text style={styles.errorTitle}>LIVE</Text>
        <Text style={styles.errorText}>{errorMsg}</Text>
      </View>
    );
  }

  if (status !== 'joined' || !DailyMediaView || tiles.length === 0) {
    return (
      <View style={[styles.root, styles.center, style]}>
        <ActivityIndicator color="#C0F93C" size="large" />
        <Text style={styles.hint}>
          {status === 'joining' || status === 'booting'
            ? 'Entrando na LIVE…'
            : 'Preparando câmera…'}
        </Text>
      </View>
    );
  }

  const split = tiles.length > 1;
  const twoCol = tiles.length > 2;

  return (
    <View
      style={[styles.root, style]}
      collapsable={false}
      pointerEvents="none"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
          setLayout((prev) =>
            prev.width === width && prev.height === height ? prev : { width, height }
          );
        }
      }}
    >
      <View
        style={[
          styles.grid,
          split && !twoCol ? styles.gridSplit : null,
          twoCol ? styles.gridWrap : null,
        ]}
      >
        {tiles.map((p, index) => {
          const video = pickTrack(p, 'video');
          const audio = p.local ? null : pickTrack(p, 'audio');
          const tileW = twoCol ? Math.floor(layout.width / 2) : layout.width;
          const tileH = twoCol
            ? Math.floor(layout.height / Math.ceil(tiles.length / 2))
            : split
              ? Math.floor(layout.height / tiles.length)
              : layout.height;
          return (
            <View
              key={p.session_id}
              style={[styles.tile, { width: tileW || '100%', height: tileH || '100%' }]}
              collapsable={false}
            >
              {video ? (
                <DailyMediaView
                  videoTrack={video}
                  audioTrack={audio || false}
                  mirror={!!p.local}
                  objectFit="cover"
                  zOrder={Platform.OS === 'android' ? index + 1 : 0}
                  style={{ width: '100%', height: '100%', backgroundColor: '#000' }}
                />
              ) : (
                <View style={styles.tilePlaceholder}>
                  <ActivityIndicator color="#C0F93C" />
                  <Text style={styles.tilePlaceholderText}>
                    {p.local ? 'Abrindo câmera…' : 'Conectando…'}
                  </Text>
                </View>
              )}
              <View style={styles.nameTag} pointerEvents="none">
                <Text style={styles.nameTagText} numberOfLines={1}>
                  {p.local ? 'Você' : p.user_name || 'Convidado'}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  video: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
  },
  grid: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
  },
  gridSplit: {
    flexDirection: 'column',
  },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  tile: {
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  tileFill: {
    ...StyleSheet.absoluteFillObject,
  },
  tileSplit: {
    flex: 1,
    width: '100%',
  },
  nameTag: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    maxWidth: '72%',
  },
  nameTagText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  hint: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
    textAlign: 'center',
  },
  errorTitle: {
    color: '#C0F93C',
    fontWeight: '800',
    fontSize: 16,
  },
  errorText: {
    color: '#fff',
    textAlign: 'center',
    fontSize: 13,
  },
  overlayHint: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tilePlaceholder: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  tilePlaceholderText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
  },
});

export default NativeDailyCall;
