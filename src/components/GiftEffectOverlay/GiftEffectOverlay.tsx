import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  Animated,
  Easing,
  ImageSourcePropType,
  Dimensions,
  Modal,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';

export type GiftEffectPayload = {
  id: string;
  name: string;
  imageUri?: ImageSourcePropType | string;
  /** require() local do .mp4 ou URI remota */
  videoUri?: number | string;
  senderName?: string;
  targetName?: string;
  isRealGift?: boolean;
  /** Emoji / cor quando o presente físico não tem vídeo */
  emoji?: string;
  swatch?: string;
};

type Props = {
  gift: GiftEffectPayload | null;
  onFinished?: () => void;
};

const { width, height } = Dimensions.get('window');
const IMAGE_SIZE = Math.min(width * 0.56, 228);
const ICON_SIZE = Math.min(width * 0.62, 260);
const VIDEO_FALLBACK_MS = 8000;
const IMAGE_HOLD_MS = 1400;
const REAL_HOLD_MS = 2600;

function GiftEffectVideo({
  source,
  onEnded,
}: {
  source: number | string;
  onEnded: () => void;
}) {
  const endedRef = useRef(false);
  const finish = () => {
    if (endedRef.current) return;
    endedRef.current = true;
    onEnded();
  };

  const player = useVideoPlayer(source, (p) => {
    p.loop = false;
    p.muted = false;
    p.play();
  });

  useEffect(() => {
    endedRef.current = false;
    const sub = player.addListener('playToEnd', finish);
    const fallback = setTimeout(finish, VIDEO_FALLBACK_MS);
    try {
      player.replay();
    } catch {
      try {
        player.play();
      } catch {
        // ignore
      }
    }
    return () => {
      sub.remove();
      clearTimeout(fallback);
      try {
        player.pause();
      } catch {
        // ignore
      }
    };
  }, [player, source]);

  return (
    <VideoView
      player={player}
      style={styles.video}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

/** Efeito full-screen: vídeo cobre a live; presente físico sem vídeo usa ícone animado. */
export function GiftEffectOverlay({ gift, onFinished }: Props) {
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1.04)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const captionOpacity = useRef(new Animated.Value(0)).current;
  const captionY = useRef(new Animated.Value(10)).current;
  const hasVideo = Boolean(gift?.videoUri);
  const isIconReal = !!gift?.isRealGift && !hasVideo;

  useEffect(() => {
    if (!gift) return;

    opacity.setValue(0);
    scale.setValue(hasVideo ? 1.06 : isIconReal ? 0.55 : 0.62);
    pulse.setValue(0);
    captionOpacity.setValue(0);
    captionY.setValue(12);

    const fadeIn = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: hasVideo ? 360 : 320,
        useNativeDriver: true,
        easing: Easing.out(Easing.cubic),
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 7,
        tension: 68,
        useNativeDriver: true,
      }),
      Animated.timing(captionOpacity, {
        toValue: 1,
        duration: 480,
        delay: 200,
        useNativeDriver: true,
        easing: Easing.out(Easing.quad),
      }),
      Animated.timing(captionY, {
        toValue: 0,
        duration: 480,
        delay: 200,
        useNativeDriver: true,
        easing: Easing.out(Easing.cubic),
      }),
    ]);

    if (hasVideo) {
      fadeIn.start();
      return () => fadeIn.stop();
    }

    const pulseLoop = isIconReal
      ? Animated.loop(
          Animated.sequence([
            Animated.timing(pulse, {
              toValue: 1,
              duration: 900,
              useNativeDriver: true,
              easing: Easing.inOut(Easing.quad),
            }),
            Animated.timing(pulse, {
              toValue: 0,
              duration: 900,
              useNativeDriver: true,
              easing: Easing.inOut(Easing.quad),
            }),
          ])
        )
      : null;

    const hold = gift.isRealGift ? REAL_HOLD_MS : IMAGE_HOLD_MS;
    const anim = Animated.sequence([
      fadeIn,
      Animated.delay(hold),
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: 420,
          useNativeDriver: true,
          easing: Easing.in(Easing.cubic),
        }),
        Animated.timing(captionOpacity, {
          toValue: 0,
          duration: 280,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1.06,
          duration: 420,
          useNativeDriver: true,
        }),
      ]),
    ]);

    pulseLoop?.start();
    anim.start(({ finished }) => {
      pulseLoop?.stop();
      if (finished) onFinished?.();
    });

    return () => {
      pulseLoop?.stop();
      anim.stop();
    };
  }, [gift?.id, hasVideo, isIconReal]);

  const finishWithFade = () => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: 480,
        useNativeDriver: true,
        easing: Easing.inOut(Easing.cubic),
      }),
      Animated.timing(captionOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1.02,
        duration: 480,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) onFinished?.();
    });
  };

  const imageSource =
    gift && (typeof gift.imageUri === 'string' ? { uri: gift.imageUri } : gift.imageUri);

  const ringScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.18],
  });
  const ringOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 0.12],
  });

  return (
    <Modal visible={!!gift} transparent animationType="none" statusBarTranslucent>
      <View style={styles.root} pointerEvents="none">
        {gift?.videoUri ? (
          <Animated.View
            style={[
              styles.fullStage,
              {
                opacity,
                transform: [{ scale }],
              },
            ]}
          >
            <View style={styles.videoFill} />
            <GiftEffectVideo key={gift.id} source={gift.videoUri} onEnded={finishWithFade} />
            <LinearGradient
              colors={['transparent', 'transparent', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.55)']}
              locations={[0, 0.55, 0.82, 1]}
              style={styles.captionScrim}
              pointerEvents="none"
            />
          </Animated.View>
        ) : isIconReal ? (
          <Animated.View style={[styles.fullStage, { opacity }]}>
            <LinearGradient
              colors={['#0b0b12', gift?.swatch || '#2B2D42', '#050508']}
              locations={[0, 0.45, 1]}
              style={StyleSheet.absoluteFill}
            />
            <Animated.View
              style={[
                styles.iconStage,
                {
                  transform: [{ scale }],
                },
              ]}
            >
              <Animated.View
                style={[
                  styles.pulseRing,
                  {
                    borderColor: '#C0F93C',
                    opacity: ringOpacity,
                    transform: [{ scale: ringScale }],
                  },
                ]}
              />
              <View style={[styles.iconDisk, { backgroundColor: gift?.swatch || '#2B2D42' }]}>
                {imageSource ? (
                  <Image source={imageSource} style={styles.iconImage} resizeMode="cover" />
                ) : (
                  <Text style={styles.iconEmoji}>{gift?.emoji || '🎁'}</Text>
                )}
              </View>
              <View style={styles.realBadge}>
                <Text style={styles.realBadgeText}>📦 Presente físico</Text>
              </View>
            </Animated.View>
            <LinearGradient
              colors={['transparent', 'transparent', 'rgba(0,0,0,0.4)', 'rgba(0,0,0,0.65)']}
              locations={[0, 0.5, 0.8, 1]}
              style={styles.captionScrim}
              pointerEvents="none"
            />
          </Animated.View>
        ) : (
          <>
            <Animated.View style={[styles.dimWrap, { opacity }]} />
            <Animated.View
              style={[
                styles.imageStage,
                {
                  opacity,
                  transform: [{ scale }],
                },
              ]}
            >
              {imageSource ? (
                <View style={styles.imageWrap}>
                  <Image source={imageSource} style={styles.image} resizeMode="contain" />
                </View>
              ) : (
                <Text style={styles.fallbackEmoji}>✨</Text>
              )}
            </Animated.View>
          </>
        )}

        <Animated.View
          style={[
            styles.caption,
            {
              opacity: captionOpacity,
              transform: [{ translateY: captionY }],
            },
          ]}
        >
          <Text style={styles.sender} numberOfLines={1}>
            {gift?.senderName || 'Alguém'}
          </Text>
          <Text style={styles.action} numberOfLines={2}>
            enviou <Text style={styles.giftName}>{gift?.name}</Text>
            {gift?.targetName ? ` para ${gift.targetName}` : ''}
          </Text>
          {gift?.isRealGift ? (
            <Text style={styles.realCaption}>Entrega física · presente real</Text>
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width,
    height,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullStage: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  videoFill: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
  },
  video: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
  },
  captionScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: height * 0.28,
  },
  dimWrap: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  imageStage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageWrap: {
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
  },
  fallbackEmoji: {
    fontSize: 88,
  },
  iconStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: ICON_SIZE + 36,
    height: ICON_SIZE + 36,
    borderRadius: (ICON_SIZE + 36) / 2,
    borderWidth: 3,
  },
  iconDisk: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    borderRadius: ICON_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: 'rgba(192,249,60,0.85)',
    shadowColor: '#C0F93C',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  iconImage: {
    width: '100%',
    height: '100%',
  },
  iconEmoji: {
    fontSize: Math.round(ICON_SIZE * 0.42),
  },
  realBadge: {
    marginTop: 22,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(192,249,60,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(192,249,60,0.55)',
  },
  realBadgeText: {
    color: '#C0F93C',
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.2,
  },
  caption: {
    position: 'absolute',
    bottom: height * 0.12,
    left: 24,
    right: 24,
    alignItems: 'center',
    paddingVertical: 10,
    zIndex: 5,
  },
  sender: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 17,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 10,
  },
  action: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 4,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 10,
  },
  giftName: {
    color: '#C0F93C',
    fontWeight: '800',
  },
  realCaption: {
    marginTop: 8,
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
});
