// Revue d'un changement (docs/refonte-studio-defar.md, sections 5 et 8, lot S8) : schémas avant et après, groupes de la
// relecture, travail de l'assistant en clair, demande à confier à un agent. Calcul pur ; ce qui décide de la revue
// (questions, lignes liées, ce qui est inclus) reste dans src/studio/interface.js, partagé avec la page exportée.
import { sorteLigne, titreLigne } from '../../../../src/studio/interface.js';
import type { Element } from '../api/types';
import type { LienSchema, LigneNoeud, MarqueSchema, NoeudSchema } from '../schema/types';
import { sensDe, texteDuSens } from './objets';

export type Choix = 'garder' | 'ecarter';
export type Decisions = Record<number, Choix>;

const MARQUES: Record<string, MarqueSchema> = { ajout: 'ajoute', modification: 'modifie', suppression: 'retire' };
/** « Ensemble » superpose les deux états et marque ce qui change ; les deux autres montrent chacun le leur, sans marque. */
export type Lecture = 'ensemble' | 'avant' | 'apres';
type Marque = 'ajout' | 'modification' | 'suppression' | null | undefined;
const present = (m: Marque, l: Lecture) => l === 'ensemble' || (l === 'avant' ? m !== 'ajout' : m !== 'suppression');
const marque = (m: Marque, l: Lecture) => (l === 'ensemble' && m ? { marque: MARQUES[m]! } : {});

// ---- Schémas -----------------------------------------------------------------------------------------------------

/** États et transitions d'un cycle qui change. Une transition déplacée garde son ancien trajet, en pointillé, marqué retiré. */
export function dessinDuCycleChange(w: any, lecture: Lecture): { noeuds: NoeudSchema[]; liens: LienSchema[] } {
  const etats: any[] = (w.schema ?? []).filter((e: any) => present(e.marque, lecture));
  const libelles = new Map(etats.map((e) => [e.code, e.label]));
  const noeuds = etats.map((e): NoeudSchema => ({
    id: e.code, titre: e.label, sorte: 'État', forme: e.depart ? 'depart' : e.final ? 'fin' : 'etat',
    ...(e.depart ? { detail: 'Départ' } : e.final ? { detail: 'Fin' } : {}), ...marque(e.marque, lecture),
  }));
  const traits = (t: any, trajet: { de: string[]; vers: string }, m: Marque, plus: Partial<LienSchema> = {}): LienSchema[] => trajet.de
    .filter((de) => libelles.has(de) && libelles.has(trajet.vers))
    .map((de) => ({
      id: `${plus.id ?? t.id}|${de}`, groupe: `transition:${plus.id ?? t.id}`, source: de, cible: trajet.vers, libelle: t.label,
      phrase: `${t.label} : de ${libelles.get(de)} à ${libelles.get(trajet.vers)}${plus.note ? `, ${plus.note.toLowerCase()}` : ''}`, ...marque(m, lecture), ...(plus.note ? { note: plus.note, pointille: true } : {}),
    }));
  const liens = (w.transitions ?? []).filter((t: any) => present(t.marque, lecture)).flatMap((t: any) => {
    const ancien = t.ancien ? { de: t.ancien.de, vers: t.ancien.vers } : null;
    if (lecture === 'avant' && ancien) return traits(t, ancien, null);
    return [...traits(t, t, t.marque), ...(lecture === 'ensemble' && ancien ? traits(t, ancien, 'suppression', { id: `${t.id}~avant`, note: 'Ancien trajet' }) : [])];
  });
  return { noeuds, liens };
}

