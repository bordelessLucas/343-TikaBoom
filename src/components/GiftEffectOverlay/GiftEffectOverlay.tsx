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
};

type Props = {
  gift: GiftEffectPayload | null;
  onFinished?: () => void;
};

const { width, height } = Dimensions.get('window');
const IMAGE_SIZE = Math.min(width * 0.56, 228);
const VIDEO_FALLBACK_MS = 8000;
const IMAGE_HOLD_MS = 1400;
const REAL_HOLD_MS = 2000;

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

/** Efeito full-screen: vídeo cobre a live inteira, sem letterbox / faixa lateral. */
export function GiftEffectOverlay({ gift, onFinished }: Props) {
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1.04)).current;
  const captionOpacity = useRef(new Animated.Value(0)).current;
  const captionY = useRef(new Animated.Value(10)).current;
  const hasVideo = Boolean(gift?.videoUri);

  useEffect(() => {
    if (!gift) return;

    opacity.setValue(0);
    scale.setValue(hasVideo ? 1.06 : 0.62);
    captionOpacity.setValue(0);
    captionY.setValue(12);

    const fadeIn = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: hasVideo ? 360 : 280,
        useNativeDriver: true,
        easing: Easing.out(Easing.cubic),
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 8,
        tension: 70,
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
          toValue: 1.03,
          duration: 420,
          useNativeDriver: true,
        }),
      ]),
    ]);

    anim.start(({ finished }) => {
      if (finished) onFinished?.();
    });

    return () => anim.stop();
  }, [gift?.id, hasVideo]);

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
            {/* Preenche qualquer folga: a live por trás não aparece */}
            <View style={styles.videoFill} />
            <GiftEffectVideo key={gift.id} source={gift.videoUri} onEnded={finishWithFade} />
            {/* Só um véu suave no rodapé para a legenda ler bem */}
            <LinearGradient
              colors={['transparent', 'transparent', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.55)']}
              locations={[0, 0.55, 0.82, 1]}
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
                <Text style={styles.fallbackEmoji}>{gift?.isRealGift ? '🎁' : '✨'}</Text>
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
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  videoFill: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000',
  },
  video: {
    ...StyleSheet.absoluteFill,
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
    ...StyleSheet.absoluteFill,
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
});
