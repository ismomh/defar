// Changements sensibles (maquette UX-C, docs/studio.md, « Revue sensible et scénarios ») : ce qu'une modification du
// modèle change à ce que des personnes voient, peuvent faire ou doivent respecter. La liste est fermée, pour que
// l'analyste sache à quoi s'attendre : la portée d'un rôle, ses droits, une condition ou un délai, un circuit
// d'approbation, l'attente d'un scénario, un scénario supprimé. Module pur : deux espaces en entrée, des phrases en sortie.
//
// Ce que la proposition crée elle-même n'est pas signalé (`depart`, l'état avant toutes ses lignes) : donner accès à un
// écran qui n'existait pas n'ouvre rien d'existant. Une condition durcie ou ajoutée ne l'est pas non plus.
import { isDeepStrictEqual } from 'node:util';
import { decrireContrainte, decrireDroits } from './comparaison.js';
import { attenteChangee } from './etapes-scenario.js';
import { guillemets, enumerer, lecteurEspace, libelles } from './lieux.js';
import { lecteur } from './lexique.js';
import { phrasesDeLAction, pouvoirsDeLAction } from './phrases-actions.js';
import { texteCondition, texteCourtPortee, texteChemin, textePortee } from './phrases-cloisonnement.js';
import { entitesSuivies } from './validateur-execution.js';
import { dureeLisible, phrasesDuScenario } from './studio/phrases-scenario.js';

const cle = (x) => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)) ?? '';
const egal = isDeepStrictEqual;
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const objet = (x) => (estObjet(x) ? x : {});
const liste = (x) => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x]);
const enListe = (v, mot = 'et') => (v.length > 1 ? `${v.slice(0, -1).join(', ')} ${mot} ${v.at(-1)}` : v.join(''));
const majuscule = (t) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
const phrase = (t) => `${majuscule(String(t))}${/[.!?]$/.test(String(t)) ? '' : '.'}`;

/** Actions d'un module, toutes fonctionnalités réunies. */
const actionsDe = (espace, module) => Object.assign({}, ...[...espace.fichiers].filter(([f]) => f.startsWith(`modules/${module}/features/`) && f.endsWith('/actions.json')).map(([, d]) => objet(d?.actions)));

/** Étiquettes, par nature et par sens (« plus » : élargi ou assoupli ; « moins » : restreint ; « autre » : à relire). */
const ETIQUETTES = {
  portee: { plus: 'Portée élargie', moins: 'Portée réduite', autre: 'Portée modifiée' },
  droit: { plus: 'Droit élargi', moins: 'Droit retiré', autre: 'Droit modifié' },
  condition: { plus: 'Règle assouplie', moins: 'Règle modifiée', autre: 'Règle modifiée' },
  delai: { autre: 'Délai modifié' },
  valeur: { autre: 'Valeur modifiée' },
  circuit: { plus: 'Circuit allégé', moins: 'Circuit modifié', autre: 'Circuit modifié' },
  attente: { autre: 'Attente modifiée' },
  trace: { moins: 'Trace retirée' },
  scenario: { moins: 'Vérification retirée' },
  action: { autre: 'Écriture automatique' },
};

// ---- Une condition en vaut-elle une autre ? --------------------------------------------------------

const termes = (x, op) => (estObjet(x) && Array.isArray(x[op]) ? x[op] : null);
/** Seuils comparables : { v: expression, op, n } pour « v ≥ 5 ». */
const seuil = (x) => {
  const [op] = estObjet(x) ? Object.keys(x) : [];
  return ['<', '<=', '>', '>='].includes(op) && Array.isArray(x[op]) && x[op].length === 2 && typeof x[op][1] === 'number' ? { v: x[op][0], op, n: x[op][1] } : null;
};

/** Vrai si `a` entraîne `b` à coup sûr (forme seulement ; dans le doute, faux) : ce que `a` accepte, `b` l'accepte aussi. */
export function entraine(a, b) {
  if (egal(a, b)) return true;
  const [ouA, etB] = [termes(a, 'or'), termes(b, 'and')];
  if (ouA?.length) return ouA.every((x) => entraine(x, b));
  if (etB?.length) return etB.every((x) => entraine(a, x));
  if (termes(b, 'or')?.some((x) => entraine(a, x))) return true;
  if (termes(a, 'and')?.some((x) => entraine(x, b))) return true;
  const [s, t] = [seuil(a), seuil(b)];
  if (!s || !t || !egal(s.v, t.v) || s.op[0] !== t.op[0]) return false;
  if (s.n === t.n) return t.op.length >= s.op.length;
  return s.op[0] === '>' ? s.n > t.n : s.n < t.n;
}

// ---- Rôles : portée et droits ----------------------------------------------------------------------

const LARGEUR = { structure: 1, descendants: 2, all: 3 };
function sensDeLaPortee(a, b) {
  if (a === undefined) return 'plus';
  if (b === undefined) return 'moins';
  const [x, y] = [LARGEUR[a], LARGEUR[b]];
  // Un niveau se compare à « toutes » (plus étroit) et à « sa structure » (plus large ou égal), pas à « en dessous ».
  if (x && y) return y > x ? 'plus' : 'moins';
  if (b === 'all' || a === 'structure') return 'plus';
  if (a === 'all' || b === 'structure') return 'moins';
  return 'autre';
}

/** Droits effectifs sur une entité, dépliés : { lire, create, update, delete, history, membres: { nom: 0 | 1 | 2 }, filtre }. */
const RANG = { none: 0, read: 1, write: 2 };
const droitsDeplies = (d) => {
  const x = typeof d === 'string' ? { access: d } : objet(d);
  const rang = RANG[x.access] ?? 0;
  return { x, rang, lire: rang >= 1, ...Object.fromEntries(['create', 'update', 'delete'].map((k) => [k, rang === 2 && x[k] !== false])), history: rang >= 1 && x.history === true, membres: objet(x.attributes), filtre: x.filter ?? null };
};

