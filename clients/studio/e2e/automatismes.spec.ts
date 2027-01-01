import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-primitives', aPart: 'automatismes' });

const M = '#/modele/automatismes/fournitures';
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => { await zone.getByRole('button', { name: new RegExp(`${label}( \\(obligatoire\\))?$`) }).first().click(); await page.getByRole('option', { name: option }).first().click(); };
const chaine = (studio: any) => studio.api('/api/modele/schema?vue=automatismes&module=fournitures');
const bloc = (page: any, t: string) => page.locator('.react-flow__node', { has: page.locator('.bloc-titre', { hasText: new RegExp(`^${t}$`) }) });
const agir = async (page: any, geste: string) => { await page.getByRole('button', { name: /^Actions sur/ }).last().click(); await page.getByRole('menuitem', { name: geste }).click(); };
const ecrit = (page: any) => expect(page.getByText(/Enregistré dans le brouillon/)).toBeVisible();

test('la chaîne : un événement s\'ouvre à côté, une réaction s\'y ajoute', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/automatismes');
  const d = await chaine(studio);
  await expect(page.locator('.react-flow__node')).toHaveCount(d.noeuds.length);
  await expect(page.locator('.trait-nom', { hasText: 'si l\'appel réussit' })).toBeVisible();
  await verifier(page, 'chaîne des automatismes');
  await bloc(page, 'Commande échouée').click();
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  await expect(panneau.getByText(/l'appel de/)).toBeVisible();
  await panneau.getByRole('button', { name: 'Ajouter une réaction…' }).click();
  const f = page.getByRole('dialog', { name: 'Ajouter une réaction' });
  await f.getByRole('button', { name: 'Ajouter la réaction' }).click();
  await expect(f.getByText('Ce champ est obligatoire.').first()).toBeVisible();
  await verifier(page, 'ajouter une réaction');
  await f.getByRole('textbox', { name: /En quelques mots/ }).fill('Prévenir le demandeur');
  await choisir(page, f, 'Prévenir', 'Demandeur');
  await f.getByRole('textbox', { name: /Objet du message/ }).fill('Votre commande a échoué');
  await f.getByRole('button', { name: 'Ajouter la réaction' }).click();
  await ecrit(page);
  await expect(bloc(page, 'Prévenir le demandeur')).toBeVisible();
  // Son panneau s'ouvre : on change le message, puis à qui il va.
  await panneau.getByRole('textbox', { name: 'Texte du message' }).fill('Elle sera passée de nouveau.');
  await panneau.getByRole('textbox', { name: 'Texte du message' }).press('Control+Enter');
  await choisir(page, panneau, 'Prévenir', 'Acheteur');
  const fiche = () => studio.api('/api/modele/element?sorte=reaction&module=fournitures&fonctionnalite=commander-fournitures&nom=prevenir-le-demandeur');
  await expect.poll(async () => { const x = await fiche(); return [x.message?.texte, x.definition?.reaction.notify.to.role]; }).toEqual(['Elle sera passée de nouveau.', 'acheteur']);
  await agir(page, 'Retirer…');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click();
  await expect.poll(async () => (await chaine(studio)).noeuds.length).toBe(d.noeuds.length);
});

test('un module en phrases, puis un traitement : son horaire, sa condition, son essai', async ({ page, studio }) => {
  await studio.ouvrir(page, `${M}/demander-fournitures/classement`);
  const fiche = () => studio.api('/api/modele/element?sorte=automatisme&module=fournitures&fonctionnalite=demander-fournitures&nom=classement');
  await expect(page.getByRole('list', { name: 'Prochains passages' }).getByRole('listitem')).toHaveCount(3);
  await verifier(page, 'fiche d\'un traitement');
  await choisir(page, page, 'Fréquence', 'Chaque semaine');
  await choisir(page, page, 'Jour', 'Mercredi');
  await expect.poll(async () => (await fiche()).traitement.horaire).toEqual({ weekly: { day: 'wednesday', at: '02:00' } });
  await expect(page.getByRole('list', { name: 'Prochains passages' }).getByRole('listitem').first()).toContainText('mercredi');
  await page.getByRole('textbox', { name: 'Heure' }).fill('06:30');
  await page.getByRole('textbox', { name: 'Heure' }).press('Enter');
  await choisir(page, page, 'qui remplit', /^Demandes soumises/);
  await expect.poll(async () => { const t = (await fiche()).traitement; return [t.horaire.weekly.at, t.condition]; }).toEqual(['06:30', 'demandesSoumises']);
  await page.getByLabel('Date du passage').fill('2027-03-01');
  await expect(page.getByText(/Mercredi 3 mars 2027, 6 h 30/)).toBeVisible();
  // Sa liste, en phrases.
  await studio.ouvrir(page, M);
  await page.getByText('Liste', { exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Quand… alors…/ })).toBeVisible();
  await expect(page.locator('.chaine > li')).toHaveCount((await chaine(studio)).noeuds.filter((n: any) => n.sorte === 'evenement').length);
  await verifier(page, 'automatismes d\'un module');
});

