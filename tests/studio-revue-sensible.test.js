// Revue sensible et scénarios (maquette UX-C) : rejeu des scénarios sur les choix faits, cause de chaque échec, effet
// sur le jeu d'essai, puis la page dans un navigateur. Le relevé des changements sensibles : tests/sensibles.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-revue-sensible-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = () => {
  n += 1;
  const d = join(temporaire, `cloisonnement-${n}`);
  cpSync(join(racine, 'examples/epreuve-cloisonnement'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

// Lignes : 0 attribut, 1 portée élargie, 2 règle assouplie (se sert de 0), 3 droit élargi, 4 scénario (se sert de 0).
const PROPOSITION = {
  demande: 'Une demande urgente doit pouvoir partir pour le lendemain.',
  perimetre: [{ module: 'acces' }],
  operations: [
    { op: 'ajouterAttribut', module: 'acces', entite: 'DemandeAcces', attribut: 'urgente', definition: { type: 'boolean', label: 'Urgente', default: false }, pourquoi: 'Demandes urgentes.' },
    { op: 'definirPortee', module: 'acces', role: 'responsable-materiel', portee: 'all', pourquoi: 'Suivre tous les sites.' },
    { op: 'modifierRegle', module: 'acces', regle: 'prevenanceRespectee', changements: { expr: { or: [{ var: 'urgente' }, { '>=': [{ daysBetween: [{ today: [] }, { var: 'dateAcces' }] }, { setting: 'delaiPrevenance' }] }] } }, pourquoi: 'Partir le lendemain.' },
    { op: 'modifierDroits', module: 'acces', role: 'responsable-materiel', entite: 'Equipement', acces: 'write', pourquoi: 'Suivre les équipements.' },
    { op: 'ajouterScenario', module: 'acces', fonctionnalite: 'demander-acces', pourquoi: 'Vérifier la dérogation.', scenario: { id: 'urgente-demain', label: 'Une demande urgente est acceptée', steps: [{ as: 'lea', create: 'DemandeAcces', name: 'fuite', with: { objet: 'Fuite', zone: 'SALLE_SERVEURS', dateAcces: '2027-01-05', urgente: true }, expect: { values: { statut: 'BROUILLON' } } }] } },
  ],
};

async function avecStudio(fn) {
  const dossier = copie();
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...(avecNavigateur ? { wf: WF } : {}) });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  try { return await fn({ appeler, studio, dossier }); } finally { await studio.fermer(); }
}

test('rejeu : scénarios rouges avec leur étape et le choix en cause ; tout passe quand il est écarté', async () => {
  await avecStudio(async ({ appeler }) => {
    const p = (await appeler('POST', '/api/propositions', PROPOSITION)).corps;
    assert.deepEqual(p.lignes.map((l) => (l.sensibles ?? []).map((x) => x.nature)), [[], ['portee'], ['condition'], ['droit'], []]);
    const tout = (await appeler('GET', `/api/propositions/${p.id}/scenarios?indices=0,1,2,3,4`)).corps;
    assert.equal(tout.jouables, true);
    assert.equal(tout.total, 20);
    assert.equal(tout.reussis, 15);
    assert.equal(tout.rouges.length, 5);
    for (const r of tout.rouges) {
      assert.deepEqual(r.cause, { indice: 1, gardee: true }, r.id);
      assert.ok(r.etape >= 1 && r.attendu && r.obtenu, r.id);
    }
    assert.deepEqual(tout.nouveaux.map((x) => [x.nom, x.ok]), [['urgente-demain', true]]);
    const sans = (await appeler('GET', `/api/propositions/${p.id}/scenarios?indices=0,2,3,4`)).corps;
    assert.equal(sans.reussis, 20);
    assert.deepEqual(sans.rouges, []);
  });
});

test('rejeu : un choix qui laisse le modèle incomplet est nommé ; rien n\'est écrit dans le projet', async () => {
  await avecStudio(async ({ appeler, dossier }) => {
    const avant = readFileSync(join(dossier, 'modules/acces/domain.json'), 'utf8');
    const p = (await appeler('POST', '/api/propositions', PROPOSITION)).corps;
    const r = (await appeler('GET', `/api/propositions/${p.id}/scenarios?indices=1,2,3,4`)).corps;
    assert.equal(r.jouables, false);
    assert.deepEqual(r.cause, { indice: 0, gardee: false });
    assert.ok(r.erreurs.some((m) => /urgente/.test(m)));
    assert.equal(readFileSync(join(dossier, 'modules/acces/domain.json'), 'utf8'), avant);
    assert.equal((await appeler('GET', '/api/propositions/p99/scenarios?indices=0')).status, 400);
  });
});

