import { fileURLToPath } from 'node:url';
import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats', aPart: 'application' });

const app = '/api/modele/element?sorte=application';
const choisir = async (page: any, zone: any, label: RegExp, option: string | RegExp) => { await zone.getByRole('button', { name: label }).first().click(); await page.getByRole('option', { name: option }).first().click(); };
const partie = (page: any, nom: string) => page.locator('.partie', { has: page.getByRole('heading', { name: nom, level: 3 }) });

test('modules : en créer un, y prendre ce qu\'apporte le catalogue, changer une version', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/application');
  await page.getByRole('button', { name: 'Créer un module' }).click();
  const d = page.getByRole('dialog', { name: 'Créer un module' });
  await d.getByRole('textbox', { name: /^Nom/ }).fill('Notes de frais');
  await d.getByRole('button', { name: 'Créer le module' }).click();
  await expect(partie(page, 'Modules').getByRole('link', { name: 'Objets de Notes de frais' })).toBeVisible();
  await page.getByRole('button', { name: 'Utiliser un module du catalogue…' }).click();
  const c = page.getByRole('dialog', { name: 'Utiliser un module du catalogue' });
  await choisir(page, c, /Dans le module/, 'Notes de frais');
  await c.getByRole('button', { name: 'Utiliser', exact: true }).click();
  await expect.poll(async () => (await studio.api(app)).modules.find((m: any) => m.nom === 'notes-de-frais').utilise.length).toBe(1);
  await page.getByText('Versions des modules du catalogue').click();
  const version = page.getByRole('textbox', { name: 'Socle RH' });
  await version.fill('9.9');
  await version.press('Enter');
  await expect(page.locator('.partie .champ-erreur')).toBeVisible();
});

