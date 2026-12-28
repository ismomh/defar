// Studio, client : mettre des blocs et des champs côte à côte sur un écran (docs/studio.md, « L'atelier d'un écran »).
// Fonctions pures, sans page ni réseau, comme plan-ecran.js : elles lisent les composants d'une fiche et rendent les
// opérations ordinaires (ajouterComposant, deplacerComposant, retirerComposant, modifierComposant) qui donnent
// l'agencement voulu, avec le pointeur final du composant posé. Le modèle ne connaît pas de « largeur » : un champ d'une
// demi-largeur est dans une rangée de deux colonnes (`columns`), un champ de toute la largeur est hors d'elle.
import { natureDe, placer, recoit, typeDe } from './plan-ecran.js';

export const LARGEURS = { toute: 1, moitie: 2, tiers: 3, quart: 4 };
const NOMS = Object.fromEntries(Object.entries(LARGEURS).map(([k, v]) => [v, k]));
/** Se placent parmi les leurs seulement : plan-ecran.js sait déjà le faire. */
const RANGES = new Set(['bouton', 'onglet', 'etape']);
const COLONNES_MAX = 3;

/** Écran en mémoire : chaque geste y est fait et noté, si bien que les pointeurs suivent les gestes précédents. */
function ouvrir({ module, nom, composants }) {
  const racine = { listes: { content: [] } };
  const parPointeur = new Map([['', racine]]);
  const operations = [];
  const base = { module, ecran: nom };
  for (const c of composants) {
    const s = c.pointeur.split('/').slice(1);
    const slot = s.at(-3) === 'slots' ? s.at(-2) : null;
    const parent = parPointeur.get(s.length === 2 ? '' : `/${s.slice(0, slot ? -4 : -3).join('/')}`);
    const cle = slot ? `slots/${slot}` : 'content';
    const n = { attendu: c.attendu, type: typeDe(c), nature: natureDe(c), parent, cle, listes: {} };
    // Une place que la fiche ne montre pas (un texte libre) compte quand même parmi ses voisins.
    const l = (parent.listes[cle] ??= []);
    if (!l.length) for (let i = 0; i < c.freres; i += 1) l.push({ opaque: true, parent, cle, listes: {} });
    l[Number(s.at(-1))] = n;
    parPointeur.set(c.pointeur, n);
  }
  const voisins = (n) => n.parent.listes[n.cle];
  const pointeur = (n) => (n === racine ? '' : `${n.parent === racine ? '' : `${pointeur(n.parent)}/${n.parent.type}`}/${n.cle}/${voisins(n).indexOf(n)}`);
  const vers = (parent, cle) => ({ ...(parent === racine ? {} : { parent: pointeur(parent), parentAttendu: parent.attendu }), ...(cle === 'content' ? {} : { slot: cle.slice(6) }) });
  const poser = (n, parent, cle, position) => { Object.assign(n, { parent, cle }); (parent.listes[cle] ??= []).splice(position, 0, n); };
  return {
    racine, operations, voisins, pointeur,
    trouver: (p) => parPointeur.get(p) ?? null,
    /** `position` : rang une fois le composant retiré de sa place. */
    deplacer(n, parent, cle, position) {
      const l = voisins(n);
      const i = l.indexOf(n);
      if (n.parent === parent && n.cle === cle && i === position) return;
      operations.push({ op: 'deplacerComposant', ...base, composant: pointeur(n), attendu: n.attendu, ...vers(parent, cle), position });
      l.splice(i, 1);
      poser(n, parent, cle, position);
    },
    ajouter(noeud, parent, cle, position) {
      const [type] = Object.keys(noeud);
      const { content, slots, ...p } = noeud[type];
      const n = { attendu: { [type]: Array.isArray(content) || content === undefined ? p : { ...p, content } }, type, nature: natureDe({ attendu: noeud }), listes: { content: [] } };
      operations.push({ op: 'ajouterComposant', ...base, composant: noeud, ...vers(parent, cle), position });
      poser(n, parent, cle, position);
      return n;
    },
    retirer(n) {
      operations.push({ op: 'retirerComposant', ...base, composant: pointeur(n), attendu: n.attendu });
      voisins(n).splice(voisins(n).indexOf(n), 1);
    },
    regler(n, cols) {
      if (n.attendu.columns.cols === cols) return;
      operations.push({ op: 'modifierComposant', ...base, composant: pointeur(n), attendu: n.attendu, changements: { cols } });
      n.attendu = { columns: { ...n.attendu.columns, cols } };
    },
  };
}

