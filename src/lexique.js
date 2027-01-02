// Dire les expressions d'un espace en français sans le résoudre : les libellés des membres, des codes, des règles et des
// paramètres, lus dans ses fichiers et dans le catalogue. Partagé par la comparaison, les changements sensibles et les
// phrases d'une action.
import { libelles } from './lieux.js';
import { lireExpression, REPLI_EXPRESSION } from './maquettes/lecture.js';
import { lecteurAvecCatalogue } from './phrases-cloisonnement.js';
import { libelleParDefaut } from './resolution.js';

const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const objet = (x) => (estObjet(x) ? x : {});
const liste = (x) => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x]);

/** Modèle résolu réduit à ce que demande lireExpression : libellés des membres, des codes, des règles et des paramètres. */
export function lexique(lire, modules) {
  const modele = { entities: {}, enums: {}, rules: {}, settings: {} };
  const q = (m, n) => (typeof n !== 'string' || n.includes(':') ? n : `${m}:${n}`);
  for (const m of modules) {
    const d = objet(lire(`modules/${m}/domain.json`));
    for (const [n, e] of Object.entries(objet(d.entities))) {
      const members = {};
      for (const [a, x] of Object.entries(objet(e?.attributes))) members[a] = { kind: 'attribute', type: x?.type, label: x?.label ?? libelleParDefaut(a), ...(x?.enum ? { enum: q(m, x.enum) } : {}) };
      for (const [r, x] of Object.entries(objet(e?.relations))) members[r] = { kind: 'relation', label: x?.label ?? libelleParDefaut(r), target: q(m, x?.target) };
      modele.entities[`${m}:${n}`] = { name: n, label: e?.label, members };
    }
    for (const [n, x] of Object.entries(objet(d.enums))) modele.enums[`${m}:${n}`] = x;
    for (const [n, x] of Object.entries(objet(lire(`modules/${m}/settings.json`)?.settings))) modele.settings[`${m}:${n}`] = x;
    for (const f of liste(lire(`modules/${m}/module.json`)?.features)) {
      for (const [n, x] of Object.entries(objet(lire(`modules/${m}/features/${f}/rules.json`)?.rules))) modele.rules[`${m}:${n}`] = x;
    }
  }
  return modele;
}

/** Ce qu'il faut pour dire un espace en phrases, préparé à la demande et gardé le temps d'un relevé. */
export function lecteur(espace) {
  let modele = null;
  const lire = lecteurAvecCatalogue(espace);
  const q = (m, e) => (e && !e.includes(':') ? `${m}:${e}` : e);
  const modules = () => {
    const m = new Set([...espace.fichiers.keys()].map((f) => /^modules\/([^/]+)\//.exec(f)?.[1]).filter(Boolean));
    for (const { name } of liste(lire('app.json')?.modules?.catalog).filter(estObjet)) m.add(name);
    for (const n of [...m]) for (const d of liste(lire(`modules/${n}/module.json`)?.dependencies)) m.add(estObjet(d) ? d.name : d);
    return m;
  };
  return {
    espace, lire, L: libelles(lire),
    /** `fiches` : dans une action, { depart, trouvees: { nom: objet } }, objets qualifiés ou du module. */
    dire: (expr, module, entite = null, fiches = null) => lireExpression(expr, { modele: (modele ??= lexique(lire, modules())), entite: q(module, entite), module, repli: REPLI_EXPRESSION,
      ...(fiches ? { fiches: { depart: q(module, fiches.depart), trouvees: Object.fromEntries(Object.entries(fiches.trouvees).map(([n, e]) => [n, q(module, e)])) } } : {}) }),
  };
}
