// Essai d'installation du Studio Web (docs/studio-web.md) : image, HTTPS par Caddy, premier accès, projet, publication,
// essai, export, fabrication et téléchargement d'une application, sauvegarde, perte des données et restauration, dans de vrais conteneurs et un vrai navigateur.
//   node deploiement/studio-web/essai.mjs [--garder] [--cloudflare]     Docker et Playwright nécessaires ; ports 80 et 443 libres
// --cloudflare : installation derrière un tunnel, Cloudflare simulé (compose.essai-cloudflare.yaml).
// Personnes et projets fictifs. Tourne sous un nom de projet compose à part : une installation réelle n'est pas touchée.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ouvrirZip } from '../../src/tableur/zip.js';

const ICI = dirname(fileURLToPath(import.meta.url));
const ADMIN = 'oumar@exemple.test';
const CLOUDFLARE = process.argv.includes('--cloudflare');
const FICHIERS = ['compose.yaml', ...(CLOUDFLARE ? ['compose.cloudflare.yaml', 'compose.essai-cloudflare.yaml'] : ['compose.essai.yaml'])];
const PHRASE = 'trois baobabs au bord';
const sauvegardes = mkdtempSync(join(tmpdir(), 'defar-essai-sauvegardes-'));
const env = {
  ...process.env, COMPOSE_PROJECT_NAME: 'defar-studio-essai', COMPOSE_FILE: FICHIERS.map((f) => join(ICI, f)).join(delimiter), COMPOSE_DISABLE_ENV_FILE: '1', DEFAR_IMAGE_STUDIO: 'defar-studio-web:essai', DEFAR_IMAGE_FABRIQUE: 'defar-studio-fabrique:essai',
  DEFAR_NOM_STUDIO: 'studio.localhost', DEFAR_NOM_ESSAI: 'essai-studio.localhost', DEFAR_CERTIFICAT: 'interne', DEFAR_CLOUDFLARE_JETON: 'jeton-fictif',
  DEFAR_STUDIO_ADMINISTRATEUR: ADMIN, DEFAR_MEMOIRE: '3g', DEFAR_SAUVEGARDES: sauvegardes,
};
const lancer = (commande, args, options = {}) => execFileSync(commande, args, { cwd: ICI, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024, ...options });
const composer = (...args) => lancer('docker', ['compose', ...args]);
const composerEnSilence = (...args) => lancer('docker', ['compose', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
const dire = (texte) => console.log(`— ${texte}`);
const STUDIO = `https://${env.DEFAR_NOM_STUDIO}`;
const attendre = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

/**
 * Attend que les adresses réseau du poste ne bougent plus depuis trois secondes. Docker crée des interfaces à chaque
 * démarrage, dont l'adresse IPv6 n'est prête qu'une à deux secondes plus tard ; Chromium coupe alors ses connexions
 * HTTP/2 (ERR_NETWORK_CHANGED), et l'appel en cours échoue sans que le studio y soit pour rien.
 */
async function reseauStable() {
  let avant = '';
  for (let calme = 0, i = 0; calme < 12 && i < 120; i += 1) {
    const adresses = JSON.stringify(networkInterfaces());
    calme = adresses === avant ? calme + 1 : 0;
    avant = adresses;
    await attendre(250);
  }
}

/** Démarre l'installation. Un port 80 ou 443 déjà pris : dit par quoi, puis réessaie (deux fois au plus). */
async function demarrer() {
  for (let essai = 1; ; essai += 1) {
    try { composerEnSilence('up', '-d', '--wait', '--wait-timeout', '120'); break; } catch (e) {
      console.error(e.stderr);
      if (essai === 3 || !/address already in use/.test(e.stderr)) throw e;
      try { console.error(`Port déjà pris :\n${lancer('ss', ['-tanp', '( sport = :80 or sport = :443 )'])}`); } catch { /* ss absent */ }
      composerEnSilence('rm', '--stop', '--force', CLOUDFLARE ? 'tunnel' : 'mandataire'); // sans quoi il repartirait sans ses ports
      await attendre(5000);
    }
  }
  await reseauStable();
}

let navigateur = null;
try {
  dire('image et démarrage');
  composer('down', '--volumes');
  composer('build');
  await demarrer();

  dire('premier accès de l\'administrateur');
  const lien = /https:\S+/.exec(composer('exec', '-T', 'studio', 'node', 'bin/studio-web.js', 'inviter', ADMIN))[0];
  navigateur = await chromium.launch();
  const contexte = await navigateur.newContext({ ignoreHTTPSErrors: true });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('requestfailed', (q) => console.log(`  appel sans réponse : ${q.method()} ${new URL(q.url()).pathname} (${q.failure()?.errorText})`));
  page.on('request', (r) => { if (!/\.localhost$/.test(new URL(r.url()).hostname)) erreurs.push(`appel hors du serveur : ${r.url()}`); });
  // Caddy crée son certificat au premier lancement.
  for (let i = 0; ; i += 1) { try { await page.goto(lien); break; } catch (e) { if (i > 20) throw e; await attendre(1000); } }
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
  const nouveau = await page.goto(`${STUDIO}${P}/nouveau/`);
  assert.equal(nouveau.status(), 200, 'nouveau client du studio');
  await page.goto(`${STUDIO}${P}/`);
  await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
  if (CLOUDFLARE) {
    assert.deepEqual(JSON.parse(composer('ps', '--format', 'json', 'mandataire')).Publishers.filter((x) => x.PublishedPort), []);
    for (const chemin of ['/', '/studio.css']) {
      const [cache, cloudflare] = await page.evaluate(async (c) => { const { headers } = await fetch(c); return [headers.get('cache-control'), headers.get('cdn-cache-control')]; }, chemin);
      assert.match(cache, /, no-transform$/, chemin);
      assert.equal(cloudflare, 'no-store', chemin);
    }
  }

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
  assert.equal((await visiteur.goto(`${STUDIO}/connexion`)).status(), 503);
  await visiteur.getByRole('heading', { name: 'Le studio est indisponible' }).waitFor();
  await page.getByRole('heading', { name: 'Le studio ne répond plus' }).waitFor();
  await demarrer();
  await visiteur.getByLabel('Mot de passe').waitFor({ timeout: 30000 });
  await visiteur.close();
  await page.getByLabel(/^Mot de passe de/).fill(PHRASE, { timeout: 30000 });
  await page.getByRole('button', { name: 'Se reconnecter' }).click();
  await page.getByText('Vous êtes reconnecté.').waitFor();

  dire('agent extérieur, par une clé');
  await page.goto(`${STUDIO}/agents`);
  await page.getByText('Mon agent demande une clé').click();
  await page.getByLabel('Nom de l\'agent').fill('Agent d\'essai');
  await page.getByRole('checkbox', { name: /Prêt de matériel/ }).check();
  await page.getByRole('button', { name: 'Créer la clé' }).click();
  const cle = await page.locator('input[value^="dfk_"]').inputValue();
  await page.goto(`${STUDIO}/pages.css`);
  const outil = (nom, donnees) => page.evaluate(async ([jeton, params]) => {
    const r = await fetch('/mcp', { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${jeton}`, 'mcp-protocol-version': '2025-11-25' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }) });
    return { statut: r.status, corps: await r.json() };
  }, [cle, { name: nom, arguments: donnees }]);
  // Le modèle vient du processus du projet ; la documentation, de l'image.
  for (const [nom, donnees, attendu] of [['projet_resume', { projet: projet.id }, /prets/], ['reference_lire', { projet: projet.id, fichier: 'docs/metamodele.md' }, /module/]]) {
    const { statut, corps } = await outil(nom, donnees);
    assert.ok(statut === 200 && corps.result && !corps.result.isError, `${nom} : ${statut} ${JSON.stringify(corps).slice(0, 400)}`);
    assert.match(corps.result.content[0].text, attendu);
  }

  dire('export');
  const archive = Buffer.from((await reussi('GET', `/studio/projets/${projet.id}/archive`)).octets);
  assert.ok(ouvrirZip(archive).noms.includes(`${projet.id}/modules/prets/module.json`));

  let demandes = null; // projet dont l'application est fabriquée : celui des prêts n'a aucun scénario, ce qui la ferait refuser
  if (!CLOUDFLARE) {
    dire('application fabriquée sans réseau, téléchargée, mise en service');
    demandes = (await reussi('POST', '/studio/projets', { libelle: 'Demandes', depart: 'modele', modele: 'demande-a-valider' })).corps;
    await reussi('POST', `/p/${demandes.id}/api/brouillon/publier`, { phrase: 'Reprend le modèle' });
    const F = `/studio/projets/${demandes.id}/fabrication`;
    await reussi('POST', F, { version: '1.0.0' });
    let vu;
    for (let i = 0; i < 300; i += 1) {
      vu = (await reussi('GET', F)).corps;
      if (!vu.demande) break;
      await attendre(2000);
    }
    assert.equal(vu.resultat?.etat, 'prete', JSON.stringify(vu));
    await page.goto(`${STUDIO}/p/${demandes.id}/#/livrees`);
    const [telecharge] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('link', { name: 'Télécharger', exact: true }).click()]);
    const paquet = join(sauvegardes, 'paquet.zip');
    await telecharge.saveAs(paquet);
    lancer('unzip', ['-q', paquet, '-d', sauvegardes]);
    const livraison = join(sauvegardes, telecharge.suggestedFilename().replace(/\.zip$/, ''));
    lancer('sha256sum', ['--check', '--quiet', 'SHA256SUMS'], { cwd: livraison });
    assert.ok(readdirSync(join(livraison, 'installation')).includes('compose.yaml'), readdirSync(livraison).join(', '));
    for (const f of [paquet, livraison]) rmSync(f, { recursive: true });
    await reussi('POST', `${F}/en-service`, { version: '1.0.0' });
  }

  dire('sauvegarde, perte des données, restauration');
  lancer('./sauvegarder.sh', []);
  const [fichier] = readdirSync(sauvegardes);
  composer('down', '--volumes');
  await demarrer();
  lancer('./restaurer.sh', [join(sauvegardes, fichier), '--remplacer']);
  await reseauStable();
  await page.goto(`${STUDIO}/connexion`);
  await page.getByLabel('Identifiant').fill(ADMIN);
  await page.getByLabel('Mot de passe').fill(PHRASE);
  await page.getByRole('button', { name: 'Se reconnecter' }).click(); // le navigateur a encore son ancienne session
  await page.getByRole('link', { name: /Prêt de matériel$/ }).first().waitFor();
  await page.goto(`${STUDIO}/pages.css`);
  const { corps: { versions } } = await reussi('GET', `/studio/projets/${projet.id}/versions`);
  assert.deepEqual(versions.map((v) => v.phrase), ['Ajoute le module des prêts']);
  if (demandes) {
    // Le fichier n'est pas dans la sauvegarde ; ce qu'on en sait, si.
    const { corps: { enService } } = await reussi('GET', `/studio/projets/${demandes.id}/fabrication`);
    assert.deepEqual([enService.version, enService.present], ['1.0.0', false]);
  }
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