const grilleDe = (n) => (n.parent.type === 'columns' && n.cle === 'content' ? n.parent : null);
/** Colonnes d'une rangée ; sans nombre écrit, ses composants se partagent la largeur. */
const colonnesDe = (g) => Number(g.attendu.columns.cols) || Math.max(1, Math.min(4, (g.listes.content ?? []).length));
const estChamp = (n) => n.nature === 'champ';

/** Pose un composant neuf (`x.noeud`) ou déjà là (`x.n`) à un rang ; rend le composant. */
function mettre(a, x, parent, cle, position) {
  if (x.n) { a.deplacer(x.n, parent, cle, position); return x.n; }
  x.n = a.ajouter(x.noeud, parent, cle, position);
  return x.n;
}
/** Rang à côté d'un voisin, une fois `x` retiré. */
const rangPres = (a, t, x, apres) => a.voisins(t).filter((y) => y !== x.n).indexOf(t) + (apres ? 1 : 0);

/** Coupe une rangée avant son k-ième composant : la suite part dans une rangée neuve, juste après. */
function couper(a, g, k, sauf = null) {
  const suite = g.listes.content.filter((y) => y !== sauf).slice(k);
  if (!suite.length) return;
  const neuve = a.ajouter({ columns: { cols: colonnesDe(g), content: [] } }, g.parent, g.cle, a.voisins(g).indexOf(g) + 1);
  suite.forEach((n, i) => a.deplacer(n, neuve, 'content', i));
}
/** Une rangée qui a perdu un bloc : vide, elle part ; ses blocs reprennent la place libérée. Une rangée de champs garde ses colonnes. */
function resserrer(a, g, perdu) {
  if (!g || !a.voisins(g).includes(g)) return;
  const dedans = g.listes.content;
  if (!dedans.length) { a.retirer(g); return; }
  if (!perdu || g.type === 'row' || dedans.some(estChamp) || dedans.length >= colonnesDe(g)) return;
  if (dedans.length > 1) { a.regler(g, dedans.length); return; }
  a.deplacer(dedans[0], g.parent, g.cle, a.voisins(g).indexOf(g));
  a.retirer(g);
}

function aCote(a, x, t, droite) {
  const g = grilleDe(t);
  if (t.parent.type === 'row') { mettre(a, x, t.parent, t.cle, rangPres(a, t, x, droite)); return; }
  if (!g) {
    const paire = a.ajouter({ columns: { cols: 2, content: [] } }, t.parent, t.cle, a.voisins(t).indexOf(t));
    a.deplacer(t, paire, 'content', 0);
    mettre(a, x, paire, 'content', droite ? 1 : 0);
    return;
  }
  const n = colonnesDe(g);
  const dedans = g.listes.content.filter((y) => y !== x.n);
  const i = dedans.indexOf(t);
  const place = i % n;
  if (place < n - 1) { mettre(a, x, g, 'content', i + (droite ? 1 : 0)); return; }
  if (dedans.length === n && n < COLONNES_MAX) {
    mettre(a, x, g, 'content', i + (droite ? 1 : 0));
    a.regler(g, n + 1);
    return;
  }
  // La rangée est pleine : les deux forment la leur, et les autres se suivent avant et après.
  const debut = i - place;
  if (debut > 0) couper(a, g, debut, x.n);
  const suite = t.parent;
  const paire = a.ajouter({ columns: { cols: 2, content: [] } }, suite.parent, suite.cle, a.voisins(suite).indexOf(suite));
  a.deplacer(t, paire, 'content', 0);
  mettre(a, x, paire, 'content', droite ? 1 : 0);
  if (!suite.listes.content.length) a.retirer(suite);
}

function auDessusOuDessous(a, x, t, apres) {
  const g = grilleDe(t);
  const flotte = estChamp(x) || (g && x.type === t.type && t.type === 'kpi');
  if (g && !flotte) {
    // Un bloc prend toute la largeur, sous (ou sur) la rangée de celui qu'on vise.
    const dedans = g.listes.content.filter((y) => y !== x.n);
    const n = colonnesDe(g);
    const k = (Math.floor(dedans.indexOf(t) / n) + (apres ? 1 : 0)) * n;
    if (k > 0 && k < dedans.length) couper(a, g, k, x.n);
    mettre(a, x, g.parent, g.cle, rangPres(a, g, x, k > 0));
    return;
  }
  mettre(a, x, t.parent, t.cle, rangPres(a, t, x, apres));
}