function sensDesDroits(a, b) {
  const [p, q] = [droitsDeplies(a), droitsDeplies(b)];
  // Lire le journal des modifications, c'est lire les valeurs d'avant : un droit de plus.
  const DROITS = ['lire', 'create', 'update', 'delete', 'history'];
  let plus = DROITS.some((k) => q[k] && !p[k]);
  let moins = DROITS.some((k) => p[k] && !q[k]);
  for (const m of new Set([...Object.keys(p.membres), ...Object.keys(q.membres)])) {
    const [i, j] = [RANG[p.membres[m]] ?? p.rang, RANG[q.membres[m]] ?? q.rang];
    // Un membre qui suit simplement le niveau de l'entité ne se compte pas deux fois.
    if (j - q.rang > i - p.rang && j > i) plus = true;
    if (j - q.rang < i - p.rang && j < i) moins = true;
  }
  if (p.lire && q.lire && !egal(p.filtre, q.filtre)) {
    if (!q.filtre) plus = true; else if (!p.filtre) moins = true; else { plus = true; moins = true; }
  }
  return plus && moins ? 'autre' : plus ? 'plus' : moins ? 'moins' : egal(p.membres, q.membres) ? null : 'autre';
}

/** Deux droits qui ne diffèrent que par la lecture du journal des modifications. */
const seulLeJournal = (p, q) => p.history !== q.history && p.rang === q.rang && ['create', 'update', 'delete'].every((k) => p[k] === q[k]) && egal(p.membres, q.membres) && egal(p.filtre, q.filtre);

function roles(c, module, a, b, depart, sortir) {
  const { L } = c.apres;
  const ailleurs = (sorte, n) => {
    const [m, x] = String(n).includes(':') ? String(n).split(':') : [module, n];
    if (sorte === 'fonctionnalite') return c.depart.lire(`modules/${m}/features/${x}/feature.json`) !== undefined;
    return c.depart.lire(`modules/${m}/${{ entite: 'domain', parametre: 'settings', document: 'documents', reprise: 'imports' }[sorte]}.json`)?.[{ entite: 'entities', parametre: 'settings', document: 'documents', reprise: 'imports' }[sorte]]?.[x] !== undefined;
  };
  for (const [nom, ra] of Object.entries(objet(a?.roles))) {
    if (!objet(depart?.roles)[nom]) continue; // rôle né de cette proposition
    const rb = objet(b?.roles)[nom];
    const quel = `« ${ra?.label ?? nom} »`;
    const ref = { sorte: 'role', module, nom };
    if (rb === undefined) {
      sortir({ nature: 'droit', sens: 'moins', titre: `Le rôle ${quel} est supprimé`, avant: 'Le rôle existe et ouvre ce que dit la matrice des droits.', apres: 'Plus personne ne le porte.', pourquoi: 'Les personnes qui le portaient perdent ce qu\'il ouvrait.', ref });
      continue;
    }
    if (!egal(ra.scope, rb.scope)) {
      const sens = sensDeLaPortee(ra.scope, rb.scope);
      const dire = (s, x) => (s === undefined ? 'Aucun enregistrement cloisonné.' : phrase(textePortee(s, x.lire)));
      sortir({ nature: 'portee', sens, titre: `${quel} voit ${rb.scope === undefined ? 'désormais aucune structure' : rb.scope === 'all' ? 'toutes les structures' : `désormais : ${texteCourtPortee(rb.scope, c.apres.lire).toLowerCase()}`}`,
        avant: dire(ra.scope, c.avant), apres: dire(rb.scope, c.apres),
        pourquoi: sens === 'plus' ? 'Des personnes verront des données d\'autres structures.' : sens === 'moins' ? 'Des personnes ne verront plus des données qu\'elles voyaient.' : 'Les données que voient ces personnes ne seront plus les mêmes.', ref });
    }
    if (!egal(ra.for, rb.for)) {
      const sens = rb.for === undefined ? 'plus' : ra.for === undefined ? 'moins' : ra.for.structure === rb.for.structure ? (rb.for.includeDescendants ? 'plus' : 'moins') : 'autre';
      const dire = (f) => (f === undefined ? 'Toute personne qui porte ce rôle.' : phrase(`les personnes rattachées à ${texteCondition(f)}`));
      sortir({ nature: 'portee', sens, titre: rb.for === undefined ? `${quel} n'est plus réservé à une structure` : `${quel} est réservé à d'autres personnes`, avant: dire(ra.for), apres: dire(rb.for), pourquoi: sens === 'plus' ? 'Le rôle vaudra pour davantage de personnes.' : 'Des personnes qui portent ce rôle n\'en auront plus les droits.', ref });
    }
    const [ea, eb] = [objet(ra.entities), objet(rb.entities)];
    for (const e of new Set([...Object.keys(ea), ...Object.keys(eb)])) {
      if (egal(ea[e], eb[e]) || !ailleurs('entite', e)) continue;
      if (eb[e] === undefined && c.apres.L.definitionEntite(module, e).def === undefined) continue; // supprimée avec l'objet
      const sens = sensDesDroits(ea[e], eb[e]);
      if (!sens) continue;
      const dire = (d, x) => (d === undefined ? 'Aucun accès.' : phrase(decrireDroits(x.L, module, e, typeof d === 'string' ? { access: d } : d)));
      const objetDit = guillemets(L.entite(module, e));
      const [p, q] = [droitsDeplies(ea[e]), droitsDeplies(eb[e])];
      const verbe = !q.lire ? 'ne voit plus' : !p.lire && !(q.create || q.update || q.delete) ? 'peut voir' : sens === 'plus' && ['create', 'update', 'delete'].some((k) => q[k] && !p[k]) ? 'peut modifier' : seulLeJournal(p, q) ? (q.history ? 'lit les modifications de' : 'ne lit plus les modifications de') : !egal(p.filtre, q.filtre) && sens !== 'autre' ? (sens === 'plus' ? 'voit davantage de' : 'voit moins de') : sens === 'plus' ? 'peut faire plus sur' : sens === 'moins' ? 'peut faire moins sur' : 'n\'a plus les mêmes droits sur';
      sortir({ nature: 'droit', sens, titre: `${quel} ${verbe} ${objetDit}`, avant: dire(ea[e], c.avant), apres: dire(eb[e], c.apres), pourquoi: sens === 'plus' ? 'Des personnes pourront faire ce qu\'elles ne pouvaient pas.' : sens === 'moins' ? 'Des personnes ne pourront plus faire ce qu\'elles faisaient.' : 'Ce que ces personnes peuvent faire change dans les deux sens.', ref });
    }
    if (Boolean(ra.replacements) !== Boolean(rb.replacements)) {
      const plus = Boolean(rb.replacements);
      const [sans, avec] = ['Ne nomme de remplaçant que pour sa propre absence.', 'Peut nommer un remplaçant pour tout approbateur du module.'];
      sortir({ nature: 'droit', sens: plus ? 'plus' : 'moins', titre: `${quel} ${plus ? 'peut' : 'ne peut plus'} nommer un remplaçant à la place d'une personne absente`, avant: plus ? sans : avec, apres: plus ? avec : sans, pourquoi: plus ? 'Ces personnes pourront choisir qui décide à la place d\'une autre.' : 'Des personnes ne pourront plus faire ce qu\'elles faisaient.', ref });
    }
    const LISTES = [
      ['features', 'fonctionnalite', (x, n) => `la fonctionnalité ${guillemets(x.L.fonctionnalite(module, n))}`, 'ouvrir'],
      ['settings', 'parametre', (x, n) => `le paramètre ${guillemets(x.L.parametre(module, n))}`, 'modifier'],
      ['documents', 'document', (x, n) => `le document ${guillemets(x.lire(`modules/${module}/documents.json`)?.documents?.[n]?.label ?? n)}`, 'obtenir'],
      ['imports', 'reprise', (x, n) => `la reprise ${guillemets(x.lire(`modules/${module}/imports.json`)?.imports?.[n]?.label ?? n)}`, 'appliquer'],
    ];
    for (const [k, sorte, dit, verbe] of LISTES) {
      const [la, lb] = [ra[k], rb[k]].map((v) => (Array.isArray(v) ? v : Object.keys(objet(v))));
      for (const n of lb.filter((x) => !la.includes(x) && ailleurs(sorte, x))) sortir({ nature: 'droit', sens: 'plus', titre: `${quel} peut ${verbe} ${dit(c.apres, n)}`, avant: 'Aucun accès.', apres: `Peut ${verbe} ${dit(c.apres, n)}.`, pourquoi: 'Des personnes pourront faire ce qu\'elles ne pouvaient pas.', ref });
      for (const n of la.filter((x) => !lb.includes(x) && (sorte !== 'fonctionnalite' || c.apres.lire(`modules/${module}/features/${x}/feature.json`) !== undefined))) sortir({ nature: 'droit', sens: 'moins', titre: `${quel} ne peut plus ${verbe} ${dit(c.avant, n)}`, avant: `Peut ${verbe} ${dit(c.avant, n)}.`, apres: 'Aucun accès.', pourquoi: 'Des personnes ne pourront plus faire ce qu\'elles faisaient.', ref });
    }
  }
}

