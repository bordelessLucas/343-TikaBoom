import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, Animated, Easing, LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const HEART_PALETTE = ['#FF2D55', '#FF5C8A', '#FF8FAB', '#C0F93C', '#FFFFFF'];

export type HeartBurstHandle = {
  /** Solta `count` corações. Sem `at`, sai do ponto de origem padrão. */
  spawn: (count: number, at?: { x: number; y: number }, opts?: { palette?: string[] }) => void;
};

type Props = {
  /** Distância da borda direita / inferior da camada para a origem padrão */
  originRight?: number;
  originBottom?: number;
  palette?: string[];
};

type Cfg = {
  x: number;
  y: number;
  size: number;
  color: string;
  rise: number;
  drift: number;
  rot: number;
  duration: number;
  delay: number;
};

type SlotHandle = { play: (cfg: Cfg) => void };

const SLOTS = 30;
const MAX_PER_SPAWN = 10;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(!!v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => setReduce(!!v));
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/** Um coração reutilizável: anima só transform e opacity (native driver). */
const HeartSlot = forwardRef<SlotHandle, { reduce: boolean }>(function HeartSlot({ reduce }, ref) {
  const p = useRef(new Animated.Value(0)).current;
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const runRef = useRef(0);

  useImperativeHandle(
    ref,
    () => ({
      play(next: Cfg) {
        const run = ++runRef.current;
        p.stopAnimation();
        p.setValue(0);
        setCfg(next);
        Animated.sequence([
          Animated.delay(next.delay),
          Animated.timing(p, {
            toValue: 1,
            duration: next.duration,
            easing: reduce ? Easing.linear : Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start(({ finished }) => {
          if (finished && run === runRef.current) setCfg(null);
        });
      },
    }),
    [p, reduce]
  );

  if (!cfg) return null;

  const translateY = p.interpolate({ inputRange: [0, 1], outputRange: [0, -cfg.rise] });
  const translateX = p.interpolate({
    inputRange: [0, 0.3, 0.65, 1],
    outputRange: [0, cfg.drift, -cfg.drift * 0.6, cfg.drift * 0.35],
  });
  const scale = p.interpolate({
    inputRange: [0, 0.1, 0.22, 1],
    outputRange: reduce ? [1, 1, 1, 1] : [0.3, 1.18, 1, 0.85],
  });
  const opacity = p.interpolate({
    inputRange: [0, 0.06, 0.65, 1],
    outputRange: [0, 1, 1, 0],
  });
  const rotate = p.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', `${cfg.rot}deg`],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: cfg.x - cfg.size / 2,
        top: cfg.y - cfg.size / 2,
        opacity,
        transform: [{ translateY }, { translateX }, { scale }, { rotate }],
      }}
    >
      <Ionicons
        name="heart"
        size={cfg.size}
        color={cfg.color}
        style={{
          textShadowColor: 'rgba(0,0,0,0.35)',
          textShadowRadius: 6,
          textShadowOffset: { width: 0, height: 1 },
        }}
      />
    </Animated.View>
  );
});

/** Camada de corações flutuantes. Não captura toques. */
export const HeartBurst = React.memo(
  forwardRef<HeartBurstHandle, Props>(function HeartBurst(
    { originRight = 60, originBottom = 100, palette = HEART_PALETTE },
    ref
  ) {
    const reduce = useReduceMotion();
    const slots = useRef<(SlotHandle | null)[]>([]);
    const next = useRef(0);
    const box = useRef({ w: 0, h: 0 });

    const onLayout = useCallback((e: LayoutChangeEvent) => {
      box.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        spawn(count, at, opts) {
          const colors = opts?.palette || palette;
          const n = Math.max(0, Math.min(count, MAX_PER_SPAWN));
          const { w, h } = box.current;
          for (let i = 0; i < n; i++) {
            const idx = next.current++ % SLOTS;
            const baseX = at ? at.x : w - originRight;
            const baseY = at ? at.y - 28 : h - originBottom;
            if (!at && w === 0) return;
            slots.current[idx]?.play({
              x: baseX + rand(-14, 14),
              y: baseY + rand(-6, 6),
              size: Math.round(rand(24, 40)),
              color: colors[Math.floor(Math.random() * colors.length)],
              rise: reduce ? 36 : rand(150, 280),
              drift: reduce ? 0 : rand(-34, 34),
              rot: reduce ? 0 : rand(-28, 28),
              duration: reduce ? 450 : Math.round(rand(1100, 1700)),
              delay: i * 55,
            });
          }
        },
      }),
      [originRight, originBottom, palette, reduce]
    );

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={onLayout}>
        {Array.from({ length: SLOTS }).map((_, i) => (
          <HeartSlot
            key={i}
            reduce={reduce}
            ref={(r) => {
              slots.current[i] = r;
            }}
          />
        ))}
      </View>
    );
  })
);
