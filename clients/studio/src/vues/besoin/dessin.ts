// « Besoin couvert » : ce qui réalise une exigence à sa gauche, ce qui la vérifie à sa droite. Calcul pur.
import { elementDuScenario, etatCite, libelleCite, VERDICTS, type Exigence, type ScenarioCite } from '../../metier/besoin';
import type { Element } from '../../api/types';
import type { LienSchema, NoeudSchema } from '../../schema';

/** Au-delà, un schéma ne se lit plus (section 5.3) : seul le voisinage de l'exigence choisie est dessiné. */
export const MAX_BLOCS = 40;
const LARGE = 300;
const COTE = 240;
const COLONNES = { element: 0, exigence: COTE + 130, scenario: COTE + LARGE + 260 };
const PAS = 72;

/** Ce que désigne un bloc : une exigence, un élément du modèle ou un scénario. */
export type Bloc = { exigence: string } | { reference: string; element: Element | null } | { scenario: string; element: Element | null };
export interface Dessin { noeuds: NoeudSchema[]; liens: LienSchema[]; blocs: Map<string, Bloc>; entier: boolean }

const idE = (id: string) => `exigence:${id}`;
const idM = (ref: string) => `element:${ref}`;
const idS = (id: string) => `scenario:${id}`;
/** Exigence d'un bloc ou d'un lien du schéma. */
export const exigenceDe = (d: Dessin, id: string): string | null => {
  const l = d.liens.find((x) => x.id === id);
  for (const bout of l ? [l.source, l.cible] : [id]) { const b = d.blocs.get(bout); if (b && 'exigence' in b) return b.exigence; }
  return null;
};

export function dessinDuBesoin(exigences: Exigence[], choisie: string | null): Dessin {
  const elements = new Map(exigences.flatMap((e) => e.elements.map((x) => [x.reference, x] as const)));
  const scenarios = new Map<string, ScenarioCite>(exigences.flatMap((e) => e.scenarios.map((s) => [s.id, s] as const)));
  const entier = exigences.length + elements.size + scenarios.size <= MAX_BLOCS;
  const centre = exigences.find((e) => e.id === choisie) ?? exigences[0];
  const autour = entier ? null : { elements: new Set(centre?.elements.map((x) => x.reference)), scenarios: new Set(centre?.scenarios.map((s) => s.id)) };
  const rang = new Map(exigences.map((e, i) => [e.id, i]));
  const noeuds: NoeudSchema[] = [];
  const liens: LienSchema[] = [];
  const blocs = new Map<string, Bloc>();

  for (const e of exigences) {
    const v = VERDICTS[e.verdict];
    const manque = [!e.elements.length && 'rien ne la réalise', !e.scenarios.length && 'aucun scénario'].filter(Boolean).join(', ');
    blocs.set(idE(e.id), { exigence: e.id });
    noeuds.push({ id: idE(e.id), titre: `${e.id} · ${e.texte}`, sorte: 'Exigence', detail: [v.libelle, manque].filter(Boolean).join(', '), largeur: LARGE, ...(e.verdict === 'non couverte' || e.verdict === 'en échec' ? { alerte: v.libelle } : {}), place: { x: COLONNES.exigence, y: rang.get(e.id)! * PAS } });
    for (const x of e.elements) if (!autour || autour.elements.has(x.reference)) liens.push({ id: `${idM(x.reference)}>${idE(e.id)}`, source: idM(x.reference), cible: idE(e.id), phrase: `${libelleCite(x.libelle)} réalise ${e.id}` });
    for (const s of e.scenarios) if (!autour || autour.scenarios.has(s.id)) liens.push({ id: `${idE(e.id)}>${idS(s.id)}`, source: idE(e.id), cible: idS(s.id), phrase: `${e.id} est vérifiée par « ${s.label} »`, ...(s.ok === false || !s.existe ? { alerte: true } : {}) });
  }

  /** Une colonne : chaque bloc à la hauteur moyenne de ses exigences, sans chevauchement, le tout recentré sur elles. */
  const ranger = <T,>(lus: { cle: T; hauteurs: number[] }[], poser: (cle: T, y: number) => void) => {
    const voulus = lus.map((x) => ({ ...x, y: x.hauteurs.reduce((a, b) => a + b, 0) / x.hauteurs.length })).sort((a, b) => a.y - b.y);
    let bas = -Infinity;
    const poses = voulus.map((x) => { bas = Math.max(x.y, bas + PAS); return { ...x, pose: bas }; });
    const ecart = poses.reduce((n, x) => n + x.pose - x.y, 0) / (poses.length || 1);
    for (const x of poses) poser(x.cle, Math.round(x.pose - ecart));
  };
  // Autour d'une seule exigence, ses voisins restent à sa hauteur, même s'ils en servent d'autres.
  const hauteurs = (cite: (e: Exigence) => boolean) => (autour && centre ? [rang.get(centre.id)! * PAS] : exigences.filter(cite).map((e) => rang.get(e.id)! * PAS));
  ranger([...elements.values()].filter((x) => !autour || autour.elements.has(x.reference)).map((x) => ({ cle: x, hauteurs: hauteurs((e) => e.elements.some((y) => y.reference === x.reference)) })), (x, y) => {
    const [, sorte, nom] = /^(\S+) (.*)$/.exec(libelleCite(x.libelle)) ?? [null, 'Élément', x.libelle];
    blocs.set(idM(x.reference), { reference: x.reference, element: x.element });
    noeuds.push({ id: idM(x.reference), titre: nom!.replace(/^« (.*) »$/, '$1'), detail: x.element ? sorte! : 'introuvable', sorte: 'Réalise', largeur: COTE, estompe: !x.element, place: { x: COLONNES.element, y } });
  });
  ranger([...scenarios.values()].filter((s) => !autour || autour.scenarios.has(s.id)).map((s) => ({ cle: s, hauteurs: hauteurs((e) => e.scenarios.some((y) => y.id === s.id)) })), (s, y) => {
    const etat = etatCite(s);
    blocs.set(idS(s.id), { scenario: s.id, element: elementDuScenario(s) });
    noeuds.push({ id: idS(s.id), titre: s.label, detail: `Scénario ${etat}${s.holdout ? ', tenu à l\'écart' : ''}`, sorte: 'Vérifie', largeur: COTE, ...(etat === 'rouge' || etat === 'introuvable' ? { alerte: `Scénario ${etat}` } : {}), place: { x: COLONNES.scenario, y } });
  });
  return { noeuds, liens, blocs, entier };
}

/** Lien tiré d'un bloc à un autre : ce qu'il relie, ou null si les deux ne vont pas ensemble. */
export function lienTire(d: Dessin, source: string, cible: string): { exigence: string; quoi: { element: string } | { scenario: string } } | null {
  const [a, b] = [d.blocs.get(source), d.blocs.get(cible)];
  if (!a || !b || d.liens.some((l) => l.source === source && l.cible === cible)) return null;
  if ('reference' in a && 'exigence' in b) return { exigence: b.exigence, quoi: { element: a.reference } };
  if ('exigence' in a && 'scenario' in b) return { exigence: a.exigence, quoi: { scenario: b.scenario } };
  return null;
}