const COURTS = 5;
/** Objets touchés et ceux auxquels une relation qui change les relie. Les attributs qui changent se lisent d'abord. */
export function dessinDesObjetsChange(entites: any[], lecture: Lecture): { noeuds: NoeudSchema[]; liens: LienSchema[] } {
  const vus = entites.filter((e) => present(e.nature, lecture));
  const id = (e: any) => `${e.module}:${e.entite}`;
  const touches = new Set(vus.map(id));
  const voisins = new Map<string, string>();
  const ligne = (a: any): LigneNoeud => ({ id: a.nom, texte: a.label, detail: a.type, ...marque(a.marque, lecture) });
  const noeuds = vus.map((e): NoeudSchema => {
    const attributs = (e.attributs ?? []).filter((a: any) => present(a.marque, lecture));
    const gardes = new Set([...attributs.filter((a: any) => a.marque), ...attributs].slice(0, Math.max(COURTS, attributs.filter((a: any) => a.marque).length)));
    const courts = attributs.filter((a: any) => gardes.has(a));
    const reste = attributs.length - courts.length;
    return {
      id: id(e), titre: e.label, sorte: e.referenceList ? 'Liste de référence' : 'Objet', ...marque(e.nature, lecture),
      lignes: [...courts.map(ligne), ...(reste > 0 ? [{ id: '…', texte: `et ${reste} ${reste > 1 ? 'autres' : 'autre'}` }] : [])], ...(reste > 0 ? { toutes: attributs.map(ligne) } : {}),
    };
  });
  const paires = new Set<string>();
  const liens = vus.flatMap((e) => (e.relations ?? []).filter((r: any) => present(r.marque, lecture) && (r.marque || touches.has(r.cible))).flatMap((r: any): LienSchema[] => {
    // Une relation et son inverse sont un seul trait, celui qui change s'il y en a un.
    const paire = [id(e), r.cible].sort().join('|');
    if (!r.marque && (paires.has(paire) || r.genre === 'oneToMany')) return [];
    paires.add(paire);
    if (!touches.has(r.cible)) voisins.set(r.cible, r.cibleLabel ?? r.cible);
    return [{ id: `${id(e)}.${r.nom}`, source: id(e), cible: r.cible, libelle: r.label, phrase: `${texteDuSens(sensDe({ kind: r.genre }), { label: e.label }, { label: r.cibleLabel ?? r.cible })} : ${r.label}`, ...(r.obligatoire ? {} : { pointille: true }), ...marque(r.marque, lecture) }];
  }));
  return { noeuds: [...noeuds, ...[...voisins].map(([v, label]): NoeudSchema => ({ id: v, titre: label, sorte: 'Objet', estompe: true, detail: 'Inchangé' }))], liens };
}

// ---- Lignes ------------------------------------------------------------------------------------------------------

/** Mots de la plateforme que l'analyste n'a pas à connaître, et ceux du studio. */
const MOTS_DU_STUDIO: [RegExp, string][] = [
  [/\bune entité/g, 'un objet'], [/\bcette entité/g, 'cet objet'], [/entité/g, 'objet'], [/\bworkflow/g, 'cycle de vie'],
  [/^Modification du manifeste du projet/, 'Réglages de l\'application'], [/\bau manifeste du projet/g, 'aux réglages de l\'application'], [/\bdu manifeste du projet/g, 'des réglages de l\'application'],
  [/\brôle applicatif/g, 'rôle de l\'application'], [/\brôles applicatifs/g, 'rôles de l\'application'], [/authentification : fournisseur/g, 'connexion par'],
  [/^(Ajout|Modification|Suppression) de la fiche du module/, '$1 du module'], [/\bparamètre applicatif/g, 'paramètre'], [/\bparamètres applicatifs/g, 'paramètres'], [/^Horloge du jeu d'essai/, 'Date du jeu d\'essai'],
];
/** Résumé calculé par la plateforme, dans les mots du studio ; ce qui est entre guillemets est un nom du projet, gardé tel quel. */
export const enClair = (t: string): string => t.split(/(«[^»]*»)/).map((m, i) => (i % 2 ? m : MOTS_DU_STUDIO.reduce((x, [de, vers]) => x.replace(de, vers), m))).join('');
export const sansPoint = (t: string) => enClair(t).replace(/\.$/, '');
/** Nom d'une ligne dans une phrase : son changement sensible quand elle n'en a qu'un, sinon son résumé. */
export const nomDeLigne = (l: any): string => (l.sensibles?.length === 1 ? l.sensibles[0].titre : sansPoint(titreLigne(l)));
export const sorteDe = (l: any): string => sorteLigne(l);

/** Retire les choix faits sur des lignes qu'un recalcul a changées : elles se relisent. */
export function apresRecalcul(decisions: Decisions, lignes: number[]): Decisions {
  return Object.fromEntries(Object.entries(decisions).filter(([i]) => !lignes.includes(Number(i))));
}

/** Demande qui refait, par l'assistant, une proposition devenue inapplicable. */
export const demandeDeRefaire = (p: any): string => `Refaire la proposition ${p.id} sur l'état actuel du projet : « ${p.demande ?? 'sans titre'} ». Elle est périmée : ${sansPoint(p.peremption?.texte ?? 'le projet a changé depuis')}.`;