test('menu : un groupe ajouté, réglé, ordonné, supprimé', async ({ page, studio }) => {
  const groupe = async (nom: string) => (await studio.api(app)).menu.find((g: any) => g.groupe === nom);
  await studio.ouvrir(page, '#/modele/application');
  await page.getByRole('button', { name: 'Ajouter un groupe', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Ajouter un groupe au menu' });
  await d.getByRole('textbox', { name: /^Nom/ }).fill('Raccourcis');
  await choisir(page, d, /Ce qu'il montre/, /^Mes demandes/);
  await choisir(page, d, /Icône/, 'Maison');
  await d.getByRole('button', { name: 'Ajouter le groupe' }).click();
  const g = page.getByRole('region', { name: 'Groupe « Raccourcis »' });
  await expect(g).toBeVisible();
  await g.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Ajouter une entrée' }).click();
  const e = page.getByRole('dialog', { name: /^Ajouter une entrée/ });
  await choisir(page, e, /Entrée/, /^Commandes/);
  await e.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await g.getByRole('button', { name: 'Monter Commandes' }).click();
  await expect.poll(async () => (await groupe('Raccourcis')).entrees[0]).toMatch(/commandes/);
  await g.getByRole('button', { name: 'Retirer Commandes du groupe' }).click();
  await expect.poll(async () => (await groupe('Raccourcis')).entrees.length).toBe(1);
  await g.getByRole('textbox', { name: 'Nom du groupe' }).fill('Favoris');
  await g.getByRole('textbox', { name: 'Nom du groupe' }).press('Enter');
  const f = page.getByRole('region', { name: 'Groupe « Favoris »' });
  await f.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer le groupe…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(f).toHaveCount(0);
});

test('icône d\'un groupe : choisie sur son dessin', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/application');
  await verifier(page, 'application');
  await page.getByRole('button', { name: 'Icône de « Pilotage »' }).click();
  await page.getByRole('menuitemradio', { name: 'Graphique' }).click();
  await expect(page.getByRole('button', { name: 'Icône de « Pilotage » : Graphique' })).toBeVisible();
  expect((await studio.api(app)).menu.find((g: any) => g.groupe === 'Pilotage').icone).toBe('chart');
});

test('connexion et courriels', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/application');
  await page.getByRole('navigation', { name: 'Application' }).getByRole('link', { name: 'Connexion et courriels' }).click();
  await expect(page).toHaveURL(/onglet=connexion$/);
  await verifier(page, 'connexion');
  await partie(page, 'Qui se connecte').getByRole('button', { name: 'Changer…' }).click();
  const d = page.getByRole('dialog', { name: 'Qui se connecte' });
  await choisir(page, d, /Service de connexion/, 'Annuaire LDAP');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(partie(page, 'Qui se connecte').getByText('Un annuaire LDAP')).toBeVisible();
  await page.getByRole('radio', { name: /Un simple avis/ }).check();
  await expect.poll(async () => (await studio.api(app)).courriels).toBe('notice');
});

test('apparence : couleur, logo et police, montrés dans l\'aperçu', async ({ page, studio }) => {
  const apparence = async () => (await studio.api(app)).apparence;
  const fichier = (nom: string) => fileURLToPath(new URL(`../../../examples/epreuve-documents/assets/${nom}`, import.meta.url));
  await studio.ouvrir(page, '#/modele/application?onglet=apparence');
  await verifier(page, 'apparence');
  const dessin = page.locator('.app-dessin');
  await page.getByRole('button', { name: 'Violet' }).click();
  await expect.poll(async () => (await apparence()).couleur).toBe('#6B21A8');
  await expect(dessin.locator('.app-dessin-bouton')).toHaveCSS('background-color', 'rgb(107, 33, 168)');
  const code = page.getByRole('textbox', { name: 'Code de la couleur' });
  await code.fill('jaune');
  await code.press('Enter');
  await expect(page.getByText('Une couleur s\'écrit #RRGGBB')).toBeVisible();
  await code.fill('#FFD400');
  await code.press('Enter');
  await expect(page.getByText(/Trop claire pour se lire/)).toBeVisible();
  // Le sélecteur du navigateur : montrée pendant qu'on cherche, écrite une seule fois, à sa fermeture.
  const libre = page.getByLabel('Autre couleur');
  await libre.evaluate((c: HTMLInputElement) => { c.value = '#0b3d6e'; c.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(dessin.locator('.app-dessin-bouton')).toHaveCSS('background-color', 'rgb(11, 61, 110)');
  expect((await apparence()).couleur).toBe('#FFD400');
  await libre.evaluate((c: HTMLInputElement) => { c.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect.poll(async () => (await apparence()).couleur).toBe('#0B3D6E');
  // Le bleu par défaut ne s'écrit pas.
  await page.getByRole('button', { name: 'Bleu nuit, par défaut' }).click();
  await expect.poll(async () => (await apparence()).couleur).toBe(null);

  const logo = page.getByRole('region', { name: 'Logo' });
  await logo.locator('input[type=file]').setInputFiles({ name: 'faux.png', mimeType: 'image/png', buffer: Buffer.from('pas une image') });
  await expect(logo.getByRole('alert')).toBeVisible();
  expect((await apparence()).logo).toBe(null);
  await logo.locator('input[type=file]').setInputFiles(fichier('logo.png'));
  await expect(logo.getByRole('img', { name: 'Logo : logo.png' })).toBeVisible();
  await expect.poll(() => dessin.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await logo.getByRole('button', { name: 'Retirer le logo' }).click();
  await expect.poll(async () => (await apparence()).logo).toBe(null);

  const police = page.getByRole('region', { name: 'Police' });
  await police.getByRole('button', { name: 'Choisir une police…' }).click();
  const d = page.getByRole('dialog', { name: 'Choisir une police' });
  await d.locator('input[type=file]').setInputFiles(fichier('polices/texte.ttf'));
  await expect(d.getByText('Fichier contrôlé.')).toBeVisible();
  await d.getByRole('button', { name: 'Utiliser cette police' }).click();
  await expect(d.getByText('Confirmez la licence')).toBeVisible();
  await d.getByText('La licence de cette police').click();
  await d.getByRole('button', { name: 'Utiliser cette police' }).click();
  await expect(police.getByText('DejaVu Serif')).toBeVisible();
  await expect.poll(() => dessin.evaluate((e) => getComputedStyle(e).fontFamily)).toContain('defar-apercu-');
  await police.getByRole('button', { name: 'Revenir à la police standard' }).click();
  await expect.poll(async () => (await apparence()).police).toBe(null);
  // Retirés, les fichiers ne restent pas dans le projet.
  expect((await studio.api('/api/anomalies')).anomalies.filter((a: any) => a.code === 'ressource-orpheline')).toEqual([]);
});

test('capacités, rangées par usage', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/application?onglet=capacites');
  await verifier(page, 'capacites');
  const capacite = async (nom: string) => (await studio.api('/api/projet')).capacites.find((c: any) => c.capacite === nom);
  const avant = (await studio.api('/api/projet')).capacites;
  // Une capacité de la plateforme s'active d'un geste ; une du catalogue, pour un module.
  const noyau = avant.find((c: any) => c.origine === 'noyau' && c.verifiee && !c.activee && c.level !== 'core');
  await partie(page, 'À activer au besoin').getByRole('button', { name: `Activer « ${noyau.label} »` }).click();
  await expect.poll(async () => (await capacite(noyau.capacite)).activee).toBe(true);
  await partie(page, 'Prêtes').getByRole('button', { name: `Désactiver « ${noyau.label} »…` }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Désactiver' }).click();
  await expect.poll(async () => (await capacite(noyau.capacite)).activee).toBe(false);
  await partie(page, 'À activer au besoin').getByRole('button', { name: `Activer « ${(await capacite('planification')).label} »` }).click();
  const m = page.getByRole('dialog', { name: 'Activer pour un module' });
  await choisir(page, m, /Dans le module/, 'Budget');
  await m.getByRole('button', { name: 'Activer' }).click();
  await expect.poll(async () => (await capacite('planification')).activee).toBe(true);
});

test('ce qui dépend d\'un objet, en schéma', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets/achats/Fournisseur');
  const p = partie(page, 'Utilisé par');
  await p.getByRole('radio', { name: 'Schéma' }).click();
  await expect(p.locator('.react-flow__node').first()).toBeVisible();
  await verifier(page, 'impact');
  await p.locator('.bloc li button').first().click({ force: true });
  await expect(page).not.toHaveURL(/achats\/Fournisseur$/);
});
