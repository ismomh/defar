// Annoter un schéma de la relecture : la note se pose sur un bloc ou un lien, accompagne la page du relecteur, et ne
// change rien au projet.
import { expect, test, verifier } from './outils';

test.use({ projet: 'gestion-salles', aPart: 'notes' });

const W = { module: 'reservations', fonctionnalite: 'reserver-salle' };

test('annoter le schéma d\'une proposition, puis celui du brouillon', async ({ page, studio }) => {
  const p = await studio.api('/api/propositions', { demande: 'Mettre une réservation en attente', perimetre: [{ module: 'reservations' }], operations: [
    { op: 'ajouterEtat', ...W, code: 'EN_ATTENTE', label: 'En attente', pourquoi: 'Réfléchir.' },
    { op: 'ajouterTransition', ...W, transition: { id: 'attendre', label: 'Mettre en attente', from: 'BROUILLON', to: 'EN_ATTENTE' }, pourquoi: 'Y passer.' },
  ] });
  await studio.ouvrir(page, `#/propositions/${p.id}`);
  await page.getByRole('button', { name: 'Tout garder' }).click();
  const effet = page.getByRole('region', { name: 'Effet' });
  await effet.getByRole('radio', { name: /^Schémas/ }).click();
  const notes = effet.getByRole('region', { name: 'Notes pour le relecteur' });
  await notes.getByRole('button', { name: 'Annoter le schéma' }).click();
  await notes.getByRole('button', { name: 'Ajouter la note' }).click();
  await expect(notes.getByRole('alert')).toContainText('Choisissez ce que vous annotez');
  // Choisi dans le dessin.
  await effet.locator('.react-flow__node', { hasText: 'En attente' }).click();
  await expect(notes.getByRole('button', { name: /Sur$/ })).toContainText('En attente');
  await notes.getByRole('textbox').fill('Faut-il une durée limite ?');
  await notes.getByRole('button', { name: 'Ajouter la note' }).click();
  await expect(notes.getByText('Faut-il une durée limite ?')).toBeVisible();
  await expect(effet.locator('.react-flow__node', { hasText: 'En attente' }).locator('.repere-note')).toHaveText('1');
  // Choisi dans la liste, sans le dessin.
  await notes.getByRole('button', { name: 'Annoter le schéma' }).click();
  await notes.getByRole('button', { name: /Sur$/ }).click();
  await page.getByRole('option', { name: /^Mettre en attente/ }).click();
  await notes.getByRole('textbox').fill('Le demandeur seul ?');
  await notes.getByRole('button', { name: 'Ajouter la note' }).click();
  await expect(effet.getByRole('radio', { name: 'Schémas (2 notes)' })).toBeVisible();
  await expect(effet.locator('.trait-nom .repere-note')).toHaveText('2');
  await verifier(page, 'notes');
  if (process.env.DEFAR_CAPTURES) { await notes.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/notes.png` }); }
  await notes.getByRole('button', { name: 'Retirer la note 1' }).click();
  await expect(notes.getByText('Faut-il une durée limite ?')).toHaveCount(0);
  const lue = await studio.api(`/api/propositions/${p.id}`);
  expect(lue.annotations.map((a: any) => [a.n, a.sur])).toEqual([[2, 'Mettre en attente']]);

  // Acceptée, elle ne s'annote plus ; le brouillon a ses propres notes.
  await studio.api(`/api/propositions/${p.id}/accepter`, { indices: [0, 1], brouillon: true, version: lue.version });
  await studio.ouvrir(page, '#/brouillon/revue');
  await effet.getByRole('radio', { name: /^Schémas/ }).click();
  await notes.getByRole('button', { name: 'Annoter le schéma' }).click();
  await notes.getByRole('button', { name: /Sur$/ }).click();
  await page.getByRole('option', { name: /^En attente/ }).click();
  await notes.getByRole('textbox').fill('Nouvel état');
  await notes.getByRole('button', { name: 'Ajouter la note' }).click();
  await expect(notes.getByText('Nouvel état')).toBeVisible();
  await verifier(page, 'notes du brouillon');
});
