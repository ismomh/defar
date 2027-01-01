import { expect, test, verifier } from './outils';

test.use({ projet: 'gestion-salles' });
/** Choisit une option d'une liste déroulante, désignée par son libellé. */
const choisir = async (page: any, zone: any, label: string, option: string) => { await zone.getByRole('button', { name: new RegExp(`${label}( \\(obligatoire\\))?$`) }).click(); await page.getByRole('option', { name: option, exact: true }).click(); };
const enregistre = (page: any) => expect(page.getByText(/Enregistré dans le brouillon/)).toBeVisible();

test('par le schéma : un objet, ses attributs et une relation', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets');
  await expect(page.locator('.react-flow__node').first()).toBeVisible();
  await page.getByRole('button', { name: 'Créer un objet' }).click();
  const f = page.getByRole('dialog');
  await f.getByRole('textbox', { name: /^Nom/ }).fill('Demande de matériel');
  await f.getByRole('button', { name: 'Créer l\'objet' }).click();
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  await expect(panneau.getByRole('heading', { name: 'Demande de matériel' })).toBeVisible();
  await expect(page.locator('.react-flow__node', { hasText: 'Demande de matériel' })).toBeVisible();
  await panneau.getByRole('button', { name: 'Ajouter un attribut', exact: true }).click();
  await panneau.getByRole('textbox', { name: /Nom de l'attribut/ }).fill('Quantité');
  await panneau.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(panneau.getByRole('row', { name: /Quantité/ })).toBeVisible();
  // Tirer un lien d'un bloc à l'autre.
  await panneau.getByRole('button', { name: 'Fermer le panneau' }).click();
  const poignee = await page.locator('.react-flow__node', { hasText: 'Demande de matériel' }).locator('.react-flow__handle.source').boundingBox();
  const cible = await page.locator('.react-flow__node', { has: page.getByText('Salle', { exact: true }) }).locator('.react-flow__handle.target').boundingBox();
  await page.mouse.move(poignee!.x + poignee!.width / 2, poignee!.y + poignee!.height / 2);
  await page.mouse.down();
  await page.mouse.move(cible!.x + cible!.width / 2, cible!.y + cible!.height / 2, { steps: 12 });
  await page.mouse.up();
  const liens = await page.locator('.react-flow__edge').count();
  const relier = page.getByRole('dialog', { name: 'Relier deux objets' });
  await expect(relier).toContainText('Demande de matériel');
  await verifier(page, 'relier');
  await relier.getByRole('button', { name: 'Relier', exact: true }).click();
  await expect(relier).toBeHidden();
  await expect(page.locator('.react-flow__edge')).toHaveCount(liens + 1);
  const fiche = await studio.api('/api/modele/element?sorte=entite&module=reservations&nom=DemandeDeMateriel');
  expect(fiche.attributs.map((a: any) => a.label)).toEqual(['Libellé', 'Quantité']);
  expect(fiche.relations).toMatchObject([{ cible: { entite: 'Salle' } }]);
});

test('par la liste : un objet, ses attributs, une relation, une contrainte ; renommer et supprimer', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets');
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.getByRole('button', { name: 'Créer un objet…' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: /^Nom/ }).fill('Prêt');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer l\'objet' }).click();
  await expect(page.getByRole('textbox', { name: 'Nom de l\'objet' })).toHaveValue('Prêt');
  await page.getByRole('button', { name: 'Ajouter un attribut…' }).click();
  for (const [nom, type] of [['Début', 'Date'], ['Fin', 'Date']]) {
    await page.getByRole('textbox', { name: /Nom de l'attribut/ }).fill(nom);
    await choisir(page, page.getByRole('form', { name: 'Nouvel attribut' }), 'Type', type);
    await page.getByRole('button', { name: 'Ajouter et continuer' }).click();
    await expect(page.getByRole('row', { name: new RegExp(nom) })).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await verifier(page, 'fiche');
  const fiche = await studio.api('/api/modele/element?sorte=entite&module=reservations&nom=Pret');
  expect(fiche.attributs.map((a: any) => a.label)).toEqual(['Libellé', 'Début', 'Fin']);
  // Une contrainte en phrase, puis son message.
  await page.getByRole('button', { name: 'Ajouter une contrainte' }).click();
  const c = page.getByRole('form', { name: 'Nouvelle contrainte' });
  await choisir(page, c, 'Attribut', 'Fin');
  await choisir(page, c, 'Autre attribut', 'Début');
  await c.getByRole('textbox', { name: /Message/ }).fill('La fin doit suivre le début');
  await c.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByText('« Fin » vient après « Début »', { exact: true })).toBeVisible();
  // Une relation, depuis la fiche.
  await page.getByRole('button', { name: 'Ajouter une relation', exact: true }).click();
  const r = page.getByRole('form', { name: 'Nouvelle relation' });
  await r.getByRole('button', { name: /Objet à relier/ }).click();
  await page.getByRole('option', { name: /^Salle/ }).click();
  await r.getByRole('radio', { name: /concerne plusieurs/ }).check();
  await r.getByRole('button', { name: 'Relier', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Relations de Prêt' }).getByRole('row', { name: /concerne plusieurs/ })).toBeVisible();
  // Un attribut dans son panneau : le type devient une liste créée au passage.
  await page.getByRole('button', { name: 'Libellé', exact: true }).click();
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  await panneau.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Renommer le nom technique…' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: /Nom technique/ }).fill('intitule');
  await page.getByRole('dialog').getByRole('button', { name: 'Voir ce qui change' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Renommer' }).click();
  await expect(page.getByRole('alertdialog')).toBeHidden();
  await expect(page).toHaveURL(/membre=intitule/);
  await expect(panneau.getByRole('heading', { name: 'Libellé' })).toBeVisible();
  await verifier(page, 'panneau');
  await panneau.getByRole('button', { name: 'Fermer le panneau' }).click();
  // Le retrait d'une contrainte, puis la suppression de l'objet.
  await page.getByRole('button', { name: /^Retirer : / }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click();
  await expect(page.getByText('« Fin » vient après « Début »', { exact: true })).toBeHidden();
  await page.getByRole('button', { name: /^Actions sur « Prêt »/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByRole('link', { name: 'Prêt', exact: true })).toHaveCount(0);
  await enregistre(page);
});

test('listes de valeurs : créée avec un attribut, complétée, libellé modifié ; supprimable seulement si rien ne s\'en sert', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets/reservations/Salle');
  await page.getByRole('button', { name: 'Ajouter un attribut…' }).click();
  const a = page.getByRole('form', { name: 'Nouvel attribut' });
  await a.getByRole('textbox', { name: /Nom de l'attribut/ }).fill('État');
  await choisir(page, a, 'Type', 'Nouvelle liste de valeurs…');
  await a.getByRole('textbox', { name: /Valeurs/ }).fill('Neuve\nÀ rénover');
  await a.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await page.getByRole('button', { name: 'État', exact: true }).click();
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  await panneau.getByRole('link', { name: 'Neuve, À rénover' }).click();
  await expect(panneau.getByRole('heading', { name: 'État' })).toBeVisible();
  await panneau.getByRole('button', { name: 'Ajouter une valeur…' }).click();
  await panneau.getByRole('textbox', { name: /^Libellé \(/ }).fill('Fermée');
  await panneau.getByRole('button', { name: 'Ajouter', exact: true }).click();
  const valeur = panneau.getByRole('textbox', { name: 'Libellé de la valeur FERMEE' });
  await valeur.fill('Fermée au public');
  await valeur.press('Enter');
  await expect.poll(async () => (await studio.api('/api/modele/element?sorte=enumeration&module=reservations&nom=Etat')).valeurs.map((v: any) => v.label)).toEqual(['Neuve', 'À rénover', 'Fermée au public']);
  await panneau.getByRole('link', { name: 'Ouvrir la fiche' }).click();
  await expect(page.getByRole('textbox', { name: 'Nom de la liste' })).toHaveValue('État');
  await page.getByRole('button', { name: /^Actions sur « État »/ }).click();
  await expect(page.getByRole('menuitem', { name: /Supprimer/ })).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await verifier(page, 'liste de valeurs');
});

test('relier un objet propose de le montrer à qui en a besoin', async ({ page, studio }) => {
  // Un objet neuf, que personne ne voit encore.
  await studio.ouvrir(page, '#/modele/objets/reservations');
  await page.getByRole('button', { name: 'Créer un objet' }).first().click();
  await page.getByRole('dialog').getByRole('textbox', { name: /^Nom/ }).fill('Bâtiment');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer l\'objet' }).click();
  await expect(page.getByRole('button', { name: 'Ajouter une relation', exact: true })).toBeVisible();
  await studio.ouvrir(page, '#/modele/objets/reservations/Salle');
  await expect(page.getByRole('table', { name: 'Relations de Salle' })).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter une relation', exact: true }).click();
  const f = page.getByRole('form', { name: 'Nouvelle relation' });
  await choisir(page, f, 'Objet à relier', 'Bâtiment');
  await expect(f.getByRole('checkbox', { name: /Laisser « Demandeur », .* consulter « Bâtiments »/ })).toBeChecked();
  await verifier(page, 'lecture de l\'objet relié');
  await f.getByRole('button', { name: 'Relier', exact: true }).click();
  await enregistre(page);
  const role = await studio.api('/api/modele/element?sorte=role&module=reservations&nom=demandeur');
  expect(role.definition.entities.Batiment).toBe('read');
});
