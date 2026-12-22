#!/usr/bin/env node
// Captures du Studio Web pour la documentation et la comparaison à la maquette UX-E, en thème clair et sombre :
//   node scripts/capturer-studio-web.mjs [--wf <clone de wf>] [--sortie docs/captures/studio-web]
// Passerelle d'essai sur des données temporaires (tests/studio-web/banc.js), personnes et projets fictifs. Demande
// Playwright. Étapes 1 à 5 du travail P7 : connexion et mots de passe, accueil et création, barre de
// contexte et prise en main, essai (`3bis`, demande clients/web/dist), publication et versions (4), membres (5), administration (6),
// états (7), import (8). `--etape 3` : cette
// étape seule.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { creerComptes } from '../src/studio-web/comptes.js';
import { Refus } from '../src/studio-web/registre.js';
import { archivesDEssai } from '../tests/studio-web/archives.js';
import { ouvrirBanc } from '../tests/studio-web/banc.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const { values: o } = parseArgs({ options: { etape: { type: 'string' }, wf: { type: 'string' }, sortie: { type: 'string', default: join(racine, 'docs/captures/studio-web') } } });
const wf = o.wf ?? process.env.DEFAR_WF ?? join(racine, '..', 'wf');
const sortie = resolve(o.sortie);
mkdirSync(sortie, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const PHRASE = 'trois baobabs au bord';

const banc = await ouvrirBanc({ wf, comptes: true, organisation: false, ia: { cle: 'sans-objet', modele: 'modele-d-essai', plafondMois: 20, plafondProjet: 10, fournisseur: 'http://127.0.0.1:9' } }); // aucun appel n'est fait
const navigateur = await chromium.launch();
try {
  banc.registre.admettre({ identifiant: 'awa@exemple.test', nom: 'Awa Exemple' });
  await banc.installer('conges', { awa: 'responsable' });
  const { adresse } = banc.config;
  const lien = () => `${adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe('awa')).secret}`;
  const THEMES = [['clair', 'light'], ['sombre', 'dark']];
  const themes = (etape) => (!o.etape || o.etape === etape ? THEMES : []);
  for (const [theme, colorScheme] of themes('1')) {
    const contexte = await navigateur.newContext({ colorScheme, deviceScaleFactor: 2, viewport: { width: 1440, height: 820 }, locale: 'fr-FR' });
    const page = await contexte.newPage();
    const prendre = (nom) => page.screenshot({ path: join(sortie, `${nom}-${theme}.jpg`), type: 'jpeg', quality: 80 });
    const envoyer = (nom) => Promise.all([page.waitForNavigation(), page.getByRole('button', { name: nom }).click()]);

    await page.goto(`${adresse}/connexion`);
    await page.getByLabel('Identifiant').fill('awa@exemple.test');
    await page.getByLabel('Mot de passe').fill(PHRASE);
    await prendre('1-connexion');
    await page.getByLabel('Identifiant').fill(`inconnu-${theme}@exemple.test`);
    for (let i = 0; i < 5; i += 1) { await page.getByLabel('Mot de passe').fill('faux'); await envoyer('Se connecter'); }
    await prendre('2-trop-d-essais');

    await page.goto(lien());
    await prendre('3-invitation');
    for (const l of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(l, { exact: true }).fill(PHRASE);
    await envoyer('Enregistrer et entrer');
    await page.goto(`${adresse}/mot-de-passe`);
    await page.getByLabel('Mot de passe actuel').fill('faux');
    for (const l of ['Nouveau mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(l, { exact: true }).fill(PHRASE);
    await envoyer('Changer le mot de passe');
    await prendre('4-changer-mot-de-passe');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${adresse}/p/conges/#/modele/objets/conges/DemandeConge`);
    await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
    await contexte.clearCookies();
    const champ = page.locator('[data-modele-detail] textarea').first();
    await champ.fill('Absence demandée par un agent. Un justificatif est demandé au-delà de trois jours.');
    await champ.blur();
    await page.getByRole('heading', { name: 'Votre session a expiré' }).waitFor();
    await prendre('5-session-expiree-sur-place');
    await contexte.addCookies([{ name: 'defar-studio', value: 'perime', url: adresse }]);
    await page.setViewportSize({ width: 1440, height: 820 });
    await page.reload();
    await prendre('6-session-expiree');
    await page.setViewportSize({ width: 390, height: 844 });
    await prendre('7-telephone');
    await contexte.close();
  }

  // Étape 2 : accueil et création. Awa en clair, Fatou en sombre ; chacune crée deux projets.
  const session = async (n, options) => {
    const contexte = await navigateur.newContext({ deviceScaleFactor: 2, viewport: { width: 1440, height: 820 }, locale: 'fr-FR', ...options });
    const page = await contexte.newPage();
    await page.goto(`${adresse}/invitation?jeton=${creerComptes(banc.config).inviter(banc.idDe(n)).secret}`);
    for (const l of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(l, { exact: true }).fill(PHRASE);
    await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Enregistrer et entrer' }).click()]);
    return { contexte, page };
  };
  const creer = async (page, nom, modele) => {
    await page.goto(`${adresse}/nouveau`);
    await page.getByLabel('Nom du projet').fill(nom);
    if (modele) { await page.getByRole('radio', { name: /À partir d'un modèle/ }).check(); await page.getByRole('radio', { name: modele }).check(); }
    await page.getByRole('button', { name: 'Créer le projet' }).click();
    await page.getByRole('heading', { name: 'Par où commencer' }).waitFor();
  };
  for (const [theme, colorScheme] of themes('2')) {
    const nom = theme === 'clair' ? 'awa' : 'fatou';
    if (nom === 'fatou') banc.registre.admettre({ identifiant: 'fatou@exemple.test', nom: 'Fatou Exemple' });
    const { contexte, page } = await session(nom, { colorScheme });
    const prendre = (n) => page.screenshot({ path: join(sortie, `${n}-${theme}.jpg`), type: 'jpeg', quality: 80 });
    if (theme === 'sombre') await prendre('8-accueil-vide');
    await page.goto(`${adresse}/nouveau`);
    await page.getByRole('radio', { name: /À partir d'un modèle/ }).check();
    await prendre('9-nouveau-projet');
    await creer(page, 'Demandes de matériel');
    await prendre('10-arrivee-vide');
    await creer(page, 'Demandes d\'accès', /Demande à valider/);
    await prendre('11-arrivee-modele');
    await page.evaluate(() => fetch('api/brouillon/publier', { method: 'POST', headers: { 'x-defar-jeton': '', 'content-type': 'application/json' }, body: '{"phrase":"Première version"}' }).then((r) => { if (!r.ok) throw new Error(r.status); }));
    await page.goto(`${adresse}/p/demandes-d-acces${theme === 'clair' ? '' : '-2'}/#/modele/objets/demandes/Demande`);
    await page.locator('[data-titre-fiche]').waitFor();
    await page.goto(`${adresse}/`);
    if (theme === 'sombre') await banc.registre.definirMembre('conges', { identifiant: 'fatou@exemple.test', droit: 'lecteur' }, { id: banc.idDe('awa'), nom: 'Awa Exemple' });
    await page.reload();
    await prendre('12-accueil');
    await page.setViewportSize({ width: 390, height: 844 });
    await prendre('13-accueil-telephone');
    await contexte.close();
  }

  // Étape 3 : barre de contexte et prise en main, à deux personnes.
  if (themes('3').length) {
    if (!banc.registre.personnes().some((p) => p.identifiant.startsWith('fatou'))) banc.registre.admettre({ identifiant: 'fatou@exemple.test', nom: 'Fatou Exemple' });
    banc.registre.admettre({ identifiant: 'moussa@exemple.test', nom: 'Moussa Exemple' });
    const id = await banc.installer('conges', { moussa: 'responsable', awa: 'concepteur', fatou: 'lecteur' }, 'Gestion des congés');
    await banc.installer('gestion-salles', { moussa: 'responsable' }, 'Réservation de salles');
    const fiche = `${adresse}/p/${id}/#/modele/objets/conges/DemandeConge`;
    for (const [theme, colorScheme] of themes('3')) {
      const pages = {};
      for (const n of ['awa', 'moussa', 'fatou']) {
        ({ page: pages[n] } = await session(n, { colorScheme }));
        await pages[n].goto(fiche);
        await pages[n].waitForFunction(() => document.documentElement.dataset.flux === 'ouvert');
      }
      const prendre = (n, page, options = {}) => page.screenshot({ path: join(sortie, `${n}-${theme}.jpg`), type: 'jpeg', quality: 80, ...options });
      const { awa, moussa, fatou } = pages;
      const description = awa.locator('[data-modele-detail] textarea').first();
      const qui = (page, texte) => page.locator('[data-web-menu="contexte"]').filter({ hasText: texte }).waitFor();
      await description.fill(`Absence demandée par un agent (${theme}).`);
      await description.blur();
      await qui(awa, 'Vous modifiez');
      await qui(moussa, 'Awa modifie');
      await awa.goto(`${adresse}/p/${id}/#/`);
      await awa.locator('[data-web-menu="contexte"]').click();
      await prendre('14-barre-contexte', awa);
      await awa.keyboard.press('Escape');
      await awa.goto(fiche);
      await prendre('15-une-autre-modifie', moussa);
      await moussa.getByRole('button', { name: 'Reprendre la main…' }).click();
      await prendre('16-reprendre-confirmation', moussa);
      await description.fill('Absence demandée par un agent. Un justificatif est demandé au-delà de trois jours.');
      await moussa.getByRole('alertdialog').getByRole('button', { name: 'Reprendre la main' }).click();
      await awa.locator('.studio-extrait').waitFor();
      await prendre('17-main-reprise', awa);
      await awa.setViewportSize({ width: 1024, height: 768 });
      await prendre('18-main-reprise-tablette', awa);
      await awa.setViewportSize({ width: 390, height: 844 });
      await awa.reload();
      await awa.locator('.studio-extrait').waitFor();
      await prendre('19-main-reprise-telephone', awa);
      await awa.setViewportSize({ width: 1440, height: 820 });
      await prendre('20-lecteur', fatou);
      await moussa.locator('[data-web-menu="projets"]').click();
      await moussa.getByRole('link', { name: 'Tous mes projets' }).waitFor();
      await moussa.locator('.studio-bulle a[aria-current]').waitFor();
      await prendre('21-changer-de-projet', moussa);
      await moussa.keyboard.press('Escape');
      await moussa.locator('[data-web-menu="contexte"]').click();
      await moussa.getByRole('button', { name: 'Rendre la main' }).click();
      await awa.getByRole('heading', { name: 'La main est libre' }).waitFor();
      await prendre('22-main-libre', awa);
      await awa.getByRole('button', { name: 'Ne pas la garder' }).click();
      for (const p of Object.values(pages)) await p.context().close();
    }
  }

  // Étape 3 bis : l'essai, avec l'application construite (clients/web/dist).
  if (themes('3bis').length) {
    if (!banc.registre.personnes().some((p) => p.identifiant.startsWith('moussa'))) banc.registre.admettre({ identifiant: 'moussa@exemple.test', nom: 'Moussa Exemple' });
    const id = await banc.installer('conges', { moussa: 'responsable' }, 'Congés du siège');
    for (const [theme, colorScheme] of themes('3bis')) {
      const { contexte, page } = await session('moussa', { colorScheme });
      const prendre = (n) => page.screenshot({ path: join(sortie, `${n}-${theme}.jpg`), type: 'jpeg', quality: 80 });
      const essayer = async () => { await page.getByRole('button', { name: 'Essayer', exact: true }).click(); await page.waitForURL(/__essai/); };
      await page.goto(`${adresse}/p/${id}/`);
      await essayer();
      await page.frameLocator('.essai-cadre').locator('[data-instant]:not([data-instant=""])').waitFor();
      await page.frameLocator('.essai-cadre').locator('.ant-spin').first().waitFor({ state: 'detached' });
      await page.waitForLoadState('networkidle');
      await prendre('23-essai');
      await page.setViewportSize({ width: 390, height: 844 });
      await prendre('24-essai-telephone');
      await page.setViewportSize({ width: 1440, height: 820 });
      await creer(page, `Registre du courrier ${theme === 'clair' ? 1 : 2}`);
      await page.setViewportSize({ width: 390, height: 844 });
      await essayer();
      await prendre('25-essai-vide');
      await contexte.close();
    }
  }

  // Étape 4 : demander, publier, versions ; un projet par thème.
  if (themes('4').length) {
    for (const [n, nom] of [['moussa', 'Moussa Exemple'], ['fatou', 'Fatou Exemple']]) if (!banc.registre.personnes().some((p) => p.identifiant.startsWith(n))) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom });
    for (const [theme, colorScheme] of themes('4')) {
      const id = await banc.installer('conges', { moussa: 'responsable', awa: 'concepteur', fatou: 'lecteur' }, theme === 'clair' ? 'Congés de la direction' : 'Congés de l\'agence');
      const [{ page: awa, contexte: c1 }, { page: moussa, contexte: c2 }] = [await session('awa', { colorScheme }), await session('moussa', { colorScheme })];
      const prendre = async (n, page, options = {}) => { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: join(sortie, `${n}-${theme}.jpg`), type: 'jpeg', quality: 80, ...options }); };
      const ouvrir = async (page, ancre) => { await page.goto(`${adresse}/p/${id}/${ancre}`); await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert'); };
      const decrire = async (page, texte) => {
        await ouvrir(page, '#/modele/objets/conges/DemandeConge');
        const champ = page.locator('[data-modele-detail] textarea').first();
        await champ.fill(texte);
        const enregistree = page.waitForResponse((r) => r.url().endsWith('/api/saisies'));
        await champ.blur();
        await enregistree;
      };
      const publier = async (page) => { await page.getByRole('button', { name: 'Publier…' }).click(); await page.getByRole('button', { name: 'Publier la version' }).click(); await page.getByText('Version publiée').waitFor(); };

      await awa.request.get(`${adresse}/studio/projets/${id}/versions`); // première version : l'état installé
      await decrire(awa, 'Absence demandée par un agent.');
      await ouvrir(awa, '#/publier');
      await awa.locator('.studio-controles').waitFor();
      await awa.locator('#publier-phrase').fill('Décrit la demande de congé');
      await prendre('26-demander', awa);
      await awa.getByRole('button', { name: 'Demander la publication' }).click();
      await awa.getByText('Publication demandée').waitFor();
      await prendre('27-demandee', awa);
      await ouvrir(moussa, '#/');
      await moussa.getByRole('link', { name: /demande la publication/ }).waitFor();
      await prendre('28-demande-recue', moussa);
      await ouvrir(moussa, '#/publier');
      await moussa.locator('.studio-controles').waitFor();
      await prendre('29-publier', moussa);
      await publier(moussa);

      // Un scénario change d'attente : la version portera son échec.
      await decrire(moussa, 'Absence demandée par un agent. Un justificatif est demandé au-delà de trois jours.');
      const scenarios = join(banc.donnees, 'projets', id, '.defar/brouillon/projet/modules/conges/features/saisir-demandes/scenarios.json');
      writeFileSync(scenarios, readFileSync(scenarios, 'utf8').replace('"joursOuvres": 5', '"joursOuvres": 9'));
      await ouvrir(moussa, '#/publier');
      await moussa.locator('.studio-controles').waitFor();
      await moussa.locator('#publier-phrase').fill('Demande un justificatif au-delà de trois jours');
      await moussa.getByRole('button', { name: 'Publier…' }).click();
      await moussa.setViewportSize({ width: 1440, height: 960 });
      await prendre('30-publier-confirmation', moussa);
      await moussa.setViewportSize({ width: 1440, height: 820 });
      await moussa.getByRole('button', { name: 'Publier la version' }).click();
      await moussa.locator('.studio-versions .studio-puces li').first().waitFor();
      await prendre('31-versions', moussa);
      await moussa.getByRole('button', { name: /Version de départ/ }).click();
      await moussa.getByRole('button', { name: 'Repartir de cette version…' }).click();
      await moussa.getByText('Comparaison…').waitFor({ state: 'detached' });
      await prendre('32-repartir', moussa);

      await decrire(moussa, 'Absence demandée par un agent, avec son justificatif.');
      await moussa.evaluate((p) => fetch(`/studio/projets/${p}/reglages`, { method: 'POST', headers: { 'x-defar-jeton': '', 'content-type': 'application/json' }, body: '{"autrePersonne":true}' }), id);
      await ouvrir(moussa, '#/publier');
      await moussa.getByText('un autre responsable publiera').waitFor();
      await moussa.setViewportSize({ width: 390, height: 844 });
      await prendre('33-autre-personne-telephone', moussa, { fullPage: true });
      await Promise.all([c1.close(), c2.close()]);
    }
  }

  // Étape 5 : membres ; un projet par thème.
  if (themes('5').length) {
    for (const [n, nom] of [['moussa', 'Moussa Exemple'], ['fatou', 'Fatou Exemple'], ['khady', 'Khady Exemple']]) if (!banc.registre.personnes().some((p) => p.identifiant.startsWith(n))) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom });
    for (const [theme, colorScheme] of themes('5')) {
      const id = await banc.installer('conges', { moussa: 'responsable', awa: 'concepteur', fatou: 'lecteur' }, theme === 'clair' ? 'Absences de la direction' : 'Absences de l\'agence');
      banc.registre.definirMembre(id, { personne: banc.idDe('awa'), assistant: true });
      const [{ page: awa, contexte: c1 }, { page: moussa, contexte: c2 }] = [await session('awa', { colorScheme }), await session('moussa', { colorScheme })];
      const prendre = (n, page, options = {}) => page.screenshot({ path: join(sortie, `${n}-${theme}.jpg`), type: 'jpeg', quality: 80, ...options });
      const ouvrir = async (page, ancre) => { await page.goto(`${adresse}/p/${id}/${ancre}`); await page.waitForFunction(() => document.documentElement.dataset.flux === 'ouvert'); };
      await ouvrir(awa, '#/modele/objets/conges/DemandeConge');
      const champ = awa.locator('[data-modele-detail] textarea').first();
      await champ.fill('Absence demandée par un agent.');
      const enregistree = awa.waitForResponse((r) => r.url().endsWith('/api/saisies'));
      await champ.blur();
      await enregistree;
      await ouvrir(moussa, '#/membres');
      await moussa.locator('.studio-membres table').waitFor();
      await moussa.setViewportSize({ width: 1440, height: 1080 });
      await prendre('34-membres', moussa);
      await moussa.getByRole('button', { name: 'Retirer Awa Exemple' }).click();
      await moussa.setViewportSize({ width: 1440, height: 1240 });
      await prendre('35-membres-retrait', moussa);
      await moussa.keyboard.press('Escape');
      await ouvrir(awa, '#/membres');
      await awa.locator('.studio-membres table').waitFor();
      await prendre('36-membres-lecture', awa);
      await moussa.setViewportSize({ width: 1024, height: 1080 });
      await prendre('37-membres-tablette', moussa);
      await moussa.setViewportSize({ width: 390, height: 844 });
      await prendre('38-membres-telephone', moussa, { fullPage: true });
      await Promise.all([c1.close(), c2.close()]);
    }
  }

  // Étape 6 : administration. Mêmes personnes et projets pour les deux thèmes ; l'état de départ est remis entre les deux.
  if (themes('6').length) {
    for (const [n, nom] of [['moussa', 'Moussa Exemple'], ['fatou', 'Fatou Exemple']]) if (!banc.registre.personnes().some((p) => p.identifiant.startsWith(n))) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom });
    const lire = (f) => JSON.parse(readFileSync(join(banc.donnees, 'studio', f), 'utf8'));
    const registre = lire('registre.json');
    registre.personnes[banc.idDe('oumar')].nom = 'Oumar Exemple';
    registre.projets.conges.libelle = 'Gestion des congés';
    writeFileSync(join(banc.donnees, 'studio', 'registre.json'), JSON.stringify(registre));
    const [salles, achats] = [await banc.installer('gestion-salles', { moussa: 'responsable' }, 'Réservation de salles'), await banc.installer('suivi-achats', { moussa: 'responsable' }, 'Suivi des achats')];
    banc.registre.definirMembre('conges', { personne: banc.idDe('awa'), assistant: true });
    banc.registre.definirMembre(salles, { personne: banc.idDe('moussa'), assistant: true });
    for (const [projet, cout] of [['conges', 3.1], [salles, 1.1]]) appendFileSync(join(banc.donnees, 'studio', 'depenses.ndjson'), `${JSON.stringify({ date: new Date().toISOString(), projet, cout })}\n`);
    const administrateur = banc.registre.personne(banc.idDe('oumar'));
    banc.registre.archiver(achats, true, administrateur);
    for (const n of ['fatou', 'moussa']) await (await session(n, { colorScheme: 'light' })).contexte.close();
    for (const [theme, colorScheme] of themes('6')) {
      const { page, contexte } = await session('oumar', { colorScheme });
      const prendre = (n, options = {}) => page.screenshot({ path: join(sortie, `${n}-${theme}.jpg`), type: 'jpeg', quality: 80, ...options });
      const ouvrir = (chemin) => page.goto(`${adresse}/administration/${chemin}`);
      await page.setViewportSize({ width: 1440, height: 820 });
      await ouvrir('personnes');
      await prendre('39-administration-personnes');
      await page.getByRole('button', { name: 'Nouveau lien pour Fatou Exemple' }).click();
      await page.getByRole('heading', { name: 'Nouveau lien pour Fatou Exemple' }).waitFor();
      // Le lien ne sert plus dès le suivant ; il est tout de même remplacé sur l'image.
      await page.locator('#lien').evaluate((x) => { x.value = 'https://studio.exemple.test/invitation?jeton=lien-fictif'; });
      await prendre('40-administration-lien');
      await ouvrir(`personnes?retirer=${banc.idDe('moussa')}`);
      await prendre('41-administration-retrait');
      await ouvrir('projets');
      await prendre('42-administration-projets');
      await ouvrir('limites');
      await prendre('43-administration-limites');
      await ouvrir('assistant');
      await prendre('44-administration-assistant');
      await ouvrir('journal');
      await prendre('45-administration-journal');
      await page.setViewportSize({ width: 390, height: 844 });
      await ouvrir('personnes');
      await prendre('46-administration-telephone', { fullPage: true });
      const { page: moussa, contexte: c2 } = await session('moussa', { colorScheme });
      await moussa.setViewportSize({ width: 1440, height: 820 });
      await moussa.goto(`${adresse}/p/${achats}/`);
      await moussa.getByRole('heading', { name: 'Ce projet est archivé' }).waitFor();
      await moussa.screenshot({ path: join(sortie, `47-projet-archive-${theme}.jpg`), type: 'jpeg', quality: 80 });
      await Promise.all([contexte.close(), c2.close()]);
    }
  }

  // Étape 7 : états. Un projet par thème pour ceux qui se voient dans un projet.
  if (themes('7').length) {
    if (!banc.registre.personnes().some((p) => p.identifiant.startsWith('moussa'))) banc.registre.admettre({ identifiant: 'moussa@exemple.test', nom: 'Moussa Exemple' });
    banc.config.limites.patience = 0;
    const { processus, resumes } = banc.passerelle;
    for (const [theme, colorScheme] of themes('7')) {
      const id = await banc.installer('epreuve-documents', { moussa: 'responsable', awa: 'concepteur' }, theme === 'clair' ? 'Sorties de matériel' : 'Sorties de matériel, agence');
      const { page, contexte } = await session('awa', { colorScheme });
      const prendre = (n, options = {}) => page.screenshot({ path: join(sortie, `${n}-${theme}.jpg`), type: 'jpeg', quality: 80, ...options });
      await page.setViewportSize({ width: 1440, height: 620 });
      await resumes.aJour([id]);
      const { aJour } = resumes;
      resumes.aJour = () => new Promise((ok) => { setTimeout(ok, 2500); });
      await page.goto(adresse, { waitUntil: 'commit' });
      await page.getByText('Chargement de vos projets').waitFor({ state: 'attached' });
      await prendre('48-chargement');
      resumes.aJour = aJour;
      await page.waitForLoadState();
      // Sans script, la page du projet qui s'ouvre reste affichée.
      const fige = await navigateur.newContext({ colorScheme, javaScriptEnabled: false, deviceScaleFactor: 2, viewport: { width: 1440, height: 620 }, storageState: await contexte.storageState() });
      const ouverture = await fige.newPage();
      const o = processus.ouvert(id);
      if (o) { processus.tuer(o); await o.fini; }
      await ouverture.goto(`${adresse}/p/${id}/`);
      await ouverture.screenshot({ path: join(sortie, `49-ouverture-${theme}.jpg`), type: 'jpeg', quality: 80 });
      await fige.close();
      await page.goto(`${adresse}/p/projet-d-un-autre/`);
      await prendre('50-introuvable');
      await page.goto(`file://${join(racine, 'deploiement/studio-web/indisponible.html')}`);
      await prendre('51-indisponible');
      const { ouvrir } = processus;
      processus.ouvrir = async () => { throw new Refus(503, 'trop de projets sont ouverts', 'trop-de-projets-ouverts'); };
      await page.goto(`${adresse}/p/${id}/`);
      await prendre('52-trop-de-projets');
      processus.ouvrir = ouvrir;
      await page.goto(adresse); // la suite ne diffère que par son ancre

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${adresse}/p/${id}/#/modele/documents`);
      const depot = page.locator('[data-depot-gabarit]').first();
      await depot.waitFor();
      const limites = banc.registre.limites();
      banc.registre.definirLimites({ ...limites, tailleProjet: 1 });
      await depot.locator('input[type="file"]').setInputFiles({ name: 'plan-du-site.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(1024 * 1024, '%PDF-1.7 ') });
      await depot.locator('[data-action="deposer-gabarit"]').click();
      await page.getByRole('heading', { name: 'Ce projet a atteint sa taille maximale' }).waitFor();
      await prendre('54-taille-atteinte');
      banc.registre.definirLimites(limites);
      await page.goto(`${adresse}/p/${id}/#/modele/objets`);
      await page.locator('a[href^="#/modele/objets/"]').first().click();
      const champ = page.locator('[data-modele-detail] textarea').first();
      await page.getByRole('button', { name: 'Fermer' }).click();
      await contexte.setOffline(true);
      await champ.fill('Matériel sorti du magasin pour une mission.');
      await champ.blur();
      await page.getByRole('heading', { name: 'Le studio ne répond plus' }).waitFor();
      await prendre('53-panne');
      await page.setViewportSize({ width: 390, height: 844 });
      await prendre('56-panne-telephone');
      await page.setViewportSize({ width: 1440, height: 900 });
      await contexte.setOffline(false);
      const enregistree = page.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.ok());
      await page.getByRole('button', { name: 'Réessayer maintenant' }).click();
      await enregistree;
      await page.getByText('Le studio répond de nouveau.').waitFor({ state: 'detached' });
      await champ.fill('Matériel sorti du magasin pour une mission ou un prêt.');
      banc.registre.retirerMembre(id, banc.idDe('awa'), banc.registre.personne(banc.idDe('moussa')));
      await page.getByRole('heading', { name: 'Vous n\'êtes plus membre' }).waitFor();
      await prendre('55-retrait');
      await contexte.close();
    }
  }

  // Étape 8 : import d'un projet exporté, projet neuf puis projet présent.
  if (themes('8').length) {
    const salles = await banc.installer('gestion-salles', { awa: 'responsable' }, 'Réservation de salles');
    const fichiers = archivesDEssai();
    for (const [theme, colorScheme] of themes('8')) {
      const { page, contexte } = await session('awa', { colorScheme });
      const prendre = (n) => page.screenshot({ path: join(sortie, `${n}-${theme}.jpg`), type: 'jpeg', quality: 80, fullPage: true });
      const deposer = (f) => page.locator('input[type="file"]').setInputFiles({ name: f.nom, mimeType: 'application/zip', buffer: f.octets });
      const autre = () => page.getByRole('button', { name: 'Choisir un autre fichier' }).click();
      const titre = (name) => page.getByRole('heading', { name }).waitFor();
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${adresse}/nouveau`);
      await page.getByLabel('Importer un projet exporté').check();
      await prendre('57-import-depot');
      await page.route('**/controler', async (r) => { await new Promise((ok) => { setTimeout(ok, 1500); }); await r.continue(); });
      await deposer(fichiers.accepte);
      await page.getByText('Contrôle du fichier en cours').waitFor();
      await prendre('58-import-controle');
      await titre('Ce fichier peut être importé');
      await page.unroute('**/controler');
      await prendre('59-import-accepte');
      await page.setViewportSize({ width: 390, height: 844 });
      await prendre('66-import-telephone');
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByRole('button', { name: 'Changer de fichier' }).click();
      const limites = banc.registre.limites();
      for (const [n, f, attendu] of [
        ['60-import-code', fichiers.code, 'Le fichier contient du code'],
        ['61-import-module', fichiers.module, 'Un module manque dans ce studio'],
        ['62-import-format', { nom: 'photos-du-site.zip', octets: Buffer.from('pas une archive') }, 'Ce n\'est pas un projet exporté'],
      ]) {
        await deposer(f);
        await titre(attendu);
        await prendre(n);
        await autre();
      }
      banc.registre.definirLimites({ ...limites, tailleProjet: 2 });
      await page.reload();
      await page.getByLabel('Importer un projet exporté').check();
      await deposer({ nom: 'plans-des-sites.zip', octets: Buffer.alloc(3 * 1024 * 1024) });
      await titre('Le fichier est trop gros');
      await prendre('63-import-taille');
      banc.registre.definirLimites(limites);
      await page.goto(`${adresse}/importer/${salles}`);
      await deposer(fichiers.accepte);
      await titre('Ce qui changerait dans');
      await prendre('64-import-existant');
      await page.getByRole('button', { name: 'Ouvrir un brouillon avec ce contenu' }).click();
      await page.waitForURL(/#\/brouillon$/);
      await page.goto(`${adresse}/importer/${salles}`);
      await page.getByText('Un brouillon est en cours').waitFor();
      await prendre('65-import-occupe');
      await page.goto(`${adresse}/p/${salles}/`);
      await page.evaluate(async (p) => fetch(`/p/${p}/api/brouillon/abandonner`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', 'x-defar-jeton': '' } }), salles);
      await page.goto(`${adresse}/p/${salles}/#/versions`);
      await page.getByRole('link', { name: 'Importer dans ce projet…' }).waitFor();
      await page.getByText('Lecture des versions').waitFor({ state: 'detached' });
      await page.screenshot({ path: join(sortie, `67-versions-importer-${theme}.jpg`), type: 'jpeg', quality: 80 });
      await contexte.close();
    }
  }
} finally { await navigateur.close(); await banc.fermer(); }