test('un service : ce qu\'il échange, ses essais, ses trois réponses', async ({ page, studio }) => {
  await studio.ouvrir(page, `${M}/commander-fournitures/fournisseur`);
  await expect(page.getByRole('list', { name: 'Suite des essais' }).getByRole('listitem')).toHaveCount(7);
  await choisir(page, page, 'Puis réessayer', '2 fois');
  await expect(page.getByRole('list', { name: 'Suite des essais' }).getByRole('listitem')).toHaveCount(4);
  await choisir(page, page, 'Attendre une réponse pendant', '20 secondes');
  await expect.poll(async () => { const s = (await studio.api('/api/modele/element?sorte=automatisme&module=fournitures&fonctionnalite=commander-fournitures&nom=fournisseur')).service; return [s.delai, s.tentatives]; }).toEqual([20, 2]);
  await page.getByText('Demande refusée', { exact: true }).click();
  await expect(page.getByText('Aucun nouvel essai : le service a répondu non.')).toBeVisible();
  await page.getByText('Service indisponible', { exact: true }).click();
  await expect(page.getByText(/L'application réessaie 2 fois/)).toBeVisible();
  await verifier(page, 'fiche d\'un service');
});

test('créer un traitement et tout ce qu\'il déclenche, puis le supprimer avec lui', async ({ page, studio }) => {
  const avant = await studio.api('/api/automatismes/creation?module=fournitures');
  await studio.ouvrir(page, `${M}/demander-fournitures/classement`);
  await page.getByRole('button', { name: 'Ajouter un automatisme', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Que voulez-vous automatiser ?' })).toBeVisible();
  await verifier(page, 'ajouter un automatisme');
  await page.getByRole('radio', { name: /Un traitement planifié/ }).check();
  const f = page.getByRole('form', { name: 'Nouveau traitement planifié' });
  await f.getByRole('textbox', { name: /^Nom/ }).fill('Relancer les demandes');
  await choisir(page, f, 'Pour chaque', 'Demande de fournitures');
  await choisir(page, f, 'Seulement si', /^Brouillons dont/);
  await choisir(page, f, 'Ce qui se passe', 'Faire avancer l\'enregistrement');
  await choisir(page, f, 'Transition', 'Classer sans suite');
  await f.getByRole('button', { name: 'Créer le traitement' }).click();
  await expect(page).toHaveURL(/relancer-les-demandes$/);
  await expect(page.getByText(/^Chaque (jour|matin)/i).first()).toBeVisible();
  const pris = (await studio.api('/api/automatismes/creation?module=fournitures')).pris;
  expect(pris.evenements).toContain('RelancerLesDemandes');
  expect(pris.reactions).toContain('relancer-les-demandes');
  await agir(page, 'Supprimer…');
  await expect(page.getByText(/Ce qu'il déclenche part avec lui/)).toBeVisible();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect.poll(async () => (await studio.api('/api/automatismes/creation?module=fournitures')).pris).toEqual(avant.pris);
});

test('un numéro automatique : son modèle, son aperçu, quand il est donné', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/automatismes/@nouveau?module=fournitures');
  await page.getByRole('radio', { name: /Un numéro automatique/ }).check();
  const f = page.getByRole('form', { name: 'Nouveau numéro automatique' });
  // « Numéro de commande » est celui du fournisseur : il se choisit, il ne se devine pas.
  await expect(f.getByRole('button', { name: /Où l'écrire$/ })).toContainText('nouvel attribut');
  await f.getByRole('textbox', { name: /^Nom/ }).fill('Numéro de demande');
  await f.getByRole('textbox', { name: /Modèle de numéro/ }).fill('DF-{year}');
  await expect(f.getByText('Il manque le compteur, qui rend chaque numéro unique.')).toBeVisible();
  await f.getByRole('textbox', { name: /Modèle de numéro/ }).fill('DF-{year}-');
  await f.getByRole('button', { name: 'Le compteur, 4 chiffres' }).click();
  await expect(f.getByText('DF-2028-0001')).toBeVisible();
  await verifier(page, 'nouveau numéro');
  await f.getByRole('button', { name: 'Créer le numéro' }).click();
  await expect(page).toHaveURL(/@numero\/DemandeFourniture\/numeroDeDemande$/);
  const fiche = () => studio.api('/api/modele/element?sorte=numero&module=fournitures&entite=DemandeFourniture&nom=numeroDeDemande');
  await page.getByRole('textbox', { name: /Modèle de numéro/ }).fill('F{n:4}');
  await page.getByRole('button', { name: 'Enregistrer le modèle' }).click();
  await expect.poll(async () => (await fiche()).format).toBe('F{n:4}');
  await choisir(page, page, 'Attribué', /À la fin de « Soumettre/);
  await expect.poll(async () => (await fiche()).attributions.length).toBe(1);
  // Une transition l'attribue : il faut d'abord revenir à la création.
  await agir(page, 'Retirer la numérotation…');
  await expect(page.getByRole('alertdialog').getByText(/Choisissez d'abord « Dès la création »/)).toBeVisible();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Annuler' }).click();
  await choisir(page, page, 'Attribué', 'Dès la création');
  await expect.poll(async () => (await fiche()).attributions.length).toBe(0);
  await agir(page, 'Retirer la numérotation…');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click();
  await expect.poll(async () => (await fiche()).erreur ?? null).not.toBeNull();
});
