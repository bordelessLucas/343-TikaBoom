import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { PetActor } from './PetActor';
import { levelFromXp, petMood } from '../../lib/petConfig';
import { petBus } from '../../lib/petBus';
import { useReduceMotion } from '../LiveTap/HeartBurst';
import type { LivePetSnapshot } from '../../types/models';

type Props = {
  pet: LivePetSnapshot | null | undefined;
  left?: number;
  right?: number;
  bottom: number;
  size?: number;
};

const LANE = 150;

/**
 * Pet na LIVE (host e espectadores). Não captura toques.
 * Pula a cada curtida (Tap Tap) e fica radiante quando chove coração.
 */
export function LivePetOverlay({ pet, left, right, bottom, size = 104 }: Props) {
  const reduce = useReduceMotion();
  const enter = useRef(new Animated.Value(0)).current;
  const [reaction, setReaction] = useState(0);
  const [joy, setJoy] = useState(false);

  const present = !!pet;
  useEffect(() => {
    if (!present) {
      enter.setValue(0);
      return;
    }
    if (reduce) {
      enter.setValue(1);
      return;
    }
    Animated.spring(enter, { toValue: 1, friction: 6, tension: 120, useNativeDriver: true }).start();
  }, [present, enter, reduce]);

  // Reage aos toques: pulinho a cada ~250ms, alegria quando há rajada
  useEffect(() => {
    if (!present) return;
    let last = 0;
    let burst = 0;
    let burstAt = 0;
    let joyTimer: ReturnType<typeof setTimeout> | null = null;
    const off = petBus.onTap((count) => {
      const now = Date.now();
      if (now - last > 250) {
        last = now;
        setReaction((r) => r + 1);
      }
      if (now - burstAt > 2000) burst = 0;
      burstAt = now;
      burst += count;
      if (burst >= 8) {
        setJoy(true);
        if (joyTimer) clearTimeout(joyTimer);
        joyTimer = setTimeout(() => setJoy(false), 2000);
      }
    });
    return () => {
      off();
      if (joyTimer) clearTimeout(joyTimer);
    };
  }, [present]);

  if (!pet) return null;

  const mood = petMood(pet);
  const level = levelFromXp(pet.xp);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        s.wrap,
        {
          ...(right != null ? { right } : { left: left ?? 12 }),
          bottom,
          width: LANE,
          opacity: enter,
          transform: [
            { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
          ],
        },
      ]}
      accessible
      accessibilityLabel={`${pet.name}, pet do host, nível ${level}`}
    >
      <PetActor
        species={pet.species}
        size={size}
        mood={mood}
        reaction={reaction}
        joy={joy}
        stageWidth={LANE}
        wander
      />
      <View style={s.tag}>
        <Text style={s.tagName} numberOfLines={1}>
          {pet.name}
        </Text>
        <Text style={s.tagLevel}>Nv {level}</Text>
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', alignItems: 'center' },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
    paddingHorizontal: 10,
    height: 24,
    borderRadius: 999,
    backgroundColor: 'rgba(14,8,26,0.62)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    maxWidth: LANE,
  },
  tagName: { color: '#fff', fontSize: 12, fontWeight: '800', flexShrink: 1 },
  tagLevel: { color: '#C0F93C', fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
});
