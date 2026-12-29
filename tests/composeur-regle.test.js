// Composeur de règles (src/studio/composeur-regle.js, tableau-decision.js) : l'aller-retour de toutes les expressions des
// exemples, les gestes sur une ligne, la saisie au clavier, et ce qu'un tableau de décision oublie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arbreDe, blocs, changerLigne, comparaisonDe, complet, expressionDe, lireA, lireLigne, memeExpression, poserA, utile } from '../src/studio/composeur-regle.js';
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
