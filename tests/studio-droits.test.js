// Studio, étape 5 du chantier 14 (docs/conception-studio-echelle.md, décisions 8 et 12, sections 7 et 10) : droits
// vus par rôle applicatif (matrice transverse, un module déplié à la fois ; matrice d'un module avec « Portée » et
// « Paramètres » ; fiche d'un rôle applicatif), vues « Paramètres » et « Structures », chemin du cloisonnement d'une
// entité, « voir en tant que » (structure et portée effective de chaque rôle, sans rattachement simulé). Fiches et
// routes calculées sans navigateur ; parcours dans Chromium sur des copies temporaires des projets d'exemple et
// d'une variante de guichet-epreuve qui active l'organisation (copie faite par le test, l'exemple ne change pas).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { ficheElement } from '../src/studio/fiches.js';
import { indexDesUtilisations } from '../src/utilisations.js';
import { contexteDExecution } from '../src/studio/apercu.js';
import { arbreDesStructures, modeleAvecStructures, personneDuJeuDEssai } from '../src/studio/structures.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import * as S from '../src/studio/interface.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-droits-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (exemple, nom = exemple) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const espace = (d) => ouvrirEspace(d.startsWith('/') ? d : join(racine, 'examples', d), { catalogue: CATALOGUE });
const fiche = (e, element) => ficheElement(e, element, { index: indexDesUtilisations(e) });

/**
 * Variante en mémoire de guichet-epreuve (section 15) : organisation activée, rh-socle 1.5 (qui la déclare) et le
 * rôle acces:securite réservé au Site Nord et en dessous. Faite sur une copie : l'exemple ne change pas.
 */
function varianteGuichet(nom = 'guichet-organisation') {
  const d = copie('guichet-epreuve', nom);
  const lire = (f) => JSON.parse(readFileSync(join(d, f), 'utf8'));
  const ecrire = (f, x) => writeFileSync(join(d, f), `${JSON.stringify(x, null, 2)}\n`);
  const app = lire('app.json');
  app.activations = { organization: true };
  app.modules.catalog.find((m) => m.name === 'rh-socle').version = '^1.5';
  ecrire('app.json', app);
  const roles = lire('modules/acces/roles.json');
  roles.roles.securite.for = { structure: 'SITE-NORD', includeDescendants: true };
  ecrire('modules/acces/roles.json', roles);
  return d;
}

async function ouvrirStudio(dossier, options = {}) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (chemin, entetes = {}) => {
    const r = await fetch(studio.base + chemin, { headers: { 'x-defar-jeton': studio.jeton, ...entetes } });
    return { status: r.status, etag: r.headers.get('etag'), corps: r.status === 304 ? null : await r.json().catch(() => null) };
  };
  return { studio, appeler };
}

