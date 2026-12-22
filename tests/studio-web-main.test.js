// Studio Web : barre de contexte et prise en main (docs/design/maquettes/UX-E/). Événements de la main côté serveur, puis
// un parcours à deux personnes dans un navigateur. Personnes et projets fictifs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerComptes } from '../src/studio-web/comptes.js';
import { creerMains } from '../src/studio-web/main.js';
import { ouvrirBanc } from './studio-web/banc.js';

const awa = { id: 'a', nom: 'Awa' };
const moussa = { id: 'b', nom: 'Moussa' };

test('chaque changement de main est annoncé, avec sa cause et la personne qui l\'avait', () => {
  const vus = [];
  const mains = creerMains({ limites: { mainInactive: 60000 }, surChangement: (projet, e) => vus.push([projet, e.cause, e.main?.id ?? null, e.de?.id ?? null]) });
  mains.prendre('p', awa);
  mains.prendre('p', awa); // une écriture de plus : rien de neuf
  assert.equal(mains.reprendre('p', moussa), 'a');
  mains.rendre('p', 'a'); // elle ne l'a plus
  mains.rendre('p', 'b');
  mains.fermer();
  assert.deepEqual(vus, [['p', 'prise', 'a', null], ['p', 'reprise', 'b', 'a'], ['p', 'rendue', null, 'b']]);
});

test('sans écriture, la main se libère à l\'heure dite, sans attendre une lecture', async () => {
  const mains = await new Promise((ok) => {
    const m = creerMains({ limites: { mainInactive: 30 }, surChangement: (_, e) => { if (e.cause === 'liberee') ok(m); } });
    m.prendre('p', awa);
    setTimeout(() => {}, 200); // la minuterie ne retient pas le processus
  });
  assert.equal(mains.lire('p'), null);
});

const wf = process.env.DEFAR_WF;
let chromium = null;
try { ({ chromium } = (await import('playwright')).default ?? await import('playwright')); } catch { /* absent : test sauté */ }
const exige = process.env.DEFAR_NAVIGATEUR === 'obligatoire';

