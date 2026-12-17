// Aller-retour des écrans avec l'éditeur de wf (src/ecrans-wf.js, bin/ecrans-wf.js) : export, lookup,
// import sans perte, import d'une modification, refus d'une modification invalide ; avec un clone de wf
// (../wf ou DEFAR_WF), validation par validateApp et génération sans avertissement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { cp, mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { exporterEcrans, importerEcrans, noterExport, lireTraceExport, entreeDeLookup, egauxJson, ErreurEcransWf, VOCABULAIRE, FICHIER_VOCABULAIRE } from '../src/ecrans-wf.js';
import { empreinteElement } from '../src/empreintes.js';
import { ATTRIBUTS_PLATEFORME, ATTRIBUTS_FIELD, validerProjet } from '../src/validateur.js';
import { brouillonOuvert, dossierBrouillon } from '../src/assistant/brouillon.js';
import { ouvrirSession } from '../src/assistant/outils.js';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SALLES = join(RACINE, 'examples', 'gestion-salles');
const ACHATS = join(RACINE, 'examples', 'suivi-achats');
const CONGES = join(RACINE, 'examples', 'conges');
const CATALOGUE = join(RACINE, 'examples', 'catalogue');
const WF = process.env.DEFAR_WF ?? join(RACINE, '..', 'wf');

/** Contenu de tous les fichiers d'un dossier (chemin relatif → texte). */
function instantane(dossier) {
  const sortie = new Map();
  const parcourir = (rep) => {
    for (const nom of readdirSync(rep).sort()) {
      const chemin = join(rep, nom);
      if (statSync(chemin).isDirectory()) parcourir(chemin);
      else sortie.set(relative(dossier, chemin), readFileSync(chemin, 'utf8'));
    }
  };
  parcourir(dossier);
  return sortie;
}

