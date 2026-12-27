// Le besoin : ordre de lecture des exigences, éléments cités, numéros. Calcul pur.
import type { Element } from '../api/types';

export type Verdict = 'couverte' | 'en échec' | 'non couverte' | 'non jouée';
export interface ScenarioCite { id: string; label: string; fonctionnalite: string | null; holdout: boolean; existe: boolean; ok: boolean | null }
export interface Exigence { id: string; texte: string; note: string | null; elements: { reference: string; libelle: string; element: Element | null }[]; scenarios: ScenarioCite[]; verdict: Verdict }
export interface Hypothese { id: string; texte: string; origine: string; statut: string; confirmee: boolean; rejetee: boolean; motif: string | null; exigences: string[]; scenarios: ScenarioCite[] }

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

const CATEGORIES: Record<string, string> = { entite: 'entities', enumeration: 'enums', regle: 'rules', role: 'roles', ecran: 'screens', fonctionnalite: 'features', parametre: 'settings' };
export const SORTES_LIABLES: Record<string, string> = { entite: 'Objet', enumeration: 'Liste', regle: 'Règle', role: 'Rôle', ecran: 'Écran', fonctionnalite: 'Fonctionnalité', parametre: 'Paramètre' };
/** Référence d'un élément trouvé par la recherche ; null s'il ne se cite pas dans le besoin. */
export const referenceDe = (r: Element) => (CATEGORIES[r.sorte] && r.module && r.nom ? `${r.module}:${CATEGORIES[r.sorte]}.${r.nom}` : null);

/** « Objet », et non « entité », à l'écran. */
export const libelleCite = (libelle: string) => libelle.replace(/^Entité /, 'Objet ').replace(/, attribut /, ', champ ');
export const elementDuScenario = (s: ScenarioCite): Element | null => (s.existe && s.fonctionnalite ? { sorte: 'scenario', module: s.id.split(':')[0], fonctionnalite: s.fonctionnalite, nom: s.id.split(':')[1] } : null);
export const etatCite = (s: ScenarioCite) => (!s.existe ? 'introuvable' : s.ok === true ? 'vert' : s.ok === false ? 'rouge' : 'non joué');
