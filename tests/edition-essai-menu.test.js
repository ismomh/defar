// Opérations typées des pages « Application » et « Jeu d'essai » du studio (docs/edition.md) : enregistrements d'essai,
// personas, entrées et groupes du menu ; chacune avec un cas valide, ses refus codés et la fiche d'où elle part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace, clonerEspace } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition } from '../src/edition.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { operationDansElement } from '../src/assistant/outils.js';
import { ficheElement } from '../src/studio/fiches.js';
import { indexDesUtilisations } from '../src/utilisations.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const ouvrir = (nom) => ouvrirEspace(join(racine, 'examples', nom), { catalogue: join(racine, 'examples/catalogue') });
const achats = ouvrir('suivi-achats');
const conges = ouvrir('conges');
const lire = (espace, f) => espace.fichiers.get(f);

async function valide(espace, operations) {
  const p = await proposer(espace, operations);
  assert.deepEqual(p.introduites, [], formaterAnomalies(p.introduites));
  assert.ok(p.changements.length && p.changements.every((c) => c.resume), 'chaque changement a sa phrase');
  return p;
}
function refus(espace, operation, code) {
  assert.throws(() => appliquerOperations(espace, [operation]), (e) => {
    assert.ok(e instanceof ErreurEdition, String(e));
    assert.equal(e.code, code, `${operation.op} : ${e.message}`);
    return true;
  });
}

test('enregistrements : modifiés et supprimés par leur rang, gardés par ce qu\'on a lu', async () => {
  const jeu = 'fournisseurs';
  const lignes = lire(achats, `modules/achats/data/${jeu}.json`).rows;
  const nom = Object.keys(lignes[0]).find((k) => typeof lignes[0][k] === 'string' && /nom|raison|label|libelle/i.test(k));
  const base = { module: 'achats', jeu, position: 0, attendu: lignes[0] };
  await valide(achats, [{ op: 'modifierEnregistrement', ...base, changements: { [nom]: 'Fournisseur fictif' } }]);
  refus(achats, { op: 'modifierEnregistrement', ...base, attendu: { [nom]: 'autre' }, changements: { [nom]: 'X' } }, 'position-perimee');
  refus(achats, { op: 'supprimerEnregistrement', ...base, position: 900 }, 'position-perimee');
  refus(achats, { op: 'supprimerEnregistrement', ...base, jeu: 'absent' }, 'jeu-inconnu');
  // Un enregistrement garde au moins une valeur ; le dernier supprimé emporte son jeu.
  refus(achats, { op: 'modifierEnregistrement', ...base, changements: Object.fromEntries(Object.keys(lignes[0]).map((k) => [k, null])) }, 'parametres-invalides');
  const d = lire(conges, 'trial.json').data.find((x) => x.rows.length === 1) ?? lire(conges, 'trial.json').data[0];
  const copie = clonerEspace(conges);
  appliquerDans(copie, d.rows.map(() => null).map((_, i) => ({ op: 'supprimerEnregistrement', entite: d.entity, position: 0, attendu: d.rows[i] })), (r) => {
    assert.ok(!(lire(r, 'trial.json').data ?? []).some((x) => x.entity === d.entity));
  });
});

/** Applique puis rend l'espace obtenu à la vérification, quelle que soit la forme du résultat. */
function appliquerDans(espace, operations, verifier) {
  const r = appliquerOperations(espace, operations);
  verifier(r?.fichiers ? r : r?.espace ?? espace);
}

test('personas : supprimés sauf le dernier, qui emporte un jeu d\'essai sans rien d\'autre', () => {
  const personas = Object.keys(lire(conges, 'trial.json').personas);
  appliquerDans(clonerEspace(conges), [{ op: 'supprimerPersona', persona: personas[0] }], (r) => assert.ok(!lire(r, 'trial.json').personas[personas[0]]));
  refus(conges, { op: 'supprimerPersona', persona: 'absent' }, 'persona-inconnu');
  const seul = clonerEspace(conges);
  const t = lire(seul, 'trial.json');
  t.personas = { [personas[0]]: t.personas[personas[0]] };
  refus(seul, { op: 'supprimerPersona', persona: personas[0] }, 'dernier-persona');
  delete t.data;
  delete t.services;
  appliquerDans(seul, [{ op: 'supprimerPersona', persona: personas[0] }], (r) => assert.equal(lire(r, 'trial.json'), undefined));
});

