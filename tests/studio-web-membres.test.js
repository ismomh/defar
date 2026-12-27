// Studio Web : page « Membres » (docs/design/maquettes/UX-E/). Côté serveur, puis un parcours à deux personnes dans un
// navigateur. Personnes et projets fictifs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creerComptes } from '../src/studio-web/comptes.js';
import { ouvrirBanc } from './studio-web/banc.js';

const NOMS = { awa: 'Awa Exemple', moussa: 'Moussa Exemple', fatou: 'Fatou Exemple' };

test('membres : des noms seulement, un geste change une chose à la fois, une personne rétrogradée perd la main', async () => {
  const banc = await ouvrirBanc();
  try {
    for (const [n, nom] of Object.entries(NOMS)) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom });
    await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable' });
    const [awa, moussa] = [await banc.connecter('awa'), await banc.connecter('moussa')];
    const S = '/studio/projets/gestion-salles';
    const M = `${S}/membres`;

    // Un responsable choisit parmi les personnes admises ; les autres membres ne voient que ceux du projet.
    const vu = (await moussa.appeler('GET', M)).corps;
    assert.deepEqual(vu.membres.map((m) => m.nom).sort(), ['Awa Exemple', 'Moussa Exemple']);
    assert.ok(vu.admissibles.some((p) => p.id === banc.idDe('fatou') && p.nom === 'Fatou Exemple'));
    assert.equal(vu.assistantActif, false);
    assert.ok(!JSON.stringify(vu).includes('fatou@exemple.test'), 'aucun identifiant tant que les noms suffisent');
    const parAwa = (await awa.appeler('GET', M)).corps;
    assert.deepEqual([parAwa.admissibles, parAwa.auteurs], [undefined, undefined]);

    // Deux personnes du même nom : l'identifiant les distingue, pour le responsable seulement.
    banc.registre.admettre({ identifiant: 'awa.bis@exemple.test', nom: 'Awa Exemple' });
    const homonymes = (await moussa.appeler('GET', M)).corps;
    assert.equal(homonymes.membres.find((m) => m.nom === 'Awa Exemple').identifiant, 'awa@exemple.test');
    assert.equal(homonymes.admissibles.find((m) => m.nom === 'Awa Exemple').identifiant, 'awa.bis@exemple.test');
    assert.ok(!(await awa.appeler('GET', M)).texte.includes('@exemple.test'));

    // Le droit et l'assistant se changent séparément ; l'autre garde sa valeur.
    const id = banc.idDe('awa');
    const lu = (r) => { const m = r.corps.membres.find((x) => x.id === id); return [m.droit, m.assistant]; };
    assert.deepEqual(lu(await moussa.appeler('POST', M, { personne: id, assistant: true })), ['concepteur', true]);
    assert.equal((await awa.appeler('POST', `${S}/main`, { action: 'prendre' })).status, 200);
    assert.deepEqual(lu(await moussa.appeler('POST', M, { personne: id, droit: 'lecteur' })), ['lecteur', true]);
    assert.equal((await moussa.appeler('GET', S)).corps.main, null);
    assert.equal((await moussa.appeler('POST', M, { personne: id })).status, 400);
    assert.equal((await moussa.appeler('POST', M, { personne: 'u000000000000', droit: 'lecteur' })).corps.code, 'personne-non-admise');
    assert.equal((await moussa.appeler('POST', M, { personne: banc.idDe('fatou'), assistant: true })).corps.code, 'membre-absent');
    assert.equal((await moussa.appeler('POST', M, { personne: banc.idDe('moussa'), droit: 'lecteur' })).corps.code, 'dernier-responsable');
    const journal = readFileSync(banc.registre.journalFichier, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.acte === 'membre-defini' && l.personne === id && l.par);
    assert.deepEqual(journal.map((l) => [l.droit, l.assistant]), [[undefined, true], ['lecteur', undefined]]);

    // Nom du projet : un responsable le change, l'adresse reste ; un autre membre ne le peut pas.
    assert.equal((await awa.appeler('POST', `${S}/nom`, { libelle: 'Autre nom' })).status, 403);
    assert.equal((await moussa.appeler('POST', `${S}/nom`, { libelle: '   ' })).status, 400);
    assert.deepEqual((await moussa.appeler('POST', `${S}/nom`, { libelle: 'Salles du site' })).corps, { id: 'gestion-salles', libelle: 'Salles du site' });
    assert.equal((await awa.appeler('GET', S)).corps.libelle, 'Salles du site');
    const renommes = readFileSync(banc.registre.journalFichier, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.acte === 'projet-renomme');
    assert.equal(renommes.length, 1);
    assert.ok(!JSON.stringify(renommes).includes('Salles du site'), 'le journal ne garde pas ce qui est saisi');
  } finally { await banc.fermer(); }
});

const exige = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const wf = process.env.DEFAR_WF;
let chromium = null;
try { ({ chromium } = (await import('playwright')).default); } catch { /* absent en local */ }

