import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, verifier, type Studio } from './outils';

test.use({ projet: 'gestion-salles', aPart: 'mise-en-service' });
test.describe.configure({ mode: 'serial' });

const RACINE = fileURLToPath(new URL('../../../', import.meta.url));
/** Un petit programme à part : Playwright ne charge pas les modules du dépôt comme Node. */
const jouer = (code: string) => {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: RACINE, encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
  return r.stdout;
};
const modifier = (dossier: string, fichier: string, f: (x: any) => any) => {
  const chemin = join(dossier, fichier); const lu = JSON.parse(readFileSync(chemin, 'utf8'));
  writeFileSync(chemin, `${JSON.stringify(f(lu) ?? lu, null, 2)}\n`);
};
/** La 0.1.0 est en service ; un brouillon publié ajoute un champ obligatoire et en retire un autre. */
async function mettreEnService({ dossier, api }: Studio) {
  jouer(`import { declarerEnService, preparerVersion } from './src/mise-a-jour/versions.js';
    await preparerVersion(${JSON.stringify(dossier)}, { catalogue: 'examples/catalogue' }); declarerEnService(${JSON.stringify(dossier)}, '0.1.0');`);
  await api('/api/brouillon/ouvrir', { nom: 'Étage' });
  const copie = (await api('/api/brouillon')).dossier ?? join(dossier, '.defar/brouillon');
  const racine = [copie, join(copie, 'projet')].find((d) => { try { readFileSync(join(d, 'app.json')); return true; } catch { return false; } })!;
  modifier(racine, 'modules/reservations/domain.json', (d) => {
    d.entities.Salle.attributes.etage = { type: 'integer', label: 'Étage', required: true };
    delete d.entities.Salle.attributes.photo;
  });
  modifier(racine, 'modules/reservations/data/salles.json', (d) => { d.rows = d.rows.map((x: any) => ({ ...x, etage: 1 })); });
  const sansPhoto = (x: any): any => (Array.isArray(x) ? x.filter((y) => y?.field?.bind !== 'photo').map(sansPhoto) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, sansPhoto(v)])) : x);
  modifier(racine, 'modules/reservations/features/gerer-salles/screens/salle-detail.json', sansPhoto);
}
/** Compte rendu que l'exploitant rapporterait pour la version préparée. */
const rapport = (dossier: string, plus: object = {}) => {
  const f = JSON.parse(jouer(`import { lireArchive, livraisonArchivee } from './src/mise-a-jour/versions.js';
    const d = ${JSON.stringify(dossier)}; process.stdout.write(JSON.stringify(livraisonArchivee(d, lireArchive(d, '0.2.0').modele).feuille));`));
  return { name: 'repetition.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
    format: 'defar-repetition/1', application: f.application, from: f.from, to: f.to, plan: f.plan, at: '2027-01-12T10:00:00Z', durations: { migration: 2000, start: 9000 },
    tables: [{ table: 'reservations_reservation', before: 214, after: 214 }], approvals: { before: 12, kept: 12, closed: 0, reopened: 0, moved: 0 },
    reading: { people: 3, unreadableTasks: 0, records: 12, unreadableRecords: 0 }, states: [], questions: f.questions.map((q: any) => ({ question: q.question, records: 14 })), problems: [], succeeded: true, ...plus })) };
};

test('la première version se prépare, puis se rouvre', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/livrees');
  await expect(page.getByRole('heading', { name: 'Première version' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Numéro de la version' }).fill('un');
  await page.getByRole('button', { name: 'Préparer la version' }).click();
  await expect(page.getByText('La version n\'est pas préparée')).toBeVisible();
  await page.getByRole('textbox', { name: 'Numéro de la version' }).fill('0.1.0');
  await page.getByRole('button', { name: 'Préparer la version' }).click();
  await expect(page.getByText('La version est prête. L\'exploitant peut l\'installer.')).toBeVisible();
  await verifier(page, 'première version');
  await page.getByRole('button', { name: 'Rouvrir la préparation' }).click();
  await expect(page.getByRole('button', { name: 'Préparer la version' })).toBeVisible();
});

test('mettre à jour : ce qui bloque, les décisions, l\'essai sur une copie ; 1360 et 390 px', async ({ page, studio }) => {
  await mettreEnService(studio);
  await studio.ouvrir(page, '#/livrees');
  // Le brouillon d'abord : le bouton dit pourquoi il attend.
  await expect(page.getByText('Publiez ou abandonnez d\'abord le brouillon.').first()).toBeVisible();
  await studio.api('/api/brouillon/publier', {});
  await expect(page.getByText('Il reste 2 décisions à prendre.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Préparer la version' })).toHaveAttribute('aria-disabled', 'true');
  await verifier(page, 'mise en service, à décider');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/s9-mise-en-service.png` });

  const effet = page.getByRole('complementary').or(page.locator('.decision-effet')).last();
  const question = (texte: RegExp) => effet.getByRole('article').filter({ hasText: texte });
  await effet.getByRole('textbox', { name: 'Votre nom' }).fill('Awa Exemple');
  await question(/Étage/).getByText(/Donner la même valeur/).click();
  await question(/Étage/).getByLabel(/Valeur donnée à tous/).fill('2');
  await question(/Étage/).getByRole('button', { name: 'Confirmer ce choix' }).click();
  await expect(page.getByText('Il reste 1 décision à prendre.').first()).toBeVisible();
  await question(/photo/i).getByText(/Supprimer ses valeurs/).first().click();
  await question(/photo/i).getByRole('button', { name: /Supprimer ses valeurs/ }).click();
  await question(/photo/i).getByRole('alert').getByRole('button', { name: 'Supprimer ses valeurs' }).click();
  await page.getByRole('button', { name: 'Préparer la version' }).click();
  await expect(page.getByText('Prochaine étape : l\'essai sur une copie')).toBeVisible();

  // L'exploitant rend un compte rendu : un écart, puis un essai conforme.
  const deposer = async (fichier: any) => { await page.getByLabel('Compte rendu de l\'exploitant').setInputFiles(fichier); await page.getByRole('button', { name: /^Déposer le/ }).click(); };
  await page.getByRole('button', { name: /^Déposer le/ }).click();
  await expect(page.getByText('Choisissez d\'abord le compte rendu')).toBeVisible();
  await deposer(rapport(studio.dossier, { problems: ['definition'], succeeded: false }));
  await expect(page.getByText('1 écart à comprendre')).toBeVisible();
  await deposer(rapport(studio.dossier));
  await expect(page.getByText('Tout est conforme')).toBeVisible();
  await expect(page.getByText('12 sur 12').first()).toBeVisible();
  await verifier(page, 'mise en service, essayée');
  await page.setViewportSize({ width: 390, height: 844 });
  await verifier(page, 'mise en service à 390 px');
  await page.emulateMedia({ colorScheme: 'dark' });
  await studio.ouvrir(page, '#/livrees/effet');
  await expect(page.getByRole('heading', { name: 'Effet sur les données' }).first()).toBeInViewport();
  await verifier(page, 'effet sur les données, sombre');
});

test('les membres se règlent dans le studio en ligne', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/membres');
  await expect(page.getByText('Cette page est celle du studio en ligne')).toBeVisible();
});
