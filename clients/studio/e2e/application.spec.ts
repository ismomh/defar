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
  await page.getByRole('button', { name: 'Ajouter un groupe au menu' }).click();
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

test('connexion, apparence et capacités', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/application');
  await verifier(page, 'application');
  await partie(page, 'Qui se connecte').getByRole('button', { name: 'Changer…' }).click();
  const d = page.getByRole('dialog', { name: 'Qui se connecte' });
  await choisir(page, d, /Service de connexion/, 'Annuaire LDAP');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(partie(page, 'Qui se connecte').getByText('un annuaire LDAP')).toBeVisible();
  const couleur = page.getByRole('textbox', { name: 'Couleur principale' });
  await couleur.fill('bleu');
  await couleur.press('Enter');
  await expect(page.getByText('Une couleur s\'écrit #RRGGBB')).toBeVisible();
  await couleur.fill('#0B3D6E');
  await couleur.press('Enter');
  await expect.poll(async () => (await studio.api(app)).apparence.couleur).toBe('#0B3D6E');
  const capacite = async (nom: string) => (await studio.api('/api/projet')).capacites.find((c: any) => c.capacite === nom);
  const avant = (await studio.api('/api/projet')).capacites;
  // Une capacité de la plateforme s'active d'un geste ; une du catalogue, pour un module.
  const noyau = avant.find((c: any) => c.origine === 'noyau' && c.verifiee && !c.activee && c.level !== 'core');
  await partie(page, 'Capacités').getByRole('button', { name: `Actions sur « ${noyau.label} »` }).click();
  await page.getByRole('menuitem', { name: 'Activer' }).click();
  await expect.poll(async () => (await capacite(noyau.capacite)).activee).toBe(true);
  await partie(page, 'Capacités').getByRole('button', { name: `Actions sur « ${noyau.label} »` }).click();
  await page.getByRole('menuitem', { name: 'Désactiver…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Désactiver' }).click();
  await expect.poll(async () => (await capacite(noyau.capacite)).activee).toBe(false);
  await partie(page, 'Capacités').getByRole('button', { name: `Actions sur « ${(await capacite('planification')).label} »` }).click();
  await page.getByRole('menuitem', { name: 'Activer…' }).click();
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
