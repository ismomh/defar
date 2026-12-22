// Répétition d'une mise à jour (docs/conception-mise-a-jour.md, M9) : la feuille que la version livrée emporte, le compte
// rendu que l'exploitant rapporte, sa péremption, et la mise en service qui l'exige. La répétition elle-même se joue sur
// une vraie base : DemarrageApresMigrationTest et outils/essai-exploitation.mjs de spring-react.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compteRenduConforme, lignesDeLaRepetition } from '../src/mise-a-jour/repetition.js';
import { declarerEnService, deciderMiseAJour, deposerRepetition, lireArchive, livraisonArchivee, planPrepare, preparerVersion, repetitionDeposee, versionsArchivees } from '../src/mise-a-jour/versions.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const options = { catalogue: join(racine, 'examples/catalogue') };
const refus = (code) => (e) => { assert.equal(e.code, code, e.message); return true; };
const DOMAINE = 'modules/reservations/domain.json';
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-repetition-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));

const modifier = (dossier, fichier, f) => {
  const doc = JSON.parse(readFileSync(join(dossier, fichier), 'utf8'));
  f(doc);
  writeFileSync(join(dossier, fichier), JSON.stringify(doc, null, 2));
};
const etage = (label) => (d) => { d.entities.Salle.attributes.etage = { type: 'integer', label, required: true }; };

/** Projet dont la 0.1.0 est en service et la 0.2.0 préparée : un champ obligatoire en plus, sa question répondue. */
async function projet(nom) {
  const dossier = join(temporaire, nom);
  cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  await preparerVersion(dossier, options);
  declarerEnService(dossier, '0.1.0');
  modifier(dossier, 'app.json', (a) => { a.version = '0.2.0'; });
  modifier(dossier, DOMAINE, etage('Étage'));
  modifier(dossier, 'modules/reservations/data/salles.json', (d) => { for (const r of d.rows) r.etage = 1; });
  const { plan } = await preparerVersion(dossier, options);
  const { question } = plan.lines.find((l) => l.question);
  const repondre = (valeur) => deciderMiseAJour(dossier, { question, choix: 'fixed', valeur, par: 'Awa Exemple' });
  repondre(2);
  return { dossier, question, repondre };
}
const feuille = (dossier) => livraisonArchivee(dossier, lireArchive(dossier, '0.2.0').modele).feuille;
const rapportDe = (dossier, plus = {}) => {
  const f = feuille(dossier);
  return {
    format: 'defar-repetition/1', application: f.application, from: f.from, to: f.to, plan: f.plan, at: '2027-01-12T10:00:00Z',
    durations: { migration: 2400, start: 9000 },
    tables: [{ table: 'reservations_salle', before: 14, after: 14 }, { table: 'reservations_reservation', before: 200, after: 200 }],
    approvals: { before: 12, kept: 11, closed: 1, reopened: 1, moved: 0 },
    reading: { people: 3, unreadableTasks: 0, records: 12, unreadableRecords: 0 },
    states: [], questions: f.questions.map((q) => ({ question: q.question, records: 14 })), problems: [], succeeded: true, ...plus,
  };
};

test('la feuille dit quoi compter pour chaque question, sous les noms de la base de départ', async () => {
  const { dossier, question } = await projet('feuille');
  const f = feuille(dossier);
  assert.deepEqual([f.format, f.application, f.from, f.to], ['defar-feuille-de-repetition/1', 'gestion-salles', '0.1.0', '0.2.0']);
  assert.deepEqual(f.questions, [{ question, count: { what: 'rows', module: 'reservations', entity: 'Salle' } }]);
});

test('un compte rendu ne porte que des nombres et des noms : tout texte de plus est refusé', async () => {
  const { dossier } = await projet('ferme');
  const bon = rapportDe(dossier);
  assert.ok(compteRenduConforme(bon));
  const refuses = {
    'clé de plus': { ...bon, note: 'x' }, 'nom de personne': { ...bon, reading: { ...bon.reading, people: 'Awa Exemple' } },
    'texte dans une table': { ...bon, tables: [{ table: 'Awa Exemple', before: 1, after: 1 }] }, 'écart inconnu': { ...bon, problems: ['La salle Baobab manque'], succeeded: false },
    'réussite démentie': { ...bon, problems: ['rows'] }, 'nombre négatif': { ...bon, durations: { migration: -1, start: 0 } }, vide: null,
  };
  for (const [cas, r] of Object.entries(refuses)) {
    assert.ok(!r || !compteRenduConforme(r), cas);
    assert.throws(() => deposerRepetition(dossier, r), refus('repetition-illisible'), cas);
  }
  assert.throws(() => deposerRepetition(dossier, { ...bon, to: '0.3.0' }), refus('repetition-d-une-autre-version'));
  assert.equal(repetitionDeposee(dossier), null);
});

