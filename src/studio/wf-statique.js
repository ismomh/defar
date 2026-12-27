// Rendu statique des nœuds wf (format JSON de wf : un nœud est une chaîne HTML ou un objet à une seule clé),
// sans wf.js : du HTML simple, lisible sans script ni réseau, stylé par la feuille CSS_WF_STATIQUE (jetons
// --atelier-*). Sert à la page de revue exportée par le studio (src/studio/revue.js), qui reprend l'aperçu
// « Ce que verra l'utilisateur » (src/studio/apercu.js, option `noeuds`).
//
// Sûreté : rien de l'arbre n'entre tel quel dans la page. Les attributs sont du texte (échappé) ; les chaînes de
// contenu, du HTML selon la convention des maquettes, sont ramenées à leur texte (balises retirées, entités
// décodées) puis échappées ; les entrées de liste de wf (« A|B », « Libellé@lien », « * » de tête) sont
// découpées, leurs liens retirés. Aucun lien, aucun attribut d'événement, aucun style venu du modèle. Un
// composant inconnu devient un cadre gris nommé « composant non rendu ».
//
// Dans le studio (rendreAvecReperes), chaque composant du modèle garde son repère (`data-noeud`, reperes.js), et les
// onglets et les étapes cachés sont là aussi, `hidden` : la page dit quel bloc est sous la souris et ouvre le bon onglet.
import { arobaseDeLien, decouperListe, echapper } from '../maquettes/html.js';
import { REPERE } from '../maquettes/reperes.js';

export { CSS_WF_STATIQUE } from './wf-statique-css.js';

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

/** HTML (contenu d'un nœud) → texte : balises retirées, entités décodées. */
export function texteDeHtml(html) {
  return String(html ?? '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
      if (/^#x/i.test(e)) return String.fromCodePoint(parseInt(e.slice(2), 16));
      if (/^#/.test(e)) return String.fromCodePoint(Number(e.slice(1)));
      return ENTITES[e.toLowerCase()] ?? m;
    });
}

/** Contenu HTML d'un nœud → HTML sûr (texte échappé). */
const texte = (html) => echapper(texteDeHtml(html).replace(/​/g, ''));

/** Entrée d'une liste de wf : lien retiré, échappements levés. Rend { texte, marque } (marque : « * » de tête). */
export function entreeDeListe(v) {
  let s = String(v ?? '').trim();
  let marque = false;
  if (s.startsWith('*')) { marque = true; s = s.slice(1).trim(); }
  const i = arobaseDeLien(s);
  if (i > 0) s = s.slice(0, i);
  return { texte: s.replace(/\\([|@*\\])/g, '$1').replace(/​/g, ''), marque };
}

/** Attribut liste (« A|B » ou tableau) → entrées. */
const liste = (v) => (Array.isArray(v) ? v.map(String) : v === undefined || v === null || v === '' ? [] : decouperListe(String(v))).map(entreeDeListe);

/** Ligne d'un contenu de liste ou de tableau : tableau de cellules, ou chaîne « a | b ». */
const cellules = (ligne) => (Array.isArray(ligne) ? ligne.map((c) => (typeof c === 'string' ? c : String(c ?? ''))) : decouperListe(String(ligne)));

/** Texte d'une cellule (HTML permis par wf) : lien retiré, échappements levés, texte seul. */
const cellule = (c) => {
  const { texte: t, marque } = entreeDeListe(texteDeHtml(c));
  return { html: echapper(t), marque };
};

const attr = (v) => echapper(v ?? '');
const VARIANTES = new Set(['success', 'warning', 'error', 'info', 'neutral']);
const variante = (v) => (VARIANTES.has(v) ? v : 'neutral');

/** Initiales d'un nom (avatar). */
const initiales = (nom) => String(nom ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0].toUpperCase()).join('');

/** Vrai pendant rendreAvecReperes : le rendu est synchrone, un seul à la fois. */
let reperes = false;
/** Rendu statique où chaque composant du modèle porte son pointeur, tous les onglets présents (studio). */
export function rendreAvecReperes(noeud) {
  reperes = true;
  try { return rendreStatique(noeud); } finally { reperes = false; }
}
function reperer(html, repere) {
  if (!html) return html;
  const marque = `${REPERE}="${echapper(repere)}"`;
  return /^<[a-z]/.test(html) ? html.replace(/^<[a-z]+/, (b) => `${b} ${marque}`) : `<div ${marque}>${html}</div>`;
}

