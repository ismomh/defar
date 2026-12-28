import { expect, test, verifier } from './outils';

test.use({ projet: 'conges', aPart: 'besoin' });
test.describe.configure({ mode: 'serial' });

const besoin = (studio: any) => studio.api('/api/besoin');
/** La liste, quelle que soit la présentation d'accueil. */
const enListe = async (page: any, studio: any) => { await studio.ouvrir(page, '#/besoin'); await page.getByRole('radio', { name: 'Liste' }).click(); };
const exigence = (page: any, id: string) => page.getByRole('listitem', { name: `Exigence ${id}`, exact: true });

test('ce qui réalise et vérifie une exigence se lit et s\'ouvre', async ({ page, studio }) => {
  await enListe(page, studio);
  const e1 = exigence(page, 'E1');
  await e1.getByText('Réalisée par 4 éléments, vérifiée par 1 scénario').click();
  await expect(e1.getByRole('link', { name: 'Objet « Demande de congé »' })).toBeVisible();
  await verifier(page, 'besoin');
  await e1.getByRole('link', { name: /^Awa saisit une demande/ }).click();
  await expect(page.getByRole('textbox', { name: 'Ce que montre le scénario' })).toBeVisible();
});

test('ajouter, modifier, relier et délier une exigence', async ({ page, studio }) => {
  await enListe(page, studio);
  await page.getByRole('button', { name: 'Ajouter une exigence' }).first().click();
  const f = page.getByRole('dialog', { name: 'Ajouter une exigence' });
  await f.getByRole('textbox', { name: /^Exigence/ }).fill('Un agent imprime son solde');
  await f.getByRole('button', { name: 'Ajouter l\'exigence' }).click();
  await expect.poll(async () => (await besoin(studio)).exigences.some((e: any) => e.texte === 'Un agent imprime son solde')).toBe(true);
  const id = (await besoin(studio)).exigences.find((e: any) => e.texte === 'Un agent imprime son solde').id;
  const lire = async () => (await besoin(studio)).exigences.find((e: any) => e.id === id);
  // Ce qui n'est pas couvert vient en premier, ouvert.
  await expect(page.locator('[data-exigence]').first()).toHaveAttribute('data-exigence', id);
  const e = exigence(page, id);
  await expect(e.getByText('Rien ne la réalise encore, aucun scénario ne la vérifie')).toBeVisible();
  await e.getByRole('button', { name: /^Relier/ }).click();
  const r = page.getByRole('dialog', { name: `Relier l'exigence ${id}` });
  await r.getByRole('textbox').fill('solde');
  await r.getByRole('button', { name: /^Relier Solde de congé annuel/ }).first().click();
  await expect.poll(async () => (await lire()).elements.length).toBe(1);
  await r.getByRole('region', { name: 'Scénarios' }).getByRole('button', { name: /^Relier La DRH tient les soldes/ }).click();
  await expect.poll(async () => (await lire()).scenarios.length).toBe(1);
  await verifier(page, 'relier une exigence');
  await r.getByRole('button', { name: 'Terminé' }).click();
  await e.getByRole('button', { name: /^Délier La DRH/ }).click();
  await expect.poll(async () => (await lire()).scenarios.length).toBe(0);
  await e.getByRole('textbox', { name: `Note de ${id}` }).fill('Demandé en réunion');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await lire()).note).toBe('Demandé en réunion');
});

test('les hypothèses se tranchent à la suite, au clavier', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/besoin');
  const attente = async () => (await besoin(studio)).compteurs.aConfirmer;
  const n = await attente();
  const h = (id: string) => page.getByRole('listitem', { name: new RegExp(`^Hypothèse ${id} :`) });
  await h('H1').focus();
  await page.keyboard.press('ArrowDown');
  await expect(h('H2')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('c');
  await expect(h('H2')).toBeFocused();
  expect(await attente()).toBe(n - 1);
  await page.keyboard.press('r');
  await expect(page.getByRole('textbox', { name: 'Pourquoi rejeter H2 ?' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(h('H2')).toBeFocused();
  await page.keyboard.press('r');
  await page.keyboard.type('Ce cas n\'existe pas');
  await page.keyboard.press('Enter');
  await expect(h('H3')).toBeFocused();
  expect((await besoin(studio)).hypotheses.find((x: any) => x.id === 'H2')).toMatchObject({ rejetee: true, motif: 'Ce cas n\'existe pas' });
  // Rejetée alors que l'application l'applique encore : elle reste sous les yeux, sans rien déplier.
  await page.getByRole('button', { name: 'Confirmer malgré tout H2' }).click();
  await expect.poll(async () => (await besoin(studio)).hypotheses.find((x: any) => x.id === 'H2').confirmee).toBe(true);
  await page.getByRole('button', { name: 'Ajouter une hypothèse…' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Les stagiaires ne posent pas de congé');
  await page.getByRole('button', { name: 'Ajouter l\'hypothèse' }).click();
  await expect.poll(attente).toBe(n - 1);
  await verifier(page, 'hypothèses');
});

test('tout jouer dit ce qui est couvert ; sur téléphone aussi', async ({ page, studio }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await studio.ouvrir(page, '#/besoin');
  await page.getByRole('button', { name: 'Tout jouer' }).click();
  await expect(page.getByRole('button', { name: 'Tout rejouer' })).toBeEnabled({ timeout: 60_000 });
  await expect(page.locator('.compte-etats')).toContainText('couvertes');
  await verifier(page, 'besoin sur téléphone');
});

test('le schéma du besoin : choisir une exigence, voir ce qui la réalise, relier d\'un trait', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/besoin');
  await page.getByRole('radio', { name: 'Schéma' }).click();
  const bloc = (t: RegExp) => page.locator('.react-flow__node', { has: page.locator('.bloc-titre', { hasText: t }) });
  await bloc(/^E1 ·/).click();
  await expect(exigence(page, 'E1')).toBeVisible();
  await expect(bloc(/^Saisir ses demandes$/)).toBeVisible();
  await verifier(page, 'schéma du besoin');
  // De « Demandeur », qui réalise E1, vers E2, qui ne le cite pas.
  const lire = async () => (await besoin(studio)).exigences.find((e: any) => e.id === 'E2').elements.map((x: any) => x.reference);
  const avant = await lire();
  await bloc(/^Demandeur$/).locator('.react-flow__handle.source').hover();
  await page.mouse.down();
  await bloc(/^E2 ·/).locator('.react-flow__handle.target').hover();
  await page.mouse.up();
  await expect.poll(async () => (await lire()).length).toBe(avant.length + 1);
  await expect(exigence(page, 'E2')).toBeVisible();
  // Un élément s'ouvre à côté, le schéma reste.
  await bloc(/^Demandeur$/).click();
  await expect(page.getByRole('complementary', { name: 'Détail' }).getByRole('heading', { name: 'Demandeur' })).toBeVisible();
});
