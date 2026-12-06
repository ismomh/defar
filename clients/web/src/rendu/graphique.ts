// Géométrie des graphiques (barres, courbe, secteurs) : mêmes règles de dessin que wf-chart
// (docs/conception-agregats.md, 7.4), en fonctions pures que Graphique.tsx traduit en SVG.
// Axe des valeurs partant de zéro, valeurs rondes, barres arrondies à leur extrémité, courbe sans
// lissage, secteurs en anneau ; couleurs attribuées dans l'ordre des séries, jamais par rang de valeur.

export type SorteDeGraphique = 'bar' | 'line' | 'pie';

/** Données : une catégorie par rangée, une valeur par série (valeurs[catégorie][série]). */
export interface DonneesDeGraphique {
  categories: string[];
  series: string[];
  valeurs: number[][];
}

export interface OptionsDeGraphique {
  sorte: SorteDeGraphique;
  horizontal?: boolean;
  empile?: boolean;
  afficherValeurs?: boolean;
  hauteur?: number;
  /** Largeur du dessin (une unité vaut environ un pixel). */
  largeur?: number;
  formater?: (v: number) => string;
}

export interface Marque {
  /** Chemin SVG d'une barre ou d'une part ; absent pour un point. */
  d?: string;
  point?: { x: number; y: number };
  serie: number;
  infobulle: string;
}

export interface Texte {
  x: number;
  y: number;
  texte: string;
  ancre: 'start' | 'middle' | 'end';
  /** Libellé complet d'une catégorie tronquée. */
  complet?: string;
  centre?: boolean;
}

export interface Dessin {
  largeur: number;
  hauteur: number;
  grille: { x1: number; y1: number; x2: number; y2: number; zero: boolean }[];
  graduations: Texte[];
  categories: Texte[];
  marques: Marque[];
  courbes: { serie: number; points: [number, number][] }[];
  etiquettes: Texte[];
  /** Total au centre d'un anneau. */
  total: Texte | null;
  /** Anneau vide (aucune part positive). */
  anneauVide: { cx: number; cy: number; r: number; epaisseur: number } | null;
}

const arrondi = (n: number) => Math.round(n * 100) / 100;

/** Écriture française par défaut : virgule décimale, espace des milliers, deux décimales au plus. */
export const formaterValeur = (v: number): string => String(Math.round(v * 100) / 100).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Valeurs rondes de l'axe : pas de 1, 2, 2,5 (sauf valeurs entières) ou 5 × 10^k, quatre intervalles environ, zéro compris. */
export function graduations(bas: number, haut: number, entieres: boolean): { min: number; max: number; pas: number[] } {
  let lo = Math.min(0, bas);
  let hi = Math.max(0, haut);
  if (lo === hi) hi = 1;
  const brut = (hi - lo) / 4;
  const puissance = 10 ** Math.floor(Math.log10(brut));
  const multiples = entieres ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  const pas = Math.max(entieres ? 1 : 0, multiples.map((m) => m * puissance).find((s) => s >= brut - 1e-12) ?? brut);
  const min = Math.floor(lo / pas + 1e-9) * pas;
  const max = Math.ceil(hi / pas - 1e-9) * pas;
  const valeurs: number[] = [];
  for (let v = min; v <= max + pas / 2; v += pas) valeurs.push(Math.round(v * 1e9) / 1e9);
  lo = min;
  return { min: lo, max, pas: valeurs };
}

/** Rectangle dont seule l'extrémité opposée à l'axe est arrondie (r = 4) ; « -plat » : sans arrondi. */
export function barre(x: number, y: number, w: number, h: number, sens: string): string {
  if (w <= 0 || h <= 0) return '';
  const plat = sens.endsWith('-plat');
  const dir = sens.replace('-plat', '');
  const r = plat ? 0 : Math.min(4, w / 2, h / 2);
  const f = arrondi;
  if (dir === 'haut') return `M${f(x)},${f(y + h)}V${f(y + r)}Q${f(x)},${f(y)} ${f(x + r)},${f(y)}H${f(x + w - r)}Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + r)}V${f(y + h)}Z`;
  if (dir === 'bas') return `M${f(x)},${f(y)}V${f(y + h - r)}Q${f(x)},${f(y + h)} ${f(x + r)},${f(y + h)}H${f(x + w - r)}Q${f(x + w)},${f(y + h)} ${f(x + w)},${f(y + h - r)}V${f(y)}Z`;
  if (dir === 'droite') return `M${f(x)},${f(y)}H${f(x + w - r)}Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + r)}V${f(y + h - r)}Q${f(x + w)},${f(y + h)} ${f(x + w - r)},${f(y + h)}H${f(x)}Z`;
  return `M${f(x + w)},${f(y)}H${f(x + r)}Q${f(x)},${f(y)} ${f(x)},${f(y + r)}V${f(y + h - r)}Q${f(x)},${f(y + h)} ${f(x + r)},${f(y + h)}H${f(x + w)}Z`;
}

