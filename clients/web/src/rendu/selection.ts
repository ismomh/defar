// Dossiers cochés d'une liste. La sélection suit d'une page et d'un tri à l'autre ; elle se vide quand la vue, un
// filtre ou la recherche change, pour ne jamais agir sur une ligne que la liste ne montre plus. Rien n'est gardé.
import { useCallback, useState } from 'react';
import { DOSSIERS_AU_PLUS } from '../modele/actionsGroupees';

export interface Selection<T extends { id: string }> {
  /** Dossiers cochés, dans l'ordre où ils l'ont été. */
  dossiers: T[];
  a(id: string): boolean;
  /** Coche ou décoche une ligne ; avec `plage`, toutes celles qui la séparent de la dernière touchée. */
  basculer(ligne: T, visibles: T[], plage: boolean): void;
  /** Coche ou décoche des lignes d'un coup. */
  poser(lignes: T[], cochees: boolean): void;
  /** Remplace la sélection. */
  remplacer(lignes: T[]): void;
  retirer(ids: string[]): void;
  /** Remet à jour des dossiers relus ; ceux que la relecture n'a pas rendus ne sont plus cochés. */
  actualiser(ids: string[], relus: T[]): void;
  vider(): void;
}

interface Etat<T> { contexte: string; choisis: Map<string, T>; ancre: string | null }

/** `contexte` : ce qui définit la liste ; un autre contexte repart d'une sélection vide. `trop` : le maximum est atteint. */
export function useSelection<T extends { id: string }>(contexte: string, visibles: T[], trop: () => void): Selection<T> {
  const [garde, setGarde] = useState<Etat<T>>({ contexte, choisis: new Map(), ancre: null });
  const etat: Etat<T> = garde.contexte === contexte ? garde : { contexte, choisis: new Map(), ancre: null };
  const changer = useCallback((f: (choisis: Map<string, T>) => void, ancre: string | null = null) => {
    setGarde((avant) => {
      const choisis = new Map(avant.contexte === contexte ? avant.choisis : []);
      f(choisis);
      return { contexte, choisis, ancre };
    });
  }, [contexte]);
  const poser = (lignes: T[], cochees: boolean, ancre: string | null = null) => {
    const nouvelles = cochees ? lignes.filter((l) => !etat.choisis.has(l.id)) : [];
    const place = DOSSIERS_AU_PLUS - etat.choisis.size;
    if (nouvelles.length > place) trop();
    changer((choisis) => {
      if (cochees) for (const l of nouvelles.slice(0, Math.max(place, 0))) choisis.set(l.id, l);
      else for (const l of lignes) choisis.delete(l.id);
    }, ancre);
  };
  // Une ligne relue remplace celle qu'on avait cochée : on décide sur ce qui est montré.
  const relues = new Map(visibles.map((l) => [l.id, l]));
  return {
    dossiers: [...etat.choisis.values()].map((l) => relues.get(l.id) ?? l),
    a: (id) => etat.choisis.has(id),
    basculer: (ligne, ordre, plage) => {
      const cochees = !etat.choisis.has(ligne.id);
      const de = ordre.findIndex((l) => l.id === etat.ancre);
      const vers = ordre.findIndex((l) => l.id === ligne.id);
      const lignes = plage && de >= 0 && vers >= 0 ? ordre.slice(Math.min(de, vers), Math.max(de, vers) + 1) : [ligne];
      poser(lignes, plage && de >= 0 ? true : cochees, ligne.id);
    },
    poser: (lignes, cochees) => poser(lignes, cochees),
    remplacer: (lignes) => changer((choisis) => { choisis.clear(); for (const l of lignes.slice(0, DOSSIERS_AU_PLUS)) choisis.set(l.id, l); }),
    retirer: (ids) => changer((choisis) => { for (const id of ids) choisis.delete(id); }),
    actualiser: (ids, relus) => changer((choisis) => {
      const parId = new Map(relus.map((l) => [l.id, l]));
      for (const id of ids) {
        const lu = parId.get(id);
        if (!lu) choisis.delete(id);
        else if (choisis.has(id)) choisis.set(id, lu);
      }
    }),
    vider: () => changer((choisis) => choisis.clear()),
  };
}
