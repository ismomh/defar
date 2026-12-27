import { expect, test, verifier } from './outils';

const FICHE = '#/modele/ecrans/reservations/reserver-salle/reservation-detail';
const LISTE = '#/modele/ecrans/reservations/reserver-salle/reservation-list';
const api = (nom: string) => `/api/modele/element?sorte=ecran&module=reservations&fonctionnalite=reserver-salle&nom=${nom}`;
const plan = (page: any) => page.getByRole('region', { name: 'Plan de l\'écran' });
const reglages = (page: any) => page.locator('.reglages');
const rendu = (page: any) => page.locator('.ecran-rendu').frameLocator('iframe.rendu');
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => { await zone.getByRole('button', { name: new RegExp(`${label}( \\(obligatoire\\))?$`) }).first().click(); await page.getByRole('option', { name: option }).first().click(); };
const noms = async (page: any) => plan(page).locator('.plan-ligne button > span:not(.sr)').allTextContents();

test('le parcours des écrans : un écran s\'ouvre à côté, un lien se crée', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/ecrans');
  const blocs = page.locator('.react-flow__node');
  await expect(blocs).toHaveCount((await studio.api('/api/modele/schema?vue=ecrans&module=reservations')).noeuds.length);
  await verifier(page, 'parcours des écrans');
  const bloc = (t: string) => page.locator('.react-flow__node', { has: page.locator('.bloc-titre', { hasText: new RegExp(`^${t}$`) }) });
  await bloc('Types de salle').click();
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  await expect(panneau.getByRole('heading', { name: 'Types de salle' })).toBeVisible();
  await panneau.getByRole('button', { name: 'Relier à un autre écran…' }).click();
  const d = page.getByRole('dialog', { name: 'Relier deux écrans' });
  await choisir(page, d, 'Écran à ouvrir', /^Salles/);
  await d.getByRole('textbox', { name: 'Texte du bouton' }).fill('Voir les salles');
  await verifier(page, 'relier deux écrans');
  await d.getByRole('button', { name: 'Relier', exact: true }).click();
  await expect(page.getByText(/Enregistré dans le brouillon/)).toBeVisible();
  await expect.poll(async () => (await studio.api('/api/modele/schema?vue=ecrans&module=reservations')).liens.some((l: any) => l.source.endsWith('type-salle-list') && l.cible.endsWith('salle-list'))).toBe(true);
});

