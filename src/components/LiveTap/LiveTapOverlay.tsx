import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLiveTaps } from '../../hooks/useLiveTaps';
import { lightTapHaptic } from '../../lib/haptics';
import { petBus } from '../../lib/petBus';
import { HeartBurst, HeartBurstHandle, useReduceMotion } from './HeartBurst';
import { TapSurface, TapPoint } from './TapSurface';

const ACCENT = '#C0F93C';
const HEART = '#FF2D55';
const COMBO_RESET_MS = 1400;
const HOLD_DELAY_MS = 260;
const HOLD_EVERY_MS = 90;

/** 1.234 -> "1,2 mil", 1.500.000 -> "1,5 mi" */
export function formatCompact(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) {
    const v = n / 1000;
    return `${v >= 100 ? Math.round(v) : v.toFixed(1).replace('.', ',').replace(',0', '')} mil`;
  }
  const v = n / 1_000_000;
  return `${v >= 100 ? Math.round(v) : v.toFixed(1).replace('.', ',').replace(',0', '')} mi`;
}

type Props = {
  liveId: string;
  initialTotal?: number;
  /** Espectador comum: pode tocar na tela inteira */
  surface?: boolean;
  /** Mostra o botão de coração (também funciona segurando) */
  button?: boolean;
  /** Host: só acompanha contador e corações */
  readOnly?: boolean;
  safeTop: number;
  safeBottom: number;
  /** Posição do botão de coração, à direita */
  buttonRight?: number;
  /** Origem dos corações vindos de outras pessoas */
  originRight?: number;
  originBottom?: number;
  /** Onde fica o contador, abaixo do topo */
  counterTop?: number;
  onBlocked?: (reason: string) => void;
};

/**
 * Tap Tap da live. Tudo que re-renderiza a cada toque vive aqui dentro,
 * para a tela pai (e o WebView do vídeo) não re-renderizar junto.
 * Renderize ANTES dos controles da tela: a área de toque fica por baixo deles.
 */
