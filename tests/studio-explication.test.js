// « Expliquer un droit » (maquette UX-B, docs/design/maquettes/UX-A-B-C-L5 ; docs/studio.md, « Expliquer un droit ») :
// le raisonnement étape par étape tombe toujours sur la réponse du moteur de référence, pour chaque personne, objet,
// action et enregistrement des projets d'exemple ; réponses connues, états particuliers, route ; dans Chromium (job
// « Studio dans un navigateur »), le parcours depuis la matrice, à 1 440 et 390 px.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { adresseDe, elementDeLAdresse } from '../src/studio/adresses.js';
import { contexteDExecution } from '../src/studio/apercu.js';
import { expliquerDroit } from '../src/studio/explication.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-studio-explication-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (projet, nom = projet) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', projet), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
async function explicateur(projet) {
  const espace = ouvrirEspace(join(racine, 'examples', projet), { catalogue: CATALOGUE });
  const contexte = await contexteDExecution(espace, CATALOGUE);
  return (demande) => expliquerDroit(contexte, espace, demande);
}

for (const projet of ['epreuve-cloisonnement', 'conges', 'gestion-salles', 'suivi-achats']) {
  test(`${projet} : chaque explication mène à la réponse du moteur`, async () => {
    const expliquer = await explicateur(projet);
    const { choix } = expliquer({});
    let n = 0;
    for (const { id: persona } of choix.personas) {
      for (const { ref: entite } of choix.entites) {
        const c = expliquer({ persona, entite }).choix;
        for (const { id: action } of c.actions) {
          for (const enregistrement of action === 'creer' ? [null] : c.enregistrements.slice(0, 6).map((r) => r.id)) {
            const x = expliquer({ persona, entite, action, enregistrement });
            if (x.vide) continue;
            n += 1;
            // Sans étapes, le raisonnement n'a pas retrouvé la réponse du moteur (explication.js).
            assert.ok(x.etapes.length, `${x.question} ${x.reponse}`);
            const bloquantes = x.etapes.filter((e) => e.etat === 'non' || e.etat === 'inconnu');
            assert.equal(x.reponse === 'oui', bloquantes.length === 0, x.question);
          }
        }
      }
    }
    assert.ok(n > 100, `${n} explications`);
  });
}

test('une structure hors de portée, le remède et ceux qui peuvent', async () => {
  const expliquer = await explicateur('epreuve-cloisonnement');
  const entite = expliquer({}).choix.entites.find((e) => e.label === 'Équipement').ref;
  const radio = expliquer({ persona: 'yann', entite }).choix.enregistrements.find((r) => r.label === 'Radio portative');
  const x = expliquer({ persona: 'yann', entite, action: 'modifier', enregistrement: radio.id });
  assert.equal(x.reponse, 'non');
  assert.equal(x.etapes.find((e) => e.etat === 'non').cle, 'portee');
  assert.ok(x.etapes.slice(3).every((e) => e.etat === 'non-examine'));
  assert.equal(x.remede.role.element.sorte, 'role');
  assert.deepEqual(x.qui.map((p) => p.id), ['zoe']);
  assert.equal(x.arbre.find((s) => s.enregistrement).label, 'Antenne sécurité du site Sud');
  assert.equal(expliquer({ persona: 'zoe', entite, action: 'modifier', enregistrement: radio.id }).reponse, 'oui');
});

test('l\'adresse garde la question, et un rôle choisit une personne qui le porte', async () => {
  const e = { sorte: 'explication', role: 'acces:gestionnaire', objet: 'acces:Equipement', action: 'lire' };
  assert.deepEqual(elementDeLAdresse(adresseDe(e)), e);
  const expliquer = await explicateur('conges');
  const { choix } = expliquer({});
  assert.ok(choix.personas.length && choix.entites.length);
  // Un choix disparu (enregistrement supprimé, personne retirée) prend le premier possible.
  assert.equal(expliquer({ persona: 'disparu', entite: 'x:Y', action: 'z' }).demande.persona, choix.personas[0].id);
});

