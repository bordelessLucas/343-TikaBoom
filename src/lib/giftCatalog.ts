import type { ImageSourcePropType } from 'react-native';

/**
 * Memória / galeria de presentes com vídeo de efeito.
 * Thumb = ícone na lista; videoUri = animação central ao enviar.
 */
export type GiftCatalogItem = {
  id: string;
  name: string;
  price: number;
  imageUri: ImageSourcePropType;
  /** require() do .mp4 em assets/gifts */
  videoUri?: number;
  isRealGift?: boolean;
};

/** Vídeos de efeito (dev) — arquivos em assets/gifts/ */
export const GIFT_EFFECT_VIDEOS = {
  tika_boom: require('../../assets/gifts/fx_tika_boom.mp4'),
  dragao: require('../../assets/gifts/fx_dragao.mp4'),
  fada: require('../../assets/gifts/fx_fada.mp4'),
  metamorfose: require('../../assets/gifts/fx_metamorfose.mp4'),
  evolucao: require('../../assets/gifts/fx_evolucao.mp4'),
  presente_especial: require('../../assets/gifts/fx_presente_especial.mp4'),
} as const;

/** Capas = frame preview do próprio vídeo */
export const GIFT_EFFECT_COVERS = {
  tika_boom: require('../../assets/gifts/fx_tika_boom_cover.jpg'),
  dragao: require('../../assets/gifts/fx_dragao_cover.jpg'),
  fada: require('../../assets/gifts/fx_fada_cover.jpg'),
  metamorfose: require('../../assets/gifts/fx_metamorfose_cover.jpg'),
  evolucao: require('../../assets/gifts/fx_evolucao_cover.jpg'),
  presente_especial: require('../../assets/gifts/fx_presente_especial_cover.jpg'),
} as const;

/** Presentes com efeito em vídeo (galeria / memória) */
export const GIFT_VIDEO_GALLERY: GiftCatalogItem[] = [
  {
    id: 'tika',
    name: 'Tika Boom!',
    price: 5000,
    imageUri: GIFT_EFFECT_COVERS.tika_boom,
    videoUri: GIFT_EFFECT_VIDEOS.tika_boom,
  },
  {
    id: '2',
    name: 'Dragão',
    price: 5000,
    imageUri: GIFT_EFFECT_COVERS.dragao,
    videoUri: GIFT_EFFECT_VIDEOS.dragao,
  },
  {
    id: '5',
    name: 'Fada',
    price: 5000,
    imageUri: GIFT_EFFECT_COVERS.fada,
    videoUri: GIFT_EFFECT_VIDEOS.fada,
  },
  {
    id: '3',
    name: 'Metamorfose',
    price: 3000,
    imageUri: GIFT_EFFECT_COVERS.metamorfose,
    videoUri: GIFT_EFFECT_VIDEOS.metamorfose,
  },
  {
    id: '4',
    name: 'Metamorfose Evolução',
    price: 4000,
    imageUri: GIFT_EFFECT_COVERS.evolucao,
    videoUri: GIFT_EFFECT_VIDEOS.evolucao,
  },
  {
    id: 'presente_real',
    name: 'Presente Especial',
    price: 100,
    imageUri: GIFT_EFFECT_COVERS.presente_especial,
    videoUri: GIFT_EFFECT_VIDEOS.presente_especial,
    isRealGift: true,
  },
];

const byId = new Map(GIFT_VIDEO_GALLERY.map((g) => [g.id, g]));

/** Alias de IDs usados em Battle / LiveWatch → galeria */
const ID_ALIASES: Record<string, string> = {
  '31': 'tika',
  dragao: '2',
  fada: '5',
  '47': 'presente_real',
  presente_real: 'presente_real',
};

export function resolveGiftEffect(giftId: string): GiftCatalogItem | undefined {
  const key = ID_ALIASES[giftId] || giftId;
  return byId.get(key);
}

export function getGiftEffectVideo(giftId: string): number | undefined {
  return resolveGiftEffect(giftId)?.videoUri;
}
