import { expect, test } from './outils';

test('servi par le studio : rien ne vient d\'ailleurs', async ({ page, studio }) => {
  const politique: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) politique.push(m.text()); });
  const reponse = page.waitForResponse((r) => new URL(r.url()).pathname === '/');
  await studio.ouvrir(page, '#/bon');
  expect((await reponse).headers()['content-security-policy']).toContain("script-src 'self';");
  await expect(page.getByRole('heading', { level: 1, name: 'Bon de livraison' })).toBeVisible();
  expect(politique).toEqual([]);
});
test('un fichier hors de la liste fermée n\'est pas servi', async ({ request, page, studio }) => {
  await studio.ouvrir(page);
  const origine = new URL(page.url()).origin;
  for (const f of ['fichiers.json', 'assets/../../package.json', 'assets/absent.js']) expect((await request.get(`${origine}/nouveau/${f}`)).status(), f).toBe(404);
});
