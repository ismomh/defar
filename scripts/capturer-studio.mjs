#!/usr/bin/env node
// Captures du studio pour la documentation : node scripts/capturer-studio.mjs [--wf <clone de wf>] [--sortie docs/captures/studio]
//   [--echelle 2] [--sombre] [--seules 14,15,16,17] (deviceScaleFactor ; thème sombre du système de design, préférence du
//   système simulée ; --seules n'écrit que les captures de ces numéros, le parcours étant joué en entier)
// Sur des copies temporaires de examples/gestion-salles et examples/conges, studio photographié
// (deviceScaleFactor 2, direction « Atelier », docs/design/studio-atelier/) : vue d'ensemble, revue de la
// proposition d'exemple (tests/studio-exemple.js) avec ses points tranchés, « Ce que verra l'utilisateur »,
// après acceptation, menu replié ; conversation avec l'assistant (moteur simulé, même proposition), vues
// métier, brouillon, étapes du brouillon et confirmation d'un retour en arrière ; vues « écran » et
// « droits » d'une proposition ; page « Besoin » de conges avec ses scénarios joués. Demande Playwright et
// wf 0.11 (menu à compteurs, contrôle segmenté). Captures 14 à 17 : groupe « Modèle » en liste et fiche sur une copie de
// examples/guichet-epreuve (studio à l'échelle, docs/conception-studio-echelle.md) ; 18 : cible de l'assistant ; 19 : mode Discuter de l'assistant ; 20 : détail de traçabilité d'une exigence ouvert ; 21-22 : revue demandée (retour du relecteur) et page de revue exportée. La capture 8 (moteur claude-code réel) n'est pas refaite ici.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { DEMANDE, DEMANDE_ECRAN_DROITS, OPERATIONS, OPERATIONS_ECRAN_DROITS, PERIMETRE, SCRIPT_ASSISTANT } from '../tests/studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const { values: o } = parseArgs({ options: { wf: { type: 'string' }, echelle: { type: 'string', default: '2' }, sombre: { type: 'boolean', default: false }, seules: { type: 'string' }, sortie: { type: 'string', default: join(racine, 'docs/captures/studio') } } });
const wf = o.wf ?? process.env.DEFAR_WF ?? join(racine, '..', 'wf');
const sortie = resolve(o.sortie);
const { chromium } = createRequire(import.meta.url)('playwright');
const seules = o.seules ? new Set(o.seules.split(',').map((n) => Number(n.trim()))) : null;

