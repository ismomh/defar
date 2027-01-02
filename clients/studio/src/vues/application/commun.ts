// Page « Application » : fenêtre ouverte et calculs partagés.
import type { Construite } from '../../api/saisies';
import type { Element, Fiche } from '../../api/types';
import { creerMagasin } from '../../magasin';

export const APPLICATION: Element = { sorte: 'application' };
export type FenetreApplication = { sorte: 'module' } | { sorte: 'catalogue' } | { sorte: 'groupe' } | { sorte: 'connexion' } | { sorte: 'police' } | { sorte: 'entree'; groupe: string } | { sorte: 'capacite'; capacite: string };
export const fenetre = creerMagasin<FenetreApplication | null>(null);
export const fermerFenetre = () => fenetre.poser(null);

/** Modules du projet qui n'ont pas encore tout ce que fournit un module du catalogue. */
export const modulesSans = (f: Fiche, nom: string, elements: string[]): any[] => f.modules.filter((m: any) => { const u = m.utilise.find((x: any) => x.module === nom); return !u || elements.some((e) => !u.elements.includes(e)); });

/** Capacités rangées par l'usage que l'application en a, dans l'ordre du serveur ; les plus utilisées d'abord. */
export const groupesDeCapacites = (capacites: any[]) => ({
  utilisees: capacites.filter((c) => c.activee && c.usages > 0).sort((a, b) => b.usages - a.usages),
  pretes: capacites.filter((c) => c.activee && !c.usages && !(c.level === 'onDemand' && c.verifiee)),
  /** Ajoutées par quelqu'un, et dont rien ne se sert : à retirer, ou à utiliser. */
  sansEmploi: capacites.filter((c) => c.activee && !c.usages && c.level === 'onDemand' && c.verifiee),
  aActiver: capacites.filter((c) => !c.activee),
});

/** Entrées d'un groupe du menu après un geste, sur la fiche que la page tient au moment de partir. */
export function apresGeste(f: Fiche | undefined, groupe: string, entree: string, geste: 'monter' | 'descendre' | 'retirer'): Construite {
  const items = [...(f?.menu?.find((g: any) => g.groupe === groupe)?.entrees ?? [])];
  const i = items.indexOf(entree);
  if (i < 0) return { erreur: 'cette entrée n\'est plus dans le groupe' };
  items.splice(i, 1);
  if (geste !== 'retirer') items.splice(Math.max(0, geste === 'monter' ? i - 1 : i + 1), 0, entree);
  return { op: 'modifierGroupeMenu', groupe, changements: { items } };
}

const CLES = { logo: { citation: 'logo', op: 'deposerLogo' }, police: { citation: 'font', op: 'deposerPolice' } } as const;
type Quoi = keyof typeof CLES;
/** Le nouveau fichier prend la place ; l'ancien, que plus rien ne cite, quitte le projet dans le même geste. */
export function deposerRessource(quoi: Quoi, f: Fiche | undefined, { depot, nom }: { depot: string; nom: string }): Construite {
  const avant = f?.apparence?.[quoi];
  return { operations: [{ op: CLES[quoi].op, depot, nom }, ...(avant && !avant.absent && avant.nom !== nom ? [{ op: 'retirerRessource', chemin: avant.chemin }] : [])] };
}
export function retirerRessource(quoi: Quoi, f: Fiche | undefined): Construite {
  const avant = f?.apparence?.[quoi];
  if (!avant) return { erreur: 'il est déjà retiré' };
  return { operations: [{ op: 'modifierSystemeDeDesign', changements: { [CLES[quoi].citation]: null } }, ...(avant.absent ? [] : [{ op: 'retirerRessource', chemin: avant.chemin }])] };
}
export const tailleLue = (octets: number) => (octets < 1024 * 1024 ? `${Math.max(1, Math.round(octets / 1024))} Ko` : `${(octets / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`);

/** Ce que chaque capacité apporte, dit à l'analyste (src/capacites.js en garde la description technique). */
export const APPORTS: Record<string, string> = {
  notifications: 'Prévenir une personne par un message, et par courriel si le serveur en envoie.',
  aggregates: 'Compter et additionner dans un tableau, un indicateur ou un graphique.',
  files: 'Joindre des fichiers et des images.',
  externalApi: 'Ouvrir une partie de l\'application aux programmes d\'un partenaire.',
  actions: 'Agir sur d\'autres fiches quand il se passe quelque chose, sans code.',
  settings: 'Des valeurs qu\'un rôle change en service, comme un seuil ou un délai.',
  organization: 'Répartir les droits et les données par structure de l\'organigramme.',
  documents: 'Remplir un formulaire PDF avec les données de l\'application.',
  import: 'Reprendre une fois les données d\'un ancien outil, depuis un fichier CSV.',
  sequences: 'Numéroter sans trou, par exemple « DS-2027-0001 ».',
  changes: 'Garder la trace de qui a changé quelle valeur, et quand.',
  'business-lifecycle': 'Des états, des transitions, des circuits d\'approbation et des relances.',
  planification: 'Lancer un traitement à heure fixe.',
  integrations: 'Appeler un service d\'un autre système, et reprendre en cas d\'échec.',
};
