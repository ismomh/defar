// Le besoin : ordre de lecture des exigences, éléments cités, numéros. Calcul pur.
import type { Element } from '../api/types';
import { sansAccents } from '../atelier/base';

export type Verdict = 'couverte' | 'en échec' | 'non couverte' | 'non jouée';
export interface ScenarioCite { id: string; label: string; fonctionnalite: string | null; holdout: boolean; existe: boolean; ok: boolean | null }
export interface Exigence { id: string; texte: string; note: string | null; elements: { reference: string; libelle: string; element: Element | null }[]; scenarios: ScenarioCite[]; verdict: Verdict }
/** Ce qu'une exigence ou une hypothèse cite. */
export type Citante = Pick<Exigence, 'id' | 'texte' | 'elements' | 'scenarios'>;
export interface Hypothese { id: string; texte: string; origine: string; statut: string; confirmee: boolean; rejetee: boolean; motif: string | null; exigences: string[]; elements: Exigence['elements']; scenarios: ScenarioCite[] }

export const VERDICTS: Record<Verdict, { libelle: string; ton: 'neutre' | 'ajoute' | 'retire' | 'modifie' }> = {
  'non couverte': { libelle: 'Non couverte', ton: 'modifie' }, 'en échec': { libelle: 'En échec', ton: 'retire' }, 'non jouée': { libelle: 'Non jouée', ton: 'neutre' }, couverte: { libelle: 'Couverte', ton: 'ajoute' },
};
const ORDRE: Verdict[] = ['non couverte', 'en échec', 'non jouée', 'couverte'];
/** Ce qui manque d'abord ; à égalité, l'ordre du besoin. */
export const parUrgence = (l: Exigence[]) => [...l].sort((a, b) => ORDRE.indexOf(a.verdict) - ORDRE.indexOf(b.verdict));
export const aTrancher = (l: Hypothese[]) => l.filter((h) => !h.confirmee && !h.rejetee);

/** Numéro libre suivant : les exigences et les hypothèses partagent les leurs. */
export function numeroSuivant(b: { exigences?: { id: string }[]; hypotheses?: { id: string }[] } | undefined, prefixe: 'E' | 'H'): string {
  const pris = new Set([...(b?.exigences ?? []), ...(b?.hypotheses ?? [])].map((x) => x.id));
  let n = Math.max(0, ...[...pris].map((id) => Number(new RegExp(`^${prefixe}(\\d+)$`).exec(id)?.[1] ?? 0))) + 1;
  while (pris.has(`${prefixe}${n}`)) n += 1;
  return `${prefixe}${n}`;
}

const CATEGORIES: Record<string, string> = { entite: 'entities', enumeration: 'enums', regle: 'rules', role: 'roles', ecran: 'screens', fonctionnalite: 'features', parametre: 'settings', document: 'documents', evenement: 'events', reaction: 'subscriptions' };
export const SORTES_LIABLES: Record<string, string> = { entite: 'Objet', enumeration: 'Liste', regle: 'Règle', role: 'Rôle', ecran: 'Écran', fonctionnalite: 'Fonctionnalité', parametre: 'Paramètre', document: 'Document', evenement: 'Événement', reaction: 'Réaction', membre: 'Champ', cycle: 'Cycle de vie', transition: 'Transition', circuit: 'Circuit' };
/** Référence d'un élément trouvé par la recherche ; null s'il ne se cite pas dans le besoin. */
const duCycle = (r: Element) => (r.sorte === 'cycle' ? `features.${r.fonctionnalite}.${r.nom}` : `features.${r.fonctionnalite}.${r.cycle}.${r.sorte === 'circuit' ? 'approvals' : 'transitions'}.${r.nom}`);
export const referenceDe = (r: Element) => (['cycle', 'transition', 'circuit'].includes(r.sorte) ? (r.module && r.fonctionnalite && r.nom ? `${r.module}:${duCycle(r)}` : null) : r.sorte === 'membre' && r.module && r.entite && r.nom ? `${r.module}:entities.${r.entite}.${r.relation ? 'relations' : 'attributes'}.${r.nom}` : CATEGORIES[r.sorte] && r.module && r.nom ? `${r.module}:${CATEGORIES[r.sorte]}.${r.nom}` : null);

