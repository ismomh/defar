// Les sept défauts de l'essai du studio par un analyste (1er janvier 2027) : chacun se refait ici par les opérations
// que la page envoie.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition } from '../src/edition.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { genererDepuisObjet } from '../src/generation-objet.js';
import { MODELES_FOURNIS } from '../src/modeles-cycle.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { releverSensibles } from '../src/sensibles.js';
import { ficheElement } from '../src/studio/fiches.js';

const projet = (nom, dossier = 'examples') => ouvrirEspace(`${dossier}/${nom}`, { catalogue: 'examples/catalogue' });
const avec = (espace, ops) => ({ ...appliquerOperations(espace, ops).espace, dossier: espace.dossier });
const salles = projet('gestion-salles');
const C = { module: 'reservations', fonctionnalite: 'reserver-salle' };
const cycle = (e) => e.fichiers.get('modules/reservations/features/reserver-salle/workflow.json');
const sansAnomalie = async (espace, ops) => { const p = await proposer(espace, ops); assert.deepEqual(p.introduites, [], formaterAnomalies(p.introduites)); return p; };
const codes = async (espace, ops) => (await proposer(espace, ops)).introduites.map((a) => a.code);

describe('1. une condition qui est un texte', () => {
  test('est refusée, et la phrase dit comment appliquer la règle', async () => {
    const { introduites } = await proposer(salles, [
      { op: 'ajouterRegle', ...C, regle: 'grande', definition: { label: 'Grande réunion', usage: 'condition', entity: 'Reservation', expr: { '>': [{ var: 'participants' }, 20] } } },
      { op: 'modifierTransition', ...C, transition: 'soumettre', changements: { when: 'grande' } },
    ]);
    const a = introduites.find((x) => x.code === 'condition-constante');
    assert.match(a.message, /\{ "rule": "grande" \}/);
    assert.equal(a.chemin.endsWith('/when'), true);
  });
  test('appliquée par son nom de règle, elle passe', () => sansAnomalie(salles, [
    { op: 'ajouterRegle', ...C, regle: 'grande', definition: { label: 'Grande réunion', usage: 'condition', entity: 'Reservation', expr: { '>': [{ var: 'participants' }, 20] } } },
    { op: 'modifierTransition', ...C, transition: 'soumettre', changements: { when: { rule: 'grande' } } },
  ]));
});

