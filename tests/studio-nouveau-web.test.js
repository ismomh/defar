// Le nouveau studio (clients/studio) dans le Studio Web, dans de vrais navigateurs : publier à deux, reprendre une version,
// passer une demande à son agent. Joué par le job « Client du studio », qui construit le client. Personnes fictives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { creerComptes } from '../src/studio-web/comptes.js';
import { ouvrirBanc } from './studio-web/banc.js';

const CLIENT = new URL('../clients/studio/', import.meta.url);
const NOMS = { awa: 'Awa Exemple', moussa: 'Moussa Exemple' };
let chromium = null;
try { ({ chromium } = createRequire(new URL('package.json', CLIENT))('@playwright/test')); } catch { /* client non installé */ }
const raison = process.env.DEFAR_NOUVEAU !== 'obligatoire' && (!chromium || !existsSync(new URL('dist/index.html', CLIENT))) && 'client non construit, ou Playwright absent';

test('le nouveau studio, dans deux navigateurs : demander, publier, comparer, exporter, repartir', { skip: raison }, async () => {
  const banc = await ouvrirBanc({ comptes: true });
  const navigateur = await chromium.launch();
  const erreurs = [];
  try {
    for (const n of ['awa', 'moussa']) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom: NOMS[n] });
    await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable' });
    const adresse = `${banc.config.adresse}/p/gestion-salles/nouveau/`;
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

test('le nouveau studio et mon agent : le connecter, lui passer une demande, relire sa proposition', { skip: raison }, async () => {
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
    const fiche = `${origin}/p/${id}/nouveau/#/modele/objets/reservations/Salle`;
    const actions = async () => { await page.goto('about:blank'); await page.goto(fiche); await page.getByRole('button', { name: /^Actions/ }).first().click(); };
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
    await page.getByText('Aucune proposition', { exact: true }).waitFor();
    const operations = [{ op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'note', definition: { type: 'text', label: 'Note' }, pourquoi: 'la demande veut une note' }];
    const r = await fetch(`${origin}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${cle}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'proposer', arguments: { demande: 'Ajouter une note à une salle', perimetre: [{ module: 'reservations', entite: 'Salle' }], operations } } }) });
    assert.equal((await r.json()).result.isError ?? false, false);
    const ligne = page.getByRole('row', { name: /Ajouter une note à une salle/ });
    await ligne.getByText('Proposée par Awa Exemple (avec Agent maison)').waitFor();
    await ligne.getByRole('link').click();
    await page.getByText('Il reste 1 choix à faire').waitFor();
  } finally { await navigateur.close(); await banc.fermer(); }
});
