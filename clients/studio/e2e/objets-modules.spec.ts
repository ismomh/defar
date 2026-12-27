import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats' });

test('relier à un objet d\'un autre module : ce qui manque est dit, et tout part en une proposition', async ({ page, studio }) => {
  const index = await studio.api('/api/modele/index');
  const [m1, m2] = index.modules;
  const schema = await studio.api(`/api/modele/schema?vue=objets&module=${m1.nom}`);
  // Un objet que l'autre module ne met pas à disposition.
  const cible = schema.modules.find((m: any) => m.module === m2.nom).objets.find((o: any) => o.aExposer);
  await studio.ouvrir(page, `#/modele/objets/${m1.nom}/${m1.entites[0].nom}`);
  await page.getByRole('button', { name: 'Ajouter une relation', exact: true }).click();
  const r = page.getByRole('form', { name: 'Nouvelle relation' });
  await r.getByRole('button', { name: /Objet à relier/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${cible.label}`) }).click();
  await expect(r.getByText('Il manque un accord entre les deux modules')).toBeVisible();
  await expect(r.getByRole('radio', { name: /contient/ })).toBeDisabled();
  await verifier(page, 'autre module');
  await r.getByRole('button', { name: 'Préparer la proposition' }).click();
  await page.waitForURL(/#\/propositions\/p\d+/);
  const propositions = await studio.api('/api/propositions');
  expect(propositions).toHaveLength(1);
});

for (const theme of ['light', 'dark'] as const) for (const [largeur, hauteur] of [[1360, 860], [1024, 768], [390, 844]]) {
  test(`objets : schéma, fiche, panneau, module, ${theme === 'dark' ? 'sombre' : 'clair'}, ${largeur} px`, async ({ page, studio }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width: largeur, height: hauteur });
    const vues = { schema: '#/modele/objets/achats?vue=schema', choisi: '#/modele/objets/achats?vue=schema&panneau=objets/achats/DemandeAchat', fiche: '#/modele/objets/achats/DemandeAchat', panneau: '#/modele/objets/achats/DemandeAchat?membre=objet', module: '#/modele/objets/achats' };
    for (const [nom, adresse] of Object.entries(vues)) {
      await studio.ouvrir(page, adresse);
      if (nom === 'module') { await page.evaluate(() => localStorage.setItem('defar-vue:objets', 'liste')); }
      await page.reload();
      await expect(nom === 'schema' || nom === 'choisi' ? page.locator('.react-flow__node').first() : page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      if (nom !== 'schema') await expect(page.locator('.silhouette')).toHaveCount(0);
      await verifier(page, nom);
      if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/${nom}-${theme}-${largeur}.png` });
    }
  });
}
