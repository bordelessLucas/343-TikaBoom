import { supabase, auth } from '../lib/supabase';
import { mapLivePet } from '../lib/mappers';
import { InsufficientFundsError, walletService } from './walletService';
import type { LivePetSnapshot, Pet, PetItem, PetSpecies } from '../types/models';

export type { Pet, PetItem, PetSpecies, LivePetSnapshot };

const mapPet = (r: any): Pet => ({
  id: r.id,
  name: r.name,
  species: r.species,
  hunger: Number(r.hunger) || 0,
  hygiene: Number(r.hygiene) || 0,
  happiness: Number(r.happiness) || 0,
  xp: Number(r.xp) || 0,
  statsAt: r.stats_at ? new Date(r.stats_at).getTime() : Date.now(),
});

const mapItem = (r: any): PetItem => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  icon: r.icon,
  priceCents: Number(r.price_cents) || 0,
  hunger: Number(r.hunger) || 0,
  hygiene: Number(r.hygiene) || 0,
  happiness: Number(r.happiness) || 0,
  xp: Number(r.xp) || 0,
});

/** Erro de regra de negócio com código estável para a UI. */
export class PetError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'PetError';
    this.code = code;
  }
}

function toError(message?: string): Error {
  const m = message || '';
  if (m.includes('NOT_AUTHENTICATED')) return new PetError('NOT_AUTHENTICATED', 'Faça login para continuar.');
  if (m.includes('PET_EXISTS')) return new PetError('PET_EXISTS', 'Você já tem um pet.');
  if (m.includes('INVALID_NAME')) return new PetError('INVALID_NAME', 'Escolha um nome de 1 a 16 letras.');
  if (m.includes('NO_PET')) return new PetError('NO_PET', 'Adote um pet primeiro.');
  if (m.includes('NO_STOCK')) return new PetError('NO_STOCK', 'Você não tem mais esse item. Compre na loja.');
  if (m.includes('PET_NOT_NEEDED')) return new PetError('PET_NOT_NEEDED', 'Seu pet não precisa disso agora.');
  if (m.includes('NOT_HOST')) return new PetError('NOT_HOST', 'Só o host da live pode fazer isso.');
  if (/function .*does not exist|relation .*does not exist|schema cache/i.test(m)) {
    return new PetError('NOT_READY', 'Pets ainda não estão ativos no servidor (rode a migration de pets).');
  }
  return new Error(m || 'Não foi possível concluir. Tente de novo.');
}

export const petService = {
  /** Pet do usuário (null se ainda não adotou). O servidor já aplica o desgaste. */
  async getMyPet(): Promise<Pet | null> {
    if (!auth.currentUser) return null;
    const { data, error } = await supabase.rpc('pet_get');
    if (error) throw toError(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    return row ? mapPet(row) : null;
  },

  async adopt(species: PetSpecies, name: string): Promise<Pet> {
    const { data, error } = await supabase.rpc('pet_adopt', { p_species: species, p_name: name.trim() });
    if (error) throw toError(error.message);
    return mapPet(Array.isArray(data) ? data[0] : data);
  },

  async rename(name: string): Promise<Pet> {
    const { data, error } = await supabase.rpc('pet_rename', { p_name: name.trim() });
    if (error) throw toError(error.message);
    return mapPet(Array.isArray(data) ? data[0] : data);
  },

  async listItems(): Promise<PetItem[]> {
    const { data, error } = await supabase
      .from('pet_items')
      .select('*')
      .eq('active', true)
      .order('sort', { ascending: true });
    if (error) throw toError(error.message);
    return (data || []).map(mapItem);
  },

  /** itemId -> quantidade em estoque */
  async getInventory(): Promise<Record<string, number>> {
    const user = auth.currentUser;
    if (!user) return {};
    const { data, error } = await supabase
      .from('pet_inventory')
      .select('item_id, qty')
      .eq('owner_id', user.uid);
    if (error) throw toError(error.message);
    const out: Record<string, number> = {};
    for (const r of data || []) out[r.item_id] = Number(r.qty) || 0;
    return out;
  },

  /** Compra com saldo da carteira. Lança InsufficientFundsError se faltar dinheiro. */
  async buy(item: PetItem, qty = 1): Promise<number> {
    const { data, error } = await supabase.rpc('pet_buy_item', { p_item_id: item.id, p_qty: qty });
    if (error) {
      if (error.message?.includes('INSUFFICIENT_FUNDS')) {
        const balance = await walletService.getBalanceCents().catch(() => 0);
        throw new InsufficientFundsError(balance, item.priceCents * qty);
      }
      throw toError(error.message);
    }
    return Number(data ?? 0);
  },

  async use(item: PetItem): Promise<Pet> {
    const { data, error } = await supabase.rpc('pet_use_item', { p_item_id: item.id });
    if (error) throw toError(error.message);
    return mapPet(Array.isArray(data) ? data[0] : data);
  },

  /* --------------------------------- LIVE --------------------------------- */

  /** Liga/desliga o pet na live (só o host). Devolve a foto do pet ou null. */
  async setLivePet(liveId: string, on: boolean): Promise<LivePetSnapshot | null> {
    const { data, error } = await supabase.rpc('live_set_pet', { p_live_id: liveId, p_on: on });
    if (error) throw toError(error.message);
    return mapLivePet(data);
  },

  /** Pet da live em tempo real (Realtime + sondagem de segurança). */
  subscribeLivePet(liveId: string, onPet: (pet: LivePetSnapshot | null) => void): () => void {
    let alive = true;
    const push = (raw: any) => {
      if (alive) onPet(mapLivePet(raw));
    };
    const load = () =>
      supabase
        .from('lives')
        .select('pet')
        .eq('id', liveId)
        .maybeSingle()
        .then(({ data }) => data && push((data as any).pet))
        .then(undefined, () => {});

    load();

    const channel = supabase
      .channel(`live-pet:${liveId}:${Date.now()}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'lives', filter: `id=eq.${liveId}` },
        (payload: any) => push(payload?.new?.pet)
      )
      .subscribe();

    const poll = setInterval(load, 8000);

    return () => {
      alive = false;
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  },
};