test('la mise en service exige une répétition à jour et sans écart ; elle suit alors la version dans son archive', async () => {
  const { dossier, repondre } = await projet('service');
  assert.throws(() => declarerEnService(dossier, '0.2.0'), refus('repetition-manquante'));
  const avecEcart = rapportDe(dossier, { problems: ['approvals'], succeeded: false });
  deposerRepetition(dossier, avecEcart);
  assert.deepEqual([repetitionDeposee(dossier).perimee, repetitionDeposee(dossier).valable], [false, false]);
  assert.throws(() => declarerEnService(dossier, '0.2.0'), refus('repetition-manquante'));

  // Une réponse changée, ou le modèle, périme la répétition ; ses nombres restent lisibles.
  const premiere = rapportDe(dossier);
  deposerRepetition(dossier, premiere);
  assert.equal(repetitionDeposee(dossier).valable, true);
  repondre(3);
  assert.deepEqual([repetitionDeposee(dossier).perimee, repetitionDeposee(dossier).valable], [true, false]);
  assert.throws(() => deposerRepetition(dossier, premiere), refus('repetition-perimee'));
  deposerRepetition(dossier, rapportDe(dossier));
  modifier(dossier, DOMAINE, (d) => { d.entities.Salle.description = 'Salle que l\'on réserve.'; });
  await preparerVersion(dossier, options);
  assert.equal(planPrepare(dossier).plan.pending, 0);
  assert.equal(repetitionDeposee(dossier).perimee, true, 'le modèle a changé, même si le plan est le même');

  deposerRepetition(dossier, rapportDe(dossier));
  declarerEnService(dossier, '0.2.0');
  assert.ok(existsSync(join(dossier, 'releases/0.2.0/rehearsal.json')) && !existsSync(join(dossier, 'releases/rehearsal.json')));
  assert.equal(versionsArchivees(dossier).at(-1).status, 'inService');
  modifier(dossier, 'releases/0.2.0/rehearsal.json', (r) => { r.approvals.before = 0; });
  assert.throws(() => versionsArchivees(dossier), refus('archive-alteree'));
});

test('sans répétition, le motif est gardé avec la version ; une répétition périmée ne la suit pas', async () => {
  const { dossier, repondre } = await projet('motif');
  deposerRepetition(dossier, rapportDe(dossier));
  repondre(5);
  assert.throws(() => declarerEnService(dossier, '0.2.0', { sansRepetition: '  ' }), refus('repetition-manquante'));
  assert.equal(declarerEnService(dossier, '0.2.0', { sansRepetition: 'Base d\'essai vide' }).withoutRehearsal, 'Base d\'essai vide');
  assert.ok(!existsSync(join(dossier, 'releases/0.2.0/rehearsal.json')) && !existsSync(join(dossier, 'releases/rehearsal.json')));
  assert.equal(versionsArchivees(dossier).length, 2);
});

test('la commande dépose le compte rendu et dit ses nombres ; un écart la fait échouer', async () => {
  const { dossier } = await projet('commande');
  const fichier = join(temporaire, 'rapport.json');
  const deposer = () => spawnSync('node', [join(racine, 'bin/mettre-a-jour.js'), dossier, '--repetition', fichier], { encoding: 'utf8' });
  writeFileSync(fichier, 'pas du JSON');
  assert.deepEqual([deposer().status, /n'est pas un compte rendu/.test(deposer().stderr)], [1, true]);
  writeFileSync(fichier, JSON.stringify(rapportDe(dossier, { problems: ['definition'], succeeded: false })));
  assert.deepEqual([deposer().status, /des demandes en cours ne retrouvent pas leur circuit/.test(deposer().stdout)], [1, true]);
  writeFileSync(fichier, JSON.stringify(rapportDe(dossier)));
  const { status, stdout } = deposer();
  assert.equal(status, 0);
  assert.match(stdout, /Enregistrements avant et après : 214 et 214\n {2}Demandes en cours retrouvées : 12 sur 12/);
  assert.match(stdout, /Durée de la mise à jour : 11 secondes/);
  execFileSync('node', [join(racine, 'bin/mettre-a-jour.js'), dossier, '--en-service', '0.2.0']);
  assert.equal(lignesDeLaRepetition(rapportDe(dossier)).length, 5);
});
