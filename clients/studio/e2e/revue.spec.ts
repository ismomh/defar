// Relire une proposition : les questions, ce qui est inclus d'avance, l'effet à droite, la décision en bas, et tout ce qui la protège.
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, verifier, type Studio } from './outils';

test.use({ aPart: 'revue' });
test.describe.configure({ mode: 'serial' });

const F = { module: 'reservations' };
const W = { ...F, fonctionnalite: 'reserver-salle' };
const libelle = (attribut: string, label: string) => ({ op: 'modifierAttribut', ...F, entite: 'Salle', attribut, changements: { label }, pourquoi: 'libellé' });
const proposer = async (studio: Studio, demande: string, operations: unknown[]): Promise<string> => (await studio.api('/api/propositions', { demande, perimetre: [F], operations })).id;
const accepter = async (studio: Studio, id: string) => { const p = await studio.api(`/api/propositions/${id}`); await studio.api(`/api/propositions/${id}/accepter`, { indices: p.lignes.map((l: any) => l.indice), brouillon: true, version: p.version }); };
const repondre = (page: Page, ligne: RegExp, reponse: RegExp) => page.getByRole('article', { name: ligne }).getByRole('radio', { name: reponse }).click();
const capture = async (page: Page, nom: string) => { if (process.env.DEFAR_CAPTURES) { mkdirSync(process.env.DEFAR_CAPTURES, { recursive: true }); await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/${nom}.png` }); } };

const ATTENTE = [
  { op: 'ajouterEtat', ...W, code: 'EN_ATTENTE', label: 'En attente', pourquoi: 'Le gestionnaire veut réfléchir.' },
  { op: 'ajouterTransition', ...W, transition: { id: 'attendre', label: 'Mettre en attente', from: 'BROUILLON', to: 'EN_ATTENTE' }, pourquoi: 'Pour y passer.' },
  { op: 'ajouterAttribut', ...F, entite: 'Reservation', attribut: 'motif', definition: { type: 'text', label: 'Motif' }, pourquoi: 'Dire pourquoi.' },
  { op: 'ajouterComposant', ...W, ecran: 'reservation-detail', parent: '/content/1/tabs/content/0', composant: { field: { bind: 'motif' } }, pourquoi: 'Le montrer.' },
  { op: 'supprimerAttribut', ...F, entite: 'Salle', attribut: 'photo', pourquoi: 'Elle ne sert plus.' },
];

test('garder une partie : une question à répondre, des blocs inclus d\'avance, l\'effet suit, puis le brouillon', async ({ page, studio }) => {
  const id = await proposer(studio, 'Mettre une réservation en attente', ATTENTE);
  await studio.ouvrir(page, '#/propositions');
  const article = page.getByRole('article', { name: 'Mettre une réservation en attente' });
  await expect(article).toContainText('1 question pour vous.');
  await expect(article).toContainText('3 ajouts');
  await expect(article.getByRole('button', { name: /^Ajouter au brouillon/ })).toHaveCount(0);
  await verifier(page, 'changements');
  await capture(page, 'changements');
  await article.getByRole('link', { name: /^Répondre et décider/ }).click();
  const [projet, brouillon] = ['Écrire dans le projet', 'Ajouter au brouillon'].map((n) => page.getByRole('button', { name: n })) as [any, any];
  await expect(page.getByText('Il reste 1 question sans réponse')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: /^Faut-il supprimer/ }).getByRole('radio', { checked: true })).toHaveCount(0);
  for (const b of [projet, brouillon]) await expect(b).toHaveAttribute('aria-disabled', 'true');
  // Fermé tant que tout n'est pas tranché : le clic ne fait rien.
  await brouillon.click({ force: true });
  await expect(page.getByText('Il reste 1 question sans réponse')).toBeVisible();

  // Deux blocs : l'état avec sa transition, le champ avec sa place à l'écran. L'effet dit pourquoi la suppression ne va pas.
  await expect(page.getByText('2 changements qui vont ensemble')).toHaveCount(2);
  for (const c of await page.getByRole('checkbox', { name: /^Inclure/ }).all()) await expect(c).toBeChecked();
  await expect(page.getByText('Pas d\'aperçu avec le jeu d\'essai')).toBeVisible();
  await repondre(page, /photo/, /^Non, garder/);
  const barre = page.locator('.decision-barre');
  await expect(barre.getByText('Prêt : 4 changements inclus sur 5')).toBeVisible();
  // Écarter ce dont un autre dépend l'emporte, et le reprendre le ramène.
  const bloc = page.getByRole('article', { name: /En attente/ }).first();
  await bloc.getByText('2 changements qui vont ensemble').click();
  await bloc.getByRole('radio', { name: 'Écarter' }).first().click();
  await expect(barre.getByText('Prêt : 2 changements inclus sur 5')).toBeVisible();
  await expect(bloc.getByText(/^Écarté avec «/)).toBeVisible();
  await bloc.getByRole('radio', { name: 'Garder' }).first().click();
  await expect(barre.getByText('Prêt : 4 changements inclus sur 5')).toBeVisible();

  // À l'écran : le champ ajouté, tel que le verra la personne choisie.
  await expect(page.frameLocator('.effet-ecran iframe').first().getByText('Motif')).toBeVisible();
  // Avant : les mêmes écrans, sans le champ.
  await page.getByRole('radiogroup', { name: 'Moment, à l\'écran' }).getByRole('radio', { name: 'Avant' }).click();
  await expect(page.frameLocator('.effet-ecran iframe').first().locator('body')).not.toContainText('Motif');
  await page.getByRole('radiogroup', { name: 'Moment, à l\'écran' }).getByRole('radio', { name: 'Après' }).click();
  await expect(page.frameLocator('.effet-ecran iframe').first().getByText('Motif')).toBeVisible();
  await verifier(page, 'revue, à l\'écran');
  await capture(page, 'revue-ecran');
  // Schémas : ce qui change, avant, après.
  const effet = page.getByRole('region', { name: 'Effet' });
  await effet.getByRole('radio', { name: 'Schémas' }).click();
  const ajoute = effet.locator('.react-flow__node', { hasText: 'En attente' });
  await expect(ajoute).toContainText('Ajouté');
  await capture(page, 'revue-schema');
  await effet.getByRole('radio', { name: 'Avant' }).click();
  await expect(effet.locator('.react-flow__node', { hasText: 'Brouillon' })).toBeVisible();
  await expect(ajoute).toHaveCount(0);
  await effet.getByRole('radio', { name: 'Après' }).click();
  await expect(ajoute).toBeVisible();
  await expect(ajoute).not.toContainText('Ajouté');
  await effet.getByRole('radio', { name: 'Détail' }).click();
  await expect(effet.getByText('Mettre en attente : Brouillon → En attente')).toBeVisible();
  await verifier(page, 'revue, détail');
  for (const largeur of [1024, 390]) { await page.setViewportSize({ width: largeur, height: 860 }); await verifier(page, `revue, ${largeur} px`); }
  await page.emulateMedia({ colorScheme: 'dark' });
  await verifier(page, 'revue, sombre');
  await page.setViewportSize({ width: 1360, height: 860 });
  await page.emulateMedia({ colorScheme: 'light' });

  await brouillon.click();
  // Retour à la liste, qui dit quoi en faire ; le brouillon est à côté.
  await expect(page).toHaveURL(/#\/propositions$/);
  await expect(page.getByText('« Mettre une réservation en attente » est dans le brouillon')).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Brouillon' }).getByRole('link', { name: 'Mettre une réservation en attente' })).toBeVisible();
  await verifier(page, 'changements, après la décision');
  await capture(page, 'changements-apres');
  await page.setViewportSize({ width: 390, height: 860 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await verifier(page, 'changements, 390 px, sombre');
  await capture(page, 'changements-390');
  await page.setViewportSize({ width: 1360, height: 860 });
  await page.emulateMedia({ colorScheme: 'light' });
  await studio.ouvrir(page, `#/propositions/${id}`);
  await expect(page.getByText(/^Acceptée le/)).toBeVisible();
  await expect(page.getByRole('article', { name: /photo/ }).getByText('Écartée', { exact: true })).toBeVisible();
  await expect(brouillon).toHaveCount(0);
  expect((await studio.api(`/api/propositions/${id}`)).decision.indices).toEqual([0, 1, 2, 3]);
});

