// L'assistant, en page et à côté d'une fiche : discuter, proposer, répondre, arrêter. Moteur simulé, sans dépense.
import { expect, test, verifier } from './outils';

test.use({ aPart: 'assistant' });
test.describe.configure({ mode: 'serial' });

test('à côté d\'une fiche : l\'élément ouvert est la cible, et la page reste là', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/objets/reservations/Salle');
  await page.getByRole('button', { name: 'Actions sur « Salle »' }).click();
  await page.getByRole('menuitem', { name: /Demander à l'assistant/ }).click();
  const a = page.getByRole('complementary', { name: 'Assistant' });
  await expect(a.getByText('Ciblé sur Salle')).toBeVisible();
  const demande = a.getByRole('textbox');
  await expect(demande).toBeFocused();
  await a.getByRole('button', { name: 'Envoyer' }).click();
  await expect(a.getByRole('alert')).toContainText('Écrivez d\'abord votre demande');
  await demande.fill('Noter des observations sur la salle');
  await verifier(page, 'assistant à côté');
  await demande.press('Control+Enter');
  await expect(a.getByText('L\'assistant vous pose 1 question')).toBeVisible();
  await expect(demande).toHaveValue('');
  await expect(a.locator('.fil-demande')).toContainText('Ciblé sur Salle');
  await expect(page).toHaveURL(/#\/modele\/objets\/reservations\/Salle/);
  const envoyee = (await studio.api('/api/conversation')).conversation;
  expect(envoyee.element).toMatchObject({ sorte: 'entite', module: 'reservations', nom: 'Salle' });
  await page.keyboard.press('Escape');
  await expect(a).toHaveCount(0);
});

test('répondre d\'un clic : le choix part avec la question', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/assistant');
  const main = page.getByRole('main');
  const envoyer = main.getByRole('button', { name: 'Envoyer' });
  await expect(main.getByRole('radio', { name: 'Suite de la conversation' })).toBeChecked();
  await main.getByRole('radio', { name: /^Autre réponse/ }).check();
  await envoyer.click();
  await expect(main.getByRole('alert')).toContainText('Écrivez d\'abord votre réponse');
  await main.getByRole('radio', { name: 'Une consigne, lue par tous' }).check();
  await expect(main.getByText('Écrivez d\'abord votre réponse')).toHaveCount(0);
  await verifier(page, 'question à choix');
  await envoyer.click();
  await expect(main.locator('.fil-demande')).toContainText('Réponse : Une consigne, lue par tous');
  await expect(main.getByText('Terminé')).toBeVisible();
  // La question suivante repart sans choix.
  await expect(main.getByRole('radio', { name: 'Une consigne, lue par tous' })).not.toBeChecked();
});

test('deux variantes d\'écran : côte à côte, vues par la même personne', async ({ page, studio }) => {
  const F = { module: 'reservations' };
  const variante = async (attribut: string, label: string, parent: string) => (await studio.api('/api/propositions', { demande: label, perimetre: [F], operations: [
    { op: 'ajouterAttribut', ...F, entite: 'Reservation', attribut, definition: { type: 'text', label }, pourquoi: 'variante' },
    { op: 'ajouterComposant', ...F, fonctionnalite: 'reserver-salle', ecran: 'reservation-detail', parent, composant: { field: { bind: attribut } }, pourquoi: 'variante' },
  ] })).id as string;
  const [a, b] = [await variante('consigne', 'Consigne', '/content/1/tabs/content/0'), await variante('remarque', 'Remarque', '/content/1/tabs/content/0')];
  const base = { ...(await studio.api('/api/conversation')).conversation, questions: [{ question: 'Comment nommer ce champ ?', choix: [{ libelle: 'Une consigne', proposition: a }, { libelle: 'Une remarque', proposition: b }] }] };
  let recue: any = null;
  await page.route('**/api/conversation', async (r) => { if (r.request().method() === 'POST') recue = r.request().postDataJSON(); await r.fulfill({ json: { conversation: base } }); });
  await studio.ouvrir(page, '#/assistant');
  const main = page.getByRole('main');
  for (const [nom, champ] of [['Une consigne', 'Consigne'], ['Une remarque', 'Remarque']] as const) await expect(main.getByRole('region', { name: `Variante « ${nom} »` }).frameLocator('iframe').getByText(champ, { exact: true }).first()).toBeVisible();
  const [g, d] = [await main.getByRole('region', { name: /Une consigne/ }).boundingBox(), await main.getByRole('region', { name: /Une remarque/ }).boundingBox()];
  expect(Math.abs(g!.y - d!.y)).toBeLessThan(2);
  expect(d!.x).toBeGreaterThan(g!.x + g!.width - 1);
  for (const [largeur, schema] of [[1360, 'light'], [1024, 'dark'], [390, 'light']] as const) { await page.setViewportSize({ width: largeur, height: 860 }); await page.emulateMedia({ colorScheme: schema }); await verifier(page, `variantes, ${largeur} px`); if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/variantes-${largeur}.png`, fullPage: true }); }
  await main.getByRole('radio', { name: 'Une remarque' }).check();
  await main.getByRole('button', { name: 'Envoyer' }).click();
  await expect.poll(() => recue).toMatchObject({ suite: true, demande: `Comment nommer ce champ ?\nRéponse : Une remarque (je retiens la proposition ${b})` });
});

test('en page : la suite, le mode Discuter, la proposition à relire', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/assistant');
  const main = page.getByRole('main');
  // Une question attend sa réponse : « Suite » est choisie, et la réponse part avec elle.
  await expect(main.getByRole('radio', { name: 'Suite de la conversation' })).toBeChecked();
  await main.getByText('Ce qu\'a fait l\'assistant').click();
  await expect(main.locator('.activite li').first()).toBeVisible();
  for (const [largeur, schema] of [[1360, 'light'], [1024, 'dark'], [390, 'light']] as const) { await page.setViewportSize({ width: largeur, height: 860 }); await page.emulateMedia({ colorScheme: schema }); await verifier(page, `assistant, ${largeur} px`); }
  await main.getByRole('radio', { name: 'Discuter' }).click();
  await main.getByRole('radio', { name: 'Nouvelle demande' }).click();
  await main.getByRole('textbox').fill('Que contient le projet ?');
  await main.getByRole('button', { name: 'Envoyer' }).click();
  await expect(main.getByText('Mode Discuter : aucune proposition, rien n\'a été modifié.')).toBeVisible();
  await main.getByRole('radio', { name: 'Proposer' }).click();
  await main.getByRole('textbox').fill('Noter des observations');
  await main.getByRole('button', { name: 'Envoyer' }).click();
  await main.getByRole('link', { name: /Relire/ }).click();
  await expect(page).toHaveURL(/#\/propositions\/p\d+/);
  await expect(page.getByText('Proposée par l\'assistant')).toBeVisible();
});

test('au travail : on voit le temps passer, on peut l\'arrêter', async ({ page, studio }) => {
  const base = { ...(await studio.api('/api/conversation')).conversation, id: 'c99', debut: new Date().toISOString(), statut: 'en cours', demande: 'Refaire les écrans', reponse: null, erreur: null, questions: [], propositions: [], evenements: [], limites: { dureeMax: 900, coutMax: 3 } };
  let arretee = false;
  await page.route('**/api/conversation', async (r) => r.fulfill({ json: { conversation: arretee ? { ...base, statut: 'arrêtée', erreur: 'arrêtée à votre demande' } : base } }));
  await page.route('**/api/conversation/arreter', async (r) => { arretee = true; await r.fulfill({ json: { conversation: { ...base, statut: 'arrêtée', erreur: 'arrêtée à votre demande' } } }); });
  await studio.ouvrir(page, '#/assistant');
  const main = page.getByRole('main');
  await expect(main.getByRole('progressbar')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Envoyer' })).toHaveAttribute('aria-disabled', 'true');
  await verifier(page, 'assistant au travail');
  await main.getByRole('button', { name: 'Arrêter' }).click();
  await expect(main.getByText('Conversation arrêtée')).toBeVisible();
});
