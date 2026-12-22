// Lecture du modèle servi par /api/meta/app : chemins à travers les relations, tableaux d'un écran,
// workflows. Rien ici n'est propre à une application.
import type { Ecran, Entite, Enregistrement, Membre, MetaApplication, Reference, TransitionDeWorkflow, Workflow } from '../api/types';
import { normaliserEcran, parcourir, type Composant, type Noeud } from '../rendu/noeuds';

/** « nomComplet » → « Nom complet » : libellé d'un membre dont le modèle n'est pas connu du client. */
export function libelleParDefaut(nom: string): string {
  const mots = nom.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return mots.charAt(0).toUpperCase() + mots.slice(1);
}

export interface EtapeDeChemin {
  nom: string;
  /** Entité qui porte le membre (null si elle n'est pas servie à l'utilisateur). */
  entite: Reference | null;
  membre: Membre | null;
}

export interface CheminResolu {
  chemin: string;
  etapes: EtapeDeChemin[];
  /** Membre au bout du chemin, s'il est connu. */
  membre: Membre | null;
  /** Entité qui porte ce membre. */
  entite: Reference | null;
  /** Le chemin traverse au moins une relation. */
  aTravers: boolean;
}

/** Suit un chemin (« salle.type.code ») depuis une entité. Une étape inconnue laisse la suite sans modèle. */
export function resoudreChemin(meta: MetaApplication, entite: Reference | null | undefined, chemin: string): CheminResolu {
  const etapes: EtapeDeChemin[] = [];
  let courante: Reference | null = entite ?? null;
  for (const nom of chemin.split('.')) {
    const membre: Membre | null = courante ? meta.entities[courante]?.members[nom] ?? null : null;
    etapes.push({ nom, entite: membre ? courante : null, membre });
    courante = membre?.kind === 'relation' ? membre.target ?? null : null;
  }
  const derniere = etapes[etapes.length - 1]!;
  return { chemin, etapes, membre: derniere.membre, entite: derniere.entite, aTravers: etapes.length > 1 };
}

/**
 * Libellé d'un chemin : celui du membre ; à travers une relation, celui de la relation quand on en
 * montre l'attribut d'affichage (« salle.nom » → « Salle »), sinon « Salle – Capacité ».
 */
export function libelleDeChemin(meta: MetaApplication, resolu: CheminResolu): string {
  const libelles = resolu.etapes.map((e) => e.membre?.label ?? libelleParDefaut(e.nom));
  if (libelles.length === 1) return libelles[0]!;
  const derniere = resolu.etapes[resolu.etapes.length - 1]!;
  const avantDerniere = resolu.etapes[resolu.etapes.length - 2]!;
  const cible = avantDerniere.membre?.target ? meta.entities[avantDerniere.membre.target] : undefined;
  if (cible && cible.display === derniere.nom) return libelles.slice(0, -1).join(' – ');
  return libelles.join(' – ');
}

const estObjet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Valeur au bout d'un chemin dans un enregistrement reçu de l'API. Les chemins demandés par `fields`
 * arrivent dans l'objet de la relation, sous la clé du reste du chemin : { salle: { id, _display,
 * "type.code": … } }.
 */
export function valeurAuChemin(enregistrement: Record<string, unknown> | null | undefined, chemin: string): unknown {
  if (!enregistrement) return undefined;
  const segments = chemin.split('.');
  let courant: unknown = enregistrement;
  for (let i = 0; i < segments.length; i += 1) {
    if (!estObjet(courant)) return courant === null ? null : undefined;
    const reste = segments.slice(i).join('.');
    if (i > 0 && Object.hasOwn(courant, reste)) return courant[reste];
    if (!Object.hasOwn(courant, segments[i]!)) return undefined;
    courant = courant[segments[i]!];
  }
  return courant;
}

// ---------------------------------------------------------------- écrans

export interface TableauDEcran {
  composant: Composant;
  /** Entité dont le tableau affiche les enregistrements. */
  entite: Reference | null;
  colonnes: string[];
}

/** Colonnes liées d'un composant (attribut bind en liste), ou null si ce n'en est pas un. */
export function colonnesLiees(composant: Composant): string[] | null {
  const bind = composant.attributs.bind;
  if (!Array.isArray(bind)) return null;
  const colonnes = bind.filter((c): c is string => typeof c === 'string' && c !== '');
  return colonnes.length ? colonnes : null;
}

const texteDe = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** Tous les tableaux et listes liés d'un écran, dans l'ordre du document. */
export function tableauxDe(ecran: Ecran, contenu: Noeud[] = normaliserEcran(ecran.content)): TableauDEcran[] {
  const tableaux: TableauDEcran[] = [];
  parcourir(contenu, (composant) => {
    const colonnes = colonnesLiees(composant);
    if (colonnes) tableaux.push({ composant, entite: texteDe(composant.attributs.entity) ?? ecran.entity ?? null, colonnes });
  });
  return tableaux;
}

