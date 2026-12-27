import type { ReactNode } from 'react';
import type { Action } from '../atelier/base';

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
  /** Place gardée sous ses lignes pour en écrire une. */
  saisie?: boolean;
  /** Voisin d'un autre module : montré pour situer. */
  estompe?: boolean;
  marque?: MarqueSchema;
  /** Un problème à regarder, en mots. */
  alerte?: string;
  /** Numéro des notes posées sur ce bloc (relecture). */
  repere?: string;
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
  /** Numéro des notes posées sur ce lien (relecture). */
  repere?: string;
}

/** Un geste sur un bloc, un lien ou le fond : le même au clic droit, dans la barre au-dessus du bloc et au clavier. */
export interface GesteSchema extends Action {
  /** Montré dans la barre : son nom court, ou `icone` pour l'icône seule. */
  barre?: string;
  /** Fait par le schéma lui-même : écrire le nom ou une ligne dans le bloc. */
  surPlace?: 'nom' | 'ligne';
}
/** Cible d'un geste : un bloc, un lien, ou le fond du schéma. */
export type CibleGeste = { sorte: 'bloc' | 'lien'; id: string } | null;
/** Tout ce qu'on peut faire depuis le dessin (docs/design/maquettes/UX-G). Chaque geste existe aussi dans la liste. */
export interface GestesSchema {
  de: (cible: CibleGeste) => (GesteSchema | null | false | undefined)[];
  /** Nom écrit sur place ; ce qu'on lit d'abord dans le champ est le titre du bloc. */
  renommer: (id: string, nom: string) => Promise<unknown>;
  /** Clic sur le « + » d'un bloc : ajouter ce qui vient après, déjà relié. */
  suivant: { libelle: string; faire: (id: string) => void };
  /** Ligne écrite dans le bloc choisi (un attribut). Rend vrai quand elle est écrite. */
  ligne?: { libelle: string; types: string[]; ajouter: (id: string, nom: string, type: number) => Promise<boolean> };
  /** Tirer un bout d'un lien vers un autre bloc. `arrivee` : ce bout seulement. */
  rebrancher: { bouts: 'deux' | 'arrivee'; faire: (lien: string, bout: 'depart' | 'arrivee', vers: string) => void };
  /** Gestes rappelés par « ? » : [ce qu'on fait, ce qui se passe]. */
  rappel: [string, string][];
}
/** Petit formulaire posé dans le dessin, près de ce qu'il complète. */
export interface CarteSchema {
  titre: string;
  contenu: ReactNode;
  fermer: () => void;
  /** Bloc ou lien près duquel il s'ouvre ; sans lui, là où l'on a cliqué. */
  pres?: string;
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
  /** Gestes sur les blocs et les liens ; sans eux, on choisit et on lit. */
  gestes?: GestesSchema;
  carte?: CarteSchema | null;
  /** Nom du bouton « + » du schéma ; sans lui, la page a déjà le sien. */
  ajouter?: string;
  legende?: ReactNode;
  outils?: ReactNode;
  hauteur?: number | string;
}
