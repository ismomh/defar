import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-cloisonnement', aPart: 'bon' });
test.describe.configure({ mode: 'serial' });

test('vérifier l\'application, lire les réserves, signer, exporter', async ({ page, studio }) => {
  test.setTimeout(120_000);
  await studio.ouvrir(page, '#/bon');
  await page.getByRole('button', { name: 'Vérifier l\'application' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Bon en préparation' })).toBeVisible();
  // La fin arrive par le flux, sans recharger la page.
  await expect(page.getByRole('heading', { name: 'Réserves à lire avant de signer' })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('Conforme avec réserves').first()).toBeVisible();
  const signer = page.getByRole('button', { name: 'Signer…' });
  await expect(signer).toHaveAttribute('aria-disabled', 'true');
  await verifier(page, 'bon');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/s9-bon.png` });

  const reserves = page.getByRole('checkbox', { name: 'Lue' });
  const n = await reserves.count();
  for (let i = 0; i < n; i += 1) { await page.locator('article label.case').nth(i).click(); await expect(reserves.nth(i)).toBeChecked(); }
  await expect(page.getByText(`${n} réserves lues sur ${n}`)).toBeVisible();

  await signer.click();
  const fenetre = page.getByRole('dialog', { name: 'Signer le bon' });
  await fenetre.getByRole('button', { name: 'Signer', exact: true }).click();
  await expect(fenetre.getByText('Écrivez le nom du signataire.')).toBeVisible();
  await verifier(page, 'signer le bon');
  await fenetre.getByRole('textbox', { name: /Nom du signataire/ }).fill('Analyste fictif');
  await fenetre.getByRole('button', { name: 'Signer', exact: true }).click();
  await expect(page.getByText(/^Par Analyste fictif, le /)).toBeVisible();
  await expect(reserves.first()).toBeDisabled();

  for (const [geste, nom] of [['Exporter la page', 'bon-de-livraison-0.1.0.html'], ['Télécharger le bon détaillé', /\.md$/]] as const) {
    await page.getByRole('button', { name: /^Actions/ }).click();
    const [fichier] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: geste }).click()]);
    expect(fichier.suggestedFilename()).toMatch(nom);
  }
});

test('un changement périme le bon, qui ne se signe plus ; à 390 px, en sombre', async ({ browser, studio }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })).newPage();
  await studio.ouvrir(page, '#/bon');
  await expect(page.getByText('1 signature sur')).toBeVisible();
  await verifier(page, 'bon à 390 px');
  const p = await studio.api('/api/propositions', { demande: 'x', resume: 'x', operations: [{ op: 'remplacer', fichier: 'app.json', chemin: '/label', valeur: 'Accès aux sites', pourquoi: 'essai' }] });
  await studio.api(`/api/propositions/${p.id}/accepter`, { indices: [0], brouillon: true, version: p.version });
  await expect(page.getByText('Ce bon ne décrit plus le modèle')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Signer…' })).toBeHidden();
  await page.close();
});
