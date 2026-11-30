/** Aviso leve entre a camada de Tap Tap e o pet da live (sem acoplar os dois). */
type Listener = (count: number) => void;

const listeners = new Set<Listener>();

export const petBus = {
  /** Alguém tocou na live (eu ou outro espectador). `count` = quantos toques. */
  emitTap(count = 1) {
    listeners.forEach((fn) => fn(count));
  },
  onTap(fn: Listener) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
