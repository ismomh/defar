// Application d'office et annulation : appliquer sans relire une à une, savoir ce qui attend et pourquoi, annuler. Moteur simulé.
import { expect, test, verifier, type Studio } from './outils';

test.use({ aPart: 'office' });
test.describe.configure({ mode: 'serial' });

const M = { module: 'reservations' };
const proposer = async (studio: Studio, demande: string, operation: object) => (await studio.api('/api/propositions', { demande, perimetre: [M], operations: [{ ...M, pourquoi: 'essai', ...operation }] })).id as string;
const capturer = async (page: any, nom: string) => { if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/office-${nom}.png` }); };

test('ajouter les simples : ce qui est sans risque part, le reste attend une réponse', async ({ page, studio }) => {
  await proposer(studio, 'Ajouter l\'étage d\'une salle', { op: 'ajouterAttribut', entite: 'Salle', attribut: 'etage', definition: { type: 'integer', label: 'Étage' } });
  await proposer(studio, 'Le demandeur gère les salles', { op: 'accorderFonctionnalite', role: 'demandeur', fonctionnalite: 'gerer-salles' });
  await proposer(studio, 'Noter une consigne d\'accès', { op: 'ajouterAttribut', entite: 'Salle', attribut: 'consigne', definition: { type: 'text', label: 'Consigne d\'accès', maxLength: 200 } });
  await studio.ouvrir(page, '#/propositions');
  await capturer(page, 'liste-avant');
  // Un droit accordé reste une question : la page ne l'offre pas d'un clic.
  await expect(page.getByRole('article', { name: 'Le demandeur gère les salles' })).toContainText('pour vous');
  await page.getByRole('button', { name: 'Ajouter les 2 simples au brouillon' }).click();
  await expect(page.getByText('2 propositions appliquées au brouillon')).toBeVisible();
  await expect(page.getByRole('region', { name: 'À décider' }).getByRole('article')).toHaveCount(1);
  await verifier(page, 'propositions après application');
  await capturer(page, 'liste');
});

test('annuler la première : la seconde reste', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/brouillon');
  const etape = page.getByRole('article', { name: 'Étape 1' });
  await expect(etape).toContainText('Appliquée d\'office');
  await capturer(page, 'brouillon');
  await etape.getByRole('button', { name: /^Annuler/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Annuler la proposition' }).click();
  await expect(page.getByText('Proposition annulée')).toBeVisible();
  await expect(page.getByRole('article', { name: 'Étape 3' })).toContainText('Annulation de');
  await expect(etape).toContainText('annulée par l\'étape 3');
  await verifier(page, 'brouillon après annulation');
  await capturer(page, 'brouillon-annule');
  const { attributes } = (await studio.api('/api/modele/element?sorte=entite&module=reservations&nom=Salle')).definition;
  expect([attributes.etage, attributes.consigne?.label]).toEqual([undefined, 'Consigne d\'accès']);
});

test('l\'assistant, autorisé : sa proposition est déjà au brouillon, et la case reste cochée', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/assistant');
  const main = page.getByRole('main');
  const boite = main.getByRole('checkbox', { name: /Appliquer d'office/ });
  await expect(boite).not.toBeChecked();
  await main.getByText('Appliquer d\'office au brouillon').click();
  await expect(boite).toBeChecked();
  await main.getByRole('textbox').fill('Noter des observations');
  await verifier(page, 'case de l\'assistant');
  await capturer(page, 'assistant');
  await main.getByRole('button', { name: 'Envoyer' }).click();
  await expect(main.getByText('appliquée au brouillon', { exact: true })).toBeVisible();
  await page.reload();
  await expect(boite).toBeChecked();
  // Une ligne supposée s'applique, et le brouillon rappelle de la vérifier.
  await studio.ouvrir(page, '#/brouillon');
  await expect(page.getByText(/ligne supposée/)).toBeVisible();
});

test('un rôle neuf réuni dans un rôle existant : la question nomme ce rôle et les personnes qui le portent', async ({ page, studio }) => {
  const { id } = await studio.api('/api/propositions', {
    demande: 'Un consultant voit les salles', perimetre: [M, { ...M, role: 'consultant' }, { application: true }],
    operations: [
      { op: 'ajouterRole', ...M, role: 'consultant', label: 'Consultant', entites: { Salle: 'read' }, pourquoi: 'essai' },
      { op: 'exporter', ...M, genre: 'role', element: 'consultant', pourquoi: 'essai' },
      { op: 'modifierRoleApplication', role: 'directeur', inclure: ['reservations:consultant'], pourquoi: 'essai' },
    ],
  });
  await studio.ouvrir(page, `#/propositions/${id}`);
  const question = page.getByRole('article', { name: '« Directeur » réunit aussi le rôle « Consultant »' });
  await expect(question).toContainText('est-ce voulu ?');
  await expect(question).toContainText('Ce rôle est porté par Ibrahima Sow dans le jeu d\'essai.');
  await expect(question).toContainText('Effet sur le jeu d\'essai.');
  await question.scrollIntoViewIfNeeded();
  await verifier(page, 'question du rôle');
  await capturer(page, 'role-existant');
});
