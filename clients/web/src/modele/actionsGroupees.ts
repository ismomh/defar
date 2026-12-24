// Agir sur plusieurs dossiers à la fois (docs/conception-actions-groupees.md) : une requête par dossier, l'une après
// l'autre, chacune avec la version lue. Un refus ne touche que son dossier ; une coupure arrête tout et rien n'est renvoyé.
import { estErreurApi } from '../api/client';
import type { Enregistrement, MetaApplication, Reference, TransitionDeWorkflow, Workflow } from '../api/types';

/** Plus grande page que sert le serveur : on ne coche pas plus de dossiers à la fois. */
export const DOSSIERS_AU_PLUS = 200;

export interface Dossier { id: string; nom: string; version?: number }
export interface DossierLaisse extends Dossier { motif: string }

/** Une action permise sur plusieurs dossiers, et ce qu'elle ferait de la sélection. */
export interface ActionGroupee {
  cle: string;
  entite: Reference;
  transition: TransitionDeWorkflow;
  /** Elle mène à un état dont on ne sort plus. */
  definitive: boolean;
  possibles: Dossier[];
  laisses: DossierLaisse[];
}

/** Transitions d'une entité que l'analyste permet sur plusieurs dossiers. */
export function transitionsGroupees(meta: MetaApplication, entite: Reference | null): { transition: TransitionDeWorkflow; workflow: Workflow }[] {
  return meta.workflows.filter((w) => w.entity === entite).flatMap((workflow) => workflow.transitions.filter((t) => t.bulk).map((transition) => ({ transition, workflow })));
}

const nomDe = (e: Enregistrement): string => e._display || 'Élément sans nom';
export const dossierDe = (e: Enregistrement): Dossier => ({ id: e.id, nom: nomDe(e), version: e._version });

/** Partage des dossiers entre ceux où la transition est permise et les autres, avec leur motif. */
export function repartir(lignes: Enregistrement[], transition: string): Pick<ActionGroupee, 'possibles' | 'laisses'> {
  const possibles: Dossier[] = [];
  const laisses: DossierLaisse[] = [];
  for (const e of lignes) {
    if (e._allowed?.transitions.includes(transition)) possibles.push(dossierDe(e));
    else laisses.push({ ...dossierDe(e), motif: e._allowed?.unavailable?.[transition]?.message ?? "Cette action n'est pas possible sur cet élément" });
  }
  return { possibles, laisses };
}

/** « 3 demandes d'achat », d'après les libellés de l'entité. */
export function compter(meta: MetaApplication, entite: Reference, n: number): string {
  const libelle = meta.entities[entite]?.label;
  const mots = libelle ? (n > 1 ? libelle.plural : libelle.singular) : n > 1 ? 'éléments' : 'élément';
  // Un sigle en tête garde ses capitales.
  return `${n} ${/^\p{Lu}\p{Lu}/u.test(mots) ? mots : `${mots.charAt(0).toLowerCase()}${mots.slice(1)}`}`;
}

export type CauseDArret = 'personne' | 'reseau' | 'session' | 'panne';

export interface Bilan {
  faits: Dossier[];
  refuses: DossierLaisse[];
  /** Partis sans que la réponse revienne : on ne sait pas s'ils sont traités. */
  aVerifier: Dossier[];
  /** Jamais envoyés. */
  restants: Dossier[];
  arret: CauseDArret | null;
}

/** Ce qu'est devenu un dossier dont la réponse s'est perdue. */
export type Verification = 'fait' | 'intact' | 'inconnu';

export interface Traitement {
  envoyer(d: Dossier): Promise<unknown>;
  /** Relit un dossier dont la réponse s'est perdue. */
  verifier(d: Dossier): Promise<Verification>;
  /** Faux : on ne passe pas au dossier suivant. */
  continuer(): boolean;
  avancer(bilan: Bilan): void;
}

/** Vrai si l'on ne sait pas si le serveur a reçu ou appliqué la demande : réseau, ou mandataire sans réponse. */
const reponsePerdue = (status: number) => status === 0 || status === 502 || status === 503 || status === 504;

/** Traite les dossiers l'un après l'autre. Chacun part une fois au plus ; ne lève jamais. */
export async function traiter(dossiers: Dossier[], t: Traitement): Promise<Bilan> {
  const file = [...new Map(dossiers.map((d) => [d.id, d])).values()];
  let bilan: Bilan = { faits: [], refuses: [], aVerifier: [], restants: file, arret: null };
  for (const d of file) {
    if (!t.continuer()) return { ...bilan, arret: 'personne' };
    const restants = bilan.restants.slice(1);
    try {
      await t.envoyer(d);
      bilan = { ...bilan, restants, faits: [...bilan.faits, d] };
    } catch (e) {
      if (!estErreurApi(e)) {
        // Panne de la page, pas du serveur : on ne sait pas ce qui est parti.
        return { ...bilan, restants, aVerifier: [d], arret: 'panne' };
      }
      if (e.status === 401) return { ...bilan, arret: 'session' };
      if (reponsePerdue(e.status)) {
        const etat = await t.verifier(d);
        if (etat === 'fait') return { ...bilan, restants, faits: [...bilan.faits, d], arret: 'reseau' };
        return etat === 'intact' ? { ...bilan, arret: 'reseau' } : { ...bilan, restants, aVerifier: [d], arret: 'reseau' };
      }
      const precisions = e.erreurs.map((x) => x.message).filter((m) => m && m !== e.detail);
      bilan = { ...bilan, restants, refuses: [...bilan.refuses, { ...d, motif: [e.detail, ...precisions].join(' ') }] };
      // Une panne du serveur se répéterait sur chaque dossier.
      if (e.status >= 500) return { ...bilan, arret: 'panne' };
    }
    t.avancer(bilan);
  }
  return bilan;
}

/** Que dit la relecture d'un dossier dont la réponse s'est perdue ? */
export function apresRelecture(relu: Enregistrement, envoye: Dossier, action: Pick<ActionGroupee, 'transition'>, attributDEtat: string | undefined): Verification {
  if (relu._version !== undefined && relu._version === envoye.version) return 'intact';
  return attributDEtat !== undefined && relu[attributDEtat] === action.transition.to ? 'fait' : 'inconnu';
}

/** Parties d'une liste d'identifiants, pour une adresse qui reste courte. */
export function parPaquets<T>(liste: T[], taille = 40): T[][] {
  return Array.from({ length: Math.ceil(liste.length / taille) }, (_, i) => liste.slice(i * taille, (i + 1) * taille));
}
