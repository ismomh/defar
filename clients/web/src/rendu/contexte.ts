// Ce qu'un composant d'écran sait de l'écran qui le contient.
import { createContext, useContext } from 'react';
import type { Ecran, Reference } from '../api/types';
import type { Formulaire } from '../ecrans/formulaire';
import type { Noeud } from './noeuds';

/** Tableau principal d'un écran : c'est lui qu'exporte le bouton « export » de l'écran. */
export interface ListeExportable {
  exporter(): Promise<void>;
}

export interface ContexteDEcran {
  ref: Reference;
  ecran: Ecran;
  /** Entité à laquelle se rapportent les bind de l'écran. */
  entite: Reference | null;
  contenu: Noeud[];
  /** Enregistrement affiché ou en cours de création ; null sur un écran sans enregistrement. */
  formulaire: Formulaire | null;
  /** Résultat des règles when, par règle ; null tant que le serveur n'a pas répondu. */
  conditions: Record<string, boolean> | null;
  /** Écran maître-détail : la ligne choisie devient l'enregistrement courant. */
  selection: { id: string | null; choisir(id: string | null): void } | null;
  listePrincipale: { current: ListeExportable | null };
  /** Fenêtres et panneaux ouverts par un élément « opens ». */
  ouverts: ReadonlySet<string>;
  ouvrir(id: string): void;
  fermer(id: string): void;
  /** Navigue sans que la garde de saisie s'interpose (après un enregistrement, une suppression). */
  aller(adresse: string, options?: { remplacer?: boolean }): void;
}

export const ContexteEcran = createContext<ContexteDEcran | null>(null);

export function useEcran(): ContexteDEcran {
  const ecran = useContext(ContexteEcran);
  if (!ecran) throw new Error("ce composant se dessine à l'intérieur d'un écran");
  return ecran;
}

/** Emplacement du composant : un champ dans un titre se réduit à sa valeur, un bouton dans un tableau est discret. */
export type Emplacement = 'page' | 'titre';
export const ContexteEmplacement = createContext<Emplacement>('page');
export const useEmplacement = (): Emplacement => useContext(ContexteEmplacement);