export const phraseEffet = (objets: any[] | undefined, borner: (x: string[], n: number) => string): string | null => (!objets ? null
  : !objets.length ? 'Aucun enregistrement du jeu d\'essai ne devient visible ni invisible.'
    : objets.map((o) => `${o.objet} visibles : ${borner(o.personnes.map((x: any) => `${x.nom} de ${x.avant} à ${x.apres}`), 4)}.`).join(' '));

/** Une proposition attend quelqu'un : à décider, ou à vérifier parce qu'un fichier qu'elle écrit a changé depuis. */
export const attendUneDecision = (x: any): boolean => x.statut === 'en attente' || Boolean(x.aVerifier);
/** Où en est une proposition, en un mot : acceptée ne dit pas si c'est dans le brouillon ou déjà dans le projet. */
export function statutDe(x: any): { ton: 'accent' | 'ajoute' | 'modifie' | 'neutre'; texte: string } {
  if (x.aVerifier) return { ton: 'neutre', texte: 'Vérification…' };
  if (x.statut === 'en attente') return { ton: 'accent', texte: 'À décider' };
  if (x.statut === 'périmée') return { ton: 'modifie', texte: 'Périmée' };
  if (x.statut === 'refusée') return { ton: 'neutre', texte: 'Écartée' };
  const { cible, publication } = x.decision ?? {};
  if (publication?.statut === 'abandonné') return { ton: 'neutre', texte: 'Abandonnée avec son brouillon' };
  return cible === 'brouillon' && !publication ? { ton: 'ajoute', texte: 'Dans le brouillon' } : { ton: 'ajoute', texte: 'Dans le projet' };
}

// ---- Relecture d'un brouillon ------------------------------------------------------------------------------------

/** Au plus autant de changements : la différence se montre dépliée ; au-delà, chaque élément se déplie à la demande. */
export const DEPLIE_JUSQUA = 12;
export interface GroupeRelecture { cle: string; label: string; elements: { cle: string; label: string; element: Element | null; indices: number[] }[] }
/** Changements rangés par module puis par élément, dans l'ordre d'arrivée. */
export function groupesDeLaRelecture(changements: any[]): GroupeRelecture[] {
  const modules: GroupeRelecture[] = [];
  changements.forEach((c, i) => {
    const g = c.groupe ?? { module: null, moduleLabel: 'Autres changements', element: null, elementLabel: 'Autres changements' };
    const cle = g.module ?? '';
    const m = modules.find((x) => x.cle === cle) ?? modules[modules.push({ cle, label: g.moduleLabel, elements: [] }) - 1]!;
    const ce = `${cle}|${g.element ? [g.element.sorte, g.element.fonctionnalite ?? '', g.element.nom ?? ''].join('|') : ''}`;
    const e = m.elements.find((x) => x.cle === ce) ?? m.elements[m.elements.push({ cle: ce, label: g.elementLabel, element: g.element, indices: [] }) - 1]!;
    e.indices.push(i);
  });
  return modules;
}

// ---- Assistant ---------------------------------------------------------------------------------------------------

