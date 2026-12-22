// Essai d'installation du Studio Web (docs/studio-web.md) : image, HTTPS par Caddy, premier accès, projet, publication,
// essai, export, sauvegarde, perte des données et restauration, dans de vrais conteneurs et un vrai navigateur.
//   node deploiement/studio-web/essai.mjs [--garder]     Docker et Playwright nécessaires ; ports 80 et 443 libres
// Personnes et projets fictifs. Tourne sous un nom de projet compose à part : une installation réelle n'est pas touchée.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ouvrirZip } from '../../src/tableur/zip.js';

const ICI = dirname(fileURLToPath(import.meta.url));
const ADMIN = 'oumar@exemple.test';
const PHRASE = 'trois baobabs au bord';
const sauvegardes = mkdtempSync(join(tmpdir(), 'defar-essai-sauvegardes-'));
const env = {
  ...process.env, COMPOSE_PROJECT_NAME: 'defar-studio-essai', COMPOSE_DISABLE_ENV_FILE: '1', DEFAR_IMAGE_STUDIO: 'defar-studio-web:essai',
  DEFAR_NOM_STUDIO: 'studio.localhost', DEFAR_NOM_ESSAI: 'essai-studio.localhost', DEFAR_CERTIFICAT: 'interne',
  DEFAR_STUDIO_ADMINISTRATEUR: ADMIN, DEFAR_MEMOIRE: '3g', DEFAR_SAUVEGARDES: sauvegardes,
};
const lancer = (commande, args, options = {}) => execFileSync(commande, args, { cwd: ICI, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024, ...options });
const composer = (...args) => lancer('docker', ['compose', ...args]);
const dire = (texte) => console.log(`— ${texte}`);
const STUDIO = `https://${env.DEFAR_NOM_STUDIO}`;

