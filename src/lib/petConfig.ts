import type { Pet, PetSpecies } from '../types/models';

export type PetPalette = {
  label: string;
  tagline: string;
  fur: string;
  furDark: string;
  belly: string;
  inner: string;
  nose: string;
  /** Fundo do cenário (cima, baixo) */
  stage: [string, string];
  suggestions: string[];
};

export const PET_SPECIES: PetSpecies[] = ['dog', 'cat', 'tiger', 'bunny', 'panda'];

export const SPECIES: Record<PetSpecies, PetPalette> = {
  dog: {
    label: 'Cachorrinho',
    tagline: 'Leal, brincalhão e sempre com fome.',
    fur: '#E3A86B',
    furDark: '#C2823F',
    belly: '#F7E4C9',
    inner: '#F4B6B0',
    nose: '#2B2230',
    stage: ['#3a2a63', '#25173f'],
    suggestions: ['Mel', 'Pipoca', 'Thor', 'Amora'],
  },
  cat: {
    label: 'Gatinho',
    tagline: 'Elegante, curioso e dorminhoco.',
    fur: '#B9BDD0',
    furDark: '#8D92AC',
    belly: '#EEF0F7',
    inner: '#F4A6BC',
    nose: '#F08FA8',
    stage: ['#33305f', '#1f1b3d'],
    suggestions: ['Mia', 'Nuvem', 'Luna', 'Fumaça'],
  },
  tiger: {
    label: 'Tigrinho',
    tagline: 'Pequeno, valente e cheio de energia.',
    fur: '#F2994A',
    furDark: '#8A3F0C',
    belly: '#FFF1DC',
    inner: '#F7B7A3',
    nose: '#2B2230',
    stage: ['#43285a', '#2a173f'],
    suggestions: ['Tigre', 'Fogo', 'Simba', 'Laranja'],
  },
  bunny: {
    label: 'Coelhinho',
    tagline: 'Fofo, tranquilo e cheio de pulinhos.',
    fur: '#F5EEE8',
    furDark: '#D9CCC2',
    belly: '#FFFFFF',
    inner: '#F9B8C8',
    nose: '#F08FA8',
    stage: ['#3b3068', '#241a45'],
    suggestions: ['Algodão', 'Nina', 'Pulo', 'Coco'],
  },
  panda: {
    label: 'Pandinha',
    tagline: 'Calmo, abraçável e adora comer.',
    fur: '#FFFFFF',
    furDark: '#252128',
    belly: '#F3F1F5',
    inner: '#F4B6C0',
    nose: '#252128',
    stage: ['#2f3a63', '#1b2140'],
    suggestions: ['Bambu', 'Kuma', 'Oreo', 'Pandora'],
  },
};

/* ------------------------------ Desgaste / nível ------------------------------ */

export const DECAY_PER_HOUR = { hunger: 5, hygiene: 3, happiness: 4, happinessStarving: 7 };

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** Mesmo cálculo do servidor (_pet_tick), usado para a barra descer enquanto a tela está aberta. */
export function projectStats(pet: Pet, now = Date.now()) {
  const h = Math.max(0, (now - pet.statsAt) / 3_600_000);
  const hapRate = pet.hunger < 20 ? DECAY_PER_HOUR.happinessStarving : DECAY_PER_HOUR.happiness;
  return {
    hunger: clamp(pet.hunger - h * DECAY_PER_HOUR.hunger),
    hygiene: clamp(pet.hygiene - h * DECAY_PER_HOUR.hygiene),
    happiness: clamp(pet.happiness - h * hapRate),
  };
}

const XP_BASE = 40;

export function levelFromXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / XP_BASE)) + 1;
}

/** Progresso (0..1) dentro do nível atual */
export function levelProgress(xp: number): { level: number; progress: number; toNext: number } {
  const level = levelFromXp(xp);
  const start = XP_BASE * (level - 1) ** 2;
  const end = XP_BASE * level ** 2;
  return { level, progress: (xp - start) / (end - start), toNext: end - xp };
}

/* ---------------------------------- Humor ---------------------------------- */

export type PetMood = 'happy' | 'ok' | 'hungry' | 'dirty' | 'sad';

type Stats = { hunger: number; hygiene: number; happiness: number };

/** O que mais precisa de atenção manda no humor. */
export function petMood(s: Stats): PetMood {
  const worst = Math.min(s.hunger, s.hygiene, s.happiness);
  if (worst >= 60) return 'happy';
  if (worst >= 30) return 'ok';
  if (s.hunger === worst) return 'hungry';
  if (s.hygiene === worst) return 'dirty';
  return 'sad';
}

const MESSAGES: Record<PetMood, string[]> = {
  happy: ['Tô muito feliz hoje!', 'Você cuida bem de mim.', 'Vamos brincar mais tarde?'],
  ok: ['Tudo certo por aqui.', 'Uma brincadeira cairia bem.', 'Tô de olho no pote.'],
  hungry: ['Minha barriga tá roncando...', 'Tem ração aí?', 'Fome. Muita fome.'],
  dirty: ['Preciso de um banho.', 'Tô com cheirinho de bicho.', 'Um banho de espuma, por favor.'],
  sad: ['Tô meio triste...', 'Vem brincar comigo?', 'Senti sua falta.'],
};

export function petMessage(mood: PetMood, seed = 0): string {
  const list = MESSAGES[mood];
  return list[Math.abs(seed) % list.length];
}

export const STAT_META = {
  hunger: { label: 'Fome', icon: 'food-drumstick' },
  hygiene: { label: 'Higiene', icon: 'shower-head' },
  happiness: { label: 'Alegria', icon: 'emoticon-happy' },
} as const;

export const KIND_META = {
  food: { label: 'Comida', verb: 'Alimentar', icon: 'bowl-mix', stat: 'hunger' },
  bath: { label: 'Banho', verb: 'Dar banho', icon: 'shower-head', stat: 'hygiene' },
  toy: { label: 'Diversão', verb: 'Brincar', icon: 'tennis-ball', stat: 'happiness' },
} as const;
