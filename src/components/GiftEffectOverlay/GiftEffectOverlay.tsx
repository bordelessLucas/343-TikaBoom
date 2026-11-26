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
/** Efeito bem aparente — quase tela cheia */
const FX_W = Math.min(width * 0.96, height * 0.72);
const FX_H = Math.min(height * 0.62, FX_W * 1.15);
const IMAGE_SIZE = Math.min(width * 0.58, 240);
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
      contentFit="contain"
      nativeControls={false}
      allowsFullscreen={false}
    />
  );
}

/** Efeito clean estilo TikTok: só o FX no centro, sem card/borda. */
export function GiftEffectOverlay({ gift, onFinished }: Props) {
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.82)).current;
  const captionOpacity = useRef(new Animated.Value(0)).current;
  const hasVideo = Boolean(gift?.videoUri);

  useEffect(() => {
    if (!gift) return;

    opacity.setValue(0);
    scale.setValue(hasVideo ? 0.88 : 0.55);
    captionOpacity.setValue(0);

    const fadeIn = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: hasVideo ? 320 : 220,
        useNativeDriver: true,
        easing: Easing.out(Easing.cubic),
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 7,
        tension: 90,
        useNativeDriver: true,
      }),
      Animated.timing(captionOpacity, {
        toValue: 1,
        duration: 450,
        delay: 180,
        useNativeDriver: true,
        easing: Easing.out(Easing.quad),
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
          duration: 360,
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
          duration: 360,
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
        toValue: 1.04,
        duration: 420,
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
        {/* Escurece a live por trás sem “caixa” */}
        <Animated.View style={[styles.dim, { opacity }]} />

        <Animated.View
          style={[
            styles.stage,
            {
              opacity,
              transform: [{ scale }],
            },
          ]}
        >
          {gift?.videoUri ? (
            <View style={styles.videoShell}>
              <GiftEffectVideo key={gift.id} source={gift.videoUri} onEnded={finishWithFade} />
              {/* Vinheta suave: some a “borda” do player na tela */}
              <LinearGradient
                colors={['rgba(0,0,0,0.55)', 'transparent', 'transparent', 'rgba(0,0,0,0.55)']}
                locations={[0, 0.18, 0.82, 1]}
                style={styles.vignetteV}
                pointerEvents="none"
              />
              <LinearGradient
                colors={['rgba(0,0,0,0.4)', 'transparent', 'transparent', 'rgba(0,0,0,0.4)']}
                locations={[0, 0.14, 0.86, 1]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.vignetteH}
                pointerEvents="none"
              />
            </View>
          ) : imageSource ? (
            <Image source={imageSource} style={styles.image} resizeMode="contain" />
          ) : (
            <Text style={styles.fallbackEmoji}>{gift?.isRealGift ? '🎁' : '✨'}</Text>
          )}
        </Animated.View>

        <Animated.View style={[styles.caption, { opacity: captionOpacity }]}>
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
  dim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  stage: {
    width: FX_W,
    height: FX_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoShell: {
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  video: {
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
  },
  vignetteV: {
    ...StyleSheet.absoluteFillObject,
  },
  vignetteH: {
    ...StyleSheet.absoluteFillObject,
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
    bottom: height * 0.14,
    left: 24,
    right: 24,
    alignItems: 'center',
  },
  sender: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 17,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  action: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 4,
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  giftName: {
    color: '#C0F93C',
    fontWeight: '800',
  },
});
