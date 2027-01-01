// Nouveau client du studio (clients/studio, docs/refonte-studio-defar.md) : sa construction par « npm run studio », son
// service par le studio local et par le Studio Web, le poids de son premier chargement.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { nouveauConstruit, preparerNouveau } from '../src/studio/nouveau.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirBanc } from './studio-web/banc.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url));

test('npm run studio construit le client absent ou périmé, sinon dit la commande', () => {
  const client = mkdtempSync(join(tmpdir(), 'defar-nouveau-'));
  const ecrire = (f, date) => { writeFileSync(join(client, f), '[]'); utimesSync(join(client, f), date, date); };
  let constructions = 0;
  const construire = () => { constructions += 1; mkdirSync(join(client, 'dist'), { recursive: true }); ecrire('dist/index.html', new Date()); ecrire('dist/fichiers.json', new Date()); };
  const preparer = (plus = {}) => preparerNouveau({ client, partages: [], construire, ...plus });
  mkdirSync(join(client, 'src'));
  ecrire('src/main.tsx', new Date(1e12));
  assert.match(preparer(), /pas construit : lancez « npm --prefix clients\/studio ci »/);
  mkdirSync(join(client, 'node_modules'));
  assert.equal(preparer(), null);
  assert.equal(preparer(), null);
  assert.equal(constructions, 1, 'à jour : il n\'est pas reconstruit');
  ecrire('src/main.tsx', new Date(Date.now() + 5000));
  assert.match(preparer({ construire: () => { throw new Error('type inconnu'); } }), /périmé, et sa construction échoue : type inconnu/);
  assert.equal(preparer(), null);
  assert.equal(constructions, 2);
  rmSync(client, { recursive: true });
});

const exige = process.env.DEFAR_NOUVEAU === 'obligatoire';
describe('client construit', { skip: !exige && !nouveauConstruit() && 'clients/studio/dist absent' }, () => {
  const fichiers = (page) => [...page.matchAll(/(?:src|href)="nouveau\/(assets\/[^"]+)"/g)].map((m) => m[1]);
  const verifierPage = (r, page) => {
    assert.equal(r.status, 200);
    const politique = r.headers.get('content-security-policy');
    assert.match(politique, /default-src 'none'; script-src 'self';/);
    // L'application à l'essai, et elle seule, s'affiche à côté du studio (DA-51) ; rien d'autre ne vient d'ailleurs.
    assert.match(politique, /frame-src 'self' http:\/\/(127\.0\.0\.1:\*|localhost:\d+);/);
    assert.doesNotMatch(politique.replace(/frame-src [^;]*;/, ''), /https?:|unsafe-eval/);
    assert.doesNotMatch(page, /<script(?![^>]*src=)|https?:\/\//, 'ni script en ligne ni adresse d\'ailleurs');
    assert.match(page, /class="chargement"/);
  };

  test('le studio local le sert à sa racine', async () => {
    const dossier = mkdtempSync(join(tmpdir(), 'defar-nouveau-'));
    cpSync(join(RACINE, 'examples/gestion-salles'), dossier, { recursive: true });
    const studio = await demarrerStudio(dossier, { catalogue: join(RACINE, 'examples/catalogue'), port: 0, moteur: 'simule' });
    try {
      const { origin } = new URL(studio.adresse);
      const r = await fetch(`${origin}/`);
      const page = await r.text();
      verifierPage(r, page);
      assert.doesNotMatch(page, /wf\.(js|css)/, 'la page ne charge plus wf');
      const gardee = await fetch(`${origin}/nouveau/?jeton=x`, { redirect: 'manual' });
      assert.deepEqual([gardee.status, gardee.headers.get('location')], [302, '/?jeton=x']);
      let poids = 0;
      for (const f of fichiers(page)) {
        const a = await fetch(`${origin}/nouveau/${f}`);
        assert.equal(a.status, 200, f);
        assert.match(a.headers.get('cache-control'), /immutable/);
        const octets = Buffer.from(await a.arrayBuffer());
        if (f.endsWith('.js')) poids += gzipSync(octets).length;
      }
      assert.ok(poids > 0 && poids <= 250 * 1024, `premier chargement : ${Math.round(poids / 1024)} Ko compressés, 250 au plus`);
      for (const f of ['fichiers.json', 'index.html', 'assets/absent.js', 'assets/%2e%2e/index.html']) assert.equal((await fetch(`${origin}/nouveau/${f}`)).status, 404, f);
    } finally { await studio.fermer(); rmSync(dossier, { recursive: true, force: true }); }
  });

  test('le Studio Web le sert à l\'adresse du projet, à ses membres seulement', async () => {
    const banc = await ouvrirBanc();
    try {
      banc.admettre('awa', 'moussa');
      const p = await banc.installer('gestion-salles', { awa: 'responsable' }, 'Salles');
      const [awa, moussa] = [await banc.connecter('awa'), await banc.connecter('moussa')];
      const r = await awa.aller(`/p/${p}/`);
      assert.equal((await awa.aller(`/p/${p}/nouveau/`)).entetes.get('location'), `/p/${p}/`);
      verifierPage({ status: r.status, headers: r.entetes }, r.texte);
      assert.match(r.texte, /class="chargement-nom">Salles</);
      assert.ok(r.texte.indexOf('/theme.js') > r.texte.indexOf('rel="stylesheet" crossorigin'), 'le thème choisi se pose après les feuilles');
      for (const f of fichiers(r.texte)) assert.equal((await awa.aller(`/p/${p}/nouveau/${f}`)).status, 200, f);
      assert.equal((await moussa.aller(`/p/${p}/nouveau/`)).status, 404);
      const inconnu = await banc.navigateur().aller(`/p/${p}/nouveau/`);
      assert.deepEqual([inconnu.status, inconnu.entetes.get('location')], [302, `/connexion?suite=${encodeURIComponent(`/p/${p}/nouveau/`)}`]);
    } finally { await banc.fermer(); }
  });
});

test('l\'image construit le client avec tout ce qu\'il partage', () => {
  // Le client importe des modules du studio, qui en importent d'autres : l'image prend tout src/, à la même place.
  const docker = readFileSync(join(RACINE, 'deploiement/studio-web/Dockerfile'), 'utf8');
  assert.match(docker, /^WORKDIR \/depot\/clients\/studio$/m);
  assert.match(docker, /^COPY src\/ \/depot\/src\/$/m);
  const source = join(RACINE, 'clients/studio/src');
  const dehors = readdirSync(source, { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.'))
    .flatMap((f) => [...readFileSync(join(source, f), 'utf8').matchAll(/from '(\.[^']+)'/g)].map((m) => relative(RACINE, join(source, dirname(f), m[1])).replaceAll('\\', '/')))
    .filter((f) => !f.startsWith('clients/studio/'));
  assert.ok(dehors.length > 3);
  for (const f of dehors) assert.match(f, /^src\//, `${f} n'est pas dans l'image`);
});
