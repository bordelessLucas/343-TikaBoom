import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PetAvatar, type PetActivity } from './PetAvatar';
import { useReduceMotion } from '../LiveTap/HeartBurst';
import type { PetMood } from '../../lib/petConfig';
import type { PetSpecies } from '../../types/models';

type Props = {
  species: PetSpecies;
  size: number;
  mood: PetMood;
  activity?: PetActivity;
  reaction?: number;
  joy?: boolean;
  /** Largura da área onde o pet pode andar */
  stageWidth: number;
  wander?: boolean;
  /** Efeito visual da ação em andamento */
  fx?: { kind: 'food' | 'bath' | 'toy'; icon?: string } | null;
  /** Toque no pet; `at` = posição aproximada da cabeça dentro da faixa do pet */
  onPress?: (at: { x: number; y: number }) => void;
  accessibilityLabel?: string;
};

const SPEED_PX_PER_S = 70;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Pet passeando pelo cenário: anda, para, vira e dá passinhos. */
export function PetActor({
  species,
  size,
  mood,
  activity = 'idle',
  reaction,
  joy,
  stageWidth,
  wander = true,
  fx,
  onPress,
  accessibilityLabel,
}: Props) {
  const reduce = useReduceMotion();
  const maxX = Math.max(0, stageWidth - size);
  const tx = useRef(new Animated.Value(maxX / 2)).current;
  const flip = useRef(new Animated.Value(1)).current;
  const xNow = useRef(maxX / 2);
  const [walking, setWalking] = useState(false);

  useEffect(() => {
    const id = tx.addListener(({ value }) => {
      xNow.current = value;
    });
    return () => tx.removeListener(id);
  }, [tx]);

  // Cabe no novo tamanho se o cenário mudar
  useEffect(() => {
    if (xNow.current > maxX) tx.setValue(maxX);
  }, [maxX, tx]);

  useEffect(() => {
    if (!wander || reduce || activity !== 'idle' || maxX < 24) return;

    let alive = true;
    let timer: ReturnType<typeof setTimeout>;

    const go = () => {
      if (!alive) return;
      const target = rand(0, maxX);
      const dist = Math.abs(target - xNow.current);
      if (dist < 36) {
        timer = setTimeout(go, rand(900, 2000));
        return;
      }
      // rabinho fica para trás: indo para a direita, vira
      Animated.timing(flip, {
        toValue: target > xNow.current ? -1 : 1,
        duration: 140,
        useNativeDriver: true,
      }).start();
      setWalking(true);
      Animated.timing(tx, {
        toValue: target,
        duration: (dist / SPEED_PX_PER_S) * 1000,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (!alive) return;
        if (finished) setWalking(false);
        timer = setTimeout(go, rand(1600, 4200));
      });
    };

    timer = setTimeout(go, rand(900, 1800));
    return () => {
      alive = false;
      clearTimeout(timer);
      tx.stopAnimation();
      setWalking(false);
    };
  }, [wander, reduce, activity, maxX, tx, flip]);

  const body = (
    <Animated.View style={{ width: size, height: size, transform: [{ translateX: tx }, { scaleX: flip }] }}>
      <PetAvatar
        species={species}
        size={size}
        mood={mood}
        activity={activity}
        walking={walking}
        reaction={reaction}
        joy={joy}
      />
      {fx ? <ActivityFx kind={fx.kind} icon={fx.icon} size={size} /> : null}
    </Animated.View>
  );

  return (
    <View style={{ width: stageWidth, height: size }}>
      {onPress ? (
        <Pressable
          onPress={() => onPress({ x: xNow.current + size / 2, y: size * 0.25 })}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          style={{ width: stageWidth, height: size }}
        >
          {body}
        </Pressable>
      ) : (
        body
      )}
    </View>
  );
}

/* ---------------------------------------------------------------------------
 * Efeitos das ações: comida cai na boca, bolhas no banho, brinquedo quicando.
 * -------------------------------------------------------------------------- */

type FxProps = {
  kind: 'food' | 'bath' | 'toy';
  icon?: string;
  size: number;
};

export function ActivityFx({ kind, icon, size }: FxProps) {
  const reduce = useReduceMotion();
  const t = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) return;
    t.setValue(0);
    const loop = Animated.loop(
      Animated.timing(t, {
        toValue: 1,
        duration: kind === 'bath' ? 1100 : 650,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [kind, t, reduce]);

  const bubbles = useMemo(
    () =>
      Array.from({ length: 9 }).map((_, i) => ({
        x: (i / 8) * 0.8 + 0.1 + (Math.random() - 0.5) * 0.06,
        s: 8 + Math.round(Math.random() * 12),
        d: i / 9,
      })),
    []
  );

  if (kind === 'bath') {
    return (
      <View style={[StyleSheet.absoluteFill, { width: size, height: size }]} pointerEvents="none">
        {bubbles.map((b, i) => {
          const phase = Animated.modulo(Animated.add(t, b.d), 1);
          return (
            <Animated.View
              key={i}
              style={{
                position: 'absolute',
                left: b.x * size - b.s / 2,
                top: size * 0.62,
                width: b.s,
                height: b.s,
                borderRadius: b.s,
                borderWidth: 1.5,
                borderColor: 'rgba(255,255,255,0.9)',
                backgroundColor: 'rgba(160,220,255,0.25)',
                opacity: phase.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 0.9, 0] }),
                transform: [{ translateY: phase.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.55] }) }],
              }}
            />
          );
        })}
      </View>
    );
  }

  const name = (icon || (kind === 'food' ? 'bowl-mix' : 'tennis-ball')) as keyof typeof MaterialCommunityIcons.glyphMap;

  if (kind === 'food') {
    return (
      <View style={[StyleSheet.absoluteFill, { width: size, height: size }]} pointerEvents="none">
        <Animated.View
          style={{
            position: 'absolute',
            left: size * 0.5 - 18,
            top: size * 0.08,
            opacity: t.interpolate({ inputRange: [0, 0.1, 0.8, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, size * 0.36] }) },
              { scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) },
            ],
          }}
        >
          <MaterialCommunityIcons name={name} size={36} color="#FFE8A3" />
        </Animated.View>
      </View>
    );
  }

  // brinquedo: quica ao lado do pet
  return (
    <View style={[StyleSheet.absoluteFill, { width: size, height: size }]} pointerEvents="none">
      <Animated.View
        style={{
          position: 'absolute',
          left: size * 0.74,
          top: size * 0.58,
          transform: [
            {
              translateY: t.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: [0, -size * 0.22, 0],
              }),
            },
            { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
          ],
        }}
      >
        <MaterialCommunityIcons name={name} size={34} color="#C0F93C" />
      </Animated.View>
    </View>
  );
}