// ---- Lire un long besoin ----------------------------------------------------------------------------------------------
export type Ordre = 'urgence' | 'besoin' | 'module';
export type Montre = 'toutes' | Verdict | 'sans-element';
export interface Lecture { q: string; montre: Montre; ordre: Ordre }
/** Vérifiée sans que rien ne la réalise : la preuve existe, mais le modèle ne dit pas d'où elle vient. */
export const sansElement = (e: Exigence) => e.elements.length === 0;
export const gardee = (e: Exigence, { q, montre }: Lecture) => (montre === 'toutes' || (montre === 'sans-element' ? sansElement(e) : e.verdict === montre))
  && sansAccents(q).split(' ').every((m) => sansAccents(`${e.id} ${e.texte} ${e.note ?? ''} ${e.elements.map((x) => libelleCite(x.libelle)).join(' ')} ${e.scenarios.map((s) => s.label).join(' ')}`).includes(m));
/** Module le plus cité par une exigence ; à égalité, le premier cité. */
export function moduleDe(e: Exigence): string | null {
  const n = new Map<string, number>();
  for (const r of [...e.elements.map((x) => x.reference), ...e.scenarios.map((s) => s.id)]) { const m = r.split(':')[0]!; n.set(m, (n.get(m) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
/** Les exigences retenues, en groupes : un seul sans titre, ou un par module (« rien » en premier, c'est ce qui reste à faire). */
export function groupesDe(toutes: Exigence[], lecture: Lecture): { module: string | null; exigences: Exigence[] }[] {
  const l = toutes.filter((e) => gardee(e, lecture));
  if (lecture.ordre !== 'module') return [{ module: null, exigences: lecture.ordre === 'urgence' ? parUrgence(l) : l }];
  const g = new Map<string | null, Exigence[]>();
  for (const e of l) { const m = moduleDe(e); g.set(m, [...(g.get(m) ?? []), e]); }
  return [...g].map(([module, exigences]) => ({ module, exigences })).sort((a, b) => Number(a.module !== null) - Number(b.module !== null));
}

/** Demandes prêtes pour l'assistant ou pour l'agent de la personne : elle les relit avant de les envoyer. */
export const demandes = {
  realiser: (e: Exigence) => `Réalise l'exigence ${e.id} : « ${e.texte} »${e.note ? ` (${e.note})` : ''} Relie-lui ce que tu ajoutes ou ce qui la réalise déjà, et propose un scénario qui la vérifie.`,
  verifier: (e: Exigence) => `Propose les scénarios qui vérifient l'exigence ${e.id} : « ${e.texte} » Montre le cas où tout se passe bien et celui où l'application refuse, puis relie-les à ${e.id}.`,
  corriger: (h: Hypothese) => `L'hypothèse ${h.id} est rejetée : « ${h.texte} »${h.motif ? ` Motif : ${h.motif}.` : ''} Propose ce qu'il faut changer dans l'application, et retire les liens de ${h.id} vers ce qui l'appliquait.`,
  relire: 'Relis tout le besoin comme le ferait une personne qui découvre le projet. Dis-moi ce qui manque, ce qui se contredit, ce qui est trop vague pour être vérifié, et ce que l\'application fait sans que le besoin le demande. Cite les numéros. Pose tes questions, ne propose encore aucun changement.',
};

/** « Objet », et non « entité », à l'écran. */
export const libelleCite = (libelle: string) => libelle.replace(/^Entité /, 'Objet ').replace(/, attribut /, ', champ ');
export const elementDuScenario = (s: ScenarioCite): Element | null => (s.existe && s.fonctionnalite ? { sorte: 'scenario', module: s.id.split(':')[0], fonctionnalite: s.fonctionnalite, nom: s.id.split(':')[1] } : null);
export const etatCite = (s: ScenarioCite) => (!s.existe ? 'introuvable' : s.ok === true ? 'vert' : s.ok === false ? 'rouge' : 'non joué');