test('menu : entrée modifiée et supprimée, avec les groupes qui la citent ; groupe renommé, vidé, supprimé', async () => {
  const e = { module: 'achats', fonctionnalite: 'receptionner', entree: 'receptions' };
  await valide(achats, [{ op: 'modifierEntreeMenu', ...e, changements: { label: 'Livraisons', icon: null } }]);
  refus(achats, { op: 'modifierEntreeMenu', ...e, entree: 'absente', changements: { label: 'X' } }, 'entree-menu-inconnue');
  refus(achats, { op: 'modifierEntreeMenu', ...e, changements: { label: null } }, 'parametres-invalides');
  await valide(achats, [{ op: 'supprimerEntreeMenu', ...e }]);
  appliquerDans(clonerEspace(achats), [{ op: 'supprimerEntreeMenu', ...e }], (r) => {
    assert.ok(!JSON.stringify(lire(r, 'app.json').menu).includes('achats:receptions'));
    assert.equal(lire(r, 'modules/achats/features/receptionner/feature.json').menu, undefined);
  });
  await valide(achats, [{ op: 'modifierGroupeMenu', groupe: 'Achats', changements: { group: 'Mes achats', items: ['achats:mes-demandes'] } }]);
  refus(achats, { op: 'modifierGroupeMenu', groupe: 'Achats', changements: { group: 'Pilotage' } }, 'groupe-existant');
  refus(achats, { op: 'modifierGroupeMenu', groupe: 'Achats', changements: { items: [] } }, 'parametres-invalides');
  refus(achats, { op: 'supprimerGroupeMenu', groupe: 'Absent' }, 'groupe-inconnu');
  await valide(achats, [{ op: 'supprimerGroupeMenu', groupe: 'Pilotage' }]);
});

test('chaque saisie part de sa fiche : ni l\'application ni le jeu d\'essai n\'écrivent ailleurs', () => {
  const application = { sorte: 'application' };
  const essai = { sorte: 'jeuEssai' };
  const donnees = { sorte: 'donnees', module: 'achats', nom: 'Fournisseur' };
  const groupe = { op: 'supprimerGroupeMenu', groupe: 'Pilotage' };
  const persona = { op: 'supprimerPersona', persona: 'x' };
  const lignes = lire(achats, 'modules/achats/data/fournisseurs.json').rows;
  const ligne = { op: 'supprimerEnregistrement', module: 'achats', jeu: 'fournisseurs', position: 0, attendu: lignes[0] };
  assert.ok(operationDansElement(groupe, application, achats));
  assert.ok(!operationDansElement(groupe, essai, achats));
  assert.ok(operationDansElement(persona, essai, achats));
  assert.ok(!operationDansElement(persona, application, achats));
  assert.ok(operationDansElement(ligne, donnees, achats));
  assert.ok(!operationDansElement({ ...ligne, jeu: 'categories' }, donnees, achats), 'un jeu d\'un autre objet');
  assert.ok(!operationDansElement(ligne, application, achats));
});

test('fiches : application, jeu d\'essai et données d\'un objet, dont celles du catalogue', () => {
  const index = indexDesUtilisations(achats);
  const fiche = (e) => ficheElement(achats, e, { index });
  const a = fiche({ sorte: 'application', nom: 'application' });
  assert.deepEqual(a.modules.map((m) => m.nom).sort(), ['achats', 'budget']);
  assert.ok(a.empreinteElement);
  assert.deepEqual(a.menu.map((g) => g.groupe), ['Achats', 'Pilotage', 'Administration']);
  assert.ok(a.entrees.find((e) => e.cle === 'achats:receptions').groupes.includes('Achats'));
  const j = fiche({ sorte: 'jeuEssai', nom: 'essai' });
  assert.ok(j.personas.length && j.personnes.length);
  const d = fiche({ sorte: 'donnees', module: 'achats', nom: 'DemandeAchat' });
  assert.equal(d.champs.find((c) => c.nom === 'lignes').type, 'lignes');
  assert.ok(d.champs.find((c) => c.nom === 'demandeur').options.length);
  assert.ok(fiche({ sorte: 'donnees', module: 'rh-socle', nom: 'Agent' }).enregistrements.some((e) => e.origine === 'catalogue'));
  assert.throws(() => fiche({ sorte: 'donnees', module: 'achats', nom: 'Absente' }));
});