const temporaire = mkdtempSync(join(tmpdir(), 'defar-capture-studio-'));
const copie = (exemple, nom = exemple) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
// Chemin d'une capture : dans la sortie, ou dans le dossier temporaire si --seules ne la garde pas.
const capture = (fichier) => join(!seules || seules.has(Number(fichier.split('-')[0])) ? sortie : temporaire, fichier);
const dossier = copie('gestion-salles');
const catalogue = join(racine, 'examples/catalogue');
const studio = await demarrerStudio(dossier, { catalogue, wf });
const navigateur = await chromium.launch();
const ouverts = [studio];
try {
  const assistant = ouvrirSession(dossier, { catalogue, enregistrer: true });
  const { id } = await assistant.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
  mkdirSync(sortie, { recursive: true });
  const page = await navigateur.newPage({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: Number(o.echelle), colorScheme: o.sombre ? 'dark' : 'light' });
  const attendre = async () => { await page.evaluate(() => window.WF?.ready?.()); await page.waitForTimeout(150); };
  // Page entière sans les effets des éléments collants (en-tête, menu, pied de la revue) : la fenêtre prend la hauteur du document.
  const pleinePage = async (fichier, element = null) => {
    const hauteur = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: 1360, height: Math.max(900, hauteur) });
    await attendre();
    await (element ? page.locator(element) : page).screenshot({ path: capture(fichier) });
    await page.setViewportSize({ width: 1360, height: 900 });
  };
  // Garder ou écarter une ligne à trancher (contrôle segmenté de wf 0.11).
  // Toutes les lignes à trancher sont décidées : celles de `garder` gardées, les autres écartées.
  const trancher = async (garder) => {
    const tout = page.locator('wf-button[data-action="revue-tout-garder"]');
    if (await tout.count()) await tout.click();
    for (const indice of await page.locator('[data-point]').evaluateAll((els) => els.map((e) => Number(e.dataset.point)))) {
      await page.locator(`[data-point="${indice}"] button`, { hasText: garder.includes(indice) ? 'Garder' : 'Écarter' }).click();
    }
    // Vues et aperçu sont recalculés 300 ms après la dernière décision (zones remplacées) : attendre ce calcul.
    await page.waitForResponse((r) => /\/vues\?indices=/.test(r.url()), { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
  };
  const apercu = async () => {
    await page.locator('wf-tabs[data-onglets="revue"] .wf-tab-btn', { hasText: 'Ce que verra' }).click();
    await page.locator('[data-apercu-ecran]').first().waitFor({ timeout: 15000 });
  };

  await page.goto(studio.adresse);
  await page.getByRole('heading', { name: 'À traiter' }).waitFor();
  await attendre();
  await pleinePage('1-tableau-de-bord.png');

  await page.goto(`${studio.adresse}#/propositions/${id}`);
  await page.locator('[data-ligne]').first().waitFor();
  await trancher([4]); // l'hypothèse est confirmée, le droit hors de la demande n'est pas retenu
  await apercu();
  await attendre();
  await pleinePage('2-revue-proposition.png');
  await pleinePage('12-ce-que-verra-l-utilisateur.png', '.studio-revue-detail');

  await page.locator('[data-actions-revue] wf-button[data-action="accepter"]').first().click();
  await page.getByText('lignes écrites dans le projet').waitFor();
  await attendre();
  await page.screenshot({ path: capture('3-apres-acceptation.png') });

  // Menu replié (mémorisé par wf-sidebar remember="studio"), sur la vue d'ensemble.
  await page.goto(studio.adresse);
  await page.getByRole('heading', { name: 'À traiter' }).waitFor();
  await page.locator('wf-sidebar .wf-sidebar-toggle').click();
  await attendre();
  await page.screenshot({ path: capture('11-menu-replie.png') });
  await page.locator('wf-sidebar .wf-sidebar-toggle').click();

  // Conversation avec l'assistant (moteur simulé qui prépare la même proposition), sur une autre copie.
  const studio2 = await demarrerStudio(copie('gestion-salles', 'gestion-salles-2'), { catalogue, wf, moteur: 'simule', optionsMoteur: { script: () => SCRIPT_ASSISTANT } });
  ouverts.push(studio2);
  await page.goto(`${studio2.adresse}#/assistant`);
  await page.locator('wf-input[data-conv="demande"] textarea').fill(DEMANDE);
  await page.locator('wf-button[data-action="conv-envoyer"]').click();
  await page.getByText('Réponse de l\'assistant').waitFor({ timeout: 15000 });
  await attendre();
  await pleinePage('4-conversation.png');

  await page.goto(`${studio2.adresse}#/propositions/p1`);
  await page.locator('[data-ligne]').first().waitFor();
  await trancher([4]);
  await page.locator('wf-tabs[data-onglets="revue"] .wf-tab-btn', { hasText: 'Modèle' }).click();
  await page.locator('[data-vues-metier]').waitFor();
  await attendre();
  await page.locator('[data-vues-metier]').screenshot({ path: capture('5-vues-metier.png') });

  await page.locator('[data-actions-revue] wf-button[data-action="accepter-brouillon"]').first().click();
  await page.getByText('écrites dans le brouillon').waitFor();
  await page.goto(`${studio2.adresse}#/brouillon`);
  await page.getByText('Le brouillon est valide').first().waitFor();
  await attendre();
  await pleinePage('6-brouillon.png');

  // Étapes du brouillon : une seconde proposition acceptée (étape 2), puis retour à l'étape 1.
  const poster = async (chemin, corps) => (await fetch(studio2.base + chemin, { method: 'POST', headers: { 'x-defar-jeton': studio2.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) })).json();
  const p2 = await poster('/api/propositions', { demande: 'Le demandeur consulte aussi les salles', perimetre: [{ module: 'reservations', role: 'demandeur' }], operations: [OPERATIONS[5]] });
  await poster(`/api/propositions/${p2.id}/accepter`, {});
  await page.reload();
  await page.locator('[data-etapes] wf-button[data-action="brouillon-revenir"][data-etape="1"]').click();
  await page.locator('[data-confirmation-retour]').waitFor();
  await attendre();
  await page.locator('[data-etapes]').screenshot({ path: capture('9-brouillon-etapes.png') });
  await page.locator('wf-button[data-action="brouillon-revenir-confirmer"]').click();
  await page.getByText('revenu à l\'étape 1').waitFor();

  // Vues « écran » et « droits » d'une proposition qui touche l'écran de validation et les rôles.
  const studio4 = await demarrerStudio(copie('gestion-salles', 'gestion-salles-vues'), { catalogue, wf, moteur: 'simule' });
  ouverts.push(studio4);
  const p4 = await (await fetch(`${studio4.base}/api/propositions`, { method: 'POST', headers: { 'x-defar-jeton': studio4.jeton, 'content-type': 'application/json' },
    body: JSON.stringify({ demande: DEMANDE_ECRAN_DROITS, perimetre: [{ module: 'reservations', fonctionnalite: 'valider-reservation' }], operations: OPERATIONS_ECRAN_DROITS }) })).json();
  await page.goto(`${studio4.adresse}#/propositions/${p4.id}`);
  await page.locator('[data-ligne]').first().waitFor();
  await page.locator('wf-tabs[data-onglets="revue"] .wf-tab-btn', { hasText: 'Modèle' }).click();
  await page.locator('[data-vue-ecran]').first().waitFor();
  await attendre();
  await page.locator('[data-vues-metier]').screenshot({ path: capture('10-vues-ecran-droits.png') });

  // Page « Besoin » de conges, scénarios joués.
  const studio3 = await demarrerStudio(copie('conges'), { catalogue, wf, moteur: 'simule' });
  ouverts.push(studio3);
  await page.goto(`${studio3.adresse}#/besoin`);
  await page.locator('wf-button[data-action="scenarios-jouer"]').click();
  await page.getByText('Scénarios joués le').waitFor({ timeout: 30000 });
  await attendre();
  await pleinePage('7-besoin.png');
  // Liste entière (« Voir les 8 autres »), puis détail de traçabilité de E14 ouvert, avec ses voisines E12, E13 et E15.
  await page.locator('button[data-deplier="liste"][data-cle="exigences"]').click();
  await page.locator('button[data-deplier="trace"][data-cle="E14"]').click();
  await attendre();
  await page.locator('[data-exigence="E12"]').evaluate((e) => e.closest('.studio-liste').querySelectorAll('[data-exigence]').forEach((x) => { if (!['E12', 'E13', 'E14', 'E15'].includes(x.dataset.exigence)) x.dataset.captureMasque = ''; }));
  await page.addStyleTag({ content: '[data-capture-masque] { display: none !important; }' });
  await page.locator('.studio-liste:has([data-exigence="E14"])').screenshot({ path: capture('20-besoin-tracabilite.png') });

  // Groupe « Modèle » en liste et fiche (chantier 14), sur guichet-epreuve : la fiche d'une entité, un cycle de vie avec
  // une transition choisie, un écran rendu pour un persona (étiquettes « Réservé à »), la matrice des rôles applicatifs
  // avec un module déplié.
  const studio7 = await demarrerStudio(copie('guichet-epreuve'), { catalogue, wf, moteur: 'simule' });
  ouverts.push(studio7);
  const modele = async (adresse, attendu, fichier, clic = null) => {
    await page.goto(`${studio7.adresse}${adresse}`);
    await page.locator(attendu).first().waitFor({ timeout: 20000 });
    if (clic) await page.locator(clic).first().click();
    await page.locator('[data-fiche-chargement], [data-apercu-chargement]').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
    await attendre();
    await pleinePage(fichier);
  };
  await modele('#/modele/objets/acces/NiveauAcces', '[data-modele-entite]', '14-modele-objets.png');
  await modele('#/modele/cycles/acces/niveau-acces/workflow/valider', '[data-modele-cycle]', '15-modele-cycles.png');
  await modele('#/modele/ecrans/acces/niveau-acces/niveau-acces-list', '[data-modele-apercu] [data-apercu-ecran]', '16-modele-ecrans.png');
  await modele('#/modele/droits', '[data-matrice-application]', '17-modele-droits.png', '[data-action="deplier-matrice"][data-module="acces"]');

  // « Proposer un changement » ouvre l'assistant avec l'élément pour cible (gestion-salles).
  const studio5 = await demarrerStudio(copie('gestion-salles', 'gestion-salles-modele'), { catalogue, wf, moteur: 'simule' });
  ouverts.push(studio5);
  await page.goto(`${studio5.adresse}#/modele/ecrans/reservations/valider-reservation/reservation-validation`);
  await page.locator('[data-modele-apercu] [data-apercu-ecran]').waitFor({ timeout: 15000 });
  await attendre();
  await page.locator('[data-modele-detail] [data-action="proposer"]').click();
  await page.locator('[data-cible]').waitFor();
  await page.locator('wf-input[data-conv="demande"] textarea').fill('Le valideur doit voir le motif choisi par le demandeur.');
  await attendre();
  await page.screenshot({ path: capture('18-proposer-un-changement.png') });
  // Mode Discuter : une question, une réponse, aucune proposition (le moteur simulé lit le projet et répond).
  await page.locator('[data-cible] button[aria-label="Retirer la cible"]').click();
  await page.locator('wf-segmented[data-conv-mode-ia] button', { hasText: 'Discuter' }).click();
  await page.locator('wf-input[data-conv="demande"] textarea').fill('Quels objets l\'application gère-t-elle ?');
  await page.locator('wf-button[data-action="conv-envoyer"]').click();
  await page.getByText('Réponse de l\'assistant').waitFor({ timeout: 15000 });
  await page.locator('wf-input[data-conv="demande"] textarea').fill('Qui peut valider une réservation ?');
  await attendre();
  await pleinePage('19-assistant-discuter.png');

  // 23-25 : édition directe (chantier 13), sur gestion-salles : une saisie sur la fiche d'un objet (ligne d'état et
  // formulaire « Ajouter un attribut » ouvert), la confirmation d'une suppression avec « Utilisé par », puis l'étape
  // « Saisies directes » de la page Brouillon.
  const studio8 = await demarrerStudio(copie('gestion-salles', 'gestion-salles-saisie'), { catalogue, wf, moteur: 'simule' });
  ouverts.push(studio8);
  await page.goto(`${studio8.adresse}#/modele/objets/reservations/Salle`);
  await page.locator('[data-proprietes-entite]').waitFor({ timeout: 15000 });
  const description = page.locator('[data-cle-champ="entite:reservations:Salle:description"] textarea, [data-cle-champ="entite:reservations:Salle:description"] input').first();
  await description.fill('Salle de réunion réservable par les agents.');
  await description.press('Tab');
  await page.locator('[data-statut-saisie].est-succes').waitFor({ timeout: 15000 });
  await page.locator('[data-modele-entite] [data-menu-actions] summary').first().click();
  await page.locator('button[data-panneau="attribut:Salle"]').click();
  await page.locator('[data-cle-champ="attribut:Salle:nom"] input').fill('etage');
  await page.locator('[data-cle-champ="attribut:Salle:label"] input').fill('Étage');
  await attendre();
  await pleinePage('23-saisie-fiche-objet.png');
  await page.locator('[data-formulaire="attribut:Salle"] wf-button[data-action="formulaire-enregistrer"]').click();
  await page.locator('[data-surface-membre]').waitFor({ timeout: 15000 });
  await page.goto(`${studio8.adresse}#/modele/objets/reservations/Salle`);
  await page.locator('[data-proprietes-entite]').waitFor({ timeout: 15000 });
  await page.locator('[data-modele-entite] [data-menu-actions] summary').first().click();
  await page.locator('button[data-action="supprimer-entite"]').click();
  await page.locator('[data-confirmation-utilise]').waitFor({ timeout: 15000 });
  await attendre();
  await page.locator('[data-confirmation]').screenshot({ path: capture('24-confirmation-suppression.png') });
  await page.keyboard.press('Escape');
  await page.goto(`${studio8.adresse}#/brouillon`);
  await page.locator('[data-saisies-etape]').first().waitFor({ timeout: 15000 });
  await attendre();
  await page.locator('[data-etapes]').screenshot({ path: capture('25-brouillon-saisies.png') });

  // 26-27 : écrans sans l'assistant (docs/conception-ecrans-scenarios.md) : « Créer un écran », puis le plan d'un écran
  // à côté de son rendu, un champ choisi.
  const studio9 = await demarrerStudio(copie('gestion-salles', 'gestion-salles-ecrans'), { catalogue, wf, moteur: 'simule' });
  ouverts.push(studio9);
  await page.goto(`${studio9.adresse}#/modele/ecrans?nouveau=reservations/reserver-salle`);
  await page.locator('[data-creation-ecran-rendu]').waitFor({ timeout: 15000 });
  await attendre();
  await pleinePage('26-creer-un-ecran.png');
  await page.goto(`${studio9.adresse}#/modele/ecrans/reservations/reserver-salle/reservation-detail`);
  await page.locator('[data-plan-lignes]').waitFor({ timeout: 15000 });
  await page.locator('[data-modele-apercu] [data-apercu-ecran]').waitFor({ timeout: 15000 });
  await page.locator('[data-plan-lignes] .est-champ button').nth(2).click();
  await attendre();
  await pleinePage('27-organiser-un-ecran.png');

  // 28-29 : scénarios sans l'assistant : une étape rouge et ses deux corrections, puis le formulaire d'une étape.
  const dossier10 = copie('gestion-salles', 'gestion-salles-scenarios');
  const fichier10 = join(dossier10, 'modules/reservations/features/reserver-salle/scenarios.json');
  const doc10 = JSON.parse(readFileSync(fichier10, 'utf8'));
  doc10.scenarios.find((s) => s.id === 'reservation-nominale').steps[1].expect.values.statut = 'VALIDEE';
  writeFileSync(fichier10, `${JSON.stringify(doc10, null, 2)}\n`);
  const studio10 = await demarrerStudio(dossier10, { catalogue, wf, moteur: 'simule' });
  ouverts.push(studio10);
  await page.goto(`${studio10.adresse}#/modele/scenarios/reservations/reserver-salle/reservation-nominale`);
  await page.locator('.studio-scenario [data-action="scenario-jouer"]').click();
  await page.locator('[data-echec-etape]').waitFor({ timeout: 15000 });
  await attendre();
  await pleinePage('28-scenario-rouge.png');
  await page.locator('[data-panneau^="etape-apres:"]:visible').last().click();
  await page.locator('[data-formulaire^="etape-apres:"]').waitFor();
  await page.locator('[data-formulaire^="etape-apres:"] [data-action="formulaire-enregistrer"]').scrollIntoViewIfNeeded();
  await attendre();
  await pleinePage('29-ecrire-une-etape.png');

  // 21-22 : « Demander une revue » : la revue notée dans le studio avec le retour du relecteur, puis la page
  // exportée (autonome, lue sans JavaScript).
  const dossier6 = copie('gestion-salles', 'gestion-salles-revue');
  const studio6 = await demarrerStudio(dossier6, { catalogue, wf });
  ouverts.push(studio6);
  const { id: id6 } = await ouvrirSession(dossier6, { catalogue, enregistrer: true }).proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
  const poster6 = (chemin, corps) => fetch(`${studio6.base}${chemin}`, { method: 'POST', headers: { 'x-defar-jeton': studio6.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) }).then((r) => r.json());
  const revue = await poster6(`/api/propositions/${id6}/revue`, {});
  await poster6(`/api/propositions/${id6}/retours`, { auteur: 'Moussa Fall', texte: 'D\'accord pour la liste des motifs et le champ du valideur. La ligne sur les droits du demandeur est à écarter : il n\'a pas à gérer les salles.' });
  await page.goto(`${studio6.adresse}#/propositions/${id6}`);
  await page.locator('[data-retour]').first().waitFor();
  await apercu();
  await attendre();
  await page.screenshot({ path: capture('21-revue-demandee.png') });
  const lecteur = await navigateur.newPage({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: Number(o.echelle), colorScheme: o.sombre ? 'dark' : 'light', javaScriptEnabled: false });
  await lecteur.goto(`file://${join(dossier6, '.defar/revues', revue.fichier)}`);
  await lecteur.screenshot({ path: capture('22-page-de-revue.png') });
  await lecteur.close();
  console.log(`Captures écrites dans ${sortie}`);
} finally {
  await navigateur.close();
  for (const s of ouverts) await s.fermer();
  rmSync(temporaire, { recursive: true, force: true });
}