const OUTILS: Record<string, string> = {
  projet_resume: 'Lit le résumé du projet', projet_fichiers: 'Liste les fichiers', projet_lire: 'Lit un fichier', element_lire: 'Lit un élément du modèle',
  catalogue_resume: 'Consulte le catalogue', catalogue_lire: 'Lit un module du catalogue', reference_lire: 'Lit la référence du métamodèle', operations_lire: 'Lit le mode d\'emploi des changements',
  projet_valider: 'Valide le projet', scenarios_jouer: 'Joue des scénarios', proposer: 'Prépare une proposition', refuser: 'Retire une proposition', annuler: 'Annule une proposition appliquée', questions_poser: 'Pose des questions',
};
export interface EtapeAssistant { t: number; titre: string; detail: string; etat: 'fait' | 'encours' | 'refus' }
const texteNu = (v: unknown) => String(v ?? '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
/** Ce qu'a fait l'assistant, un pas par ligne : chaque outil avec son résultat, ce qu'il écrit, ce que le studio signale. */
export function chronologie(c: any): EtapeAssistant[] {
  const ev: any[] = c?.evenements ?? [];
  return ev.flatMap((e, i): EtapeAssistant[] => {
    if (e.type === 'outil') {
      const r = ev.find((x, k) => k > i && x.type === 'resultat' && x.outil === e.outil);
      const enCours = !r && c.statut === 'en cours';
      return [{ t: e.t, titre: OUTILS[e.outil] ?? e.outil, detail: texteNu([e.entree, r?.resume].filter(Boolean).join(' : ')), etat: r?.erreur ? 'refus' : enCours ? 'encours' : 'fait' }];
    }
    if (e.type === 'texte') return c.reponse?.trim() === e.texte.trim() ? [] : [{ t: e.t, titre: 'L\'assistant écrit', detail: texteNu(e.texte.length > 300 ? `${e.texte.slice(0, 298)}…` : e.texte), etat: 'fait' }];
    return e.type === 'info' ? [{ t: e.t, titre: e.titre ?? 'Démarrage', detail: texteNu(e.texte), etat: 'fait' }] : [];
  });
}
export const secondes = (ms: number) => `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: ms < 10_000 ? 1 : 0 })} s`;
export const dollars = (c: unknown) => (typeof c === 'number' ? `${c.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: c < 1 ? 3 : 2 })} USD` : null);

/** Réponse de l'IA en morceaux : seuls le gras et le code sont mis en forme, tout le reste est du texte. */
export function morceauxDeReponse(texte: string): { sorte: 'texte' | 'gras' | 'code'; texte: string }[] {
  return texte.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/).filter(Boolean).map((m) => (/^\*\*.+\*\*$/.test(m) ? { sorte: 'gras', texte: m.slice(2, -2) } : /^`.+`$/.test(m) ? { sorte: 'code', texte: m.slice(1, -1) } : { sorte: 'texte', texte: m }));
}

/** Choix gardés sur une version retouchée : ceux des lignes que la retouche n'a pas touchées, à leur nouveau rang. */
export const apresRetouche = (d: Decisions, lignes: { indice: number; avant?: number | null }[]): Decisions => Object.fromEntries(lignes.flatMap((l) => (typeof l.avant === 'number' && d[l.avant] ? [[l.indice, d[l.avant]!]] : [])));
/** Ce que fait une proposition, compté : « 2 ajouts », « 1 suppression ». */
export function compteDesNatures(n: Record<string, number> = {}): { ton: 'ajoute' | 'modifie' | 'retire'; texte: string }[] {
  const dit = (k: number, un: string) => `${k} ${un}${k > 1 ? 's' : ''}`;
  const autres = Object.entries(n).filter(([k]) => !['ajout', 'suppression'].includes(k)).reduce((s, [, v]) => s + v, 0);
  return [...(n.ajout ? [{ ton: 'ajoute' as const, texte: dit(n.ajout, 'ajout') }] : []), ...(autres ? [{ ton: 'modifie' as const, texte: dit(autres, 'modification') }] : []), ...(n.suppression ? [{ ton: 'retire' as const, texte: dit(n.suppression, 'suppression') }] : [])];
}
/** S'ajoute au brouillon sans être ouverte : rien à répondre, rien qui la retienne. Le studio le vérifie encore à ce moment. */
export const estSimple = (x: any): boolean => x.statut === 'en attente' && !x.aTrancher && !x.introduites && !x.retenue && !x.revision && !x.retouches?.length;
/** Demande de retouche confiée à l'IA : la partie visée, ce qu'il faut changer, et comment rendre la suite. */
export const demandeDeRetouche = (p: { id: string; demande?: string | null }, bloc: string, texte: string): string => `Retouche la proposition ${p.id}${p.demande ? `, « ${p.demande} »` : ''}.
Partie concernée : ${bloc}
Ce qu'il faut changer : ${texte.trim()}

Garde tout le reste tel quel. Renvoie la proposition complète avec l'outil « proposer » et remplace: "${p.id}".`;

/** Demande prête à coller dans son agent (Claude, ChatGPT…) : le projet, l'élément et son adresse, et où finira la réponse. */
export const demandePourAgent = ({ projet, id, libelle, adresse, demande = '' }: { projet: string; id: string; libelle: string; adresse: string; demande?: string }): string => `Dans le studio defar, projet « ${projet} » (${id}), je veux changer : ${libelle}.
Adresse de l'élément : ${adresse}

Ce que je veux : ${demande}

Lis d'abord cet élément et ce qui en dépend, pose-moi tes questions s'il t'en manque, puis prépare une proposition avec l'outil « proposer ». Je la relirai et je déciderai dans le studio.`;