/**
 * Le tableau que désigne le paramètre `screen` d'une liste pour cette entité : le premier composant
 * lié à une liste de colonnes qui affiche l'entité, hors tableaux d'une relation. C'est la règle du
 * serveur (docs/contrat-api.md, paramètre screen) : pour ce tableau-là seulement, le serveur reprend
 * de lui-même le filtre, le tri par défaut et les chemins de recherche.
 */
export function tableauPrincipal(ecran: Ecran, entite: Reference, contenu?: Noeud[]): Composant | null {
  return tableauxDe(ecran, contenu).find((t) => t.entite === entite && !texteDe(t.composant.attributs.relation))?.composant ?? null;
}

/**
 * La liste principale d'un écran, une seule par écran : celle de son entité, à défaut la première hors
 * tableaux d'une relation. Elle donne le compte du titre et garde son état dans l'adresse ; une autre
 * liste du même écran, même d'une autre entité, garde le sien pour elle.
 */
export function listePrincipale(ecran: Ecran, contenu?: Noeud[]): Composant | null {
  return (ecran.entity ? tableauPrincipal(ecran, ecran.entity, contenu) : null)
    ?? tableauxDe(ecran, contenu).find((t) => t.entite !== null && !texteDe(t.composant.attributs.relation))?.composant ?? null;
}

/**
 * Le tableau qu'exporte un bouton « export » : celui que son attribut target désigne, sinon la première
 * liste, à défaut la première synthèse, hors tableaux d'une relation. C'est la règle du serveur
 * (docs/contrat-api.md, « Export d'un tableau »).
 */
export function tableauAExporter(contenu: Noeud[], cible?: string): Composant | null {
  const tableaux: Composant[] = [];
  parcourir(contenu, (composant) => {
    if (composant.nom === 'table' && !Object.hasOwn(composant.attributs, 'relation') && (Object.hasOwn(composant.attributs, 'measure') || Array.isArray(composant.attributs.bind))) tableaux.push(composant);
  });
  if (cible) return tableaux.find((t) => String(t.attributs.id ?? '') === cible) ?? null;
  return tableaux.find((t) => !Object.hasOwn(t.attributs, 'measure')) ?? tableaux[0] ?? null;
}

/** Règles citées par les attributs when d'un écran. */
export function reglesDAffichage(contenu: Noeud[]): string[] {
  const regles = new Set<string>();
  parcourir(contenu, (composant) => {
    const regle = texteDe(composant.attributs.when);
    if (regle) regles.add(regle);
  });
  return [...regles];
}

/**
 * Un chemin que l'utilisateur ne peut pas lire : le serveur retire de /api/meta/app le membre sans droit
 * et l'omet des enregistrements. Une valeur servie l'emporte : l'approbateur désigné d'un circuit reçoit
 * l'enregistrement entier, même sans rôle sur l'entité. Au-delà d'une relation, l'attribut d'affichage se
 * lit toujours, et rien ne se conclut d'une entité cible qui n'est pas servie.
 */
export function horsDeVue(meta: MetaApplication, entite: Reference | null | undefined, chemin: string, enregistrements: readonly (Record<string, unknown> | null | undefined)[]): boolean {
  const { etapes } = resoudreChemin(meta, entite, chemin);
  const rang = etapes.findIndex((e) => e.membre === null);
  if (rang === -1) return false;
  if (rang === 0) return !enregistrements.some((e) => e && Object.hasOwn(e, etapes[0]!.nom));
  const cible = etapes[rang - 1]!.membre?.target;
  const definition = cible ? meta.entities[cible] : undefined;
  if (!definition || definition.display === etapes[rang]!.nom) return false;
  return !enregistrements.some((e) => (valeurAuChemin(e, chemin) ?? null) !== null);
}

/** Membres de l'entité auxquels un champ du contenu est lié (premier segment des bind simples). */
export function membresLies(contenu: Noeud[]): Set<string> {
  const membres = new Set<string>();
  parcourir(contenu, (composant) => {
    const bind = texteDe(composant.attributs.bind);
    if (bind) membres.add(bind.split('.')[0]!);
    // Un tableau des lignes liées (relation) montre aussi un membre : ses erreurs (« lignes.2.quantite »)
    // s'affichent sur place, et l'onglet qui le contient est signalé.
    const relation = texteDe(composant.attributs.relation);
    if (relation) membres.add(relation);
  });
  return membres;
}

/**
 * Rang d'un écran pour ouvrir un enregistrement (docs/execution.md, « Écran d'un enregistrement ») :
 * formulaire 0, maître-détail 1, assistant 2, liste 3, tout autre modèle (tableau de bord, calendrier) 4.
 */