describe('droits par rôle applicatif (fiches)', () => {
  test('matrice des rôles applicatifs de guichet-epreuve : 12 colonnes, fonctionnalités par module, case = rôles de module', () => {
    const f = fiche(espace('guichet-epreuve'), { sorte: 'droitsApplication' });
    assert.equal(f.adresse, '#/modele/droits');
    assert.equal(f.colonnes.length, 12);
    assert.deepEqual(f.modules.map((m) => `${m.module}:${m.fonctionnalites.length}`), ['acces:5', 'finances:6', 'guichet:6', 'monetique:4', 'moyens:6', 'personnel:5', 'sante:4', 'rh-socle:3'], 'ordre de l\'index, celui de la colonne d\'objet');
    assert.ok(f.modules.every((m) => m.fonctionnalites.every((x) => x.cases.length === 12)));
    const guichet = f.modules.find((m) => m.module === 'guichet');
    const catalogue = guichet.fonctionnalites.find((x) => x.nom === 'catalogue-formulaires');
    const agent = f.colonnes.findIndex((c) => c.nom === 'agent');
    assert.deepEqual(catalogue.cases[agent].map((i) => guichet.roles[i].nom), ['usager']);
    assert.equal(f.modules.at(-1).catalogue, true, 'module du catalogue dont un rôle applicatif réunit des rôles');
    assert.deepEqual(f.sansRoleApplicatif, []);
  });

  test('matrice des rôles applicatifs de suivi-achats : 7 colonnes ; « Demander un achat » ouvert au chef de service par deux rôles', () => {
    const f = fiche(espace('suivi-achats'), { sorte: 'droitsApplication' });
    assert.deepEqual(f.colonnes.map((c) => c.nom), ['agent', 'chef-service', 'acheteur', 'controleur-budgetaire', 'directeur', 'magasinier', 'administrateur']);
    const achats = f.modules.find((m) => m.module === 'achats');
    const demander = achats.fonctionnalites.find((x) => x.nom === 'demander-achat');
    assert.deepEqual(demander.cases[1].map((i) => achats.roles[i].nom), ['demandeur', 'responsable']);
    assert.deepEqual(demander.cases[3], []);
  });

  test('matrice d\'un module : ni « Portée » ni « Paramètres » sur gestion-salles ; « Paramètres » sur conges ; les deux sur epreuve-cloisonnement', () => {
    const salles = fiche(espace('gestion-salles'), { sorte: 'droits', module: 'reservations' }).fonctionnalites;
    assert.equal(salles.avecPortee, undefined);
    assert.equal(salles.avecParametres, undefined);
    assert.ok(salles.lignes.every((l) => l.portee === undefined && l.parametres === undefined));
    const conges = fiche(espace('conges'), { sorte: 'droits', module: 'conges' }).fonctionnalites;
    assert.equal(conges.avecParametres, true);
    assert.equal(conges.avecPortee, undefined);
    const drh = conges.lignes.find((l) => l.role === 'drh');
    assert.ok(drh.parametres.apres, 'la DRH modifie un paramètre');
    assert.equal(conges.lignes.find((l) => l.role === 'demandeur').parametres.apres, null);
    const acces = fiche(espace('epreuve-cloisonnement'), { sorte: 'droits', module: 'acces' }).fonctionnalites;
    assert.equal(acces.avecPortee, true);
    assert.equal(acces.avecParametres, true);
    assert.equal(acces.lignes.find((l) => l.role === 'responsable-nord').parametres.apres, 'Délai de prévenance d\'une demande d\'accès');
  });

  test('fiche du rôle applicatif responsable-site : la portée ou la condition de chacun de ses trois rôles de module, sans portée résumée', () => {
    const f = fiche(espace('epreuve-cloisonnement'), { sorte: 'roleApplicatif', nom: 'responsable-site' });
    assert.deepEqual(f.roles.map((r) => r.phrase), [
      'Responsable du site Nord : réservé à « Site Nord »',
      'Demandeur du site Nord : réservé à « Site Nord » et en dessous',
      'Responsable des moyens d\'une structure : sa structure et en dessous',
    ]);
    assert.equal(f.portee, undefined);
    assert.deepEqual(f.fonctionnalites.map((m) => m.module), ['acces']);
    assert.deepEqual(f.fonctionnalites[0].fonctionnalites.find((x) => x.nom === 'demander-acces').roles.map((r) => r.nom), ['responsable-nord', 'demandeur-nord']);
  });

  test('chemin du cloisonnement : relation directe, chemin, et ligne cloisonnée d\'office par son parent', () => {
    const e = espace('epreuve-cloisonnement');
    const demande = fiche(e, { sorte: 'entite', module: 'acces', nom: 'DemandeMateriel' }).cloisonnement;
    assert.equal(demande.chemin, 'demandeur.structure');
    assert.deepEqual(demande.etapes.map((x) => `${x.entite}.${x.membre}`), ['DemandeMateriel.demandeur', 'Agent.structure']);
    assert.equal(demande.organisation.entite, 'Structure');
    assert.equal(demande.roles.find((r) => r.role === 'responsable-materiel').portee, 'Sa structure et en dessous');
    const ligne = fiche(e, { sorte: 'entite', module: 'acces', nom: 'LigneMateriel' }).cloisonnement;
    assert.deepEqual(ligne.etapes.map((x) => x.membre), ['demande', 'demandeur', 'structure']);
    assert.deepEqual([ligne.herite.entite, ligne.herite.relation], ['DemandeMateriel', 'lignes']);
    assert.ok(ligne.roles.length && ligne.roles.every((r) => r.parLeParent));
    assert.equal(fiche(espace('gestion-salles'), { sorte: 'entite', module: 'reservations', nom: 'Salle' }).cloisonnement, undefined);
  });

  test('compteur « Droits » : rôles applicatifs (suivi-achats 7, epreuve-cloisonnement 6, gestion-salles 3)', async () => {
    for (const [projet, attendu] of [['suivi-achats', 7], ['epreuve-cloisonnement', 6], ['gestion-salles', 3]]) {
      const { studio, appeler } = await ouvrirStudio(copie(projet, `compteur-${projet}`));
      try {
        const { corps: index } = await appeler('/api/modele/index');
        const projetCote = { modules: S.modulesDuModele(index), rolesApplicatifs: index.rolesApplicatifs };
        assert.equal(S.comptesModele(projetCote).droits, attendu, projet);
      } finally { await studio.fermer(); }
    }
  });
});