test('périmée : on ne peut que la recalculer, et la ligne qui change perd son choix', async ({ page, studio }) => {
  const id = await proposer(studio, 'Libellés de la salle', [libelle('localisation', 'Emplacement'), libelle('nom', 'Nom de la salle')]);
  await studio.ouvrir(page, `#/propositions/${id}`);
  await expect(page.getByText('Prêt : 2 changements inclus')).toBeVisible();
  await page.getByText('2 changements qui vont ensemble').click();
  await page.getByRole('group', { name: /Nom de la salle/ }).getByRole('radio', { name: 'Écarter' }).click();
  await expect(page.getByText('Prêt : 1 changement inclus sur 2')).toBeVisible();
  // Le même champ change ailleurs : la page l'apprend seule.
  await accepter(studio, await proposer(studio, 'Désignation', [libelle('nom', 'Désignation')]));
  await expect(page.getByText('Proposition périmée')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ajouter au brouillon' })).toHaveCount(0);
  await expect(page.getByRole('article', { name: /Nom de la salle|nom/i }).getByText('Donnerait maintenant')).toBeVisible();
  await verifier(page, 'revue périmée');
  await page.getByRole('button', { name: 'Recalculer sur l\'état actuel' }).click();
  await expect(page.getByText('Changée depuis votre relecture')).toHaveCount(1);
  await expect(page.getByText(/Recalculée sur l'état actuel le .* : 1 ligne changée/)).toBeVisible();
  await expect(page.getByText('Prêt : 2 changements inclus')).toBeVisible();
});

test('la liste vérifie seule ce qu\'un autre changement a touché : seule une proposition qui ne vaut plus reste périmée', async ({ page, studio }) => {
  const vaut = await proposer(studio, 'Aide de la capacité', [{ op: 'modifierAttribut', ...F, entite: 'Salle', attribut: 'capacite', changements: { help: 'Places assises' }, pourquoi: 'aide' }]);
  const heurte = await proposer(studio, 'Lieu de la salle', [libelle('localisation', 'Lieu')]);
  await accepter(studio, await proposer(studio, 'Bâtiment', [libelle('localisation', 'Bâtiment')]));
  await studio.ouvrir(page, '#/propositions');
  const ligne = (nom: string) => page.getByRole('article', { name: new RegExp(nom) });
  await expect(ligne('Aide de la capacité').getByRole('button', { name: /^Ajouter au brouillon/ })).toBeVisible();
  await expect(ligne('Lieu de la salle')).toContainText('Périmée');
  await expect(ligne('Lieu de la salle')).toContainText('Ouvrez-la pour la recalculer');
  await expect(page.getByRole('complementary', { name: 'Brouillon' })).toContainText('Bâtiment');
  await expect(page.getByText('Vérification…')).toHaveCount(0);
  await verifier(page, 'liste des propositions');
  for (const id of [vaut, heurte]) await studio.api(`/api/propositions/${id}/refuser`, {});
});

test('un clic sur une version qui n\'est plus la bonne n\'écrit rien, et le dit', async ({ page, studio }) => {
  const id = await proposer(studio, 'Libellé de la capacité', [libelle('capacite', 'Nombre de places')]);
  await studio.ouvrir(page, `#/propositions/${id}`);
  await expect(page.getByText('Prêt : 1 changement inclus')).toBeVisible();
  // La page ne reçoit plus rien, comme sur un réseau coupé un instant : ce qu'elle montre a vieilli.
  await page.route(`**/api/propositions/${id}`, (r) => r.abort());
  await accepter(studio, await proposer(studio, 'Localisation', [libelle('localisation', 'Lieu')]));
  await page.waitForTimeout(400);
  await page.unroute(`**/api/propositions/${id}`);
  await page.getByRole('button', { name: 'Ajouter au brouillon' }).click();
  await expect(page.getByText('Rien n\'est écrit : le projet a changé depuis votre relecture')).toBeVisible();
  expect((await studio.api(`/api/propositions/${id}`)).statut).toBe('en attente');
  await expect(page.getByText('Prêt : 1 changement inclus')).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter au brouillon' }).click();
  await expect(page.getByText('« Libellé de la capacité » est dans le brouillon')).toBeVisible();
});

test('demander une relecture, noter le retour, écarter', async ({ page, studio }) => {
  const id = await proposer(studio, 'Équipements à préciser', [libelle('capacite', 'Places assises')]);
  await studio.ouvrir(page, `#/propositions/${id}`);
  await page.getByRole('button', { name: /^Actions sur/ }).first().click();
  await page.getByRole('menuitem', { name: 'Demander une relecture…' }).click();
  await verifier(page, 'demander une relecture');
  await page.getByRole('dialog').getByRole('button', { name: /Préparer|Demander/ }).click();
  const zone = page.getByRole('region', { name: 'Relecture demandée' });
  const [fichier] = await Promise.all([page.waitForEvent('download'), zone.getByRole('button', { name: /Télécharger/ }).first().click()]);
  expect(fichier.suggestedFilename()).toMatch(/\.html$/);
  await zone.getByRole('button', { name: 'Noter le retour du relecteur' }).click();
  const d = page.getByRole('dialog', { name: 'Noter le retour du relecteur' });
  await d.getByRole('button', { name: 'Enregistrer le retour' }).click();
  await expect(d.getByRole('alert')).toBeVisible();
  await d.getByLabel(/^Relecteur/).fill('Chef du service');
  await d.getByLabel(/^Son retour/).fill('Dire plutôt « capacité ».');
  await d.getByRole('button', { name: 'Enregistrer le retour' }).click();
  await expect(zone.getByText('Dire plutôt « capacité ».')).toBeVisible();
  await page.getByRole('button', { name: 'Écarter la proposition' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Écarter la proposition' }).click();
  await expect(page).toHaveURL(/#\/propositions$/);
  await page.getByRole('heading', { name: 'Propositions décidées' }).click();
  await expect(page.getByRole('row', { name: /Équipements à préciser/ })).toContainText('Écartée');
  await verifier(page, 'propositions');
});

test('demander une retouche : la demande part, la version corrigée garde les choix et montre ce qui change', async ({ page, studio }) => {
  const etage = { op: 'ajouterAttribut', ...F, entite: 'Salle', attribut: 'etage', definition: { type: 'integer', label: 'Étage' }, pourquoi: 'Se repérer.' };
  const consigne = { op: 'ajouterAttribut', ...F, entite: 'Reservation', attribut: 'consigne', definition: { type: 'text', label: 'Consigne' }, pourquoi: 'Prévenir.' };
  const photo = { op: 'supprimerAttribut', ...F, entite: 'Salle', attribut: 'photo', pourquoi: 'Elle ne sert plus.' };
  const base = { demande: 'Mieux décrire une salle', perimetre: [F], resume: 'La salle dit son étage, la réservation porte une consigne.' };
  const { id } = await studio.api('/api/propositions', { ...base, operations: [photo, etage, consigne], blocs: [{ titre: 'Se repérer', effet: 'La fiche demande l\'étage.', lignes: [1] }] });
  await studio.ouvrir(page, `#/propositions/${id}`);
  await expect(page.getByText(base.resume)).toBeVisible();
  await repondre(page, /photo/, /^Non, garder/);
  const bloc = page.getByRole('article', { name: 'Se repérer' });
  await expect(bloc).toContainText('La fiche demande l\'étage.');
  // Le titre vient de l'IA ; ce qui change vraiment se lit quand même.
  await expect(bloc).toContainText('Ajout de l\'attribut « Étage »');
  await bloc.getByRole('button', { name: /^Demander une retouche/ }).click();
  await bloc.getByRole('button', { name: 'Demander', exact: true }).click();
  await expect(bloc.getByText('Dites ce qu\'il faut changer.')).toBeVisible();
  await bloc.getByRole('textbox').fill('L\'étage doit être obligatoire');
  await verifier(page, 'demander une retouche');
  await capture(page, 'retouche');
  await bloc.getByRole('button', { name: 'Demander', exact: true }).click();
  await expect(bloc.getByText('Retouche demandée')).toBeVisible();
  // L'assistant s'ouvre avec la demande ; rien ne part sans un clic.
  await expect(page.getByRole('textbox').filter({ hasText: `remplace: "${id}"` })).toBeVisible();
  await page.getByRole('button', { name: 'Fermer l\'assistant' }).click();
  // La version corrigée arrive, sous le même numéro.
  const corrigee = await studio.api('/api/propositions', { ...base, remplace: id, operations: [{ ...etage, definition: { ...etage.definition, required: true } }, photo, consigne], blocs: [{ titre: 'Se repérer', lignes: [0] }] });
  expect(corrigee.id).toBe(id);
  await expect(page.getByText(/^Version 2, retouchée le/)).toBeVisible();
  await expect(page.getByText('Vous aviez demandé : « L\'étage doit être obligatoire »')).toBeVisible();
  await expect(bloc.getByText('Retouché', { exact: true })).toBeVisible();
  await expect(page.getByRole('article', { name: /photo/ }).getByRole('radio', { name: /^Non, garder/ })).toBeChecked();
  await verifier(page, 'version retouchée');
  await capture(page, 'retouchee');
  await page.locator('.decision-barre').getByRole('button', { name: 'Ajouter au brouillon' }).click();
  await expect(page.getByText('« Mieux décrire une salle » est dans le brouillon')).toBeVisible();
  expect((await studio.api(`/api/propositions/${id}`)).decision.indices).toEqual([0, 2]);
});

test('saisir une proposition en JSON, à son adresse', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/nouvelle');
  await page.getByLabel('Demande de l\'analyste').fill('Essai');
  await page.getByLabel(/^Opérations \(JSON\)/).fill('{');
  await page.getByRole('button', { name: 'Préparer la proposition' }).click();
  await expect(page.getByRole('alert')).toContainText('opérations illisibles');
  await page.getByRole('button', { name: 'Remplir avec un exemple' }).click();
  await verifier(page, 'saisir une proposition');
  await page.getByRole('button', { name: 'Préparer la proposition' }).click();
  await expect(page).toHaveURL(/#\/propositions\/p\d+/);
  await expect(page.getByText('Hypothèse', { exact: false }).first()).toBeVisible();
});
