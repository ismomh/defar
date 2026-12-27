// Studio Web : états (docs/design/maquettes/UX-E/) : projet introuvable, qui s'ouvre, trop de projets ouverts, accueil en
// chargement, taille atteinte, studio en panne, retrait du projet. Personnes et projets fictifs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ouvrirBanc, RACINE } from './studio-web/banc.js';
import { chromium, description, entrer, pret, sauter } from './studio-web/navigateur.js';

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

test('dans un navigateur : ouverture, saisies qui se suivent, réponse du mandataire, taille atteinte, retrait', { skip: sauter, timeout: 180000 }, async () => {
  const banc = await ouvrirBanc({ comptes: true, limites: { patience: 0 } });
  const navigateur = await chromium.launch();
  try {
    banc.admettre('awa', 'moussa');
    await banc.installer('epreuve-documents', { moussa: 'responsable', awa: 'concepteur' }, 'Sorties de matériel');
    const erreurs = [];
    const page = await entrer(navigateur, banc, 'awa', { erreurs });
    await page.getByRole('heading', { name: 'Mes projets' }).waitFor();
    await fermerTout(banc, 'sorties-de-materiel');

    // Le projet s'ouvre : la page l'annonce, puis montre la fiche demandée, ancre comprise.
    await page.goto(`${banc.config.adresse}/p/sorties-de-materiel/#/modele/objets`);
    await pret(page);
    assert.equal(new URL(page.url()).hash, '#/modele/objets');
    await page.goto(`${banc.config.adresse}/p/sorties-de-materiel/#/modele/objets/materiel/Equipement`);
    const champ = description(page);
    await champ.waitFor();

    // Écrire de nouveau avant que la page ait fini de prendre en compte la saisie précédente : le redessin remis à la
    // sortie du champ ne remplace pas la saisie encore en route par la valeur d'avant.
    const retenir = async (adresse) => { let laisser; const tenue = new Promise((ok) => { laisser = ok; }); await page.route(adresse, async (r) => { await tenue; await r.continue(); }); return laisser; };
    const relire = await retenir('**/api/modele/element?*');
    const relecture = page.waitForRequest(/modele\/element\?/);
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

    // Panne, studio relancé, session expirée : clients/studio/e2e/cadre-web.spec.ts.
    // La réponse du mandataire à la place du studio vaut une panne ; un geste qui n'est pas sûr n'est pas refait.
    let envois = 0;
    await page.route('**/api/maquettes', (r) => { envois += 1; return r.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Le studio est indisponible</h1>' }); });
    await page.goto(`${banc.config.adresse}/p/sorties-de-materiel/#/modele/ecrans`);
    await page.getByRole('radio', { name: 'Liste' }).click();
    await page.getByRole('button', { name: 'Maquettes à montrer' }).click();
    await page.getByText(/Le studio n'a pas répondu/i).waitFor();
    assert.equal(envois, 1);

    // Taille atteinte : la fenêtre le dit sous le champ.
    banc.passerelle.registre.definirLimites({ ...banc.passerelle.registre.limites(), tailleProjet: 1 });
    await page.goto(`${banc.config.adresse}/p/sorties-de-materiel/#/modele/documents/materiel/bon-de-sortie`);
    await page.getByRole('button', { name: /^Actions/ }).click();
    await page.getByRole('menuitem', { name: 'Remplacer le gabarit…' }).click();
    await page.locator('input[type="file"]').setInputFiles({ name: 'plan-du-site.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(1024 * 1024, '%PDF-1.7 ') });
    await page.getByRole('alert').getByText('Ce projet a atteint sa taille maximale').waitFor();
    assert.equal(await page.getByRole('dialog').getByRole('button', { name: 'Remplacer' }).getAttribute('aria-disabled'), 'true');
    await page.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();

    // Retirée du projet pendant une saisie : la page le dit, garde ce qui s'écrivait, et se ferme à la modification.
    await page.goto(`${banc.config.adresse}/p/sorties-de-materiel/#/modele/objets`);
    await page.goto(`${banc.config.adresse}/p/sorties-de-materiel/#/modele/objets/materiel/Equipement`);
    await champ.fill('Troisième description, jamais enregistrée.');
    banc.passerelle.registre.retirerMembre('sorties-de-materiel', banc.idDe('awa'), banc.registre.personne(banc.idDe('moussa')));
    await page.getByText('Vous n\'êtes plus membre de ce projet', { exact: true }).waitFor({ timeout: 20000 });
    await page.getByText('Troisième description, jamais enregistrée.').waitFor();
    assert.equal(await champ.count() && await champ.isEditable(), false);
    await page.getByRole('link', { name: 'Aller à mes projets' }).click();
    await page.getByRole('heading', { name: 'Aucun projet pour l\'instant' }).waitFor();
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await banc.fermer(); }
});