describe('structures et « voir en tant que »', () => {
  test('epreuve-cloisonnement : arbre du jeu d\'essai, rôles réservés, personas ; Léa voit la portée de chacun de ses rôles', async () => {
    const e = espace('epreuve-cloisonnement');
    assert.equal(modeleAvecStructures(e), true);
    assert.equal(modeleAvecStructures(espace('gestion-salles')), false);
    const c = await contexteDExecution(e, CATALOGUE);
    const a = arbreDesStructures(c);
    assert.deepEqual(a.racines, ['DG']);
    const nord = a.structures.find((x) => x.cle === 'SITE-NORD');
    assert.deepEqual([nord.niveauLabel, nord.parent, nord.enfants], ['Site', 'DG', ['ANT-SEC-N', 'ANT-LOG-N']]);
    assert.deepEqual(nord.reserves.map((r) => `${r.nom}${r.descendants ? '+' : ''}`), ['demandeur-nord+', 'chef-securite-nord+', 'responsable-nord']);
    const antenne = a.structures.find((x) => x.cle === 'ANT-LOG-N');
    assert.deepEqual(antenne.herites.map((r) => `${r.nom}<${r.depuis}`), ['demandeur-nord<SITE-NORD', 'chef-securite-nord<SITE-NORD']);
    assert.ok(antenne.personas.includes('lea'));
    const lea = personneDuJeuDEssai(c, e, 'lea');
    assert.equal(lea.structure.cle, 'ANT-LOG-N');
    const roles = lea.rolesApplicatifs.flatMap((g) => g.roles);
    const materiel = roles.find((r) => r.nom === 'demandeur-materiel');
    assert.equal(materiel.portee, 'Tout son niveau « Site »');
    assert.deepEqual(materiel.ensemble.structures, ['SITE-NORD', 'ANT-SEC-N', 'ANT-LOG-N']);
    assert.deepEqual(materiel.ensemble.libelles.slice(0, 1), ['Site Nord']);
    assert.equal(roles.find((r) => r.nom === 'demandeur-nord').vaut, true);
    // Paul, rattaché au site Sud : le rôle réservé au site Nord est écarté, rien n'est simulé.
    const paul = personneDuJeuDEssai(c, e, 'paul');
    const nordPourPaul = paul.rolesApplicatifs.flatMap((g) => g.roles).find((r) => r.nom === 'demandeur-nord');
    assert.deepEqual([nordPourPaul.vaut, nordPourPaul.ensemble], [false, null]);
    const controleur = personneDuJeuDEssai(c, e, 'nora').rolesApplicatifs.flatMap((g) => g.roles).find((r) => r.nom === 'controleur-materiel');
    assert.deepEqual(controleur?.ensemble, { tout: true });
  });

  test('variante de guichet-epreuve qui active l\'organisation : arbre de 27 structures, rôle réservé au Site Nord et ses antennes', async () => {
    const d = varianteGuichet();
    const e = espace(d);
    const c = await contexteDExecution(e, CATALOGUE);
    assert.equal(c.valide, true);
    const a = arbreDesStructures(c);
    assert.equal(a.structures.length, 27);
    assert.ok(a.racines.includes('DGE'));
    assert.deepEqual(a.structures.find((x) => x.cle === 'SITE-NORD').reserves.map((r) => r.nom), ['securite']);
    assert.deepEqual(a.structures.find((x) => x.cle === 'SECU-NORD').herites.map((r) => r.depuis), ['SITE-NORD']);
    assert.deepEqual(a.sansRattachement, []);
    assert.equal(fiche(e, { sorte: 'roleApplicatif', nom: 'chef-securite' }).roles.find((r) => r.nom === 'securite').reserve, 'réservé à « Site Nord » et en dessous');
  });

  test('GET /api/modele/structures (ETag, 304) et recherche des structures ; indisponible sans organisation', async () => {
    const { studio, appeler } = await ouvrirStudio(copie('epreuve-cloisonnement', 'api-structures'));
    try {
      const r = await appeler('/api/modele/structures');
      assert.equal(r.status, 200);
      assert.equal(r.corps.structures.length, 9);
      assert.ok(r.corps.structures.every((x) => x.id === undefined), 'sans identifiant technique');
      assert.equal(r.corps.personnes.lea.structure.cle, 'ANT-LOG-N');
      assert.equal(r.corps.personas.lea, 'Léa Garnier, agent de l\'antenne logistique du site Nord');
      assert.equal((await appeler('/api/modele/structures', { 'if-none-match': r.etag })).status, 304);
      const { corps: projet } = await appeler('/api/projet');
      assert.equal(projet.vues.structures, true);
      const { corps: trouve } = await appeler('/api/modele/recherche?q=nord');
      const structures = trouve.resultats.filter((x) => x.sorte === 'structure');
      assert.deepEqual(structures.map((x) => x.nom), ['SITE-NORD', 'ANT-SEC-N', 'ANT-LOG-N']);
      assert.equal(structures[0].adresse, '#/modele/structures/SITE-NORD');
    } finally { await studio.fermer(); }
    const salles = await ouvrirStudio(copie('gestion-salles', 'api-structures-salles'));
    try {
      const r = await salles.appeler('/api/modele/structures');
      assert.match(r.corps.indisponible, /organigramme/);
      assert.equal((await salles.appeler('/api/projet')).corps.vues.structures, undefined, 'clé absente sans organisation');
      assert.ok(!(await salles.appeler('/api/modele/recherche?q=salle')).corps.resultats.some((x) => x.sorte === 'structure'));
    } finally { await salles.studio.fermer(); }
  });

  test('« voir en tant que » dans l\'aperçu d\'un écran : la personne choisie, sa structure et ses portées ; personas groupés par structure', async () => {
    const { studio, appeler } = await ouvrirStudio(copie('epreuve-cloisonnement', 'apercu-personne'));
    try {
      const { corps: a } = await appeler('/api/modele/apercu?module=acces&fonctionnalite=demander-materiel&ecran=materiel-list&persona=zoe');
      assert.equal(a.personne.id, 'zoe');
      assert.equal(a.personne.structure.cle, 'SITE-SUD');
      const gestionnaire = a.personne.rolesApplicatifs.flatMap((g) => g.roles).find((r) => r.nom === 'gestionnaire-materiel');
      assert.deepEqual(gestionnaire.ensemble.structures, ['SITE-SUD', 'ANT-SEC-S']);
      assert.ok(a.personas.every((p) => p.structure !== undefined));
      assert.equal(a.personas[0].structure.cle, 'DG', 'dans l\'ordre de l\'arbre');
    } finally { await studio.fermer(); }
  });
});

