// Petit magasin partagé hors de React (session, avis, saisies en cours) : une valeur, ses abonnés, un crochet.
import { useSyncExternalStore } from 'react';

export interface Magasin<T> {
  lire(): T;
  poser(suivant: T | ((avant: T) => T)): void;
  abonner(f: () => void): () => void;
}

export function creerMagasin<T>(depart: T): Magasin<T> {
  let valeur = depart;
  const abonnes = new Set<() => void>();
  return {
    lire: () => valeur,
    poser(suivant) {
      const v = typeof suivant === 'function' ? (suivant as (avant: T) => T)(valeur) : suivant;
      if (Object.is(v, valeur)) return;
      valeur = v;
      for (const f of [...abonnes]) f();
    },
    abonner(f) { abonnes.add(f); return () => { abonnes.delete(f); }; },
  };
}

export const useMagasin = <T,>(m: Magasin<T>): T => useSyncExternalStore(m.abonner, m.lire, m.lire);