describe('2. états où la fiche se modifie', () => {
  const sans = avec(salles, [{ op: 'remplacer', fichier: 'modules/reservations/features/reserver-salle/workflow.json', chemin: '/editableStates', valeur: ['BROUILLON'] }]);
  delete cycle(sans).editableStates; // un cycle créé sans rien dire : seul le départ se modifie
  const regler = (code, modifiable, e = sans) => avec(e, [{ op: 'modifierEtat', ...C, code, changements: { modifiable } }]);
  test('un état de plus ne verrouille pas l\'état de départ', () => {
    assert.deepEqual(cycle(regler('SOUMISE', true)).editableStates, ['BROUILLON', 'SOUMISE']);
    assert.equal(cycle(regler('BROUILLON', true)).editableStates, undefined);
  });
  test('un nouvel état modifiable non plus', () => assert.deepEqual(cycle(avec(sans, [{ op: 'ajouterEtat', ...C, code: 'A_COMPLETER', modifiable: true }])).editableStates, ['BROUILLON', 'A_COMPLETER']));
  test('l\'état de départ peut se fermer, et l\'application le ferme', async () => {
    const e = regler('BROUILLON', false);
    assert.deepEqual(cycle(e).editableStates, []);
    await sansAnomalie(sans, [{ op: 'modifierEtat', ...C, code: 'BROUILLON', changements: { modifiable: false } }]);
  });
  test('la relecture part du vrai départ, sans parler de « tous les états »', () => {
    const releves = JSON.stringify(releverSensibles(sans, regler('SOUMISE', true)));
    assert.match(releves, /se modifie dans davantage d'états/);
    assert.match(releves, /« Brouillon »/);
    assert.doesNotMatch(releves, /tous les états/);
  });
});

describe('5. lecture des objets liés', () => {
  const M = 'demandes';
  const depart = () => avec(projet('demande-a-valider', 'src/studio-web/modeles'), [
    { op: 'ajouterEntite', module: M, entite: 'Pays', definition: { label: { singular: 'Pays', plural: 'Pays' }, display: 'nom', attributes: { nom: { type: 'text', label: 'Nom' } } } },
    { op: 'ajouterEntite', module: M, entite: 'Mission', definition: { label: { singular: 'Mission', plural: 'Missions' }, display: 'objet', attributes: { objet: { type: 'text' } }, relations: { pays: { kind: 'manyToOne', target: 'Pays', label: 'Pays' } } } },
  ]);
  test('« Générer… » donne la lecture de ce que la fiche montre, du module et du catalogue', async () => {
    const espace = depart();
    const modele = Object.values(MODELES_FOURNIS)[0];
    const r = genererDepuisObjet(espace, { module: M, entite: 'Mission', modele, acteurs: Object.fromEntries(modele.actors.map((a) => [a.id, { nouveau: `${a.label} de mission` }])), ecrans: [{ forme: 'form' }, { forme: 'list' }], menu: null });
    assert.deepEqual((await proposer(espace, r.operations)).introduites.filter((a) => a.gravite === 'erreur'), []);
    const roles = r.apres.fichiers.get(`modules/${M}/roles.json`).roles;
    for (const n of r.nouveaux) {
      assert.equal(roles[n.nom].entities.Pays, 'read');
      assert.ok(r.apres.fichiers.get('app.json').roles[n.applicatif].includes.includes('rh-socle:lecteur'), n.label);
    }
  });
  test('les rôles exportés par un module du catalogue se proposent', () => {
    const e = depart();
    const f = ficheElement(e, { sorte: 'droitsApplication' }, { index: indexDesUtilisations(e) });
    const r = f.rolesDisponibles.find((x) => x.cle === 'rh-socle:lecteur');
    assert.equal(r.label, 'Lecteur RH');
    assert.equal(r.moduleLabel, 'Socle RH');
    assert.equal(r.catalogue, true);
  });
});

describe('6. donnée de référence d\'un objet sans clé', () => {
  const E = { module: 'reservations', entite: 'Pays' };
  const base = avec(salles, [{ op: 'ajouterEntite', ...E, definition: { label: { singular: 'Pays', plural: 'Pays' }, attributes: { nom: { type: 'text', label: 'Nom' }, note: { type: 'text', multiline: true, label: 'Note' } } } }]);
  const ligne = { op: 'ajouterEnregistrement', module: E.module, jeu: 'pays-reference', entite: 'Pays', sorte: 'seed', valeurs: { nom: 'Sénégal' } };
  test('le champ qui la reconnaît se choisit dans la même saisie', async () => {
    const { espace } = await sansAnomalie(base, [{ op: 'modifierEntite', ...E, changements: { key: 'nom' } }, ligne]);
    const pays = espace.fichiers.get('modules/reservations/domain.json').entities.Pays;
    assert.equal(pays.key, 'nom');
    assert.deepEqual([pays.attributes.nom.required, pays.attributes.nom.unique], [true, true]);
  });
  test('un champ qui ne s\'y prête pas est refusé, et une clé posée ne se change plus', () => {
    const refus = (e, key, code) => assert.throws(() => appliquerOperations(e, [{ op: 'modifierEntite', ...E, changements: { key } }]), (x) => x instanceof ErreurEdition && x.code === code);
    refus(base, 'note', 'cle-impossible');
    refus(base, 'inconnu', 'parametres-invalides');
    refus(avec(base, [{ op: 'modifierEntite', ...E, changements: { key: 'nom' } }]), 'note', 'propriete-reservee');
  });
});

describe('7. un calcul qui se sert de lui-même', () => {
  const E = { module: 'reservations', entite: 'Reservation' };
  const calcul = (attribut, expr) => ({ op: 'ajouterAttribut', ...E, attribut, definition: { type: 'integer', label: attribut, computed: { description: 'x', expr } } });
  test('seul, par un autre calcul, ou par une règle', async () => {
    assert.deepEqual(await codes(salles, [calcul('a', { '+': [{ var: 'a' }, 1] })]), ['cycle-de-calculs']);
    assert.deepEqual(await codes(salles, [calcul('a', { '+': [{ var: 'b' }, 1] }), calcul('b', { var: 'a' })]), ['cycle-de-calculs', 'cycle-de-calculs']);
    assert.deepEqual((await codes(salles, [
      { op: 'ajouterRegle', ...C, regle: 'double', definition: { label: 'Double', usage: 'computation', entity: 'Reservation', expr: { '*': [{ var: 'a' }, 2] } } }, calcul('a', { rule: 'double' }),
    ])).filter((c) => c === 'cycle-de-calculs'), ['cycle-de-calculs']);
  });
  test('un calcul qui en lit un autre, sans retour, passe', async () => {
    assert.deepEqual(await codes(salles, [calcul('a', { var: 'participants' }), calcul('b', { var: 'a' })]), []);
  });
});
