// Le studio (clients/studio) dans le Studio Web, dans de vrais navigateurs : publier à deux, reprendre une version,
// passer une demande à son agent. Joué par le job « Client du studio », qui construit le client. Personnes fictives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerComptes } from '../src/studio-web/comptes.js';
import { creerFabrique } from '../src/studio-web/fabrique.js';
import { ouvrirBanc } from './studio-web/banc.js';

const CLIENT = new URL('../clients/studio/', import.meta.url);
const NOMS = { awa: 'Awa Exemple', moussa: 'Moussa Exemple' };
let chromium = null;
try { ({ chromium } = createRequire(new URL('package.json', CLIENT))('@playwright/test')); } catch { /* client non installé */ }
const raison = process.env.DEFAR_NOUVEAU !== 'obligatoire' && (!chromium || !existsSync(chromium.executablePath()) || !existsSync(new URL('dist/index.html', CLIENT))) && 'client non construit, ou Playwright absent';

test('le studio, dans deux navigateurs : demander, publier, comparer, exporter, repartir', { skip: raison }, async () => {
  const banc = await ouvrirBanc({ comptes: true });
  const navigateur = await chromium.launch();
  const erreurs = [];
  try {
    for (const n of ['awa', 'moussa']) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom: NOMS[n] });
    await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable' });
    const adresse = `${banc.config.adresse}/p/gestion-salles/`;
    const [a, m] = await Promise.all(['awa', 'moussa'].map(async (nom) => {
      const page = await (await navigateur.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', (e) => erreurs.push(e.message));
      await page.goto(`${banc.config.adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe(nom)).secret}`);
      for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
      await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
      return page;
    }));
    const capture = async (page, nom) => { if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/${nom}.png` }); };
    const phrase = (p) => p.getByLabel(/^Ce que cette version apporte, en une phrase/);

    // Awa modifie, puis demande : sans phrase, la page le dit et mène au champ.
    await a.goto(`${adresse}#/modele/objets/reservations/Salle`);
    const champ = a.getByRole('textbox', { name: /Description/ }).first();
    await champ.fill('Salle du siège.');
    await champ.blur();
    await a.getByText(/Enregistré dans le brouillon/).waitFor();
    await a.goto(`${adresse}#/brouillon`);
    await a.getByRole('link', { name: /Demander la publication/ }).click();
    await a.getByText('Tous les scénarios réussis').waitFor();
    await a.getByRole('button', { name: 'Demander la publication' }).click();
    await a.getByText('Écrivez une phrase').waitFor();
    assert.equal(await phrase(a).evaluate((x) => x === document.activeElement), true);
    await a.keyboard.type('Décrit la salle');
    await capture(a, 'publier-demander');
    await a.getByRole('button', { name: 'Demander la publication' }).click();
    await a.getByText('Publication demandée').waitFor();

    // Moussa lit la demande, reprend la phrase et publie ; publier se confirme.
    await m.goto(`${adresse}#/brouillon`);
    await m.getByText('Awa Exemple demande la publication').waitFor();
    await m.goto(`${adresse}#/publier`);
    await m.getByText('Proposée par Awa Exemple, vous pouvez la changer.').waitFor();
    assert.equal(await phrase(m).inputValue(), 'Décrit la salle');
    await phrase(m).fill('Décrit la salle du siège');
    await m.getByRole('button', { name: 'Publier…' }).click();
    await m.getByRole('alertdialog', { name: 'Publier « Décrit la salle du siège » ?' }).waitFor();
    await m.keyboard.press('Escape');
    await m.getByRole('button', { name: 'Publier…' }).click();
    await m.getByRole('button', { name: 'Publier la version' }).click();
    await m.getByRole('heading', { name: 'Décrit la salle du siège' }).waitFor();
    await m.locator('.versions .lignes li').first().waitFor();
    await capture(m, 'versions');

    // Repartir est réservé au responsable, et la raison est dite.
    await a.goto(`${adresse}#/versions`);
    await a.getByRole('button', { name: /Décrit la salle du siège.*Version de référence/ }).waitFor();
    await a.getByText('c\'est réservé aux responsables du projet').waitFor();
    const [fichier] = await Promise.all([m.waitForEvent('download'), m.getByRole('button', { name: 'Exporter' }).click()]);
    assert.match(fichier.suggestedFilename(), /^gestion-salles-\d{4}-\d\d-\d\d\.zip$/);
    await m.getByText(`Fichier « ${fichier.suggestedFilename()} » préparé.`).waitFor();
    await m.getByRole('button', { name: /Version de départ/ }).click();
    await m.getByRole('button', { name: 'Repartir de cette version…' }).click();
    await m.getByRole('button', { name: 'Ouvrir le brouillon' }).click();
    await m.getByText('Brouillon ouvert', { exact: true }).waitFor();
    for (const largeur of [390, 1024]) {
      await m.setViewportSize({ width: largeur, height: 844 });
      for (const ancre of ['#/versions', '#/publier']) {
        await m.goto(adresse + ancre);
        await m.getByRole('heading', { level: 1 }).waitFor();
        await m.locator('.versions, .decision').first().waitFor();
        assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${ancre} ne dépasse pas à ${largeur} px`);
        await capture(m, `${ancre.slice(2)}-${largeur}`);
      }
    }
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});

test('l\'application à côté, dans le Studio Web : sur l\'adresse d\'essai, et nulle part ailleurs', { skip: raison }, async () => {
  const banc = await ouvrirBanc({ comptes: true, memeSite: true });
  const navigateur = await chromium.launch();
  const erreurs = [];
  try {
    for (const n of ['awa', 'moussa']) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom: NOMS[n] });
    await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable' });
    const page = await (await navigateur.newContext({ viewport: { width: 1360, height: 860 } })).newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => erreurs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
    await page.goto(`${banc.config.adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe('awa')).secret}`);
    for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
    await page.goto(`${banc.config.adresse}/p/gestion-salles/#/modele/objets/reservations/Salle`);
    await page.getByRole('button', { name: 'Voir l\'application' }).click();
    const volet = page.getByRole('complementary', { name: 'L\'application' });
    const app = volet.frameLocator('iframe');
    await app.locator('.df-entete').waitFor();
    const cadre = page.frames().find((f) => f.url().startsWith(banc.config.adresseEssai));
    assert.ok(cadre, 'le cadre est sur l\'adresse d\'essai');
    await volet.getByRole('button', { name: /Vu par$/ }).click();
    await page.getByRole('option', { name: /[Gg]estionnaire/ }).first().click();
    await app.getByRole('link', { name: 'Salles' }).or(app.getByRole('button', { name: 'Afficher le menu' })).first().waitFor();
    // Une saisie : l'essai la suit, à la même adresse et avec la même session.
    const avant = cadre.url();
    await page.getByRole('textbox', { name: 'Nom de l\'objet' }).fill('Pièce');
    await page.getByRole('textbox', { name: 'Nom de l\'objet' }).press('Enter');
    await page.getByText(/Enregistré dans le brouillon/).waitFor();
    await cadre.waitForFunction(async () => (await (await fetch('/api/meta/app', { headers: { authorization: `Basic ${btoa(`${sessionStorage.getItem('defar.essai.persona')}:x`)}` } })).json()).entities['reservations:Salle']?.label?.singular === 'Pièce');
    assert.equal(cadre.url(), avant);
    // Une autre page ne peut pas l'encadrer : le navigateur ne laisse entrer que le studio.
    const r = await page.request.get(`${banc.config.adresseEssai}/`);
    assert.equal(r.headers()['content-security-policy'], `frame-ancestors 'self' ${banc.config.adresse}`);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});

test('le studio et mon agent : le connecter, lui passer une demande, relire sa proposition', { skip: raison }, async () => {
  const banc = await ouvrirBanc({ comptes: true });
  const navigateur = await chromium.launch();
  try {
    banc.registre.admettre({ identifiant: 'awa@exemple.test', nom: NOMS.awa });
    const id = await banc.installer('gestion-salles', { awa: 'responsable' }, 'Salles');
    const { origin } = new URL(banc.config.adresse);
    const contexte = await navigateur.newContext({ viewport: { width: 1360, height: 860 } });
    await contexte.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    const page = await contexte.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(`${origin}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe('awa')).secret}`);
    for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
    const fiche = `${origin}/p/${id}/#/modele/objets/reservations/Salle`;
    const actions = async () => { await page.goto('about:blank'); await page.goto(fiche); await page.getByRole('button', { name: 'Actions sur « Salle »' }).click(); };
    await actions();
    assert.equal(await page.getByRole('menuitem', { name: 'Connecter mon agent…' }).getAttribute('href'), '/agents');

    const cle = await page.evaluate(async (projet) => /value="(dfk_[^"]+)"/.exec(await (await fetch('/agents', { method: 'POST', body: new URLSearchParams({ geste: 'cle', nom: 'Agent maison', droit: 'proposer', projet }) })).text())[1], id);
    await actions();
    await page.getByRole('menuitem', { name: 'Demander à mon agent' }).click();
    await page.getByText('Demande copiée').waitFor();
    const demande = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(demande.includes(`« Salles » (${id})`));
    assert.ok(demande.includes(`${origin}/p/${id}/#/modele/objets/reservations/Salle`));

    // L'agent propose : la page l'apprend seule, et dit de qui cela vient.
    await page.getByRole('link', { name: /^Changements/ }).click();
    await page.getByText('Demandez un changement avec vos mots').waitFor();
    const operations = [{ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'note', definition: { type: 'text', label: 'Note' }, pourquoi: 'la demande veut une note' }];
    const r = await fetch(`${origin}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${cle}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'proposer', arguments: { demande: 'Ajouter une note à une salle', perimetre: [{ module: 'reservations', entite: 'Salle' }], operations } } }) });
    assert.equal((await r.json()).result.isError ?? false, false);
    const ligne = page.getByRole('article', { name: /Ajouter une note à une salle/ });
    await ligne.getByText(/Proposée par Awa Exemple \(avec Agent maison\)/).waitFor();
    await ligne.getByRole('link', { name: /^Ajouter une note/ }).click();
    await page.getByText('Prêt : 1 changement inclus').waitFor();
  } finally { await navigateur.close(); await banc.fermer(); }
});

test('le studio, de l\'accueil à la mise en service : membres, fabrication, téléchargement, à deux', { skip: raison }, async () => {
  const racine = mkdtempSync(join(tmpdir(), 'defar-test-fabrique-'));
  mkdirSync(join(racine, 'consignes'));
  const consigne = (nom, posee) => { const f = join(racine, 'consignes', nom); if (posee) writeFileSync(f, ''); else rmSync(f, { force: true }); };
  const banc = await ouvrirBanc({ comptes: true, fabrique: racine });
  const navigateur = await chromium.launch();
  const erreurs = [];
  let fabrique;
  try {
    for (const n of ['awa', 'moussa']) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom: NOMS[n] });
    const id = await banc.installer('gestion-salles', { awa: 'responsable' }, 'Salles');
    const adresse = `${banc.config.adresse}/p/${id}/`;
    const entrer = async (nom) => {
      const page = await (await navigateur.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: nom === 'moussa' ? 'dark' : 'light' })).newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', (e) => erreurs.push(e.message));
      await page.goto(`${banc.config.adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe(nom)).secret}`);
      for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
      await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
      return page;
    };
    const capture = async (page, nom) => { if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: join(process.env.DEFAR_CAPTURES, `${nom}.png`) }); };
    const tient = async (page, quoi) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${quoi} ne dépasse pas`);
    const a = await entrer('awa');

    // Membres : seule responsable, Awa ne peut ni se retirer ni changer son droit ; elle renomme et ajoute Moussa.
    await a.goto(`${adresse}#/membres`);
    await a.getByText('Awa Exemple est seul responsable').waitFor();
    assert.equal(await a.getByRole('button', { name: 'Retirer Awa Exemple' }).getAttribute('aria-disabled'), 'true');
    await a.getByRole('textbox', { name: 'Nom', exact: true }).fill('Salles du siège');
    await a.getByRole('button', { name: 'Renommer' }).click();
    await a.getByText('Le projet s\'appelle maintenant « Salles du siège ».').waitFor();
    await a.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await a.getByText('Choisissez une personne.').waitFor();
    await a.getByRole('button', { name: /Personne$/ }).click();
    await a.getByRole('option', { name: /Moussa Exemple/ }).click();
    await a.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await a.getByText('Moussa Exemple fait partie du projet, avec le droit Lecteur.').waitFor();
    await capture(a, 's9-membres');
    const m = await entrer('moussa');
    await m.goto(`${adresse}#/membres`);
    await m.getByRole('table', { name: 'Membres du projet' }).waitFor();
    assert.equal(await m.getByRole('button', { name: /^Retirer/ }).count(), 0, 'un lecteur lit les membres');

    // Accueil d'un lecteur : l'état du projet, sans geste d'écriture ; la version publiée y figure.
    await m.goto(`${adresse}#/`);
    await m.getByRole('region', { name: 'Où en est le projet' }).waitFor();
    await m.getByRole('region', { name: 'Changements récents' }).getByText('Version publiée : Version de départ').waitFor();
    assert.equal(await m.getByRole('link', { name: 'Aller au bon de livraison' }).count(), 0);

    // La fabrique ne tourne pas : la page le dit, et le bouton attend.
    const lancer = a.getByRole('button', { name: 'Fabriquer la version', exact: true });
    await a.goto(`${adresse}#/livrees`);
    await a.getByText('La fabrique du studio ne répond pas', { exact: true }).waitFor();
    assert.equal(await lancer.getAttribute('aria-disabled'), 'true');
    fabrique = creerFabrique({ racine, travailleur: fileURLToPath(new URL('./studio-web/travailleur-d-essai.js', import.meta.url)), grappe: false, pas: 50 });
    await a.waitForTimeout(300);
    await a.reload();
    await a.getByText('Prête à être fabriquée.').waitFor();

    // Un échec nomme son scénario, et ne donne aucun fichier.
    const fichiers = (p) => p.getByRole('link', { name: 'Télécharger', exact: true });
    consigne('scenario', true);
    await lancer.click();
    await a.getByText('La version n\'est pas prête : 1 scénario a échoué').waitFor();
    await a.getByText('Une réservation soumise est validée par le chef de service').waitFor();
    assert.equal(await fichiers(a).count(), 0);
    consigne('scenario', false);

    // La suivante se suit à deux ; un lecteur la télécharge, sans pouvoir l'arrêter ni la déclarer en service.
    consigne('lent', true);
    await a.getByRole('button', { name: 'Fabriquer de nouveau' }).click();
    await a.getByRole('button', { name: 'Arrêter la fabrication' }).waitFor();
    await m.goto(`${adresse}#/livrees`);
    await m.getByText(/^Fabrication de la version/).waitFor();
    assert.equal(await m.getByRole('button', { name: 'Arrêter la fabrication' }).count(), 0);
    await capture(a, 's9-fabrication');
    consigne('lent', false);
    await Promise.all([a, m].map((p) => fichiers(p).first().waitFor()));
    const [fichier] = await Promise.all([m.waitForEvent('download'), fichiers(m).first().click()]);
    assert.match(fichier.suggestedFilename(), /\.zip$/);
    assert.equal(await m.getByRole('button', { name: /La version est installée/ }).count(), 0);
    await capture(m, 's9-version-prete');
    await m.setViewportSize({ width: 390, height: 844 });
    await tient(m, 'une version prête à 390 px');

    // Déclarer en service se confirme ; la version ne change plus.
    const installee = a.getByRole('button', { name: 'La version est installée…' });
    await installee.click();
    await a.getByRole('alertdialog').waitFor();
    await a.keyboard.press('Escape');
    await installee.click();
    await a.getByRole('button', { name: 'Oui, elle est en service' }).click();
    await a.getByText(/^Déclarée en service le/).waitFor();
    await m.getByText(/^Déclarée en service le/).waitFor();
    for (const ancre of ['#/membres', '#/', '#/bon']) {
      await m.goto(adresse + ancre);
      await m.getByRole('heading', { level: 1 }).waitFor();
      await m.waitForTimeout(300);
      await tient(m, `${ancre} à 390 px`);
    }

    // Retirer Moussa se confirme et lui ferme le projet.
    await a.goto(`${adresse}#/membres`);
    await a.getByRole('button', { name: 'Retirer Moussa Exemple' }).click();
    await a.getByRole('alertdialog', { name: /Retirer Moussa Exemple/ }).getByRole('button', { name: 'Retirer du projet' }).click();
    await a.getByText('Moussa Exemple ne fait plus partie du projet.').waitFor();
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    await fabrique?.fermer();
    await banc.fermer();
    rmSync(racine, { recursive: true, force: true });
  }
});
