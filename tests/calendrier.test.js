// Vecteurs de conformité du calendrier (tests/vecteurs/calendrier.json) rejoués par le module commun
// src/calendrier.js : fenêtres, filtre de fenêtre et requête de liste, jours d'un élément, ordre et
// empilement des éléments, ordre des lignes d'un planning, rang des couleurs (docs/metamodele.md,
// « Calendrier » ; docs/contrat-api.md, « Calendrier »). Le filtre de fenêtre est aussi joué sur des
// enregistrements par l'évaluateur de référence, et reste dans le sous-ensemble traduisible.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  fenetre, filtreDeFenetre, requeteCalendrier, joursDElement, comparerElements, empiler, ordonnerLignes, rangCouleur, lirePeriode, ajouterJours, jourDeSemaine,
} from '../src/calendrier.js';
import { evaluer, estVrai, operateursNonTraduisibles } from '../src/evaluation.js';

const V = JSON.parse(readFileSync(new URL('./vecteurs/calendrier.json', import.meta.url), 'utf8'));

describe('vecteurs du calendrier (tests/vecteurs/calendrier.json)', () => {
  for (const v of V.fenetres) test(v.nom, () => assert.deepEqual(fenetre(v.vue, v.jour, v.precedente ? { precedente: v.precedente } : {}), v.attendu));
  for (const v of V.filtres) test(v.nom, () => assert.deepEqual(filtreDeFenetre(v.periode, v.debut, v.fin), v.attendu));
  for (const v of V.requetes) test(v.nom, () => assert.deepEqual(requeteCalendrier(v.composant, v.membres, { debut: v.debut, fin: v.fin }), v.attendu));
  for (const v of V.jours) test(v.nom, () => assert.deepEqual(joursDElement(v.debut, v.fin, v.type, v.fuseau ?? 'UTC'), v.attendu));
  for (const v of V.ordre) test(v.nom, () => assert.deepEqual([...v.elements].sort(comparerElements).map((e) => e.id), v.attendu));
  for (const v of V.empilement) test(v.nom, () => assert.deepEqual(empiler(v.elements), v.attendu));
  for (const v of V.lignes) test(v.nom, () => assert.deepEqual(ordonnerLignes(v.membre, v.valeurs), v.attendu));
  for (const v of V.couleurs) test(v.nom, () => assert.equal(rangCouleur(v.code, v.codes), v.attendu));
});

describe('tenue des vecteurs du calendrier', () => {
  test('les noms sont uniques', () => {
    const noms = Object.values(V).flat().map((v) => v.nom);
    assert.deepEqual(noms.filter((n, i) => noms.indexOf(n) !== i), []);
  });
  test('chaque filtre attendu reste dans le sous-ensemble traduisible en requête', () => {
    for (const v of [...V.filtres, ...V.requetes.map((r) => ({ ...r, attendu: r.attendu.filter }))]) {
      const sansRegle = JSON.parse(JSON.stringify(v.attendu), (k, x) => (x && typeof x === 'object' && !Array.isArray(x) && 'rule' in x ? true : x));
      assert.deepEqual(operateursNonTraduisibles(sansRegle), [], v.nom);
    }
  });
});

describe('fenêtre : sémantique du filtre', () => {
  // Une date-heure dont la fin vaut le début de la fenêtre n'y est pas (fin exclue) ; une date dont la fin vaut le premier jour y est.
  const dans = (filtre, donnees, fuseau = 'Africa/Dakar') => estVrai(evaluer(filtre, { donnees, fuseau }));
  test('dates : fin incluse, chevauchement', () => {
    const f = filtreDeFenetre({ from: 'd', to: 'f', type: 'date', toObligatoire: true }, '2027-01-01', '2027-01-31');
    assert.equal(dans(f, { d: '2026-12-21', f: '2026-12-31' }), false);
    assert.equal(dans(f, { d: '2026-12-28', f: '2027-01-01' }), true);
    assert.equal(dans(f, { d: '2027-01-31', f: '2027-02-02' }), true);
    assert.equal(dans(f, { d: '2027-02-01', f: '2027-02-02' }), false);
  });
  test('dates-heures : fin exclue, bornes lues dans le fuseau de l\'application', () => {
    const f = filtreDeFenetre({ from: 'd', to: 'f', type: 'datetime', toObligatoire: true }, '2027-01-04', '2027-01-10');
    assert.equal(dans(f, { d: '2027-01-03T22:00:00Z', f: '2027-01-04T00:00:00Z' }), false);
    assert.equal(dans(f, { d: '2027-01-03T23:00:00Z', f: '2027-01-04T01:00:00Z' }), true);
    assert.equal(dans(f, { d: '2027-01-10T23:00:00Z', f: '2027-01-11T02:00:00Z' }), true);
    assert.equal(dans(f, { d: '2027-01-11T00:00:00Z', f: '2027-01-11T01:00:00Z' }), false);
    // À Porto-Novo (UTC+1), minuit du 4 janvier est 23:00 UTC le 3.
    assert.equal(dans(f, { d: '2027-01-03T22:00:00Z', f: '2027-01-03T23:30:00Z' }, 'Africa/Porto-Novo'), true);
  });
  test('fin facultative : un élément sans fin est un jour ou un instant', () => {
    const f = filtreDeFenetre({ from: 'd', to: 'f', type: 'date' }, '2027-01-04', '2027-01-10');
    assert.equal(dans(f, { d: '2027-01-05', f: null }), true);
    assert.equal(dans(f, { d: '2027-01-02', f: null }), false);
  });
});

describe('outils de dates du calendrier', () => {
  test('période écrite en clair', () => {
    assert.deepEqual(lirePeriode('2027-01-04/2027-01-10'), { debut: '2027-01-04', fin: '2027-01-10' });
    assert.equal(lirePeriode('2027-01-10/2027-01-04'), null);
    assert.equal(lirePeriode('2027-02-30/2027-03-01'), null);
    assert.equal(lirePeriode('janvier'), null);
  });
  test('jours et semaines', () => {
    assert.equal(ajouterJours('2027-02-28', 1), '2027-03-01');
    assert.equal(ajouterJours('2028-02-28', 1), '2028-02-29');
    assert.equal(jourDeSemaine('2027-01-04'), 1);
    assert.equal(jourDeSemaine('2027-01-10'), 7);
  });
});
