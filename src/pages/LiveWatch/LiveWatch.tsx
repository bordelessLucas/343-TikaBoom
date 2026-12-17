import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  StatusBar,
  Modal,
  FlatList,
  Image,
  ImageSourcePropType,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Camera } from 'expo-camera';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '../../routes/NavigationContext';
import { livesService, LiveSession } from '../../services/livesService';
import {
  NativeDailyCall,
  type NativeDailyCallHandle,
  type LiveChatMessage,
  type LiveRoomPerson,
} from '../../components/LiveRoom/NativeDailyCall';
import { LiveViewersSheet } from '../../components/LiveDemoItem/LiveViewersSheet';
import { LiveTapOverlay } from '../../components/LiveTap/LiveTapOverlay';
import { LivePetOverlay } from '../../components/Pet/LivePetOverlay';
import { petService } from '../../services/petService';
import { isTapPersisted } from '../../services/liveLikesService';
import { prepareViewerLiveRoom } from '../../services/liveProvider';
import { liveGuestsService } from '../../services/liveGuestsService';
import { realGiftService } from '../../services/realGiftService';
import {
  walletService,
  InsufficientFundsError,
  coinsToCents,
  formatCents,
} from '../../services/walletService';
import { useAppDialog } from '../../components/AppDialog/AppDialog';
import type { LiveGuest, LiveGuestStatus, LivePetSnapshot } from '../../types/models';
import { auth } from '../../lib/supabase';
import { useSafePad } from '../../hooks/useSafePad';
import { KeyboardAvoid } from '../../components/KeyboardAvoid/KeyboardAvoid';
import {
  GiftEffectOverlay,
  type GiftEffectPayload,
} from '../../components/GiftEffectOverlay/GiftEffectOverlay';
import { GIFT_VIDEO_GALLERY, resolveGiftEffect } from '../../lib/giftCatalog';
import { useLiveGiftCatalog, useRealGiftCatalog } from '../../hooks/useCatalogs';
import { formatBRL } from '../../lib/realGiftCatalog';

type QuickGift = {
  id: string;
  name: string;
  price: number;
  imageUri?: ImageSourcePropType;
  /** require() local ou URL do vídeo (presentes cadastrados pelo admin) */
  videoUri?: number | string;
  isRealGift?: boolean;
  emoji?: string;
  swatch?: string;
  /** preço em centavos (presente físico) */
  priceCents?: number;
  catalogItemId?: string;
};

/** Galeria rápida = memória de presentes com vídeo de efeito */
const QUICK_GIFTS: QuickGift[] = GIFT_VIDEO_GALLERY.map((g) => ({
  id: g.id,
  name: g.name,
  price: g.price,
  imageUri: g.imageUri,
  videoUri: g.videoUri,
  isRealGift: g.isRealGift,
}));

const LIVE_ID_KEY = '@tikaboom_watching_live_id';
const LIVE_ROOM_URL_KEY = '@tikaboom_watching_live_url';
const LIVE_ROOM_NAME_KEY = '@tikaboom_watching_live_room';
const LIVE_PROVIDER_KEY = '@tikaboom_watching_live_provider';

