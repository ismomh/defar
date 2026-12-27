// Studio Web : demander la publication, publier, versions (docs/design/maquettes/UX-E/). Côté serveur, puis un parcours à
// deux personnes dans un navigateur. Personnes et projets fictifs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renommagesRepris } from '../src/assistant/brouillon.js';
import { creerComptes } from '../src/studio-web/comptes.js';
import { auteursDuBrouillon } from '../src/studio-web/publications.js';
import { ouvrirBanc } from './studio-web/banc.js';

const NOMS = { awa: 'Awa Exemple', moussa: 'Moussa Exemple', khady: 'Khady Exemple', fatou: 'Fatou Exemple' };

test('repartir d\'une version ne perd aucun renommage : ceux qu\'elle ignore sont défaits, du dernier au premier', () => {
  const membre = { kind: 'member', module: 'm', entity: 'Salle', from: 'note', to: 'remarque' };
  const entite = { kind: 'entity', module: 'm', from: 'Salle', to: 'Piece' };
  assert.deepEqual(renommagesRepris([membre, entite], [membre]), [membre, entite, { kind: 'entity', module: 'm', from: 'Piece', to: 'Salle' }]);
  assert.deepEqual(renommagesRepris([membre, entite], []).slice(2).map((r) => [r.from, r.to]), [['Piece', 'Salle'], ['remarque', 'note']]);
  assert.deepEqual(renommagesRepris([], [membre]), [membre], 'une archive importée garde les siens');
});

test('auteurs du brouillon : étapes et saisies gardées, retours en arrière, jamais ce qui est annulé', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  assert.deepEqual([...auteursDuBrouillon({
    ouvert: { acteur: d, retours: [{ acteur: c }] },
    etapes: [{ numero: 1, statut: 'active', acteur: a }, { numero: 2, statut: 'annulée', acteur: d }],
    saisies: { lignes: [{ etape: 1, statut: 'faite', acteur: b }, { etape: 1, statut: 'annulée', acteur: d }, { etape: 2, statut: 'faite', acteur: d }] },
  })].sort(), ['a', 'b', 'c']);
});

