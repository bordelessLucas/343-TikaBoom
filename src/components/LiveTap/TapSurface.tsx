import React, { useCallback, useRef } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

export type TapPoint = { x: number; y: number };

type Props = {
  /** Cada toque rápido (multi-dedo conta separado). Deslizar não conta. */
  onTaps: (taps: TapPoint[], area: { width: number; height: number }) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

const MAX_MOVE = 14;
const MAX_MS = 350;

/**
 * Área de toque transparente. Usa eventos brutos (onTouchStart/End) para:
 * - contar vários dedos ao mesmo tempo;
 * - ignorar deslizes (trocar de vídeo) e toques longos.
 */
export function TapSurface({ onTaps, disabled, style, accessibilityLabel = 'Curtir a live' }: Props) {
  const starts = useRef(new Map<string, { x: number; y: number; t: number }>());
  const area = useRef({ width: 0, height: 0 });

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    area.current = { width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height };
  }, []);

  const onTouchStart = useCallback((e: GestureResponderEvent) => {
    const now = Date.now();
    for (const t of e.nativeEvent.changedTouches) {
      starts.current.set(String(t.identifier), { x: t.locationX, y: t.locationY, t: now });
    }
  }, []);

  const onTouchEnd = useCallback(
    (e: GestureResponderEvent) => {
      const now = Date.now();
      const taps: TapPoint[] = [];
      for (const t of e.nativeEvent.changedTouches) {
        const key = String(t.identifier);
        const s = starts.current.get(key);
        starts.current.delete(key);
        if (!s) continue;
        const moved = Math.hypot(t.locationX - s.x, t.locationY - s.y);
        if (moved <= MAX_MOVE && now - s.t <= MAX_MS) {
          taps.push({ x: t.locationX, y: t.locationY });
        }
      }
      if (taps.length) onTaps(taps, area.current);
    },
    [onTaps]
  );

  const onTouchCancel = useCallback((e: GestureResponderEvent) => {
    for (const t of e.nativeEvent.changedTouches) starts.current.delete(String(t.identifier));
  }, []);

  if (disabled) return null;

  return (
    <View
      style={[StyleSheet.absoluteFill, style]}
      onLayout={onLayout}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Toque várias vezes para enviar corações"
      onAccessibilityTap={() =>
        onTaps([{ x: area.current.width / 2, y: area.current.height / 2 }], area.current)
      }
    />
  );
}
