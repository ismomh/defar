// Revue d'un brouillon entier (docs/conception-studio-echelle.md, décision 10, sections 8 et 15) : la relecture
// porte sur la différence finale entre le projet et la copie de travail ; les étapes se lisent pour mémoire ; un
// changement fait à la main hors des étapes est signalé ; la page exportée est autonome et ne montre rien des
// scénarios tenus à l'écart ; publier reste le geste qui conclut.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirEspace } from '../src/espace.js';
import { comparer } from '../src/comparaison.js';
import { brouillonOuvert, dossierBrouillon } from '../src/assistant/brouillon.js';
import { journalDesRenommages, relectureDuBrouillon } from '../src/studio/revue-brouillon.js';
import { nomFichierRevueBrouillon, POLITIQUE } from '../src/studio/revue.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const SCENARIOS = 'modules/reservations/features/reserver-salle/scenarios.json';

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-revue-brouillon-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = (exemple = 'gestion-salles') => {
  n += 1;
  const d = join(temporaire, `${exemple}-${n}`);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

/** Aucune balise active ni attribut d'événement, aucune adresse externe, aucun composant wf non rendu. */
function assertInerte(html) {
  assert.doesNotMatch(html, /<script/i, 'balise script');
  assert.doesNotMatch(html, /<(iframe|object|embed|link|form|a|img)\b/i, 'balise active');
  for (const [balise] of html.matchAll(/<[a-z][^>]*>/gi)) {
    assert.doesNotMatch(balise, /\son[a-z]+\s*=/i, `attribut d'événement : ${balise}`);
    assert.doesNotMatch(balise, /\s(href|src|action|style)\s*=/i, `lien, source ou style : ${balise}`);
  }
  assert.doesNotMatch(html, /https?:\/\//i, 'adresse externe');
  assert.doesNotMatch(html, /<wf-/i, 'composant wf laissé tel quel');
}

const RENOMMER = {
  demande: 'Renommer l\'objet d\'une réservation en intitulé',
  perimetre: [{ module: 'reservations', entite: 'Reservation' }],
  operations: [{ op: 'renommer', module: 'reservations', genre: 'membre', entite: 'Reservation', ancien: 'objet', nouveau: 'intitule', pourquoi: 'vocabulaire du service' }],
};
const LIBELLE = {
  demande: 'Préciser le libellé de la capacité',
  perimetre: [{ module: 'reservations', entite: 'Salle' }],
  operations: [{ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label: 'Nombre de places' }, pourquoi: 'vocabulaire du service' }],
};

async function avecStudio(dossier, fn, options = {}) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, corps: json, texte };
  };
  try { return await fn({ studio, appeler }); } finally { await studio.fermer(); }
}

/** Accepte chaque proposition dans le brouillon (le premier accepté l'ouvre) ; rend leurs identifiants. */
async function dansLeBrouillon(appeler, ...propositions) {
  const ids = [];
  for (const p of propositions) {
    const r = await appeler('POST', '/api/propositions', p);
    assert.equal(r.status, 201, JSON.stringify(r.corps));
    const a = await appeler('POST', `/api/propositions/${r.corps.id}/accepter`, { brouillon: true });
    assert.equal(a.status, 200, JSON.stringify(a.corps));
    ids.push(r.corps.id);
  }
  return ids;
}

