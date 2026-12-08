import React from 'react';
import { View, StyleSheet, Dimensions } from 'react-native';
import {
  BeautyConfig,
  CameraFilter,
  FaceEffectId,
  getFilterById,
} from '../../lib/cameraFilters';

type Props = {
  filterId: string;
  beautyOn?: boolean;
  beauty?: BeautyConfig;
  faceEffect?: FaceEffectId;
  facing?: 'front' | 'back';
  interactive?: boolean;
};

const { height: H, width: W } = Dimensions.get('window');

/**
 * Overlay full-screen: filtros de cor + embelezamento.
 * Efeitos de bichinho / AR ficam no DeepAR (não aqui).
 */
export function FilterOverlay({
  filterId,
  beautyOn = false,
  beauty,
}: Props) {
  const filter: CameraFilter = getFilterById(filterId);
  const intensity = beauty?.intensity ?? 2;
  const i = 0.06 * intensity;

  return (
    <View style={[StyleSheet.absoluteFill, styles.root]} pointerEvents="none">
      {/* Color grade full-bleed */}
      {filter.layers.map((layer, idx) => (
        <View
          key={`${filter.id}-${idx}`}
          style={[StyleSheet.absoluteFill, { backgroundColor: layer.color, opacity: layer.opacity }]}
        />
      ))}
      {(filter.glow ?? 0) > 0 && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#FFF', opacity: filter.glow }]} />
      )}
      {(filter.vignette || filter.id === 'cinema' || filter.id === 'neon' || filter.id === 'frio') && (
        <>
          <View style={styles.vignetteTop} />
          <View style={styles.vignetteBottom} />
          <View style={styles.vignetteLeft} />
          <View style={styles.vignetteRight} />
        </>
      )}

      {/* Beleza — cada toggle tem efeito visível próprio */}
      {beautyOn && (
        <>
          {beauty?.smooth ? (
            <View style={[styles.smoothWash, { opacity: 0.1 + i }]} />
          ) : null}
          {beauty?.brighten ? (
            <View style={[styles.brightenWash, { opacity: 0.08 + i * 0.7 }]} />
          ) : null}
          {beauty?.softFace ? (
            <View style={[styles.faceGlow, { opacity: 0.14 + i }]} />
          ) : null}
          {beauty?.blush ? (
            <View style={styles.blushStage}>
              <View style={[styles.blush, { left: W * 0.18, opacity: 0.28 + i }]} />
              <View style={[styles.blush, { right: W * 0.18, opacity: 0.28 + i }]} />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    zIndex: 2,
  },
  vignetteTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: H * 0.14,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  vignetteBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: H * 0.16,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  vignetteLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: W * 0.08,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  vignetteRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: W * 0.08,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  smoothWash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFE4EC',
  },
  brightenWash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFFFFF',
  },
  faceGlow: {
    position: 'absolute',
    alignSelf: 'center',
    top: '28%',
    width: W * 0.72,
    height: W * 0.88,
    borderRadius: W * 0.4,
    backgroundColor: '#FFD6E8',
  },
  blushStage: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
  },
  blush: {
    position: 'absolute',
    top: '42%',
    width: 70,
    height: 40,
    borderRadius: 24,
    backgroundColor: '#FF6B9D',
  },
});
