import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats' });
const CYCLE = '#/modele/cycles/achats/demander-achat/workflow';
const FICHE = '/api/modele/element?sorte=cycle&module=achats&fonctionnalite=demander-achat&nom=workflow';
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => { await zone.getByRole('button', { name: new RegExp(`${label}( \\(obligatoire\\))?$`) }).click(); await page.getByRole('option', { name: option }).first().click(); };
const panneauDe = (page: any) => page.getByRole('complementary', { name: 'Détail' });

test('par le schéma : ajouter un état, tirer une transition, régler qui et quand', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/cycles');
  await expect(page).toHaveURL(new RegExp('cycles/achats/demander-achat/workflow'));
  await expect(page.locator('.react-flow__node')).toHaveCount(8);
  await page.getByRole('button', { name: 'Ajouter un état' }).click();
  const f = page.getByRole('dialog');
  await f.getByRole('textbox', { name: /Nom de l'état/ }).fill('En attente de budget');
  await f.getByRole('button', { name: 'Ajouter l\'état' }).click();
  await expect(page.locator('.react-flow__node')).toHaveCount(9);
  await expect(page.getByText(/Enregistré dans le brouillon/)).toBeVisible();
  // Tirer un lien d'un état à l'autre.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const bloc = (t: string) => page.locator('.react-flow__node', { has: page.locator('.bloc-titre', { hasText: new RegExp(`^${t}$`) }) });
  const [a, b] = [await bloc('Soumise').locator('.react-flow__handle.source').boundingBox(), await bloc('En attente de budget').locator('.react-flow__handle.target').boundingBox()];
  await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2);
  await page.mouse.down();
  await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2, { steps: 12 });
  await page.mouse.up();
  const relier = page.getByRole('dialog', { name: 'Relier deux états' });
  await expect(relier).toContainText('De Soumise à En attente de budget');
  await relier.getByRole('textbox', { name: /Nom du bouton/ }).fill('Mettre en attente');
  await verifier(page, 'relier');
  await relier.getByRole('combobox', { name: /Ajouter un rôle/ }).click();
  await page.getByRole('option', { name: 'Directeur' }).click();
  await relier.getByRole('button', { name: 'Ajouter la transition' }).click();
  const panneau = panneauDe(page);
  await expect(panneau.getByRole('heading', { name: 'Mettre en attente' })).toBeVisible();
  // « Quand » se règle dans le panneau, à côté du dessin.
  await choisir(page, panneau, 'Condition', /soum/i);
  await expect.poll(async () => (await studio.api(FICHE)).definition.transitions.find((t: any) => t.id === 'mettre-en-attente')).toMatchObject({ from: 'SOUMISE', to: 'EN_ATTENTE_DE_BUDGET', roles: ['directeur'], when: { rule: 'soumissible' } });
  // Un lien lâché dans le vide : un état et la transition qui y mène, d'un seul formulaire.
  await panneau.getByRole('button', { name: 'Fermer le panneau' }).click();
  await page.waitForTimeout(400);
  const c = await bloc('En attente de budget').locator('.react-flow__handle.source').boundingBox();
  const toile = await page.locator('.schema').boundingBox();
  await page.mouse.move(c!.x + c!.width / 2, c!.y + c!.height / 2);
  await page.mouse.down();
  await page.mouse.move(toile!.x + toile!.width - 90, toile!.y + 120, { steps: 12 });
  await page.mouse.up();
  const suivant = page.getByRole('dialog', { name: 'Après « En attente de budget »' });
  await suivant.getByRole('textbox', { name: /Nom de l'état/ }).fill('Abandonnée');
  await suivant.getByRole('textbox', { name: /Bouton qui y mène/ }).fill('Abandonner');
  await suivant.getByRole('button', { name: 'Ajouter et relier' }).click();
  await expect(panneau.getByRole('heading', { name: 'Abandonnée' })).toBeVisible();
  await expect(panneau.getByRole('link', { name: 'Abandonner' })).toBeVisible();
});

test('une liste se referme sur un choix, même quand l\'affichage tarde', async ({ page, studio }) => {
  await studio.ouvrir(page, CYCLE);
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.getByRole('button', { name: 'Ajouter une transition', exact: true }).click();
  const d = page.getByRole('dialog');
  // Un poste lent : le choix met plus d'une demi-seconde à s'afficher.
  await page.evaluate(() => { for (const t of ['pointerup', 'click']) addEventListener(t, (e) => { if ((e.target as Element).closest('[role="option"]')) { const fin = performance.now() + 700; while (performance.now() < fin); } }, true); });
  await d.getByRole('combobox', { name: /Ajouter un rôle/ }).click();
  await page.getByRole('option', { name: 'Directeur' }).click();
  await expect(d.getByRole('row', { name: 'Directeur' })).toBeVisible();
  await expect(page.getByRole('listbox')).toHaveCount(0);
});

test('le bouton d\'un formulaire ne bouge pas quand on quitte l\'ajout d\'un rôle', async ({ page, studio }) => {
  await studio.ouvrir(page, CYCLE);
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.getByRole('button', { name: 'Ajouter une transition', exact: true }).click();
  const d = page.getByRole('dialog');
  // La liste ouverte cache le reste aux lecteurs d'écran : on désigne par le document.
  const [ajout, bouton, nom] = [page.locator('.etiquettes-ajout input'), page.locator('.formulaire button[type="submit"]'), page.locator('.formulaire input').first()];
  // Selon la police du poste, l'étiquette et le champ tiennent ou non sur une ligne : toutes les largeurs sont essayées.
  await ajout.click();
  await page.getByRole('option', { name: 'Directeur' }).click();
  for (const largeur of [240, 270, 300, 330, 360]) {
    await d.locator('.etiquettes').evaluate((e, l) => { (e as HTMLElement).style.width = `${l}px`; }, largeur);
    await ajout.focus();
    const avant = await bouton.boundingBox();
    await nom.focus();
    expect(await bouton.boundingBox(), `${largeur} px`).toEqual(avant);
  }
});

test('par la liste : état et transition réglés, supprimés, cycle modifié', async ({ page, studio }) => {
  await studio.ouvrir(page, CYCLE);
  await page.getByRole('radio', { name: 'Liste' }).click();
  const panneau = panneauDe(page);
  await page.getByRole('table', { name: /^États/ }).getByRole('button', { name: 'Commandée', exact: true }).click();
  await panneau.getByRole('textbox', { name: 'Nom', exact: true }).fill('Commande passée');
  await panneau.getByRole('textbox', { name: 'Nom', exact: true }).press('Enter');
  await panneau.locator('.interrupteur').nth(1).click();
  await expect.poll(async () => { const f = await studio.api(FICHE); return [f.etats.find((e: any) => e.code === 'COMMANDEE').label, f.definition.editableStates.includes('COMMANDEE')]; }).toEqual(['Commande passée', true]);
  // Une transition écrite depuis la liste, réglée puis supprimée.
  await panneau.getByRole('button', { name: 'Fermer le panneau' }).click();
  await page.getByRole('button', { name: 'Ajouter une transition…' }).click();
  const d = page.getByRole('dialog');
  await d.getByRole('textbox', { name: /Nom du bouton/ }).fill('Rouvrir');
  await choisir(page, d, 'De l\'état', 'Annulée');
  await choisir(page, d, 'Vers l\'état', 'Brouillon');
  await d.getByRole('button', { name: 'Ajouter la transition' }).click();
  await expect(panneau.getByRole('heading', { name: 'Rouvrir' })).toBeVisible();
  await panneau.getByRole('combobox', { name: /Ajouter un champ/ }).click();
  await page.getByRole('option', { name: /motif/i }).first().click();
  await panneau.getByRole('combobox', { name: /Ajouter un état/ }).click();
  await page.getByRole('option', { name: 'Refusée' }).click();
  await panneau.getByText('Autres réglages').click();
  await panneau.locator('.interrupteur').click();
  await expect.poll(async () => (await studio.api(FICHE)).definition.transitions.find((t: any) => t.id === 'rouvrir')).toMatchObject({ from: ['ANNULEE', 'REFUSEE'], requires: ['motifRefus'], bulk: true });
  await verifier(page, 'transition');
  await panneau.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(panneau).toBeHidden();
  await expect(page.getByRole('table', { name: /^Transitions/ }).getByRole('button', { name: 'Rouvrir' })).toHaveCount(0);
  // Le cycle lui-même : nom et état de départ.
  await page.getByRole('textbox', { name: 'Nom du cycle' }).fill('Vie d\'une demande');
  await page.getByRole('textbox', { name: 'Nom du cycle' }).press('Enter');
  await page.getByText('Départ et noms').click();
  await choisir(page, page.locator('#partie-reglages'), 'État de départ', 'Soumise');
  await expect.poll(async () => { const { definition: x } = await studio.api(FICHE); return [x.label, x.initial]; }).toEqual(['Vie d\'une demande', 'SOUMISE']);
});

test('circuits : créer, ajouter une étape, la régler, l\'ordonner, la retirer, supprimer', async ({ page, studio }) => {
  await studio.ouvrir(page, `${CYCLE}/commander`);
  const panneau = panneauDe(page);
  const circuit = async () => (await studio.api(FICHE)).definition.approvals['accord-final'];
  await panneau.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Demander une approbation…' }).click();
  const d = page.getByRole('dialog');
  await d.getByRole('textbox', { name: /Nom du circuit/ }).fill('Accord final');
  await choisir(page, d, 'qui approuve', /^Acheteur/);
  await d.getByRole('button', { name: 'Créer le circuit' }).click();
  await expect(panneau.getByRole('heading', { name: 'Accord final' })).toBeVisible();
  await expect(panneau.getByRole('link', { name: 'Commander' })).toBeVisible();
  await panneau.getByRole('button', { name: 'Ajouter une étape…' }).click();
  await choisir(page, d, 'Qui approuve', /^Directeur/);
  await d.getByRole('textbox', { name: /Nom de l'étape/ }).fill('Direction');
  await d.getByRole('button', { name: 'Ajouter l\'étape' }).click();
  await panneau.getByRole('button', { name: 'Monter « Direction »' }).click();
  await expect.poll(async () => (await circuit()).steps.map((e: any) => e.label)).toEqual(['Direction', 'Acheteur']);
  // Réglages du circuit, rares et repliés.
  await panneau.getByText('Autres réglages').click();
  await choisir(page, panneau, 'Pour approuver une étape', 'Un seul suffit');
  await choisir(page, panneau, 'Remplacer une personne absente', 'Oui, par tout utilisateur');
  await choisir(page, panneau, 'Refuser déclenche', 'Refuser');
  await expect.poll(circuit).toMatchObject({ quorum: 'any', delegation: true, onReject: 'refuser' });
  // Une étape : son délai, ce qui suit, sa condition.
  await panneau.getByRole('link', { name: '1. Direction' }).click();
  await expect(panneau.getByRole('heading', { name: 'Direction' })).toBeVisible();
  await panneau.getByRole('textbox', { name: 'Délai, en jours' }).fill('3');
  await panneau.getByRole('textbox', { name: 'Délai, en jours' }).press('Enter');
  await choisir(page, panneau, 'Le délai passé', 'Escalader');
  await choisir(page, panneau, 'Escalader vers', /^Acheteur/);
  await expect.poll(async () => (await circuit()).steps[0]).toMatchObject({ timeout: 'P3D', onTimeout: 'escalate', escalateTo: { role: 'acheteur' } });
  await verifier(page, 'etape');
  await panneau.getByRole('textbox', { name: 'Délai, en jours' }).fill('');
  await panneau.getByRole('textbox', { name: 'Délai, en jours' }).press('Enter');
  await expect.poll(async () => Object.keys((await circuit()).steps[0])).toEqual(['label', 'approver']);
  await panneau.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Retirer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click();
  await expect.poll(async () => (await circuit()).steps.length).toBe(1);
  // Le circuit ne se supprime que si rien ne le demande.
  await studio.ouvrir(page, `${CYCLE}?circuit=accord-final`);
  await panneau.getByRole('button', { name: /^Actions/ }).click();
  await expect(page.getByRole('menuitem', { name: /Supprimer/ })).toBeDisabled();
  await page.keyboard.press('Escape');
  await panneau.getByRole('link', { name: 'Commander' }).click();
  await choisir(page, panneau, 'Approbation', 'Sans approbation');
  await panneau.getByRole('button', { name: 'Retour' }).click();
  await panneau.getByRole('button', { name: /^Actions/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect.poll(circuit).toBeUndefined();
});

test('créer un cycle depuis sa page : l\'objet, ses états, une nouvelle fonctionnalité', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/cycles');
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.getByRole('button', { name: 'Créer un cycle de vie', exact: true }).click();
  const d = page.getByRole('dialog');
  await choisir(page, d, 'Objet qui suit ce cycle', 'Fournisseur');
  await d.getByRole('textbox', { name: /États, un par ligne/ }).fill('Proposé\nRéférencé\nÉcarté');
  await d.getByRole('textbox', { name: /Premier bouton/ }).fill('Référencer');
  await choisir(page, d, 'Fonctionnalité qui le porte', 'Nouvelle fonctionnalité…');
  await d.getByRole('textbox', { name: 'Nom de la fonctionnalité' }).fill('Référencer un fournisseur');
  await verifier(page, 'creer');
  await d.getByRole('button', { name: 'Créer le cycle' }).click();
  await expect(page).toHaveURL(/cycles\/achats\/referencer-un-fournisseur\/workflow/);
  await expect(page.locator('.react-flow__node')).toHaveCount(3);
  const f = await studio.api('/api/modele/element?sorte=cycle&module=achats&fonctionnalite=referencer-un-fournisseur&nom=workflow');
  expect(f).toMatchObject({ label: 'Cycle de vie : Fournisseur', definition: { entity: 'Fournisseur', stateField: 'etat', initial: 'PROPOSE', transitions: [{ id: 'referencer', from: 'PROPOSE', to: 'REFERENCE' }] } });
  expect((await studio.api('/api/anomalies')).anomalies.filter((a: any) => a.gravite === 'erreur').map((a: any) => a.message)).toEqual([]);
});

test('une transition se pose avec son bouton, et part avec lui', async ({ page, studio }) => {
  await studio.ouvrir(page, CYCLE);
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.getByRole('button', { name: 'Ajouter une transition…' }).click();
  const f = page.getByRole('dialog', { name: 'Ajouter une transition' });
  await f.getByRole('textbox', { name: /Nom du bouton/ }).fill('Mettre de côté');
  await choisir(page, f, 'De l\'état', 'Brouillon');
  await choisir(page, f, 'Vers l\'état', 'Annulée');
  await expect(f.getByRole('checkbox', { name: /Mettre son bouton sur/ })).toBeChecked();
  await f.getByRole('button', { name: 'Ajouter la transition' }).click();
  const panneau = panneauDe(page);
  await expect(panneau.getByRole('heading', { name: 'Mettre de côté' })).toBeVisible();
  await expect(panneau).not.toContainText('Aucun écran ne le montre');
  // Elle part avec ses boutons, et rien ne reste à corriger.
  await panneau.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer…' }).click();
  const d = page.getByRole('alertdialog');
  await expect(d.getByRole('checkbox', { name: /Retirer aussi ce qui s'en sert/ })).toBeChecked();
  await expect(d).not.toContainText('à corriger');
  await verifier(page, 'ménage');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/menage.png` });
  await d.getByRole('button', { name: 'Supprimer' }).click();
  await expect(d).toBeHidden();
  expect((await studio.api('/api/anomalies')).anomalies.filter((a: any) => a.gravite === 'erreur')).toEqual([]);
});
