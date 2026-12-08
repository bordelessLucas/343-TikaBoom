import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Modal,
  Image,
  ImageSourcePropType,
  StyleSheet,
  Animated,
  Easing,
  Keyboard,
  Platform,
  Pressable,
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { styles } from './LiveDemoItem.styles';
import {
  GiftEffectOverlay,
  type GiftEffectPayload,
} from '../GiftEffectOverlay/GiftEffectOverlay';
import { LivePetOverlay } from '../Pet/LivePetOverlay';
import { HeartBurst, type HeartBurstHandle } from '../LiveTap/HeartBurst';
import { TapSurface, type TapPoint } from '../LiveTap/TapSurface';
import { lightTapHaptic } from '../../lib/haptics';
import { resolveGiftEffect, getGiftEffectVideo } from '../../lib/giftCatalog';
import { useLiveGiftCatalog, useRealGiftCatalog } from '../../hooks/useCatalogs';
import { formatBRL } from '../../lib/realGiftCatalog';
import { useNavigation } from '../../routes/NavigationContext';
import { useAppDialog } from '../AppDialog/AppDialog';
import { ShareModal } from '../ShareModal/ShareModal';
import { BATTLE_GIFTS } from '../BattleItem/BattleItem';
import { LiveCommentActions, type LiveCommentTarget } from './LiveCommentActions';
import { LiveViewersSheet, type LiveViewer } from './LiveViewersSheet';
import {
  walletService,
  InsufficientFundsError,
  coinsToCents,
  formatCents,
} from '../../services/walletService';
import { realGiftService } from '../../services/realGiftService';
import { usersService } from '../../services/usersService';
import { messagesService } from '../../services/messagesService';
import { auth } from '../../lib/supabase';
import { buildLiveShareUrl } from '../../lib/shareContent';
import type { LivePetSnapshot } from '../../types/models';
import { petBus } from '../../lib/petBus';

type ChatMessage = {
  id: string;
  user: string;
  message: string;
  timestamp: string;
  userId?: string;
};

type GiftItem = {
  id: string;
  name: string;
  price: number;
  imageUri?: ImageSourcePropType;
  videoUri?: number | string;
  isRealGift?: boolean;
  emoji?: string;
  swatch?: string;
  priceCents?: number;
  catalogItemId?: string;
};

function formatViewers(n: number) {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.0', '')}K`;
  return String(n);
}

export type LiveDemoItemProps = {
  liveId?: string;
  videoUri: string;
  host: { name: string; handle: string; color?: string; userId?: string };
  title: string;
  viewerCount: number;
  likeCount: number;
  isActive: boolean;
  chatMessages: ChatMessage[];
  viewers?: LiveViewer[];
  pet?: LivePetSnapshot | null;
  topOffset?: number;
  bottomOffset?: number;
  onSendMessage: (message: string) => void;
  onTapPoints?: (points: number) => void;
  onChatDragStart?: () => void;
  onChatDragEnd?: () => void;
};

