// Un circuit confie sa décision au responsable de la personne qui demande : la règle se crée avec le choix.
import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-documents', aPart: 'responsable' });
const FICHE = '/api/modele/element?sorte=cycle&module=materiel&fonctionnalite=demander-sortie&nom=workflow';

test('« Responsable hiérarchique : Demandeur » se choisit sans écrire de règle', async ({ page, studio }) => {
  const avant = (await studio.api(FICHE)).definition.approvals;
  const circuit = Object.keys(avant)[0]!;
  await studio.ouvrir(page, `#/modele/cycles/materiel/demander-sortie/workflow?circuit=${circuit}&etape=0`);
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  await panneau.getByRole('button', { name: /Qui approuve$/ }).click();
  await page.getByRole('option', { name: /Responsable hiérarchique : Demandeur/ }).click();
  await expect(panneau.getByRole('button', { name: /^Responsable hiérarchique : Demandeur.*Qui approuve$/ })).toBeVisible();
  await verifier(page, 'responsable');
  const f = await studio.api(FICHE);
  const regle = f.definition.approvals[circuit].steps[0].approver.rule;
  expect(f.reglesModule.find((r: any) => r.nom === regle)).toMatchObject({ label: 'Responsable hiérarchique : Demandeur', usage: 'approver' });
  // Une seule règle, même si on le choisit encore ailleurs.
  expect(f.responsables.find((r: any) => r.label.endsWith('Demandeur')).existante).toBe(regle);
  expect((await studio.api('/api/anomalies')).anomalies.filter((a: any) => a.gravite === 'erreur')).toEqual([]);
});