/** Rôles applicatifs (app.json) : un rôle de module réuni ou retiré change ce que peut chaque personne qui le porte. */
function rolesApplicatifs(c, a, b, depart, sortir) {
  for (const [nom, ra] of Object.entries(objet(a?.roles))) {
    if (!objet(depart?.roles)[nom]) continue;
    const rb = objet(b?.roles)[nom];
    const quel = `« ${ra?.label ?? nom} »`;
    const ref = { sorte: 'roleApplicatif', nom };
    if (rb === undefined) { sortir({ nature: 'droit', sens: 'moins', titre: `Le rôle applicatif ${quel} est supprimé`, avant: 'Des personnes peuvent le porter.', apres: 'Plus personne ne le porte.', pourquoi: 'Les personnes qui le portaient perdent ce qu\'il ouvrait.', ref }); continue; }
    const [ia, ib] = [liste(ra.includes), liste(rb.includes)];
    const dit = (x, r) => guillemets(x.L.role(...(r.includes(':') ? r.split(':') : ['', r])));
    const connu = (r) => c.depart.lire(`modules/${r.split(':')[0]}/roles.json`)?.roles?.[r.split(':')[1]] !== undefined;
    for (const r of ib.filter((x) => !ia.includes(x) && connu(x))) sortir({ nature: 'droit', sens: 'plus', titre: `${quel} réunit aussi le rôle ${dit(c.apres, r)}`, avant: 'Sans les droits de ce rôle.', apres: `Avec tous les droits de ${dit(c.apres, r)}.`, pourquoi: 'Des personnes pourront faire ce qu\'elles ne pouvaient pas.', ref });
    for (const r of ia.filter((x) => !ib.includes(x))) sortir({ nature: 'droit', sens: 'moins', titre: `${quel} ne réunit plus le rôle ${dit(c.avant, r)}`, avant: `Avec tous les droits de ${dit(c.avant, r)}.`, apres: 'Sans les droits de ce rôle.', pourquoi: 'Des personnes ne pourront plus faire ce qu\'elles faisaient.', ref });
  }
}

// ---- Conditions et délais --------------------------------------------------------------------------

const MOINS_DE_REFUS = 'Des saisies refusées aujourd\'hui seront acceptées.';
const A_RELIRE = 'Ce qui est accepté ou refusé ne sera plus la même chose.';

/** Contrôles d'un attribut : [propriété, sens d'un relâchement, phrase]. */
const CONTROLES = [
  ['required', 'retrait', () => 'obligatoire'], ['unique', 'retrait', () => 'valeur unique'], ['notInPast', 'retrait', () => 'pas dans le passé'], ['pattern', 'change', () => 'motif de saisie imposé'],
  ['min', 'baisse', (v) => `au moins ${v}`], ['max', 'hausse', (v) => `au plus ${v}`], ['maxLength', 'hausse', (v) => `au plus ${v} caractères`], ['maxItems', 'hausse', (v) => `au plus ${v} ligne${v > 1 ? 's' : ''}`], ['maxSize', 'change', () => 'taille du fichier limitée'], ['accept', 'change', () => 'types de fichiers limités'],
];