export function LiveDemoItem({
  liveId = 'solo-1',
  videoUri,
  host,
  title,
  viewerCount,
  likeCount,
  isActive,
  chatMessages,
  viewers: viewersProp,
  pet = null,
  topOffset = 0,
  bottomOffset = 0,
  onSendMessage,
  onTapPoints,
}: LiveDemoItemProps) {
  const insets = useSafeAreaInsets();
  const { navigate } = useNavigation();
  const { dialog, showDialog } = useAppDialog();
  const { gifts: remoteGifts } = useLiveGiftCatalog();
  const { items: realGiftItems } = useRealGiftCatalog();
  const chatScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const inputRef = useRef<TextInput>(null);
  const heartsRef = useRef<HeartBurstHandle>(null);
  const sendingGiftRef = useRef(false);
  const tapBucket = useRef({ tokens: 30, at: Date.now() });
  const followBusy = useRef(false);

  const [chatInput, setChatInput] = useState('');
  const [giftsOpen, setGiftsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [giftEffect, setGiftEffect] = useState<GiftEffectPayload | null>(null);
  const [joinState, setJoinState] = useState<'idle' | 'pending'>('idle');
  const [following, setFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [displayLikes, setDisplayLikes] = useState(likeCount);
  const [hostUserId, setHostUserId] = useState<string | undefined>(host.userId);
  const [viewers, setViewers] = useState<LiveViewer[]>(viewersProp || []);
  const [commentTarget, setCommentTarget] = useState<LiveCommentTarget | null>(null);

  const kbLift = useRef(new Animated.Value(0)).current;
  const bottomPad = Math.max(bottomOffset, insets.bottom + 16);
  const topPad = Math.max(topOffset, insets.top + 4);

  const player = useVideoPlayer(videoUri, (p) => {
    p.loop = true;
    p.muted = false;
  });

  const allGifts = useMemo<GiftItem[]>(
    () => [
      ...BATTLE_GIFTS,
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

  useEffect(() => {
    if (!isActive) return;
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
        targetName: fx.targetName || host.name,
        isRealGift: true,
      });
    });
    return () => {
      alive = false;
    };
  }, [isActive, liveId, host.name]);

  const shareUrl = buildLiveShareUrl(liveId, host.handle);
  const shareMessage = `Estou assistindo a live de ${host.name} no TikaBoom. Entra comigo:`;

  useEffect(() => {
    if (isActive) player.play();
    else player.pause();
  }, [isActive, player]);

  useEffect(() => {
    setDisplayLikes(likeCount);
  }, [likeCount]);

  useEffect(() => {
    if (viewersProp?.length) setViewers(viewersProp);
  }, [viewersProp]);

  useEffect(() => {
    if (chatMessages.length > 0) {
      setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 80);
    }
  }, [chatMessages.length]);

  // Teclado sobe chat + ícones juntos (estilo TikTok)
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (e: any) => {
      const h = Math.max(0, (e?.endCoordinates?.height || 0) - Math.max(insets.bottom, 0));
      Animated.timing(kbLift, {
        toValue: h,
        duration: Platform.OS === 'ios' ? e?.duration || 250 : 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    };
    const onHide = (e: any) => {
      Animated.timing(kbLift, {
        toValue: 0,
        duration: Platform.OS === 'ios' ? e?.duration || 220 : 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start();
    };

    const subShow = Keyboard.addListener(showEvent, onShow);
    const subHide = Keyboard.addListener(hideEvent, onHide);
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, [insets.bottom, kbLift]);

  // Resolve host real + viewers reais para follow/perfil funcionarem
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const me = auth.currentUser?.uid;
      if (!hostUserId) {
        const found = await usersService.searchUsersByName(
          host.handle.replace(/^@/, '') || host.name,
          3
        );
        if (!cancelled && found[0]) {
          setHostUserId(found[0].uid);
          if (me) {
            const yes = await usersService.isFollowing(me, found[0].uid);
            if (!cancelled) setFollowing(yes);
          }
        }
      } else if (me) {
        const yes = await usersService.isFollowing(me, hostUserId);
        if (!cancelled) setFollowing(yes);
      }

      if (!viewersProp?.length && me) {
        const suggested = await usersService.getSuggestedUsers(me, 14);
        if (!cancelled && suggested.length) {
          setViewers(
            suggested.map((u) => ({
              uid: u.uid,
              displayName: u.displayName,
              username: u.username,
              photoURL: u.photoURL,
            }))
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [host.handle, host.name, hostUserId, viewersProp]);

  const openProfile = (userId?: string | null, label?: string) => {
    if (!userId) {
      showDialog({
        icon: 'person-outline',
        title: 'Perfil indisponível',
        message: label
          ? `Não achamos o perfil de ${label} agora.`
          : 'Este usuário ainda não tem perfil vinculado.',
      });
      return;
    }
    const me = auth.currentUser?.uid;
    if (me && userId === me) {
      navigate('MyProfile');
      return;
    }
    navigate('Profile', { userId });
  };

  const handleFollow = async () => {
    const me = auth.currentUser?.uid;
    if (!me) {
      showDialog({
        icon: 'lock-outline',
        title: 'Login necessário',
        message: 'Entre na sua conta para seguir criadores.',
      });
      return;
    }
    if (!hostUserId) {
      showDialog({
        icon: 'person-search',
        title: 'Host demo',
        message:
          'Esta live demo ainda não vinculou um perfil real. Abra a lista de viewers e siga alguém de lá, ou use uma live real.',
      });
      return;
    }
    if (followBusy.current) return;
    followBusy.current = true;
    setFollowLoading(true);
    try {
      if (following) {
        await usersService.unfollowUser(me, hostUserId);
        setFollowing(false);
      } else {
        await usersService.followUser(me, hostUserId);
        try {
          await messagesService.getOrCreateChat(me, hostUserId);
        } catch {
          // chat opcional
        }
        setFollowing(true);
        lightTapHaptic();
      }
    } catch (e: any) {
      showDialog({
        icon: 'error-outline',
        title: 'Não foi possível seguir',
        message: e?.message || 'Tente de novo em instantes.',
      });
    } finally {
      followBusy.current = false;
      setFollowLoading(false);
    }
  };

  const handleTaps = (taps: TapPoint[]) => {
    const now = Date.now();
    const b = tapBucket.current;
    b.tokens = Math.min(30, b.tokens + ((now - b.at) / 1000) * 20);
    b.at = now;
    const accepted = Math.min(taps.length, Math.floor(b.tokens));
    if (accepted <= 0) return;
    b.tokens -= accepted;

    taps.slice(0, accepted).forEach((t) => {
      heartsRef.current?.spawn(1, t, {
        palette: ['#FE2C55', '#FFFFFF', '#C0F93C'],
      });
    });
    setDisplayLikes((n) => n + accepted);
    onTapPoints?.(accepted);
    petBus.emitTap(accepted);
    lightTapHaptic();
  };

  const handleSendMessage = () => {
    if (!chatInput.trim()) return;
    onSendMessage(chatInput.trim());
    setChatInput('');
  };

  const openRealGifts = async (preferredItemId?: string) => {
    setGiftsOpen(false);
    const hostId = hostUserId || host.userId;
    await realGiftService.setEntry({
      recipient: hostId
        ? {
            id: hostId,
            name: host.name,
            username: host.handle.replace(/^@/, ''),
            liveId: liveId.startsWith('daily_') || liveId.startsWith('lk_') ? undefined : liveId,
          }
        : null,
      backTo: 'Live',
      preferredItemId: preferredItemId || null,
    });
    navigate('RealGifts');
  };

  const sendGift = async (gift: GiftItem) => {
    if (gift.isRealGift) {
      await openRealGifts(gift.catalogItemId || gift.id.replace(/^real_/, ''));
      return;
    }
    if (sendingGiftRef.current) return;
    sendingGiftRef.current = true;
    setGiftsOpen(false);

    try {
      await walletService.spend({
        amountCents: coinsToCents(gift.price),
        description: `Presente: ${gift.name}`,
        refType: 'live_gift',
        refId: liveId,
      });
    } catch (e: any) {
      sendingGiftRef.current = false;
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
      videoUri: gift.videoUri ?? fromCatalog?.videoUri ?? getGiftEffectVideo(gift.id),
      senderName: auth.currentUser?.displayName || 'Você',
      targetName: host.name,
      emoji: gift.emoji,
      swatch: gift.swatch,
      isRealGift: !!gift.isRealGift || !!fromCatalog?.isRealGift,
    });
    onSendMessage(`enviou ${gift.name}`);
  };

  const chromeTranslate = {
    transform: [
      {
        translateY: Animated.multiply(kbLift, -1),
      },
    ],
  };

  return (
    <View style={styles.container}>
      <VideoView
        player={player}
        style={styles.video}
        contentFit="cover"
        nativeControls={false}
      />

      <TapSurface
        onTaps={handleTaps}
        style={{ zIndex: 8 }}
        accessibilityLabel="Curtir a live tocando na tela"
      />
      <View style={[StyleSheet.absoluteFill, { zIndex: 9 }]} pointerEvents="none">
        <HeartBurst ref={heartsRef} />
      </View>

      {/* Header */}
      <View style={[styles.topSafe, { top: topPad }]} pointerEvents="box-none">
        <View style={styles.topRow}>
          <TouchableOpacity
            style={styles.hostChip}
            activeOpacity={0.88}
            onPress={() => openProfile(hostUserId, host.name)}
          >
            <View
              style={[styles.avatar, host.color ? { backgroundColor: host.color } : null]}
            >
              <Text style={[styles.avatarLetter, host.color ? { color: '#111' } : null]}>
                {host.name.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={styles.hostTextCol}>
              <Text style={styles.hostName} numberOfLines={1}>
                {host.name}
              </Text>
              <Text style={styles.hostSub} numberOfLines={1}>
                LIVE
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.followBtn, following && styles.followBtnOn]}
            activeOpacity={0.85}
            onPress={handleFollow}
            disabled={followLoading}
          >
            <Text style={[styles.followText, following && styles.followTextOn]}>
              {followLoading ? '...' : following ? 'Seguindo' : '+ Seguir'}
            </Text>
          </TouchableOpacity>

          <View style={styles.topRight}>
            <TouchableOpacity
              style={styles.viewerAvatars}
              activeOpacity={0.85}
              onPress={() => setViewersOpen(true)}
            >
              {(viewers.length ? viewers.slice(0, 3) : [0, 1, 2]).map((v, i) => {
                const viewer = typeof v === 'object' ? v : null;
                const colors = ['#FF6B6B', '#4ECDC4', '#FFE66D'];
                return viewer?.photoURL ? (
                  <Image
                    key={viewer.uid}
                    source={{ uri: viewer.photoURL }}
                    style={[styles.viewerDotImg, { zIndex: 3 - i, marginLeft: i === 0 ? 0 : -8 }]}
                  />
                ) : (
                  <View
                    key={viewer?.uid || `dot-${i}`}
                    style={[
                      styles.viewerDot,
                      {
                        backgroundColor: colors[i % colors.length],
                        zIndex: 3 - i,
                        marginLeft: i === 0 ? 0 : -8,
                      },
                    ]}
                  />
                );
              })}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setViewersOpen(true)} hitSlop={8}>
              <Text style={styles.viewerCount}>{formatViewers(viewerCount)}</Text>
            </TouchableOpacity>
            <View style={styles.likeBubble}>
              <Ionicons name="heart" size={12} color="#FE2C55" />
              <Text style={styles.likeText}>{formatViewers(displayLikes)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.titleRow}>
          <Text style={styles.titleText} numberOfLines={1}>
            {title}
          </Text>
          <View style={styles.demoTag}>
            <Text style={styles.demoTagText}>DEMO · 1 pessoa</Text>
          </View>
        </View>
      </View>

      {/* Chat + pet + barra sobem com o teclado.
          Pet fica à direita (fora da coluna do chat) para não ficar escondido. */}
      <Animated.View
        style={[styles.bottomChrome, { paddingBottom: bottomPad }, chromeTranslate]}
        pointerEvents="box-none"
      >
        <View style={styles.petSlot} pointerEvents="none">
          <LivePetOverlay pet={pet} right={0} bottom={0} size={86} />
        </View>

        <View style={styles.chatColumn} pointerEvents="box-none">
          <ScrollView
            ref={chatScrollRef}
            style={styles.chatScroll}
            contentContainerStyle={styles.chatContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {chatMessages.map((msg) => {
              const isSystem =
                msg.message.toLowerCase().includes('entrou') ||
                msg.message.toLowerCase().includes('participar') ||
                msg.message.toLowerCase().startsWith('enviou');
              return (
                <Pressable
                  key={msg.id}
                  style={[styles.chatBubble, isSystem && styles.chatBubbleSystem]}
                  onPress={() =>
                    setCommentTarget({
                      id: msg.id,
                      user: msg.user,
                      message: msg.message,
                      userId: msg.userId,
                    })
                  }
                >
                  <Text style={styles.chatLine}>
                    <Text style={styles.chatUser}>{msg.user} </Text>
                    {msg.message}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <TouchableOpacity
          style={[styles.joinChip, joinState === 'pending' && styles.joinChipActive]}
          activeOpacity={0.85}
          onPress={() => {
            if (joinState === 'pending') return;
            setJoinState('pending');
            onSendMessage('pediu para participar');
          }}
        >
          <Ionicons
            name={joinState === 'pending' ? 'hourglass-outline' : 'people'}
            size={14}
            color={joinState === 'pending' ? '#C0F93C' : '#fff'}
          />
          <Text style={styles.joinChipText}>
            {joinState === 'pending' ? 'Aguardando…' : 'Participar'}
          </Text>
        </TouchableOpacity>

        <View style={styles.bottomBar}>
          <View style={styles.inputPill}>
            <TextInput
              ref={inputRef}
              style={styles.input}
              placeholder="Digite..."
              placeholderTextColor="rgba(255,255,255,0.45)"
              value={chatInput}
              onChangeText={setChatInput}
              returnKeyType="send"
              onSubmitEditing={handleSendMessage}
              blurOnSubmit={false}
            />
            <TouchableOpacity onPress={handleSendMessage} hitSlop={8}>
              <Ionicons
                name={chatInput.trim() ? 'send' : 'happy-outline'}
                size={20}
                color={chatInput.trim() ? '#C0F93C' : 'rgba(255,255,255,0.7)'}
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.actionBtn}
            activeOpacity={0.8}
            onPress={() => {
              if (joinState === 'pending') return;
              setJoinState('pending');
              onSendMessage('pediu para participar');
            }}
          >
            <Ionicons name="people" size={20} color="#fff" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.giftBtn}
            activeOpacity={0.85}
            onPress={() => setGiftsOpen(true)}
          >
            <Ionicons name="gift" size={20} color="#111" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionBtn}
            activeOpacity={0.8}
            onPress={() => setShareOpen(true)}
          >
            <Ionicons name="share-outline" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </Animated.View>

      {/* Presentes (catálogo completo) */}
      <Modal
        visible={giftsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setGiftsOpen(false)}
      >
        <View style={styles.giftsModalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setGiftsOpen(false)}
          />
          <View style={styles.giftsModalContent}>
            <View style={styles.giftsModalHeader}>
              <Text style={styles.giftsModalTitle}>Enviar presente</Text>
              <TouchableOpacity
                style={styles.giftsModalClose}
                onPress={() => setGiftsOpen(false)}
              >
                <Ionicons name="close" size={18} color="#fff" />
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                marginHorizontal: 16,
                marginBottom: 10,
                paddingHorizontal: 14,
                paddingVertical: 12,
                borderRadius: 14,
                backgroundColor: '#C0F93C',
              }}
              onPress={() => openRealGifts()}
              activeOpacity={0.85}
            >
              <Ionicons name="gift" size={22} color="#111" />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#111', fontWeight: '800', fontSize: 14 }}>Presente físico</Text>
                <Text style={{ color: 'rgba(0,0,0,0.65)', fontSize: 11, marginTop: 1 }}>
                  Camisa, calça, tênis… com efeito na live
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#111" />
            </TouchableOpacity>
            <ScrollView contentContainerStyle={styles.giftsListContent}>
              {allGifts.map((gift) => (
                <TouchableOpacity
                  key={gift.id}
                  style={styles.giftItem}
                  activeOpacity={0.8}
                  onPress={() => sendGift(gift)}
                >
                  {gift.imageUri ? (
                    <Image source={gift.imageUri} style={styles.giftItemImage} resizeMode="cover" />
                  ) : (
                    <View
                      style={[
                        styles.giftItemImage,
                        {
                          backgroundColor: gift.swatch || 'rgba(255,255,255,0.08)',
                          alignItems: 'center',
                          justifyContent: 'center',
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 28 }}>{gift.emoji || '🎁'}</Text>
                    </View>
                  )}
                  <View style={styles.giftItemInfo}>
                    <Text style={styles.giftItemName} numberOfLines={1}>
                      {gift.name}
                      {gift.isRealGift ? ' · físico' : ''}
                    </Text>
                    <Text style={styles.giftItemPrice}>
                      {gift.isRealGift && gift.priceCents != null
                        ? formatBRL(gift.priceCents)
                        : formatCents(coinsToCents(gift.price))}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <ShareModal
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        title={title}
        username={host.handle}
        shareUrl={shareUrl}
        shareMessage={shareMessage}
      />

      <LiveViewersSheet
        visible={viewersOpen}
        viewers={viewers}
        viewerCount={viewerCount}
        onClose={() => setViewersOpen(false)}
        onOpenProfile={(v) => openProfile(v.uid, v.displayName)}
      />

      <LiveCommentActions
        visible={!!commentTarget}
        comment={commentTarget}
        onClose={() => setCommentTarget(null)}
        onReply={(c) => {
          setChatInput(`@${c.user} `);
          setTimeout(() => inputRef.current?.focus(), 180);
        }}
        onOpenProfile={(c) => openProfile(c.userId, c.user)}
      />

      <GiftEffectOverlay gift={giftEffect} onFinished={() => setGiftEffect(null)} />
      {dialog}
    </View>
  );
}
