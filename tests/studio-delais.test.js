// Ajouter « Les délais par étape » à un écran depuis le studio (docs/conception-rapports.md, étape 2), dans Chromium : sur
// un tableau de bord sans objet propre, la section est ajoutée, le projet reste valide et le rendu écrit des durées.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = (playwright && existsSync(join(WF, 'lib', 'wf.js'))) || obligatoire ? false : `wf (${WF}) ou Playwright absent`;
const ECRAN = 'modules/achats/features/traiter-commandes/screens/pilotage-achats.json';

test('navigateur : ajouter les délais par étape à un tableau de bord', { skip: raison, timeout: 120000 }, async (t) => {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-delais-'));
  cpSync(join(racine, 'examples/suivi-achats'), dossier, { recursive: true, filter: (s) => !s.includes('.defar') });
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav = null;
  try {
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    const page = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(8000);
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    await page.goto(`${studio.adresse}#/modele/ecrans/achats/traiter-commandes/pilotage-achats`);
    await page.locator('wf-button[data-panneau="plan:ajout"]').click();
    const ajout = page.locator('[data-formulaire="plan:ajout"]');
    await ajout.locator('[data-nom="sorte"] select').selectOption({ label: 'Les délais par étape' });
    assert.deepEqual(await ajout.locator('[data-nom="objet"] option').allTextContents(), ['Demandes d\'achat']);
    const [reponse] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/saisies')),
      ajout.locator('wf-button[data-action="formulaire-enregistrer"]').click(),
    ]);
    assert.equal(reponse.status(), 200, await reponse.text());
    const projet = join(dossier, '.defar/brouillon/projet');
    const section = JSON.parse(readFileSync(join(projet, ECRAN), 'utf8')).content.map((n) => n.card).find((c) => c?.title === 'Délais par étape');
    assert.deepEqual(section.content[0].table.group, ['circuit', 'step']);
    assert.equal(section.content[0].table.source, 'steps');
    assert.deepEqual(verifierProjet(await chargerProjet(projet, { catalogue: CATALOGUE })).anomalies, []);
    await page.locator('[data-modele-apercu]').getByText('Délais par étape').first().waitFor();
    if (process.env.DEFAR_CAPTURE) await page.screenshot({ path: process.env.DEFAR_CAPTURE });
    assert.deepEqual(problemes, []);
  } finally {
    await nav?.close();
    await studio.fermer?.();
    rmSync(dossier, { recursive: true, force: true });
  }
});