function domaine(c, module, a, b, depart, sortir) {
  const [suiviesAvant, suiviesApres] = [entitesSuivies(a), entitesSuivies(b)];
  for (const [nom, ea] of Object.entries(objet(a?.entities))) {
    const eb = objet(b?.entities)[nom];
    if (eb === undefined || !objet(depart?.entities)[nom]) continue; // objet supprimé : signalé comme suppression
    const ref = { sorte: 'entite', module, nom };
    const quel = guillemets(c.apres.L.entite(module, nom));
    // Un objet qui n'est plus suivi, par son propre réglage ou parce que l'objet qui le contient ne l'est plus.
    if (suiviesAvant.has(nom) && !suiviesApres.has(nom)) {
      const contenu = !ea?.behaviors?.history;
      sortir({ nature: 'trace', sens: 'moins', titre: `Les modifications de ${quel} ne sont plus suivies`,
        avant: contenu ? 'Chaque modification laisse une trace, avec l\'objet qui le contient.' : 'Chaque modification laisse une trace, lignes comprises.',
        apres: 'Plus aucune trace. Celles déjà écrites ne se lisent plus.', pourquoi: 'On ne saura plus qui a changé quoi, ni quelles étaient les valeurs d\'avant.', ref });
    }
    const [sa, sb] = [ea?.behaviors?.dataScope, eb?.behaviors?.dataScope];
    if (!egal(sa, sb)) {
      const dire = (s, x) => (s === undefined ? 'Visible sans tenir compte des structures.' : phrase(`chacun voit ce que sa portée couvre, suivant ${texteChemin(x.lire, module, nom, s)}`));
      sortir({ nature: 'portee', sens: sb === undefined ? 'plus' : sa === undefined ? 'moins' : 'autre', titre: sb === undefined ? `${quel} n'est plus cloisonné par structure` : `${quel} est cloisonné par structure${sa === undefined ? '' : ' autrement'}`, avant: dire(sa, c.avant), apres: dire(sb, c.apres), pourquoi: sb === undefined ? 'Des personnes verront des données d\'autres structures.' : 'Des personnes ne verront plus des données qu\'elles voyaient.', ref });
    }
    for (const sorte of ['attributes', 'relations']) for (const [m, da] of Object.entries(objet(ea?.[sorte]))) {
      const db = objet(eb?.[sorte])[m];
      if (db === undefined) continue;
      const leves = CONTROLES.filter(([k, relache]) => {
        const [x, y] = [da?.[k], db?.[k]];
        if (x === undefined || x === false || egal(x, y)) return false;
        if (y === undefined || y === false || relache === 'change') return true;
        return typeof x === 'number' && typeof y === 'number' ? (relache === 'baisse' ? y < x : y > x) : relache !== 'retrait';
      });
      if (!leves.length) continue;
      const dire = (d) => { const t = leves.filter(([k]) => d?.[k] !== undefined && d[k] !== false).map(([k, , f]) => f(d[k])); return t.length ? phrase(t.join(', ')) : 'Aucun contrôle sur ce point.'; };
      sortir({ nature: 'condition', sens: 'plus', titre: `Le contrôle de ${guillemets(c.apres.L.membre(module, nom, m))} sur ${quel} est assoupli`, avant: dire(da), apres: dire(db), pourquoi: MOINS_DE_REFUS, ref });
    }
    const [ca, cb] = [liste(ea?.constraints), liste(eb?.constraints)];
    const restees = new Set(cb.map(cle));
    const nouvelles = cb.filter((x) => !ca.some((y) => egal(x, y)));
    for (const x of ca.filter((y) => !restees.has(cle(y)))) {
      const i = nouvelles.findIndex((y) => y?.rule === x?.rule && egal(y?.field, x?.field));
      const y = i < 0 ? null : nouvelles.splice(i, 1)[0];
      const sansTexte = ({ message, description, ...r }) => r;
      if (y && egal(sansTexte(x), sansTexte(y))) continue; // seul le message change
      const leve = !y || (x.rule === 'expr' && entraine(x.expr, y.expr));
      if (y && x.rule === 'expr' && !leve && entraine(y.expr, x.expr)) continue; // durcie
      const dire = (k, o) => phrase(k.rule === 'expr' ? o.dire(k.expr, module, nom) : decrireContrainte(o.L, module, nom, k));
      // Un membre retiré emporte sa contrainte : la suppression du membre le dit déjà.
      if (!y && x.field && !eb.attributes?.[x.field] && !eb.relations?.[x.field]) continue;
      sortir({ nature: 'condition', sens: leve ? 'plus' : 'autre', titre: `${y ? 'Un contrôle' : 'Un contrôle est retiré'} de ${quel}${y ? (leve ? ' est assoupli' : ' change') : ''}`, avant: dire(x, c.avant), apres: y ? dire(y, c.apres) : 'Aucun contrôle.', pourquoi: leve ? MOINS_DE_REFUS : A_RELIRE, ref });
    }
  }
}

const EFFETS_DE_REGLE = { validation: MOINS_DE_REFUS, filter: 'Des personnes verront des données qu\'elles ne voyaient pas.' };

