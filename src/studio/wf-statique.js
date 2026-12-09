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
import { arobaseDeLien, decouperListe, echapper } from '../maquettes/html.js';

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
  return rendu ? rendu(corps) : inconnu(nom, corps);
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
  card: (c) => `<section class="w-carte">${c.title || c.subtitle || c.slots?.actions ? `<div class="w-carte-tete"><div>${c.title ? `<p class="w-carte-titre">${attr(c.title)}</p>` : ''}${c.subtitle ? `<p class="w-sous-titre">${attr(c.subtitle)}</p>` : ''}</div>${actions(c)}</div>` : ''}<div class="w-pile">${contenu(c)}</div></section>`,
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
  toast: (c) => `<div class="w-alerte est-${variante(c.variant ?? 'info')}">${c.title ? `<strong>${attr(c.title)}</strong> ` : ''}${contenu(c)}</div>`,
  empty: (c) => `<div class="w-cadre">${c.title ? `<strong>${attr(c.title)}</strong>` : ''}${c.content ? `<span>${contenu(c)}</span>` : ''}</div>`,
  placeholder: (c) => `<div class="w-cadre">${attr(c.label ?? c.kind ?? '')}</div>`,
  avatar: (c) => `<span class="w-option"><span class="w-avatar" aria-hidden="true">${echapper(initiales(c.name))}</span>${attr(c.name)}</span>`,
  icon: () => '',
  note: () => '',
  specs: () => '',
  marker: (c) => contenu(c),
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
  stepper: (c) => etapes(liste(c.steps).map((e) => e.texte), Number(c.current) || 1),
  tabs: (c) => {
    const onglets = (Array.isArray(c.content) ? c.content : [c.content]).filter((n) => n && typeof n === 'object' && !Array.isArray(n) && n.tab).map((n) => n.tab);
    const actif = onglets.find((o) => o.active) ?? onglets[0];
    return `<div class="w-onglets"><div class="w-onglets-tete">${onglets.map((o) => `<span class="w-onglet${o === actif ? ' est-actif' : ''}"${o === actif ? ' aria-current="true"' : ''}>${attr(o.label)}</span>`).join('')}</div>${actif ? `<div class="w-pile">${rendreStatique(actif.content)}</div>` : ''}</div>`;
  },
  tab: (c) => `<div class="w-pile">${contenu(c)}</div>`,
  wizard: (c) => {
    const pas = (Array.isArray(c.content) ? c.content : [c.content]).filter((n) => n && typeof n === 'object' && !Array.isArray(n) && n.step).map((n) => n.step);
    const courant = Math.min(pas.length, Math.max(1, Number(c.current) || 1));
    const p = pas[courant - 1];
    return `<section class="w-carte">${c.label ? `<div class="w-carte-tete"><p class="w-carte-titre">${attr(c.label)}</p></div>` : ''}${etapes(pas.map((x) => x.label ?? ''), courant)}${p ? `<div class="w-pile">${p.description ? `<p class="w-sous-titre">${attr(p.description)}</p>` : ''}${rendreStatique(p.content)}</div>` : ''}${actions(c)}</section>`;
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

function etapes(libelles, courant) {
  return `<ol class="w-etapes">${libelles.map((l, i) => `<li class="${i + 1 < courant ? 'est-faite' : i + 1 === courant ? 'est-courante' : ''}"${i + 1 === courant ? ' aria-current="step"' : ''}><span class="w-numero" aria-hidden="true">${i + 1}</span>${echapper(l)}</li>`).join('')}</ol>`;
}

/** Composants rendus (les autres deviennent un cadre « composant non rendu », ou leur seul contenu). */
export const COMPOSANTS_RENDUS = Object.keys(COMPOSANTS);

/** Feuille de style du rendu statique : jetons --atelier-* seulement. */
export const CSS_WF_STATIQUE = `
.w-ecran { display: flex; flex-direction: column; gap: var(--atelier-space-3); padding: var(--atelier-space-4); background: var(--atelier-bg); border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-xl); overflow-x: auto; }
.w-pile { display: flex; flex-direction: column; gap: var(--atelier-space-3); min-width: 0; }
.w-rangee { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--atelier-space-3); }
.w-rangee > * { flex: 1 1 var(--atelier-size-sidebar); min-width: 0; }
.w-rangee > .w-bouton, .w-rangee > .w-pastille, .w-rangee > .w-texte { flex: 0 1 auto; }
.w-colonnes { display: grid; grid-template-columns: repeat(auto-fit, minmax(var(--atelier-size-sidebar), 1fr)); gap: var(--atelier-space-3); }
.w-titre { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: var(--atelier-space-2); }
.w-titre-texte, .w-carte-titre { margin: 0; font: var(--atelier-heading); color: var(--atelier-ink); }
.w-carte-titre { font: var(--atelier-body-strong); font-weight: 600; }
.w-sous-titre { margin: 0; font: var(--atelier-caption); color: var(--atelier-ink-secondary); }
.w-actions { display: flex; flex-wrap: wrap; gap: var(--atelier-space-2); align-items: center; }
.w-carte { display: flex; flex-direction: column; gap: var(--atelier-space-3); padding: var(--atelier-space-3) var(--atelier-space-4); border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-xl); background: var(--atelier-bg); }
.w-carte-tete { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--atelier-space-2); }
.w-champ { display: flex; flex-direction: column; gap: var(--atelier-space-1); min-width: 0; }
.w-libelle { font: var(--atelier-label); color: var(--atelier-ink-tertiary); }
.w-requis { color: var(--atelier-removed); }
.w-controle { display: flex; justify-content: space-between; gap: var(--atelier-space-2); min-height: var(--atelier-size-control); box-sizing: border-box; padding: var(--atelier-space-1) var(--atelier-space-3); align-items: center; border: 1px solid var(--atelier-control-border); border-radius: var(--atelier-radius-md); background: var(--atelier-bg); color: var(--atelier-ink); overflow-wrap: anywhere; }
.w-controle.w-zone { align-items: flex-start; min-height: var(--atelier-space-7); white-space: pre-wrap; }
.w-controle.est-lecture { background: var(--atelier-surface-muted); }
.w-indication, .w-aide, .w-legende .w-aide { color: var(--atelier-ink-secondary); font: var(--atelier-caption); }
.w-signe { color: var(--atelier-ink-secondary); }
.w-options { display: flex; flex-direction: column; gap: var(--atelier-space-1); }
.w-options.est-en-ligne { flex-direction: row; flex-wrap: wrap; gap: var(--atelier-space-3); }
.w-option { display: inline-flex; align-items: center; gap: var(--atelier-space-2); }
.w-rond, .w-case, .w-interrupteur { display: inline-block; flex: none; width: var(--atelier-space-4); height: var(--atelier-space-4); box-sizing: border-box; border: 1px solid var(--atelier-control-border); background: var(--atelier-bg); }
.w-rond { border-radius: var(--atelier-radius-pill); }
.w-case { border-radius: var(--atelier-radius-sm); }
.w-interrupteur { width: var(--atelier-space-6); border-radius: var(--atelier-radius-pill); }
.w-rond.est-coche { border: var(--atelier-space-1) solid var(--atelier-accent); }
.w-case.est-coche, .w-interrupteur.est-coche { background: var(--atelier-accent); border-color: var(--atelier-accent); }
.w-bouton { display: inline-flex; align-items: center; gap: var(--atelier-space-1); min-height: var(--atelier-size-control); box-sizing: border-box; padding: var(--atelier-space-1) var(--atelier-space-3); border: 1px solid var(--atelier-control-border); border-radius: var(--atelier-radius-md); font: var(--atelier-body-strong); color: var(--atelier-ink); background: var(--atelier-bg); white-space: nowrap; }
.w-bouton.est-principal { background: var(--atelier-accent); border-color: var(--atelier-accent); color: var(--atelier-on-accent); }
.w-bouton.est-danger { color: var(--atelier-removed); }
.w-bouton.est-discret { border-color: transparent; }
.w-etiquette { display: block; margin-bottom: var(--atelier-space-1); font: var(--atelier-label); color: var(--atelier-ink-secondary); }
.w-conditionne { display: flex; flex-direction: column; padding-left: var(--atelier-space-2); border-left: 2px dashed var(--atelier-control-border); }
.w-pastille { display: inline-block; padding: 0 var(--atelier-space-2); border-radius: var(--atelier-radius-pill); font: var(--atelier-label); background: var(--atelier-surface-control); color: var(--atelier-ink-tertiary); }
.w-pastille.est-success { background: var(--atelier-added-soft); color: var(--atelier-added); }
.w-pastille.est-warning { background: var(--atelier-changed-soft); color: var(--atelier-changed-ink); }
.w-pastille.est-error { background: var(--atelier-surface-control); color: var(--atelier-removed); }
.w-pastille.est-info { background: var(--atelier-accent-soft); color: var(--atelier-accent-ink); }
.w-alerte { padding: var(--atelier-space-2) var(--atelier-space-3); border-radius: var(--atelier-radius-lg); background: var(--atelier-surface-muted); color: var(--atelier-ink); }
.w-alerte.est-success { background: var(--atelier-added-soft); }
.w-alerte.est-warning { background: var(--atelier-changed-soft); color: var(--atelier-changed-ink); }
.w-alerte.est-info { background: var(--atelier-accent-soft); }
.w-cadre { display: flex; flex-direction: column; gap: var(--atelier-space-1); align-items: center; justify-content: center; min-height: var(--atelier-space-7); padding: var(--atelier-space-3); border: 1px dashed var(--atelier-control-border); border-radius: var(--atelier-radius-lg); color: var(--atelier-ink-secondary); text-align: center; }
.w-avatar { display: inline-flex; align-items: center; justify-content: center; width: var(--atelier-size-control); height: var(--atelier-size-control); border-radius: var(--atelier-radius-pill); background: var(--atelier-surface-control); font: var(--atelier-label); }
.w-indicateur { display: flex; flex-direction: column; gap: var(--atelier-space-1); padding: var(--atelier-space-3); border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-xl); }
.w-valeur { font: var(--atelier-figure); letter-spacing: var(--atelier-figure-tracking); }
.w-table { overflow-x: auto; }
.w-table table { width: 100%; border-collapse: collapse; font: var(--atelier-body); }
.w-table th { text-align: left; font: var(--atelier-caption); font-weight: 500; color: var(--atelier-ink-secondary); padding: var(--atelier-space-1) var(--atelier-space-2); border-bottom: 1px solid var(--atelier-hairline); }
.w-table td { padding: var(--atelier-space-2); border-bottom: 1px solid var(--atelier-hairline-soft); vertical-align: top; }
.w-table tr.est-choisie td { background: var(--atelier-accent-soft); }
.w-table .w-vide { color: var(--atelier-ink-secondary); text-align: center; }
.w-legende { margin: 0 0 var(--atelier-space-1); font: var(--atelier-body-strong); }
.w-liste { list-style: none; margin: 0; padding: 0; border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-lg); }
.w-liste li { display: flex; flex-wrap: wrap; gap: var(--atelier-space-1) var(--atelier-space-3); padding: var(--atelier-space-2) var(--atelier-space-3); border-bottom: 1px solid var(--atelier-hairline-soft); }
.w-liste li:last-child { border-bottom: 0; }
.w-liste li.est-choisie { background: var(--atelier-accent-soft); }
.w-liste-titre { font: var(--atelier-body-strong); flex: 1 1 auto; }
.w-chronologie, .w-etapes { margin: 0; padding: 0; list-style: none; display: flex; gap: var(--atelier-space-2); }
.w-chronologie { flex-direction: column; border-left: 1px solid var(--atelier-hairline); padding-left: var(--atelier-space-3); }
.w-chronologie li.est-courante strong { color: var(--atelier-accent-ink); }
.w-etapes { flex-wrap: wrap; }
.w-etapes li { display: inline-flex; align-items: center; gap: var(--atelier-space-1); color: var(--atelier-ink-secondary); }
.w-etapes li.est-courante { color: var(--atelier-ink); font: var(--atelier-body-strong); }
.w-numero { display: inline-flex; align-items: center; justify-content: center; width: var(--atelier-space-5); height: var(--atelier-space-5); border-radius: var(--atelier-radius-pill); border: 1px solid var(--atelier-control-border); font: var(--atelier-label); }
.w-etapes li.est-faite .w-numero { background: var(--atelier-added-soft); border-color: var(--atelier-added); color: var(--atelier-added); }
.w-etapes li.est-courante .w-numero { background: var(--atelier-accent); border-color: var(--atelier-accent); color: var(--atelier-on-accent); }
.w-onglets { display: flex; flex-direction: column; gap: var(--atelier-space-3); }
.w-onglets-tete { display: flex; flex-wrap: wrap; gap: var(--atelier-space-1); border-bottom: 1px solid var(--atelier-hairline); }
.w-onglet { padding: var(--atelier-space-1) var(--atelier-space-3); color: var(--atelier-ink-secondary); }
.w-onglet.est-actif { color: var(--atelier-ink); font: var(--atelier-body-strong); border-bottom: 2px solid var(--atelier-accent); }
.w-accordeon { border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-lg); padding: var(--atelier-space-2) var(--atelier-space-3); }
.w-accordeon summary { font: var(--atelier-body-strong); cursor: pointer; }
.w-accordeon[open] summary { margin-bottom: var(--atelier-space-2); }
.w-masque { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
progress { width: 100%; accent-color: var(--atelier-accent); }
`;
