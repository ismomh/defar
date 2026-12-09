// Studio à l'échelle (chantier 14, docs/conception-studio-echelle.md, décision 1, sections 4 et 15) : banc
// rejoué sur une copie temporaire de guichet-epreuve (le studio écrit sous .defar), comparé à la table des
// cibles de tests/studio-echelle/cibles.js. Chaque cible bloque à partir de l'étape dite (ETAPE avance avec le
// chantier) ; avant, la mesure est consignée sans bloquer. Les temps ne bloquent qu'au-delà de leur plafond.
// Mesures sans navigateur (API, parcours de l'assistant) : toujours. Mesures dans Chromium (vues, défilement
// horizontal, atteindre un élément, revue du renommage, redessin poussé) et signature du DOM des cinq projets
// de non-régression : avec Playwright et un clone de wf, exigés par DEFAR_NAVIGATEUR=obligatoire (job « Studio
// dans un navigateur »). DEFAR_MESURES=<fichier> écrit toutes les mesures et leurs verdicts (fichier joint au
// job). DEFAR_SIGNATURES=regenerer réécrit les signatures (tests/studio-echelle/signatures/<projet>.txt) : à
// faire quand une étape change le DOM d'une vue, en disant dans le commit ce qui change (section 4).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { demarrerStudio } from '../src/studio/serveur.js';
import {
  CATALOGUE, EPREUVE, FENETRE, NON_REGRESSION, RACINE, VUES,
  atteindre, attendreStable, changerLibelle, copierProjet, lireSignatures, mesurerRedessin, muterPourSignature, ouvrirStudio, premiereDifference, preparerPage, signaturesDuProjet, texteSignatures,
} from './studio-echelle/banc.js';
import { mesurerDansNavigateur, mesurerSansNavigateur } from './studio-echelle/mesures.js';
import { CIBLES, ETAPE, evaluerCibles, tableauCibles } from './studio-echelle/cibles.js';
import { DEMANDE, OPERATIONS, PERIMETRE } from './studio-exemple.js';

