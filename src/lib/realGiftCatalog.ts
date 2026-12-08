/**
 * Catálogo de Presentes Reais (físicos) — fase 1.
 * Preços/produtos são placeholders até o lojista/estoque entrar.
 */
export type RealGiftCategoryId =
  | 'camisa'
  | 'calca'
  | 'tenis'
  | 'moletom'
  | 'bone'
  | 'acessorio';

export type RealGiftSizeKind = 'clothing' | 'shoe' | 'none';

export type RealGiftCategory = {
  id: RealGiftCategoryId;
  label: string;
  emoji: string;
  sizeKind: RealGiftSizeKind;
};

export type RealGiftItem = {
  id: string;
  name: string;
  category: RealGiftCategoryId;
  priceCents: number;
  emoji: string;
  /** cor de fundo do card */
  swatch: string;
  /** foto do produto (enviada pelo admin); sem foto usa emoji + cor */
  imageUrl?: string | null;
  /** vídeo do efeito na live (opcional); sem vídeo o app anima o ícone */
  videoUrl?: string | null;
};

export const REAL_GIFT_CATEGORIES: RealGiftCategory[] = [
  { id: 'camisa', label: 'Camisas', emoji: '👕', sizeKind: 'clothing' },
  { id: 'calca', label: 'Calças', emoji: '👖', sizeKind: 'clothing' },
  { id: 'tenis', label: 'Tênis', emoji: '👟', sizeKind: 'shoe' },
  { id: 'moletom', label: 'Moletons', emoji: '🧥', sizeKind: 'clothing' },
  { id: 'bone', label: 'Bonés', emoji: '🧢', sizeKind: 'none' },
  { id: 'acessorio', label: 'Acessórios', emoji: '🎒', sizeKind: 'none' },
];

export const REAL_GIFT_ITEMS: RealGiftItem[] = [
  { id: 'camisa_basica', name: 'Camisa Básica', category: 'camisa', priceCents: 7990, emoji: '👕', swatch: '#2B2D42' },
  { id: 'camisa_oversized', name: 'Camisa Oversized', category: 'camisa', priceCents: 11990, emoji: '👕', swatch: '#3A0CA3' },
  { id: 'camisa_tikaboom', name: 'Camisa TikaBoom', category: 'camisa', priceCents: 12990, emoji: '⚡', swatch: '#1B4332' },
  { id: 'calca_jeans', name: 'Calça Jeans', category: 'calca', priceCents: 17990, emoji: '👖', swatch: '#1D3557' },
  { id: 'calca_jogger', name: 'Calça Jogger', category: 'calca', priceCents: 15990, emoji: '👖', swatch: '#343A40' },
  { id: 'calca_cargo', name: 'Calça Cargo', category: 'calca', priceCents: 18990, emoji: '👖', swatch: '#5F6F52' },
  { id: 'tenis_casual', name: 'Tênis Casual', category: 'tenis', priceCents: 24990, emoji: '👟', swatch: '#E5383B' },
  { id: 'tenis_corrida', name: 'Tênis de Corrida', category: 'tenis', priceCents: 29990, emoji: '👟', swatch: '#0077B6' },
  { id: 'tenis_skate', name: 'Tênis Skate', category: 'tenis', priceCents: 27990, emoji: '🛹', swatch: '#6A4C93' },
  { id: 'moletom_canguru', name: 'Moletom Canguru', category: 'moletom', priceCents: 19990, emoji: '🧥', swatch: '#495057' },
  { id: 'moletom_zip', name: 'Moletom com Zíper', category: 'moletom', priceCents: 21990, emoji: '🧥', swatch: '#7B2CBF' },
  { id: 'bone_aba_reta', name: 'Boné Aba Reta', category: 'bone', priceCents: 6990, emoji: '🧢', swatch: '#FF6B35' },
  { id: 'bone_trucker', name: 'Boné Trucker', category: 'bone', priceCents: 5990, emoji: '🧢', swatch: '#2A9D8F' },
  { id: 'mochila', name: 'Mochila', category: 'acessorio', priceCents: 15990, emoji: '🎒', swatch: '#264653' },
  { id: 'relogio', name: 'Relógio', category: 'acessorio', priceCents: 19990, emoji: '⌚', swatch: '#8D99AE' },
  { id: 'oculos', name: 'Óculos de Sol', category: 'acessorio', priceCents: 12990, emoji: '🕶️', swatch: '#212529' },
];

export function getRealGiftCategory(id: RealGiftCategoryId): RealGiftCategory {
  return REAL_GIFT_CATEGORIES.find((c) => c.id === id) || REAL_GIFT_CATEGORIES[0];
}

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