/** Copie d'un projet d'exemple dans un dossier temporaire, passée à fn, puis supprimée. */
async function surCopie(source, fn) {
  const dossier = await mkdtemp(join(tmpdir(), 'defar-ecrans-wf-'));
  try {
    await cp(source, dossier, { recursive: true });
    return await fn(dossier);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
}

const salles = await exporterEcrans({ dossier: SALLES, catalogue: CATALOGUE });
const achats = await exporterEcrans({ dossier: ACHATS, catalogue: CATALOGUE });
const appDe = (r, module) => r.applications.find((a) => a.module === module).application;
const ecranDe = (app, id) => app.screens.find((s) => s.file === `${id}.html`);

test('une application wf par module local, avec le vocabulaire de defar', () => {
  assert.deepEqual(salles.fichiers.map((f) => f.chemin), ['reservations/app.json', `reservations/${FICHIER_VOCABULAIRE}`]);
  assert.deepEqual(achats.applications.map((a) => a.module), ['achats', 'budget']);
  const app = appDe(salles, 'reservations');
  assert.deepEqual(app.extensions, [FICHIER_VOCABULAIRE]);
  assert.deepEqual(JSON.parse(salles.fichiers[1].contenu), VOCABULAIRE);
  assert.deepEqual(app.screens.map((s) => s.file).sort(), ['planning-salles.html', 'reservation-detail.html', 'reservation-list.html', 'reservation-validation.html', 'salle-detail.html', 'salle-list.html', 'type-salle-list.html']);
  // Menu : groupe = fonctionnalité, icône de l'entrée de menu.
  assert.equal(ecranDe(app, 'reservation-list').group, 'Réserver une salle');
  assert.equal(ecranDe(app, 'reservation-list').icon, 'calendar');
});

test('les écrans sont exportés tels qu\'écrits (field, bind, transition, roles…)', () => {
  const app = appDe(salles, 'reservations');
  for (const s of app.screens) {
    const fichier = readdirSync(join(SALLES, 'modules/reservations/features'))
      .map((f) => join(SALLES, 'modules/reservations/features', f, 'screens', s.file.replace(/\.html$/, '.json')))
      .find(existsSync);
    const doc = JSON.parse(readFileSync(fichier, 'utf8'));
    assert.deepEqual(s.content, doc.content, s.file);
    assert.equal(s.title, doc.title);
  }
  assert.ok(JSON.stringify(ecranDe(app, 'reservation-detail').content).includes('"transition":"soumettre"'));
});

test('lookup calculé depuis le domaine, relatif à l\'entité de l\'écran', () => {
  const { bind } = ecranDe(appDe(salles, 'reservations'), 'reservation-detail').lookup;
  assert.deepEqual(bind.statut, { label: 'Statut', readonly: true, as: 'select', options: ['Brouillon', 'Soumise', 'Validée', 'Rejetée', 'Annulée'] });
  assert.deepEqual(bind.salle, { label: 'Salle', required: true, as: 'select' });
  assert.deepEqual(bind.debut, { label: 'Début', required: true, as: 'input', type: 'datetime-local' });
  assert.equal(bind.duree.readonly, true);
  assert.equal(bind.commentaire.rows, 3);
  // Chemins des colonnes d'un tableau (à travers une relation, vers une entité d'un autre module).
  const validation = ecranDe(appDe(salles, 'reservations'), 'reservation-validation').lookup.bind;
  const chemin = Object.keys(validation).find((k) => k.startsWith('demandeur.'));
  assert.ok(chemin, 'chemin demandeur.…');
  assert.equal(validation[chemin].readonly, true);
  // Tableau de bord sans entité : chemins relatifs à l'entité du composant.
  const tableau = ecranDe(appDe(achats, 'budget'), 'budget-tableau-de-bord');
  assert.ok(tableau.lookup && Object.keys(tableau.lookup.bind).length > 0);
});

test('lookup des colonnes d\'agrégat : un libellé neutre par regroupement et par mesure', async () => {
  const conges = await exporterEcrans({ dossier: CONGES, catalogue: CATALOGUE });
  const { lookup } = ecranDe(appDe(conges, 'conges'), 'tableau-absences');
  assert.deepEqual(lookup.group['agent.structure'], { label: 'Structure' });
  assert.deepEqual(lookup.group['year:dateDebut'], { label: 'Date de début (année)' });
  assert.deepEqual(lookup.measure, { 'countDistinct:agent': { label: 'Agent (valeurs distinctes)' }, 'sum:joursOuvres': { label: 'Jours ouvrés (total)' }, count: { label: 'Nombre' } });
});

test('options d\'énumération échappées pour une liste de wf', () => {
  const modele = { entities: { 'm:E': { members: { e: { kind: 'attribute', type: 'enum', name: 'e', label: 'E', enum: 'm:X' } } } }, enums: { 'm:X': { values: [{ code: 'A', label: 'Achats | Ventes' }, { code: 'B', label: '*B' }] } } };
  assert.deepEqual(entreeDeLookup(modele, 'm:E', 'e').options, ['Achats \\| Ventes', '\\*B']);
  assert.equal(entreeDeLookup(modele, 'm:E', 'inconnu'), null);
});

test('vocabulaire aligné sur les ajouts de la plateforme acceptés par le validateur', () => {
  assert.deepEqual(new Set(Object.keys(VOCABULAIRE.attributes['*'])), ATTRIBUTS_PLATEFORME);
  const field = new Set([...Object.keys(VOCABULAIRE.components.field.attributes), ...Object.keys(VOCABULAIRE.attributes['*'])]);
  for (const a of ATTRIBUTS_FIELD) assert.ok(field.has(a), a);
  assert.deepEqual(VOCABULAIRE.components.field.required, ['bind']);
});

for (const [nom, source] of [['gestion-salles', SALLES], ['suivi-achats', ACHATS], ['conges', CONGES]]) {
  test(`${nom} : export puis import sans modification = aucun fichier changé`, () => surCopie(source, async (dossier) => {
    const avant = instantane(dossier);
    const { applications } = await exporterEcrans({ dossier, catalogue: CATALOGUE });
    for (const { application } of applications) {
      // Passage par le texte, comme après une sauvegarde de l'éditeur, et clés réordonnées.
      const relue = JSON.parse(JSON.stringify(application));
      relue.screens = relue.screens.map((s) => Object.fromEntries(Object.entries(s).reverse()));
      const r = await importerEcrans({ dossier, catalogue: CATALOGUE, application: relue });
      assert.deepEqual(r.operations, []);
      assert.deepEqual(r.avertissements, []);
    }
    assert.deepEqual(instantane(dossier), avant);
  }));
}

test('import d\'un écran modifié dans l\'éditeur : écrit dans le brouillon ouvert d\'office, une étape de l\'éditeur de wireframes', () => surCopie(SALLES, async (dossier) => {
  const avant = instantane(dossier);
  const app = structuredClone(appDe(await exporterEcrans({ dossier, catalogue: CATALOGUE }), 'reservations'));
  const ecran = ecranDe(app, 'salle-detail');
  ecran.title = 'Fiche salle';
  ecran.content.push({ alert: { variant: 'info', content: 'Les salles fermées ne sont plus proposées.' } });
  const r = await importerEcrans({ dossier, catalogue: CATALOGUE, application: app });
  assert.equal(r.module, 'reservations');
  assert.deepEqual(r.operations.map((o) => [o.op, o.chemin]), [['remplacer', '/title'], ['remplacer', '/content']]);
  const fichier = 'modules/reservations/features/gerer-salles/screens/salle-detail.json';
  assert.deepEqual(r.ecrits, [fichier]);
  // Le projet n'est pas touché : l'import écrit dans le brouillon, ouvert d'office (décision 5).
  const apres = instantane(dossier);
  for (const [chemin, texte] of avant) assert.equal(apres.get(chemin), texte, chemin);
  const fiche = brouillonOuvert(dossier);
  assert.ok(fiche, 'un brouillon est ouvert');
  assert.equal(r.brouillon, fiche.id);
  assert.deepEqual(fiche.etapes.map((e) => [e.numero, e.source, e.proposition]), [[1, 'ecrans-wf', r.proposition]]);
  assert.equal(r.etape, 1);
  const copie = dossierBrouillon(dossier);
  const doc = JSON.parse(readFileSync(join(copie, fichier), 'utf8'));
  assert.equal(doc.title, 'Fiche salle');
  assert.deepEqual(doc.content, ecran.content);
  assert.equal(doc.template, JSON.parse(avant.get(fichier)).template);
  assert.equal((await validerProjet(copie, { catalogue: CATALOGUE })).valide, true);
  // L'export lit le brouillon ouvert : réexport puis import, plus rien à faire.
  const encore = await importerEcrans({ dossier, catalogue: CATALOGUE, application: appDe(await exporterEcrans({ dossier, catalogue: CATALOGUE }), 'reservations') });
  assert.deepEqual(encore.operations, []);
  // Un second import va dans le même brouillon, comme une étape de plus.
  ecranDe(app, 'salle-detail').title = 'Fiche de la salle';
  const suite = await importerEcrans({ dossier, catalogue: CATALOGUE, application: app });
  assert.equal(suite.brouillon, fiche.id);
  assert.equal(suite.etape, 2);
  assert.equal(JSON.parse(readFileSync(join(copie, fichier), 'utf8')).title, 'Fiche de la salle');
  assert.ok(!readdirSync(join(dossier, '.defar')).some((f) => f.startsWith('ecriture.')), 'ni verrou ni intention ne restent');
}));

test('import refusé si les écrans rendent le projet invalide : rien n\'est écrit', () => surCopie(SALLES, async (dossier) => {
  const avant = instantane(dossier);
  const app = structuredClone(appDe(await exporterEcrans({ dossier, catalogue: CATALOGUE }), 'reservations'));
  ecranDe(app, 'salle-detail').content.push({ field: { bind: 'etage' } });
  await assert.rejects(importerEcrans({ dossier, catalogue: CATALOGUE, application: app }), (e) => {
    assert.ok(e instanceof ErreurEcransWf);
    assert.match(e.message, /invalide/);
    assert.ok(e.anomalies.some((a) => a.code === 'reference-inconnue' && a.fichier.endsWith('salle-detail.json')));
    return true;
  });
  assert.deepEqual(instantane(dossier), avant);
  assert.equal(brouillonOuvert(dossier), null, 'aucun brouillon ouvert pour un import refusé');
  // Brouillon ouvert : l'erreur introduite est toujours refusée, et le brouillon n'a pas d'étape de plus.
  await ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' }).ouvrirBrouillon('Essai');
  const copie = instantane(dossierBrouillon(dossier));
  await assert.rejects(importerEcrans({ dossier, catalogue: CATALOGUE, application: app }), /invalide/);
  assert.deepEqual(instantane(dossierBrouillon(dossier)), copie);
  assert.deepEqual(brouillonOuvert(dossier).etapes, []);
}));

test('import : écran inconnu refusé, menu et lookup modifiés ignorés avec un avertissement, écran absent non supprimé', () => surCopie(SALLES, async (dossier) => {
  const app = structuredClone(appDe(await exporterEcrans({ dossier, catalogue: CATALOGUE }), 'reservations'));
  const inconnu = structuredClone(app);
  inconnu.screens.push({ file: 'planning.html', title: 'Planning', content: [] });
  await assert.rejects(importerEcrans({ dossier, catalogue: CATALOGUE, application: inconnu, module: 'reservations' }), /n'existe pas dans le module « reservations »/);
  ecranDe(app, 'salle-list').icon = 'home';
  delete ecranDe(app, 'salle-detail').lookup;
  app.screens = app.screens.filter((s) => s.file !== 'type-salle-list.html');
  const avant = instantane(dossier);
  const r = await importerEcrans({ dossier, catalogue: CATALOGUE, application: app, ecrire: false });
  assert.deepEqual(r.operations, []);
  assert.equal(r.avertissements.length, 3, r.avertissements.join('\n'));
  assert.ok(r.avertissements.some((a) => a.startsWith('salle-list : « icon »')));
  assert.ok(r.avertissements.some((a) => a.startsWith('type-salle-list : absent')));
  assert.deepEqual(instantane(dossier), avant);
}));

test('égalité JSON sans l\'ordre des clés', () => {
  assert.ok(egauxJson({ a: 1, b: [1, { c: 2, d: 3 }] }, { b: [1, { d: 3, c: 2 }], a: 1 }));
  assert.ok(!egauxJson({ a: 1 }, { a: 1, b: undefined }));
  assert.ok(!egauxJson([1, 2], [2, 1]));
});

// ---- Avec un clone de wf (../wf ou DEFAR_WF) : validateApp et générateur sans avertissement -------------

const avecWf = existsSync(join(WF, 'scripts', 'extensions.mjs')) && existsSync(join(WF, 'scripts', 'generate.mjs')) && existsSync(join(WF, 'wf-app.schema.json'));

test('avec wf : applications exportées valides (validateApp) et générées sans avertissement', { skip: avecWf ? false : `wf absent (${WF}) : DEFAR_WF pour l'indiquer` }, async () => {
  const { mergeExtensions, validateApp } = await import(pathToFileURL(join(WF, 'scripts', 'extensions.mjs')).href);
  const { generateApp } = await import(pathToFileURL(join(WF, 'scripts', 'generate.mjs')).href);
  const base = JSON.parse(readFileSync(join(WF, 'wf-app.schema.json'), 'utf8'));
  const sortie = await mkdtemp(join(tmpdir(), 'defar-ecrans-wf-gen-'));
  try {
    for (const [nom, r] of [['gestion-salles', salles], ['suivi-achats', achats]]) {
      for (const f of r.fichiers) {
        await mkdir(dirname(join(sortie, nom, f.chemin)), { recursive: true });
        await writeFile(join(sortie, nom, f.chemin), f.contenu);
      }
      for (const { module, application } of r.applications) {
        assert.deepEqual(validateApp(application, base, mergeExtensions([VOCABULAIRE])), [], `${nom}/${module}`);
        const { files, warnings } = await generateApp(join(sortie, nom, module, 'app.json'));
        assert.deepEqual(warnings, [], `${nom}/${module}`);
        assert.ok(files.length >= application.screens.length);
        // Un field est rendu par son repli, avec les marques qui permettent à l'éditeur de retrouver le JSON.
        const pages = files.map((g) => g.content).join('\n');
        assert.match(pages, /data-wf-ext="field"/);
      }
    }
  } finally {
    await rm(sortie, { recursive: true, force: true });
  }
});

test('import après une retouche de l\'écran dans le studio depuis l\'export : refusé s\'il défairait la retouche ; un écran que wf n\'a pas touché est gardé (relecture de l\'étape 9)', () => surCopie(SALLES, async (dossier) => {
  const PTR = '/content/1/columns/content/0/card/content/2';
  const FICHIER = 'modules/reservations/features/gerer-salles/screens/salle-detail.json';
  const lire = () => JSON.parse(readFileSync(join(dossierBrouillon(dossier), FICHIER), 'utf8'));
  // 1. Export, noté dans .defar/ecrans-wf/ (comme le fait bin/ecrans-wf.js).
  const exporte = await exporterEcrans({ dossier, catalogue: CATALOGUE });
  noterExport(dossier, exporte.traces);
  assert.ok(lireTraceExport(dossier, 'reservations').ecrans['salle-detail']);
  const app = structuredClone(appDe(exporte, 'reservations'));
  // 2. Saisie dans le studio sur un champ de l'écran (libellé).
  const S = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  const el = { sorte: 'ecran', module: 'reservations', fonctionnalite: 'gerer-salles', nom: 'salle-detail' };
  const r = await S.saisir({ element: el, empreinteElement: empreinteElement(S.actualiser(), el), operation: { op: 'modifierComposant', module: 'reservations', ecran: 'salle-detail', composant: PTR, changements: { label: 'Nombre de places' } } });
  assert.equal(r.ecrit, true);
  // 3. Retouche dans wf du même écran, puis import du fichier exporté avant la saisie : refusé, rien n'est défait.
  const s = ecranDe(app, 'salle-detail');
  s.content[1].columns.content[1].card.title = 'Où se trouve la salle';
  const etapes = brouillonOuvert(dossier).etapes.length;
  await assert.rejects(importerEcrans({ dossier, catalogue: CATALOGUE, application: app, module: 'reservations' }), (e) => {
    assert.ok(e instanceof ErreurEcransWf);
    assert.match(e.message, /depuis l'export/);
    assert.match(e.message, /réexportez/);
    return true;
  });
  await assert.rejects(importerEcrans({ dossier, catalogue: CATALOGUE, application: app, module: 'reservations', ecrire: false }), /depuis l'export/);
  assert.equal(lire().content[1].columns.content[0].card.content[2].field.label, 'Nombre de places');
  assert.equal(brouillonOuvert(dossier).etapes.length, etapes);
  // 4. wf n'a touché qu'un autre écran : l'écran retouché dans le studio est gardé tel quel.
  const autre = structuredClone(appDe(exporte, 'reservations'));
  ecranDe(autre, 'salle-list').title = 'Toutes les salles';
  const ok = await importerEcrans({ dossier, catalogue: CATALOGUE, application: autre, module: 'reservations' });
  assert.deepEqual(ok.importes, ['salle-list']);
  assert.equal(lire().content[1].columns.content[0].card.content[2].field.label, 'Nombre de places');
  // 5. Après réexport, la retouche dans wf s'importe, et un second import du même fichier poursuivi aussi.
  const reexporte = await exporterEcrans({ dossier, catalogue: CATALOGUE });
  noterExport(dossier, reexporte.traces);
  const app2 = structuredClone(appDe(reexporte, 'reservations'));
  ecranDe(app2, 'salle-detail').content[1].columns.content[1].card.title = 'Où se trouve la salle';
  const imp = await importerEcrans({ dossier, catalogue: CATALOGUE, application: app2, module: 'reservations' });
  assert.deepEqual(imp.importes, ['salle-detail']);
  assert.equal(lire().content[1].columns.content[0].card.content[2].field.label, 'Nombre de places', 'la saisie est gardée');
  assert.equal(lire().content[1].columns.content[1].card.title, 'Où se trouve la salle');
  ecranDe(app2, 'salle-detail').title = 'Fiche de la salle';
  const suite = await importerEcrans({ dossier, catalogue: CATALOGUE, application: app2, module: 'reservations' });
  assert.deepEqual(suite.importes, ['salle-detail']);
  assert.equal(lire().title, 'Fiche de la salle');
}));
