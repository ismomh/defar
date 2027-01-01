// Composeur de règles (src/studio/composeur-regle.js, tableau-decision.js) : l'aller-retour de toutes les expressions des
// exemples, les gestes sur une ligne, la saisie au clavier, et ce qu'un tableau de décision oublie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arbreDe, blocs, changerLigne, comparaisonDe, complet, expressionDe, lireA, lireLigne, memeExpression, natureDe, nomCourt, objetDuBloc, objetIci, poserA, utile } from '../src/studio/composeur-regle.js';
import { operateursNonTraduisibles } from '../src/evaluation.js';
import { analyserTableau, rangUtile, selonDe, tableauDe } from '../src/studio/tableau-decision.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const fichiers = (d) => readdirSync(d).flatMap((n) => { if (n === '.defar') return []; const f = join(d, n); return statSync(f).isDirectory() ? fichiers(f) : f.endsWith('.json') ? [f] : []; });
/** Expressions d'un document : ce que portent `expr` et `when`. */
const expressions = (x) => (x && typeof x === 'object' ? Object.entries(x).flatMap(([k, y]) => (['expr', 'when'].includes(k) && y && typeof y === 'object' && !Array.isArray(y) && !(k === 'when' && y.expr) ? [y] : expressions(y))) : []);

test('toutes les expressions des exemples reviennent à l\'identique, et presque toutes se disent en blocs', () => {
  const toutes = fichiers(join(racine, 'examples')).flatMap((f) => expressions(JSON.parse(readFileSync(f, 'utf8'))));
  assert.ok(toutes.length > 200, `${toutes.length} expressions`);
  const brutes = [];
  for (const e of toutes) {
    if (e.$ref) continue; // un schéma, pas une expression
    const arbres = ['condition', 'valeur'].map((genre) => arbreDe(e, genre));
    for (const a of arbres) assert.ok(memeExpression(expressionDe(a), e), JSON.stringify(e));
    if (arbres.every((a) => blocs(a).some((b) => b.n.v === 'brut' || b.n.c === 'brut'))) brutes.push(JSON.stringify(e));
  }
  assert.deepEqual([...new Set(brutes)], []);
});

test('ce que les blocs ne disent pas est gardé tel quel', () => {
  const e = { and: [{ '==': [{ var: 'a' }, 1] }, { missing_some: [1, ['a', 'b']] }] };
  const a = arbreDe(e, 'condition');
  assert.equal(a.lignes[1].c, 'brut');
  assert.deepEqual(expressionDe(poserA(a, '/lignes/0', undefined)), { missing_some: [1, ['a', 'b']] });
  assert.equal(arbreDe({ reduce: [{ var: 'l' }, { '*': [{ var: 'accumulator' }, 2] }, 1] }, 'valeur').v, 'brut');
});

const VOC = {
  personnes: 'rh:Agent', reglages: [{ nom: 'seuil', label: 'Seuil de validation', type: 'integer' }], roles: [], regles: [],
  objets: {
    'm:Demande': { label: 'Demande', pluriel: 'Demandes', champs: [
      { nom: 'objet', label: 'Objet', type: 'text', requis: true }, { nom: 'debut', label: 'Début', type: 'date', requis: true }, { nom: 'fin', label: 'Fin', type: 'date', requis: true },
      { nom: 'jours', label: 'Jours', type: 'integer', requis: true }, { nom: 'type', label: 'Type', type: 'enum', requis: true, valeurs: [{ code: 'ANNUEL', label: 'Congé annuel' }, { code: 'MALADIE', label: 'Maladie' }] },
      { nom: 'urgent', label: 'Urgent', type: 'boolean' }, { nom: 'salle', label: 'Salle', type: 'relation', cible: 'm:Salle' }, { nom: 'lignes', label: 'Lignes', type: 'relation', cible: 'm:Ligne', plusieurs: true }] },
    'm:Salle': { label: 'Salle', pluriel: 'Salles', champs: [{ nom: 'capacite', label: 'Capacité', type: 'integer' }] },
    'm:Ligne': { label: 'Ligne', pluriel: 'Lignes', champs: [{ nom: 'montant', label: 'Montant', type: 'amount' }] },
  },
};
const champ = (chemin) => ({ v: 'champ', chemin });
const cst = (valeur) => ({ v: 'constante', valeur });

