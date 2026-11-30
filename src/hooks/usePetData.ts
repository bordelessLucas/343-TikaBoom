import { useCallback, useEffect, useRef, useState } from 'react';
import { petService, type Pet, type PetItem } from '../services/petService';
import { walletService } from '../services/walletService';

/** Pet + loja + estoque + saldo, com recarga e atualização do saldo em tempo real. */
export function usePetData() {
  const [pet, setPet] = useState<Pet | null>(null);
  const [items, setItems] = useState<PetItem[]>([]);
  const [inventory, setInventory] = useState<Record<string, number>>({});
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [p, list, inv, bal] = await Promise.all([
        petService.getMyPet(),
        petService.listItems(),
        petService.getInventory(),
        walletService.getBalanceCents().catch(() => 0),
      ]);
      if (!alive.current) return;
      setPet(p);
      setItems(list);
      setInventory(inv);
      setBalance(bal);
    } catch (e: any) {
      if (alive.current) setError(e?.message || 'Não foi possível carregar seu pet.');
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    load();
    const unsub = walletService.subscribeChanges(() => {
      walletService
        .getBalanceCents()
        .then((b) => alive.current && setBalance(b))
        .catch(() => {});
    });
    return () => {
      alive.current = false;
      unsub();
    };
  }, [load]);

  return { pet, setPet, items, inventory, setInventory, balance, setBalance, loading, error, reload: load };
}
