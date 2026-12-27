import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats', aPart: 'accueil' });
test.describe.configure({ mode: 'serial' });

test('la prochaine étape, sa raison, la carte du projet', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/');
  const prochaine = page.getByRole('region', { name: 'Prochaine étape' });
  await expect(prochaine.getByRole('heading')).toHaveText('Vérifier l\'application entière');
  await expect(prochaine.getByRole('link', { name: 'Aller au bon de livraison' })).toHaveAttribute('href', '#/bon');
  const carte = page.getByRole('region', { name: 'Carte du projet' });
  await expect(carte.getByText('3 relations, 1 message')).toBeVisible();
  await expect(carte.getByText('Socle RH')).toBeVisible();
  await verifier(page, 'accueil');
  await carte.getByText('Modules du catalogue').click();
  await expect(carte.getByText('Socle RH')).toBeHidden();
  // La même chose en liste, puis l'entrée dans un module.
  await carte.getByRole('radio', { name: 'Liste' }).click({ force: true });
  await expect(carte.getByText('S\'appuie sur Achats : 3 relations, 1 message')).toBeVisible();
  await carte.getByRole('link', { name: 'Achats' }).click();
  await expect(page).toHaveURL(/#\/modele\/objets/);
});

test('une proposition passe devant, et ce qui a changé dit par qui', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/');
  const cree = await studio.api('/api/propositions', { demande: 'Renommer l\'application', resume: 'Renomme l\'application', operations: [{ op: 'remplacer', fichier: 'app.json', chemin: '/label', valeur: 'Achats de la direction', pourquoi: 'essai' }] });
  const prochaine = page.getByRole('region', { name: 'Prochaine étape' });
  // Sans recharger : le flux du studio l'annonce.
  await expect(prochaine.getByRole('heading')).toHaveText('Relire « Renommer l\'application »');
  await expect(prochaine.getByRole('link', { name: 'vérifier l\'application entière' })).toBeVisible();
  const recents = page.getByRole('region', { name: 'Changements récents' });
  await expect(recents.getByRole('link', { name: /Renommer l'application/ })).toHaveAttribute('href', `#/propositions/${cree.id}`);
  await studio.api(`/api/propositions/${cree.id}/accepter`, { indices: [0], brouillon: true, version: cree.version });
  await expect(prochaine.getByRole('heading')).toHaveText('Relire et publier le brouillon');
  await verifier(page, 'accueil avec un brouillon');
});

test('sur un téléphone, la carte est une liste ; en sombre aussi', async ({ browser, studio }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })).newPage();
  await studio.ouvrir(page, '#/');
  await expect(page.getByRole('region', { name: 'Carte du projet' }).getByRole('listitem').first()).toContainText('6 objets');
  await verifier(page, 'accueil à 390 px');
  await page.close();
});
