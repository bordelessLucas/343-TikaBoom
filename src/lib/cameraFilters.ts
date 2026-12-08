export type FilterLayer = {
  color: string;
  opacity: number;
};

export type CameraFilter = {
  id: string;
  name: string;
  swatch: string;
  layers: FilterLayer[];
  glow?: number;
  vignette?: boolean;
};

/** Grades de cor full-screen (estilo Instagram) */
export const CAMERA_FILTERS: CameraFilter[] = [
  { id: 'normal', name: 'Original', swatch: '#888888', layers: [] },
  {
    id: 'clarendon',
    name: 'Clarendon',
    swatch: '#4A90D9',
    layers: [
      { color: '#1E3A8A', opacity: 0.22 },
      { color: '#FFFFFF', opacity: 0.08 },
    ],
  },
  {
    id: 'frio',
    name: 'Frio',
    swatch: '#7EB6FF',
    layers: [
      { color: '#1B3A5C', opacity: 0.28 },
      { color: '#A8D4FF', opacity: 0.12 },
    ],
    vignette: true,
  },
  {
    id: 'tropical',
    name: 'Tropical',
    swatch: '#2EC4B6',
    layers: [
      { color: '#FF9F1C', opacity: 0.14 },
      { color: '#2EC4B6', opacity: 0.18 },
      { color: '#FFF3B0', opacity: 0.08 },
    ],
  },
  {
    id: 'juno',
    name: 'Juno',
    swatch: '#F4A261',
    layers: [
      { color: '#E76F51', opacity: 0.2 },
      { color: '#F4A261', opacity: 0.12 },
    ],
  },
  {
    id: 'valencia',
    name: 'Valencia',
    swatch: '#E9C46A',
    layers: [
      { color: '#F4A261', opacity: 0.22 },
      { color: '#FFF3CD', opacity: 0.1 },
    ],
  },
  {
    id: 'peach',
    name: 'Peach',
    swatch: '#FFB4A2',
    layers: [
      { color: '#FFB4A2', opacity: 0.24 },
      { color: '#FFCDB2', opacity: 0.12 },
    ],
    glow: 0.1,
  },
  {
    id: 'softglow',
    name: 'Soft Glow',
    swatch: '#FFD6E0',
    layers: [
      { color: '#FFD6E0', opacity: 0.16 },
      { color: '#FFFFFF', opacity: 0.12 },
    ],
    glow: 0.14,
  },
  {
    id: 'warm',
    name: 'Quente',
    swatch: '#FF7A59',
    layers: [
      { color: '#FF6B35', opacity: 0.2 },
      { color: '#FFD166', opacity: 0.1 },
    ],
  },
  {
    id: 'cinema',
    name: 'Cinema',
    swatch: '#264653',
    layers: [
      { color: '#1D3557', opacity: 0.3 },
      { color: '#E9C46A', opacity: 0.07 },
    ],
    vignette: true,
  },
  {
    id: 'neon',
    name: 'Neon',
    swatch: '#FF00AA',
    layers: [
      { color: '#FF006E', opacity: 0.2 },
      { color: '#8338EC', opacity: 0.14 },
    ],
    vignette: true,
  },
];

export type BeautyConfig = {
  smooth: boolean;
  brighten: boolean;
  blush: boolean;
  softFace: boolean;
  intensity: 1 | 2 | 3;
};

export const DEFAULT_BEAUTY: BeautyConfig = {
  smooth: true,
  brighten: true,
  blush: true,
  softFace: true,
  intensity: 2,
};

/** Fallback local (só se DeepAR não estiver configurado) */
export type FaceEffectId =
  | 'none'
  | 'anime'
  | 'doll'
  | 'flower'
  | 'sunglasses'
  | 'bear'
  | 'biglips'
  | 'sparkle'
  | 'beauty'
  | 'cat';

export type FaceEffect = {
  id: FaceEffectId;
  name: string;
  emoji: string;
  swatch: string;
};

export const FACE_EFFECTS: FaceEffect[] = [
  { id: 'none', name: 'Nenhum', emoji: '🙂', swatch: '#666' },
  { id: 'sunglasses', name: 'Óculos', emoji: '🕶️', swatch: '#222' },
  { id: 'bear', name: 'Urso', emoji: '🐻', swatch: '#C4A484' },
  { id: 'cat', name: 'Gato', emoji: '🐱', swatch: '#FF9F1C' },
  { id: 'sparkle', name: 'Brilho', emoji: '✨', swatch: '#FFD6E0' },
  { id: 'beauty', name: 'Beauty', emoji: '💄', swatch: '#FF6B9D' },
];

export function getFilterById(id: string): CameraFilter {
  return CAMERA_FILTERS.find((f) => f.id === id) || CAMERA_FILTERS[0];
}
