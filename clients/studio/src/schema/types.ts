import type { ReactNode } from 'react';

export type MarqueSchema = 'ajoute' | 'modifie' | 'retire';
/** Mot qui accompagne toujours la couleur d'une marque. */
export const MOTS: Record<MarqueSchema, string> = { ajoute: 'Ajouté', modifie: 'Modifié', retire: 'Retiré' };

export interface LigneNoeud { id: string; texte: string; detail?: string; marque?: MarqueSchema }
/** Bloc d'un schéma. Ses textes viennent du modèle et sont posés comme du texte. */
export interface NoeudSchema {
  id: string;
  titre: string;
  detail?: string;
  /** Sorte dite aux lecteurs d'écran (« Objet », « État »). */
  sorte: string;
  forme?: 'bloc' | 'etat' | 'depart' | 'fin' | 'note' | 'evenement';
  lignes?: LigneNoeud[];
  /** Toutes ses lignes, montrées quand il est choisi, sans déplacer les autres blocs. */
  toutes?: LigneNoeud[];
  /** Voisin d'un autre module : montré pour situer. */
  estompe?: boolean;
  marque?: MarqueSchema;
  /** Un problème à regarder, en mots. */
  alerte?: string;
  largeur?: number;
  /** Place voulue. Quand tous les blocs en ont une, le schéma la suit au lieu de calculer la disposition. */
  place?: { x: number; y: number };
}
export interface LienSchema {
  id: string;
  source: string;
  cible: string;
  libelle?: string;
  /** Phrase entière, pour qui ne voit pas le dessin (« Une demande concerne un fournisseur »). */
  phrase: string;
  pointille?: boolean;
  double?: boolean;
  marque?: MarqueSchema;
  accent?: boolean;
  /** Un simple rattachement, sans sens de lecture : pas de flèche. */
  sansFleche?: boolean;
  /** Même élément du modèle que d'autres liens (une transition qui part de plusieurs états) : ils se choisissent ensemble. */
  groupe?: string;
  /** Seconde ligne du nom : ce qu'une lecture particulière ajoute (étapes d'un scénario, transition non vérifiée). */
  note?: string;
  /** Un problème à regarder, que `note` dit en mots. */
  alerte?: boolean;
}

export interface PropsSchema {
  /** Nom du schéma, dit aux lecteurs d'écran et donné au fichier exporté. */
  nom: string;
  /** Clé des positions gardées dans le navigateur. */
  cle: string;
  noeuds: NoeudSchema[];
  liens: LienSchema[];
  sens?: 'LR' | 'TB';
  actif?: string | null;
  ouvrirNoeud?: (id: string) => void;
  ouvrirLien?: (id: string) => void;
  ouvrirLigne?: (noeud: string, ligne: string) => void;
  /** Tirer un lien d'un bloc à un autre ; sans ces gestes, le schéma se lit seulement. */
  relier?: (source: string, cible: string) => void;
  /** Lien lâché dans le vide, ou double-clic dans le vide (`source` null). */
  poser?: (source: string | null) => void;
  /** Nom du bouton « + » du schéma ; sans lui, la page a déjà le sien. */
  ajouter?: string;
  legende?: ReactNode;
  outils?: ReactNode;
  hauteur?: number | string;
}