function regles(c, module, fonctionnalite, a, b, depart, sortir) {
  for (const [nom, ra] of Object.entries(objet(a?.rules))) {
    if (!ra || ra.usage === 'computation' || !objet(depart?.rules)[nom]) continue;
    const rb = objet(b?.rules)[nom];
    const fond = (r) => (r ? { usage: r.usage, entity: r.entity, rule: r.rule, with: r.with, expr: r.expr, ...(r.toImplement ? { texte: r.description } : {}) } : null);
    if (egal(fond(ra), fond(rb))) continue;
    const expr = ra.expr !== undefined && rb?.expr !== undefined && ra.usage === rb.usage && ['validation', 'filter'].includes(ra.usage);
    if (expr && entraine(rb.expr, ra.expr)) continue; // durcie : rien de plus n'est accepté
    const assouplie = !rb || (expr && entraine(ra.expr, rb.expr));
    const dire = (r, x) => (r ? phrase(r.expr !== undefined ? x.dire(r.expr, module, r.entity) : r.rule ? `règle ${guillemets(x.L.regle(module, r.rule))}${Object.keys(objet(r.with)).length ? ` (${Object.entries(r.with).map(([k, v]) => `${k} : ${x.dire(v, module, r.entity)}`).join(', ')})` : ''}` : r.description ?? 'à implémenter') : 'La règle n\'existe plus.');
    const circuit = ra.usage === 'approver';
    sortir({ nature: circuit ? 'circuit' : 'condition', sens: circuit ? 'autre' : assouplie ? 'plus' : 'autre', titre: `La règle ${guillemets((rb ?? ra).label ?? nom)} ${!rb ? 'est supprimée' : assouplie && !circuit ? 'est assouplie' : 'change'}`, avant: dire(ra, c.avant), apres: dire(rb, c.apres),
      pourquoi: circuit ? 'Les personnes qui décident ne seront plus les mêmes.' : assouplie ? EFFETS_DE_REGLE[ra.usage] ?? A_RELIRE : A_RELIRE, ref: { sorte: 'regle', module, nom } });
  }
}

function parametres(c, module, a, b, depart, sortir) {
  for (const [nom, pa] of Object.entries(objet(a?.settings))) {
    const pb = objet(b?.settings)[nom];
    if (!pb || !objet(depart?.settings)[nom]) continue;
    const CLES = [['default', 'valeur'], ['min', 'au moins'], ['max', 'au plus']];
    const changees = CLES.filter(([k]) => !egal(pa?.[k], pb?.[k]));
    if (!changees.length) continue;
    const lisible = (p, v) => (typeof v === 'boolean' ? (v ? 'oui' : 'non') : typeof v === 'string' && /^P/.test(v) ? dureeLisible(v) : `${c.apres.L.codeEnumeration(module, p.enum, v)}${p.unit ? ` ${p.unit}` : ''}`);
    const dire = (p) => phrase(changees.map(([k, t]) => `${t} ${p[k] === undefined ? 'non fixée' : lisible(p, p[k])}`).join(', '));
    sortir({ nature: 'valeur', sens: 'autre', titre: `Le paramètre ${guillemets(pb.label ?? nom)} change`, avant: dire(pa), apres: dire(pb), pourquoi: 'Les règles et les délais qui lisent cette valeur en changent.', ref: { sorte: 'parametre', module, nom } });
  }
}

function reprises(c, module, a, b, depart, sortir) {
  for (const [nom, ra] of Object.entries(objet(a?.imports))) {
    const rb = objet(b?.imports)[nom];
    if (!rb || !objet(depart?.imports)[nom]) continue;
    const plates = (r) => Object.entries(objet(r?.exempt)).flatMap(([k, v]) => liste(v).map((x) => (typeof x === 'string' ? [k, x] : [k, cle(x)])));
    const connues = new Set(plates(ra).map(cle));
    const levees = plates(rb).filter((x) => !connues.has(cle(x)));
    if (!levees.length) continue;
    const dit = levees.map(([k, x]) => (k === 'rules' ? `la règle ${guillemets(c.apres.L.regle(module, x))}` : `« pas dans le passé » sur ${guillemets(c.apres.L.membre(module, rb.entity, x))}`));
    sortir({ nature: 'condition', sens: 'plus', titre: `La reprise ${guillemets(rb.label ?? nom)} échappe à un contrôle`, avant: 'Le contrôle vaut pour les données reprises.', apres: phrase(`n'est plus contrôlé : ${enListe(dit)}`), pourquoi: 'Des données que l\'application refuserait à la saisie entreront par la reprise.', ref: { sorte: 'reprise', module, nom } });
  }
}

// ---- Actions en phrases (docs/conception-actions-metier.md, A7) ----------------------------------------

/**
 * Une action écrit au nom de l'application, sans regarder les droits de la personne : ce qui l'autorise, c'est la
 * relecture. Elle est donc signalée même quand la proposition la crée.
 */
function actions(c, module, fonctionnalite, a, b, sortir) {
  for (const [nom, ab] of Object.entries(objet(b?.actions))) {
    const aa = objet(a?.actions)[nom];
    if (aa && egal(aa.steps, ab.steps) && aa.entity === ab.entity) continue;
    const pouvoirs = pouvoirsDeLAction(c.apres, module, ab);
    const dire = (x, def) => phrase(phrasesDeLAction(x, module, def).join(' ; '));
    sortir({ nature: 'action', sens: 'autre', titre: pouvoirs.length ? `L'application peut ${enListe(pouvoirs)}, à la place des personnes` : `L'action ${guillemets(ab.label ?? nom)} ${aa ? 'change' : 'est ajoutée'}`,
      avant: aa ? dire(c.avant, aa) : 'L\'application ne le fait pas.', apres: dire(c.apres, ab), pourquoi: 'Cette action agit sans regarder les droits de la personne qui la déclenche.', ref: { sorte: 'action', module, fonctionnalite, nom } });
  }
}

/** Ce qui lance une action qui existait déjà, ou la rend bloquante. */
function lancements(c, module, fonctionnalite, a, b, depart, sortir) {
  for (const s of liste(b?.subscriptions)) {
    const avant = liste(a?.subscriptions).find((x) => x?.id === s?.id);
    if (!s?.reaction?.run || !objet(depart?.actions)[s.reaction.run]) continue;
    if (avant?.reaction?.run === s.reaction.run && avant.event === s.event && Boolean(avant.blocking) === Boolean(s.blocking)) continue;
    const dire = (x, r) => (r?.reaction?.run ? phrase(`lancée quand ${guillemets(x.L.evenement(module, r.event))} se produit, ${r.blocking ? 'en même temps que lui : un refus l\'empêche' : 'juste après'}`) : 'Rien ne la lance à ce moment.');
    sortir({ nature: 'action', sens: 'autre', titre: `L'action ${guillemets(depart.actions[s.reaction.run].label ?? s.reaction.run)} ne se lance plus pareil`, avant: dire(c.avant, avant), apres: dire(c.apres, s), pourquoi: 'Elle agit sans regarder les droits de la personne qui la déclenche.', ref: { sorte: 'reaction', module, fonctionnalite, nom: s.id } });
  }
}

