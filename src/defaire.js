// Défaire un changement passé sans perdre ceux qui l'ont suivi (docs/conception-application-d-office.md, O6) : fusion à
// trois états des fichiers du modèle. `depuis` est l'état juste après le changement, `cible` l'état juste avant, `courant`
// l'état d'aujourd'hui. Ce que le changement avait touché revient à `cible` ; ce qui n'a bougé qu'ensuite reste tel quel ;
// ce que les deux ont touché est un conflit : on ne choisit pas, on refuse. Module pur.
import { isDeepStrictEqual as egal } from 'node:util';

const ABSENT = Symbol('absent');
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const texte = (x) => JSON.stringify(x);
/** Même contenu, dans le même ordre : l'ordre des clés est celui de l'affichage. */
const meme = (a, b) => a === b || (a !== ABSENT && b !== ABSENT && texte(a) === texte(b));

/** Nom d'un élément de tableau qui en porte un (attribut, étape, scénario…), ou null. */
const nomDe = (x) => { if (estObjet(x)) for (const k of ['name', 'id', 'code', 'key']) if (typeof x[k] === 'string') return `${k}=${x[k]}`; return null; };
/** Sorte d'un élément sans nom : le composant d'un écran (objet à une clé), sinon « objet ». Une valeur simple n'en a pas. */
const sorteDe = (x) => { if (!estObjet(x)) return null; const c = Object.keys(x); return c.length === 1 ? c[0] : 'objet'; };

/** Table identité → élément d'un tableau ; un élément sans nom est désigné par son contenu. */
function indexer(tableau) {
  const vus = new Map();
  return new Map(tableau.map((x) => {
    const id = nomDe(x) ?? `=${texte(x)}`;
    const n = vus.get(id) ?? 0;
    vus.set(id, n + 1);
    return [n ? `${id}@${n}` : id, x];
  }));
}

/**
 * Éléments sans nom changés des deux côtés : ils n'ont plus de contenu commun, donc on les apparie par sorte et par rang.
 * Faux si rien ne permet de dire lequel est lequel.
 */
function apparier(depuis, courant, cible) {
  const sansNom = (t) => [...t.keys()].filter((id) => id.startsWith('='));
  const partis = { cible: sansNom(depuis).filter((id) => !cible.has(id)), courant: sansNom(depuis).filter((id) => !courant.has(id)) };
  const arrives = { cible: sansNom(cible).filter((id) => !depuis.has(id)), courant: sansNom(courant).filter((id) => !depuis.has(id)) };
  const deSorte = (ids, table, s) => ids.filter((id) => sorteDe(table.get(id)) === s);
  const alias = { cible: new Map(), courant: new Map() };
  for (const id of partis.cible.filter((x) => partis.courant.includes(x))) {
    const s = sorteDe(depuis.get(id));
    if (s === null) continue;
    const [pC, pK] = [deSorte(partis.cible, depuis, s), deSorte(partis.courant, depuis, s)];
    const [aC, aK] = [deSorte(arrives.cible, cible, s), deSorte(arrives.courant, courant, s)];
    // Ajouté par le changement, puis retiré depuis : il n'y a plus rien à défaire.
    if (!aC.length && !aK.length) continue;
    if (aC.length !== pC.length || aK.length !== pK.length) return false;
    alias.cible.set(aC[pC.indexOf(id)], id);
    alias.courant.set(aK[pK.indexOf(id)], id);
  }
  const renommer = (t, a) => (a.size ? new Map([...t].map(([id, x]) => [a.get(id) ?? id, x])) : t);
  return { cible: renommer(cible, alias.cible), courant: renommer(courant, alias.courant) };
}

