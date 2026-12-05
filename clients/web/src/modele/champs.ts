// Déduction d'un champ depuis le modèle : composant de saisie, libellé, aide, caractère obligatoire
// et lecture seule. C'est ce qui permet au composant « field » de n'écrire que son bind dans l'écran.
import type { Enregistrement, Membre, MetaApplication, Reference } from '../api/types';
import { libelleDeChemin, resoudreChemin } from './modele';

export type Saisie =
  | 'texte' | 'texteLong' | 'email' | 'telephone' | 'url'
  | 'entier' | 'decimal' | 'montant' | 'booleen'
  | 'date' | 'dateHeure' | 'heure' | 'enumeration'
  | 'lien' | 'liens' | 'fichier' | 'image'
  | 'composition' | 'lies' | 'inconnu';

/** Pourquoi un champ ne se saisit pas. */
export type RaisonDeLecture =
  | 'chemin'          // lié à travers une relation
  | 'inconnu'         // attribut absent du modèle servi à l'utilisateur
  | 'calcule'         // attribut calculé
  | 'etat'            // attribut d'état du workflow
  | 'droit'           // lecture seule pour l'utilisateur (droits, readOnly)
  | 'enregistrement'  // l'enregistrement ne se modifie pas maintenant (_allowed.update)
  | 'cible'           // l'entité liée n'est pas consultable par l'utilisateur
  | 'liaison'         // relation portée par l'autre entité
  | 'ecran';          // imposée par l'écran (attribut disabled)

export interface Champ {
  chemin: string;
  /** Membre de l'entité de l'écran : premier segment du chemin. */
  nom: string;
  membre: Membre | null;
  /** Entité qui porte le membre au bout du chemin. */
  entite: Reference | null;
  saisie: Saisie;
  libelle: string;
  aide: string | null;
  obligatoire: boolean;
  lectureSeule: boolean;
  raison: RaisonDeLecture | null;
  /** Attribut d'état du workflow : affiché comme une pastille. */
  etat: boolean;
  /** Entité cible d'une relation. */
  cible: Reference | null;
}

export interface ContexteDeChamp {
  /** Formulaire de création : pas encore d'enregistrement. */
  creation: boolean;
  /** Enregistrement affiché (ses droits, _allowed, décident de la lecture seule). */
  enregistrement?: Pick<Enregistrement, '_allowed'> | null;
  /** Valeurs connues de l'enregistrement : une relation absente est portée par l'autre entité. */
  valeurs?: Record<string, unknown> | null;
  /** Surcharges écrites sur le composant de l'écran. */
  libelle?: string;
  aide?: string;
  obligatoire?: boolean;
  desactive?: boolean;
}

/** Composant de saisie d'un membre du modèle. */
export function saisieDe(membre: Membre | null): Saisie {
  if (!membre) return 'inconnu';
  if (membre.kind === 'relation') {
    if (membre.relation === 'manyToOne' || membre.relation === 'oneToOne') return 'lien';
    if (membre.relation === 'manyToMany') return 'liens';
    return membre.composition ? 'composition' : 'lies';
  }
  switch (membre.type) {
    case 'text': return membre.multiline ? 'texteLong' : 'texte';
    case 'email': return 'email';
    case 'phone': return 'telephone';
    case 'url': return 'url';
    case 'integer': return 'entier';
    case 'decimal': return 'decimal';
    case 'amount': return 'montant';
    case 'boolean': return 'booleen';
    case 'date': return 'date';
    case 'datetime': return 'dateHeure';
    case 'time': return 'heure';
    case 'enum': return 'enumeration';
    case 'file': return 'fichier';
    case 'image': return 'image';
    default: return 'inconnu';
  }
}

/** Décrit le champ lié à un chemin de l'entité, dans le contexte d'un formulaire. */
export function deduireChamp(meta: MetaApplication, entite: Reference | null | undefined, chemin: string, contexte: ContexteDeChamp): Champ {
  const resolu = resoudreChemin(meta, entite, chemin);
  const { membre } = resolu;
  const nom = resolu.etapes[0]!.nom;
  let saisie = saisieDe(membre);
  const definition = entite ? meta.entities[entite] : undefined;

  let raison: RaisonDeLecture | null = null;
  if (resolu.aTravers) raison = 'chemin';
  else if (!membre) raison = 'inconnu';
  else if (membre.computed) raison = 'calcule';
  else if (membre.state) raison = 'etat';
  else if (membre.access !== 'write') raison = 'droit';
  else if (saisie === 'lies') raison = 'liaison';
  else if (saisie === 'liens' && contexte.valeurs && !Object.hasOwn(contexte.valeurs, nom)) {
    // Relation à plusieurs-plusieurs portée par l'autre entité : absente de l'enregistrement, elle se lit à part.
    saisie = 'lies';
    raison = 'liaison';
  } else if ((saisie === 'lien' || saisie === 'liens' || saisie === 'composition') && (!membre.target || !meta.entities[membre.target])) raison = 'cible';
  else if (contexte.creation ? definition?.create === false : contexte.enregistrement?._allowed?.update !== true) raison = contexte.creation ? 'droit' : 'enregistrement';
  else if (contexte.desactive) raison = 'ecran';

  const lectureSeule = raison !== null;
  return {
    chemin,
    nom,
    membre,
    entite: resolu.entite,
    saisie,
    libelle: contexte.libelle ?? libelleDeChemin(meta, resolu),
    aide: contexte.aide ?? membre?.help ?? null,
    obligatoire: !lectureSeule && Boolean(contexte.obligatoire ?? membre?.required),
    lectureSeule,
    raison,
    etat: Boolean(membre?.state),
    cible: membre?.kind === 'relation' ? membre.target ?? null : null,
  };
}

/** Membres d'une entité à montrer dans un formulaire généré (sans écran décrit) : tout ce qui se lit. */
export function membresDeFormulaire(meta: MetaApplication, entite: Reference): string[] {
  const definition = meta.entities[entite];
  if (!definition) return [];
  return Object.values(definition.members)
    .filter((m) => !(m.kind === 'relation' && m.relation === 'oneToMany' && !m.composition))
    .map((m) => m.name);
}

/** Colonnes d'une composition : les membres de l'entité enfant, sauf le lien vers le parent et les listes. */
export function colonnesDeComposition(meta: MetaApplication, relation: Membre): string[] {
  const cible = relation.target ? meta.entities[relation.target] : undefined;
  if (!cible) return [];
  return Object.values(cible.members)
    .filter((m) => m.name !== relation.inverse)
    .filter((m) => !(m.kind === 'relation' && (m.relation === 'oneToMany' || m.relation === 'manyToMany')))
    .map((m) => m.name);
}