function dansLeBloc(a, x, bloc) {
  const dernier = (l) => {
    for (const n of [...(l ?? [])].reverse()) {
      if (n === x.n) continue;
      if (estChamp(n)) return n;
      if (['columns', 'row', 'col', 'stack', 'form'].includes(n.type)) { const d = dernier(n.listes.content); if (d) return d; }
    }
    return null;
  };
  const champ = estChamp(x) && bloc !== a.racine ? dernier(bloc.listes.content) : null;
  if (champ) mettre(a, x, champ.parent, champ.cle, rangPres(a, champ, x, true));
  else mettre(a, x, bloc, 'content', (bloc.listes.content ?? []).filter((y) => y !== x.n).length);
}

const contient = (haut, n) => { for (let y = n; y; y = y.parent) if (y === haut) return true; return false; };

/**
 * Pose un composant sur l'écran. `source` : le pointeur de celui qu'on déplace, ou { noeud } pour un nouveau ; `cible` :
 * le pointeur de celui qu'on vise (« » : l'écran) ; `cote` : « avant », « apres », « gauche », « droite » ou « dedans ».
 * Rend { operations, choisir }, { surPlace: true } ou { refus }.
 */
export function agencer(fiche, source, cible, cote) {
  const { composants } = fiche;
  const neuf = typeof source === 'object';
  const nature = natureDe(neuf ? { attendu: source.noeud } : composants.find((c) => c.pointeur === source));
  if (!neuf && !composants.some((c) => c.pointeur === source)) return { refus: 'ce composant a changé de place : relisez l\'écran' };
  if (cible && !composants.some((c) => c.pointeur === cible)) return { refus: 'l\'endroit visé a changé : relisez l\'écran' };
  if (!neuf && RANGES.has(nature)) {
    const p = placer(composants, source, cible, { gauche: 'avant', droite: 'apres', dedans: 'fin' }[cote] ?? cote);
    if (p.refus || p.surPlace) return p;
    const de = (x) => composants.find((c) => c.pointeur === x)?.attendu;
    return { operations: [{ op: 'deplacerComposant', module: fiche.module, ecran: fiche.nom, composant: source, attendu: de(source), ...(p.parent ? { parent: p.parent, parentAttendu: de(p.parent) } : {}), ...(p.slot ? { slot: p.slot } : {}), position: p.position }], choisir: p.pointeur };
  }
  const a = ouvrir(fiche);
  const x = neuf ? { noeud: source.noeud, nature, type: Object.keys(source.noeud)[0] } : { n: a.trouver(source), nature, type: a.trouver(source).type };
  let t = a.trouver(cible);
  if (x.n === t) return { surPlace: true };
  if (x.n && contient(x.n, t)) return { refus: 'un bloc ne se range pas dans lui-même' };
  const depart = x.n && (x.n.parent.type === 'row' ? x.n.parent : grilleDe(x.n));
  if (cote === 'dedans') {
    if (cible && !recoit({ attendu: t.attendu })) return { refus: 'rien ne se range dans ce composant' };
    if (nature === 'section' && t.nature === 'section') return { refus: 'une section ne se range pas dans une autre' };
    dansLeBloc(a, x, t);
  } else {
    if (nature === 'champ' && t.nature !== 'champ') return { refus: 'un champ se pose près d\'un autre, ou dans une section' };
    if (nature !== 'champ' && ['champ', 'bouton'].includes(t.nature)) return { refus: 'un bloc se pose près d\'un autre bloc' };
    // Une section se place à côté de la section visée, jamais dedans ; un bloc, à côté du groupe d'onglets ou d'étapes entier.
    if (nature === 'section') for (let y = t.parent; y && y !== a.racine; y = y.parent) if (y.nature === 'section') t = y;
    if (t.nature === 'onglet' || t.nature === 'etape') t = t.parent;
    if (x.n && contient(x.n, t)) return { surPlace: true };
    const entete = t.type === 'heading';
    if (t.parent.type === 'row' && (cote === 'avant' || cote === 'apres')) t = t.parent;
    if (entete || cote === 'avant' || cote === 'apres') auDessusOuDessous(a, x, t, entete || cote === 'apres');
    else aCote(a, x, t, cote === 'droite');
  }
  resserrer(a, depart, x.n?.parent !== depart);
  return a.operations.length ? { operations: a.operations, choisir: a.pointeur(x.n) } : { surPlace: true };
}