export const rangDEcran = (e: Pick<Ecran, 'template'>): number => ({ form: 0, detail: 0, masterDetail: 1, wizard: 2, list: 3 } as Record<string, number>)[e.template] ?? 4;

/** Écrans auxquels l'utilisateur a accès et qui montrent un enregistrement de l'entité, par rang (formulaires d'abord), à rang égal dans l'ordre du modèle. */
export function ecransDeLEntite(meta: MetaApplication, entite: Reference): Reference[] {
  const rang = rangDEcran;
  return Object.entries(meta.screens)
    .filter(([, e]) => e.entity === entite)
    .sort(([, a], [, b]) => rang(a) - rang(b))
    .map(([ref]) => ref);
}

/** Un écran de liste pour revenir d'un formulaire : même fonctionnalité d'abord. */
export function ecranDeListe(meta: MetaApplication, ecran: Ecran): Reference | null {
  const candidats = Object.entries(meta.screens).filter(([, e]) => e.entity === ecran.entity && (e.template === 'list' || e.template === 'masterDetail'));
  const memeFonctionnalite = candidats.find(([, e]) => e.feature === ecran.feature);
  return (memeFonctionnalite ?? candidats[0])?.[0] ?? null;
}

/** Écran où une liste montre la fiche d'une ligne sans être quittée, ou null : même entité, et un formulaire (à défaut, celui qu'elle génère). */
export function ecranDeFicheDe(meta: MetaApplication, liste: Reference): Reference | null {
  const ecran = meta.screens[liste];
  if (!ecran?.entity || ecran.template === 'masterDetail' || estFormulaire(ecran)) return null;
  const tableau = tableauPrincipal(ecran, ecran.entity);
  if (!tableau) return null;
  const cible = texteDe(tableau.attributs.screen);
  if (!cible) return ecran.template === 'list' ? liste : null;
  return meta.screens[cible]?.entity === ecran.entity && meta.screens[cible]?.template === 'form' ? cible : null;
}

/** Un écran affiche-t-il un seul enregistrement (formulaire) ? */
export const estFormulaire = (ecran: Ecran): boolean => ecran.template === 'form' || ecran.template === 'wizard';

// ---------------------------------------------------------------- workflows

export function workflowsDe(meta: MetaApplication, entite: Reference | null | undefined): Workflow[] {
  return entite ? meta.workflows.filter((w) => w.entity === entite) : [];
}

export function transitionDe(meta: MetaApplication, entite: Reference | null | undefined, id: string): { workflow: Workflow; transition: TransitionDeWorkflow } | null {
  for (const workflow of workflowsDe(meta, entite)) {
    const transition = workflow.transitions.find((t) => t.id === id);
    if (transition) return { workflow, transition };
  }
  return null;
}

export type TonDEtat = 'neutre' | 'attente' | 'succes' | 'refus' | 'clos' | 'cours';

/**
 * Ton d'un état de workflow, déduit du modèle : état initial (neutre), état d'où part une transition
 * soumise à approbation (en attente), état atteint par une approbation (succès), par un refus (refus),
 * autre état final (clos), tout autre état (en cours).
 */
export function tonDEtat(workflow: Workflow, etat: string): TonDEtat {
  if (workflow.transitions.some((t) => t.reject && t.to === etat)) return 'refus';
  if (workflow.transitions.some((t) => t.approval && t.to === etat)) return 'succes';
  if (etat === workflow.initial) return 'neutre';
  if (workflow.transitions.some((t) => t.approval && t.from.includes(etat))) return 'attente';
  if (workflow.final.includes(etat)) return 'clos';
  return 'cours';
}

/** Workflow dont l'attribut porte l'état, s'il y en a un. */
export function workflowDeLEtat(meta: MetaApplication, entite: Reference | null | undefined, attribut: string): Workflow | null {
  return workflowsDe(meta, entite).find((w) => w.stateField === attribut) ?? null;
}

/** Libellé d'un code d'énumération (le code lui-même s'il est inconnu). */
export function libelleDEnumeration(meta: MetaApplication, enumeration: Reference | undefined, code: unknown): string {
  if (typeof code !== 'string') return '';
  return (enumeration ? meta.enums[enumeration]?.values.find((v) => v.code === code)?.label : undefined) ?? code;
}

/** Texte qui désigne un enregistrement : celui du serveur, à défaut l'attribut d'affichage. */
export function designation(entite: Entite | undefined, enregistrement: Enregistrement | Record<string, unknown> | null | undefined): string {
  if (!enregistrement) return '';
  const servi = enregistrement._display;
  if (typeof servi === 'string' && servi !== '') return servi;
  const affichage = entite?.display ? enregistrement[entite.display] : null;
  return typeof affichage === 'string' || typeof affichage === 'number' ? String(affichage) : '';
}