let navigateur = null;
try {
  dire('image et démarrage');
  composer('down', '--volumes');
  composer('build');
  composer('up', '-d', '--wait', '--wait-timeout', '120');

  dire('premier accès de l\'administrateur');
  const lien = /https:\S+/.exec(composer('exec', '-T', 'studio', 'node', 'bin/studio-web.js', 'inviter', ADMIN))[0];
  navigateur = await chromium.launch();
  const contexte = await navigateur.newContext({ ignoreHTTPSErrors: true });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('request', (r) => { if (!/\.localhost$/.test(new URL(r.url()).hostname)) erreurs.push(`appel hors du serveur : ${r.url()}`); });
  // Caddy crée son certificat au premier lancement.
  for (let i = 0; ; i += 1) { try { await page.goto(lien); break; } catch (e) { if (i > 20) throw e; await new Promise((ok) => { setTimeout(ok, 1000); }); } }
  for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill(PHRASE);
  await page.getByRole('button', { name: 'Enregistrer et entrer' }).click();
  await page.getByRole('heading', { name: 'Mes projets' }).waitFor();
  const cookie = (await contexte.cookies()).find((c) => c.name === '__Host-defar-studio');
  assert.ok(cookie?.secure && cookie.httpOnly);

  /** Appel de l'API depuis la page, comme le client du studio. */
  const appeler = (methode, chemin, corps) => page.evaluate(async ([m, c, x]) => {
    const r = await fetch(c, { method: m, headers: { 'x-defar-jeton': '', ...(m === 'POST' ? { 'content-type': 'application/json' } : {}) }, ...(m === 'POST' ? { body: JSON.stringify(x ?? {}) } : {}) });
    const octets = new Uint8Array(await r.arrayBuffer());
    return /json/.test(r.headers.get('content-type')) ? { status: r.status, corps: JSON.parse(new TextDecoder().decode(octets)) } : { status: r.status, octets: [...octets] };
  }, [methode, chemin, corps]);
  const reussi = async (...args) => { const r = await appeler(...args); assert.ok(r.status < 300, `${args[0]} ${args[1]} : ${r.status} ${JSON.stringify(r.corps)}`); return r; };

  dire('projet créé, modifié et publié');
  // La page d'accueil interdit tout appel ; un fichier du studio a la même origine, sans cette politique.
  await page.goto(`${STUDIO}/pages.css`);
  const { corps: projet } = await reussi('POST', '/studio/projets', { libelle: 'Prêt de matériel' });
  const P = `/p/${projet.id}`;
  const { corps: p } = await reussi('POST', `${P}/api/propositions`, { demande: 'Module', resume: 'Ajoute le module', operations: [{ op: 'ajouterModule', module: 'prets', label: 'Prêts', pourquoi: 'demandé' }, { op: 'ajouterRole', module: 'prets', role: 'gestionnaire', label: 'Gestionnaire', pourquoi: 'demandé' }] });
  await reussi('POST', `${P}/api/propositions/${p.id}/accepter`, { indices: [0, 1], brouillon: true, version: p.version });
  const { corps: publie } = await reussi('POST', `${P}/api/brouillon/publier`, { phrase: 'Ajoute le module des prêts' });
  assert.equal(publie.version.numero, 1);

  dire('écran du projet et flux de mise à jour, à travers le mandataire');
  await page.goto(`${STUDIO}${P}/`);
  await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');

  dire('essai sur l\'autre adresse');
  const essai = await reussi('POST', `${P}/api/essayer`);
  const application = await contexte.newPage();
  const recue = await application.goto(essai.corps.url);
  assert.equal(recue.status(), 200);
  assert.equal(new URL(application.url()).hostname, env.DEFAR_NOM_ESSAI);
  await application.getByRole('heading', { name: 'Essai de Prêt de matériel' }).waitFor();
  await application.close();

  dire('studio arrêté : la page le dit, puis revient d\'elle-même');
  const visiteur = await (await navigateur.newContext({ ignoreHTTPSErrors: true })).newPage();
  composer('stop', 'studio');
  assert.equal((await visiteur.goto(`${STUDIO}/connexion`)).status(), 502);
  await visiteur.getByRole('heading', { name: 'Le studio est indisponible' }).waitFor();
  await page.getByRole('heading', { name: 'Le studio ne répond plus' }).waitFor();
  composer('up', '-d', '--wait', '--wait-timeout', '120');
  await visiteur.getByLabel('Mot de passe').waitFor({ timeout: 30000 });
  await visiteur.close();
  await page.getByLabel(/^Mot de passe de/).fill(PHRASE, { timeout: 30000 });
  await page.getByRole('button', { name: 'Se reconnecter' }).click();
  await page.getByText('Vous êtes reconnecté.').waitFor();

  dire('export');
  const archive = Buffer.from((await reussi('GET', `/studio/projets/${projet.id}/archive`)).octets);
  assert.ok(ouvrirZip(archive).noms.includes(`${projet.id}/modules/prets/module.json`));

  dire('sauvegarde, perte des données, restauration');
  lancer('./sauvegarder.sh', []);
  const [fichier] = readdirSync(sauvegardes);
  composer('down', '--volumes');
  composer('up', '-d', '--wait', '--wait-timeout', '120');
  lancer('./restaurer.sh', [join(sauvegardes, fichier), '--remplacer']);
  await page.goto(`${STUDIO}/connexion`);
  await page.getByLabel('Identifiant').fill(ADMIN);
  await page.getByLabel('Mot de passe').fill(PHRASE);
  await page.getByRole('button', { name: 'Se reconnecter' }).click(); // le navigateur a encore son ancienne session
  await page.getByRole('link', { name: 'Reprendre Prêt de matériel' }).waitFor();
  await page.goto(`${STUDIO}/pages.css`);
  const { corps: { versions } } = await reussi('GET', `/studio/projets/${projet.id}/versions`);
  assert.deepEqual(versions.map((v) => v.phrase), ['Ajoute le module des prêts']);
  assert.deepEqual(erreurs, []);
  console.log('✔ installation éprouvée');
} catch (e) {
  try { console.error(composer('logs', '--tail', '40')); } catch { /* conteneurs absents */ }
  throw e;
} finally {
  await navigateur?.close();
  if (!process.argv.includes('--garder')) { try { composer('down', '--volumes'); } catch { /* déjà arrêtés */ } }
  rmSync(sauvegardes, { recursive: true, force: true });
}