test('effet sur le jeu d\'essai : enregistrements visibles par personne, avant et après chaque changement de portée ou de droit', async () => {
  await avecStudio(async ({ appeler }) => {
    const p = (await appeler('POST', '/api/propositions', PROPOSITION)).corps;
    const { effets } = (await appeler('GET', `/api/propositions/${p.id}/effets`)).corps;
    const demandes = effets[1].find((o) => /Demandes? de matériel/.test(o.objet));
    assert.deepEqual(demandes.personnes.map((x) => [x.nom, x.avant, x.apres]), [['Inès Robert', 4, 6], ['Marc Lefèvre', 2, 6]]);
    assert.deepEqual(effets[3], [], 'écrire ne rend rien de plus visible');
    assert.equal(effets[2], undefined, 'pas d\'effet calculé pour une règle');
  });
});

test('page exportée : avant et après d\'un changement sensible, sans aucun résultat de scénario', async () => {
  await avecStudio(async ({ appeler, dossier }) => {
    const p = (await appeler('POST', '/api/propositions', PROPOSITION)).corps;
    const r = (await appeler('POST', `/api/propositions/${p.id}/revue`, {})).corps;
    const html = readFileSync(join(dossier, '.defar/revues', r.fichier), 'utf8');
    for (const t of ['Portée élargie', 'Règle assouplie', 'Droit élargi', '<strong>Avant :</strong>', '<strong>Après :</strong>', 'À regarder de près (3)']) assert.ok(html.includes(t), t);
    assert.doesNotMatch(html, /réussis sur|Ne passent plus/);
  });
});

test('navigateur : choix, cause d\'un échec, ajout au brouillon malgré un scénario rouge, téléphone', { skip: raison }, async (t) => {
  if (obligatoire && !avecNavigateur) throw new Error(`Playwright ou wf (${WF}) absent alors que DEFAR_NAVIGATEUR=obligatoire`);
  await avecStudio(async ({ appeler, studio }) => {
    let nav;
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    try {
      const p = (await appeler('POST', '/api/propositions', PROPOSITION)).corps;
      const page = await nav.newPage({ viewport: { width: 1440, height: 900 } });
      const problemes = [];
      page.on('pageerror', (e) => problemes.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
      const debordement = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const choisir = (i, texte) => page.locator(`wf-segmented[data-decision="${i}"] button`, { hasText: texte }).click();
      const bilan = page.locator('[data-rejeu-bilan]');
      const compte = page.locator('[data-compte-revue]');
      const ajouter = page.locator('wf-button[data-action="accepter-brouillon"] button');

      await page.goto(`${studio.adresse}#/propositions/${p.id}`);
      await bilan.filter({ hasText: '15 réussis sur 20' }).waitFor();
      assert.equal(await page.locator('[data-point]').count(), 3);
      assert.equal(await page.locator('wf-segmented[data-decision] :is(.is-active, [aria-checked="true"], [aria-pressed="true"])').count(), 0, 'aucun choix fait d\'avance');
      assert.equal(await ajouter.isDisabled(), true);
      assert.match(await page.locator('[data-point="1"]').textContent(), /Portée élargie.*Avant.*Sa structure.*Après.*Toutes les structures.*Pourquoi c'est signalé/s);
      await page.locator('[data-effet="1"]').filter({ hasText: 'Inès Robert de 4 à 6' }).waitFor();

      // « Tout garder » ne touche pas les changements sensibles.
      await page.locator('wf-button[data-action="revue-tout-garder"]').click();
      assert.match(await compte.textContent(), /Il reste 3 choix à faire/);
      // Le lien d'un échec mène au choix qui en est la cause.
      await page.locator('[data-rejeu-rouge] [data-action="revue-cause"]').first().click();
      assert.equal(await page.evaluate(() => document.activeElement?.closest('[data-ligne]')?.dataset.ligne), '1');

      for (const i of [1, 2, 3]) await choisir(i, 'Garder');
      await page.waitForFunction(() => /Le bon de livraison restera non conforme/.test(document.querySelector('[data-compte-revue]')?.textContent ?? ''));
      assert.equal(await ajouter.isDisabled(), false, 'un scénario rouge n\'empêche pas le brouillon');
      await choisir(1, 'Écarter');
      await bilan.filter({ hasText: '20 réussis sur 20' }).waitFor();
      assert.match(await compte.textContent(), /^\s*4 lignes gardées sur 5\s*$/);
      assert.equal(await page.locator('[data-rejeu-rouge]').count(), 0);
      assert.equal(await debordement(), 0);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      assert.equal(await debordement(), 0, 'pas de défilement horizontal au téléphone');
      await page.setViewportSize({ width: 1440, height: 900 });

      // Accepter aussitôt après un choix, sur un serveur lent : le recalcul prévu n'interroge pas une proposition acceptée.
      await page.route('**/accepter', async (r) => { const reponse = await r.fetch(); await new Promise((ok) => { setTimeout(ok, 800); }); await r.fulfill({ response: reponse }); });
      await choisir(1, 'Garder');
      await ajouter.click();
      await page.getByText('5 lignes écrites dans le brouillon b1').waitFor();
      assert.equal(await page.locator('.wf-broken').count(), 0);
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  });
});
