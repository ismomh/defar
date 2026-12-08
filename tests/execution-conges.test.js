// Moteur d'exécution de référence sur l'application du pilote (conges), construite par l'assistant de
// cadrage (docs/pilote-conges.md).
// 1. Le projet est valide, sans avertissement.
// 2. Tous ses scénarios passent contre le moteur, et chaque partie à implémenter est couverte par un
//    scénario ordinaire et un scénario tenu à l'écart.
// 3. Retirer une partie à implémenter fait échouer au moins un scénario qui la couvre.
// 4. Ses maquettes wf se génèrent sans avertissement.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { genererMaquettes } from '../src/maquettes/index.js';

const PROJET = fileURLToPath(new URL('../examples/conges', import.meta.url));
const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const PARTIES = [
  'conges:entities.DemandeConge.attributes.joursOuvres',
  'conges:entities.SoldeConge.attributes.joursPris',
  'conges:rules.absencesDuMois',
  'conges:rules.soldeSuffisant',
];

const reference = await demarrer(PROJET, { catalogue: CATALOGUE });

test('le projet conges est valide, sans avertissement', async () => {
  const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
  const { valide, anomalies } = verifierProjet(projet);
  assert.ok(valide);
  assert.deepEqual(anomalies, []);
});

describe('scénarios de conges', () => {
  test("le projet a ses 33 scénarios, dont 6 tenus à l'écart, et toutes ses parties à implémenter", () => {
    assert.equal(reference.essai.scenarios.length, 33);
    assert.equal(reference.essai.scenarios.filter((s) => s.holdout).length, 6);
    assert.deepEqual(reference.absentes, []);
  });
  test("chaque partie à implémenter a un scénario ordinaire et un scénario tenu à l'écart", () => {
    const aImplementer = reference.modele.toImplement.map((x) => x.element).filter((x) => x.startsWith('conges:'));
    assert.deepEqual([...aImplementer].sort(), PARTIES);
    for (const element of aImplementer) {
      const couvrent = reference.essai.scenarios.filter((s) => (s.covers ?? []).includes(element));
      assert.ok(couvrent.some((s) => !s.holdout), `${element} : pas de scénario ordinaire`);
      assert.ok(couvrent.some((s) => s.holdout), `${element} : pas de scénario tenu à l'écart`);
    }
  });
  for (const scenario of reference.essai.scenarios) {
    test(scenario.id, async () => {
      const { modele, essai, api } = reference;
      const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(api), scenarios: [scenario] });
      const [resultat] = bilan.resultats;
      const echec = resultat.etapes.find((e) => !e.ok);
      assert.ok(resultat.ok, resultat.erreur ?? `étape ${echec?.index} : ${echec?.erreurs.join(' | ')}`);
      assert.equal(resultat.etapes.length, scenario.steps.length);
    });
  }
});

describe('les scénarios détectent une partie à implémenter absente (conges)', () => {
  for (const element of PARTIES) {
    test(element, async () => {
      const copie = mkdtempSync(join(tmpdir(), 'defar-conges-'));
      try {
        cpSync(PROJET, copie, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
        const chemin = element.slice('conges:'.length);
        rmSync(join(copie, 'modules/conges/implementations/reference', `${chemin}.js`));
        const sans = await demarrer(copie, { catalogue: CATALOGUE });
        assert.deepEqual(sans.absentes.map((a) => a.element ?? a), [element]);
        const couvrent = sans.essai.scenarios.filter((s) => (s.covers ?? []).includes(element));
        const bilan = await jouerScenarios({ modele: sans.modele, essai: sans.essai, transport: transportLocal(sans.api), scenarios: couvrent });
        assert.ok(bilan.reussis < bilan.total, `${element} : aucun scénario ne voit son absence`);
      } finally {
        rmSync(copie, { recursive: true, force: true });
      }
    });
  }
});

test('conges : maquettes wf générées sans avertissement, pour chaque persona', async () => {
  const { fichiers, avertissements } = await genererMaquettes({ dossier: PROJET, catalogue: CATALOGUE, wf: { mode: 'local' } });
  assert.deepEqual(avertissements, []);
  for (const persona of Object.keys(reference.essai.personas)) {
    assert.ok(fichiers.some((f) => f.chemin.startsWith(`${persona}/`)), persona);
  }
  assert.ok(fichiers.some((f) => f.chemin === 'khady/tableau-absences.html'));
});

test("sans réglages d'apparence, designSystem est absent des métadonnées, comme sur la cible spring-react", () => {
  const publique = reference.api.traiter({ methode: 'GET', chemin: '/api/meta/public', requete: {} }).corps;
  assert.equal('designSystem' in publique, false);
  const app = reference.api.traiter({ methode: 'GET', chemin: '/api/meta/app', requete: {}, identifiant: 'awa' }).corps.app;
  assert.equal('designSystem' in app, false);
  assert.equal(app.name, 'conges');
});

test("un attribut d'affichage calculé désigne l'enregistrement (intitule), dans les listes comme dans les liens", () => {
  const lire = (ref) => reference.api.traiter({ methode: 'GET', chemin: `/api/data/conges/${ref}`, requete: { size: 200 }, identifiant: 'khady' }).corps.items;
  const demandes = lire('DemandeConge');
  assert.ok(demandes.length > 0);
  for (const d of demandes) {
    assert.equal(d._display, d.intitule);
    assert.doesNotMatch(d._display, /^Demande de congé [0-9a-f]{6}$/);
  }
  const soldes = lire('SoldeConge');
  assert.ok(soldes.some((s) => s._display === 'Awa Diop — 2027'), soldes.map((s) => s._display).join(', '));
  // Une tâche d'approbation désigne aussi la demande par son intitulé.
  const taches = reference.api.traiter({ methode: 'GET', chemin: '/api/tasks', requete: {}, identifiant: 'moussa' }).corps.items;
  for (const t of taches) assert.doesNotMatch(t.record._display, /^Demande de congé [0-9a-f]{6}$/);
});

test("la DRH est une persona propre au projet : agent et service déclarés dans trial.json, membre du rôle drh", () => {
  const { moteur, essai } = reference;
  assert.equal(essai.personas.khady.login, 'A010');
  assert.deepEqual(essai.data.slice(-3).map((j) => j.entity), ['rh-socle:Structure', 'rh-socle:Agent', 'conges:SoldeConge']);
  const agent = reference.api.traiter({ methode: 'GET', chemin: '/api/meta/app', requete: {}, identifiant: 'khady' }).corps;
  assert.ok(agent.user ?? agent.app, 'la DRH se connecte');
  const membres = moteur.appelerRegle('roleMembers', { role: 'conges:drh' }, {});
  assert.deepEqual(membres.map((m) => m.matricule ?? m), ['A010']);
  assert.equal(membres[0].structure.libelle, 'Service des ressources humaines');
  assert.equal(moteur.nomDe('A010'), 'Khady Sarr');
});