export const LiveWatch = () => {
  const { navigate } = useNavigation();
  const safe = useSafePad(8, 8);
  const [live, setLive] = useState<LiveSession | null>(null);
  const [roomUrl, setRoomUrl] = useState('');
  const [roomToken, setRoomToken] = useState<string | null>(null);
  const [publishCam, setPublishCam] = useState(false);
  const [viewerName, setViewerName] = useState('Viewer');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [giftsOpen, setGiftsOpen] = useState(false);
  const [giftEffect, setGiftEffect] = useState<GiftEffectPayload | null>(null);
  const [liveChat, setLiveChat] = useState<LiveChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const dailyCallRef = useRef<NativeDailyCallHandle | null>(null);
  const [roomPeople, setRoomPeople] = useState<LiveRoomPerson[]>([]);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [myGuest, setMyGuest] = useState<LiveGuest | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [joiningAsGuest, setJoiningAsGuest] = useState(false);
  const sendingGiftRef = useRef(false);
  const { dialog, showDialog } = useAppDialog();
  // Presentes com vídeo que o admin cadastrou: entram na galeria de todos em tempo real
  const { gifts: remoteGifts } = useLiveGiftCatalog();
  const { items: realGiftItems } = useRealGiftCatalog();
  const quickGifts = useMemo<QuickGift[]>(
    () => [
      ...QUICK_GIFTS,
      ...remoteGifts.map((g) => ({
        id: g.id,
        name: g.name,
        price: g.price,
        imageUri: { uri: g.imageUrl } as ImageSourcePropType,
        videoUri: g.videoUrl,
      })),
      ...realGiftItems.map((g) => ({
        id: `real_${g.id}`,
        name: g.name,
        price: 0,
        priceCents: g.priceCents,
        catalogItemId: g.id,
        imageUri: g.imageUrl ? ({ uri: g.imageUrl } as ImageSourcePropType) : undefined,
        videoUri: g.videoUrl || undefined,
        isRealGift: true,
        emoji: g.emoji,
        swatch: g.swatch,
      })),
    ],
    [remoteGifts, realGiftItems]
  );

  // Efeito após enviar presente físico e voltar da tela RealGifts
  useEffect(() => {
    let alive = true;
    realGiftService.consumeLiveEffect().then((fx) => {
      if (!alive || !fx) return;
      setGiftEffect({
        id: fx.id,
        name: fx.name,
        imageUri: fx.imageUri,
        videoUri: fx.videoUri,
        emoji: fx.emoji,
        swatch: fx.swatch,
        senderName: fx.senderName,
        targetName: fx.targetName,
        isRealGift: true,
      });
    });
    return () => {
      alive = false;
    };
  }, [live?.id]);
  const guestPublishRef = useRef(false);
  const joiningRef = useRef(false);
  const top = safe.paddingTop;

  // Pet que o host levou para a live (tempo real)
  const [livePet, setLivePet] = useState<LivePetSnapshot | null>(null);
  const liveIdForPet = live?.id;
  const livePetInitial = live?.pet ?? null;
  useEffect(() => {
    if (!liveIdForPet) return;
    setLivePet(livePetInitial);
    if (!isTapPersisted(liveIdForPet)) return;
    return petService.subscribeLivePet(liveIdForPet, setLivePet);
    // livePetInitial so vale na entrada
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveIdForPet]);

  const displayName =
    auth.currentUser?.displayName ||
    auth.currentUser?.email?.split('@')[0] ||
    'Viewer';

  const openRealGifts = async (preferredItemId?: string) => {
    setGiftsOpen(false);
    if (!live) return;
    const isHostKnown = live.hostId && live.hostId !== 'unknown' && live.hostId !== 'daily';
    await realGiftService.setEntry({
      recipient: isHostKnown
        ? {
            id: live.hostId,
            name: live.hostDisplayName || live.hostUsername,
            username: live.hostUsername,
            photoURL: live.hostPhotoURL,
            liveId: live.id.startsWith('daily_') || live.id.startsWith('lk_') ? undefined : live.id,
          }
        : null,
      backTo: 'LiveWatch',
      preferredItemId: preferredItemId || null,
    });
    navigate('RealGifts');
  };

  const sendGift = async (gift: QuickGift) => {
    if (gift.isRealGift) {
      await openRealGifts(gift.catalogItemId || gift.id.replace(/^real_/, ''));
      return;
    }
    if (sendingGiftRef.current) return;
    sendingGiftRef.current = true;
    setGiftsOpen(false);
    try {
      // Desconta do saldo depositado; sem saldo suficiente, não envia
      await walletService.spend({
        amountCents: coinsToCents(gift.price),
        description: `Presente: ${gift.name}`,
        refType: 'live_gift',
        refId: live?.id,
      });
    } catch (e: any) {
      sendingGiftRef.current = false;
      // espera o sheet de presentes fechar antes de abrir o dialog do app
      setTimeout(() => {
        if (e instanceof InsufficientFundsError) {
          showDialog({
            emoji: '💸',
            title: 'Saldo insuficiente',
            message:
              e.balanceCents <= 0
                ? `Você não tem dinheiro na plataforma. ${gift.name} custa ${formatCents(e.requiredCents)}.`
                : `Seu saldo é ${formatCents(e.balanceCents)} e ${gift.name} custa ${formatCents(e.requiredCents)}.`,
            buttons: [
              { text: 'Agora não', style: 'cancel' },
              { text: 'Adicionar dinheiro', onPress: () => navigate('Deposit') },
            ],
          });
        } else {
          showDialog({
            icon: 'error-outline',
            title: 'Não foi possível enviar',
            message: e?.message || 'Tente novamente em instantes.',
          });
        }
      }, 350);
      return;
    }
    sendingGiftRef.current = false;
    const fromCatalog = resolveGiftEffect(gift.id);
    setGiftEffect({
      id: `${gift.id}_${Date.now()}`,
      name: gift.name,
      imageUri: gift.imageUri,
      videoUri: gift.videoUri ?? fromCatalog?.videoUri,
      senderName: auth.currentUser?.displayName || 'Você',
      targetName: live?.hostDisplayName || live?.hostUsername,
      isRealGift: !!gift.isRealGift || !!fromCatalog?.isRealGift,
      emoji: gift.emoji,
      swatch: gift.swatch,
    });
  };

  const upgradeToGuestPublish = useCallback(async (_session: LiveSession) => {
    if (guestPublishRef.current || joiningRef.current) return;
    joiningRef.current = true;
    guestPublishRef.current = true;
    setJoiningAsGuest(true);
    try {
      const cam = await Camera.requestCameraPermissionsAsync();
      const mic = await Camera.requestMicrophonePermissionsAsync();
      if (!cam.granted || !mic.granted) {
        throw new Error('Permita câmera e microfone para entrar no ar com o host.');
      }
      setPublishCam(true);
      await dailyCallRef.current?.setPublishing(true);
    } catch (e: any) {
      guestPublishRef.current = false;
      setPublishCam(false);
      Alert.alert('Participar', e?.message || 'Não foi possível entrar com câmera');
    } finally {
      joiningRef.current = false;
      setJoiningAsGuest(false);
    }
  }, []);

  const downgradeToViewer = useCallback(async (_session: LiveSession) => {
    guestPublishRef.current = false;
    setPublishCam(false);
    try {
      await dailyCallRef.current?.setPublishing(false);
    } catch {
      // mantém sala atual
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const id = await AsyncStorage.getItem(LIVE_ID_KEY);
        const roomUrlHint = await AsyncStorage.getItem(LIVE_ROOM_URL_KEY);
        const roomNameHint = await AsyncStorage.getItem(LIVE_ROOM_NAME_KEY);
        const providerHint = (await AsyncStorage.getItem(LIVE_PROVIDER_KEY)) as
          | 'livekit'
          | 'daily'
          | 'local'
          | null;

        if (!id && !roomUrlHint && !roomNameHint) {
          setError('LIVE não encontrada');
          setLoading(false);
          return;
        }

        let session: LiveSession | null = null;
        if (id && !id.startsWith('daily_') && !id.startsWith('lk_')) {
          try {
            session = await livesService.getLive(id);
          } catch {
            session = null;
          }
        }

        if ((!session || session.status !== 'live') && (roomUrlHint || roomNameHint)) {
          session = {
            id: id || `live_${Date.now()}`,
            hostId: 'unknown',
            hostUsername: 'live',
            hostDisplayName: 'LIVE',
            title: 'AO VIVO',
            status: 'live',
            roomName: roomNameHint || id?.replace(/^(daily_|lk_)/, '') || '',
            roomUrl: roomUrlHint || undefined,
            viewerCount: 0,
            likeCount: 0,
            maxGuests: 4,
            startedAt: Date.now(),
            provider:
              providerHint ||
              (roomUrlHint?.includes('daily') ? 'daily' : 'daily'),
          };
        }

        if (cancelled) return;
        if (!session || session.status !== 'live') {
          setError('Esta LIVE já encerrou');
          setLoading(false);
          return;
        }

        // Sem URL mas com roomName → busca sala Daily
        if (!session.roomUrl && session.roomName) {
          try {
            const { getDailyRoom, isDailyConfigured } = await import(
              '../../services/dailyService'
            );
            if (isDailyConfigured()) {
              const room = await getDailyRoom(session.roomName);
              session = { ...session, roomUrl: room.url, provider: 'daily' };
            }
          } catch (e) {
            console.warn('LiveWatch: sala Daily não resolvida', e);
          }
        }

        setLive(session);

        try {
          const prepared = await prepareViewerLiveRoom({
            roomName: session.roomName,
            roomUrl: session.roomUrl,
            provider: session.provider,
            displayName,
          });
          if (!cancelled) {
            setViewerName(displayName);
            setRoomUrl(prepared.roomUrl);
            setRoomToken(prepared.token || null);
            setPublishCam(false);
          }
        } catch (e: any) {
          if (session.roomUrl?.includes('daily.co')) {
            if (!cancelled) {
              setViewerName(displayName);
              setRoomUrl(session.roomUrl);
              setRoomToken(null);
              setPublishCam(false);
            }
          } else if (!cancelled) {
            setError(e?.message || 'Não foi possível entrar na sala');
          }
        }

        if (id && !id.startsWith('daily_') && !id.startsWith('lk_')) {
          livesService.incrementViewers(id, 1).catch(() => {});
          try {
            const existing = await liveGuestsService.getMyGuest(id);
            if (!cancelled && existing) {
              setMyGuest(existing);
              if (existing.status === 'approved') {
                upgradeToGuestPublish(session);
              }
            }
          } catch {
            // ignore
          }
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Erro ao abrir LIVE');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      AsyncStorage.getItem(LIVE_ID_KEY).then((id) => {
        if (id && !id.startsWith('daily_') && !id.startsWith('lk_')) {
          livesService.incrementViewers(id, -1).catch(() => {});
        }
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- carrega a sala uma vez ao montar
  }, []);

  // Realtime do próprio pedido / aprovação
  useEffect(() => {
    if (!live?.id || live.id.startsWith('daily_') || live.id.startsWith('lk_')) return;
    if (live.hostId === auth.currentUser?.uid) return;

    const unsub = liveGuestsService.subscribeLiveGuests(live.id, (guests) => {
      const uid = auth.currentUser?.uid;
      if (!uid) return;
      const mine = guests.find((g) => g.userId === uid) || null;
      setMyGuest(mine);

      if (mine?.status === 'approved' && !guestPublishRef.current) {
        upgradeToGuestPublish(live);
      }
      if (
        mine &&
        (mine.status === 'rejected' || mine.status === 'left' || mine.status === 'pending') &&
        guestPublishRef.current
      ) {
        downgradeToViewer(live);
      }
    });

    return unsub;
  }, [live, upgradeToGuestPublish, downgradeToViewer]);

  const requestJoin = async () => {
    if (!live || !auth.currentUser) {
      Alert.alert('Login', 'Faça login para pedir para participar.');
      navigate('Login');
      return;
    }
    if (live.hostId === auth.currentUser.uid) {
      Alert.alert('LIVE', 'Você já é o host desta LIVE.');
      return;
    }
    if (live.id.startsWith('daily_') || live.id.startsWith('lk_')) {
      Alert.alert('LIVE', 'Pedidos de participação precisam da LIVE salva no banco.');
      return;
    }

    setRequesting(true);
    try {
      const cam = await Camera.requestCameraPermissionsAsync();
      const mic = await Camera.requestMicrophonePermissionsAsync();
      if (!cam.granted || !mic.granted) {
        throw new Error('Permita câmera e microfone para pedir para entrar no ar.');
      }
      const guest = await liveGuestsService.requestJoin(live.id);
      setMyGuest(guest);
      if (guest.status === 'approved') {
        await upgradeToGuestPublish(live);
      } else {
        Alert.alert('Pedido enviado', 'Aguarde o host aceitar seu pedido.');
      }
    } catch (e: any) {
      Alert.alert('Participar', e?.message || 'Não foi possível enviar o pedido');
    } finally {
      setRequesting(false);
    }
  };

  const leaveGuest = async () => {
    if (!live) return;
    try {
      await liveGuestsService.leave(live.id);
      setMyGuest((prev) =>
        prev ? { ...prev, status: 'left' as LiveGuestStatus } : null
      );
      await downgradeToViewer(live);
    } catch (e: any) {
      Alert.alert('Sair', e?.message || 'Não foi possível sair do grid');
    }
  };

  const guestStatus = myGuest?.status;
  const canRequest =
    !guestStatus || guestStatus === 'rejected' || guestStatus === 'left';

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color="#C0F93C" size="large" />
        </View>
      ) : error || !live ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error || 'LIVE indisponível'}</Text>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigate('Live')}>
            <Text style={styles.backBtnText}>Voltar</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <KeyboardAvoid scroll={false}>
          {roomUrl ? (
            <NativeDailyCall
              ref={dailyCallRef}
              roomUrl={roomUrl}
              token={roomToken}
              userName={viewerName}
              publish={publishCam}
              style={styles.fill}
              onParticipantsChange={setRoomPeople}
              onChatMessage={(msg) => setLiveChat((prev) => [...prev.slice(-40), msg])}
            />
          ) : (
            <View style={styles.center}>
              <Text style={styles.liveBadge}>AO VIVO</Text>
              <Text style={styles.title}>{live.title}</Text>
              <Text style={styles.sub}>@{live.hostUsername}</Text>
              <Text style={styles.hint}>
                Configure EXPO_PUBLIC_DAILY_API_KEY e use o APK nativo (EAS) para ver o vídeo.
              </Text>
            </View>
          )}

          {/* Tap Tap: fica ANTES dos controles para a área de toque ficar por baixo deles.
              Convidado no grid precisa dos controles do vídeo (mic/câmera), então só usa o botão. */}
          <LiveTapOverlay
            liveId={live.id}
            initialTotal={live.likeCount}
            readOnly={live.hostId === auth.currentUser?.uid}
            // surface=false: não cobrir o Join/câmera do Daily Prebuilt (tela preta)
            surface={false}
            safeTop={top}
            safeBottom={safe.bottom}
            counterTop={top + 52}
            onBlocked={(reason) => {
              if (reason.includes('LIVE_ENDED')) {
                showDialog({
                  icon: 'live-tv',
                  title: 'LIVE encerrada',
                  message: 'O host encerrou a transmissão.',
                  buttons: [{ text: 'Voltar', onPress: () => navigate('Live') }],
                });
              }
            }}
          />

          <LivePetOverlay pet={livePet} left={12} bottom={safe.bottom + 140} />

          <View style={[styles.topBar, { paddingTop: top }]} pointerEvents="box-none">
            <TouchableOpacity style={styles.close} onPress={() => navigate('Live')}>
              <Ionicons name="close" size={26} color="#FFF" />
            </TouchableOpacity>
            <View style={styles.meta}>
              <View style={styles.dot}>
                <Text style={styles.dotText}>AO VIVO</Text>
              </View>
              <Text style={styles.metaTitle} numberOfLines={1}>
                {live.title}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.viewers}
              onPress={() => setViewersOpen(true)}
              activeOpacity={0.85}
              accessibilityLabel="Ver público da live"
            >
              <Ionicons name="people" size={14} color="#fff" />
              <Text style={styles.viewersText}>
                {Math.max(live.viewerCount, roomPeople.filter((p) => !p.local).length)}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.chatDock, { bottom: safe.bottom + 88 }]} pointerEvents="box-none">
            <View style={styles.chatList}>
              {liveChat.slice(-6).map((m) => (
                <View key={m.id} style={styles.chatRow}>
                  <Text style={styles.chatFrom}>{m.from}</Text>
                  <Text style={styles.chatText}>{m.text}</Text>
                </View>
              ))}
            </View>
            <View style={styles.chatInputRow}>
              <TextInput
                style={styles.chatInput}
                value={chatInput}
                onChangeText={setChatInput}
                placeholder="Comentar na LIVE…"
                placeholderTextColor="rgba(255,255,255,0.45)"
                returnKeyType="send"
                onSubmitEditing={() => {
                  const t = chatInput.trim();
                  if (!t) return;
                  if (dailyCallRef.current?.sendChat(t)) {
                    setLiveChat((prev) => [
                      ...prev.slice(-40),
                      {
                        id: `me_${Date.now()}`,
                        from: viewerName || 'Você',
                        text: t,
                        at: Date.now(),
                      },
                    ]);
                    setChatInput('');
                  }
                }}
              />
              <TouchableOpacity
                style={styles.chatSend}
                onPress={() => {
                  const t = chatInput.trim();
                  if (!t) return;
                  if (dailyCallRef.current?.sendChat(t)) {
                    setLiveChat((prev) => [
                      ...prev.slice(-40),
                      {
                        id: `me_${Date.now()}`,
                        from: viewerName || 'Você',
                        text: t,
                        at: Date.now(),
                      },
                    ]);
                    setChatInput('');
                  }
                }}
              >
                <Ionicons name="send" size={16} color="#111" />
              </TouchableOpacity>
            </View>
          </View>

          {live.hostId !== auth.currentUser?.uid ? (
            <View style={[styles.rightRail, { bottom: safe.bottom + 92 }]} pointerEvents="box-none">
              {joiningAsGuest ? (
                <View style={styles.railChip}>
                  <ActivityIndicator color="#111" size="small" />
                  <Text style={styles.railChipText}>Entrando</Text>
                </View>
              ) : guestStatus === 'approved' ? (
                <TouchableOpacity style={[styles.railChip, styles.railChipLeave]} onPress={leaveGuest}>
                  <Ionicons name="exit-outline" size={20} color="#fff" />
                  <Text style={[styles.railChipText, { color: '#fff' }]}>Sair</Text>
                </TouchableOpacity>
              ) : guestStatus === 'pending' ? (
                <View style={[styles.railChip, styles.railChipWait]}>
                  <Ionicons name="hourglass-outline" size={20} color="#111" />
                  <Text style={styles.railChipText}>Aguardando</Text>
                </View>
              ) : canRequest ? (
                <TouchableOpacity
                  style={styles.railChip}
                  onPress={requestJoin}
                  disabled={requesting}
                  activeOpacity={0.85}
                  accessibilityLabel="Pedir para participar da live"
                >
                  <Ionicons name="videocam" size={22} color="#111" />
                  <Text style={styles.railChipText}>
                    {requesting ? 'Enviando' : 'Entrar no ar'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.giftFab, { bottom: safe.bottom + 24 }]}
            onPress={() => setGiftsOpen(true)}
            activeOpacity={0.85}
          >
            <Ionicons name="gift" size={26} color="#111" />
          </TouchableOpacity>

          <Modal
            visible={giftsOpen}
            transparent
            animationType="slide"
            onRequestClose={() => setGiftsOpen(false)}
          >
            <View style={styles.modalOverlay}>
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                activeOpacity={1}
                onPress={() => setGiftsOpen(false)}
              />
              <View style={styles.modalSheet}>
                <Text style={styles.modalTitle}>Enviar presente</Text>
                <TouchableOpacity
                  style={styles.realGiftRow}
                  onPress={() => openRealGifts()}
                  activeOpacity={0.85}
                >
                  <Ionicons name="gift" size={22} color="#111" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.realGiftRowTitle}>Presente físico</Text>
                    <Text style={styles.realGiftRowSub}>Camisa, calça, tênis… com efeito na live</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#111" />
                </TouchableOpacity>
                <FlatList
                  data={quickGifts}
                  keyExtractor={(item) => item.id}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 12, paddingVertical: 8 }}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      style={styles.giftCard}
                      onPress={() => sendGift(item)}
                      activeOpacity={0.85}
                    >
                      {item.imageUri ? (
                        <Image source={item.imageUri} style={styles.giftImg} resizeMode="contain" />
                      ) : (
                        <View
                          style={[
                            styles.giftImg,
                            {
                              backgroundColor: item.swatch || '#2B2D42',
                              alignItems: 'center',
                              justifyContent: 'center',
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 36 }}>{item.emoji || '🎁'}</Text>
                        </View>
                      )}
                      <Text style={styles.giftName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {item.isRealGift && (
                        <Text style={styles.realTag}>Físico</Text>
                      )}
                      <Text style={styles.giftPrice}>
                        {item.isRealGift && item.priceCents != null
                          ? formatBRL(item.priceCents)
                          : formatCents(coinsToCents(item.price))}
                      </Text>
                    </TouchableOpacity>
                  )}
                />
              </View>
            </View>
          </Modal>

          <GiftEffectOverlay gift={giftEffect} onFinished={() => setGiftEffect(null)} />
          <LiveViewersSheet
            visible={viewersOpen}
            viewerCount={Math.max(live.viewerCount, roomPeople.filter((p) => !p.local).length)}
            viewers={roomPeople
              .filter((p) => !p.local)
              .map((p) => ({
                uid: p.sessionId,
                displayName: p.userName || 'Espectador',
                username: p.userName || 'espectador',
                photoURL: null,
              }))}
            onClose={() => setViewersOpen(false)}
            onOpenProfile={() => setViewersOpen(false)}
          />
        </KeyboardAvoid>
      )}
      {dialog}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  fill: { ...StyleSheet.absoluteFillObject },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  errorText: { color: '#fff', textAlign: 'center', marginBottom: 12 },
  backBtn: {
    backgroundColor: '#C0F93C',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  backBtnText: { color: '#111', fontWeight: '800' },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  meta: { flex: 1, gap: 4 },
  dot: {
    alignSelf: 'flex-start',
    backgroundColor: '#FF2D55',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  dotText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  metaTitle: { color: '#fff', fontWeight: '700', fontSize: 14 },
  viewers: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  viewersText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  liveBadge: {
    color: '#FF2D55',
    fontWeight: '900',
    fontSize: 18,
    marginBottom: 4,
  },
  title: { color: '#fff', fontSize: 20, fontWeight: '800', textAlign: 'center' },
  sub: { color: 'rgba(255,255,255,0.7)', textAlign: 'center' },
  hint: { color: '#C0F93C', textAlign: 'center', marginTop: 12, fontSize: 12 },
  rightRail: {
    position: 'absolute',
    right: 12,
    zIndex: 50,
    alignItems: 'center',
  },
  railChip: {
    width: 64,
    minHeight: 64,
    borderRadius: 18,
    backgroundColor: '#C0F93C',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    gap: 4,
  },
  railChipText: {
    color: '#111',
    fontWeight: '800',
    fontSize: 9,
    textAlign: 'center',
  },
  railChipWait: {
    backgroundColor: '#FFE08A',
  },
  railChipLeave: {
    backgroundColor: '#FF2D55',
  },
  giftFab: {
    position: 'absolute',
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#C0F93C',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 40,
    elevation: 0,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#1a1a2e',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
  },
  modalTitle: { color: '#fff', fontWeight: '800', fontSize: 16, marginBottom: 8 },
  giftCard: {
    width: 110,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  giftImg: { width: 72, height: 72, marginBottom: 6 },
  giftName: { color: '#fff', fontWeight: '700', fontSize: 12, textAlign: 'center' },
  realTag: { color: '#C0F93C', fontSize: 10, fontWeight: '800', marginTop: 2 },
  giftPrice: { color: 'rgba(255,255,255,0.55)', fontSize: 11, marginTop: 4 },
  realGiftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#C0F93C',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  realGiftRowTitle: { color: '#111', fontWeight: '800', fontSize: 14 },
  realGiftRowSub: { color: 'rgba(0,0,0,0.65)', fontSize: 11, marginTop: 1 },
  chatDock: {
    position: 'absolute',
    left: 12,
    right: 88,
    zIndex: 12,
  },
  chatList: { marginBottom: 8, gap: 4 },
  chatRow: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  chatFrom: { color: '#C0F93C', fontSize: 11, fontWeight: '800' },
  chatText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  chatInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chatInput: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#fff',
    fontSize: 14,
  },
  chatSend: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#C0F93C',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