/**
 * Rend un nœud (ou une liste de nœuds) wf en HTML statique.
 * @param {*} noeud chaîne HTML, objet { composant: corps }, ou liste
 * @returns {string}
 */
export function rendreStatique(noeud) {
  if (noeud === null || noeud === undefined || noeud === false) return '';
  if (typeof noeud === 'string' || typeof noeud === 'number') {
    const t = texte(noeud);
    return t.trim() ? `<span class="w-texte">${t}</span>` : '';
  }
  if (Array.isArray(noeud)) return noeud.map(rendreStatique).join('');
  if (typeof noeud !== 'object') return '';
  const [nom] = Object.keys(noeud);
  let corps = noeud[nom];
  if (typeof corps === 'string' || Array.isArray(corps)) corps = { content: corps };
  corps ??= {};
  const rendu = COMPOSANTS[nom];
  const html = rendu ? rendu(corps) : inconnu(nom, corps);
  return reperes && corps[REPERE] ? reperer(html, corps[REPERE]) : html;
}

const contenu = (c) => rendreStatique(c.content);
const actions = (c) => (c.slots?.actions ? `<div class="w-actions">${rendreStatique(c.slots.actions)}</div>` : '');

function inconnu(nom, c) {
  const dedans = contenu(c);
  return dedans || `<div class="w-cadre">${echapper(`composant non rendu : ${nom}`)}</div>`;
}

/** Champ de saisie lu (libellé, valeur ou indication, aide). */
function champ(c, valeur, { zone = false, signe = '' } = {}) {
  const v = valeur ? echapper(valeur) : c.placeholder ? `<span class="w-indication">${attr(c.placeholder)}</span>` : '';
  return `<div class="w-champ">${c.label ? `<span class="w-libelle">${attr(c.label)}${c.required ? '<span class="w-requis" aria-label="obligatoire"> *</span>' : ''}</span>` : ''}<div class="w-controle${zone ? ' w-zone' : ''}${c.readonly || c.disabled ? ' est-lecture' : ''}">${v || '&nbsp;'}${signe ? `<span class="w-signe" aria-hidden="true">${signe}</span>` : ''}</div>${c.hint ? `<span class="w-aide">${attr(c.hint)}</span>` : ''}</div>`;
}

