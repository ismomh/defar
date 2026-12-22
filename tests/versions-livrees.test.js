// Archive des versions livrées (src/mise-a-jour/versions.js ; docs/conception-mise-a-jour.md, M1).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession } from '../src/assistant/outils.js';
import { appliquerOperations } from '../src/edition.js';
import { ecrireEspace, ouvrirEspace } from '../src/espace.js';
import { declarerEnService, lireArchive, preparerVersion, versionEnService, versionsArchivees } from '../src/mise-a-jour/versions.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const maintenant = () => new Date('2026-12-22T10:00:00Z');
const options = { catalogue: CATALOGUE, maintenant };
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-versions-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));

const copie = (nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const modifier = (dossier, fichier, f) => {
  const doc = JSON.parse(readFileSync(join(dossier, fichier), 'utf8'));
  f(doc);
  writeFileSync(join(dossier, fichier), JSON.stringify(doc, null, 2));
};
const numeroter = (dossier, version) => modifier(dossier, 'app.json', (a) => { a.version = version; });
const refus = (code) => (e) => e.code === code;

test('préparer, mettre en service, puis préparer la suivante : chaque archive garde son modèle et sa trace', async () => {
  const dossier = copie('suite');
  assert.deepEqual(versionsArchivees(dossier), []);
  const { version: v1 } = JSON.parse(readFileSync(join(dossier, 'app.json'), 'utf8'));
  const { fiche } = await preparerVersion(dossier, options);
  assert.deepEqual([fiche.version, fiche.status, fiche.from], [v1, 'prepared', null]);
  assert.equal(versionEnService(versionsArchivees(dossier)), null);
  // Préparée, elle se refait.
  await preparerVersion(dossier, options);
  assert.equal(declarerEnService(dossier, v1, { maintenant }).inServiceAt, '2026-12-22T10:00:00.000Z');
  assert.throws(() => declarerEnService(dossier, v1), refus('version-deja-en-service'));
  await assert.rejects(preparerVersion(dossier, options), refus('version-deja-en-service'));

  const depart = ouvrirEspace(dossier, { catalogue: CATALOGUE });
  ecrireEspace(appliquerOperations(depart, [{ op: 'renommer', module: 'reservations', genre: 'membre', entite: 'Salle', ancien: 'capacite', nouveau: 'places' }]).espace);
  await assert.rejects(preparerVersion(dossier, options), refus('version-non-augmentee'));
  numeroter(dossier, '9.0.0');
  assert.equal((await preparerVersion(dossier, options)).fiche.from, v1);
  const [avant, apres] = [v1, '9.0.0'].map((v) => lireArchive(dossier, v));
  assert.ok(avant.modele.entities['reservations:Salle'].members.capacite && apres.modele.entities['reservations:Salle'].members.places);
  assert.deepEqual([avant.renommages.length, apres.renommages.length], [0, 1]);
});

test('une version préparée jamais mise en service est remplacée par la suivante ; l\'ordre est celui des numéros', async () => {
  const dossier = copie('remplacee');
  numeroter(dossier, '1.2.0');
  await preparerVersion(dossier, options);
  declarerEnService(dossier, '1.2.0');
  numeroter(dossier, '1.9.0');
  await preparerVersion(dossier, options);
  numeroter(dossier, '1.10.0');
  assert.deepEqual((await preparerVersion(dossier, options)).remplacees, ['1.9.0']);
  assert.ok(!existsSync(join(dossier, 'releases/1.9.0')));
  assert.deepEqual(versionsArchivees(dossier).map((v) => [v.version, v.status]), [['1.2.0', 'inService'], ['1.10.0', 'prepared']]);
  assert.throws(() => declarerEnService(dossier, '1.9.0'), refus('version-inconnue'));
});

test('refus : projet invalide, nom d\'application changé, archive retouchée', async () => {
  const dossier = copie('refus');
  const { version } = (await preparerVersion(dossier, options)).fiche;
  declarerEnService(dossier, version);
  numeroter(dossier, '9.0.0');
  const nom = JSON.parse(readFileSync(join(dossier, 'app.json'), 'utf8')).name;
  modifier(dossier, 'app.json', (a) => { a.name = 'autre-nom'; });
  await assert.rejects(preparerVersion(dossier, options), refus('nom-d-application-change'));
  modifier(dossier, 'app.json', (a) => { a.name = nom; a.modules.local.push('absent'); });
  await assert.rejects(preparerVersion(dossier, options), (e) => e.code === 'projet-invalide' && e.anomalies.length > 0);
  modifier(dossier, 'app.json', (a) => { a.modules.local.pop(); });
  modifier(dossier, `releases/${version}/model.json`, (m) => { m.app.label = 'Retouché'; });
  await assert.rejects(preparerVersion(dossier, options), refus('archive-alteree'));
});

test('l\'archive n\'est pas du modèle : ni dans l\'espace, ni dans un brouillon, ni modifiable par une opération', async () => {
  const dossier = copie('hors-modele');
  const { version } = (await preparerVersion(dossier, options)).fiche;
  const espace = ouvrirEspace(dossier, { catalogue: CATALOGUE });
  assert.deepEqual([...espace.fichiers.keys()].filter((f) => f.startsWith('releases/')), []);
  assert.throws(() => appliquerOperations(espace, [{ op: 'remplacer', fichier: `releases/${version}/release.json`, chemin: '/status', valeur: 'inService' }]));
  const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  const p = await session.proposer({ demande: 'Places', perimetre: [{ module: 'reservations' }], operations: [{ op: 'renommer', module: 'reservations', genre: 'membre', entite: 'Salle', ancien: 'capacite', nouveau: 'places', pourquoi: 'demande' }] });
  await session.accepter(p.id, null, { brouillon: true });
  assert.ok(!existsSync(join(dossier, '.defar/brouillon/projet/releases')));
  await session.publierBrouillon();
  assert.deepEqual(versionsArchivees(dossier).map((v) => v.version), [version]);
});