test('dans deux navigateurs : ajouter, changer un droit, régler la publication, retirer', { skip: !exige && (!wf || !chromium) && 'wf ou Playwright absent' }, async () => {
  assert.ok(wf && chromium, 'wf et Playwright sont exigés');
  const banc = await ouvrirBanc({ wf, comptes: true });
  const navigateur = await chromium.launch();
  const erreurs = [];
  try {
    for (const [n, nom] of Object.entries(NOMS)) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom });
    await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable' });
    const adresse = `${banc.config.adresse}/p/gestion-salles/`;
    const [a, m] = await Promise.all(['awa', 'moussa'].map(async (nom) => {
      const page = await (await navigateur.newContext()).newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', (e) => erreurs.push(e.message));
      await page.goto(`${banc.config.adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe(nom)).secret}`);
      for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
      await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
      await page.goto(`${adresse}#/membres`);
      await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
      await page.getByRole('rowheader', { name: /Moussa Exemple/ }).waitFor();
      return page;
    }));
    const actif = (p) => p.evaluate(() => document.activeElement.dataset.cle);

    // Awa lit : aucun geste. Moussa, seul responsable, ne peut ni se retirer ni changer son droit. La colonne suit l'assistant ou les agents.
    assert.equal(await a.locator('main :is(select, input, .studio-membres button)').count(), 0);
    assert.equal(await m.getByLabel('Droit de Moussa Exemple').isDisabled(), true);
    assert.equal(await m.getByRole('button', { name: 'Retirer Moussa Exemple' }).isDisabled(), true);
    assert.equal(await m.getByRole('columnheader', { name: 'Assistant et agents' }).count(), 1);
    banc.registre.definirAgents({ coupe: true });
    await m.reload();
    await m.getByRole('rowheader', { name: /Moussa Exemple/ }).waitFor();
    assert.equal(await m.getByRole('columnheader', { name: 'Assistant et agents' }).count(), 0);
    banc.registre.definirAgents({ coupe: false });

    // Ajouter : sans personne, la page le dit ; ensuite la liste se met à jour chez les deux.
    await m.getByRole('button', { name: 'Ajouter' }).click();
    await m.getByText('Choisissez une personne.').waitFor();
    assert.equal(await actif(m), 'ajout-personne');
    await m.getByLabel('Personne', { exact: true }).selectOption({ label: 'Fatou Exemple' });
    await m.getByLabel('Droit', { exact: true }).selectOption('responsable');
    await m.getByRole('button', { name: 'Ajouter' }).click();
    await m.getByText('Fatou Exemple fait partie du projet, avec le droit Responsable.').waitFor();
    await a.getByRole('rowheader', { name: /Fatou Exemple/ }).waitFor();
    assert.equal(await m.getByLabel('Droit de Moussa Exemple').isDisabled(), false, 'il n\'est plus seul responsable');

    // Un droit changé vaut aussitôt dans la page de l'autre, au clavier comme à la souris.
    await m.getByLabel('Droit d\'Awa Exemple').selectOption('responsable');
    await m.getByText('Awa Exemple a maintenant le droit Responsable.').waitFor();
    assert.equal(await actif(m), `droit-${banc.idDe('awa')}`);
    await a.getByRole('heading', { name: 'Ajouter une personne' }).waitFor();
    await m.getByLabel('Droit d\'Awa Exemple').selectOption('lecteur');
    await a.getByRole('heading', { name: 'Ajouter une personne' }).waitFor({ state: 'detached' });

    const regle = m.getByRole('checkbox', { name: /Faire publier par une autre personne/ });
    await regle.click();
    await m.getByText('Une autre personne devra publier.').waitFor();
    assert.equal(await regle.isChecked(), true);
    assert.deepEqual(banc.registre.reglages('gestion-salles'), { autrePersonne: true });

    // Renommer le projet : la page et la barre du haut suivent.
    await m.getByLabel('Nom', { exact: true }).fill('Salles du site');
    await m.getByLabel('Nom', { exact: true }).press('Enter');
    await m.getByText('Le projet s\'appelle maintenant « Salles du site ».').waitFor();
    await m.locator('.studio-barre').getByText('Salles du site').first().waitFor();

    // Retirer se confirme ; Échap rend le focus ; la personne retirée perd l'accès.
    await m.getByRole('button', { name: 'Retirer Awa Exemple' }).click();
    await m.getByRole('alertdialog', { name: 'Retirer Awa Exemple du projet ?' }).waitFor();
    assert.equal(await actif(m), 'confirmer');
    await m.keyboard.press('Escape');
    assert.equal(await actif(m), `retirer-${banc.idDe('awa')}`);
    await m.keyboard.press('Enter');
    await m.getByRole('button', { name: 'Retirer du projet' }).click();
    await m.getByText('Awa Exemple ne fait plus partie du projet.').waitFor();
    assert.equal(banc.registre.droit('gestion-salles', banc.idDe('awa')), null);

    for (const width of [390, 900]) {
      await m.setViewportSize({ width, height: 800 });
      assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rien ne dépasse à ${width} px`);
    }
    // Se retirer soi-même ramène à l'accueil.
    await m.getByRole('button', { name: 'Retirer Moussa Exemple' }).click();
    await m.getByRole('button', { name: 'Retirer du projet' }).click();
    await m.waitForURL(`${banc.config.adresse}/`);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});