describe('navigateur : droits, paramètres, structures', { skip: raison }, () => {
  let nav;
  before(async () => { if (avecNavigateur) nav = await playwright.chromium.launch(); });
  after(async () => { await nav?.close(); });
  const page = async (studio, adresse) => {
    const p = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = [];
    p.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    p.on('pageerror', (e) => problemes.push(e.message));
    await p.goto(`${studio.adresse}${adresse}`);
    return { p, problemes };
  };

  test('guichet-epreuve : matrice des rôles applicatifs, un module déplié à la fois, au clavier ; table qui défile dans son cadre', async () => {
    const { studio } = await ouvrirStudio(copie('guichet-epreuve', 'nav-guichet'), { wf: WF });
    try {
      const { p, problemes } = await page(studio, '#/modele/droits');
      await p.locator('[data-matrice-application-table]').waitFor();
      assert.equal((await p.locator('.wf-sidebar-link', { hasText: 'Droits' }).locator('.wf-sidebar-badge').textContent()).trim(), '12');
      // Premier module dans l'ordre de l'index (le même que la colonne d'objet) : « acces ».
      assert.deepEqual(await p.locator('[data-matrice-module][data-deplie]').evaluateAll((x) => x.map((e) => e.dataset.matriceModule)), ['acces']);
      assert.equal(await p.locator('[data-matrice-application-table] thead th').count(), 13);
      assert.equal(await p.locator('[data-matrice-application-table] tbody tr').count(), 5);
      assert.equal(await p.locator('[data-matrice-module]').count(), 8);
      // Un autre module : il se déplie, le précédent se replie, le focus reste sur son bouton.
      const bouton = p.locator('button[data-action="deplier-matrice"][data-module="finances"]');
      await bouton.focus();
      await p.keyboard.press('Enter');
      await p.locator('[data-matrice-module="finances"][data-deplie]').waitFor();
      assert.equal(await p.locator('[data-matrice-module][data-deplie]').count(), 1);
      assert.equal(await p.locator('button[data-module="acces"]').getAttribute('aria-expanded'), 'false');
      assert.equal(await p.evaluate(() => document.activeElement?.dataset.module), 'finances');
      // La table défile en largeur dans son cadre, nommé et atteignable au clavier ; la page, non.
      const cadre = p.locator('[data-matrice-module="finances"] .wf-table-scroll');
      assert.equal(await cadre.getAttribute('tabindex'), '0');
      assert.match(await cadre.getAttribute('aria-label'), /défile en largeur/);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      const noeuds = await p.evaluate(() => document.body.querySelectorAll('*').length);
      assert.ok(noeuds <= 1300, `${noeuds} nœuds`);
      assert.deepEqual(problemes, []);
    } finally { await studio.fermer(); }
  });

  test('suivi-achats : sept rôles applicatifs en colonnes, le module Achats déplié ; la fiche du rôle applicatif montre sa colonne', async () => {
    const { studio } = await ouvrirStudio(copie('suivi-achats', 'nav-achats'), { wf: WF });
    try {
      const { p, problemes } = await page(studio, '#/modele/droits');
      await p.locator('[data-matrice-application-table]').waitFor();
      assert.deepEqual(await p.locator('[data-matrice-module][data-deplie]').evaluateAll((x) => x.map((e) => e.dataset.matriceModule)), ['achats']);
      assert.equal(await p.locator('[data-matrice-application-table] thead th').count(), 8);
      assert.match(await p.locator('[data-matrice-application-table] tbody tr').first().textContent(), /Oui : Demandeur, Responsable de service/);
      await p.goto(`${studio.adresse}#/modele/droits/@application/chef-service`);
      await p.locator('[data-modele-role-applicatif="chef-service"] [data-colonne-role="achats"]').waitFor();
      assert.ok(await p.locator('[data-colonne-role="achats"] a', { hasText: 'Responsable de service' }).count() >= 1);
      assert.deepEqual(problemes, []);
    } finally { await studio.fermer(); }
  });

  test('conges : entrée « Paramètres » du menu et colonne « Paramètres » de la matrice du module', async () => {
    const { studio } = await ouvrirStudio(copie('conges', 'nav-conges'), { wf: WF });
    try {
      const { p, problemes } = await page(studio, '#/modele/droits/conges');
      await p.locator('[data-matrice-modele]').waitFor();
      const enTetes = await p.locator('[data-matrice-modele] thead th').allTextContents();
      assert.ok(enTetes.includes('Paramètres') && !enTetes.includes('Portée'), JSON.stringify(enTetes));
      const menu = await p.locator('wf-sidebar .wf-sidebar-link').allTextContents();
      assert.ok(menu.some((x) => x.includes('Paramètres')));
      assert.ok(!menu.some((x) => x.includes('Structures')), 'pas de structures sans organisation');
      await p.locator('wf-sidebar .wf-sidebar-link', { hasText: 'Paramètres' }).click();
      await p.waitForFunction(() => location.hash.startsWith('#/modele/parametres'));
      await p.locator('[data-colonne="parametres"] a[data-ligne-objet]').first().waitFor();
      assert.deepEqual(problemes, []);
    } finally { await studio.fermer(); }
  });

  test('epreuve-cloisonnement : vue « Structures » en arbre, fiche d\'une structure, « voir en tant que », chemin d\'une entité, recherche', async () => {
    const { studio } = await ouvrirStudio(copie('epreuve-cloisonnement', 'nav-structures'), { wf: WF });
    try {
      const { p, problemes } = await page(studio, '#/modele/droits/@application/responsable-site');
      await p.locator('[data-portees-role-applicatif]').waitFor();
      assert.equal(await p.locator('[data-portees-role-applicatif]').textContent(), 'Responsable du site Nord : réservé à « Site Nord » ; Demandeur du site Nord : réservé à « Site Nord » et en dessous ; Responsable des moyens d\'une structure : sa structure et en dessous.');
      // Matrice du module : « Portée », « Paramètres » et le badge « réservé à … ».
      await p.goto(`${studio.adresse}#/modele/droits/acces`);
      await p.locator('[data-matrice-modele]').waitFor();
      const enTetes = await p.locator('[data-matrice-modele] thead th').allTextContents();
      assert.deepEqual(enTetes.slice(0, 3), ['Rôle', 'Portée', 'Paramètres']);
      // Structures : l'arbre, en retrait selon la profondeur.
      await p.locator('wf-sidebar .wf-sidebar-link', { hasText: 'Structures' }).click();
      await p.locator('[data-resume-structures]').waitFor();
      const lignes = p.locator('[data-colonne="structures"] a[data-ligne-objet]');
      assert.equal(await lignes.count(), 9);
      const retraits = await lignes.evaluateAll((as) => as.map((a) => [a.dataset.profondeur, parseFloat(getComputedStyle(a).paddingLeft)]));
      assert.ok(retraits.find(([d]) => d === '2')[1] > retraits.find(([d]) => d === '0')[1], 'retrait selon la profondeur');
      await lignes.filter({ hasText: 'Site Nord' }).first().click();
      await p.waitForFunction(() => location.hash === '#/modele/structures/SITE-NORD');
      await p.locator('[data-modele-structure="SITE-NORD"] [data-roles-reserves]').waitFor();
      assert.match(await p.locator('[data-roles-reserves]').textContent(), /Responsable du site Nord/);
      // « Voir en tant que » : Inès, puis Théo ; la portée effective de chaque rôle.
      assert.match(await p.locator('.studio-personne').textContent(), /Inès Robert/);
      const choix = p.locator('wf-select[data-personne-structures] select');
      await choix.selectOption({ index: 1 });
      await p.waitForFunction(() => document.querySelector('.studio-personne')?.textContent.includes('Théo Picard'));
      assert.match(await p.locator('.studio-personne').textContent(), /portée : sa structure, soit Site Nord/);
      // Chemin du cloisonnement d'une entité.
      await p.goto(`${studio.adresse}#/modele/objets/acces/LigneMateriel`);
      await p.locator('[data-chemin-cloisonnement]').waitFor();
      assert.deepEqual(await p.locator('[data-chemin-cloisonnement] > li > a').allTextContents(), ['Ligne de matériel', 'Demande de matériel', 'Agent', 'Structure']);
      assert.match(await p.locator('[data-portees-entite]').textContent(), /par son parent/);
      // Recherche : une structure s'ouvre dans la vue « Structures ».
      await p.locator('wf-input[data-recherche] input').fill('antenne logistique');
      const resultat = p.locator('[data-recherche-groupe="structure"] a[data-resultat]', { hasText: 'Antenne logistique du site Nord' });
      await resultat.waitFor();
      assert.match(await resultat.textContent(), /Antenne · ANT-LOG-N/);
      await resultat.click();
      await p.waitForFunction(() => location.hash === '#/modele/structures/ANT-LOG-N');
      await p.locator('[data-modele-structure="ANT-LOG-N"]').waitFor();
      assert.equal(await p.locator('.wf-broken').count(), 0);
      assert.deepEqual(problemes, []);
    } finally { await studio.fermer(); }
  });

  test('variante organisée de guichet-epreuve : « Structures » au menu, arbre et « voir en tant que » d\'un chef sécurité', async () => {
    const { studio } = await ouvrirStudio(varianteGuichet('nav-guichet-organisation'), { wf: WF });
    try {
      const { p, problemes } = await page(studio, '#/modele/structures/SITE-NORD');
      await p.locator('[data-modele-structure="SITE-NORD"]').waitFor();
      assert.match(await p.locator('[data-roles-reserves]').textContent(), /Accord sécurité/);
      assert.equal(await p.locator('[data-colonne="structures"] wf-accordion[data-groupe]').count(), 2, 'une racine du catalogue, une du guichet');
      await p.goto(`${studio.adresse}#/modele/structures/SECU-SUD`);
      await p.locator('[data-modele-structure="SECU-SUD"]').waitFor();
      assert.equal(await p.locator('[data-modele-structure="SECU-SUD"] [data-roles-reserves]').count(), 0);
      assert.deepEqual(problemes, []);
    } finally { await studio.fermer(); }
  });
});