test('dans deux navigateurs : la main reprise pendant une saisie, la saisie gardée puis remise, le lecteur', { skip: !exige && (!wf || !chromium) && 'wf ou Playwright absent' }, async () => {
  assert.ok(wf && chromium, 'wf et Playwright sont exigés');
  const banc = await ouvrirBanc({ wf, comptes: true });
  const navigateur = await chromium.launch();
  const erreurs = [];
  try {
    for (const [n, nom] of [['awa', 'Awa Exemple'], ['moussa', 'Moussa Exemple'], ['khady', 'Khady Exemple']]) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom });
    await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable', khady: 'lecteur' });
    const fiche = `${banc.config.adresse}/p/gestion-salles/#/modele/objets/reservations/Salle`;
    const ouvrir = async (nom) => {
      const page = await (await navigateur.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })).newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', (e) => erreurs.push(e.message));
      await page.goto(`${banc.config.adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe(nom)).secret}`);
      for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill('trois baobabs au bord');
      await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
      await page.goto(fiche);
      await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
      return page;
    };
    const [a, m, k] = await Promise.all(['awa', 'moussa', 'khady'].map(ouvrir));
    const champ = (p) => p.locator('[data-modele-detail] textarea').first();
    const contexte = (p) => p.locator('[data-web-menu="contexte"]');

    // Le lecteur lit : champs fermés, avec la raison ; aucune prise en main offerte.
    await k.getByText('Votre droit sur ce projet est Lecteur').waitFor();
    assert.equal(await champ(k).isEditable(), false);
    await contexte(k).click();
    assert.equal(await k.getByRole('button', { name: 'Prendre la main' }).count(), 0);

    // La première saisie d'Awa prend la main ; les autres pages le montrent et ferment leurs champs, sans recharger.
    await champ(a).fill('Salle du siège.');
    await champ(a).blur();
    await contexte(a).filter({ hasText: 'Vous modifiez' }).waitFor();
    await contexte(m).filter({ hasText: 'Awa modifie depuis' }).waitFor();
    await m.getByText('Les champs se rouvriront dès que la main sera libre.').waitFor();
    assert.equal(await champ(m).isEditable(), false);

    // Moussa reprend la main au milieu d'une saisie d'Awa : confirmation, Échap, puis pour de bon.
    await champ(a).fill('Salle du siège, avec écran.');
    await m.getByRole('button', { name: 'Reprendre la main…' }).click();
    await m.getByRole('alertdialog').getByText(/Son travail est gardé/).waitFor();
    await m.keyboard.press('Escape');
    assert.equal(await m.getByRole('alertdialog').count(), 0);
    await contexte(m).click();
    await m.locator('.studio-bulle').getByRole('button', { name: 'Reprendre la main…' }).click();
    await m.getByRole('alertdialog').getByRole('button', { name: 'Reprendre la main' }).click();
    await contexte(m).filter({ hasText: 'Vous modifiez' }).waitFor();
    await a.getByRole('heading', { name: /Moussa Exemple a repris la main à \d+ h \d\d/ }).waitFor();
    await a.locator('.studio-extrait').getByText('Salle du siège, avec écran.').waitFor();
    assert.deepEqual([await champ(a).isEditable(), await champ(a).inputValue()], [false, 'Salle du siège.'], 'le champ montre le brouillon, en lecture');
    await a.getByRole('button', { name: 'Copier le texte' }).click();
    await a.getByText('Texte copié').waitFor();
    assert.equal(await a.evaluate(() => navigator.clipboard.readText()), 'Salle du siège, avec écran.');

    // La saisie gardée survit à un rechargement, puis revient dans son champ quand la main se libère.
    await a.reload();
    await a.locator('.studio-extrait').getByText('Salle du siège, avec écran.').waitFor();
    await contexte(m).click();
    await m.getByRole('button', { name: 'Rendre la main' }).click();
    await a.getByRole('heading', { name: 'La main est libre' }).waitFor();
    assert.equal(await champ(a).isEditable(), true, 'les champs se rouvrent');
    await a.goto(`${banc.config.adresse}/p/gestion-salles/#/`);
    const enregistree = a.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.status() === 200);
    await a.getByRole('button', { name: 'Prendre la main et remettre ma saisie' }).click();
    await enregistree;
    assert.equal(await champ(a).inputValue(), 'Salle du siège, avec écran.');
    await a.locator('.studio-extrait').waitFor({ state: 'detached' });
    await contexte(m).filter({ hasText: 'Awa modifie' }).waitFor();

    // Rendue par Awa : Moussa en est averti et la prend d'un clic. Publier reste au responsable.
    await a.goto(`${banc.config.adresse}/p/gestion-salles/#/brouillon`);
    await a.getByRole('link', { name: 'Demander la publication…' }).waitFor();
    assert.equal(await a.locator('wf-button[data-action="brouillon-publier"]').count(), 0);
    await contexte(a).click();
    await a.getByRole('button', { name: 'Rendre la main' }).click();
    await m.getByRole('heading', { name: 'Awa Exemple a rendu la main' }).waitFor();
    await m.locator('.studio-avis').getByRole('button', { name: 'Prendre la main' }).click();
    await contexte(m).filter({ hasText: 'Vous modifiez' }).waitFor();
    assert.equal(await champ(m).isEditable(), true);

    // Le sélecteur de projets au clavier, le thème choisi qui reste, et rien qui dépasse sur un téléphone.
    await m.getByRole('button', { name: /changer de projet/ }).click();
    await m.getByRole('link', { name: 'Tous mes projets' }).waitFor();
    await m.waitForFunction(() => document.activeElement?.getAttribute('aria-current') === 'true');
    await m.keyboard.press('ArrowDown');
    assert.equal(await m.evaluate(() => document.activeElement.textContent), 'Tous mes projets');
    await m.keyboard.press('Escape');
    const fond = () => m.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const clair = await fond();
    await m.getByRole('button', { name: /Compte de/ }).click();
    await m.getByRole('button', { name: 'Passer au thème sombre' }).click();
    assert.notEqual(await fond(), clair);
    await m.reload();
    await contexte(m).waitFor();
    assert.notEqual(await fond(), clair, 'le thème est gardé');
    for (const width of [1024, 390]) {
      await m.setViewportSize({ width, height: 844 });
      assert.equal(await m.evaluate(() => { const b = document.querySelector('.studio-barre'); return b.scrollWidth <= b.clientWidth; }), true, `la barre tient dans ${width} px`);
    }
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});