test('demander, publier, règle « une autre personne », mention d\'échec et comparaison au brouillon', async () => {
  const banc = await ouvrirBanc();
  try {
    const qui = {};
    for (const [n, nom] of Object.entries(NOMS)) { banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom }); }
    await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable', khady: 'lecteur', fatou: 'responsable' });
    for (const n of Object.keys(NOMS)) qui[n] = await banc.connecter(n);
    const P = '/p/gestion-salles';
    const S = '/studio/projets/gestion-salles';
    const saisir = async (p, texte) => {
      const element = { sorte: 'entite', module: 'reservations', nom: 'Salle' };
      const { corps: f } = await qui[p].appeler('GET', `${P}/api/modele/element?sorte=entite&module=reservations&nom=Salle`);
      return qui[p].appeler('POST', `${P}/api/saisies`, { element, empreinteElement: f.empreinteElement ?? f.empreinte, operation: { op: 'modifierEntite', module: 'reservations', entite: 'Salle', changements: { description: texte } } });
    };
    const contexte = async (p) => (await qui[p].appeler('GET', S)).corps;
    const publier = (p, phrase) => qui[p].appeler('POST', `${P}/api/brouillon/publier`, phrase === undefined ? {} : { phrase });

    assert.equal((await qui.awa.appeler('POST', `${S}/demande`, { phrase: 'Rien' })).corps.code, 'sans-brouillon');
    const r = await saisir('awa', 'Salle du siège.');
    assert.equal(r.status, 200, r.texte);

    // Demander : une phrase, la main rendue, visible des autres ; un lecteur ne demande pas.
    assert.equal((await qui.awa.appeler('POST', `${S}/demande`, { phrase: ' ' })).corps.code, 'phrase-attendue');
    assert.equal((await qui.khady.appeler('POST', `${S}/demande`, { phrase: 'Moi' })).status, 403);
    assert.equal((await qui.moussa.appeler('POST', `${S}/demande`, { phrase: 'Moi' })).corps.code, 'main-prise');
    assert.equal((await qui.awa.appeler('POST', `${S}/demande`, { phrase: 'Décrit la salle' })).status, 201);
    const vu = await contexte('moussa');
    assert.deepEqual([vu.main, vu.demande.par.nom, vu.demande.phrase], [null, 'Awa Exemple', 'Décrit la salle']);
    assert.equal((await qui.khady.appeler('DELETE', `${S}/demande`)).status, 403);
    assert.equal((await qui.awa.appeler('DELETE', `${S}/demande`)).status, 200);
    assert.equal((await contexte('moussa')).demande, null);

    // Une nouvelle saisie l'annule ; prendre la main aussi.
    for (const annuler of [() => saisir('awa', 'Salle du siège, avec écran.'), () => qui.moussa.appeler('POST', `${S}/main`, { action: 'prendre' })]) {
      assert.equal((await qui.awa.appeler('POST', `${S}/demande`, { phrase: 'Décrit la salle' })).status, 201);
      assert.equal((await annuler()).status, 200);
      assert.equal((await contexte('moussa')).demande, null);
    }
    await qui.moussa.appeler('POST', `${S}/main`, { action: 'rendre' });

    // La règle : seul un responsable la change ; qui a modifié ne publie pas, même responsable.
    assert.equal((await qui.awa.appeler('POST', `${S}/reglages`, { autrePersonne: true })).status, 403);
    assert.equal((await saisir('moussa', 'Salle du siège, avec un écran.')).status, 200);
    assert.deepEqual((await qui.moussa.appeler('POST', `${S}/reglages`, { autrePersonne: true })).corps, { autrePersonne: true });
    assert.equal((await qui.moussa.appeler('GET', `${S}/publication`)).corps.autrePersonne, true);
    assert.equal((await qui.fatou.appeler('GET', `${S}/publication`)).corps.autrePersonne, false);
    assert.equal((await publier('moussa', 'Ma version')).corps.code, 'autre-personne-attendue');
    assert.equal((await qui.moussa.appeler('POST', `${S}/demande`, { phrase: 'Décrit la salle' })).status, 201);

    // Publier : phrase obligatoire, et refusée elle n'annule pas la demande ; la main est rendue, la demande est close.
    assert.equal((await publier('fatou')).corps.code, 'phrase-attendue');
    assert.ok((await contexte('fatou')).demande);
    const publiee = await publier('fatou', 'Décrit la salle du siège');
    assert.equal(publiee.status, 200, publiee.texte);
    assert.equal('echecs' in publiee.corps.version, false);
    const apres = await contexte('fatou');
    assert.deepEqual([apres.main, apres.demande, apres.version.phrase], [null, null, 'Décrit la salle du siège']);

    // Un scénario en échec n'empêche pas de publier : la version le porte. Une erreur du modèle, si.
    assert.equal((await saisir('fatou', 'Salle.')).status, 200);
    const brouillon = join(banc.donnees, 'projets/gestion-salles/.defar/brouillon/projet');
    const fichier = join(brouillon, 'modules/reservations/features/reserver-salle/scenarios.json');
    writeFileSync(fichier, readFileSync(fichier, 'utf8').replace('"duree": 1.5,', '"duree": 9,'));
    const etat = (await qui.khady.appeler('GET', `${S}/publication`)).corps;
    assert.equal(etat.erreurs, 0, 'le scénario changé reste valide');
    assert.equal(etat.scenarios.echecs.length, 1);
    assert.match(JSON.stringify((await qui.khady.appeler('GET', `${S}/versions/${apres.version.id}/changements?depuis=brouillon`)).corps.changements), /description/i);
    await qui.moussa.appeler('POST', `${S}/reglages`, { autrePersonne: false });
    assert.equal((await publier('fatou', 'Raccourcit la description')).corps.version.echecs, 1);
    const { versions } = (await qui.khady.appeler('GET', `${S}/versions`)).corps;
    assert.deepEqual(versions.map((v) => [v.phrase, v.echecs ?? 0]), [['Raccourcit la description', 1], ['Décrit la salle du siège', 0], ['Version de départ', 0]]);
    assert.equal((await qui.khady.appeler('GET', `${S}/versions/${versions[0].id}/changements?depuis=brouillon`)).status, 409);

    const journal = readFileSync(banc.registre.journalFichier, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    for (const [acte, n] of [['publication-demandee', 4], ['demande-retiree', 1], ['regle-de-publication', 2], ['publication', 2]]) assert.equal(journal.filter((x) => x.acte === acte).length, n, acte);
    assert.ok(!JSON.stringify(journal).includes('Décrit la salle'), 'le journal ne porte jamais la phrase');
  } finally { await banc.fermer(); }
});

const wf = process.env.DEFAR_WF;
let chromium = null;
try { ({ chromium } = (await import('playwright')).default ?? await import('playwright')); } catch { /* absent : test sauté */ }
const exige = process.env.DEFAR_NAVIGATEUR === 'obligatoire';

