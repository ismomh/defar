// Trace des renommages d'un projet pour les migrations de la base (src/fabrication/renommages.js) : recueillie
// dans les propositions acceptées (assistant, studio), dans l'ordre, sans les brouillons abandonnés ni ouverts ;
// et décisions « À DÉCIDER » en attente dans l'historique des migrations de spring-react.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession } from '../src/assistant/outils.js';
import { comparer } from '../src/comparaison.js';
import { appliquerOperations } from '../src/edition.js';
import { clonerEspace, ouvrirEspace, validerEspace } from '../src/espace.js';
import { FORMAT_RENOMMAGES, lireRenommages, renommagesDuProjet, traceDesRenommages } from '../src/fabrication/renommages.js';
import { declarerEnService, miseAJourAVenir, preparerVersion } from '../src/mise-a-jour/versions.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { decisionsEnAttente, renommagesNonConsommes } from '../cibles/spring-react/cible.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-renommages-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));

const copie = (nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const renommer = (genre, ancien, nouveau, entite) => ({ op: 'renommer', module: 'reservations', genre, ancien, nouveau, ...(entite ? { entite } : {}), pourquoi: 'demande' });

test('les renommages acceptés forment la trace, dans l\'ordre, sans les lignes refusées ni les brouillons abandonnés', async () => {
  const dossier = copie('trace');
  const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  // 1. Deux lignes, dont une seule acceptée.
  const p1 = await session.proposer({ demande: 'Places et emplacement', perimetre: [{ module: 'reservations' }], operations: [
    renommer('membre', 'capacite', 'places', 'Salle'), renommer('membre', 'localisation', 'emplacement', 'Salle')] });
  await session.accepter(p1.id, [0]);
  // 2. Entité et rôle renommés (le rôle ne touche pas la base).
  const p2 = await session.proposer({ demande: 'Catégories', perimetre: [{ module: 'reservations' }, { module: 'reservations', role: 'directeur' }], operations: [
    renommer('entite', 'TypeSalle', 'CategorieSalle'), renommer('role', 'directeur', 'direction')] });
  await session.accepter(p2.id);
  // 3. Acceptée dans un brouillon, puis abandonnée : n'est jamais arrivée dans le projet.
  const p3 = await session.proposer({ demande: 'Objet', perimetre: [{ module: 'reservations' }], operations: [renommer('membre', 'objet', 'intitule', 'Reservation')] });
  await session.accepter(p3.id, null, { brouillon: true });
  assert.equal(renommagesDuProjet(dossier).renommages.length, 2, 'brouillon ouvert : pas encore dans le projet');
  await session.abandonnerBrouillon('essai');
  // 4. Refusée.
  const p4 = await session.proposer({ demande: 'Nom', perimetre: [{ module: 'reservations' }], operations: [renommer('membre', 'nom', 'libelle', 'Salle')] });
  await session.refuser(p4.id);

  const trace = renommagesDuProjet(dossier);
  assert.equal(trace.format, FORMAT_RENOMMAGES);
  assert.deepEqual(trace.renommages, [
    { genre: 'membre', module: 'reservations', entite: 'Salle', ancien: 'capacite', nouveau: 'places', source: 'renames.json, ligne 1' },
    { genre: 'entite', module: 'reservations', ancien: 'TypeSalle', nouveau: 'CategorieSalle', source: 'renames.json, ligne 2' },
  ]);
  // La trace voyage avec le projet : une copie sans .defar/ (un clone Git) la garde, et reste valide.
  const clone = join(temporaire, 'clone');
  cpSync(dossier, clone, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  assert.deepEqual(renommagesDuProjet(clone), trace);
  assert.deepEqual((await validerEspace(ouvrirEspace(clone, { catalogue: CATALOGUE }))).anomalies.filter((a) => a.gravite === 'erreur'), []);

  // Une trace écrite à part s'ajoute à la suite.
  const fichier = join(temporaire, 'renommages.json');
  writeFileSync(fichier, JSON.stringify({ format: FORMAT_RENOMMAGES, renommages: [{ genre: 'membre', module: 'reservations', entite: 'Salle', ancien: 'places', nouveau: 'nbPlaces' }] }));
  assert.deepEqual(traceDesRenommages(dossier, fichier).renommages.at(-1), {
    source: `${fichier}, ligne 1`, genre: 'membre', module: 'reservations', entite: 'Salle', ancien: 'places', nouveau: 'nbPlaces' });
});

test('un brouillon publié apporte ses renommages, dans l\'ordre où ils y ont été faits', async () => {
  const dossier = copie('brouillon-publie');
  const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  for (const [ancien, nouveau] of [['capacite', 'places'], ['places', 'nbPlaces']]) {
    const p = await session.proposer({ demande: nouveau, perimetre: [{ module: 'reservations' }], operations: [renommer('membre', ancien, nouveau, 'Salle')] });
    await session.accepter(p.id, null, { brouillon: true });
  }
  assert.deepEqual(renommagesDuProjet(dossier).renommages, []);
  await session.publierBrouillon();
  assert.deepEqual(renommagesDuProjet(dossier).renommages.map((r) => [r.ancien, r.nouveau]), [['capacite', 'places'], ['places', 'nbPlaces']]);
});

test('une proposition acceptée avant renames.json est encore lue, une fois, avant le fichier', async () => {
  const dossier = copie('avant-le-fichier');
  const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  const p = await session.proposer({ demande: 'Places', perimetre: [{ module: 'reservations' }], operations: [renommer('membre', 'capacite', 'places', 'Salle')] });
  await session.accepter(p.id);
  // Comme une version d'avant l'aurait laissée : pas de fichier, pas de marque dans la décision.
  rmSync(join(dossier, 'renames.json'));
  const registre = join(dossier, '.defar/propositions', `${p.id}.json`);
  const fiche = JSON.parse(readFileSync(registre, 'utf8'));
  assert.equal(fiche.decision.renommagesConsignes, true);
  delete fiche.decision.renommagesConsignes;
  writeFileSync(registre, JSON.stringify(fiche));
  const suite = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  const p2 = await suite.proposer({ demande: 'Emplacement', perimetre: [{ module: 'reservations' }], operations: [renommer('membre', 'localisation', 'emplacement', 'Salle')] });
  await suite.accepter(p2.id);
  assert.deepEqual(renommagesDuProjet(dossier).renommages.map((r) => [r.nouveau, r.source]), [['places', `proposition ${p.id}, ligne 1`], ['emplacement', 'renames.json, ligne 1']]);
});

test('renames.json ne s\'écrit que par renommer ; sa réécriture se voit à la revue, un ajout non', () => {
  const depart = ouvrirEspace(copie('reserve'), { catalogue: CATALOGUE });
  const { espace, journal } = appliquerOperations(depart, [renommer('membre', 'capacite', 'places', 'Salle')]);
  assert.deepEqual(espace.fichiers.get('renames.json').renames, [{ kind: 'member', module: 'reservations', entity: 'Salle', from: 'capacite', to: 'places' }]);
  assert.deepEqual(comparer(depart, espace, { journal }).map((c) => c.nature), ['renommage']);
  for (const op of [{ op: 'ajouter', fichier: 'renames.json', chemin: '/renames/-', valeur: {} }, { op: 'remplacer', fichier: 'renames.json', chemin: '/renames/0/to', valeur: 'x' }, { op: 'supprimer', fichier: 'renames.json', chemin: '' }]) {
    assert.throws(() => appliquerOperations(espace, [op]), (e) => e.code === 'renommages-reserves');
  }
  const reecrit = clonerEspace(espace);
  reecrit.fichiers.get('renames.json').renames = [];
  assert.match(comparer(espace, reecrit)[0].resume, /Trace des renommages réécrite/);
  const retire = clonerEspace(espace);
  retire.fichiers.delete('renames.json');
  assert.match(comparer(espace, retire)[0].resume, /Trace des renommages réécrite/);
});

test('un projet sans proposition a une trace vide ; un fichier de trace mal formé est refusé clairement', () => {
  assert.deepEqual(renommagesDuProjet(copie('vide')).renommages, []);
  const fichier = join(temporaire, 'mauvais.json');
  writeFileSync(fichier, JSON.stringify({ format: FORMAT_RENOMMAGES, renommages: [{ genre: 'membre', module: 'm', ancien: 'a', nouveau: 'b' }] }));
  assert.throws(() => lireRenommages(fichier), /renommage incomplet/);
  writeFileSync(fichier, JSON.stringify({ renommages: [] }));
  assert.throws(() => lireRenommages(fichier), /trace des renommages attendue/);
});

test('spring-react : les décisions en attente se lisent dans tout l\'historique, quelle que soit la forme Unicode', () => {
  const historique = join(temporaire, 'migrations');
  mkdirSync(historique, { recursive: true });
  writeFileSync(join(historique, 'V1__initiale.sql'), 'CREATE TABLE t ();\n');
  writeFileSync(join(historique, 'V2__version_0_2_0.sql'), '-- 1 décision(s) à prendre : les instructions « À DÉCIDER » sont en commentaire.\n'
    + '-- À DÉCIDER : la colonne « t.a » n\'est plus dans le modèle.\n-- ALTER TABLE t DROP COLUMN a;\n'.normalize('NFD'));
  writeFileSync(join(historique, 'V3__version_0_3_0.sql'), '-- DÉCIDÉ (garder) : la colonne « t.b » n\'est plus dans le modèle.\n');
  writeFileSync(join(historique, 'V10__version_1_0_0.sql'), '  --  À DÉCIDER : le type de « t.c » change.\n');
  assert.deepEqual(decisionsEnAttente(historique), [
    'V2__version_0_2_0.sql : la colonne « t.a » n\'est plus dans le modèle',
    'V10__version_1_0_0.sql : le type de « t.c » change',
  ]);
  assert.deepEqual(decisionsEnAttente(join(temporaire, 'absent')), []);
});

test('spring-react : la marque « À DÉCIDER » admet les blancs Unicode, comme le callback Flyway du socle (DecisionsEnAttente)', () => {
  const historique = join(temporaire, 'migrations-blancs');
  mkdirSync(historique, { recursive: true });
  // Mêmes cas que MigrationTest.lesMarquesADeciderSontReconnuesAvecLesBlancsUnicode.
  const marques = ['-- À DÉCIDER\u00A0: x', '-- À DÉCIDER\u202F: x', '-- À\u00A0DÉCIDER : x', '\u3000--\u2003À  DÉCIDER\uFEFF:\u00A0x\u00A0',
    '\t--\tÀ\tDÉCIDER\t:\tx', 'y\u2028-- À DÉCIDER : x', 'y\r-- À DÉCIDER : x'];
  const pasDesMarques = ['-- ÀDÉCIDER : x', 'y\u0085-- À DÉCIDER : x', 'y -- À DÉCIDER : x', '-- À DÉCIDER x'];
  marques.forEach((m, i) => writeFileSync(join(historique, `V${i + 1}__m.sql`), `${m}\n-- ALTER TABLE t;\n`));
  pasDesMarques.forEach((m, i) => writeFileSync(join(historique, `V${marques.length + i + 1}__p.sql`), m));
  assert.deepEqual(decisionsEnAttente(historique), marques.map((_, i) => `V${i + 1}__m.sql : x`));
});

test('un renommage consommé par une migration n\'est plus rejoué, même quand le nom revient plusieurs versions plus tard', () => {
  const historique = join(temporaire, 'historique-consomme');
  mkdirSync(historique, { recursive: true });
  const p1 = { genre: 'membre', module: 'reservations', entite: 'Salle', ancien: 'capacite', nouveau: 'places', source: 'proposition p1, ligne 1', date: '2026-12-01T10:00:00Z' };
  const fichier = { genre: 'entite', module: 'reservations', ancien: 'TypeSalle', nouveau: 'CategorieSalle', source: '/ailleurs/trace.json, ligne 1', date: '2026-12-02T10:00:00Z' };
  // V2 a consommé p1 et la ligne du fichier (trace connue quand V2 a été écrite).
  writeFileSync(join(historique, 'V2.renommages.json'), JSON.stringify({ format: FORMAT_RENOMMAGES, renommages: [p1, fichier] }));
  // Plus tard : un nouvel attribut « capacite » est ajouté (V3), puis retiré, et un autre renommage est fait (p5).
  const p5 = { genre: 'membre', module: 'reservations', entite: 'Salle', ancien: 'localisation', nouveau: 'emplacement', source: 'proposition p5, ligne 1', date: '2026-12-06T10:00:00Z' };
  const trace = { format: FORMAT_RENOMMAGES, renommages: [p1, { ...fichier, source: '/autre/chemin/trace.json, ligne 1' }, p5] };
  assert.deepEqual(renommagesNonConsommes(historique, trace).renommages, [p5]);
  // Le même renommage refait par une autre proposition n'est pas consommé.
  const p7 = { ...p1, source: 'proposition p7, ligne 1', date: '2026-12-07T10:00:00Z' };
  assert.deepEqual(renommagesNonConsommes(historique, { format: FORMAT_RENOMMAGES, renommages: [p1, p7] }).renommages, [p7]);
  // Sans historique, tout est à rejouer.
  assert.deepEqual(renommagesNonConsommes(join(temporaire, 'absent'), trace).renommages, trace.renommages);
});

test('un module du catalogue trace ses renommages : ils suivent ceux du projet, et une version ne rejoue que les nouveaux', async () => {
  const dossier = copie('avec-catalogue');
  const catalogue = join(temporaire, 'catalogue');
  cpSync(CATALOGUE, catalogue, { recursive: true });
  const socle = (nom) => join(catalogue, 'rh-socle', nom);
  const tracer = (...renames) => writeFileSync(socle('renames.json'), JSON.stringify({ renames }));
  const publier = (version, ...noms) => {
    // L'auteur du module renomme partout, comme l'opération renommer le fait dans un projet.
    for (const f of ['domain.json', 'roles.json', 'data/agents.json', 'features/consulter-agents/screens/agent-fiche.json', 'features/agent-carriere/screens/agent-carriere.json', 'module.json']) {
      let texte = readFileSync(socle(f), 'utf8');
      for (const [ancien, nouveau] of noms) texte = texte.replaceAll(ancien, nouveau);
      writeFileSync(socle(f), f === 'module.json' ? JSON.stringify({ ...JSON.parse(texte), version }) : texte);
    }
  };
  const versionDuProjet = (version) => { const f = join(dossier, 'app.json'); writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), version })); };
  const ligne = (from, to) => ({ kind: 'member', module: 'rh-socle', entity: 'Agent', from, to });
  const renommes = ({ plan }) => plan.lines.filter((l) => l.effect !== 'none').map((l) => [l.code, l.from, l.element]);

  await preparerVersion(dossier, { catalogue });
  declarerEnService(dossier, '0.1.0');
  publier('1.7.0', ['datePriseService', 'entree']);
  versionDuProjet('0.2.0');
  assert.deepEqual(renommes(await preparerVersion(dossier, { catalogue })), [['membre-retire', undefined, 'rh-socle:Agent.datePriseService'], ['membre-ajoute', undefined, 'rh-socle:Agent.entree']], 'sans trace : une perte à décider');

  tracer(ligne('datePriseService', 'entree'));
  assert.deepEqual(renommes(await preparerVersion(dossier, { catalogue })), [['membre-renomme', 'rh-socle:Agent.datePriseService', 'rh-socle:Agent.entree']]);
  const { modele } = resoudreProjet(await chargerProjet(dossier, { catalogue }));
  assert.equal(miseAJourAVenir(dossier, { modele, catalogue }).aJour, true);
  assert.equal(renommagesDuProjet(dossier, { catalogue, modele }).renommages.at(-1).source, 'catalogue, rh-socle/renames.json, ligne 1');

  // La version suivante ne rejoue pas ce que celle-ci a consommé.
  declarerEnService(dossier, '0.2.0', { sansRepetition: 'essai' });
  publier('1.8.0', ['"entree"', '"arrivee"']);
  tracer(ligne('datePriseService', 'entree'), ligne('entree', 'arrivee'));
  versionDuProjet('0.3.0');
  assert.deepEqual(renommes(await preparerVersion(dossier, { catalogue })), [['membre-renomme', 'rh-socle:Agent.entree', 'rh-socle:Agent.arrivee']]);

  // Un module ne trace que ses propres renommages.
  tracer({ ...ligne('a', 'b'), module: 'reservations' });
  assert.deepEqual((await chargerProjet(dossier, { catalogue })).anomalies.map((a) => [a.code, a.chemin]), [['renommage-d-un-autre-module', '/renames/0/module']]);
});