test('choisir dans le rendu ou dans le plan, régler, déplacer, retirer', async ({ page, studio }) => {
  await studio.ouvrir(page, FICHE);
  await expect(rendu(page).getByText('Atelier budget').or(rendu(page).locator('[value="Atelier budget"]')).first()).toBeVisible();
  // Un clic dans le rendu choisit la ligne du plan.
  await rendu(page).locator('[data-noeud]').filter({ hasText: /^Salle/ }).last().click();
  await expect(plan(page).locator('[aria-current="true"]')).toContainText('Salle');
  await expect(reglages(page).getByRole('heading', { name: '« Salle »' })).toBeVisible();
  // Et l'inverse : un bloc du second onglet ouvre son volet dans le rendu.
  await plan(page).getByRole('button', { name: /Commentaire/ }).click();
  await expect(rendu(page).locator('.est-noeud-choisi')).toBeVisible();
  await verifier(page, 'écran et plan');
  await reglages(page).getByRole('textbox', { name: 'Libellé' }).fill('Remarque');
  await reglages(page).getByRole('textbox', { name: 'Libellé' }).press('Enter');
  await expect(rendu(page).getByText('Remarque')).toBeVisible();
  await choisir(page, reglages(page), 'Affiché', /Capacité de la salle/);
  await expect(reglages(page).getByRole('button', { name: /Toujours Affiché$/ })).toHaveCount(0);
  await reglages(page).getByRole('combobox', { name: /Réserver à un rôle/ }).click();
  await page.getByRole('option').first().click();
  await expect.poll(async () => JSON.stringify((await studio.api(api('reservation-detail'))).composants)).toMatch(/Remarque/);
  // Alt et les flèches : la ligne garde le focus.
  const avant = await noms(page);
  const i = avant.indexOf('Objet');
  await plan(page).getByRole('button', { name: /Objet/ }).focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect.poll(() => noms(page).then((n: string[]) => n.indexOf('Objet'))).toBeGreaterThan(i);
  await expect(plan(page).locator('button:focus')).toContainText('Objet');
  // À la souris : déposer sur le haut d'une ligne la place avant elle.
  const ligne = (t: string) => plan(page).locator('.plan-ligne', { has: page.locator('span', { hasText: new RegExp(`^${t}$`) }) });
  await ligne('Demandeur').dragTo(ligne('Salle'), { targetPosition: { x: 60, y: 4 } });
  await expect.poll(async () => { const n = await noms(page); return n.indexOf('Demandeur') < n.indexOf('Salle'); }).toBe(true);
  // Retirer demande de confirmer, puis s'annule au même endroit.
  await plan(page).getByRole('button', { name: /Remarque/ }).click();
  await reglages(page).getByRole('button', { name: 'Retirer…' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Retirer', exact: true }).click();
  await expect(plan(page).getByRole('button', { name: /Remarque/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Annuler', exact: true }).first().click();
  await expect(plan(page).getByRole('button', { name: /Remarque/ })).toHaveCount(1);
});

test('ajouter une section, un onglet, un champ, un bouton', async ({ page, studio }) => {
  await studio.ouvrir(page, FICHE);
  const d = page.getByRole('dialog', { name: 'Ajouter à l\'écran' });
  await plan(page).getByRole('button', { name: 'Ajouter…' }).click();
  await choisir(page, d, 'Ajouter', 'Une section');
  await d.getByRole('textbox', { name: /Titre de la section/ }).fill('Suivi');
  await d.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(plan(page).locator('[aria-current="true"]')).toContainText('Suivi');
  await plan(page).getByRole('button', { name: 'Ajouter à l\'écran' }).click();
  await choisir(page, d, 'Champ de l\'objet', 'Statut');
  await verifier(page, 'ajouter à l\'écran');
  await d.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(plan(page).locator('[aria-current="true"]')).toContainText('Statut');
  await plan(page).getByRole('button', { name: /Général/ }).click();
  await plan(page).getByRole('button', { name: 'Ajouter…' }).click();
  await choisir(page, d, 'Ajouter', 'Un onglet');
  await d.getByRole('textbox', { name: /Nom de l'onglet/ }).fill('Pièces');
  await d.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(plan(page).getByRole('button', { name: /Pièces/ })).toBeVisible();
  await plan(page).getByRole('button', { name: 'Ajouter…' }).click();
  await choisir(page, d, 'Ajouter', 'Les délais par étape');
  await d.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText(/Enregistré dans le brouillon/)).toBeVisible();
});

test('une liste : ses colonnes, ses filtres, ses vues et son ouverture', async ({ page, studio }) => {
  await studio.ouvrir(page, LISTE);
  await plan(page).getByRole('button', { name: /Tableau/ }).click();
  const r = reglages(page);
  await r.getByRole('button', { name: 'Monter la colonne Salle' }).click();
  await expect(r.locator('.reglage-liste').first().locator('li').first()).toContainText('Salle');
  await r.getByRole('button', { name: 'Retirer la colonne Fin' }).click();
  await expect(r.getByRole('button', { name: 'Retirer la colonne Fin' })).toHaveCount(0);
  await choisir(page, r, 'Ajouter une colonne', 'Demandeur');
  await expect(r.getByRole('button', { name: 'Retirer la colonne Demandeur' })).toBeVisible();
  await r.getByRole('button', { name: 'Ajouter une vue' }).click();
  await r.getByRole('textbox', { name: /Nom de l'onglet/ }).last().fill('Les miennes');
  await r.getByRole('button', { name: /Elle montre \(obligatoire\)/ }).click();
  await page.getByRole('option').first().click();
  await r.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(r.getByText('Les miennes').first()).toBeVisible();
  await expect(rendu(page).getByText('Les miennes')).toBeVisible();
  await choisir(page, r, 'Une ligne s\'ouvre', /page/i);
  await expect.poll(async () => JSON.stringify((await studio.api(api('reservation-list'))).composants)).toMatch(/"open":"page"/);
  await verifier(page, 'vues d\'une liste');
});

test('titre, description, en-tête, personne, historique, puis suppression', async ({ page, studio }) => {
  await studio.ouvrir(page, `${FICHE}?persona=moussa`);
  await expect(page.locator('.ecran-rendu').getByRole('button', { name: /Vu par$/ })).toBeVisible();
  await choisir(page, page.locator('.ecran-rendu'), 'Vu par', /gestionnaire/i);
  await expect(page).toHaveURL(/persona=(?!moussa)/);
  await page.getByRole('textbox', { name: 'Titre de l\'écran' }).fill('Fiche de réservation');
  await page.getByRole('textbox', { name: 'Titre de l\'écran' }).press('Enter');
  await expect(page.getByRole('navigation').or(page.locator('.liste')).getByText('Fiche de réservation').first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Description' }).fill('Demander une salle et suivre la demande.');
  await page.getByRole('textbox', { name: 'Description' }).blur();
  await expect.poll(async () => (await studio.api(api('reservation-detail'))).description).toBe('Demander une salle et suivre la demande.');
  await page.getByText('En-tête de la fiche').click();
  await page.locator('details', { hasText: 'En-tête de la fiche' }).locator('.choix > button, button[aria-haspopup="listbox"]').first().click();
  await page.getByRole('option').nth(1).click();
  await expect.poll(async () => (await studio.api(api('reservation-detail'))).enTete.actuel).toBeTruthy();
  await page.getByText('Historique d\'un enregistrement').click();
  await expect(page.getByRole('button', { name: /À la fin du scénario$/ })).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.ecran-rendu ol li').first()).toBeVisible();
  await verifier(page, 'historique');
  // Supprimer dit d'abord ce qui s'en sert.
  await page.goto(page.url().replace(/#.*/, '#/modele/ecrans/reservations/gerer-salles/type-salle-list'));
  await page.getByRole('button', { name: /^Actions sur/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /^Supprimer/ }).click();
  await expect(page).toHaveURL(/#\/modele\/ecrans(\/reservations)?$/);
  await expect(page.locator('.liste, .react-flow').getByText('Types de salle')).toHaveCount(0);
  // Le menu cite encore l'écran retiré : le modèle est en défaut, les autres écrans se montrent sans données.
  await page.goto(page.url().replace(/#.*/, FICHE));
  await expect(page.getByText('Pas d\'aperçu avec le jeu d\'essai')).toBeVisible();
  await expect(rendu(page).getByText('Objet').first()).toBeVisible();
});

test('les maquettes à montrer', async ({ page, studio }) => {
  await studio.ouvrir(page, LISTE);
  await page.getByRole('button', { name: 'Maquettes à montrer' }).click();
  await expect(page.getByRole('link', { name: 'Ouvrir les maquettes' })).toHaveAttribute('href', /\/m\//, { timeout: 20000 });
});
