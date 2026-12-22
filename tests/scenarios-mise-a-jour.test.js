// Scénarios de mise à jour (docs/conception-mise-a-jour.md, M11) : lecture de releases/scenarios.json, jeu à cheval sur
// deux versions avec une cible simulée (deux moteurs de référence sans migration), bon, et suite à la mise en service. Sur
// une vraie base : cibles/spring-react/outils/mise-a-jour-bout-en-bout.mjs.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decrireMiseAJour, miseAJourEnMarkdown } from '../src/fabrication/bon-mise-a-jour.js';
import { creerApi } from '../src/execution/api.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { jouerMiseAJour, scenariosDeMiseAJour } from '../src/mise-a-jour/scenarios.js';
import { declarerEnService, deciderMiseAJour, preparerVersion } from '../src/mise-a-jour/versions.js';
import { decrireReserve } from '../src/studio/reserves.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const catalogue = join(racine, 'examples/catalogue');
const CIRCUIT = 'reservations:reserver-salle/workflow.valider';
let temporaire; let dossier; let resolu;
const fichier = () => join(dossier, 'releases/scenarios.json');
const ecrire = (chemin, doc) => writeFileSync(chemin, JSON.stringify(doc, null, 2));
const modifier = (nom, f) => { const doc = JSON.parse(readFileSync(join(dossier, nom), 'utf8')); f(doc); ecrire(join(dossier, nom), doc); };
const demande = {
  id: 'demande-en-cours', module: 'reservations', label: 'Une demande soumise avant la mise à jour garde son demandeur', covers: [CIRCUIT],
  before: [{ as: 'awa', create: 'Reservation', name: 'reunion', with: { objet: 'Réunion', salle: 'Baobab', debut: '2027-01-11T09:00', fin: '2027-01-11T10:30', participants: 8 } }],
  after: [{ as: 'awa', read: 'reunion', expect: { values: { demandeur: 'A001' } } }],
};
const refus = (motif) => (e) => { assert.equal(e.code, 'scenarios-de-mise-a-jour-invalides', e.message); assert.match(e.message, motif); return true; };

before(async () => {
  temporaire = mkdtempSync(join(tmpdir(), 'defar-test-scenarios-maj-'));
  dossier = join(temporaire, 'salles');
  cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  await preparerVersion(dossier, { catalogue });
  declarerEnService(dossier, '0.1.0');
  modifier('app.json', (a) => { a.version = '0.2.0'; });
  modifier('modules/reservations/features/reserver-salle/workflow.json', (w) => { Object.values(w.approvals)[0].steps.unshift({ label: 'Sécurité', approver: { role: 'gestionnaire' } }); });
  const { plan } = await preparerVersion(dossier, { catalogue });
  deciderMiseAJour(dossier, { question: plan.lines.find((l) => l.question).question, choix: 'finish', par: 'Awa Exemple' });
  resolu = resoudreProjet(await chargerProjet(dossier, { catalogue }));
});
after(() => rmSync(temporaire, { recursive: true, force: true }));

test('un fichier qui ne va pas avec cette mise à jour est refusé, et dit pourquoi', () => {
  assert.deepEqual(scenariosDeMiseAJour(dossier), []);
  for (const [document, motif] of [
    [{ from: '0.0.9', scenarios: [demande] }, /partent de la version 0\.0\.9, la version en service est la 0\.1\.0/],
    [{ from: '0.1.0', scenarios: [demande, demande] }, /deux scénarios s'appellent « demande-en-cours »/],
    [{ from: '0.1.0', scenarios: [{ ...demande, covers: ['reservations:ailleurs.valider'] }] }, /que cette mise à jour ne change pas/],
    [{ from: '0.1.0', scenarios: [{ ...demande, before: [{ as: 'awa', import: 'agents', file: 'agents.csv' }] }] }, /une reprise de données ne se joue pas/],
    [{ from: '0.1.0', scenarios: [{ ...demande, after: [] }] }, /\/scenarios\/0\/after/],
  ]) {
    ecrire(fichier(), document);
    assert.throws(() => scenariosDeMiseAJour(dossier), refus(motif));
  }
  writeFileSync(fichier(), '{');
  assert.throws(() => scenariosDeMiseAJour(dossier), refus(/JSON lisible/));
});

test('les étapes d\'avant vont à la version en service, celles d\'après à la nouvelle, sur les mêmes données', async () => {
  ecrire(fichier(), { from: '0.1.0', scenarios: [demande] });
  const journal = [];
  const moteurs = new Map();
  let garde;
  const lancer = (nom, moteur) => { journal.push(`démarre ${nom}`); moteurs.set(nom, moteur); return { url: nom, arreter: async () => journal.push(`arrête ${nom}`) }; };
  const cible = {
    nom: 'simulee', historique: true,
    essaiDeMiseAJour: async ({ depart }) => ({
      avant: async () => { garde = creerMoteur(depart.modele, { essai: depart.essai, ressources: depart.ressources, implementations: new Map() }); garde.reinitialiser(); return lancer('avant', garde); },
      apres: async (instant) => { journal.push(instant); return lancer('apres', garde); },
    }),
  };
  const jouer = (c) => jouerMiseAJour({ cible: c, dossierProjet: dossier, catalogue, sortie: temporaire, ...resolu, transport: (nom) => transportLocal(creerApi(moteurs.get(nom))) });
  const bilan = await jouer(cible);
  assert.deepEqual(bilan.resultats.map((r) => [r.ok, r.etapes.map((e) => e.action)]), [[true, ['create reservations:Reservation', 'mise à jour', 'read reservations:Reservation']]], JSON.stringify(bilan));
  assert.equal(journal.length, 5);
  assert.deepEqual([...journal.slice(0, 2), ...journal.slice(3)], ['démarre avant', 'arrête avant', 'démarre apres', 'arrête apres']);
  assert.match(journal[2], /^2027-/);

  const reserves = (scenarios) => decrireMiseAJour({ dossierProjet: dossier, modele: resolu.modele, scenarios }).reserves.filter((r) => /scénario/.test(r));
  assert.deepEqual(reserves(bilan), [], 'le circuit changé est éprouvé');
  assert.equal(reserves({ resultats: bilan.resultats.map((r) => ({ ...r, ok: false })) }).length, 1, 'un scénario en échec n\'éprouve rien');
  assert.match(miseAJourEnMarkdown(decrireMiseAJour({ dossierProjet: dossier, modele: resolu.modele, scenarios: bilan }).section).join('\n'), /- ✔ Une demande soumise avant/);

  const muette = await jouer({ nom: 'reference' });
  assert.match(muette.raison, /ne sait pas mettre une base à jour/);
  assert.deepEqual(reserves(muette).map((r) => decrireReserve(r).titre), ['Des demandes en cours changent de chemin', 'Des scénarios de mise à jour n\'ont pas été joués']);
});

test('à la mise en service, les scénarios suivent la version et n\'encombrent pas la suivante', () => {
  declarerEnService(dossier, '0.2.0', { sansRepetition: 'essai' });
  assert.equal(existsSync(fichier()), false);
  assert.equal(JSON.parse(readFileSync(join(dossier, 'releases/0.2.0/scenarios.json'), 'utf8')).from, '0.1.0');
  assert.deepEqual(scenariosDeMiseAJour(dossier), []);
});