describe('revue d\'un brouillon entier : API du studio', () => {
  test('la relecture de deux propositions acceptées est la différence finale entre le projet et la copie de travail', async () => {
    const dossier = copie();
    await avecStudio(dossier, async ({ appeler }) => {
      const [p1, p2] = await dansLeBrouillon(appeler, RENOMMER, LIBELLE);
      const r = await appeler('GET', '/api/brouillon/relecture');
      assert.equal(r.status, 200, JSON.stringify(r.corps));
      // Étapes en lecture : numéro, proposition, origine, demande, nombre de changements.
      assert.deepEqual(r.corps.etapes.map((e) => [e.numero, e.proposition, e.demande, e.statut === 'annulée']), [[1, p1, RENOMMER.demande, false], [2, p2, LIBELLE.demande, false]]);
      assert.ok(r.corps.etapes.every((e) => Number.isInteger(e.changements) && e.changements > 0));
      // La différence finale, calculée à part sur les deux dossiers, les renommages des étapes dits comme tels
      // (une ligne « Renommage », pas un attribut retiré et un autre ajouté : relecture de l'étape 9, remarque 1).
      const projet = ouvrirEspace(dossier, { catalogue: CATALOGUE });
      const finale = comparer(projet, ouvrirEspace(dossierBrouillon(dossier), { catalogue: CATALOGUE }), { journal: journalDesRenommages(dossier, brouillonOuvert(dossier), projet) });
      assert.deepEqual(r.corps.changements.map((c) => c.resume), finale.map((c) => c.resume));
      assert.equal(r.corps.changements[0].nature, 'renommage');
      assert.match(r.corps.changements[0].resume, /^Renommage de l'attribut « objet » de « Réservation » en « intitule »/);
      assert.ok(!r.corps.changements.some((c) => /Suppression de l'attribut « objet »|Ajout de l'attribut « intitule »/.test(c.resume)), 'ni retrait ni ajout pour un renommage');
      assert.ok(r.corps.changements.some((c) => /Nombre de places/.test(c.resume)), 'la seconde étape est dans la différence');
      assert.ok(r.corps.changements.every((c) => !c.horsEtapes));
      assert.equal(r.corps.horsEtapes, null);
      assert.equal(r.corps.controle.valide, true);
      assert.deepEqual(r.corps.controle.introduites, []);
      // Mêmes vues métier et même aperçu que pour une proposition, sur la différence finale.
      const vues = await appeler('GET', '/api/brouillon/vues');
      assert.equal(vues.status, 200);
      assert.ok(vues.corps.entites.some((e) => e.nom === 'Reservation' || e.entite === 'Reservation' || JSON.stringify(e).includes('intitule')), 'vue de l\'objet renommé');
      const apercu = await appeler('GET', '/api/brouillon/apercu');
      assert.equal(apercu.status, 200);
      assert.ok(apercu.corps.touches > 0 || apercu.corps.ecrans?.length > 0, JSON.stringify(apercu.corps).slice(0, 300));
      assert.ok(Array.isArray(apercu.corps.personas) && apercu.corps.personas.length > 0);
      const autre = apercu.corps.personas.find((p) => p.id !== apercu.corps.persona)?.id;
      if (autre) assert.equal((await appeler('GET', `/api/brouillon/apercu?persona=${encodeURIComponent(autre)}`)).corps.persona, autre);
      // La relecture ne publie rien : le projet est intact, le brouillon reste ouvert ; publier conclut.
      assert.ok(!readFileSync(join(dossier, SCENARIOS), 'utf8').includes('intitule'));
      assert.ok(brouillonOuvert(dossier));
      assert.equal((await appeler('POST', '/api/brouillon/publier', {})).status, 200);
      assert.equal(brouillonOuvert(dossier), null);
      assert.equal((await appeler('GET', '/api/brouillon/relecture')).status, 409);
    });
  });

  test('un changement fait à la main dans la copie, hors des étapes, est signalé et marqué dans la différence', async () => {
    const dossier = copie();
    await avecStudio(dossier, async ({ appeler }) => {
      await dansLeBrouillon(appeler, LIBELLE);
      assert.equal((await appeler('GET', '/api/brouillon')).corps.horsEtapes, null);
      const f = join(dossierBrouillon(dossier), 'app.json');
      const app = JSON.parse(readFileSync(f, 'utf8'));
      writeFileSync(f, JSON.stringify({ ...app, label: `${app.label} retouché` }, null, 2));
      const b = await appeler('GET', '/api/brouillon');
      assert.equal(b.corps.horsEtapes.etape, 1);
      assert.equal(b.corps.horsEtapes.changements.length, 1);
      assert.match(b.corps.horsEtapes.changements[0], /retouché/);
      const r = (await appeler('GET', '/api/brouillon/relecture')).corps;
      assert.equal(r.horsEtapes.etape, 1);
      const marques = r.changements.filter((c) => c.horsEtapes);
      assert.equal(marques.length, 1);
      assert.match(marques[0].resume, /retouché/);
      assert.ok(r.changements.some((c) => !c.horsEtapes && /Nombre de places/.test(c.resume)), 'l\'étape garde ses changements, non marqués');
      const rv = await appeler('POST', '/api/brouillon/revue', {});
      assert.equal(rv.status, 201);
      const html = readFileSync(join(dossier, '.defar/revues', rv.corps.fichier), 'utf8');
      assert.match(html, /hors des étapes/);
      assert.match(html, /retouché/);
    });
  });

  test('page exportée autonome : nom, politique, aucune balise active, notée dans la fiche, téléchargeable', async () => {
    const dossier = copie();
    await avecStudio(dossier, async ({ appeler }) => {
      await dansLeBrouillon(appeler, RENOMMER, LIBELLE);
      const rv = await appeler('POST', '/api/brouillon/revue', {});
      assert.equal(rv.status, 201, JSON.stringify(rv.corps));
      assert.match(rv.corps.fichier, /^brouillon-[0-9TZ-]+\.html$/);
      assert.equal(rv.corps.fichier, nomFichierRevueBrouillon(rv.corps.revue.date));
      assert.equal(rv.corps.chemin, `.defar/revues/${rv.corps.fichier}`);
      const html = readFileSync(join(dossier, rv.corps.chemin), 'utf8');
      assert.equal(rv.corps.taille, Buffer.byteLength(html));
      assertInerte(html);
      assert.ok(html.includes(POLITIQUE), 'politique de sécurité de la page');
      for (const attendu of ['Étapes', RENOMMER.demande.replace(/'/g, '&#39;'), LIBELLE.demande, 'Changements par rapport au projet', "Ce que verra l'utilisateur", 'Nombre de places']) assert.ok(html.includes(attendu), attendu);
      // Notée dans la fiche du brouillon (trace sous .defar, pas un fichier du projet).
      assert.deepEqual(brouillonOuvert(dossier).revues.map((x) => x.fichier), [rv.corps.fichier]);
      assert.deepEqual((await appeler('GET', '/api/brouillon/relecture')).corps.brouillon.revues.map((x) => x.fichier), [rv.corps.fichier]);
      // Téléchargée par la même route que la revue d'une proposition.
      const t = await appeler('GET', `/api/revues/${rv.corps.fichier}`);
      assert.equal(t.status, 200);
      assert.equal(t.texte, html);
      // Une seconde demande n'écrase pas la première.
      const rv2 = await appeler('POST', '/api/brouillon/revue', {});
      assert.notEqual(rv2.corps.fichier, rv.corps.fichier);
      assert.equal(brouillonOuvert(dossier).revues.length, 2);
      // Persona en plus : refusé au-delà de dix, ou mal formé.
      assert.equal((await appeler('POST', '/api/brouillon/revue', { personas: Array.from({ length: 11 }, (_, i) => `p${i}`) })).status, 400);
      assert.equal((await appeler('POST', '/api/brouillon/revue', { personas: 'admin' })).status, 400);
    });
  });

  test('sans brouillon ouvert, les quatre routes de la revue répondent 409', async () => {
    const dossier = copie();
    await avecStudio(dossier, async ({ appeler }) => {
      for (const [m, c] of [['GET', '/api/brouillon/relecture'], ['GET', '/api/brouillon/vues'], ['GET', '/api/brouillon/apercu'], ['POST', '/api/brouillon/revue']]) {
        const r = await appeler(m, c, m === 'POST' ? {} : undefined);
        assert.equal(r.status, 409, c);
        assert.match(r.corps.erreur, /aucun brouillon ouvert/);
      }
      assert.equal((await appeler('GET', '/api/brouillon')).corps.ouvert, null);
    });
  });
});

describe('revue d\'un brouillon entier : scénarios tenus à l\'écart', () => {
  test('renommage qui met à jour des scénarios tenus à l\'écart, et écriture directe dans l\'un d\'eux : rien dans la page exportée', async () => {
    const dossier = copie();
    const scenarios = JSON.parse(readFileSync(join(dossier, SCENARIOS), 'utf8')).scenarios;
    const rang = scenarios.findIndex((s) => s.holdout);
    const tenus = scenarios.filter((s) => s.holdout);
    assert.ok(tenus.length >= 2);
    const ECRITURE = {
      demande: 'Reformuler un scénario',
      perimetre: [{ module: 'reservations', fonctionnalite: 'reserver-salle' }],
      operations: [{ op: 'remplacer', fichier: SCENARIOS, chemin: `/scenarios/${rang}/label`, valeur: 'SECRET-TENU-A-L-ECART', pourquoi: 'reformuler' }],
    };
    await avecStudio(dossier, async ({ appeler }) => {
      await dansLeBrouillon(appeler, RENOMMER, ECRITURE);
      // Dans le studio, l'analyste voit tout, comme sur la page Brouillon et dans la revue d'une proposition.
      const studio = (await appeler('GET', '/api/brouillon/relecture')).corps;
      assert.ok(JSON.stringify(studio).includes('SECRET-TENU-A-L-ECART'));
      // Sans masquage, la relecture les montrerait : le masquage de la page exportée est ce qui les écarte.
      const projet = ouvrirEspace(dossier, { catalogue: CATALOGUE });
      const travail = ouvrirEspace(dossierBrouillon(dossier), { catalogue: CATALOGUE });
      const fiche = brouillonOuvert(dossier);
      const brute = await relectureDuBrouillon(dossier, { fiche, projet, copie: travail, catalogue: CATALOGUE });
      const masquee = await relectureDuBrouillon(dossier, { fiche, projet, copie: travail, catalogue: CATALOGUE, masquer: true });
      assert.ok(JSON.stringify(brute).includes(tenus[0].id) || JSON.stringify(brute).includes('SECRET-TENU-A-L-ECART'));
      assert.ok(!JSON.stringify(masquee).includes('SECRET-TENU-A-L-ECART'));
      assert.ok(masquee.changements.some((c) => /tenus? à l'écart/.test(c.resume)), 'mention générique à la place du détail');

      const rv = await appeler('POST', '/api/brouillon/revue', {});
      assert.equal(rv.status, 201);
      const html = readFileSync(join(dossier, '.defar/revues', rv.corps.fichier), 'utf8');
      assertInerte(html);
      assert.ok(html.includes('tenus à l&#39;écart (détail masqué)') || html.includes('tenu à l&#39;écart'), 'mention générique');
      assert.ok(!html.includes('SECRET-TENU-A-L-ECART'));
      for (const s of tenus) {
        assert.ok(!html.includes(s.id), s.id);
        assert.ok(!html.includes(s.label.replace(/'/g, '&#39;')), s.label);
        for (const e of s.steps ?? []) if (e.label) assert.ok(!html.includes(e.label.replace(/'/g, '&#39;')), e.label);
      }
      assert.ok(!html.includes(`/scenarios/${rang}/`), 'pointeur vers un scénario tenu à l\'écart');
    });
  });
});

// ---- Navigateur ------------------------------------------------------------------------------------
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

test('navigateur : relire le brouillon, demander une revue, publier ; hors étapes signalé, sans défilement horizontal', { skip: raison }, async (t) => {
  const dossier = copie();
  await avecStudio(dossier, async ({ studio, appeler }) => {
    await dansLeBrouillon(appeler, RENOMMER, LIBELLE);
    const f = join(dossierBrouillon(dossier), 'app.json');
    const app = JSON.parse(readFileSync(f, 'utf8'));
    writeFileSync(f, JSON.stringify({ ...app, label: `${app.label} retouché` }, null, 2));
    let nav;
    try { nav = await playwright.chromium.launch(); } catch (e) { if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
    try {
      const page = await nav.newPage({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
      const problemes = [];
      page.on('pageerror', (e) => problemes.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
      await page.goto(`${studio.adresse}#/brouillon`);
      // Page Brouillon : le changement hors étapes est signalé, « Relire le brouillon » mène à la relecture.
      await page.locator('[data-hors-etapes]').waitFor();
      assert.match(await page.locator('[data-hors-etapes]').textContent(), /retouché/);
      await page.locator('wf-button[href="#/brouillon/revue"]').click();
      await page.waitForFunction(() => location.hash === '#/brouillon/revue');
      await page.locator('[data-etapes-lecture]').waitFor();
      assert.equal(await page.locator('[data-etape-lecture]').count(), 2);
      assert.equal(await page.locator('[data-hors-etapes]').count(), 1);
      assert.equal(await page.locator('[data-changement] wf-badge', { hasText: 'hors des étapes' }).count(), 1);
      // Menu : la relecture est une page du brouillon.
      assert.match(await page.locator('.wf-sidebar-link.is-active').textContent(), /Brouillon/);
      assert.match(await page.locator('.studio-barre').textContent(), /Relecture/);
      // « Ce que verra l'utilisateur » sur la différence finale, puis « Modèle ».
      await page.locator('[data-bilan-apercu]').waitFor({ timeout: 30000 });
      assert.match(await page.locator('[data-bilan-apercu]').textContent(), /écrans? touchés?/);
      await page.locator('wf-tabs [role="tab"]', { hasText: 'Modèle' }).click();
      await page.locator('[data-vues-metier]').waitFor();
      // Demander une revue : la page se télécharge et l'encart s'affiche.
      const bouton = page.locator('.studio-barre wf-button[data-action="revue-brouillon-demander"] button');
      const [telechargement] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), bouton.click()]);
      assert.match(telechargement.suggestedFilename(), /^brouillon-.+\.html$/);
      await page.locator('[data-revue-demandee]').waitFor();
      // À 390 px : rien ne déborde.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
      await page.setViewportSize({ width: 1360, height: 900 });
      // Publier depuis la relecture : le projet reçoit la différence, retour à la page Brouillon.
      await page.locator('[data-actions-relecture] wf-button[data-action="brouillon-publier"] button').click();
      await page.waitForFunction(() => location.hash === '#/brouillon');
      await page.locator('wf-alert[variant="success"]').first().waitFor({ timeout: 30000 });
      assert.equal(brouillonOuvert(dossier), null);
      assert.ok(readFileSync(join(dossier, SCENARIOS), 'utf8').includes('intitule'));
      assert.match(JSON.parse(readFileSync(join(dossier, 'app.json'), 'utf8')).label, /retouché/);
      // Sans brouillon, la relecture le dit.
      await page.goto(`${studio.adresse}#/brouillon/revue`);
      await page.locator('wf-empty[title="Aucun brouillon ouvert"]').waitFor();
      assert.deepEqual(problemes, []);
    } finally { await nav.close(); }
  }, { wf: WF });
});