// ---- Cycles de vie et circuits ---------------------------------------------------------------------

function cycle(c, module, fonctionnalite, a, b, sortir) {
  if (a?.type !== 'workflow') return;
  const { L } = c.apres;
  const entite = a.entity;
  const ref = { sorte: 'cycle', module, fonctionnalite, nom: entite };
  const quel = guillemets(L.entite(module, entite));
  const etats = (l, x) => enListe(l.map((s) => guillemets(x.L.valeur(module, entite, a.stateField, s))));
  const role = (x, r) => guillemets(x.L.role(module, r));
  if (!b) {
    if (Object.keys(objet(a.approvals)).length) sortir({ nature: 'circuit', sens: 'plus', titre: `Le cycle de ${quel} est supprimé, avec ses approbations`, avant: 'Des personnes approuvent ou refusent.', apres: 'Plus aucune approbation.', pourquoi: 'Plus personne ne décidera de ces demandes.', ref });
    return;
  }
  // Sans liste, seul l'état de départ se modifie.
  const [avantM, apresM] = [a, b].map((w) => w.editableStates ?? [w.initial]);
  if ((a.editableStates || b.editableStates) && apresM.some((s) => !avantM.includes(s))) sortir({ nature: 'condition', sens: 'plus', titre: `${quel} se modifie dans davantage d'états`, avant: avantM.length ? phrase(`modifiable à l'état ${etats(avantM, c.avant)}`) : 'Modifiable dans aucun état.', apres: phrase(`modifiable à l'état ${etats(apresM, c.apres)}`), pourquoi: 'Un enregistrement déjà engagé pourra être modifié.', ref });
  for (const ta of liste(a.transitions)) {
    const tb = liste(b.transitions).find((t) => t.id === ta.id);
    if (!tb) continue; // transition retirée : la ligne est une suppression
    const nom = guillemets(tb.label ?? ta.label ?? ta.id);
    const [ra, rb] = [ta.roles, tb.roles];
    if (!egal(ra, rb)) {
      const dire = (r, x) => (r ? phrase(enListe(r.map((y) => role(x, y)), 'ou')) : 'Toute personne qui peut modifier l\'enregistrement.');
      const plus = !rb || (ra && rb.some((r) => !ra.includes(r)));
      const moins = !ra || (rb && ra.some((r) => !rb.includes(r)));
      if (plus || moins) sortir({ nature: 'droit', sens: plus && moins ? 'autre' : plus ? 'plus' : 'moins', titre: `D'autres personnes peuvent ${nom} sur ${quel}`, avant: dire(ra, c.avant), apres: dire(rb, c.apres), pourquoi: plus ? 'Des personnes pourront faire ce qu\'elles ne pouvaient pas.' : 'Des personnes ne pourront plus faire ce qu\'elles faisaient.', ref });
    }
    if (ta.when !== undefined && !egal(ta.when, tb.when) && !(tb.when !== undefined && entraine(tb.when, ta.when))) {
      const leve = tb.when === undefined || entraine(ta.when, tb.when);
      sortir({ nature: 'condition', sens: leve ? 'plus' : 'autre', titre: `La condition de ${nom} sur ${quel} ${tb.when === undefined ? 'est retirée' : leve ? 'est assouplie' : 'change'}`, avant: phrase(c.avant.dire(ta.when, module, entite)), apres: tb.when === undefined ? 'Aucune condition.' : phrase(c.apres.dire(tb.when, module, entite)), pourquoi: leve ? 'Le passage sera possible dans des cas où il ne l\'était pas.' : A_RELIRE, ref });
    }
    const plusExiges = liste(ta.requires).filter((x) => !liste(tb.requires).includes(x));
    if (plusExiges.length) sortir({ nature: 'condition', sens: 'plus', titre: `${nom} sur ${quel} exige moins d'informations`, avant: phrase(`à renseigner : ${enumerer(liste(ta.requires).map((m) => c.avant.L.membre(module, entite, m)))}`), apres: liste(tb.requires).length ? phrase(`à renseigner : ${enumerer(tb.requires.map((m) => L.membre(module, entite, m)))}`) : 'Rien à renseigner.', pourquoi: MOINS_DE_REFUS, ref });
    const departs = liste(tb.from).filter((s) => !liste(ta.from).includes(s));
    if (departs.length) sortir({ nature: 'condition', sens: 'plus', titre: `${nom} sur ${quel} est possible depuis davantage d'états`, avant: phrase(`depuis ${etats(liste(ta.from), c.avant)}`), apres: phrase(`depuis ${etats(liste(tb.from), c.apres)}`), pourquoi: 'Le passage sera possible dans des cas où il ne l\'était pas.', ref });
    if (tb.bulk && !ta.bulk && (tb.approval || Object.values(objet(b.approvals)).some((x) => x?.onReject === tb.id))) {
      sortir({ nature: 'circuit', sens: 'autre', titre: `${nom} sur ${quel} peut se faire sur plusieurs dossiers à la fois`, avant: 'La décision se prend dossier par dossier.', apres: 'La décision peut se prendre sur plusieurs dossiers cochés.', pourquoi: 'Un approbateur pourra décider sans ouvrir chaque dossier.', ref });
    }
    const lances = (t) => liste(t.onComplete).map((x) => x?.run).filter(Boolean);
    for (const n of lances(tb).filter((x) => !lances(ta).includes(x) && objet(c.depart.actions(module))[x])) {
      sortir({ nature: 'action', sens: 'autre', titre: `${nom} sur ${quel} lance l'action ${guillemets(c.depart.actions(module)[n].label ?? n)}`, avant: 'Le passage ne la lance pas.', apres: 'Le passage la lance, en même temps que lui : si elle refuse, il n\'a pas lieu.', pourquoi: 'Elle agit sans regarder les droits de la personne qui la déclenche.', ref });
    }
    if (ta.approval && ta.approval !== tb.approval) {
      const dire = (t, w) => (t.approval ? phrase(`passe par ${guillemets(w.approvals?.[t.approval]?.label ?? t.approval)}`) : 'Aucune approbation.');
      sortir({ nature: 'circuit', sens: tb.approval ? 'autre' : 'plus', titre: `${nom} sur ${quel} ${tb.approval ? 'suit un autre circuit' : 'ne demande plus d\'approbation'}`, avant: dire(ta, a), apres: dire(tb, b), pourquoi: tb.approval ? 'Les personnes qui décident ne seront plus les mêmes.' : 'Plus personne ne décidera de ces demandes.', ref });
    }
  }
  for (const [id, pa] of Object.entries(objet(a.approvals))) {
    const pb = objet(b.approvals)[id];
    if (pb) circuit(c, module, entite, a, b, pa, pb, `le circuit ${guillemets(pb.label ?? pa.label ?? id)}`, { ...ref, circuit: id }, sortir);
  }
}