test('dans deux navigateurs : demander, relire et publier, comparer, exporter, repartir', { skip: !exige && (!wf || !chromium) && 'wf ou Playwright absent' }, async () => {
  assert.ok(wf && chromium, 'wf et Playwright sont exigés');
  const banc = await ouvrirBanc({ wf, comptes: true });
  const navigateur = await chromium.launch();
  const erreurs = [];
  try {
    for (const n of ['awa', 'moussa']) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom: NOMS[n] });
    await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable' });
    const adresse = `${banc.config.adresse}/p/gestion-salles/`;
    const [a, m] = await Promise.all(['awa', 'moussa'].map(async (nom) => {
      const page = await (await navigateur.newContext()).newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', (e) => erreurs.push(e.message));
      await page.goto(`${banc.config.adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe(nom)).secret}`);
      for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
      await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
      await page.goto(adresse);
      await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
      return page;
    }));
    const phrase = (p) => p.getByLabel('Ce que cette version apporte, en une phrase (obligatoire)');

    // Awa modifie, puis demande : sans phrase, la page le dit et rend le champ.
    await a.goto(`${adresse}#/modele/objets/reservations/Salle`);
    const champ = a.locator('[data-modele-detail] textarea').first();
    await champ.fill('Salle du siège.');
    const enregistree = a.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.status() === 200);
    await champ.blur();
    await enregistree;
    await a.goto(`${adresse}#/brouillon`);
    await a.getByRole('link', { name: 'Demander la publication…' }).click();
    await a.getByRole('heading', { name: 'Demander la publication' }).waitFor();
    await a.getByText('Tous les scénarios réussis').waitFor();
    await a.getByRole('button', { name: 'Demander la publication' }).click();
    await a.getByText('Écrivez une phrase').waitFor();
    assert.equal(await a.evaluate(() => document.activeElement.id), 'publier-phrase');
    await a.keyboard.type('Décrit la salle');
    assert.equal(await phrase(a).inputValue(), 'Décrit la salle', 'la faute disparaît sans gêner la frappe');
    assert.equal(await a.getByText('Écrivez une phrase').count(), 0);
    await a.getByRole('button', { name: 'Demander la publication' }).click();
    await a.getByRole('heading', { name: 'Publication demandée' }).waitFor();

    // Moussa l'apprend sans recharger, sur la vue d'ensemble ; l'accueil le dit aussi. Prendre la main ne lui est pas proposé.
    await m.getByRole('link', { name: /Awa Exemple demande la publication/ }).waitFor();
    assert.equal(await m.locator('.studio-avis').count(), 0);
    const accueil = await m.context().newPage();
    await accueil.goto(banc.config.adresse);
    await accueil.getByRole('link', { name: 'Relire et publier' }).waitFor();
    await accueil.close();
    await m.getByRole('link', { name: /Awa Exemple demande la publication/ }).click();
    await m.getByText('Proposée par Awa Exemple, vous pouvez la changer.').waitFor();
    assert.equal(await phrase(m).inputValue(), 'Décrit la salle');

    // Publier se confirme ; Échap revient au bouton ; la phrase changée ferme la confirmation.
    await m.getByRole('button', { name: 'Publier…' }).click();
    await m.getByRole('alertdialog', { name: 'Publier « Décrit la salle » ?' }).waitFor();
    assert.equal(await m.evaluate(() => document.activeElement.dataset.publication), 'publier');
    await m.keyboard.press('Escape');
    assert.equal(await m.evaluate(() => document.activeElement.dataset.publication), 'demander');
    await m.keyboard.press('Enter');
    await phrase(m).press('End');
    await m.keyboard.type(' du siège');
    assert.equal(await m.getByRole('alertdialog').count(), 0);
    await m.getByRole('button', { name: 'Publier…' }).click();
    await m.getByRole('button', { name: 'Publier la version' }).click();
    await m.getByText('Version publiée').waitFor();
    await m.getByRole('heading', { name: 'Décrit la salle du siège' }).waitFor();
    await m.locator('.studio-versions .studio-puces li').first().waitFor();

    // Awa voit la version neuve ; repartir est réservé au responsable, et la raison est dite.
    await a.goto(`${adresse}#/versions`);
    await a.getByRole('button', { name: /Décrit la salle du siège.*Version de référence/ }).waitFor();
    await a.getByText('c\'est réservé aux responsables du projet').waitFor();

    // Exporter, puis repartir de la version de départ : un brouillon s'ouvre, et la comparaison au brouillon est offerte.
    const [fichier] = await Promise.all([m.waitForEvent('download'), m.getByRole('button', { name: 'Exporter' }).click()]);
    assert.match(fichier.suggestedFilename(), /^gestion-salles-\d{4}-\d\d-\d\d\.zip$/);
    await m.getByText(`Fichier « ${fichier.suggestedFilename()} » préparé.`).waitFor();
    await m.getByRole('button', { name: /Version de départ/ }).click();
    await m.getByRole('button', { name: 'Repartir de cette version…' }).click();
    await m.getByRole('button', { name: 'Ouvrir le brouillon' }).click();
    await m.getByText('Brouillon ouvert').waitFor();
    await m.goto(`${adresse}#/versions`);
    await m.getByRole('button', { name: 'Repartir de cette version…', disabled: true }).waitFor();
    await m.getByLabel('par rapport à').selectOption('brouillon');
    await m.locator('.studio-versions .studio-puces li').first().waitFor();

    for (const [page, largeur] of [[m, 390], [m, 900]]) {
      await page.setViewportSize({ width: largeur, height: 844 });
      for (const ancre of ['#/versions', '#/publier']) {
        await page.goto(adresse + ancre);
        await page.locator('.studio-versions, .studio-controles').first().waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${ancre} ne dépasse pas à ${largeur} px`);
      }
    }
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});

test('le nouveau studio, dans deux navigateurs : demander, publier, comparer, exporter, repartir', { skip: !exige && !chromium && 'Playwright absent' }, async () => {
  const banc = await ouvrirBanc({ wf, comptes: true });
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

test('le nouveau studio et mon agent : le connecter, lui passer une demande, relire sa proposition', { skip: !exige && !chromium && 'Playwright absent' }, async () => {
  const banc = await ouvrirBanc({ wf, comptes: true });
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
