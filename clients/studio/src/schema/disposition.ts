// Disposition automatique d'un schéma par Dagre : même modèle, même dessin. Calcul pur, sans page ; les positions
// déplacées par une personne restent dans son navigateur, jamais dans le modèle.
import dagre from '@dagrejs/dagre';
import { LARGEUR, tailleDe } from './taille';
import type { LienSchema, NoeudSchema } from './types';

export { LARGEUR, tailleDe };
export type Positions = Record<string, { x: number; y: number }>;

export function disposer(noeuds: NoeudSchema[], liens: LienSchema[], { sens = 'LR' }: { sens?: 'LR' | 'TB' } = {}): Positions {
  if (noeuds.length && noeuds.every((n) => n.place)) return Object.fromEntries(noeuds.map((n) => [n.id, n.place!]));
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: sens, nodesep: sens === 'TB' && liens.some((l) => l.libelle) ? 96 : 32, ranksep: sens === 'TB' ? 64 : liens.some((l) => l.libelle) ? 40 : 96, edgesep: 20, marginx: 16, marginy: 16 });
  g.setDefaultEdgeLabel(() => ({}));
  // Un nœud sans lien n'a pas de rang : ils sont rangés en grille sous les autres.
  const relies = new Set(liens.filter((l) => l.source !== l.cible).flatMap((l) => [l.source, l.cible]));
  const connus = new Set(noeuds.map((n) => n.id));
  for (const n of noeuds) if (relies.has(n.id)) g.setNode(n.id, tailleDe(n));
  for (const l of liens) if (l.source !== l.cible && connus.has(l.source) && connus.has(l.cible)) g.setEdge(l.source, l.cible, l.libelle ? { width: Math.max(Math.min(160, l.libelle.length * 6.5), l.note ? Math.min(180, l.note.length * 6 + 36) : 0), height: l.note ? 34 : 18, labelpos: 'c' } : {}, l.id);
  dagre.layout(g);
  const p: Positions = {};
  let bas = 0;
  let droite = 0;
  for (const id of g.nodes()) {
    const { x, y, width, height } = g.node(id);
    p[id] = { x: Math.round(x - width / 2), y: Math.round(y - height / 2) };
    bas = Math.max(bas, y + height / 2);
    droite = Math.max(droite, x + width / 2);
  }
  const seuls = noeuds.filter((n) => !relies.has(n.id));
  const colonnes = Math.max(1, Math.min(4, Math.floor(Math.max(droite, 3 * (LARGEUR + 32)) / (LARGEUR + 32))));
  let y = bas ? bas + 48 : 16;
  for (let i = 0; i < seuls.length; i += colonnes) {
    const rangee = seuls.slice(i, i + colonnes);
    rangee.forEach((n, k) => { p[n.id] = { x: 16 + k * (LARGEUR + 32), y: Math.round(y) }; });
    y += Math.max(...rangee.map((n) => tailleDe(n).height)) + 32;
  }
  return p;
}

/** Hauteur à laquelle passe un lien qui revient en arrière : sous tous les blocs qu'il longe, au lieu de les traverser. */
export function fondDuRetour(l: LienSchema, noeuds: NoeudSchema[], p: Positions): number | null {
  const [a, b] = [p[l.source], p[l.cible]];
  if (!a || !b || l.source === l.cible || a.x < b.x) return null;
  const fin = a.x + LARGEUR;
  return Math.max(...noeuds.filter((n) => p[n.id].x < fin && p[n.id].x + tailleDe(n).width > b.x).map((n) => p[n.id].y + tailleDe(n).height)) + 28;
}
const ETATS = new Set<NoeudSchema['forme']>(['etat', 'depart', 'fin']);
/** Hauteur à laquelle passe un lien nommé, ou un lien entre états, qui saute un ou plusieurs blocs : au-dessus d'eux et de leurs liens, dont il cacherait les noms. */
export function hautDuDetour(l: LienSchema, noeuds: NoeudSchema[], p: Positions): number | null {
  const [a, b] = [p[l.source], p[l.cible]];
  const depart = noeuds.find((n) => n.id === l.source);
  if (!a || !b || !depart || (!l.libelle && !ETATS.has(depart.forme))) return null;
  const longes = noeuds.filter((n) => n.id !== l.source && p[n.id].x >= a.x + tailleDe(depart).width && p[n.id].x + tailleDe(n).width <= b.x);
  return longes.length ? Math.min(a.y, b.y, ...longes.map((n) => p[n.id].y)) - 24 : null;
}
/** Tracé d'un détour, par le haut. */
export const traceDuDetour = (sx: number, sy: number, tx: number, ty: number, haut: number) => `M${sx} ${sy}C${sx + 48} ${sy} ${sx + 24} ${haut} ${sx + 72} ${haut}L${tx - 72} ${haut}C${tx - 24} ${haut} ${tx - 48} ${ty} ${tx} ${ty}`;
/** Tracé d'un retour, de la droite d'un bloc à la gauche d'un autre, par le bas. */
export const traceDuRetour = (sx: number, sy: number, tx: number, ty: number, fond: number) => `M${sx} ${sy}C${sx + 44} ${sy} ${sx + 44} ${fond} ${sx} ${fond}L${tx} ${fond}C${tx - 44} ${fond} ${tx - 44} ${ty} ${tx} ${ty}`;
