// Des lignes d'un tableur deviennent des données d'essai : en créant l'objet, puis sur la page de ses données ; et
// l'essai que l'on quitte se propose comme scénario.
import { expect, test, verifier } from './outils';

test.use({ projet: 'gestion-salles', aPart: 'lignes-collees' });

test('les lignes d\'un tableau se gardent comme données d\'essai, et une colonne changée en liste a déjà ses choix', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets/reservations?depuis=tableau');
  await page.getByLabel('Cellules collées').fill('Pays\tZone\tTaux\nSénégal\tUEMOA\t45 000\nFrance\tEurope\t90 000\nGhana\tCEDEAO\t60 000');
  await page.getByRole('button', { name: 'Lire le tableau' }).click();
  await page.getByLabel('Une ligne décrit').fill('Destination');
  await page.getByRole('button', { name: /Sorte de « Zone »/ }).click();
  await page.getByRole('option', { name: 'Nouvelle liste' }).click();
  await expect(page.getByLabel('Choix, un par ligne')).toHaveValue('UEMOA\nEurope\nCEDEAO');
  await page.getByText('Garder ces 3 lignes comme données d\'essai').click();
  await expect(page.getByRole('region', { name: 'Ce que la proposition contiendra' })).toContainText('3 enregistrements d\'essai');
  await verifier(page, 'lignes gardées');
  await page.getByRole('button', { name: 'Préparer la proposition' }).click();
  await expect(page).toHaveURL(/#\/propositions\/p\d+$/);
  const d = await studio.api(`/api/propositions/${/p\d+$/.exec(page.url())![0]}`);
  expect(JSON.stringify(d)).toContain('Sénégal');
});

test('des lignes se collent dans les données d\'essai d\'un objet, et disent ce qui ne va pas', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/essai/reservations/Salle');
  await page.getByRole('button', { name: 'Coller des lignes…' }).click();
  const f = page.getByRole('dialog', { name: /^Coller des lignes/ });
  await f.getByLabel(/^Lignes copiées/).fill('Nom\tType\tPlaces\nNguer\tRéunion\t12\nCaïlcédrat\tRéunion\tbeaucoup');
  await expect(f.getByRole('status').filter({ hasText: 'Aucune ligne ne peut être ajoutée' })).toContainText('« Capacité », obligatoire');
  await f.getByRole('button', { name: /Colonne « Places »/ }).click();
  await page.getByRole('option', { name: 'Capacité' }).click();
  await expect(f.getByText('1 ligne sera ajoutée sur 2.')).toBeVisible();
  await expect(f.getByText('Ligne 2 : Capacité : « beaucoup » n\'est pas un nombre entier.')).toBeVisible();
  await verifier(page, 'lignes collées');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/lignes-collees.png` });
  await f.getByRole('button', { name: 'Ajouter ces lignes' }).click();
  await expect(f).toBeHidden();
  await expect(page.getByRole('row', { name: /Nguer/ })).toBeVisible();
});

test('au retour de l\'essai, le studio propose d\'en faire un scénario', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets');
  const onglet = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Essayer l\'application' }).click();
  const essai = await onglet;
  await essai.waitForURL(/^http/);
  const url = new URL(essai.url()).origin;
  const agir = (methode: string, chemin: string, corps?: unknown) => fetch(`${url}${chemin}`, { method: methode, headers: { authorization: `Basic ${btoa('awa:x')}`, 'content-type': 'application/json' }, ...(corps ? { body: JSON.stringify(corps) } : {}) }).then((r) => r.json());
  const salle = (await agir('GET', '/api/data/reservations/Salle')).items.find((s: any) => s.nom === 'Baobab').id;
  await agir('POST', '/api/data/reservations/Reservation', { objet: 'Point', salle, debut: '2027-01-11T09:00:00Z', fin: '2027-01-11T10:00:00Z', participants: 4 });
  await essai.close();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByText('Votre essai compte 1 geste')).toBeVisible();
  await page.getByRole('link', { name: 'En faire un scénario' }).click();
  await expect(page.getByRole('heading', { name: 'Faire un scénario de votre essai' })).toBeVisible();
});
