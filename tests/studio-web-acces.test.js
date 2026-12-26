// Accès à distance au serveur du Studio Web (deploiement/studio-web/acces) : le vrai service et son client, sans tunnel.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

const ACCES = new URL('../deploiement/studio-web/acces/', import.meta.url).pathname;
const dossier = mkdtempSync(join(tmpdir(), 'defar-acces-'));
const cle = randomBytes(32).toString('hex');
let service;
let adresse;

const demarrer = () => new Promise((fait, rate) => {
  service = spawn('python3', ['-I', join(ACCES, 'acces.py')], {
    env: { ...process.env, DEFAR_ACCES_EMPREINTE: join(dossier, 'empreinte'), DEFAR_ACCES_DOSSIER: join(dossier, 'etat'), DEFAR_ACCES_PORT: '0' }
  });
  service.once('exit', rate);
  service.stdout.on('data', (texte) => {
    const port = /127\.0\.0\.1:(\d+)/.exec(texte)?.[1];
    if (port) { adresse = `http://127.0.0.1:${port}`; fait(); }
  });
});
const arreter = () => new Promise((fait) => { service.removeAllListeners('exit'); service.once('exit', fait); service.kill(); });
const appeler = (chemin, corps, secret = cle) => fetch(adresse + chemin, {
  method: corps ? 'POST' : 'GET', body: corps && JSON.stringify(corps), headers: secret ? { authorization: `Bearer ${secret}` } : {}
});
const executer = (commande) => new Promise((fait) => execFile('python3', [join(ACCES, 'executer.py'), commande],
  { env: { PATH: process.env.PATH, DEFAR_ACCES: adresse, DEFAR_ACCES_CLE: cle }, maxBuffer: 1e8 },
  (erreur, sortie, erreurs) => fait({ code: erreur ? erreur.code : 0, sortie, erreurs })));

before(async () => {
  writeFileSync(join(dossier, 'empreinte'), createHash('sha256').update(cle).digest('hex') + '\n');
  await demarrer();
});
after(async () => { await arreter(); rmSync(dossier, { recursive: true, force: true }); });

test('sans la bonne clé, rien n’est exécuté', async () => {
  const temoin = join(dossier, 'temoin');
  for (const secret of [null, 'faux', '']) {
    const reponse = await appeler('/commandes', { id: 'sans-cle-01', commande: `touch ${temoin}` }, secret);
    assert.equal(reponse.status, 401);
  }
  assert.throws(() => readFileSync(temoin));
});

test('la sortie, les erreurs et le code de la commande reviennent', async () => {
  const { code, sortie } = await executer('echo « é »; echo raté >&2; exit 7');
  assert.equal(code, 7);
  assert.equal(sortie, '« é »\nraté\n');
});

test('une longue sortie accentuée revient entière', async () => {
  const { code, sortie } = await executer(`python3 -c "print('aé€' * 150000)"`);
  assert.equal(code, 0);
  assert.equal(sortie, 'aé€'.repeat(150000) + '\n');
});

test('un même identifiant n’est exécuté qu’une fois', async () => {
  const corps = { id: 'une-seule-fois', commande: `echo x >> ${join(dossier, 'compte')}`, attendre: 5 };
  await appeler('/commandes', corps);
  assert.equal((await (await appeler('/commandes', corps)).json()).code, 0);
  assert.equal(readFileSync(join(dossier, 'compte'), 'utf8'), 'x\n');
});

test('une commande survit à la relance du service, et s’arrête sur demande', async () => {
  await appeler('/commandes', { id: 'longue-commande', commande: 'sleep 2; echo fin' });
  await appeler('/commandes', { id: 'sans-fin-0001', commande: 'sleep 300' });
  await arreter();
  await demarrer();
  const longue = await (await appeler('/commandes/longue-commande?attendre=10')).json();
  assert.deepEqual([longue.terminee, longue.code, longue.sortie], [true, 0, 'fin\n']);
  const arretee = await (await appeler('/commandes/sans-fin-0001/arreter', {})).json();
  assert.deepEqual([arretee.terminee, arretee.code], [true, null]);
});

test('une demande mal formée est refusée', async () => {
  assert.equal((await appeler('/commandes', { id: '../dehors', commande: 'true' })).status, 400);
  assert.equal((await appeler('/commandes', { id: 'sans-commande' })).status, 400);
  assert.equal((await appeler('/commandes/inconnue-1')).status, 404);
  assert.equal((await appeler('/ailleurs')).status, 404);
});
