// Dessin d'une icône, sans accès au disque : partagé par le validateur, la résolution, les maquettes et la page du
// studio (docs/icones.md). Un dessin a partout la même forme : { viewBox, attrs, shapes, mask? }, où une forme est
// [balise, attributs, enfants?]. Rien d'autre n'est jamais dessiné : ni script, ni lien, ni image, ni style.

/** Noms employés avant la bibliothèque (ceux de wf) qu'elle ne connaît pas : ils gardent un dessin. */
export const ALIAS = {
  chart: 'chart-bar', flow: 'sitemap', grid: 'layout-grid', image: 'photo', info: 'info-circle', monitor: 'device-desktop',
  more: 'dots', play: 'player-play', sidebar: 'layout-sidebar', warning: 'alert-triangle',
};
/** Une icône du projet se reconnaît à son nom ; la bibliothèque n'en a aucune qui commence ainsi. */
export const PREFIXE_DU_PROJET = 'projet-';
const PLEINE = /-filled$/;

const TRAIT = { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
/** Attributs géométriques de chaque balise admise. */
export const FORMES = {
  path: ['d'], rect: ['x', 'y', 'width', 'height', 'rx', 'ry'], circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'], polyline: ['points'], polygon: ['points'], g: [],
};

/** Nom dans la bibliothèque (le sien, ou celui de son alias) : { nom, pleine }, ou null. */
export function dansLaBibliotheque(biblio, nom) {
  if (typeof nom !== 'string') return null;
  const pleine = PLEINE.test(nom);
  const base = nom.replace(PLEINE, '');
  const vrai = Object.hasOwn(biblio.icones, base) ? base : !pleine && Object.hasOwn(ALIAS, base) ? ALIAS[base] : null;
  return vrai && (!pleine || biblio.icones[vrai][3]) ? { nom: vrai, pleine } : null;
}

/** Dessin d'une icône de la bibliothèque, ou null. */
export function dessinDeBibliotheque(biblio, nom) {
  const t = dansLaBibliotheque(biblio, nom);
  if (!t) return null;
  const traces = biblio.icones[t.nom][t.pleine ? 3 : 2];
  return { viewBox: '0 0 24 24', attrs: t.pleine ? { fill: 'currentColor' } : { ...TRAIT }, shapes: traces.map((x) => ['path', typeof x === 'string' ? { d: x } : { d: x[0], ...x[1] }]) };
}

const BLANC = /^(#f{3,4}|#f{6}|#f{8}|white|rgba?\(\s*255[\s,]+255[\s,]+255\s*\))$/i;
const peindre = (formes, couleur) => formes.map(([balise, attrs, enfants]) => {
  const peints = Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, (k === 'fill' || k === 'stroke') && v !== 'none' ? couleur(v) : v]));
  return enfants ? [balise, peints, peindre(enfants, couleur)] : [balise, peints];
});
const aDuBlanc = (attrs, formes) => ['fill', 'stroke'].some((k) => BLANC.test(attrs[k] ?? '')) || formes.some(([, a, e]) => aDuBlanc(a, e ?? []));

/**
 * Dessin d'une icône du projet (icons.json). Sans `ownColors`, tout prend la couleur du texte voisin ; ce qui était
 * blanc devient un trou : le dessin sert alors de masque (`mask`), blanc là où la couleur se pose, noir là où elle manque.
 */
export function dessinDuProjet({ viewBox, attrs = {}, shapes, ownColors }) {
  // Une forme sans couleur est noire en SVG : dite ici, pour qu'elle suive le même sort que les autres.
  const base = { fill: ownColors ? '#000000' : 'currentColor', ...attrs };
  if (ownColors) return { viewBox, attrs: base, shapes };
  const troue = aDuBlanc(base, shapes);
  const couleur = troue ? (v) => (BLANC.test(v) ? '#000000' : '#ffffff') : () => 'currentColor';
  const [[, a, formes]] = peindre([['g', base, shapes]], couleur);
  return { viewBox, attrs: a, shapes: formes, ...(troue ? { mask: true } : {}) };
}

