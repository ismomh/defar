// « Générer… » depuis un objet et modèles de cycle de vie (docs/conception-generer-depuis-un-objet.md, maquette UX-GO).
import { expect, test, verifier } from './outils';

test.use({ projet: 'gestion-salles', aPart: 'generer' });
const capture = async (page: any, nom: string, fullPage = false) => { if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/generer-${nom}.png`, fullPage }); };

test('d\'un objet seul à une application à essayer, puis tout annuler', async ({ page, studio }) => {
  test.setTimeout(90_000);
  const { empreinteElement } = await studio.api('/api/modele/element?sorte=module&module=reservations');
  const r = await studio.api('/api/saisies', { empreinteElement, operation: { op: 'ajouterEntite', module: 'reservations', entite: 'DemandeMateriel', definition: { label: { singular: 'Demande de matériel', plural: 'Demandes de matériel' }, display: 'libelle', attributes: { libelle: { type: 'text', label: 'Libellé', required: true }, quantite: { type: 'integer', label: 'Quantité' } } } }, element: { sorte: 'module', module: 'reservations' } });
  expect(r.erreur ?? r.message).toBeUndefined();
  await studio.ouvrir(page, '#/modele/objets/reservations/DemandeMateriel');
  await expect(page.getByText('Cet objet n\'a encore ni écran, ni cycle de vie')).toBeVisible();
  await verifier(page, 'invitation');
  await capture(page, 'fiche');
  await page.getByRole('link', { name: 'Générer…' }).last().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Générer pour « Demande de matériel »' })).toBeVisible();
  // Un modèle est proposé ; en prendre un autre change le schéma, les rôles et les phrases.
  await page.getByRole('radio', { name: /^Validation à deux niveaux/ }).check();
  await expect(page.getByRole('table', { name: 'Boutons du cycle' })).toContainText(', puis ');
  await verifier(page, 'générer : cycle');
  await capture(page, 'cycle');
  await page.getByRole('radiogroup', { name: 'Aperçu' }).getByRole('radio', { name: 'Fiche' }).click();
  await expect(page.frameLocator('.creation-rendu iframe').getByText('Quantité').first()).toBeVisible();
  // Un titre vide se dit à sa place et empêche d'écrire.
  const titre = page.getByRole('textbox', { name: 'Titre de l\'écran « Liste »' });
  await titre.fill('');
  await titre.fill('Matériel demandé');
  await expect(page.locator('.creation-pied')).toContainText('1 cycle de vie');
  await verifier(page, 'générer : écran');
  await capture(page, 'ecran');
  // L'icône du menu se choisit dans la même fenêtre que partout.
  await page.getByRole('button', { name: /^Icône : / }).click();
  const icones = page.getByRole('dialog', { name: /^Icône de/ });
  await icones.getByRole('searchbox').fill('camion');
  await icones.getByRole('button', { name: 'Livraison', exact: true }).dblclick();
  await expect(page.getByRole('button', { name: /^Icône : Livraison/ })).toBeVisible();
  await page.getByRole('button', { name: 'Générer', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: '« Demande de matériel » est prêt à essayer' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.generer-fait')).toContainText('Matériel demandé');
  await verifier(page, 'générer : fait');
  await capture(page, 'fait');
  expect((await studio.api('/api/anomalies')).erreurs).toBe(0);
  expect(JSON.stringify((await studio.api('/api/modele/element?sorte=application')).icones)).toContain('truck-delivery');
  await page.getByRole('button', { name: 'Tout annuler' }).click();
  await expect(page.getByRole('button', { name: 'Générer', exact: true })).toBeVisible({ timeout: 20_000 });
  const f = (await studio.api('/api/modele/index')).modules.find((m: any) => m.nom === 'reservations');
  expect(JSON.stringify(f)).not.toContain('Matériel demandé');
  // Sans rien cocher de plus : un cycle seul, sans écran.
  await page.goto(page.url().replace(/#.*/, '#/modele/objets/reservations?generer=DemandeMateriel&modele=traitement&sans=ecrans'));
  await expect(page.locator('.creation-pied')).toContainText('Sera créé : 1 cycle de vie');
});

test('garder un cycle comme modèle, puis s\'en servir', async ({ page, studio }) => {
  test.setTimeout(90_000);
  await studio.ouvrir(page, '#/modele/cycles?vue=modeles');
  await expect(page.getByRole('region', { name: 'Organisation' }).getByRole('listitem')).toHaveCount(4);
  await verifier(page, 'modèles');
  await capture(page, 'modeles', true);
  await page.getByRole('radiogroup', { name: 'Présentation' }).getByRole('radio', { name: 'Schéma' }).click();
  await page.getByRole('button', { name: /^Actions/ }).first().click();
  await page.getByRole('menuitem', { name: 'Garder ce cycle comme modèle…' }).click();
  const d = page.getByRole('dialog', { name: 'Garder ce cycle comme modèle' });
  await d.getByRole('textbox', { name: /^Nom du modèle/ }).fill('Réservation à valider');
  await verifier(page, 'garder');
  await capture(page, 'garder');
  await d.getByRole('button', { name: 'Garder comme modèle' }).click();
  const projet = page.getByRole('region', { name: 'Ce projet' });
  await expect(projet.getByRole('heading', { name: 'Réservation à valider' })).toBeVisible({ timeout: 20_000 });
  await projet.getByRole('button', { name: 'Utiliser…' }).click();
  const u = page.getByRole('dialog', { name: /^Utiliser/ });
  await u.getByRole('button', { name: /Objet qui suivra ce cycle/ }).click();
  await page.getByRole('option', { name: /^Salle/ }).first().click();
  await u.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('radio', { name: /^Réservation à valider/ })).toBeChecked();
  await expect(page.locator('.creation-pied')).toContainText('1 cycle de vie');
  // Le modèle retiré, rien d'autre ne change.
  await page.goto(page.url().replace(/#.*/, '#/modele/cycles?vue=modeles'));
  await page.getByRole('button', { name: 'Actions : Réservation à valider' }).or(projet.getByRole('button', { name: /^Actions/ })).first().click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /^Supprimer/ }).click();
  await expect(projet.getByRole('heading', { name: 'Réservation à valider' })).toHaveCount(0);
});

test('le formulaire d\'un nouveau cycle propose les modèles ; sur un petit écran, tout tient', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/cycles');
  await page.getByRole('button', { name: /^Actions/ }).first().click();
  await page.getByRole('menuitem', { name: 'Nouveau cycle de vie…' }).click();
  const d = page.getByRole('dialog', { name: 'Nouveau cycle de vie' });
  await d.getByRole('button', { name: /Objet qui suit ce cycle/ }).click();
  await page.getByRole('option', { name: /^Salle/ }).first().click();
  await d.getByRole('link', { name: 'Validation simple' }).click();
  await expect(page.getByRole('radio', { name: /^Validation simple/ })).toBeChecked();
  await page.setViewportSize({ width: 390, height: 844 });
  await verifier(page, 'générer : petit écran');
  await capture(page, 'petit');
});
