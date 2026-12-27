import { expect, test, verifier } from './outils';

test.use({ projet: 'suivi-achats', aPart: 'plusieurs' });

const numero = (url: string) => /propositions\/(p\d+)/.exec(url)![1];

test('un réglage pour plusieurs attributs, puis un droit pour plusieurs rôles : deux propositions à relire', async ({ page, studio }) => {
  const index = await studio.api('/api/modele/index');
  const module = index.modules.find((m: any) => m.nom === 'achats');
  const objet = module.entites.find((e: any) => /fournisseur/i.test(e.nom)) ?? module.entites[0];
  await studio.ouvrir(page, `#/modele/objets/achats/${objet.nom}`);
  await page.getByRole('button', { name: `Actions sur « ${objet.label} »` }).click();
  await page.getByRole('menuitem', { name: 'Régler plusieurs attributs…' }).click();
  const d = page.getByRole('dialog', { name: /^Régler plusieurs attributs/ });
  await d.getByRole('button', { name: 'Préparer la proposition' }).click();
  await expect(d.getByText('Cochez au moins un attribut.')).toBeVisible();
  await d.getByRole('button', { name: /Réglage$/ }).click();
  await page.getByRole('option', { name: 'Les mettre en lecture seule' }).click();
  await d.getByRole('checkbox', { name: 'Tous' }).click({ force: true });
  await verifier(page, 'plusieurs attributs');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/plusieurs-attributs.png` });
  await d.getByRole('button', { name: 'Préparer la proposition' }).click();
  await expect(page).toHaveURL(/#\/propositions\/p\d+/, { timeout: 20_000 });
  const p = await studio.api(`/api/propositions/${numero(page.url())}`);
  expect(p.statut).toBe('en attente');
  expect(p.operations.length).toBeGreaterThan(1);

  await studio.ouvrir(page, '#/modele/droits/achats');
  await page.getByRole('button', { name: /^Actions sur « Droits de/ }).click();
  await page.getByRole('menuitem', { name: 'Régler plusieurs rôles…' }).click();
  const r = page.getByRole('dialog', { name: 'Régler plusieurs rôles' });
  await r.getByRole('button', { name: /Accès$/ }).click();
  await page.getByRole('option', { name: 'Aucun accès' }).click();
  await r.getByRole('checkbox').first().click({ force: true });
  await verifier(page, 'plusieurs rôles');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/plusieurs-roles.png` });
  await r.getByRole('button', { name: 'Préparer la proposition' }).click();
  await expect(page).toHaveURL(new RegExp(`#/propositions/(?!${p.id}$)p\\d+`), { timeout: 20_000 });
  const q = await studio.api(`/api/propositions/${numero(page.url())}`);
  expect(q.operations.every((o: any) => (o.operation ?? o).op === 'modifierDroits')).toBe(true);
  // Chaque rôle a été choisi : rien n'est dit hors de la demande.
  expect(JSON.stringify(q.operations)).not.toContain('hors périmètre');
});