export function LiveTapOverlay({
  liveId,
  initialTotal = 0,
  surface = true,
  button = true,
  readOnly = false,
  safeTop,
  safeBottom,
  buttonRight = 84,
  originRight,
  originBottom,
  counterTop,
  onBlocked,
}: Props) {
  const reduce = useReduceMotion();
  const hearts = useRef<HeartBurstHandle>(null);

  const onRemoteTaps = useCallback((n: number) => {
    // 1 coração a cada ~3 toques alheios, no máximo 8 por atualização
    hearts.current?.spawn(Math.max(1, Math.min(8, Math.ceil(n / 3))));
    petBus.emitTap(n);
  }, []);

  const { total, myTaps, tap } = useLiveTaps({
    liveId,
    enabled: true,
    canTap: !readOnly,
    initialTotal,
    onRemoteTaps,
    onBlocked,
  });

  // Combo: "x12" enquanto o toque continua
  const [combo, setCombo] = useState(0);
  const comboTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const comboScale = useRef(new Animated.Value(1)).current;
  const comboOpacity = useRef(new Animated.Value(0)).current;

  const bumpCombo = useCallback(
    (n: number) => {
      setCombo((c) => c + n);
      comboOpacity.setValue(1);
      if (!reduce) {
        comboScale.setValue(0.82);
        Animated.spring(comboScale, {
          toValue: 1,
          friction: 4,
          tension: 220,
          useNativeDriver: true,
        }).start();
      }
      if (comboTimer.current) clearTimeout(comboTimer.current);
      comboTimer.current = setTimeout(() => {
        Animated.timing(comboOpacity, { toValue: 0, duration: 260, useNativeDriver: true }).start(
          ({ finished }) => {
            if (finished) setCombo(0);
          }
        );
      }, COMBO_RESET_MS);
    },
    [comboOpacity, comboScale, reduce]
  );

  useEffect(
    () => () => {
      if (comboTimer.current) clearTimeout(comboTimer.current);
    },
    []
  );

  // Contador: pulso leve quando sobe (no máximo ~8x por segundo)
  const totalScale = useRef(new Animated.Value(1)).current;
  const lastPulse = useRef(0);
  const prevTotal = useRef(total);
  useEffect(() => {
    if (total > prevTotal.current && !reduce) {
      const now = Date.now();
      if (now - lastPulse.current > 120) {
        lastPulse.current = now;
        totalScale.setValue(1.14);
        Animated.spring(totalScale, {
          toValue: 1,
          friction: 5,
          tension: 200,
          useNativeDriver: true,
        }).start();
      }
    }
    prevTotal.current = total;
  }, [total, reduce, totalScale]);

  const handleSurfaceTaps = useCallback(
    (taps: TapPoint[]) => {
      const accepted = tap(taps.length);
      if (accepted <= 0) return;
      taps.slice(0, accepted).forEach((p) => hearts.current?.spawn(1, p));
      petBus.emitTap(accepted);
      bumpCombo(accepted);
      lightTapHaptic();
    },
    [tap, bumpCombo]
  );

  // Botão: toque simples ou segurar para repetir
  const btnScale = useRef(new Animated.Value(1)).current;
  const holdDelay = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdLoop = useRef<ReturnType<typeof setInterval> | null>(null);

  const fireFromButton = useCallback(() => {
    const accepted = tap(1);
    if (accepted <= 0) return;
    hearts.current?.spawn(1);
    petBus.emitTap(accepted);
    bumpCombo(accepted);
    lightTapHaptic();
  }, [tap, bumpCombo]);

  const stopHold = useCallback(() => {
    if (holdDelay.current) clearTimeout(holdDelay.current);
    if (holdLoop.current) clearInterval(holdLoop.current);
    holdDelay.current = null;
    holdLoop.current = null;
  }, []);

  useEffect(() => stopHold, [stopHold]);

  const onButtonIn = () => {
    fireFromButton();
    Animated.spring(btnScale, { toValue: 0.88, friction: 6, tension: 260, useNativeDriver: true }).start();
    stopHold();
    holdDelay.current = setTimeout(() => {
      holdLoop.current = setInterval(fireFromButton, HOLD_EVERY_MS);
    }, HOLD_DELAY_MS);
  };
  const onButtonOut = () => {
    stopHold();
    Animated.spring(btnScale, { toValue: 1, friction: 5, tension: 220, useNativeDriver: true }).start();
  };

  // Dica some depois do primeiro toque ou 6s
  const [hintVisible, setHintVisible] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setHintVisible(false), 6000);
    return () => clearTimeout(t);
  }, []);

  const showHint = hintVisible && myTaps === 0 && surface && !readOnly;
  const oR = originRight ?? (button && !readOnly ? buttonRight + 28 : 28);
  const oB = originBottom ?? safeBottom + 52;

  return (
    <>
      {surface && !readOnly ? <TapSurface onTaps={handleSurfaceTaps} /> : null}

      <HeartBurst ref={hearts} originRight={oR} originBottom={oB} />

      {/* Contador de curtidas = pontos do host */}
      <View
        style={[styles.counterWrap, { top: counterTop ?? safeTop + 52 }]}
        pointerEvents="none"
        accessible
        accessibilityLabel={`${total} curtidas`}
      >
        <Animated.View style={[styles.counter, { transform: [{ scale: totalScale }] }]}>
          <Ionicons name="heart" size={15} color={HEART} />
          <Text style={styles.counterText}>{formatCompact(total)}</Text>
        </Animated.View>
      </View>

      {showHint ? (
        <View style={[styles.hint, { bottom: safeBottom + 36 }]} pointerEvents="none">
          <Text style={styles.hintText}>Toque na tela para curtir</Text>
        </View>
      ) : null}

      {combo > 1 && !readOnly ? (
        <Animated.View
          style={[
            styles.combo,
            { bottom: safeBottom + 92, opacity: comboOpacity, transform: [{ scale: comboScale }] },
          ]}
          pointerEvents="none"
        >
          <Text style={styles.comboText}>x{combo}</Text>
        </Animated.View>
      ) : null}

      {button && !readOnly ? (
        <Animated.View
          style={[styles.fabWrap, { right: buttonRight, bottom: safeBottom + 24, transform: [{ scale: btnScale }] }]}
        >
          <Pressable
            style={styles.fab}
            onPressIn={onButtonIn}
            onPressOut={onButtonOut}
            accessibilityRole="button"
            accessibilityLabel="Curtir"
            accessibilityHint="Toque ou segure para enviar corações"
            hitSlop={6}
          >
            <Ionicons name="heart" size={28} color={HEART} />
          </Pressable>
        </Animated.View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  counterWrap: { position: 'absolute', left: 16 },
  counter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 999,
    backgroundColor: 'rgba(14,8,26,0.62)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  counterText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  hint: {
    position: 'absolute',
    left: 16,
    paddingHorizontal: 12,
    height: 28,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: 'rgba(14,8,26,0.62)',
  },
  hintText: { color: 'rgba(255,255,255,0.92)', fontSize: 12, fontWeight: '600' },
  combo: {
    position: 'absolute',
    right: 16,
    minWidth: 56,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ACCENT,
  },
  comboText: { color: '#111', fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  fabWrap: { position: 'absolute', width: 56, height: 56 },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(14,8,26,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
});
