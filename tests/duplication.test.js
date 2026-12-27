// Dupliquer une fonctionnalité (src/duplication.js) : la copie est valide, ses scénarios passent, et rien ne change dans
// l'original.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirEspace } from '../src/espace.js';
import { proposer } from '../src/edition.js';
import { CLES_DES_ECRANS, CLES_TRADUITES, departDeLaCopie, dupliquerFonctionnalite } from '../src/duplication.js';
import { copiePossible, preparerCopie } from '../src/studio/copie-fonctionnalite.js';

const projet = (nom) => ouvrirEspace(`examples/${nom}`, { catalogue: 'examples/catalogue' });
const VEHICULE = { nom: 'reserver-vehicule', label: 'Réserver un véhicule', objet: 'ReservationVehicule', singulier: 'Réservation de véhicule', pluriel: 'Réservations de véhicule' };
const COPIE = { nom: 'copie-test', label: 'Copie test', objet: 'CopieTest', singulier: 'Copie test', pluriel: 'Copies test' };

test('un formulaire avec son circuit : la copie est valide et n\'écrit que du neuf', async () => {
  const espace = projet('gestion-salles');
  const { operations, repris, remarques } = dupliquerFonctionnalite(espace, { module: 'reservations', fonctionnalite: 'reserver-salle', copie: VEHICULE });
  const r = await proposer(espace, operations);
  assert.deepEqual(r.introduites.filter((a) => a.gravite === 'erreur'), []);
  const lire = (f) => r.espace.fichiers.get(`modules/reservations/${f}`);
  // La validation, faite ailleurs sur le même objet, est reprise avec elle.
  assert.deepEqual(repris[0], { sorte: 'fonctionnalités', noms: ['Réserver un véhicule', lire('module.json').features.at(-1) && r.espace.fichiers.get(`modules/reservations/features/${lire('module.json').features.at(-1)}/feature.json`).label] });
  const { Reservation, ReservationVehicule } = lire('domain.json').entities;
  assert.deepEqual(Object.keys(ReservationVehicule.attributes), Object.keys(Reservation.attributes), 'les membres gardent leur nom');
  assert.equal(ReservationVehicule.relations.salle.inverse, undefined, 'l\'inverse reste à l\'original');
  const cycle = lire('features/reserver-vehicule/workflow.json');
  assert.equal(cycle.entity, 'ReservationVehicule');
  assert.ok(!JSON.stringify(cycle).includes('"ReservationValidee"'), 'l\'événement émis est celui de la copie');
  assert.equal(cycle.transitions.length, lire('features/reserver-salle/workflow.json').transitions.length);
  assert.ok(remarques.some((x) => x.startsWith('Calculs et règles écrits par un développeur')));
  // L'original : ses fichiers sont ceux d'avant.
  for (const [f, d] of espace.fichiers) if (/features\/(reserver-salle|valider-reservation)\//.test(f)) assert.deepEqual(r.espace.fichiers.get(f), d, f);
  assert.deepEqual(Reservation, espace.fichiers.get('modules/reservations/domain.json').entities.Reservation);
});

test('les états de la copie lui appartiennent', () => {
  const espace = projet('pilote-formulaires');
  const { operations } = dupliquerFonctionnalite(espace, { module: 'formulaires', fonctionnalite: 'niveau-acces', copie: COPIE });
  const liste = operations.find((o) => o.op === 'ajouterEnumeration');
  const objet = operations.findLast((o) => o.op === 'ajouterEntite');
  assert.notEqual(liste.enumeration, 'StatutDemande');
  assert.equal(objet.definition.attributes.statut.enum, liste.enumeration);
  assert.equal(objet.definition.attributes.niveauDemande.enum, 'NiveauHabilitation', 'les autres listes restent communes');
});

for (const [nom, module, fonctionnalite, combien] of [
  ['pilote-formulaires', 'formulaires', 'titres-transport', 8], ['epreuve-cloisonnement', 'acces', 'demander-materiel', 10], ['epreuve-documents', 'materiel', 'demander-sortie', 21],
]) {
  test(`${nom} : ce que la copie reprend passe`, async () => {
    const r = await preparerCopie(projet(nom), { module, fonctionnalite, copie: COPIE });
    assert.equal(r.refus, null);
    assert.equal(r.repris.find((x) => x.sorte === 'scénarios').noms.length, combien);
    assert.ok(!r.remarques.some((x) => x.includes('échouent')));
  });
}

test('un scénario qui échoue sur la copie est nommé, pas proposé ; un scénario tenu à l\'écart n\'est jamais cité', async () => {
  const espace = projet('gestion-salles');
  const r = await preparerCopie(espace, { module: 'reservations', fonctionnalite: 'reserver-salle', copie: VEHICULE });
  assert.match(r.remarques.at(-1), /^Scénarios qui échouent sur la copie, non repris : /);
  assert.equal(r.operations.filter((o) => o.op === 'ajouterScenario').length, r.repris.find((x) => x.sorte === 'scénarios').noms.length);
  const caches = [...espace.fichiers].flatMap(([f, d]) => (f.endsWith('/scenarios.json') ? d.scenarios.filter((s) => s.holdout) : []));
  assert.ok(caches.length > 0);
  const texte = JSON.stringify(r);
  for (const s of caches) assert.ok(!texte.includes(s.id) && !texte.includes(s.label), s.id);
});

test('ce qui ne se duplique pas le dit', async () => {
  const espace = projet('gestion-salles');
  const ailleurs = departDeLaCopie(espace, 'reservations', 'valider-reservation');
  assert.equal(ailleurs.principale.nom, 'reserver-salle');
  assert.match(departDeLaCopie(espace, 'reservations', 'gerer-salles').empeche, /objet à elle/);
  assert.throws(() => departDeLaCopie(espace, 'reservations', 'inconnue'), /n'existe pas/);
  assert.ok(copiePossible(espace, { module: 'reservations', nom: 'reserver-salle' }).pris.objets.includes('Salle'));
  const refus = async (copie) => (await preparerCopie(espace, { module: 'reservations', fonctionnalite: 'reserver-salle', copie: { ...VEHICULE, ...copie } })).refus;
  assert.equal((await refus({ objet: 'Salle' })).champ, 'objet');
  assert.equal((await refus({ nom: 'gerer-salles' })).champ, 'nom');
  assert.equal((await refus({ singulier: ' ' })).champ, 'singulier');
  assert.ok((await preparerCopie(espace, { module: 'reservations', fonctionnalite: 'valider-reservation', copie: VEHICULE })).refus);
});

test('toute propriété qui nomme un écran est traduite', () => {
  for (const c of CLES_DES_ECRANS) assert.ok(CLES_TRADUITES.includes(c), c);
});