test('la route : réponse, modèle invalide, jeu d\'essai absent', async () => {
  const lire = async (dossier, question = '') => {
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
    try {
      const r = await fetch(`${studio.base}/api/modele/explication${question}`, { headers: { 'x-defar-jeton': studio.jeton } });
      assert.equal(r.status, 200);
      return await r.json();
    } finally { await studio.fermer(); }
  };
  const x = await lire(copie('epreuve-cloisonnement', 'route'), '?personne=yann&action=creer');
  assert.equal(x.demande.persona, 'yann');
  assert.equal(x.demande.action, 'creer');
  const casse = copie('gestion-salles', 'casse');
  const f = join(casse, 'modules/reservations/roles.json');
  writeFileSync(f, readFileSync(f, 'utf8').replace(/"features": \[/, '"features": ["inconnue", '));
  const y = await lire(casse);
  assert.equal(y.indisponible, 'modele');
  assert.ok(y.erreurs > 0);
  const sans = copie('gestion-salles', 'sans');
  rmSync(join(sans, 'trial.json'), { force: true });
  for (const f of readdirSync(sans, { recursive: true })) if (f.endsWith('scenarios.json')) rmSync(join(sans, f));
  assert.equal((await lire(sans)).indisponible, 'essai');
});

// ---- Navigateur ---------------------------------------------------------------------------------------------------

const EXIGE = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* pas de navigateur */ }
const cheminWf = [process.env.DEFAR_WF, join(racine, '..', 'wf')].find((c) => c && existsSync(join(c, 'lib/wf.js')));
const raison = !playwright ? 'Playwright absent' : !cheminWf ? 'clone de wf absent' : null;
if (raison && EXIGE) test('navigateur obligatoire', () => assert.fail(raison));

test('navigateur : de la matrice à l\'explication, le focus gardé, sans débordement', { skip: EXIGE ? false : raison ?? false, timeout: 120_000 }, async () => {
  const studio = await demarrerStudio(copie('epreuve-cloisonnement', 'navigateur'), { catalogue: CATALOGUE, moteur: 'simule', wf: cheminWf });
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 1000 } });
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
    await page.goto(`${studio.adresse}#/modele/droits/acces`);
    await page.locator('.studio-expliquer').first().click();
    const reponse = page.locator('[data-explication-reponse]');
    await reponse.waitFor();
    const choisir = async (cle, texte) => {
      const liste = page.locator(`[data-explication-choix="${cle}"] select`);
      const index = await liste.locator('option').evaluateAll((os, t) => os.findIndex((o) => o.textContent.includes(t)), texte);
      await liste.focus();
      await liste.selectOption({ index });
      await page.waitForFunction(([c, t]) => document.querySelector(`[data-explication-choix="${c}"] select`)?.selectedOptions[0]?.textContent.includes(t), [cle, texte]);
      // La page redessinée avec la réponse marque le choix d'une étoile : avant elle, les autres listes sont encore les anciennes.
      await page.waitForFunction(([c, t]) => document.querySelector(`[data-explication-choix="${c}"]`)?.getAttribute('options').split('|').some((o) => o.startsWith('*') && o.includes(t)), [cle, texte]);
      await page.waitForFunction((c) => document.activeElement?.closest('[data-explication-choix]')?.dataset.explicationChoix === c, cle);
    };
    await choisir('personne', 'Yann');
    await choisir('objet', 'Équipement');
    await choisir('action', 'Modifier');
    await choisir('enregistrement', 'Radio');
    await page.locator('[data-explication-reponse="non"]').waitFor();
    assert.match(await reponse.innerText(), /Non, la structure est hors de sa portée/);
    assert.equal(await page.locator('[data-etape="portee"]').getAttribute('data-etat'), 'non');
    // La question tient dans l'adresse : rechargée, la page donne la même réponse.
    await page.reload();
    await page.locator('[data-explication-reponse="non"]').waitFor();
    await page.locator('[data-explication-qui] a', { hasText: 'Zoé' }).click();
    await page.locator('[data-explication-reponse="oui"]').waitFor();
    await choisir('action', 'Créer');
    assert.equal(await page.locator('[data-explication-choix="structure"]').count(), 1);
    assert.equal(await page.locator('[data-explication-choix="enregistrement"]').count(), 0);
    for (const largeur of [1440, 390]) {
      await page.setViewportSize({ width: largeur, height: 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `débordement à ${largeur} px`);
    }
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); await studio.fermer(); }
});