function circuit(c, module, entite, _a, _b, pa, pb, quel, ref, sortir) {
  const qui = (x, ap) => (ap?.role ? `rôle ${guillemets(x.L.role(module, ap.role))}` : ap?.rule ? `règle ${guillemets(x.L.regle(module, ap.rule))}` : ap?.user ? `utilisateur ${ap.user}` : 'personne');
  const dit = (titre, avant, apres, pourquoi, sens = 'plus', nature = 'circuit') => sortir({ nature, sens, titre: majuscule(titre), avant: phrase(avant), apres: phrase(apres), pourquoi, ref });
  const [ea, eb] = [liste(pa.steps), liste(pb.steps)];
  // Étapes appariées par leur nom, sinon par leur libellé, sinon par leur approbateur ; le reste, dans l'ordre.
  const prises = new Set();
  const trouver = (test) => { const j = eb.findIndex((s, i) => !prises.has(i) && test(s)); if (j >= 0) prises.add(j); return j; };
  const paires = ea.map((s) => trouver((t) => (s.name ? t.name === s.name : !t.name && t.label === s.label)));
  ea.forEach((s, i) => { if (paires[i] < 0) paires[i] = trouver((t) => egal(t.approver, s.approver) || (!s.name && t.label === s.label)); });
  if (ea.length === eb.length) ea.forEach((_, i) => { if (paires[i] < 0 && !prises.has(i)) { paires[i] = i; prises.add(i); } });
  ea.forEach((s, i) => {
    const t = paires[i] < 0 ? null : eb[paires[i]];
    const etape = `l'étape ${guillemets(t?.label ?? s.label)}`;
    if (!t) { dit(`${quel} perd ${etape}`, `décidée par : ${qui(c.avant, s.approver)}`, 'cette étape n\'existe plus', 'Un contrôle disparaît : une personne de moins décidera.'); return; }
    if (!egal(s.approver, t.approver)) dit(`${etape} est décidée par d'autres personnes`, qui(c.avant, s.approver), qui(c.apres, t.approver), 'Les personnes qui décident ne seront plus les mêmes.', 'autre');
    if (t.when !== undefined && !egal(s.when, t.when)) dit(`${etape} n'a lieu que sous condition`, s.when === undefined ? 'toujours' : c.avant.dire(s.when, module, entite), c.apres.dire(t.when, module, entite), 'Des demandes pourront passer sans cette décision.', s.when === undefined ? 'plus' : 'autre');
    if (s.timeout !== undefined && !egal(s.timeout, t.timeout)) dit(`Le délai de ${etape} ${t.timeout === undefined ? 'est retiré' : 'change'}`, dureeLisible(s.timeout), t.timeout === undefined ? 'aucun délai' : dureeLisible(t.timeout), 'Les relances et les escalades ne partiront plus au même moment.', 'autre', 'delai');
    if (s.onTimeout !== undefined && (!egal(s.onTimeout, t.onTimeout) || !egal(s.escalateTo, t.escalateTo))) {
      const suite = (e, x) => (e.onTimeout === 'escalate' ? `transmise à : ${qui(x, e.escalateTo)}` : e.onTimeout === 'remind' ? 'relance de la personne qui décide' : 'rien ne se passe');
      dit(`Ce qui se passe au bout du délai de ${etape} change`, suite(s, c.avant), suite(t, c.apres), 'Une décision qui tarde ne sera plus traitée de la même façon.', 'autre');
    }
  });
  if ((pa.quorum ?? 'all') === 'all' && pb.quorum === 'any') dit(`${quel} se contente d'une seule décision`, 'toutes les personnes désignées décident', 'une seule suffit', 'Une demande pourra passer sans l\'accord de tous.');
  if (pa.onNoApprover !== 'skip' && pb.onNoApprover === 'skip') dit(`${quel} saute une étape sans approbateur`, 'l\'étape attend', 'l\'étape est sautée', 'Une demande pourra passer sans décision.');
  if (!pa.allowSelfApproval && pb.allowSelfApproval) dit(`${quel} permet de décider de sa propre demande`, 'l\'auteur d\'une demande ne la décide pas', 'l\'auteur peut la décider lui-même', 'Une personne pourra approuver ce qu\'elle a demandé.');
  if (!egal(pa.delegation || false, pb.delegation || false)) {
    const qui = (x, d) => (!d ? 'personne d\'autre ne décide à la place d\'un approbateur absent' : d === true ? 'tout utilisateur qu\'il choisit' : `un porteur du rôle ${guillemets(x.L.role(module, d.role))} qu\'il choisit`);
    if (pb.delegation === true || (pb.delegation && !pa.delegation)) dit(`${quel} admet ${pa.delegation ? 'n\'importe quel remplaçant' : 'qu\'un approbateur absent soit remplacé'}`, qui(c.avant, pa.delegation), qui(c.apres, pb.delegation), 'Une personne que le circuit ne désigne pas pourra décider.');
    else if (pb.delegation && pa.delegation !== true) dit(`${quel} n'admet plus les mêmes remplaçants`, qui(c.avant, pa.delegation), qui(c.apres, pb.delegation), 'Les personnes qui peuvent remplacer ne seront plus les mêmes.', 'autre');
  }
  const leves = liste(pa.excludeApprovers).filter((x) => !liste(pb.excludeApprovers).includes(x));
  if (leves.length) dit(`${quel} n'écarte plus une personne concernée`, `ne décide jamais : ${enumerer(leves.map((m) => c.avant.L.membre(module, entite, m)))}`, 'peut décider si le circuit la désigne', 'Une personne pourra décider d\'une demande qui la concerne.');
}

