// Studio Web : états (docs/design/maquettes/UX-E/) : projet introuvable, qui s'ouvre, trop de projets ouverts, accueil en
// chargement, taille atteinte, studio en panne, retrait du projet. Personnes et projets fictifs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { creerComptes } from '../src/studio-web/comptes.js';
import { libWfLocale } from '../src/studio/serveur.js';
import { ouvrirBanc, RACINE } from './studio-web/banc.js';

const NAVIGATION = { accept: 'text/html', 'sec-fetch-dest': 'document' };
const P = '/p/gestion-salles';
/** Ferme tout projet que l'accueil a ouvert pour ses résumés, une fois ceux-ci calculés. */
async function fermerTout({ passerelle: { processus, resumes } }, ...projets) {
  await resumes.aJour(projets);
  for (const p of projets) { const o = processus.ouvert(p); if (o) { processus.tuer(o); await o.fini; } }
}

test('la page servie par Caddy : les couleurs du système de design, et rien demandé au studio', () => {
  const page = readFileSync(join(RACINE, 'deploiement/studio-web/indisponible.html'), 'utf8');
  const { tokens } = JSON.parse(readFileSync(join(RACINE, 'docs/design/systeme-atelier/tokens.json'), 'utf8')).color;
  const [clair, sombre] = page.split('@media (prefers-color-scheme: dark)');
  for (const [css, theme] of [[clair, 'light'], [sombre, 'dark']]) {
    const lues = [...css.matchAll(/--([a-z-]+): (#[0-9a-f]{6})/g)];
    assert.equal(lues.length, 6);
    for (const [, nom, valeur] of lues) assert.equal(valeur, tokens.find((x) => x.name === nom).value[theme], `${nom} (${theme})`);
  }
  assert.ok(!/(src|href)=/.test(page));
});

test('introuvable, projet qui s\'ouvre, accueil qui attend, trop de projets : chaque page dit la suite', async () => {
  const banc = await ouvrirBanc({ limites: { projetsOuverts: 1, patience: 0 } });
  try {
    banc.admettre('awa', 'moussa');
    await banc.installer('gestion-salles', { awa: 'responsable' });
    await banc.installer('conges', { awa: 'responsable' }, 'Gestion des congés');
    const [awa, moussa] = [await banc.connecter('awa'), await banc.connecter('moussa')];

    // Un projet des autres et un projet qui n'existe pas donnent la même page.
    const [autre, aucun] = [await moussa.aller(`${P}/`, { entetes: NAVIGATION }), await moussa.aller('/p/inconnu/', { entetes: NAVIGATION })];
    assert.deepEqual([autre.status, autre.texte], [404, aucun.texte]);
    assert.match(autre.texte, /<h1>Projet introuvable<\/h1>.*vous n&#39;en êtes pas membre.*href="\/">Aller à mes projets/s);
    assert.match((await moussa.aller('/administration/personnes', { entetes: NAVIGATION })).texte, /<h1>Introuvable<\/h1>/);
    assert.equal((await moussa.appeler('GET', `${P}/api/projet`)).corps.code, 'projet-introuvable');

    await fermerTout(banc, 'gestion-salles', 'gestion-des-conges');
    // Un navigateur voit que le projet s'ouvre ; sa seconde demande attend la réponse.
    const ouverture = await awa.aller(`${P}/`, { entetes: NAVIGATION });
    assert.ok(ouverture.texte.length < 3000, 'la page du studio est venue tout de suite');
    assert.match(ouverture.texte, /<main data-ouverture aria-busy="true"><div class="chargement">.*<h1 class="chargement-nom">gestion-salles<\/h1><p class="chargement-texte" role="status">Ouverture du projet…/);
    // La page du studio montre ensuite le même écran, au nom du projet.
    const studio = (await awa.aller(`${P}/`, { entetes: NAVIGATION })).texte;
    assert.match(studio, /\/theme\.js/);
    assert.match(studio, /<div id="studio"><div class="chargement">.*<p class="chargement-nom">gestion-salles<\/p><p class="chargement-texte" role="status">Ouverture du projet…/);
    assert.equal((await awa.aller('/chargement.css')).status, 200);
    assert.ok(!(await awa.aller(`${P}/`, { entetes: NAVIGATION })).texte.includes('data-ouverture'));

    // Un projet que quelqu'un regarde ne cède pas sa place.
    const { processus } = banc.passerelle;
    const liberer = processus.occuper(processus.ouvert('gestion-salles'));
    const plein = await awa.aller('/p/gestion-des-conges/', { entetes: NAVIGATION });
    assert.equal(plein.status, 503);
    assert.match(plein.texte, /Le studio garde 1 projet ouvert à la fois, et cette limite est atteinte\. Gestion des congés et son brouillon sont intacts\./);
    liberer();

    // L'accueil dont les résumés tardent : l'en-tête et le squelette partent d'abord, dans un seul document.
    const { resumes } = banc.passerelle;
    const { aJour } = resumes;
    resumes.aJour = () => new Promise((ok) => { setTimeout(ok, 200); });
    const lent = (await awa.aller('/')).texte;
    resumes.aJour = aJour;
    assert.match(lent, /Chargement de vos projets.*<main class="large">.*<h1>Mes projets<\/h1>/s);
    for (const x of ['<!doctype', '</html>', '<header', '<h1>']) assert.equal(lent.split(x).length, 2, x);
  } finally { await banc.fermer(); }
});

test('un fichier de trop : le refus dit la limite', async () => {
  const banc = await ouvrirBanc();
  try {
    banc.admettre('awa');
    await banc.installer('gestion-salles', { awa: 'responsable' });
    const awa = await banc.connecter('awa');
    banc.registre.definirLimites({ ...banc.registre.limites(), tailleProjet: 1 });
    writeFileSync(join(banc.registre.dossierDuProjet('gestion-salles'), 'poids'), Buffer.alloc(1024 * 1024));
    const r = await awa.appeler('POST', `${P}/api/ressources`, {});
    assert.deepEqual([r.status, r.corps.code, r.corps.details], [413, 'projet-trop-grand', { tailleMo: 1 }]);
  } finally { await banc.fermer(); }
});

const exige = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const wf = [process.env.DEFAR_WF, join(RACINE, '..', 'wf')].find((d) => d && libWfLocale(d)) ?? null;
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* Playwright absent */ }

test('dans un navigateur : ouverture, panne pendant une saisie, studio relancé, taille atteinte, retrait', { skip: !exige && (!wf || !chromium) && 'wf ou Playwright absent', timeout: 180000 }, async () => {
  assert.ok(wf && chromium, 'wf et Playwright sont exigés');
  const banc = await ouvrirBanc({ wf, comptes: true, limites: { patience: 0 } });
  const navigateur = await chromium.launch();
  try {
    banc.admettre('awa', 'moussa');
    await banc.installer('epreuve-documents', { moussa: 'responsable', awa: 'concepteur' }, 'Sorties de matériel');
    const page = await (await navigateur.newContext()).newPage();
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    const phrase = 'trois baobabs au bord';
    await page.goto(`${banc.config.adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe('awa')).secret}`);
    for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill(phrase);
    await page.getByRole('button', { name: 'Enregistrer et entrer' }).click();
    await page.getByRole('heading', { name: 'Mes projets' }).waitFor();
    await fermerTout(banc, 'sorties-de-materiel');

    // Le projet s'ouvre : la page l'annonce, puis montre la fiche demandée, ancre comprise.
    await page.goto(`${banc.config.adresse}/p/sorties-de-materiel/#/modele/objets`);
    await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
    assert.equal(new URL(page.url()).hash, '#/modele/objets');
    await page.locator('a[href="#/modele/objets/materiel/Equipement"]').first().click();
    const champ = page.locator('[data-modele-detail] textarea').first();
    await champ.waitFor();

    // Écrire de nouveau avant que la page ait fini de prendre en compte la saisie précédente : le redessin remis à la
    // sortie du champ ne remplace pas la saisie encore en route par la valeur d'avant.
    const retenir = async (adresse) => { let laisser; const tenue = new Promise((ok) => { laisser = ok; }); await page.route(adresse, async (r) => { await tenue; await r.continue(); }); return laisser; };
    const relire = await retenir('**/api/modele/index?modules=*');
    const relecture = page.waitForRequest(/index\?modules=/);
    await champ.fill('Une première description.');
    await champ.blur();
    await relecture;
    await champ.fill('Une description reprise aussitôt.');
    relire();
    await page.waitForTimeout(500);
    const enregistrer = await retenir('**/api/saisies');
    await champ.blur();
    const lien = page.locator('nav a').first();
    await lien.focus();
    await lien.blur();
    await page.waitForTimeout(700);
    assert.equal(await champ.inputValue(), 'Une description reprise aussitôt.');
    const reprise = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.status() === 200);
    enregistrer();
    await reprise;

    // Une coupure : la saisie attend, reste à l'écran, puis part d'elle-même.
    await page.context().setOffline(true);
    await champ.fill('Première description, pendant la coupure.');
    await champ.blur();
    await page.getByRole('heading', { name: 'Le studio ne répond plus' }).waitFor();
    await page.getByRole('button', { name: 'Réessayer maintenant' }).click();
    await page.waitForTimeout(2500);
    assert.equal(await champ.inputValue(), 'Première description, pendant la coupure.');
    const enregistree = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.status() === 200);
    await page.context().setOffline(false);
    await page.getByRole('button', { name: 'Réessayer maintenant' }).click();
    await page.getByText('Le studio répond de nouveau.').waitFor();
    await enregistree;
    await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');

    // Le studio relancé a oublié les sessions : panne, puis mot de passe sur place, puis la saisie part.
    await banc.couper();
    await champ.fill('Seconde description, pendant la relance.');
    await champ.blur();
    await page.getByRole('heading', { name: 'Le studio ne répond plus' }).waitFor();
    await banc.relancer();
    await page.getByRole('heading', { name: 'Votre session a expiré' }).waitFor({ timeout: 20000 }); // sans rien toucher
    await page.getByLabel('Mot de passe de awa@exemple.test').fill(phrase);
    const seconde = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.status() === 200);
    await page.getByRole('button', { name: 'Se reconnecter' }).click();
    await seconde;
    await page.getByText(/Enregistré dans le brouillon/).waitFor();
    assert.equal(await champ.inputValue(), 'Seconde description, pendant la relance.');
    await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');

    // La réponse du mandataire à la place du studio vaut une panne ; un geste qui n'est pas sûr n'est pas refait.
    let envois = 0;
    await page.route('**/api/maquettes', (r) => { envois += 1; return r.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Le studio est indisponible</h1>' }); });
    await page.goto(`${banc.config.adresse}/p/sorties-de-materiel/#/modele/ecrans`);
    await page.getByRole('button', { name: 'Maquettes' }).click();
    await page.getByText(/Le studio n'a pas répondu/i).waitFor();
    assert.equal(envois, 1);

    // Taille atteinte : l'avis nomme le fichier.
    banc.passerelle.registre.definirLimites({ ...banc.passerelle.registre.limites(), tailleProjet: 1 });
    await page.goto(`${banc.config.adresse}/p/sorties-de-materiel/#/modele/documents`);
    const depot = page.locator('[data-depot-gabarit]').first();
    await depot.locator('input[type="file"]').setInputFiles({ name: 'plan-du-site.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(1024 * 1024, '%PDF-1.7 ') });
    await depot.locator('[data-action="deposer-gabarit"]').click();
    await page.getByRole('heading', { name: 'Ce projet a atteint sa taille maximale (1 Mo)' }).waitFor();
    await page.getByText('« plan-du-site.pdf » n\'a pas été ajouté').waitFor();
    await page.getByRole('button', { name: 'Fermer' }).click();

    // Retirée du projet pendant une saisie : la page le dit, garde ce qui s'écrivait, et se ferme à la modification.
    await page.goto(`${banc.config.adresse}/p/sorties-de-materiel/#/modele/objets`);
    // La fiche est nommée : la page quittée, encore affichée, a d'autres liens vers les objets (son module, par exemple).
    await page.locator('a[href="#/modele/objets/materiel/Equipement"]').first().click();
    await champ.fill('Troisième description, jamais enregistrée.');
    banc.passerelle.registre.retirerMembre('sorties-de-materiel', banc.idDe('awa'), banc.registre.personne(banc.idDe('moussa')));
    await page.getByRole('heading', { name: 'Vous n\'êtes plus membre de ce projet' }).waitFor({ timeout: 20000 });
    await page.getByText('Troisième description, jamais enregistrée.').waitFor();
    assert.equal(await champ.count() && await champ.isEditable(), false);
    await page.getByRole('link', { name: 'Aller à mes projets' }).click();
    await page.getByRole('heading', { name: 'Aucun projet pour l\'instant' }).waitFor();
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});
