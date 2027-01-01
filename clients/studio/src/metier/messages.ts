// Ce que dit un message et à qui il part (docs/conception-delais-et-destinataires.md) : à l'écran, un champ s'écrit par
// son libellé entre doubles accolades ; le modèle garde son nom. Un message lit l'enregistrement (transition) ou ce que
// l'événement emporte (réaction), à qui on ajoute alors ce qui manque.
import type { Option } from '../atelier/champs';

export interface ChampDeMessage { nom: string; label: string; type: string; chemin: string }
/** Un champ qu'un message peut citer : `mot` dans le modèle, `label` à l'écran, `ajout` si l'événement ne l'emporte pas encore. */
export interface Citable { mot: string; label: string; ajout?: { type: string; from: string } }
export type Charge = Record<string, { type?: string; from?: string }>;

const plat = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const MOT = /\{\{\s*([^{}]+?)\s*\}\}/g;
/** Deux champs du même nom se distinguent par leur nom technique. */
const distinguer = (tous: Citable[]): Citable[] => tous.map((c, i) => (tous.some((x, j) => j < i && plat(x.label) === plat(c.label)) ? { ...c, label: `${c.label} (${c.mot})` } : c));
export const citablesDeLaFiche = (champs: ChampDeMessage[]): Citable[] => distinguer(champs.map((c) => ({ mot: c.chemin, label: c.label })));
export function citablesDeLEvenement(champs: ChampDeMessage[], charge: Charge = {}): Citable[] {
  const portes = Object.entries(charge).filter(([, p]) => p.type !== 'reference').map(([mot, p]) => ({ mot, label: champs.find((c) => c.chemin === (p.from ?? mot))?.label ?? mot }));
  const reste = champs.filter((c) => !Object.entries(charge).some(([mot, p]) => p.type !== 'reference' && (p.from ?? mot) === c.chemin));
  return distinguer([...portes, ...reste.map((c) => ({ mot: c.nom in charge ? `${c.nom}Lu` : c.nom, label: c.label, ajout: { type: c.type, from: c.chemin } }))]);
}

const trouver = (citables: Citable[], mot: string) => citables.find((c) => c.mot === mot) ?? citables.find((c) => plat(c.label) === plat(mot));
export const enLibelles = (texte: string, citables: Citable[]) => String(texte ?? '').replace(MOT, (t, mot) => { const c = citables.find((x) => x.mot === mot); return c ? `{{${c.label}}}` : t; });
export const enMots = (texte: string, citables: Citable[]) => String(texte ?? '').replace(MOT, (t, mot) => { const c = trouver(citables, mot); return c ? `{{${c.mot}}}` : t; });
/** Champs cités par un texte et que personne ne connaît : le premier, en clair, ou null. */
export function champInconnu(texte: string, citables: Citable[]): string | null {
  for (const [, mot] of String(texte ?? '').matchAll(MOT)) if (!trouver(citables, mot!)) return `« ${mot} » n'est pas un champ que ce message peut citer. ${citables.length ? 'Choisissez-le par « Insérer un champ ».' : 'Ce message n\'en cite aucun.'}`;
  return /\{\{[^{}]*$|^[^{}]*\}\}/.test(texte) ? 'Un champ s\'écrit entre {{ et }}.' : null;
}
/** Ce que l'événement doit emporter de plus pour que ces textes se disent. */
export const ajoutsPour = (textes: string[], citables: Citable[]): Charge => Object.fromEntries(textes.flatMap((t) => [...String(t ?? '').matchAll(MOT)]).flatMap(([, mot]) => { const c = trouver(citables, mot!); return c?.ajout ? [[c.mot, c.ajout]] : []; }));

// ---- À qui ---------------------------------------------------------------------------------------------------------

export type Destinataire = { personne: string } | { role: string };
export const optionsDestinataires = (personnes: { nom: string; label: string }[] = [], roles: { nom: string; label: string }[] = []): Option[] => [
  ...personnes.map((p) => ({ valeur: { personne: p.nom } as Destinataire, libelle: p.label, detail: 'la personne de la fiche' })),
  ...roles.map((r) => ({ valeur: { role: r.nom } as Destinataire, libelle: r.label, detail: 'toutes les personnes de ce rôle' })),
];
/** Destinataire tel que l'écrit une transition : elle lit l'enregistrement. */
export const versDeLaFiche = (d: Destinataire) => ('role' in d ? { role: d.role } : { var: d.personne });
/** Destinataire d'une réaction : la personne doit être dans ce que l'événement emporte. */
export function versDeLEvenement(d: Destinataire, charge: Charge = {}): { to: Record<string, string>; ajouts: Charge } {
  if ('role' in d) return { to: { role: d.role }, ajouts: {} };
  const deja = Object.entries(charge).find(([mot, p]) => p.type === 'reference' && (p.from ?? mot) === d.personne)?.[0];
  if (deja) return { to: { var: deja }, ajouts: {} };
  const mot = d.personne in charge ? `${d.personne}Concerne` : d.personne;
  return { to: { var: mot }, ajouts: { [mot]: { type: 'reference', from: d.personne } } };
}
/** Le destinataire écrit dans le modèle, ou null s'il est calculé autrement. */
export function destinataireLu(to: any, charge: Charge | null = null): Destinataire | null {
  if (typeof to?.role === 'string') return { role: to.role };
  const mot = typeof to?.var === 'string' ? to.var : null;
  const nom = mot && charge ? charge[mot]?.from ?? null : mot;
  return nom && !nom.includes('.') ? { personne: nom } : null;
}
