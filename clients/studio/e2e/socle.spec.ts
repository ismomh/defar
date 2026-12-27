import { expect, test } from './outils';

test('servi par le studio : rien ne vient d\'ailleurs, et une page pas encore refaite s\'ouvre dans l\'ancien, à la même adresse', async ({ page, studio }) => {
  const politique: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) politique.push(m.text()); });
  const reponse = page.waitForResponse((r) => r.url().includes('/nouveau/?'));
  await studio.ouvrir(page, '#/modele/structures');
  expect((await reponse).headers()['content-security-policy']).toContain("script-src 'self';");
  await page.waitForURL((u) => u.pathname === '/' && u.hash === '#/modele/structures');
  expect(politique).toEqual([]);
});
test('un fichier hors de la liste fermée n\'est pas servi', async ({ request, page, studio }) => {
  await studio.ouvrir(page);
  const origine = new URL(page.url()).origin;
  for (const f of ['fichiers.json', 'assets/../../package.json', 'assets/absent.js']) expect((await request.get(`${origine}/nouveau/${f}`)).status(), f).toBe(404);
});
