// Lecture d'un fichier SVG venu de l'extérieur, pour en faire une icône du projet (docs/icones.md). Module pur, joué
// dans la page du studio : le fichier reçu n'est ni envoyé, ni enregistré, ni jamais affiché. On ne le corrige pas : on
// en recopie les seules formes d'une liste fermée, avec les seuls attributs connus et des valeurs contrôlées. Script,
// lien, style, image, police, gestionnaire d'événement ou référence externe n'ont donc aucun chemin vers l'application.
// La frontière de sécurité, elle, est le schéma d'icons.json, rejoué par le serveur (schemas/icons.schema.json).
import { DE_STYLE, FORMES, PROFONDEUR_MAX, TAILLE_MAX } from './dessin.js';

const COULEUR = /^(none|currentColor|#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|[a-zA-Z]{3,20}|rgba?\([\d\s.,%/]{1,40}\))$/;
const NOMBRE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d{1,3})?(px|%)?$/;
/** Attributs admis et forme de leur valeur : ceux du schéma, à l'identique (tests/icones.test.js le vérifie). */
export const ATTRIBUTS = {
  d: /^[MmLlHhVvCcSsQqTtAaZzeE\d\s.,+-]+$/, points: /^[eE\d\s.,+-]+$/,
  ...Object.fromEntries(['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity', 'stroke-miterlimit'].map((k) => [k, NOMBRE])),
  fill: COULEUR, stroke: COULEUR, 'stroke-linecap': /^(butt|round|square)$/, 'stroke-linejoin': /^(miter|round|bevel)$/,
  'fill-rule': /^(nonzero|evenodd)$/, 'clip-rule': /^(nonzero|evenodd)$/,
  transform: /^((matrix|translate|scale|rotate|skewX|skewY)\([eE\d\s.,+-]*\)[\s,]*)+$/,
};
const MUETTES = new Set(['title', 'desc', 'metadata', 'defs', 'style', 'namedview']);

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decoder = (s) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/gi, (m, e) => {
  if (e[0] !== '#') return ENTITES[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
const local = (nom) => nom.slice(nom.indexOf(':') + 1);

/** Arbre des balises d'un document XML : { nom, attrs, enfants, texte }, ou null s'il est mal formé. */
function arbre(source) {
  const texte = source.replace(/^\uFEFF/, '');
  const racine = { nom: '', attrs: {}, enfants: [], texte: '' };
  const pile = [racine];
  let i = 0;
  while (i < texte.length) {
    const ouvre = texte.indexOf('<', i);
    const dessus = pile[pile.length - 1];
    const brut = texte.slice(i, ouvre < 0 ? texte.length : ouvre);
    if (pile.length > 1) dessus.texte += brut; else if (brut.trim()) return null;
    if (ouvre < 0) break;
    const saut = [['<!--', '-->'], ['<![CDATA[', ']]>'], ['<?', '?>']].find(([d]) => texte.startsWith(d, ouvre));
    if (saut) {
      const fin = texte.indexOf(saut[1], ouvre + saut[0].length);
      if (fin < 0) return null;
      if (saut[0] === '<![CDATA[') dessus.texte += texte.slice(ouvre + 9, fin);
      i = fin + saut[1].length;
      continue;
    }
    if (texte.startsWith('<!', ouvre)) {
      // Déclaration de type : sautée, ses entités jamais développées.
      let crochets = 0;
      let j = ouvre;
      for (; j < texte.length; j++) { if (texte[j] === '[') crochets++; else if (texte[j] === ']') crochets--; else if (texte[j] === '>' && crochets <= 0) break; }
      if (j >= texte.length) return null;
      i = j + 1;
      continue;
    }
    // Fin de la balise : le premier « > » hors des guillemets.
    let fin = ouvre + 1;
    for (let guillemet = null; fin < texte.length; fin++) {
      const c = texte[fin];
      if (guillemet) { if (c === guillemet) guillemet = null; } else if (c === '"' || c === "'") guillemet = c; else if (c === '>') break;
    }
    if (fin >= texte.length) return null;
    let dedans = texte.slice(ouvre + 1, fin);
    i = fin + 1;
    if (dedans[0] === '/') {
      if (pile.length < 2 || dedans.slice(1).trim() !== dessus.nom) return null;
      pile.pop();
      continue;
    }
    const seule = dedans.endsWith('/');
    if (seule) dedans = dedans.slice(0, -1);
    const nom = /^[A-Za-z_][\w:.-]*/.exec(dedans)?.[0];
    if (!nom) return null;
    const noeud = { nom, attrs: {}, enfants: [], texte: '' };
    for (const [, k, a, b] of dedans.slice(nom.length).matchAll(/([^\s=/"'<>]{1,64})\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) noeud.attrs[k] = decoder(a ?? b);
    dessus.enfants.push(noeud);
    if (!seule) pile.push(noeud);
    if (pile.length > 200) return null;
  }
  return pile.length === 1 && racine.enfants.length === 1 ? racine.enfants[0] : null;
}

const parcourir = (n, faire) => { faire(n); n.enfants.forEach((e) => parcourir(e, faire)); };

/**
 * Lit un SVG. Rend { refus } (une phrase qui dit quoi faire), ou
 * { icone: { viewBox, attrs?, shapes }, formes, retires: { code, liens, effets }, couleurs, allonge }.
 */
export function lireSvg(texte) {
  if (texte.length > TAILLE_MAX) return { refus: 'Ce fichier est trop lourd pour une icône : 64 Ko au plus. Exportez-le en « SVG simplifié », ou réduisez le nombre de points.' };
  const svg = arbre(texte.trim());
  if (!svg || local(svg.nom) !== 'svg') return { refus: 'Ce n\'est pas un dessin SVG lisible. Vérifiez que le fichier se termine bien par .svg.' };
  const vues = new Set();
  const retires = { code: 0, liens: 0, effets: 0 };
  const classes = {};
  parcourir(svg, (n) => {
    vues.add(local(n.nom));
    if (local(n.nom) === 'style') for (const [, c, corps] of n.texte.matchAll(/\.([\w-]{1,64})\s*\{([^{}]*)\}/g)) classes[c] = `${Object.hasOwn(classes, c) ? classes[c] : ''}${corps};`;
    for (const k of Object.keys(n.attrs)) { if (/^on/i.test(k)) retires.code++; else if (/(^|:)href$/i.test(k)) retires.liens++; }
  });
  if (vues.has('image') || vues.has('foreignObject')) return { refus: 'Ce fichier contient une photo, pas un dessin. Une icône doit être faite de formes : demandez un export « vectoriel ».' };
  if (vues.has('text')) return { refus: 'Ce dessin contient du texte, qui dépend d\'une police. Convertissez le texte en formes dans votre logiciel de dessin, puis réessayez.' };

  let formes = 0;
  let profond = false;
  const couleurs = new Set();
  const garder = (n, noms) => {
    const lus = {};
    const css = (s) => { for (const d of (s ?? '').split(';')) { const i = d.indexOf(':'); if (i > 0) lus[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).replace(/!important/i, '').trim(); } };
    for (const [k, v] of Object.entries(n.attrs)) lus[k] = v.trim();
    for (const c of (n.attrs.class ?? '').split(/\s+/)) if (Object.hasOwn(classes, c)) css(classes[c]);
    css(n.attrs.style);
    if (['filter', 'mask', 'clip-path'].some((k) => /url\(/i.test(lus[k] ?? ''))) retires.effets++;
    const attrs = {};
    for (const k of noms) {
      let v = Object.hasOwn(lus, k) ? lus[k] : undefined;
      if (v === undefined) continue;
      if (/url\(/i.test(v)) { retires.effets++; continue; }
      if (/^currentcolor$/i.test(v)) v = 'currentColor';
      if (!ATTRIBUTS[k].test(v)) continue;
      if ((k === 'fill' || k === 'stroke') && v !== 'none') couleurs.add(v.toLowerCase());
      attrs[k] = v;
    }
    return attrs;
  };
  const suivre = (n, niveau) => n.enfants.flatMap((e) => {
    const nom = local(e.nom);
    if (nom === 'script') { retires.code++; return []; }
    if (nom === 'a' || nom === 'switch') return suivre(e, niveau);
    if (!Object.hasOwn(FORMES, nom)) { if (!MUETTES.has(nom)) retires.effets++; return []; }
    // Invisible dans le fichier : invisible ici.
    if (e.attrs.display === 'none' || /display\s*:\s*none/.test(e.attrs.style ?? '')) return [];
    const attrs = garder(e, [...FORMES[nom], ...DE_STYLE]);
    if (nom === 'g') {
      if (niveau >= PROFONDEUR_MAX) { profond = true; return []; }
      const dedans = suivre(e, niveau + 1);
      return !dedans.length ? [] : Object.keys(attrs).length ? [['g', attrs, dedans]] : dedans;
    }
    formes++;
    return [[nom, attrs]];
  });
  const attrs = garder(svg, DE_STYLE.filter((k) => k !== 'transform'));
  const shapes = suivre(svg, 1);
  if (profond) return { refus: 'Ce dessin est trop compliqué : ses groupes s\'emboîtent trop. Exportez-le en « SVG simplifié ».' };
  if (!formes) return { refus: 'Ce fichier ne contient aucune forme à dessiner.' };
  const nombres = (svg.attrs.viewBox ?? '').trim().split(/[\s,]+/).map(Number);
  const cadre = nombres.length === 4 && nombres.every(Number.isFinite) && nombres[2] > 0 && nombres[3] > 0 ? nombres : [0, 0, ...['width', 'height'].map((k) => { const v = parseFloat(svg.attrs[k]); return v > 0 ? v : 24; })];
  const icone = { viewBox: cadre.map((x) => Math.round(x * 1000) / 1000).join(' '), ...(Object.keys(attrs).length ? { attrs } : {}), shapes };
  if (JSON.stringify(icone).length > TAILLE_MAX) return { refus: 'Ce dessin a trop de formes pour une icône. Exportez-le en « SVG simplifié ».' };
  return { icone, formes, retires, couleurs: [...couleurs], allonge: Math.max(cadre[2] / cadre[3], cadre[3] / cadre[2]) > 1.6 };
}
