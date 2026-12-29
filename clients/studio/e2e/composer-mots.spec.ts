// Les mots nouveaux d'une règle (docs/conception-regles-avancees.md, section 6), à la souris : regarder les autres
// fiches, jours ouvrés sans les jours fériés, sans doublon.
import { join } from 'node:path';
import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-regles', aPart: 'mots' });
test.describe.configure({ mode: 'serial' });
const capture = async (page: any, nom: string) => { if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: join(process.env.DEFAR_CAPTURES, `mots-${nom}.png`), fullPage: true }); };
const choisir = async (page: any, texte: string | RegExp) => { const d = page.getByRole('dialog').last(); await d.getByRole('button', { name: texte }).first().click(); await expect(d).toBeHidden(); };
const essai = (page: any) => page.getByRole('complementary', { name: 'Essai' });

test('« ce véhicule est-il déjà pris ? » se compose sans code, et l\'essai le montre', async ({ page, studio }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await studio.ouvrir(page, '#/modele/regles/vehicules/reserver-vehicule');
  await page.getByRole('button', { name: /Créer une règle/ }).first().click();
  const d = page.getByRole('dialog', { name: 'Créer une règle' });
  await d.getByRole('textbox', { name: /^Nom de la règle/ }).fill('Véhicule déjà pris');
  await d.getByRole('button', { name: /Objet sur lequel elle porte/ }).click();
  await page.getByRole('option', { name: 'Réservation', exact: true }).click();
  await d.getByRole('button', { name: /Ce qu'elle dit/ }).click();
  await page.getByRole('option', { name: /Plusieurs lignes/ }).click();
  await d.getByRole('button', { name: 'Créer et composer' }).click();
  await expect(page).toHaveURL(/vue=composer/);

  await page.getByRole('button', { name: 'Une ligne', exact: true }).click();
  await choisir(page, 'Le nombre d\'autres réservations');
  await expect(page.getByText('Ce n\'est pas la fiche jugée elle-même')).toBeVisible();
  const mesure = page.locator('.mots.est-autres');
  await mesure.getByRole('button', { name: 'Écrire' }).click();
  const ligne = mesure.getByRole('textbox', { name: 'Écrire une ligne' });
  await ligne.fill('Véhicule est le même');
  await ligne.press('Enter');
  await expect(mesure.getByRole('button', { name: /Véhicule de la fiche jugée/ })).toBeVisible();
  await mesure.getByRole('button', { name: 'Une ligne', exact: true }).click();
  await choisir(page, /^Premier jour/);
  await mesure.getByRole('combobox', { name: 'Comparaison' }).last().selectOption('<=');
  await mesure.getByRole('button', { name: /^Valeur comparée : Choisir/ }).click();
  await choisir(page, 'Dernier jour de la fiche jugée');
  // La comparaison du nombre lui-même : supérieur à zéro.
  await page.getByRole('combobox', { name: 'Comparaison' }).last().selectOption('>');
  await page.getByRole('button', { name: /^Valeur comparée : Choisir/ }).click();
  await choisir(page, /^Une valeur fixe/);
  await expect(essai(page).getByText(/nombre de « Réservations » où/)).toBeVisible();
  await verifier(page, 'mots');
  await capture(page, 'autres');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect.poll(async () => (await studio.api('/api/modele/element?sorte=regle&module=vehicules&fonctionnalite=reserver-vehicule&nom=vehiculeDejaPris')).definition?.expr).toEqual(
    { '>': [{ measure: ['count', 'Reservation', { and: [{ '!=': [{ var: 'id' }, { self: 'id' }] }, { '==': [{ var: 'vehicule' }, { self: 'vehicule' }] }, { '<=': [{ var: 'debut' }, { self: 'fin' }] }] }] }, 0] });
});

test('jours ouvrés sans les jours fériés, et aucun doublon dans les lignes', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets/vehicules/Reservation?vue=composer&calcul=joursOuvres');
  await expect(page.getByText('jours ouvrés', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Compter aussi les jours fériés' }).click();
  await page.getByRole('button', { name: 'Sans les jours fériés…' }).click();
  await choisir(page, /« Jour » des jours fériés/);
  await expect(page.getByRole('button', { name: /^Jours fériés : Jour des jours fériés/ })).toBeVisible();
  await verifier(page, 'mots');
  await capture(page, 'feries');

  await studio.ouvrir(page, '#/modele/regles/vehicules/reserver-vehicule/passagersDistincts?vue=composer');
  await expect(page.getByRole('region', { name: 'La règle' }).getByText('Aucun doublon dans')).toBeVisible();
  await expect(page.getByRole('region', { name: 'La règle' }).getByText('sans tenir compte des majuscules ni des accents')).toBeVisible();
  await page.getByRole('combobox', { name: 'Ajouter une ligne sans doublon' }).selectOption({ label: 'Nom des Passagers' });
  await expect(page.getByRole('region', { name: 'La règle' }).getByText('Aucun doublon dans')).toHaveCount(2);
  await page.getByRole('button', { name: 'Annuler le dernier geste' }).click();

  for (const r of ['vehiculeLibre', 'joursDuMois', 'anneeProche', 'reservationsDuMois']) {
    await studio.ouvrir(page, `#/modele/regles/vehicules/reserver-vehicule/${r}?vue=composer`);
    await expect(essai(page).getByRole('list', { name: 'Enregistrements du jeu d\'essai' })).toBeVisible();
    await expect(page.getByText(/écrit(e)? autrement/i)).toHaveCount(0);
    await verifier(page, 'mots');
    await capture(page, r);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await studio.ouvrir(page, '#/modele/regles/vehicules/reserver-vehicule/joursDuMois?vue=composer');
  await expect(page.locator('.mots.est-autres')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await capture(page, 'telephone');
});