const WF = process.env.DEFAR_WF ?? join(RACINE, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
// DEFAR_NAVIGATEUR=obligatoire (intégration continue) : pas d'abandon silencieux, un manque fait échouer.
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;
const SIGNATURES = join(RACINE, 'tests/studio-echelle/signatures');
const regenerer = process.env.DEFAR_SIGNATURES === 'regenerer';

test('navigateur et wf présents quand ils sont exigés', { skip: obligatoire ? false : 'DEFAR_NAVIGATEUR=obligatoire non demandé' }, () => {
  assert.ok(playwright, 'Playwright introuvable');
  assert.ok(existsSync(join(WF, 'lib', 'wf.js')), `wf introuvable dans ${WF} (DEFAR_WF)`);
});

let temporaire;
const mesures = {};
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-echelle-')); });
after(() => {
  rmSync(temporaire, { recursive: true, force: true });
  if (process.env.DEFAR_MESURES && Object.keys(mesures).length) {
    mkdirSync(dirname(process.env.DEFAR_MESURES), { recursive: true });
    writeFileSync(process.env.DEFAR_MESURES, `${JSON.stringify({ projet: EPREUVE, etape: ETAPE, date: new Date().toISOString(), tempsJuges: jugerLesTemps, mesures, verdicts: evaluerCibles(mesures, ETAPE, { temps: jugerLesTemps }) }, null, 2)}\n`);
  }
});

async function navigateur() {
  if (obligatoire && !avecNavigateur) throw new Error(`Playwright ou wf (${WF}) absent alors que DEFAR_NAVIGATEUR=obligatoire`);
  return playwright.chromium.launch();
}

/** Juge les mesures : diagnostic lisible, et échec si une cible bloquante à cette étape ne tient pas. */
// Les temps ne se jugent que là où le banc tourne seul (job « Studio dans un navigateur ») : dans npm test, les
// autres fichiers tournent en même temps et les faussent ; ils y sont consignés sans bloquer.
const jugerLesTemps = obligatoire;
function juger(t, valeurs) {
  Object.assign(mesures, valeurs);
  const verdicts = evaluerCibles(valeurs, ETAPE, { temps: jugerLesTemps });
  t.diagnostic(tableauCibles(verdicts, ETAPE));
  const bloquants = verdicts.filter((v) => v.bloquant);
  assert.deepEqual(bloquants.map((v) => `${v.libelle} : ${v.valeur ?? 'non mesurée'} ${v.unite} (limite ${v.limite}, bloque dès l'étape ${v.bloqueDes})`), []);
  return verdicts;
}

test('table des cibles : une par mesure, étape et plafond lisibles', () => {
  const cles = CIBLES.map((c) => c.cle);
  assert.equal(new Set(cles).size, cles.length, 'une cible par clé');
  for (const c of CIBLES) {
    assert.ok(Number.isInteger(c.bloqueDes) && c.bloqueDes >= 1 && c.bloqueDes <= 9, `${c.cle} : étape de 1 à 9`);
    assert.equal(typeof c.cible, 'number', c.cle);
    // Un temps ne bloque qu'au-delà de trois fois la cible (décision 1) ; une taille, un compte, à la cible.
    if (c.unite === 'ms') assert.equal(c.plafond, 3 * c.cible, `${c.cle} : plafond de trois fois la cible`);
    else assert.equal(c.plafond, undefined, `${c.cle} : pas de plafond hors des temps`);
  }
  // Étapes de la section 4 : serveur 2, groupe « Modèle » 4 (Droits 5), revue 6, assistant 8.
  const etape = (cle) => CIBLES.find((c) => c.cle === cle).bloqueDes;
  assert.deepEqual([etape('api.projet.octets'), etape('api.index.octets'), etape('apercu.ms'), etape('vue.objets.noeuds'), etape('vue.droits.noeuds'), etape('atteindre.ecran.defilement'), etape('redessin.ms'), etape('revue.studio.noeuds'), etape('revue.export.octets'), etape('assistant.contexte.octets')], [2, 2, 2, 4, 5, 4, 4, 6, 6, 8]);
  // Le mécanisme : avant son étape, rien ne bloque ; à son étape, un temps bloque au-delà du plafond seulement,
  // une taille au-delà de la cible, une mesure absente toujours.
  const juge = (valeurs, etapeCourante) => Object.fromEntries(evaluerCibles(valeurs, etapeCourante).map((v) => [v.cle, [v.etat, v.bloquant]]));
  assert.deepEqual(juge({ 'api.projet.ms': 60, 'api.projet.octets': 9000, 'api.index.octets': null }, 1), { 'api.projet.ms': ['au-delà de la cible', false], 'api.projet.octets': ['dépasse', false], 'api.index.octets': ['non mesurée', false] });
  assert.deepEqual(juge({ 'api.projet.ms': 60, 'api.projet.octets': 9000, 'api.index.octets': null }, 2), { 'api.projet.ms': ['au-delà de la cible', false], 'api.projet.octets': ['dépasse', true], 'api.index.octets': ['non mesurée', true] });
  assert.deepEqual(juge({ 'api.projet.ms': 91 }, 2), { 'api.projet.ms': ['dépasse', true] });
  // Hors du job du navigateur, un temps est consigné sans bloquer ; une taille bloque toujours.
  assert.deepEqual(Object.fromEntries(evaluerCibles({ 'api.projet.ms': 91, 'api.projet.octets': 9000 }, 2, { temps: false }).map((v) => [v.cle, v.bloquant])), { 'api.projet.octets': true, 'api.projet.ms': false });
  assert.equal(ETAPE, 9, 'étape 9 du chantier 14 : documents, le chantier est réalisé');
  // À l'étape 8, les cibles de l'assistant bloquent à leur tour ; les étapes 7 et 9 n'ajoutent aucune cible :
  // à l'étape 9, toutes les cibles de la section 4 bloquent.
  const actives = (etape) => Object.fromEntries(evaluerCibles({ 'vue.objets.noeuds': 1, 'vue.droits.noeuds': 1, 'vue.droits.ms': 1, 'vue.droits.ecrans': 1, 'revue.studio.noeuds': 1, 'revue.export.octets': 1, 'assistant.contexte.octets': 1, 'assistant.resumeModule.octets': 1 }, etape).map((v) => [v.cle, v.actif]));
  const toutes = { 'vue.objets.noeuds': true, 'vue.droits.noeuds': true, 'vue.droits.ms': true, 'vue.droits.ecrans': true, 'revue.studio.noeuds': true, 'revue.export.octets': true };
  assert.deepEqual(actives(ETAPE), { ...toutes, 'assistant.contexte.octets': true, 'assistant.resumeModule.octets': true });
  assert.equal(CIBLES.filter((c) => c.bloqueDes === 7 || c.bloqueDes === 9).length, 0);
  assert.equal(CIBLES.filter((c) => c.bloqueDes > ETAPE).length, 0, 'aucune cible ne reste à venir');
  assert.deepEqual(actives(8), actives(ETAPE));
  assert.deepEqual(actives(7), { ...toutes, 'assistant.contexte.octets': false, 'assistant.resumeModule.octets': false });
  assert.deepEqual(actives(6), actives(7));
  assert.deepEqual(actives(5), { ...toutes, 'revue.studio.noeuds': false, 'revue.export.octets': false, 'assistant.contexte.octets': false, 'assistant.resumeModule.octets': false });
  assert.deepEqual(actives(4), { ...toutes, 'vue.droits.noeuds': false, 'vue.droits.ms': false, 'vue.droits.ecrans': false, 'revue.studio.noeuds': false, 'revue.export.octets': false, 'assistant.contexte.octets': false, 'assistant.resumeModule.octets': false });
  // Acquis de la section 4 gardés depuis la relecture des étapes 2 et 3 : bloquants dès l'étape 1.
  for (const cle of ['vue.besoin.ms', 'scenarios.jouer.ms', 'page.tas.octets']) assert.deepEqual([etape(cle), CIBLES.find((c) => c.cle === cle).invariant], [1, true], cle);
  assert.deepEqual([etape('apercu.apresEcriture.ms'), etape('api.projet.apresEcriture.ms')], [2, 2]);
});

test(`mesures sans navigateur sur ${EPREUVE} : API du studio et parcours de l'assistant`, async (t) => {
  const dossier = copierProjet(EPREUVE, join(temporaire, 'sans-navigateur'));
  const v = await mesurerSansNavigateur({ projet: EPREUVE, dossier, catalogue: CATALOGUE, demarrerStudio });
  juger(t, v);
  // Étape 2 : résumé réduit, index, fiches et droits d'un module servis ; étape 4 : /api/modele retiré (section 15).
  for (const cle of ['api.projet.octets', 'api.index.octets', 'api.fiche.octets', 'api.droitsModule.octets']) assert.equal(typeof v[cle], 'number', cle);
  t.diagnostic(`fiche la plus lourde : ${v['api.fiche.element']} ; droits du module ${v['api.droitsModule.module']}`);
  assert.equal(v['api.modele.status'], 404, '/api/modele, qui rendait tout le modèle, est retiré à l\'étape 4');
  // Étape 8 : résultats en JSON compact, résumé filtré par module, fiche de l'entité au lieu du domaine entier.
  assert.ok(v['assistant.contexteFichiersIndente.octets'] > v['assistant.contexteFichiers.octets'], 'le compact est plus court que l\'indenté');
  assert.ok(v['assistant.contexte.octets'] < v['assistant.contexteFichiers.octets'], 'lire au grain de l\'élément coûte moins que les fichiers entiers');
  assert.ok(v['assistant.resumeModule.octets'] < v['assistant.resume.octets'] / 4, 'le résumé d\'un module est bien plus court que celui du projet');
  t.diagnostic(`parcours de l'assistant : ${v['assistant.contexte.octets']} octets (fichiers entiers : ${v['assistant.contexteFichiers.octets']} en compact, ${v['assistant.contexteFichiersIndente.octets']} indenté) ; résumé du module ${v['assistant.resumeModule.octets']}`);
});

test(`mesures dans le navigateur sur ${EPREUVE} : vues, défilement, atteindre, revue, redessin`, { skip: raison }, async (t) => {
  const dossier = copierProjet(EPREUVE, join(temporaire, 'navigateur'));
  const v = await mesurerDansNavigateur({ projet: EPREUVE, dossier, catalogue: CATALOGUE, wf: WF, demarrerStudio, chromium: { launch: navigateur } });
  juger(t, v);
  if (v['page.erreurs']) t.diagnostic(`erreurs de la page : ${v['page.erreursDetail'].join(' ; ')}`);
  // Étape 4 : la colonne d'objet défile dans son cadre, la fiche s'ouvre dans le détail collant ; la recherche
  // atteint l'élément en deux actions.
  assert.equal(v['atteindre.entite.nombre'] >= 45 && v['atteindre.ecran.nombre'] >= 68, true, 'le projet d\'épreuve a 45 entités et 68 écrans au moins');
  assert.deepEqual([v['atteindre.entite.defilement'], v['atteindre.ecran.defilement']], [0, 0], 'aucun défilement de page');
  assert.ok(v['atteindre.entite.clics'] <= 3 && v['atteindre.ecran.clics'] <= 3, 'trois clics au plus');
  assert.deepEqual([v['atteindre.entite.recherche'], v['atteindre.ecran.recherche']], [2, 2], 'deux actions par la recherche');
});

test('redessin poussé : position de défilement et détails dépliés (studio.md, « Limites »)', { skip: raison }, async (t) => {
  // Revérification de la section 2 : la page redessinée sur événement garde-t-elle la position de défilement
  // et un détail déplié ? Depuis l'étape 4, la page ne défile plus (la colonne d'objet et la fiche défilent dans
  // leur cadre) : on vérifie la position de la colonne d'objet de « Objets gérés » sur guichet-epreuve, et le
  // détail technique déplié de la fiche d'un automatisme de conges.
  const guichet = copierProjet(EPREUVE, join(temporaire, 'redessin-guichet'));
  const conges = copierProjet('conges', join(temporaire, 'redessin-conges'));
  const nav = await navigateur();
  const ouverts = [];
  try {
    const mesurer = async (dossier, options) => {
      const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
      ouverts.push(studio);
      const page = await nav.newPage({ viewport: FENETRE });
      await preparerPage(page);
      await ouvrirStudio(page, studio);
      return mesurerRedessin(page, dossier, options);
    };
    const defilement = await mesurer(guichet, { adresse: '#/modele/objets/acces', fichier: 'modules/acces/domain.json', colonne: 600 });
    const details = await mesurer(conges, { adresse: '#/modele/automatismes/conges/saisir-demandes/classement', fichier: 'modules/conges/features/saisir-demandes/classement.json', modifier: changerLibelle, defilement: 0, details: '[data-modele-detail] details' });
    t.diagnostic(`défilement ${defilement.defilementAvant} px avant, ${defilement.defilementApres} px après ; détail déplié avant : ${details.detailsOuvertAvant}, après : ${details.detailsOuvertApres}`);
    Object.assign(mesures, { 'redessin.verification.defilementAvant': defilement.defilementAvant, 'redessin.verification.defilementApres': defilement.defilementApres, 'redessin.verification.detailsOuvertApres': details.detailsOuvertApres });
    // Constat du 9 décembre 2026 : la position était gardée (la page garde sa hauteur), le détail déplié perdu
    // (toute la page était redessinée). Depuis le dessin par zone (étape 3), le contenu redessiné sur la même
    // adresse rend aussi à l'analyste ce qu'il avait déplié.
    assert.equal(defilement.defilementApres, defilement.defilementAvant, 'la position de défilement est gardée');
    assert.ok(defilement.colonneAvant > 0 && defilement.colonneApres === defilement.colonneAvant, `la colonne d'objet garde sa position (${defilement.colonneAvant} → ${defilement.colonneApres})`);
    assert.equal(details.detailsOuvertAvant, true, 'un détail est ouvert avant le redessin');
    assert.equal(details.detailsOuvertApres, true, 'le détail déplié l\'est encore après le redessin (étape 3)');
  } finally {
    await nav.close();
    for (const s of ouverts) await s.fermer();
  }
});

test('dessin par zone : un événement qui ne touche pas la vue ne redessine que le menu, sans relire le modèle', { skip: raison }, async (t) => {
  // Étape 3 (décision 7) : la barre du haut, le menu et le contenu se dessinent chacun à part. Une proposition
  // préparée hors de la page (événement « propositions » du flux) change le compteur du menu, rien d'autre : le
  // contenu de la vue « Objets gérés » reste le même nœud (détails, focus et défilement compris), et ni l'index
  // ni la fiche ouverte ne sont relus, l'empreinte de l'espace n'ayant pas changé.
  const dossier = copierProjet('gestion-salles', join(temporaire, 'zones'));
  const nav = await navigateur();
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  try {
    const page = await nav.newPage({ viewport: FENETRE });
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    await preparerPage(page);
    await ouvrirStudio(page, studio, '#/modele/objets/reservations/Reservation');
    await page.evaluate(() => {
      window.__zones = { contenu: document.querySelector('main.wf-layout-main > *'), barre: document.querySelector('header.wf-layout-header > .studio-barre'), menu: document.querySelector('aside.wf-layout-sidebar > wf-sidebar') };
      window.__zones.contenu.querySelector('details')?.setAttribute('open', '');
    });
    const relues = [];
    page.on('response', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/') && u.pathname !== '/api/flux') relues.push(u.pathname); });
    const r = await fetch(`${studio.base}/api/propositions`, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: JSON.stringify({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS }) });
    assert.equal(r.status, 201);
    await page.waitForFunction(() => document.querySelector('aside.wf-layout-sidebar > wf-sidebar') !== window.__zones.menu, null, { timeout: 15000 });
    await attendreStable(page);
    const apres = await page.evaluate(() => ({
      contenu: window.__zones.contenu.isConnected,
      barre: window.__zones.barre.isConnected,
      menu: window.__zones.menu.isConnected,
      propositions: document.querySelector('aside.wf-layout-sidebar a[href="#/propositions"]')?.textContent.trim(),
    }));
    t.diagnostic(`après l'événement : ${JSON.stringify(apres)} ; routes relues : ${relues.join(', ')}`);
    assert.deepEqual({ contenu: apres.contenu, barre: apres.barre, menu: apres.menu }, { contenu: true, barre: true, menu: false });
    assert.match(apres.propositions, /1/, 'le compteur du menu compte la proposition');
    assert.ok(!relues.includes('/api/modele/element') && !relues.includes('/api/modele/index'), `ni la fiche ni l'index relus : ${relues.join(', ')}`);
    assert.deepEqual(erreurs, []);
    await page.close();
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

// Projets signés : les cinq de non-régression (douze vues, puis les états chargés de signaturesDuProjet), et
// gestion-salles rendu invalide (vue « Anomalies » avec des lignes, écran choisi, proposition en attente et sa revue).
const SIGNES = [...NON_REGRESSION.map((p) => ({ nom: p, source: p, mutee: false })), { nom: 'gestion-salles-mutee', source: 'gestion-salles', mutee: true }];

test('atteindre : des clics joués et comptés, null quand l\'élément visé n\'est pas atteint', { skip: raison }, async (t) => {
  // Relecture des étapes 2 et 3 : les clics d'« atteindre » sont comptés sur les gestes que Playwright joue, et ne
  // valent un nombre que si l'élément visé est atteint. Sur gestion-salles (3 entités, 7 écrans), ni la 45e entité
  // ni le 68e écran n'existent : null, qui bloque ; la 2e entité et le 3e écran sont atteints, en deux clics (le
  // menu, puis la ligne : le seul groupe de la colonne est ouvert), et en deux actions par la recherche.
  const dossier = copierProjet('gestion-salles', join(temporaire, 'atteindre'));
  const nav = await navigateur();
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
  try {
    const page = await nav.newPage({ viewport: FENETRE });
    await preparerPage(page);
    await ouvrirStudio(page, studio);
    const loin = await atteindre(page);
    t.diagnostic(JSON.stringify(loin));
    assert.deepEqual([loin.entite.clics, loin.ecran.clics], [null, null]);
    const pres = await atteindre(page, { entite: 2, ecran: 3 });
    assert.deepEqual([pres.entite.clics, pres.ecran.clics, pres.entite.recherche, pres.ecran.recherche, pres.entite.defilement, pres.ecran.defilement], [2, 2, 2, 2, 0, 0], JSON.stringify(pres));
    await page.close();
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

test('signature du DOM des vues des cinq projets de non-régression, états chargés et projet muté compris', { skip: raison }, async (t) => {
  const nav = await navigateur();
  try {
    for (const { nom: projet, source, mutee } of SIGNES) {
      const dossier = copierProjet(source, join(temporaire, `signature-${projet}`));
      if (mutee) muterPourSignature(dossier);
      const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF, moteur: 'simule' });
      try {
        const page = await nav.newPage({ viewport: FENETRE });
        const erreurs = [];
        page.on('pageerror', (e) => erreurs.push(e.message));
        await preparerPage(page);
        await ouvrirStudio(page, studio);
        const obtenues = await signaturesDuProjet(page, studio, dossier, { vues: VUES, mutee });
        await page.close();
        assert.deepEqual(erreurs, [], `${projet} : erreurs de la page`);
        const fichier = join(SIGNATURES, `${projet}.txt`);
        if (regenerer || !existsSync(fichier)) {
          mkdirSync(SIGNATURES, { recursive: true });
          writeFileSync(fichier, texteSignatures(obtenues));
          t.diagnostic(`signatures de ${projet} écrites (${fichier})`);
          if (!regenerer) assert.fail(`signatures de ${projet} absentes : écrites, à relire et à ranger avec le test`);
          continue;
        }
        const attendues = lireSignatures(readFileSync(fichier, 'utf8'));
        assert.deepEqual(Object.keys(obtenues), Object.keys(attendues), `${projet} : mêmes vues`);
        for (const [vue, s] of Object.entries(obtenues)) {
          const d = premiereDifference(attendues[vue].lignes, s.lignes);
          assert.equal(d, null, d && `${projet}, vue ${vue} : le DOM a changé à la ligne ${d.ligne}\n  attendu : ${d.attendu}\n  obtenu  : ${d.obtenu}\n(DEFAR_SIGNATURES=regenerer si le changement est voulu, en le disant dans le commit)`);
          assert.equal(s.empreinte, attendues[vue].empreinte, `${projet}, vue ${vue}`);
        }
      } finally { await studio.fermer(); }
    }
  } finally { await nav.close(); }
});