// ---- Scénarios -------------------------------------------------------------------------------------

function scenarios(c, module, fonctionnalite, a, b, depart, sortir) {
  const nes = new Set(liste(depart?.scenarios).map((s) => s?.id));
  for (const sa of liste(a?.scenarios)) {
    if (!nes.has(sa?.id)) continue;
    const sb = liste(b?.scenarios).find((s) => s?.id === sa.id);
    const ref = { sorte: 'scenario', module, fonctionnalite, nom: sa.id };
    const quel = guillemets(sb?.label ?? sa.label ?? sa.id);
    const tenu = sa.holdout ? { tenu: true } : {};
    if (!sb) { sortir({ nature: 'scenario', sens: 'moins', titre: `Le scénario ${quel} est supprimé`, avant: phrase(sa.description ?? 'il vérifie ce que décrivent ses étapes'), apres: 'Plus aucune vérification sur ce point par ce scénario.', pourquoi: 'Une vérification disparaît : un changement qui casserait ce point ne serait plus vu.', ref, ...tenu }); continue; }
    const [ea, eb] = [liste(sa.steps), liste(sb.steps)];
    if (egal(ea.map((s) => s.expect), eb.map((s) => s.expect))) continue;
    // Étapes appariées : identiques d'abord, dans l'ordre, puis par leur geste ; une étape qui attendait quelque chose et
    // ne retrouve pas la même attente est signalée.
    let j = 0;
    const libres = [...eb.keys()];
    const geste = ({ expect, label, ...x }) => x;
    for (const [i, s] of ea.entries()) {
      let k = libres.find((n) => n >= j && egal(eb[n], s)) ?? libres.find((n) => egal(geste(eb[n]), geste(s)));
      if (k === undefined && ea.length === eb.length && libres.includes(i)) k = i;
      if (k !== undefined) { libres.splice(libres.indexOf(k), 1); j = k; }
      if (!s.expect || (k !== undefined && !attenteChangee(s, eb[k]))) continue;
      const dire = (x, sc, n) => { const t = phrasesDuScenario(x.espace, module, sc).etapes[n]?.attentes.map((p) => p.phrase) ?? []; return t.length ? phrase(t.join(' ; ')) : 'L\'étape réussit.'; };
      sortir({ nature: 'attente', sens: 'autre', titre: `${quel} n'attend plus la même chose, à l'étape ${i + 1}`, avant: dire(c.avant, sa, i), apres: k === undefined ? 'L\'étape n\'existe plus.' : dire(c.apres, sb, k), pourquoi: 'Ce que le scénario attendait a été changé. Vérifiez que c\'est bien le besoin qui a changé, et non le scénario pour qu\'il passe.', ref, ...tenu });
    }
  }
}

/**
 * Changements sensibles entre deux espaces : [{ nature, sens, etiquette, titre, avant, apres, pourquoi, ref, tenu? }].
 * `tenu` : porte sur un scénario tenu à l'écart (jamais rendu à l'assistant ni dans une page exportée).
 */
export function releverSensibles(avant, apres, { depart = avant } = {}) {
  const trouves = [];
  // Seules les actions et ce qui les lance comptent aussi dans un fichier nouveau : elles agissent au nom de l'application.
  const nes = [...apres.fichiers.keys()].filter((f) => !avant.fichiers.has(f) && /\/(actions|subscriptions)\.json$/.test(f));
  const changes = [...nes, ...avant.fichiers.keys()].filter((f) => !egal(avant.fichiers.get(f), apres.fichiers.get(f)));
  if (!changes.length) return trouves;
  const c = { avant: lecteur(avant), apres: lecteur(apres), depart: { lire: lecteurEspace(depart), actions: (m) => actionsDe(depart, m) } };
  const sortir = (x) => trouves.push({ nature: x.nature, sens: x.sens, etiquette: ETIQUETTES[x.nature][x.sens] ?? ETIQUETTES[x.nature].autre, titre: x.titre, avant: x.avant, apres: x.apres, pourquoi: x.pourquoi, ref: x.ref, ...(x.tenu ? { tenu: true } : {}) });
  for (const f of changes) {
    const [a, b, d] = [avant.fichiers.get(f), apres.fichiers.get(f), depart.fichiers.get(f)];
    if (f === 'app.json') { rolesApplicatifs(c, a, b, d, sortir); continue; }
    const m = /^modules\/([^/]+)\/(?:(domain|roles|settings|imports)\.json|features\/([^/]+)\/(.+)\.json)$/.exec(f);
    if (!m) continue;
    const [, module, sorte, fonctionnalite, reste] = m;
    if (sorte === 'domain') domaine(c, module, a, b, d, sortir);
    else if (sorte === 'roles') roles(c, module, a, b, d, sortir);
    else if (sorte === 'settings') parametres(c, module, a, b, d, sortir);
    else if (sorte === 'imports') reprises(c, module, a, b, d, sortir);
    else if (reste === 'rules') regles(c, module, fonctionnalite, a, b, d, sortir);
    else if (reste === 'actions') actions(c, module, fonctionnalite, a, b, sortir);
    else if (reste === 'subscriptions') lancements(c, module, fonctionnalite, a, b, { actions: actionsDe(depart, module) }, sortir);
    else if (reste === 'scenarios') scenarios(c, module, fonctionnalite, a, b, d, sortir);
    else if (d) cycle(c, module, fonctionnalite, a, b, sortir);
  }
  return trouves;
}
