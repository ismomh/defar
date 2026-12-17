// Sérialisation sûre des nœuds wf en HTML (format JSON de wf : un nœud est une chaîne HTML ou un objet à
// une seule clé, le nom du composant sans le préfixe wf-, avec ses attributs, content et slots).
//
// Convention de tout le module des maquettes : dans un nœud, une chaîne est du HTML. Un texte qui vient
// des données ou du modèle passe donc par echapper() (ou par cellule() / elementDeListe() quand il entre
// dans une syntaxe de liste de wf) avant d'être placé dans un contenu. Les valeurs d'attributs sont
// échappées ici, à la sérialisation.

const ENTITES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Texte → HTML : &, <, >, " et ' sont échappés. */
export const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ENTITES[c]);

/**
 * Texte destiné à une liste de wf (« A|B », « Libellé@lien », lignes « a | b ») : les caractères qui
 * structurent ces listes sont échappés comme wf le prévoit depuis sa version 0.8.0 (| → \|, @ → \@,
 * * en tête → \*), les retours à la ligne deviennent des espaces, et une autre marque en tête (# [ + ! - ~),
 * que wf ne sait pas échapper partout, est neutralisée par une espace sans chasse. Le résultat reste du
 * texte : à échapper selon l'endroit où il va.
 */
export function elementDeListe(v) {
  let s = String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().replace(/[|@]/g, (c) => `\\${c}`);
  if (s.startsWith('*')) s = `\\${s}`;
  else if (/^[#[+!~-]/.test(s)) s = `\u200b${s}`;
  return s;
}

/** Libellé tel que wf le lit dans une liste après échappement (comparaison avec l'attribut active d'un menu). */
export const libelleLu = (v) => elementDeListe(v).replace(/\\([|@*])/g, '$1');

/** Position du dernier @ non échappé d'une entrée « Libellé@lien », ou -1. */
export function arobaseDeLien(x) {
  for (let i = x.length - 1; i > 0; i -= 1) if (x[i] === '@' && x[i - 1] !== '\\') return i;
  return -1;
}

/** Découpe une liste de wf sur les | non échappés (les échappements restent dans les éléments). */
export const decouperListe = (v) => String(v).split(/(?<!\\)\|/);

/** Texte d'une cellule de tableau ou d'une ligne de liste wf : neutralisé puis échappé. */
export const cellule = (v) => echapper(elementDeListe(v));

/** Texte d'une ligne de wf-flow : les flèches et le « : » du libellé sont neutralisés. */
export const texteDeFlux = (v) => elementDeListe(v).replace(/[>:]/g, (c) => (c === '>' ? '›' : '∶')).replace(/[=~](?=›)/g, '');

const estNomDeComposant = (k) => /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(k);
const balise = (k) => (k.includes('-') ? k : `wf-${k}`);

/**
 * Vérifie un nœud contre le registre wf (src/wf-registre.json) : composant connu, attributs connus.
 * @returns {string[]} problèmes trouvés (vide si conforme)
 */
export function verifierNoeud(nom, corps, registre) {
  const tag = balise(nom);
  const def = registre.composants[tag];
  if (!def) return [`composant inconnu de wf : <${tag}>`];
  const connus = new Set([...def.attributs, ...registre.attributsGlobaux]);
  const problemes = [];
  if (corps && typeof corps === 'object' && !Array.isArray(corps)) {
    for (const k of Object.keys(corps)) {
      if (k === 'content' || k === 'slots' || /^(data|aria)-/.test(k)) continue;
      if (!connus.has(k)) problemes.push(`<${tag}> : attribut inconnu de wf « ${k} »`);
    }
    for (const s of Object.keys(corps.slots ?? {})) {
      if (!def.slots.includes(s)) problemes.push(`<${tag}> : slot inconnu de wf « ${s} »`);
    }
  }
  return problemes;
}

function attribut(k, v) {
  if (v === false || v === null || v === undefined) return '';
  if (v === true) return ` ${k}`;
  return ` ${k}="${echapper(Array.isArray(v) ? v.join('|') : v)}"`;
}

/**
 * Nœuds wf → HTML indenté. Les lignes d'un tableau (listes dans content) sont écrites une par ligne,
 * comme l'attend wf-table.
 * @param {*} noeuds chaîne, nœud ou liste
 * @param {{ registre?: object, signaler?: (message: string) => void }} options registre : vérifie chaque
 *   composant contre le registre wf et signale les écarts.
 */
export function serialiser(noeuds, { registre = null, signaler = () => {} } = {}, profondeur = 0, slot = null) {
  if (noeuds === undefined || noeuds === null) return '';
  const liste = Array.isArray(noeuds) ? noeuds : [noeuds];
  return liste.map((n) => noeud(n, { registre, signaler }, profondeur, slot)).join('');
}

function noeud(n, options, profondeur, slot) {
  const pad = '  '.repeat(profondeur);
  if (typeof n === 'string' || typeof n === 'number') {
    return slot ? `${pad}<span slot="${echapper(slot)}">${n}</span>\n` : `${pad}${n}\n`;
  }
  if (Array.isArray(n)) return `${pad}${n.join(' | ')}\n`;
  if (!n || typeof n !== 'object') return '';
  const cles = Object.keys(n);
  if (cles.length !== 1 || !estNomDeComposant(cles[0])) {
    options.signaler(`nœud invalide (${cles.join(', ') || 'objet vide'})`);
    return '';
  }
  const tag = balise(cles[0]);
  let corps = n[cles[0]];
  if (typeof corps === 'string' || Array.isArray(corps)) corps = { content: corps };
  else if (corps === null || corps === true) corps = {};
  if (options.registre && tag.startsWith('wf-')) for (const p of verifierNoeud(tag, corps, options.registre)) options.signaler(p);
  let attrs = slot ? ` slot="${echapper(slot)}"` : '';
  for (const [k, v] of Object.entries(corps)) {
    if (k === 'content' || k === 'slots') continue;
    attrs += attribut(k, v);
  }
  let dedans = '';
  for (const [nom, v] of Object.entries(corps.slots ?? {})) dedans += serialiser(v, options, profondeur + 1, nom);
  dedans += serialiser(corps.content, options, profondeur + 1);
  if (!dedans) return `${pad}<${tag}${attrs}></${tag}>\n`;
  const court = dedans.trim();
  if (!court.includes('\n') && court.length < 80 && !court.startsWith('<')) return `${pad}<${tag}${attrs}>${court}</${tag}>\n`;
  return `${pad}<${tag}${attrs}>\n${dedans}${pad}</${tag}>\n`;
}

/**
 * Parcourt des nœuds et réécrit les liens (attribut href, entrées « Libellé@lien » des attributs de liste,
 * href="…" dans les chaînes HTML). Rend une copie.
 */
export function reecrireLiens(noeuds, fn) {
  const html = (s) => s.replace(/href="([^"]*)"/g, (_, h) => `href="${echapper(fn(h.replace(/&amp;/g, '&')))}"`);
  const liste = (v) => decouperListe(v).map((x) => {
    const i = arobaseDeLien(x);
    return i > 0 ? `${x.slice(0, i)}@${fn(x.slice(i + 1))}` : x;
  }).join('|');
  const parcourir = (n) => {
    if (typeof n === 'string') return html(n);
    if (Array.isArray(n)) return n.map(parcourir);
    if (!n || typeof n !== 'object') return n;
    const [nom] = Object.keys(n);
    const corps = n[nom];
    if (!corps || typeof corps !== 'object' || Array.isArray(corps)) return { [nom]: parcourir(corps) };
    const copie = {};
    for (const [k, v] of Object.entries(corps)) {
      if (k === 'content') copie[k] = parcourir(v);
      else if (k === 'slots') copie[k] = Object.fromEntries(Object.entries(v).map(([s, c]) => [s, parcourir(c)]));
      else if (k === 'href' && typeof v === 'string') copie[k] = fn(v);
      else if (['items', 'options'].includes(k) && typeof v === 'string') copie[k] = liste(v);
      else copie[k] = v;
    }
    return { [nom]: copie };
  };
  return parcourir(noeuds);
}

// ---- Étiquettes « Réservé à » et « Affiché sous condition » (studio, docs/conception-studio-echelle.md, section 9)

/** Composants dont l'étiquette va dedans, en tête de leur contenu : leur parent attend ce composant même (wf-tabs, wf-wizard…). */
const ETIQUETTE_DEDANS = new Set(['tab', 'step', 'col', 'state']);

/**
 * Nœud d'une étiquette : `defar-etiquette`, élément propre au studio (hors du registre wf, le sérialiseur l'écrit
 * tel quel), stylé comme le composant Etiquette du système de design. `info` va en info-bulle (title).
 */
export const noeudEtiquette = ({ texte, info = null }) => ({ 'defar-etiquette': { ...(info ? { title: info } : {}), content: echapper(texte) } });

/**
 * Pose des étiquettes sur le rendu d'un composant : dedans, en tête du contenu, pour un onglet, une étape, une
 * colonne ou un état (leur parent n'attend qu'eux) ; sinon autour, dans un `defar-conditionne` qui garde le
 * composant entier (un seul nœud : la place du composant dans son parent ne change pas).
 * @param {string} nom nom du composant du modèle (sans wf-)
 * @param {object} rendu nœud wf déjà traduit
 * @param {Array<{ texte: string, info?: string }>} etiquettes
 */
export function etiqueter(nom, rendu, etiquettes) {
  if (!etiquettes?.length || !rendu || typeof rendu !== 'object' || Array.isArray(rendu)) return rendu;
  const noeuds = etiquettes.map(noeudEtiquette);
  const [cle] = Object.keys(rendu);
  if (ETIQUETTE_DEDANS.has(nom) && cle === `${nom}` && rendu[cle] && typeof rendu[cle] === 'object' && !Array.isArray(rendu[cle])) {
    const corps = rendu[cle];
    const contenu = corps.content === undefined || corps.content === null ? [] : Array.isArray(corps.content) ? corps.content : [corps.content];
    return { [cle]: { ...corps, content: [...noeuds, ...contenu] } };
  }
  return { 'defar-conditionne': { content: [...noeuds, rendu] } };
}