/** Table HTML à partir d'en-têtes et de lignes de cellules déjà rendues. */
function table(entetes, lignes, { vide = 'Aucune ligne', legende = '' } = {}) {
  const tete = entetes.length ? `<thead><tr>${entetes.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>` : '';
  const corps = lignes.length
    ? lignes.map((l) => `<tr${l.marque ? ' class="est-choisie"' : ''}>${l.cellules.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')
    : `<tr><td class="w-vide" colspan="${Math.max(1, entetes.length)}">${echapper(vide)}</td></tr>`;
  return `<div class="w-table">${legende ? `<p class="w-legende">${legende}</p>` : ''}<table>${tete}<tbody>${corps}</tbody></table></div>`;
}

const COMPOSANTS = {
  heading: (c) => `<div class="w-titre"><div><p class="w-titre-texte">${attr(c.title)}</p>${c.subtitle ? `<p class="w-sous-titre">${attr(c.subtitle)}</p>` : ''}</div>${c.content ? `<div class="w-actions">${contenu(c)}</div>` : ''}</div>`,
  card: (c) => `<section class="w-carte">${c.title || c.subtitle || c.slots?.actions ? `<div class="w-carte-tete"><div>${c.title ? `<p class="w-carte-titre">${attr(c.title)}</p>` : ''}${c.subtitle ? `<p class="w-sous-titre">${attr(c.subtitle)}</p>` : ''}</div>${actions(c)}</div>` : ''}<div class="w-pile">${contenu(c)}</div>${c.slots?.footer ? `<div class="w-actions">${rendreStatique(c.slots.footer)}</div>` : ''}</section>`,
  columns: (c) => `<div class="w-colonnes">${contenu(c)}</div>`,
  col: (c) => `<div class="w-pile">${c.title ? `<p class="w-carte-titre">${attr(c.title)}</p>` : ''}${contenu(c)}</div>`,
  row: (c) => `<div class="w-rangee">${contenu(c)}</div>`,
  set: (c) => `<div class="w-pile">${contenu(c)}</div>`,
  input: (c) => champ(c, c.value === undefined ? '' : String(c.value), { zone: Number(c.rows) > 1 }),
  select: (c) => champ(c, liste(c.options).find((o) => o.marque)?.texte ?? (c.value ? String(c.value) : ''), { signe: '▾' }),
  radio: (c) => `<div class="w-champ" role="group"${c.label ? ` aria-label="${attr(c.label)}"` : ''}>${c.label ? `<span class="w-libelle">${attr(c.label)}</span>` : ''}<div class="w-options${c.inline ? ' est-en-ligne' : ''}">${liste(c.options).map((o) => `<span class="w-option"><span class="w-rond${o.marque ? ' est-coche' : ''}" aria-hidden="true"></span>${echapper(o.texte)}${o.marque ? '<span class="w-masque"> (choisi)</span>' : ''}</span>`).join('')}</div></div>`,
  checkbox: (c) => `<span class="w-option"><span class="w-case${c.checked ? ' est-coche' : ''}" aria-hidden="true"></span>${attr(c.label)}<span class="w-masque">${c.checked ? ' (coché)' : ' (non coché)'}</span></span>`,
  switch: (c) => `<span class="w-option"><span class="w-interrupteur${c.checked ? ' est-coche' : ''}" aria-hidden="true"></span>${attr(c.label)}<span class="w-masque">${c.checked ? ' (activé)' : ' (désactivé)'}</span></span>`,
  button: (c) => `<span class="w-bouton${c.primary ? ' est-principal' : c.danger ? ' est-danger' : c.ghost ? ' est-discret' : ''}">${texte(typeof c.content === 'string' ? c.content : '') || attr(c.label)}</span>`,
  dropdown: (c) => `<span class="w-bouton${c.ghost ? ' est-discret' : ''}">${attr(c.label || 'Menu')}<span class="w-signe" aria-hidden="true">▾</span></span>`,
  badge: (c) => `<span class="w-pastille est-${variante(c.variant)}">${typeof c.content === 'string' ? texte(c.content) : contenu(c)}</span>`,
  alert: (c) => `<div class="w-alerte est-${variante(c.variant ?? 'info')}">${c.title ? `<strong>${attr(c.title)}</strong> ` : ''}${contenu(c)}</div>`,
  toast: (c) => `<div class="w-alerte est-${variante(c.variant ?? 'info')}">${c.title ? `<strong>${attr(c.title)}</strong> ` : ''}${contenu(c)}${actions(c)}</div>`,
  empty: (c) => `<div class="w-cadre">${c.title ? `<strong>${attr(c.title)}</strong>` : ''}${c.content ? `<span>${contenu(c)}</span>` : ''}${actions(c)}</div>`,
  placeholder: (c) => `<div class="w-cadre">${attr(c.label ?? c.kind ?? '')}</div>`,
  avatar: (c) => `<span class="w-option"><span class="w-avatar" aria-hidden="true">${echapper(initiales(c.name))}</span>${attr(c.name)}</span>`,
  icon: () => '',
  note: () => '',
  specs: () => '',
  // Pastille d'une vue avant / après (vues-ecrans.js) : la nature du changement par une classe connue, son numéro.
  marker: (c) => {
    const nature = /\bstudio-marque-(ajout|modification|suppression|deplacement)\b/.exec(String(c.class ?? ''))?.[1];
    return nature ? `<div class="w-marque est-${nature}"><span class="w-numero" title="${attr(c.title)}">${echapper(String(c.n ?? ''))}</span>${contenu(c)}</div>` : contenu(c);
  },
  // Étiquettes « Réservé à » et « Affiché sous condition » des aperçus (studio, src/maquettes/html.js, etiqueter).
  'defar-etiquette': (c) => `<span class="w-etiquette"${c.title ? ` title="${attr(c.title)}"` : ''}>${texte(typeof c.content === 'string' ? c.content : '')}</span>`,
  'defar-conditionne': (c) => `<div class="w-conditionne">${contenu(c)}</div>`,
  kpi: (c) => `<div class="w-indicateur"><span class="w-libelle">${attr(c.label)}</span><span class="w-valeur">${attr(c.value)}</span>${c.trend ? `<span class="w-aide">${attr(c.trend)}</span>` : ''}</div>`,
  progress: (c) => {
    const max = Number(c.max ?? 100) || 100;
    const v = Math.min(max, Math.max(0, Number(c.value ?? 0) || 0));
    return `<div class="w-champ">${c.label ? `<span class="w-libelle">${attr(c.label)}</span>` : ''}<progress max="${max}" value="${v}">${v} / ${max}</progress><span class="w-aide">${echapper(`${v} sur ${max}`)}</span></div>`;
  },
  table: (c) => {
    const entetes = liste(c.columns).map((x) => echapper(x.texte));
    const lignes = (Array.isArray(c.content) ? c.content : typeof c.content === 'string' ? c.content.split('\n').filter((l) => l.trim()) : [])
      .map((l) => {
        const cs = cellules(l).map(cellule);
        return { marque: cs[0]?.marque ?? false, cellules: cs.map((x) => x.html) };
      });
    const total = c.paged && c.total !== undefined ? `<p class="w-aide">${echapper(`${c.total} au total`)}</p>` : '';
    return table(entetes, lignes, { vide: typeof c.empty === 'string' ? c.empty : 'Aucune ligne' }) + total;
  },
  list: (c) => {
    const lignes = (Array.isArray(c.content) ? c.content : typeof c.content === 'string' ? c.content.split('\n') : []).filter((l) => typeof l === 'string' && l.trim());
    return `<ul class="w-liste">${lignes.map((l) => {
      const [titre, ...reste] = cellules(l).map(cellule);
      return `<li${titre.marque ? ' class="est-choisie"' : ''}><span class="w-liste-titre">${titre.html}</span>${reste.map((x) => `<span class="w-aide">${x.html}</span>`).join('')}</li>`;
    }).join('')}</ul>`;
  },
  timeline: (c) => {
    const lignes = (Array.isArray(c.content) ? c.content : typeof c.content === 'string' ? c.content.split('\n') : []).filter((l) => typeof l === 'string' && l.trim());
    return `<ol class="w-chronologie">${lignes.map((l) => {
      const [premier, ...reste] = cellules(l).map(cellule);
      return `<li${premier.marque ? ' class="est-courante" aria-current="step"' : ''}><strong>${premier.html}</strong>${reste.map((x) => ` <span class="w-aide">${x.html}</span>`).join('')}</li>`;
    }).join('')}</ol>`;
  },
  // Fil d'Ariane d'une page : le chemin en une ligne, le dernier élément est la page.
  breadcrumb: (c) => { const l = liste(c.items); return l.length ? `<p class="w-aide">${l.map((x) => echapper(x.texte)).join(' › ')}</p>` : ''; },
  stepper: (c) => etapes(liste(c.steps).map((e) => e.texte), Number(c.current) || 1),
  tabs: (c) => {
    // Onglets sans volet (les vues d'une liste) : leur nom seul, le premier choisi.
    if (c.items !== undefined) return `<div class="w-onglets"><div class="w-onglets-tete">${liste(c.items).map((o) => `<span class="w-onglet${o.marque ? ' est-actif' : ''}"${o.marque ? ' aria-current="true"' : ''}>${echapper(o.texte)}</span>`).join('')}</div></div>`;
    const onglets = (Array.isArray(c.content) ? c.content : [c.content]).filter((n) => n && typeof n === 'object' && !Array.isArray(n) && n.tab).map((n) => n.tab);
    const actif = onglets.find((o) => o.active) ?? onglets[0];
    const tete = onglets.map((o, i) => `<span class="w-onglet${o === actif ? ' est-actif' : ''}"${o === actif ? ' aria-current="true"' : ''}${reperes ? ` data-onglet="${i}"` : ''}>${attr(o.label)}</span>`).join('');
    return `<div class="w-onglets"><div class="w-onglets-tete">${tete}</div>${volets(onglets, actif, (o) => rendreStatique(o.content))}</div>`;
  },
  tab: (c) => `<div class="w-pile">${contenu(c)}</div>`,
  wizard: (c) => {
    const pas = (Array.isArray(c.content) ? c.content : [c.content]).filter((n) => n && typeof n === 'object' && !Array.isArray(n) && n.step).map((n) => n.step);
    const courant = Math.min(pas.length, Math.max(1, Number(c.current) || 1));
    const p = pas[courant - 1];
    return `<section class="w-carte">${c.label ? `<div class="w-carte-tete"><p class="w-carte-titre">${attr(c.label)}</p></div>` : ''}${etapes(pas.map((x) => x.label ?? ''), courant, reperes)}${volets(pas, p, (x) => `${x.description ? `<p class="w-sous-titre">${attr(x.description)}</p>` : ''}${rendreStatique(x.content)}`)}${actions(c)}</section>`;
  },
  step: (c) => `<div class="w-pile">${c.label ? `<p class="w-carte-titre">${attr(c.label)}</p>` : ''}${contenu(c)}</div>`,
  accordion: (c) => `<details class="w-accordeon"${c.open ? ' open' : ''}><summary>${attr(c.title)}</summary><div class="w-pile">${contenu(c)}</div></details>`,
  // Fenêtres fermées : invisibles pour l'utilisateur tant qu'il ne les ouvre pas, donc absentes ici (comme dans wf).
  modal: (c) => (c.closed ? '' : `<section class="w-carte">${c.title ? `<div class="w-carte-tete"><p class="w-carte-titre">${attr(c.title)}</p></div>` : ''}<div class="w-pile">${contenu(c)}</div>${actions(c)}</section>`),
  drawer: (c) => (c.closed ? '' : `<section class="w-carte">${c.title ? `<div class="w-carte-tete"><p class="w-carte-titre">${attr(c.title)}</p></div>` : ''}<div class="w-pile">${contenu(c)}</div>${actions(c)}</section>`),
  // Graphique : ses valeurs en tableau (pas de dessin sans script).
  chart: (c) => {
    const series = liste(c.series).map((s) => echapper(s.texte));
    const lignes = (Array.isArray(c.content) ? c.content : typeof c.content === 'string' ? c.content.split('\n').filter((l) => l.trim()) : [])
      .map((l) => ({ cellules: cellules(l).map((x) => cellule(x).html) }));
    const n = Math.max(1, ...lignes.map((l) => l.cellules.length - 1));
    const entetes = ['Catégorie', ...(series.length ? series : Array.from({ length: n }, () => 'Valeur'))];
    return table(entetes, lignes, { vide: typeof c.empty === 'string' ? c.empty : 'Aucune donnée', legende: `${attr(c.label ?? 'Graphique')} <span class="w-aide">(graphique, valeurs en tableau)</span>` });
  },
  // Calendrier : ses éléments en tableau.
  calendar: (c) => {
    const lanes = liste(c.lanes);
    const series = liste(c.series);
    const entetes = ['Début', 'Fin', 'Libellé', ...(lanes.length ? ['Ligne'] : []), ...(series.length ? ['Série'] : [])];
    const lignes = (Array.isArray(c.content) ? c.content : typeof c.content === 'string' ? c.content.split('\n').filter((l) => l.trim()) : [])
      .map((l) => {
        const cs = cellules(l).map(cellule);
        return { marque: cs[0]?.marque ?? false, cellules: cs.slice(0, entetes.length).map((x) => x.html.replace('T', ' ')) };
      });
    return table(entetes, lignes, { vide: typeof c.empty === 'string' ? c.empty : 'Aucun élément', legende: `${attr(c.label ?? 'Calendrier')} <span class="w-aide">(calendrier${c.date ? `, au ${attr(c.date)}` : ''}, éléments en tableau)</span>` });
  },
};

/** Volets d'onglets ou d'étapes : le seul ouvert, ou tous quand la page sait les ouvrir. */
function volets(tous, ouvert, rendre) {
  return (reperes ? tous : tous.filter((x) => x === ouvert)).map((x) => {
    const html = `<div class="w-pile"${reperes ? ' data-volet' : ''}${x === ouvert ? '' : ' hidden'}>${rendre(x)}</div>`;
    return reperes && x[REPERE] ? reperer(html, x[REPERE]) : html;
  }).join('');
}

function etapes(libelles, courant, ouvrables = false) {
  return `<ol class="w-etapes">${libelles.map((l, i) => `<li class="${i + 1 < courant ? 'est-faite' : i + 1 === courant ? 'est-courante' : ''}"${i + 1 === courant ? ' aria-current="step"' : ''}${ouvrables ? ` data-onglet="${i}"` : ''}><span class="w-numero" aria-hidden="true">${i + 1}</span>${echapper(l)}</li>`).join('')}</ol>`;
}

/** Composants rendus (les autres deviennent un cadre « composant non rendu », ou leur seul contenu). */
export const COMPOSANTS_RENDUS = Object.keys(COMPOSANTS);
