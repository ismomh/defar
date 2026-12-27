// Disposition automatique d'un schéma par Dagre : même modèle, même dessin. Calcul pur, sans page ; les positions
// déplacées par une personne restent dans son navigateur, jamais dans le modèle.
import dagre from '@dagrejs/dagre';
import type { LienSchema, NoeudSchema } from './types';

export const LARGEUR = 208;
const LIGNE = 24;
/** Taille d'un nœud, calculée de son contenu : la disposition et l'image exportée la partagent. */
export function tailleDe(n: NoeudSchema): { width: number; height: number } {
  if (n.forme === 'etat' || n.forme === 'fin' || n.forme === 'depart') return { width: Math.max(120, Math.min(LARGEUR, 48 + n.titre.length * 7.2)), height: n.detail || n.marque ? 56 : 38 };
  return { width: n.largeur ?? LARGEUR, height: 38 + (n.detail || n.marque ? 19 : 0) + (n.lignes?.length ? n.lignes.length * LIGNE + 9 : 0) };
}

export type Positions = Record<string, { x: number; y: number }>;

export function disposer(noeuds: NoeudSchema[], liens: LienSchema[], { sens = 'LR' }: { sens?: 'LR' | 'TB' } = {}): Positions {
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: sens, nodesep: 32, ranksep: sens === 'LR' ? 96 : 64, edgesep: 20, marginx: 16, marginy: 16 });
  g.setDefaultEdgeLabel(() => ({}));
  // Un nœud sans lien n'a pas de rang : ils sont rangés en grille sous les autres.
  const relies = new Set(liens.filter((l) => l.source !== l.cible).flatMap((l) => [l.source, l.cible]));
  const connus = new Set(noeuds.map((n) => n.id));
  for (const n of noeuds) if (relies.has(n.id)) g.setNode(n.id, tailleDe(n));
  for (const l of liens) if (l.source !== l.cible && connus.has(l.source) && connus.has(l.cible)) g.setEdge(l.source, l.cible, l.libelle ? { width: Math.min(160, l.libelle.length * 6.5), height: 18, labelpos: 'c' } : {}, l.id);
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
/** Tracé d'un retour, de la droite d'un bloc à la gauche d'un autre, par le bas. */
export const traceDuRetour = (sx: number, sy: number, tx: number, ty: number, fond: number) => `M${sx} ${sy}C${sx + 44} ${sy} ${sx + 44} ${fond} ${sx} ${fond}L${tx} ${fond}C${tx - 44} ${fond} ${tx - 44} ${ty} ${tx} ${ty}`;
