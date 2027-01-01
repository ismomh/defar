// Ce que partagent les blocs d'une règle qu'on compose : ses mots, l'arbre et ses changements, et ce que l'essai choisi
// dit de chaque bloc (docs/conception-regles-avancees.md).
import { createContext, useContext } from 'react';

/** Bloc de l'arbre (src/studio/composeur-regle.js) : une valeur porte `v`, une condition porte `c`. */
export type Noeud = any;
export interface Champ { nom: string; label: string; type: string | null; valeurs?: { code: string; label: string }[]; cible?: string; plusieurs?: boolean; calcule?: boolean; requis?: boolean }
export interface RegleOfferte { ref: string; label: string; usage: string | null; description?: string | null; params: { nom: string; requis?: boolean; champ?: boolean }[]; /** Règle du module : où elle se range, et ce qu'elle dit. */ fonctionnalite?: string; expr?: unknown }
export interface VocabulaireDeRegle { objet: string; module?: string; /** Objets dont on peut compter ou additionner les fiches. */ mesurables?: string[]; objets: Record<string, { label: string; pluriel: string; champs: Champ[] }>; reglages: { nom: string; label: string; type: string | null }[]; regles: RegleOfferte[]; roles: { nom: string; label: string }[]; personnes: string | null; /** Noms de règle déjà pris dans le module. */ prises?: string[] }
export interface VuDuBloc { vrai?: boolean; texte?: string; echec?: string }
export interface Verdict { id: string; titre: string; detail: string; verdict: boolean | null; texte?: string; echec?: string }
export interface ChampChange { nom: string; label: string; type: string; valeur: any; change: boolean; valeurs?: { code: string; label: string }[] }
export interface Bascule { champ: string; label: string; sens: string | null; valeur: string; brut: any; verdict: boolean | null; texte?: string }
export interface Essai {
  valide: boolean; erreurs?: number; phrase: string | null; signaux: { code: string; ton: string; texte: string }[]; personas: { id: string; label: string }[]; selonLaPersonne: boolean;
  verdicts: Verdict[]; choisi: { id: string; blocs: Record<string, VuDuBloc>; si: ChampChange[]; bascules: Bascule[] } | null;
}
/** Bloc à choisir : où il est, ce qu'on attend, et ce qu'en faire. */
export interface AChoisir { titre: string; actuel: Noeud; relation: string | null; nature: { famille: string | null; valeurs?: Champ['valeurs']; cible?: string } | null; premier?: boolean; /** Colonne d'un tableau : ni fichier, ni plusieurs lignes. */ colonne?: boolean; /** Une liste de dates : les jours fériés d'un calcul de jours ouvrés. */ jours?: boolean; choisir: (n: Noeud) => void }

export interface Composition {
  voc: VocabulaireDeRegle;
  usage: string | null;
  lecture: boolean;
  vus: Record<string, VuDuBloc>;
  poser: (chemin: string, n: Noeud | undefined) => void;
  choisir: (c: AChoisir) => void;
  /** Nature du résultat attendu : le type de l'attribut calculé. */
  resultat: AChoisir['nature'];
}
export const Compose = createContext<Composition | null>(null);
export function useComposition(): Composition {
  const c = useContext(Compose);
  if (!c) throw new Error('bloc de règle hors du composeur');
  return c;
}
