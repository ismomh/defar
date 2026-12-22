// Archive d'un projet (src/archive.js) : aller-retour, et archives hostiles refusées. Contenus fictifs.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { archiverProjet, extraireArchive, lireArchive } from '../src/archive.js';
import { ecrireZip } from '../src/tableur/ecrire-zip.js';
import { ouvrirZip } from '../src/tableur/zip.js';

const EXEMPLES = fileURLToPath(new URL('../examples', import.meta.url));
const catalogue = join(EXEMPLES, 'catalogue');
const APP = readFileSync(join(EXEMPLES, 'gestion-salles/app.json'), 'utf8');

describe('archive d\'un projet', () => {
  let temporaire;
  const vide = () => mkdtempSync(join(temporaire, 'd-'));
  before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-archive-')); });
  after(() => rmSync(temporaire, { recursive: true, force: true }));

  test('exporté puis importé, un projet et ses ressources sont identiques, octet pour octet', async () => {
    const source = join(EXEMPLES, 'epreuve-documents');
    const octets = archiverProjet(source, 'epreuve');
    assert.deepEqual(archiverProjet(source, 'epreuve'), octets, 'même contenu, même archive');
    const cible = vide();
    const r = await extraireArchive(octets, cible, { catalogue });
    assert.deepEqual([r.ignores, r.anomalies], [[], 0]);
    const lister = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(d.length)).filter((f) => !f.includes('/.')).sort();
    assert.deepEqual(lister(cible), lister(source));
    for (const f of lister(source)) assert.deepEqual(readFileSync(join(cible, f)), readFileSync(join(source, f)), f);
  });

  test('l\'export laisse les fichiers cachés et les liens, et garde le code', () => {
    const d = vide();
    cpSync(join(EXEMPLES, 'gestion-salles'), d, { recursive: true });
    mkdirSync(join(d, '.defar'), { recursive: true });
    mkdirSync(join(d, '.git'));
    for (const f of ['.env', '.defar/x.json', '.git/config']) writeFileSync(join(d, f), 'secret');
    symlinkSync('/etc/hostname', join(d, 'lien.json'));
    const { noms } = ouvrirZip(archiverProjet(d, 'p'));
    assert.deepEqual(noms.filter((n) => /\/\.|lien/.test(n)), []);
    assert.ok(noms.some((n) => n.endsWith('implementations/spring-react/PasDeChevauchement.java')));
  });

  const hostile = (entrees) => lireArchive(ecrireZip([['app.json', APP], ...entrees]));
  for (const [cas, entrees, raison] of [
    ['chemin qui remonte', [['../x.json', '{}']], /chemin non admis/],
    ['chemin absolu', [['/etc/x.json', '{}']], /chemin non admis/],
    ['barre oblique inverse', [['modules\\x.json', '{}']], /chemin non admis/],
    ['dépôt Git', [['.git/config', 'x']], /caché/],
    ['fichier caché', [['modules/.env', 'x']], /caché/],
    ['code ailleurs', [['modules/m/validator.js', 'x']], /ni un fichier du modèle/],
    ['exécutable à la place d\'un gabarit', [['modules/m/templates/x.pdf', 'MZ']], /format non admis/],
    ['JSON illisible (dont un lien rangé comme un fichier)', [['modules/m/domain.json', '../../../etc/passwd']], /JSON illisible/],
    ['JSON trop profond', [['modules/m/domain.json', `${'['.repeat(5000)}${']'.repeat(5000)}`]], /profonde/],
    ['prototype', [['modules/m/domain.json', '{"a":{"__proto__":{"x":1}}}']], /__proto__/],
    ['chemin trop long', [[`modules/${'a'.repeat(300)}.json`, '{}']], /trop long/],
    ['fichier et dossier du même nom', [['a.json', '{}'], ['a.json/b.json', '{}']], /est aussi un fichier/],
  ]) test(`refusée : ${cas}`, () => assert.throws(() => hostile(entrees), (e) => { assert.equal(e.code, 'archive-refusee'); assert.match(e.refus.join('\n'), raison); return true; }));

  test('refusée : du code ; ses parties sont nommées, et un autre défaut l\'emporte', () => {
    const regle = JSON.stringify({ rules: { duree: { label: 'Durée d\'une visite', toImplement: true } } });
    const code = ['modules/m/implementations/reference/rules.duree.js', 'x'];
    assert.throws(() => hostile([['modules/m/features/f/rules.json', regle], code]), (e) => { assert.deepEqual([e.code, e.refus], ['contient-du-code', ['Durée d\'une visite']]); return true; });
    assert.throws(() => hostile([code, ['modules/m/x.sh', 'x']]), (e) => { assert.equal(e.code, 'archive-refusee'); assert.match(e.refus.join('\n'), /contient du code/); return true; });
  });

  test('refusée : un module du catalogue que ce studio n\'a pas, ou pas à cette version', async () => {
    const app = JSON.parse(APP);
    app.modules = { local: [], catalog: [{ name: 'controle-d-acces', version: '^1.2' }, { name: 'rh-socle', version: '^9.0' }] };
    await assert.rejects(extraireArchive(ecrireZip([['app.json', JSON.stringify(app)]]), vide(), { catalogue }), (e) => {
      assert.equal(e.code, 'module-absent');
      assert.equal(e.refus[0], 'controle-d-acces, version ^1.2');
      assert.match(e.refus[1], /^rh-socle, version \^9\.0 \(ce studio a la \d+\.\d+\.\d+\)$/);
      return true;
    });
  });

  test('la version exportée se relit, sans entrer dans le projet ; une fiche refaite à la main est ignorée', () => {
    const version = { date: '2026-12-19T10:00:00+00:00', phrase: 'Précise l\'étage des salles' };
    const lu = lireArchive(archiverProjet(join(EXEMPLES, 'epreuve-documents'), 'epreuve', { version }));
    assert.deepEqual([lu.version, lu.ignores, lu.fichiers.has('VERSION.txt')], [version, [], false]);
    assert.equal(lireArchive(ecrireZip([['app.json', APP], ['VERSION.txt', 'Date : hier\nVersion : x']])).version, null);
  });

  test('refusée : pas une archive, sans projet, trop de fichiers, bombe de compression', () => {
    assert.throws(() => lireArchive(Buffer.from('bonjour'.repeat(10))), /pas une archive/);
    assert.throws(() => lireArchive(ecrireZip([['a.json', '{}'], ['b/app.json', '{}']])), /app\.json est introuvable/);
    assert.throws(() => hostile(Array.from({ length: 3000 }, (_, i) => [`${i}.json`, '{}'])), /trop de fichiers/);
    const gros = Buffer.alloc(31 * 1024 * 1024, 0x20);
    assert.throws(() => hostile([['a.txt', 'x'], ['a.json', Buffer.concat([gros, Buffer.from('{}')])], ['b.json', Buffer.concat([gros, Buffer.from('{}')])]]), /trop grande une fois ouverte/);
  });

  test('refaite sur un poste : dossier unique, fichiers du système et notes laissés de côté', () => {
    const { fichiers, ignores } = lireArchive(ecrireZip([['p/', ''], ['p/app.json', APP], ['p/LISEZ-MOI.md', 'x'], ['p/.DS_Store', 'x'], ['__MACOSX/p/._app.json', 'x']]));
    assert.deepEqual([[...fichiers.keys()], ignores], [['app.json'], ['LISEZ-MOI.md']]);
  });

  test('versions livrées et trace des renommages : la trace entre, l\'histoire de l\'application d\'origine reste dehors', () => {
    const { fichiers, ignores } = lireArchive(ecrireZip([['app.json', APP], ['renames.json', '{"renames":[]}'], ['releases/0.1.0/model.json', '{}']]));
    assert.deepEqual([[...fichiers.keys()], ignores], [['app.json', 'renames.json'], ['releases/0.1.0/model.json']]);
  });

  test('un modèle qui n\'a pas la forme attendue est refusé ; un modèle à compléter est admis', async () => {
    await assert.rejects(extraireArchive(ecrireZip([['app.json', '{"name":3}']]), vide(), { catalogue }), (e) => e.code === 'archive-refusee' && e.refus.length > 0);
    const app = JSON.stringify({ ...JSON.parse(APP), modules: { local: ['absent'] } });
    assert.ok((await extraireArchive(ecrireZip([['app.json', app]]), vide(), { catalogue })).anomalies > 0);
  });
});