const echapper = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Attributs qu'on écrit : une liste fermée ici aussi, un projet pouvant être montré avant d'être corrigé. */
export const DE_STYLE = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'fill-rule', 'clip-rule', 'opacity', 'fill-opacity', 'stroke-opacity', 'transform'];
const ECRITS = new Set([...DE_STYLE, ...Object.values(FORMES).flat()]);
const enTexte = (attrs) => Object.entries(attrs).filter(([k, v]) => ECRITS.has(k) && !/url\(/i.test(String(v))).map(([k, v]) => ` ${k}="${echapper(v)}"`).join('');
const balises = (formes) => formes.filter(([b]) => Object.hasOwn(FORMES, b)).map(([b, a, e]) => `<${b}${enTexte(a)}${e ? `>${balises(e)}</${b}>` : '/>'}`).join('');
/** Cadre d'un dessin : [x, y, largeur, hauteur]. */
export const cadreDe = (viewBox) => viewBox.trim().split(/[\s,]+/).map(Number);

/** Le dessin en SVG, décoratif. `id` : nom unique dans la page, pour le masque d'un dessin troué. */
export function svgDe({ viewBox, attrs, shapes, mask }, { taille = 16, id = 'icone', classe } = {}) {
  const groupe = `<g${enTexte(attrs)}>${balises(shapes)}</g>`;
  const [x, y, l, h] = cadreDe(viewBox);
  return `<svg${classe ? ` class="${echapper(classe)}"` : ''} width="${taille}" height="${taille}" viewBox="${echapper(viewBox)}" aria-hidden="true">${mask
    ? `<mask id="${echapper(id)}" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${l}" height="${h}">${groupe}</mask><rect x="${x}" y="${y}" width="${l}" height="${h}" fill="currentColor" mask="url(#${echapper(id)})"/>`
    : groupe}</svg>`;
}

/** Noms d'icône d'une liste de wf (« [truck]Livrer|*[file]Voir » ou tableau). */
const dansUneListe = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('|') : []).flatMap((x) => { const m = typeof x === 'string' ? /^\s*\*?\s*\[([\w-]+)\]/.exec(x) : null; return m ? [m[1]] : []; });
/** Icônes citées par le contenu d'un écran : [{ nom, chemin }], dans l'ordre. */
export function iconesDuContenu(contenu, chemin = ['content']) {
  if (Array.isArray(contenu)) return contenu.flatMap((n, i) => iconesDuContenu(n, [...chemin, i]));
  if (contenu === null || typeof contenu !== 'object') return [];
  return Object.entries(contenu).flatMap(([balise, corps]) => {
    const ici = [...chemin, balise];
    if (Array.isArray(corps)) return iconesDuContenu(corps, ici);
    if (corps === null || typeof corps !== 'object') return [];
    const cite = (cle) => (typeof corps[cle] === 'string' && corps[cle] ? [{ nom: corps[cle], chemin: [...ici, cle] }] : []);
    return [
      ...cite('icon'), ...(balise === 'icon' || balise === 'wf-icon' ? cite('name') : []),
      ...dansUneListe(corps.items).map((nom) => ({ nom, chemin: [...ici, 'items'] })),
      ...iconesDuContenu(corps.content, [...ici, 'content']),
      ...Object.entries(corps.slots ?? {}).flatMap(([s, c]) => iconesDuContenu(c, [...ici, 'slots', s])),
    ];
  });
}

/** Taille admise d'un fichier SVG et du dessin qu'on en garde. */
export const TAILLE_MAX = 64 * 1024;
export const PROFONDEUR_MAX = 8;
const profondeur = (formes) => 1 + Math.max(0, ...formes.map(([, , e]) => (Array.isArray(e) ? profondeur(e) : 0)));
/** Ce qui rend une icône du projet inutilisable alors que son schéma la dit bien formée, en fin de phrase, ou null. */
export function defautDeLIcone(icone) {
  if (JSON.stringify(icone).length > TAILLE_MAX + 200) return 'est trop lourde : 64 Ko au plus';
  if (profondeur(icone.shapes) > PROFONDEUR_MAX) return `emboîte trop de groupes : ${PROFONDEUR_MAX} au plus`;
  const [, , l, h] = cadreDe(icone.viewBox);
  return l > 0 && h > 0 ? null : 'a un cadre vide';
}