/** Part de la largeur que prend un composant (« toute », « moitie », « tiers », « quart »), ou null si elle ne se règle pas. */
export function largeurDe(composants, pointeur) {
  const c = composants.find((x) => x.pointeur === pointeur);
  if (!c || RANGES.has(natureDe(c)) || typeDe(c) === 'heading' || /\/(row\/content|slots\/[^/]+)\/\d+$/.test(pointeur)) return null;
  const m = /^(.*)\/columns\/content\/\d+$/.exec(pointeur);
  if (!m) return 'toute';
  const g = composants.find((x) => x.pointeur === m[1]);
  return NOMS[Number(g?.attendu.columns.cols) || Math.max(1, Math.min(4, c.freres))] ?? null;
}

/** Donne à un composant toute la largeur, la moitié ou un tiers. Même réponse qu'`agencer`. */
export function elargir(fiche, pointeur, largeur) {
  const actuelle = largeurDe(fiche.composants, pointeur);
  const cols = LARGEURS[largeur];
  if (!actuelle || !cols) return { refus: 'la largeur de ce composant ne se règle pas ici' };
  if (actuelle === largeur) return { surPlace: true };
  const a = ouvrir(fiche);
  const n = a.trouver(pointeur);
  const g = grilleDe(n);
  const fin = () => ({ operations: a.operations, choisir: a.pointeur(n) });
  if (g && g.listes.content.length === 1 && cols > 1) { a.regler(g, cols); return fin(); }
  if (g) {
    const i = g.listes.content.indexOf(n);
    if (i > 0 && i < g.listes.content.length - 1) couper(a, g, i + 1);
    a.deplacer(n, g.parent, g.cle, a.voisins(g).indexOf(g) + (i > 0 ? 1 : 0));
    resserrer(a, g, true);
  }
  if (cols === 1) return fin();
  // À côté d'un voisin de la même largeur s'il lui reste de la place, sinon dans une rangée à lui.
  const l = a.voisins(n);
  const k = l.indexOf(n);
  const libre = (v) => v?.type === 'columns' && colonnesDe(v) === cols && v.listes.content.length % cols !== 0 && v.listes.content.every((y) => estChamp(y) === estChamp(n));
  if (libre(l[k - 1])) a.deplacer(n, l[k - 1], 'content', l[k - 1].listes.content.length);
  else if (libre(l[k + 1])) a.deplacer(n, l[k + 1], 'content', 0);
  else a.deplacer(n, a.ajouter({ columns: { cols, content: [] } }, n.parent, n.cle, k), 'content', 0);
  return fin();
}

/** Champs d'un bloc et leurs rangées, quand ils se suivent et qu'il n'y a rien d'autre dans leurs rangées ; sinon null. */
function champsSuivis(bloc) {
  const l = bloc.listes.content ?? [];
  const bon = (n) => estChamp(n) || (n.type === 'columns' && n.listes.content?.length > 0 && n.listes.content.every(estChamp));
  const premier = l.findIndex(bon);
  if (premier < 0) return null;
  const dernier = l.findLastIndex(bon);
  const suite = l.slice(premier, dernier + 1);
  return suite.every(bon) ? suite : null;
}
/** Vrai si les champs d'un bloc sont sur des rangées de largeurs différentes, qu'on peut remettre d'accord. */
export function champsMelanges(fiche, pointeur) {
  const s = champsSuivis(ouvrir(fiche).trouver(pointeur) ?? { listes: {} });
  return Boolean(s && s.length > 1 && s.some((n) => n.type === 'columns'));
}
/** Remet tous les champs d'un bloc dans une seule rangée de `cols` colonnes, dans leur ordre. */
export function rangerLesChamps(fiche, pointeur, cols) {
  const a = ouvrir(fiche);
  const bloc = a.trouver(pointeur);
  const suite = bloc && champsSuivis(bloc);
  if (!suite) return { refus: 'la mise en page de ce bloc a changé : relisez-la, puis recommencez' };
  const champs = suite.flatMap((n) => (n.type === 'columns' ? [...n.listes.content] : [n]));
  const grilles = suite.filter((n) => n.type === 'columns');
  const g = grilles[0] ?? a.ajouter({ columns: { cols, content: [] } }, bloc, 'content', bloc.listes.content.indexOf(suite[0]));
  a.regler(g, cols);
  champs.forEach((n, i) => a.deplacer(n, g, 'content', i));
  for (const x of grilles.slice(1)) a.retirer(x);
  return { operations: a.operations, choisir: a.pointeur(bloc) };
}