/**
 * Les libellés des catégories tiennent-ils sous des barres verticales ? Sinon le client passe aux
 * barres horizontales (petit écran, libellés longs).
 */
export function libellesTiennent(categories: string[], largeur: number): boolean {
  if (categories.length === 0) return true;
  const bande = (largeur - 40) / categories.length;
  return categories.every((c) => c.length * 7 <= bande);
}

/** Géométrie d'un graphique. */
export function dessiner(donnees: DonneesDeGraphique, options: OptionsDeGraphique): Dessin {
  const { sorte } = options;
  const fmt = options.formater ?? formaterValeur;
  const W = Math.max(280, Math.min(1400, Math.round((options.largeur ?? 600) / 10) * 10));
  const H = Math.max(80, options.hauteur ?? 200);
  const k = Math.max(1, sorte === 'pie' ? 1 : donnees.series.length);
  const rangees = donnees.categories.map((libelle, j) => ({ libelle, valeurs: Array.from({ length: k }, (_, i) => donnees.valeurs[j]?.[i] ?? 0) }));
  const multi = k > 1;
  const infobulle = (j: number, i: number) => `${rangees[j]!.libelle}${multi ? ` · ${donnees.series[i]}` : ''} : ${fmt(rangees[j]!.valeurs[i]!)}`;
  const dessin: Dessin = { largeur: W, hauteur: H, grille: [], graduations: [], categories: [], marques: [], courbes: [], etiquettes: [], total: null, anneauVide: null };

  if (sorte === 'pie') {
    const parts = rangees.map((r, i) => ({ i, v: r.valeurs[0]! })).filter((p) => p.v > 0);
    const somme = parts.reduce((s, p) => s + p.v, 0);
    const cx = W / 2;
    const cy = H / 2;
    const R = H / 2 - 6;
    const r0 = R * 0.6;
    const pt = (rayon: number, angle: number) => `${(cx + rayon * Math.cos(angle)).toFixed(2)},${(cy + rayon * Math.sin(angle)).toFixed(2)}`;
    let a = -Math.PI / 2;
    for (const p of parts) {
      const etendue = (p.v / somme) * Math.PI * 2;
      const ecart = parts.length > 1 ? Math.min(0.02, etendue / 4) : 0;
      const a0 = a + ecart / 2;
      const a1 = a + etendue - ecart / 2;
      const grand = a1 - a0 > Math.PI ? 1 : 0;
      const d = etendue >= Math.PI * 2 - 1e-9
        ? `M${pt(R, -Math.PI / 2)}A${R},${R} 0 1 1 ${pt(R, Math.PI * 1.5 - 1e-4)}ZM${pt(r0, -Math.PI / 2)}A${r0},${r0} 0 1 0 ${pt(r0, Math.PI * 1.5 - 1e-4)}Z`
        : `M${pt(R, a0)}A${R},${R} 0 ${grand} 1 ${pt(R, a1)}L${pt(r0, a1)}A${r0},${r0} 0 ${grand} 0 ${pt(r0, a0)}Z`;
      dessin.marques.push({ d, serie: p.i, infobulle: infobulle(p.i, 0) });
      a += etendue;
    }
    if (!parts.length) dessin.anneauVide = { cx, cy, r: (R + r0) / 2, epaisseur: R - r0 };
    if (options.afficherValeurs && parts.length) dessin.total = { x: cx, y: cy, texte: fmt(somme), ancre: 'middle', centre: true };
    return dessin;
  }

  const horizontal = sorte === 'bar' && Boolean(options.horizontal);
  const empile = sorte === 'bar' && Boolean(options.empile) && k > 1;
  let lo = 0;
  let hi = 0;
  for (const r of rangees) {
    if (empile) {
      lo = Math.min(lo, r.valeurs.filter((v) => v < 0).reduce((s, v) => s + v, 0));
      hi = Math.max(hi, r.valeurs.filter((v) => v > 0).reduce((s, v) => s + v, 0));
    } else for (const v of r.valeurs) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  }
  const { min, max, pas } = graduations(lo, hi, rangees.every((r) => r.valeurs.every(Number.isInteger)));
  const plusLong = Math.max(1, ...rangees.map((r) => r.libelle.length));
  const gauche = horizontal ? Math.min(200, Math.max(48, plusLong * 7 + 12)) : Math.max(28, Math.max(...pas.map((t) => fmt(t).length)) * 7 + 8);
  const haut = options.afficherValeurs ? 18 : 8;
  const droite = horizontal ? (options.afficherValeurs ? 44 : 14) : 8;
  const bas = 22;
  const pw = W - gauche - droite;
  const ph = H - haut - bas;
  const n = Math.max(1, rangees.length);
  const bande = (horizontal ? ph : pw) / n;
  const pos = (v: number) => (horizontal ? gauche + ((v - min) / (max - min)) * pw : haut + ph - ((v - min) / (max - min)) * ph);
  for (const t of pas) {
    const p = arrondi(pos(t));
    if (horizontal) {
      dessin.grille.push({ x1: p, x2: p, y1: haut, y2: haut + ph, zero: t === 0 });
      dessin.graduations.push({ x: p, y: H - 6, texte: fmt(t), ancre: 'middle' });
    } else {
      dessin.grille.push({ x1: gauche, x2: W - droite, y1: p, y2: p, zero: t === 0 });
      dessin.graduations.push({ x: gauche - 6, y: p, texte: fmt(t), ancre: 'end', centre: true });
    }
  }
  // Libellés des catégories, tronqués si la place manque (le libellé complet reste dans l'infobulle).
  const maxCar = horizontal ? Math.floor((gauche - 10) / 7) : Math.max(3, Math.floor(bande / 7));
  const couper = (s: string) => (s.length > maxCar ? `${s.slice(0, Math.max(1, maxCar - 1))}…` : s);
  rangees.forEach((r, j) => {
    const c = arrondi((horizontal ? haut : gauche) + bande * (j + 0.5));
    const texte = couper(r.libelle);
    const complet = texte === r.libelle ? undefined : r.libelle;
    dessin.categories.push(horizontal ? { x: gauche - 8, y: c, texte, complet, ancre: 'end', centre: true } : { x: c, y: H - 6, texte, complet, ancre: 'middle' });
  });

  if (sorte === 'line') {
    for (let i = 0; i < k; i++) {
      const points = rangees.map((r, j): [number, number] => [arrondi(gauche + bande * (j + 0.5)), arrondi(pos(r.valeurs[i]!))]);
      dessin.courbes.push({ serie: i, points });
      points.forEach(([x, y], j) => {
        dessin.marques.push({ point: { x, y }, serie: i, infobulle: infobulle(j, i) });
        if (options.afficherValeurs) dessin.etiquettes.push({ x, y: arrondi(y - 9), texte: fmt(rangees[j]!.valeurs[i]!), ancre: 'middle' });
      });
    }
    return dessin;
  }

  const interieur = bande * (empile || k === 1 ? 0.6 : 0.78);
  const bw = Math.max(2, Math.min(empile || k === 1 ? 48 : 32, empile ? interieur : (interieur - 2 * (k - 1)) / k));
  rangees.forEach((r, j) => {
    const c = (horizontal ? haut : gauche) + bande * (j + 0.5);
    let dessus = 0;
    let dessous = 0;
    const largeurDuGroupe = empile ? bw : bw * k + 2 * (k - 1);
    const dernierDessus = empile ? r.valeurs.reduce((a, v, i) => (v > 0 ? i : a), -1) : -1;
    const dernierDessous = empile ? r.valeurs.reduce((a, v, i) => (v < 0 ? i : a), -1) : -1;
    r.valeurs.forEach((v, i) => {
      if (!v) return;
      const decalage = empile ? c - bw / 2 : c - largeurDuGroupe / 2 + i * (bw + 2);
      let de: number;
      let a: number;
      if (empile) {
        if (v > 0) { de = dessus; a = dessus + v; dessus = a; } else { de = dessous; a = dessous + v; dessous = a; }
      } else { de = 0; a = v; }
      let p0 = pos(de);
      const p1 = pos(a);
      // 2 px d'écart entre segments empilés (sauf contre l'axe).
      const ecart = empile && de !== 0 ? 2 : 0;
      const exterieur = !empile || i === (v > 0 ? dernierDessus : dernierDessous);
      const sens = (s: string) => (exterieur ? s : `${s}-plat`);
      let d: string;
      if (horizontal) {
        if (v > 0) { p0 += ecart; d = barre(p0, decalage, p1 - p0, bw, sens('droite')); } else { p0 -= ecart; d = barre(p1, decalage, p0 - p1, bw, sens('gauche')); }
      } else if (v > 0) { p0 -= ecart; d = barre(decalage, p1, bw, p0 - p1, sens('haut')); } else { p0 += ecart; d = barre(decalage, p0, bw, p1 - p0, sens('bas')); }
      if (d) dessin.marques.push({ d, serie: i, infobulle: infobulle(j, i) });
      if (options.afficherValeurs && !empile) {
        dessin.etiquettes.push(horizontal
          ? { x: arrondi(v > 0 ? p1 + 4 : p1 - 4), y: arrondi(decalage + bw / 2), texte: fmt(v), ancre: v > 0 ? 'start' : 'end', centre: true }
          : { x: arrondi(decalage + bw / 2), y: arrondi(v > 0 ? p1 - 5 : p1 + 13), texte: fmt(v), ancre: 'middle' });
      }
    });
  });
  return dessin;
}