test('une ligne change de champ, de comparaison, sans garder une valeur qui n\'a plus de sens', () => {
  const l = { c: 'compare', op: '==', a: champ('type'), b: cst('ANNUEL') };
  const parmi = changerLigne(l, { choix: 'nonparmi' }, VOC, 'm:Demande');
  assert.deepEqual(expressionDe(parmi), { '!': [{ in: [{ var: 'type' }, ['ANNUEL']] }] });
  assert.equal(comparaisonDe(parmi).choix, 'nonparmi');
  assert.deepEqual(changerLigne(parmi, { choix: '==' }, VOC, 'm:Demande'), l);
  const autre = changerLigne(l, { a: champ('jours') }, VOC, 'm:Demande');
  assert.equal(autre.b.v, 'trou');
  assert.equal(complet(autre), false);
  assert.deepEqual(utile({ c: 'groupe', mode: 'toutes', lignes: [l, autre] }).lignes, [l], 'une ligne à compléter ne compte pas encore');
  assert.deepEqual(changerLigne({ c: 'compare', op: '<=', a: champ('jours'), b: cst(3) }, { choix: 'entre' }, VOC, 'm:Demande').min, cst(3));
});

test('écrire une ligne au clavier', () => {
  const lire = (t) => { const r = lireLigne(t, VOC, 'm:Demande'); return r.erreur ?? expressionDe(r.ligne); };
  assert.deepEqual(lire('fin est après début'), { '>': [{ var: 'fin' }, { var: 'debut' }] });
  assert.deepEqual(lire('Type est maladie'), { '==': [{ var: 'type' }, 'MALADIE'] });
  assert.deepEqual(lire('type parmi congé annuel ou maladie'), { in: [{ var: 'type' }, ['ANNUEL', 'MALADIE']] });
  assert.deepEqual(lire('jours ne dépasse pas capacité de la salle'), { '<=': [{ var: 'jours' }, { var: 'salle.capacite' }] });
  assert.deepEqual(lire('jours entre 1 et 10'), { '<=': [1, { var: 'jours' }, 10] });
  assert.deepEqual(lire('jours > seuil de validation'), { '>': [{ var: 'jours' }, { setting: 'seuil' }] });
  assert.deepEqual(lire('début est au plus tôt aujourd\'hui'), { '>=': [{ var: 'debut' }, { today: [] }] });
  assert.deepEqual(lire('début avant 1/3/2027'), { '<': [{ var: 'debut' }, '2027-03-01'] });
  assert.deepEqual(lire('objet contient Réunion'), { in: ['Réunion', { var: 'objet' }] });
  assert.deepEqual(lire('salle est vide'), { '!': [{ var: 'salle' }] });
  assert.deepEqual(lire('urgent'), { var: 'urgent' });
  assert.match(lire('type est férié'), /n'est ni un champ, ni une valeur de « Type » : Congé annuel, Maladie/);
  assert.match(lire('jours > début'), /pas de même nature/);
  assert.match(lire('couleur est rouge'), /Aucun champ/);
});

test('un délai s\'écrit comme on le dit', () => {
  const lire = (t) => { const r = lireLigne(t, VOC, 'm:Demande'); return r.erreur ?? expressionDe(r.ligne); };
  const depuis = { daysBetween: [{ var: 'fin' }, { today: [] }] };
  const jusqua = { daysBetween: [{ today: [] }, { var: 'debut' }] };
  for (const t of ['quinze jours après la fin', '15 jours après fin', 'fin est passée depuis 15 jours', 'Fin remonte à au moins quinze jours']) assert.deepEqual(lire(t), { '>=': [depuis, 15] }, t);
  assert.deepEqual(lire('exactement 2 semaines après la fin'), { '==': [depuis, 14] });
  assert.deepEqual(lire('fin est passée depuis plus de 15 jours'), { '>': [depuis, 15] });
  assert.deepEqual(lire('5 jours avant le début'), { '<=': [0, jusqua, 5] });
  assert.deepEqual(lire('début est dans moins de 5 jours'), { '<=': [0, jusqua, 4] });
  assert.match(lire('15 jours après objet'), /Aucun champ/);
  // La base sait tout cela : la règle peut choisir les fiches d'un traitement planifié.
  for (const t of ['15 jours après la fin', '5 jours avant le début']) assert.deepEqual(operateursNonTraduisibles(lire(t)), [], t);
});

const cas = (...cases) => ({ cases, alors: cst('Chef') });
const tableau = (lignes, sinon = null) => ({ colonnes: [champ('type'), champ('jours')], lignes, sinon });

test('un tableau de décision s\'écrit en « if » ordinaire, et se relit', () => {
  const t = tableau([cas({ op: '==', valeur: 'MALADIE' }, null), cas(null, { op: 'entre', min: 1, max: 10 }), cas(null, null)], cst(null));
  const e = expressionDe(selonDe(t));
  assert.deepEqual(e, { if: [{ '==': [{ var: 'type' }, 'MALADIE'] }, 'Chef', { '<=': [1, { var: 'jours' }, 10] }, 'Chef', true, 'Chef', null] });
  assert.deepEqual(tableauDe(arbreDe(e, 'valeur')), t);
  assert.equal(tableauDe(arbreDe({ if: [{ or: [{ var: 'urgent' }, { '>': [{ var: 'jours' }, 3] }] }, 1, 2] }, 'valeur')), null, 'une autre forme reste en cas');
});

test('cas oubliés, lignes qui ne servent jamais', () => {
  const t = tableau([cas({ op: '==', valeur: 'MALADIE' }, null), cas({ op: '==', valeur: 'ANNUEL' }, { op: '<=', valeur: 10 }), cas({ op: '==', valeur: 'MALADIE' }, { op: '>', valeur: 5 })]);
  const a = analyserTableau(t, VOC, 'm:Demande');
  assert.deepEqual(a.trous, [{ cases: [{ op: '==', valeur: 'ANNUEL' }, { op: '>=', valeur: 11 }] }]);
  assert.deepEqual(a.jamais, [2]);
  assert.equal(rangUtile(t, 2, VOC, 'm:Demande'), 0);
  const comble = { ...t, lignes: [...t.lignes, { cases: a.trous[0].cases, alors: cst('DRH') }] };
  assert.deepEqual(analyserTableau(comble, VOC, 'm:Demande').trous, []);
  assert.deepEqual(analyserTableau({ ...t, sinon: cst('DRH') }, VOC, 'm:Demande').trous, [], '« Sinon » dit le reste');
});

test('les chemins désignent les mêmes blocs partout', () => {
  const a = arbreDe({ some: [{ var: 'lignes' }, { '>': [{ var: 'montant' }, 100] }] }, 'condition');
  for (const b of blocs(a)) assert.equal(lireA(a, b.chemin), b.n);
  assert.equal(blocs(a).find((b) => b.n.chemin === 'montant').relation, 'lignes');
});

// ---- Les huit mots de plus (docs/conception-regles-avancees.md, section 6) -------------------------------------------

const AUTRES = { '==': [{ measure: ['count', 'Demande', { and: [{ '!=': [{ var: 'id' }, { self: 'id' }] }, { '==': [{ var: 'salle' }, { self: 'salle' }] }, { '<=': [{ var: 'debut' }, { self: 'fin' }] }] }] }, 0] };

test('une mesure se lit en blocs : ses champs sont ceux des autres fiches, « ici » ceux de la fiche jugée', () => {
  const a = arbreDe(AUTRES, 'condition');
  const m = a.lignes[0].a;
  assert.deepEqual([m.v, m.mode, m.champ, m.objet, m.filtre.lignes.length], ['autres', 'count', null, 'Demande', 3]);
  const lus = blocs(a).filter((b) => b.n.v === 'champ' || b.n.v === 'ici');
  assert.ok(lus.every((b) => b.relation === '@Demande'));
  const voc = { ...VOC, module: 'm' };
  assert.equal(objetDuBloc(voc, 'm:Demande', '@Demande'), 'm:Demande');
  assert.equal(objetDuBloc(voc, 'm:Demande', '@Demande.lignes'), 'm:Ligne');
  assert.equal(objetIci(voc, 'm:Salle', '@Demande.lignes'), 'm:Salle');
  assert.equal(objetIci(voc, 'm:Salle', 'lignes'), null);
  assert.equal(natureDe({ v: 'ici', chemin: 'id' }, voc, 'm:Demande', 'm:Salle').cible, 'm:Salle');
  assert.equal(natureDe({ v: 'autres', mode: 'max', champ: 'fin', objet: 'Demande', filtre: null }, voc, 'm:Salle').famille, 'date');
  assert.deepEqual([nomCourt(voc, 'm:Demande'), nomCourt(voc, 'rh:Agent')], ['Demande', 'rh:Agent']);
  // Une somme sans champ, ou une condition vide, reste à compléter.
  assert.equal(complet({ v: 'autres', mode: 'sum', champ: null, objet: 'Demande', filtre: null }), false);
  assert.equal(complet({ ...m, filtre: { c: 'groupe', mode: 'toutes', lignes: [] } }), false);
});

test('chaque mot nouveau fait l\'aller et le retour, et se dit « est vide »', () => {
  const valeurs = [
    { measure: ['count', 'Demande'] }, { measure: ['sum:jours', 'Demande', { var: 'urgent' }] }, { measure: ['list:debut', 'rh:Agent'] },
    { workingDays: [{ var: 'debut' }, { var: 'fin' }] }, { workingDays: [{ var: 'debut' }, { var: 'fin' }, { measure: ['list:debut', 'Demande'] }] },
    { startOf: ['month', { var: 'debut' }] }, { endOf: ['year', { today: [] }] }, { datePart: ['month', { var: 'debut' }] }, { normalize: [{ var: 'objet' }] },
  ];
  for (const e of valeurs) {
    const a = arbreDe(e, 'valeur');
    assert.ok(!blocs(a).some((b) => b.n.v === 'brut' || b.n.c === 'brut'), JSON.stringify(e));
    assert.ok(memeExpression(expressionDe(a), e), JSON.stringify(e));
    assert.equal(arbreDe({ '!': [e] }, 'condition').lignes[0].c, 'vide');
  }
  assert.equal(arbreDe({ unique: [{ map: [{ var: 'lignes' }, { var: 'montant' }] }] }, 'condition').lignes[0].c, 'sansDoublon');
});

test('« le même » se tape dans la condition d\'une mesure, et un texte simplifié se compare à un texte simplifié', () => {
  assert.deepEqual(expressionDe(lireLigne('Salle est la même', VOC, 'm:Demande', 'm:Demande').ligne), { '==': [{ var: 'salle' }, { self: 'salle' }] });
  assert.ok(lireLigne('Salle est la même', VOC, 'm:Demande').erreur);
  assert.ok(lireLigne('Capacité est la même', VOC, 'm:Salle', 'm:Demande').erreur);
  const l = changerLigne({ c: 'compare', op: '==', a: champ('objet'), b: cst('Été') }, { a: { v: 'normalise', de: champ('objet') } }, VOC, 'm:Demande');
  assert.deepEqual(expressionDe(l), { '==': [{ normalize: [{ var: 'objet' }] }, { normalize: ['Été'] }] });
  assert.deepEqual(changerLigne(l, { a: champ('objet') }, VOC, 'm:Demande').b, cst('Été'));
});