/** Ordre des éléments gardés : celui de `cible` si l'ordre n'a pas bougé depuis, complété par les voisins de l'autre liste. */
function ordonner(gardes, depuis, courant, cible) {
  const communs = (a, b) => a.filter((x) => b.includes(x));
  const [d, k, c] = [[...depuis.keys()], [...courant.keys()], [...cible.keys()]];
  const [base, autre] = egal(communs(d, k), communs(k, d)) ? [c, k] : [k, c];
  const ordre = base.filter((x) => gardes.has(x));
  for (const [i, x] of autre.entries()) {
    if (!gardes.has(x) || ordre.includes(x)) continue;
    const avant = autre.slice(0, i).reverse().find((y) => ordre.includes(y));
    ordre.splice(avant === undefined ? 0 : ordre.indexOf(avant) + 1, 0, x);
  }
  return ordre;
}

function fusionner(depuis, courant, cible, chemin, conflits) {
  if (meme(depuis, cible)) return courant;
  if (meme(courant, depuis) || meme(courant, cible)) return cible;
  // Ajouté par le changement, puis retiré depuis.
  if (courant === ABSENT && cible === ABSENT) return ABSENT;
  const tableau = [depuis, courant, cible].every(Array.isArray);
  if (!tableau && ![depuis, courant, cible].every(estObjet)) { conflits.push(chemin); return courant; }
  let tables = { depuis: tableau ? indexer(depuis) : new Map(Object.entries(depuis)), courant: tableau ? indexer(courant) : new Map(Object.entries(courant)), cible: tableau ? indexer(cible) : new Map(Object.entries(cible)) };
  if (tableau) {
    const a = apparier(tables.depuis, tables.courant, tables.cible);
    if (!a) { conflits.push(chemin); return courant; }
    tables = { ...tables, ...a };
  }
  const lire = (t, id) => (t.has(id) ? t.get(id) : ABSENT);
  const gardes = new Map();
  for (const id of new Set([...tables.depuis.keys(), ...tables.courant.keys(), ...tables.cible.keys()])) {
    const x = fusionner(lire(tables.depuis, id), lire(tables.courant, id), lire(tables.cible, id), tableau ? chemin : [...chemin, id], conflits);
    if (x !== ABSENT) gardes.set(id, x);
  }
  const ordre = ordonner(gardes, tables.depuis, tables.courant, tables.cible);
  return tableau ? ordre.map((id) => gardes.get(id)) : Object.fromEntries(ordre.map((id) => [id, gardes.get(id)]));
}

/**
 * Fichiers et ressources du modèle courant sans le changement qui mène de `cible` à `depuis`.
 * Rend { fichiers, ressources, conflits: [{ fichier, chemin }] } (chemin : pointeur JSON, arrêté au premier tableau).
 */
export function defaireChangement(depuis, courant, cible) {
  const conflits = [];
  const table = (nom, comparer) => {
    const [d, k, c] = [depuis, courant, cible].map((e) => e[nom] ?? new Map());
    const rendu = new Map();
    for (const f of new Set([...k.keys(), ...d.keys(), ...c.keys()])) {
      const x = comparer(d.has(f) ? d.get(f) : ABSENT, k.has(f) ? k.get(f) : ABSENT, c.has(f) ? c.get(f) : ABSENT, f);
      if (x !== ABSENT) rendu.set(f, x);
    }
    return rendu;
  };
  const fichiers = table('fichiers', (d, k, c, f) => {
    const ici = [];
    const x = fusionner(d, k, c, [], ici);
    conflits.push(...ici.map((p) => ({ fichier: f, chemin: p.map((m) => `/${String(m).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('') })));
    return x;
  });
  // Une ressource est un bloc d'octets : elle revient entière, ou pas du tout.
  const ressources = table('ressources', (d, k, c, f) => {
    const e = (x) => (x === ABSENT ? null : x.empreinte);
    if (e(d) === e(c)) return k;
    if (e(k) === e(d) || e(k) === e(c)) return c;
    conflits.push({ fichier: f, chemin: '' });
    return k;
  });
  return { fichiers, ressources, conflits };
}
