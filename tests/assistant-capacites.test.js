// Capacités activables, étape 6 (docs/conception-capacites.md, sections 9 et 13 « Assistant » ; docs/assistant.md,
// « Capacités ») : schéma de proposer non filtré par l'activation, opération d'un type d'une capacité disponible
// refusée en nommant activerCapacite tant que son module n'est pas déclaré dans l'état cumulé, résumés du projet
// et du catalogue, consigne selon le niveau, liens d'activation et acceptation partielle ; studio (vues et opérations
// d'une capacité non activée masquées, carte « Capacités du projet », lignes liées cochées ensemble). Sortie de l'étape : le
// moteur simulé active planification puis planifie un job par l'opération du type, dans la même proposition.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace, validerEspace } from '../src/espace.js';
import { chargerTableDesTypes, tableDesTypes } from '../src/operations-types.js';
import { ouvrirSession, preparerProposition, resumerCatalogue, schemaOperations } from '../src/assistant/outils.js';
import { creerOutils, executerOutil, INSTRUCTIONS } from '../src/assistant/outils-mcp.js';
import { CONSIGNE_SYSTEME } from '../src/assistant/moteurs/consigne.js';
import { moteurSimule } from '../src/assistant/moteurs/simule.js';
import { capaciteActiveeParOperation, liensDActivation } from '../src/assistant/liens-capacites.js';
import { lireCatalogueDisponible } from '../src/projet.js';
import { etatDesCapacites } from '../src/capacites.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import * as S from '../src/studio/interface.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const SALLES = join(racine, 'examples/gestion-salles');
const M = 'reservations';
let temporaire;
before(async () => {
  temporaire = mkdtempSync(join(tmpdir(), 'defar-test-assistant-capacites-'));
  await chargerTableDesTypes(CATALOGUE);
});
after(() => rmSync(temporaire, { recursive: true, force: true }));

let compteur = 0;
/** Copie de gestion-salles (sans .defar), pour une session qui écrit. */
function copieSalles() {
  compteur += 1;
  const d = join(temporaire, `salles-${compteur}`);
  cpSync(SALLES, d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
}

const ACTIVER = { op: 'activerCapacite', capacite: 'planification', module: M, version: '^1.1', pourquoi: 'la demande veut une purge chaque nuit : traitement planifié' };
const EVENEMENT = { op: 'ajouterEvenement', module: M, evenement: 'PurgeDemandee', label: 'Purge demandée', pourquoi: 'événement émis par la purge' };
const JOB = { op: 'job.planifier', module: M, fonctionnalite: 'reserver-salle', element: 'purge', label: 'Purger les réservations', periodicite: { daily: '03:00' }, evenement: 'PurgeDemandee', pourquoi: 'purger chaque nuit à 3 h' };
const PROPOSITION = { demande: 'Purger les vieilles réservations chaque nuit', perimetre: [{ application: true }, { module: M }], operations: [ACTIVER, EVENEMENT, JOB] };

describe('opérations des types d\'une capacité disponible (décision 6)', () => {
  test('le schéma de proposer n\'est pas filtré : job.planifier est offert pour gestion-salles, qui ne déclare pas planification', () => {
    const app = ouvrirEspace(SALLES, { catalogue: CATALOGUE }).fichiers.get('app.json');
    assert.ok(!app.modules.catalog.some((c) => c.name === 'planification'));
    const noms = schemaOperations(tableDesTypes(CATALOGUE)).oneOf.map((s) => s.properties.op.const);
    for (const op of ['activerCapacite', 'desactiverCapacite', 'job.planifier', 'service.declarerService']) assert.ok(noms.includes(op), op);
  });

  test('proposer : l\'opération du type sans activation est refusée et nomme activerCapacite, avec module et version', async () => {
    const session = ouvrirSession(copieSalles(), { catalogue: CATALOGUE });
    const outils = creerOutils(session, { decision: true });
    const r = await executerOutil(outils, 'proposer', { ...PROPOSITION, operations: [EVENEMENT, JOB] });
    assert.equal(r.erreur, true);
    assert.match(r.texte, /activerCapacite, capacité « planification » \(Traitements planifiés\), module « reservations », version « \^1\.1 »/);
    assert.match(r.texte, /\(opération 1\)$/);
  });

  test('proposer : activer puis utiliser dans la même proposition ; liens d\'activation calculés', async () => {
    const session = ouvrirSession(copieSalles(), { catalogue: CATALOGUE });
    const outils = creerOutils(session, { decision: true });
    const r = await executerOutil(outils, 'proposer', PROPOSITION);
    assert.equal(r.erreur, false, r.texte);
    assert.equal(r.resultat.valide, true);
    assert.deepEqual(r.resultat.introduites, []);
    assert.deepEqual(r.resultat.liens, [{ activation: 0, capacite: 'planification', label: 'Traitements planifiés', lignes: [2] }]);
    assert.match(r.resultat.lignes[0].changements[0].resume, /capacité « Traitements planifiés » activée/);
  });
});

describe('résumés pour l\'assistant', () => {
  test('catalogue_resume : le bloc activation des capacités, avec la contrainte proposée ; rien pour un module de contenu', () => {
    const r = resumerCatalogue(CATALOGUE);
    assert.deepEqual(r.modules.planification.activation, {
      label: 'Traitements planifiés', level: 'onDemand', description: r.modules.planification.activation.description,
      execution: ['timers/1'], exploitation: r.modules.planification.activation.exploitation, requires: r.modules.planification.activation.requires ?? undefined, contrainte: '^1.1',
    });
    assert.equal(r.modules['business-lifecycle'].activation.level, 'default');
    assert.deepEqual(r.modules['business-lifecycle'].activation.requires, ['notifications']);
    assert.equal(Object.hasOwn(r.modules['rh-socle'], 'activation'), false);
  });

  test('projet_resume : capacités disponibles, activées ou non, avec niveau et usages ; notions sans effet', async () => {
    const session = ouvrirSession(SALLES, { catalogue: CATALOGUE });
    const r = (await executerOutil(creerOutils(session), 'projet_resume', {})).resultat;
    assert.ok(r.modules.reservations);
    assert.deepEqual(r.capacites.map((c) => [c.capacite, c.level, c.origine, c.activee, c.usages]), [
      ['notifications', 'default', 'noyau', true, 4], ['aggregates', 'default', 'noyau', true, 0], ['files', 'default', 'noyau', true, 1], ['externalApi', 'default', 'noyau', true, 1],
      ['settings', 'default', 'noyau', true, 0], ['organization', 'onDemand', 'noyau', false, 0], ['documents', 'onDemand', 'noyau', false, 0], ['import', 'onDemand', 'noyau', false, 0], ['sequences', 'default', 'noyau', true, 0], ['changes', 'default', 'noyau', true, 2], ['business-lifecycle', 'default', 'catalogue', true, 1], ['integrations', 'onDemand', 'catalogue', false, 0], ['planification', 'onDemand', 'catalogue', false, 0],
    ]);
    assert.deepEqual(r.capacites.find((c) => c.capacite === 'planification'), {
      capacite: 'planification', label: 'Traitements planifiés', level: 'onDemand', origine: 'catalogue', disponible: true, activee: false, source: null, verifiee: true,
      usages: 0, execution: ['timers/1'], description: r.capacites.find((c) => c.capacite === 'planification').description, version: '1.1.0', contrainte: '^1.1',
    });
    assert.deepEqual(r.differees.map((d) => d.notion), ['events.delivery.retries', 'events.delivery.deadLetter']);
  });

  test('etatDesCapacites : une capacité désactivée par activations, un module déclaré sans catalogue', () => {
    const app = { name: 'x', modules: { local: ['a'], catalog: [{ name: 'planification', version: '^1.1' }] }, activations: { notifications: false } };
    const releve = { capacites: [{ capacite: 'planification', label: null, level: null, origine: 'catalogue', activee: true, source: 'modules.catalog', verifiee: false, execution: [], usages: [] }] };
    const etat = etatDesCapacites({ app, releve, disponibles: {} });
    assert.deepEqual(etat.find((c) => c.capacite === 'notifications').activee, false);
    assert.equal(etat.find((c) => c.capacite === 'notifications').source, 'activations');
    assert.deepEqual(etat.find((c) => c.capacite === 'planification'), {
      capacite: 'planification', label: null, level: null, origine: 'catalogue', disponible: false, activee: true, source: 'modules.catalog', verifiee: false,
      usages: 0, execution: [], description: null, version: null, contrainte: null,
    });
  });

  test('consigne et instructions : l\'activation est une ligne, et une capacité au besoin se justifie par le besoin', () => {
    assert.match(CONSIGNE_SYSTEME, /activerCapacite, placée avant les lignes qui s'en servent, dans la même proposition/);
    assert.match(CONSIGNE_SYSTEME, /« default » \(par défaut\) : activez-la quand la demande s'en sert/);
    assert.match(CONSIGNE_SYSTEME, /« onDemand » .*ne l'activez qu'en citant dans le « pourquoi » la phrase de la demande ou l'exigence du besoin qui l'exige/);
    assert.match(CONSIGNE_SYSTEME, /desactiverCapacite\) que si l'analyste le demande/);
    assert.match(INSTRUCTIONS, /activerCapacite placée avant les lignes qui s'en servent/);
  });
});

describe('liens d\'activation', () => {
  test('capaciteActiveeParOperation : activerCapacite, ajouterDependance vers une capacité ; pas un module de contenu', () => {
    const d = lireCatalogueDisponible(CATALOGUE);
    assert.equal(capaciteActiveeParOperation({ op: 'activerCapacite', capacite: 'files' }, d), 'files');
    assert.equal(capaciteActiveeParOperation({ op: 'ajouterDependance', module: M, dependance: 'planification', version: '^1.1' }, d), 'planification');
    assert.equal(capaciteActiveeParOperation({ op: 'ajouterDependance', module: M, dependance: 'rh-socle', version: '^1.4' }, d), null);
    assert.equal(capaciteActiveeParOperation({ op: 'ajouterAttribut' }, d), null);
  });

  test('capacité du noyau : l\'écran qui ajoute une mesure est lié à la ligne qui réactive les agrégats', async () => {
    const e = ouvrirEspace(SALLES, { catalogue: CATALOGUE });
    // Agrégats désactivés au départ, puis réactivés par la proposition qui ajoute un indicateur compté.
    const { appliquerOperations } = await import('../src/edition.js');
    const { espace } = appliquerOperations(e, [{ op: 'desactiverCapacite', capacite: 'aggregates' }]);
    const ecran = [...espace.fichiers.keys()].find((f) => f.startsWith(`modules/${M}/features/`) && f.includes('/screens/'));
    const operations = [
      { op: 'activerCapacite', capacite: 'aggregates', pourquoi: 'compter les réservations' },
      { op: 'ajouter', fichier: ecran, chemin: '/content/-', valeur: { kpi: { label: 'Réservations', entity: 'Reservation', measure: 'count' } }, pourquoi: 'indicateur compté' },
      { op: 'ajouterAttribut', module: M, entite: 'Salle', attribut: 'remarque', definition: { type: 'text', label: 'Remarque' }, pourquoi: 'sans rapport' },
    ];
    const p = await preparerProposition(espace, { demande: 'compter', perimetre: [{ application: true }, { module: M }], operations });
    assert.equal(p.valide, true, JSON.stringify(p.introduites));
    assert.deepEqual(p.liens.map((l) => [l.activation, l.capacite, l.lignes]), [[0, 'aggregates', [1]]]);
    const sans = await liensDActivation(espace, operations.slice(1).map(({ pourquoi, ...op }) => op), p.lignes.slice(1).map((l, i) => ({ ...l, indice: i })));
    assert.deepEqual(sans, []);
  });
});

describe('acceptation partielle (section 9)', () => {
  test('sans la ligne d\'activation d\'une capacité du catalogue : refusée, la ligne nommée, rien n\'est écrit', async () => {
    const dossier = copieSalles();
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const p = await session.proposer(PROPOSITION);
    await assert.rejects(session.accepter(p.id, [1, 2]), (e) => {
      assert.equal(e.code, 'activation-ecartee');
      assert.match(e.message, /la ligne retenue 2 \(« Ajout de l'élément « Purger les réservations » \(traitement planifié\)\. »\) se sert d'une capacité que la sélection n'active pas/);
      assert.match(e.message, /acceptez aussi la ligne 0 \(« [^»]*capacité « Traitements planifiés » activée[^»]*» ?\), qui active la capacité « Traitements planifiés »/);
      assert.match(e.message, /rien n'est écrit$/);
      return true;
    });
    assert.equal(session.proposition(p.id).statut, 'en attente');
    assert.deepEqual(ouvrirEspace(dossier).fichiers.get('app.json'), ouvrirEspace(SALLES).fichiers.get('app.json'));
    // La sélection qui garde la ligne d'activation est acceptée ; écarter le job seul aussi.
    const r = await session.accepter(p.id, [0, 1]);
    assert.equal(r.valide, true);
    assert.ok(ouvrirEspace(dossier).fichiers.get('app.json').modules.catalog.some((c) => c.name === 'planification'));
  });

  test('sans la ligne qui réactive une capacité du noyau : capacite-non-activee introduite, refusée en nommant la ligne', async () => {
    const dossier = copieSalles();
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    await session.accepter((await session.proposer({ demande: 'désactiver', perimetre: [{ application: true }], operations: [{ op: 'desactiverCapacite', capacite: 'aggregates', pourquoi: 'demandé' }] })).id);
    const ecran = session.fichiers().find((f) => f.startsWith(`modules/${M}/features/`) && f.includes('/screens/'));
    const p = await session.proposer({
      demande: 'compter', perimetre: [{ application: true }, { module: M }], operations: [
        { op: 'activerCapacite', capacite: 'aggregates', pourquoi: 'compter les réservations' },
        { op: 'ajouter', fichier: ecran, chemin: '/content/-', valeur: { kpi: { label: 'Réservations', entity: 'Reservation', measure: 'count' } }, pourquoi: 'indicateur compté' },
      ],
    });
    assert.equal(p.valide, true);
    await assert.rejects(session.accepter(p.id, [1]), (e) => {
      assert.equal(e.code, 'activation-ecartee');
      assert.match(e.message, /capacite-non-activee/);
      assert.match(e.message, /acceptez aussi la ligne 0 .*qui active la capacité « Agrégats »/);
      return true;
    });
    assert.equal(session.proposition(p.id).statut, 'en attente');
  });

  test('une proposition sans liens (enregistrée avant l\'étape 6) : la ligne d\'activation est retrouvée par le message', async () => {
    const dossier = copieSalles();
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const p = await session.proposer(PROPOSITION);
    session.noter(p.id, { liens: undefined });
    assert.equal(Object.hasOwn(session.proposition(p.id), 'liens') && session.proposition(p.id).liens !== undefined, false);
    await assert.rejects(session.accepter(p.id, [1, 2]), /acceptez aussi la ligne 0 .*« Traitements planifiés »/);
  });

  test('une sélection qui garde la ligne d\'activation et écarte celles qui s\'en servent est acceptée', async () => {
    const dossier = copieSalles();
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const p = await session.proposer(PROPOSITION);
    const r = await session.accepter(p.id, [0]);
    assert.equal(r.valide, true);
    const v = await validerEspace(ouvrirEspace(dossier, { catalogue: CATALOGUE }));
    assert.equal(v.valide, true);
  });
});

describe('relecture de l\'étape 6 : capacités du catalogue dans les liens et l\'acceptation partielle', () => {
  const CONGES = join(racine, 'examples/conges');
  function copieConges() {
    compteur += 1;
    const d = join(temporaire, `conges-${compteur}`);
    cpSync(CONGES, d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
    return d;
  }

  test('désactiver une capacité du catalogue encore utilisée, sans la ligne qui retire l\'usage : refusée, la ligne écartée nommée, rien n\'est écrit', async () => {
    const dossier = copieConges();
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const classement = 'modules/conges/features/saisir-demandes/classement.json';
    const p = await session.proposer({ demande: 'plus de classement', perimetre: [{ application: true }, { module: 'conges' }], operations: [
      { op: 'desactiverCapacite', capacite: 'planification', pourquoi: 'demandé' },
      { op: 'supprimer', fichier: classement, chemin: '', pourquoi: 'le classement planifié disparaît' }] });
    assert.equal(p.valide, true);
    await assert.rejects(session.accepter(p.id, [0]), (e) => {
      assert.equal(e.code, 'activation-ecartee');
      assert.match(e.message, /type-element-inconnu/);
      assert.match(e.message, /acceptez aussi les lignes écartées dont elle a besoin \(1 \(/);
      assert.match(e.message, /rien n'est écrit$/);
      return true;
    });
    assert.equal(session.proposition(p.id).statut, 'en attente');
    assert.ok(existsSync(join(dossier, classement)));
    assert.deepEqual(ouvrirEspace(dossier).fichiers.get('app.json'), ouvrirEspace(CONGES).fichiers.get('app.json'));
    // La proposition entière reste acceptable.
    assert.equal((await session.accepter(p.id)).valide, true);
  });

  test('un élément typé écrit par une opération générique est lié à la ligne qui active sa capacité ; sans elle, refus', async () => {
    const job = { $schema: 'https://fabrique.local/catalogue/planification/schemas/job/v1.json', type: 'job', label: 'Purger', schedule: { daily: '03:00' }, emit: 'PurgeDemandee' };
    const entree = { demande: 'purge', perimetre: [{ application: true }, { module: M }], operations: [
      ACTIVER, EVENEMENT,
      { op: 'ajouter', fichier: `modules/${M}/features/reserver-salle/purge.json`, chemin: '', valeur: job, pourquoi: 'purge écrite à la main' }] };
    const dossier = copieSalles();
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const p = await session.proposer(entree);
    assert.equal(p.valide, true);
    assert.deepEqual(p.liens.map((l) => [l.activation, l.lignes]), [[0, [2]]]);
    await assert.rejects(session.accepter(p.id, [1, 2]), (e) => {
      assert.equal(e.code, 'activation-ecartee');
      assert.match(e.message, /la ligne retenue 2 .*acceptez aussi la ligne 0 .*qui active la capacité « Traitements planifiés »/);
      return true;
    });
    assert.equal(existsSync(join(dossier, `modules/${M}/features/reserver-salle/purge.json`)), false);
    // Une dépendance écrite à la main vers la capacité (dependance-absente-du-manifeste sans l'activation) : liée aussi.
    const p2 = await session.proposer({ demande: 'dépendance', perimetre: [{ application: true }, { module: M }], operations: [
      { ...ACTIVER, module: undefined },
      { op: 'ajouter', fichier: `modules/${M}/module.json`, chemin: '/dependsOn/-', valeur: { module: 'planification', version: '^1.1', uses: ['elementTypes.job'] }, pourquoi: 'à la main' }] });
    assert.equal(p2.valide, true);
    assert.deepEqual(p2.liens.map((l) => [l.activation, l.lignes]), [[0, [1]]]);
    await assert.rejects(session.accepter(p2.id, [1]), (e) => e.code === 'activation-ecartee');
  });

  test('périmètre : activerCapacite écrit app.json ; avec un module, il faut aussi ce module', async () => {
    const { dansPerimetre } = await import('../src/assistant/outils.js');
    const avecModule = { op: 'activerCapacite', capacite: 'planification', module: M, version: '^1.1' };
    const sansModule = { op: 'activerCapacite', capacite: 'planification', version: '^1.1' };
    assert.equal(dansPerimetre(avecModule, [{ module: M }]), false);
    assert.equal(dansPerimetre(avecModule, [{ application: true }]), false);
    assert.equal(dansPerimetre(avecModule, [{ application: true }, { module: M }]), true);
    assert.equal(dansPerimetre(sansModule, [{ module: M }]), false);
    assert.equal(dansPerimetre(sansModule, [{ application: true }]), true);
    assert.equal(dansPerimetre({ op: 'desactiverCapacite', capacite: 'files' }, [{ module: M }]), false);
  });
});

describe('sortie de l\'étape 6 : le moteur simulé active planification puis planifie un job, dans la même proposition', () => {
  test('une proposition de trois opérations typées (activerCapacite, ajouterEvenement, job.planifier), acceptée : projet valide, minuteur résolu', async () => {
    const dossier = copieSalles();
    const evenements = [];
    const script = [
      { outil: 'projet_resume', entree: {} },
      { outil: 'catalogue_resume', entree: {} },
      {
        outil: 'proposer',
        // La capacité est choisie d'après les résumés : disponible, non activée, au besoin.
        entree: (resultats) => {
          const planification = resultats.projet_resume.capacites.find((c) => c.capacite === 'planification');
          assert.deepEqual([planification.activee, planification.level], [false, 'onDemand']);
          return { ...PROPOSITION, operations: [{ ...ACTIVER, version: resultats.catalogue_resume.modules.planification.activation.contrainte }, EVENEMENT, JOB] };
        },
      },
      { reponse: 'Proposition faite : activer les traitements planifiés, puis planifier la purge.' },
    ];
    const r = await moteurSimule({ script }).lancer({ demande: PROPOSITION.demande, dossier, catalogue: CATALOGUE, evenement: (e) => evenements.push(e) });
    assert.match(r.reponse, /activer les traitements planifiés/);
    assert.deepEqual(evenements.filter((e) => e.type === 'resultat' && e.erreur), []);
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'analyste' });
    const [abrege] = session.propositions();
    assert.deepEqual([abrege.statut, abrege.valide, abrege.introduites, abrege.lignes], ['en attente', true, 0, 3]);
    const p = session.proposition(abrege.id);
    assert.deepEqual(p.operations.map((o) => o.op), ['activerCapacite', 'ajouterEvenement', 'job.planifier']);
    for (const generique of ['ajouter', 'remplacer', 'supprimer', 'ajouterDependance']) assert.ok(!p.operations.some((o) => o.op === generique), generique);
    assert.deepEqual(p.liens.map((l) => [l.activation, l.capacite, l.lignes]), [[0, 'planification', [2]]]);
    await session.accepter(abrege.id);
    const { chargerProjet } = await import('../src/projet.js');
    const { verifierProjet } = await import('../src/validateur.js');
    const { resoudreProjet } = await import('../src/resolution.js');
    const projet = await chargerProjet(dossier, { catalogue: CATALOGUE });
    assert.deepEqual(verifierProjet(projet).anomalies, []);
    const resolu = resoudreProjet(projet).modele;
    assert.ok(resolu.capabilities.includes('timers/1'));
    assert.deepEqual(resolu.timers.map((t) => t.id), [`${M}:reserver-salle/purge`]);
  });
});

// ---------------------------------------------------------------- studio

const json = (v) => JSON.parse(JSON.stringify(v));

describe('studio : vues et opérations d\'une capacité non activée masquées', () => {
  const projet = (vues, modules = []) => ({ validation: { erreurs: 0, avertissements: 0 }, modules, vues });
  const entrees = (p) => json(S.itemsMenu({ projet: p, vue: 'accueil' })).filter((x) => /cycles/.test(x));

  test('menu : « Cycles de vie » masqué sans capacité qui fournit les workflows ni cycle décrit ; gardé s\'il en décrit', () => {
    assert.deepEqual(entrees(projet({ cycles: false, automatismes: false })), []);
    assert.deepEqual(entrees(projet({ cycles: true, automatismes: false })), ['[flow]Cycles de vie@#/modele/cycles{0}']);
    // Un cycle décrit reste visible (le modèle en parle, une anomalie le dit) ; sans « vues », tout est montré.
    assert.deepEqual(entrees(projet({ cycles: false }, [{ cycles: [{}] }])), ['[flow]Cycles de vie@#/modele/cycles{1}']);
    assert.deepEqual(entrees(projet(undefined)), ['[flow]Cycles de vie@#/modele/cycles{0}']);
  });

  test('API : capacités, vues et opérations des seules capacités activées ; puis activées par une proposition', async () => {
    const studio = await demarrerStudio(copieSalles(), { catalogue: CATALOGUE });
    const appeler = async (methode, chemin, corps) => {
      const r = await fetch(studio.base + chemin, { method: methode, headers: { 'x-defar-jeton': studio.jeton, ...(corps ? { 'content-type': 'application/json' } : {}) }, body: corps ? JSON.stringify(corps) : undefined });
      return { status: r.status, corps: await r.json() };
    };
    try {
      let p = (await appeler('GET', '/api/projet')).corps;
      assert.deepEqual(p.vues, { cycles: true, automatismes: false });
      assert.deepEqual(p.operationsTypes, []);
      assert.deepEqual(p.capacites.map((c) => [c.capacite, c.activee]), [['notifications', true], ['aggregates', true], ['files', true], ['externalApi', true], ['settings', true], ['organization', false], ['documents', false], ['import', false], ['sequences', true], ['changes', true], ['business-lifecycle', true], ['integrations', false], ['planification', false]]);
      assert.equal(p.differees, 2);
      // Proposition saisie dans le studio : liens rendus ; acceptation sans la ligne d'activation refusée (409).
      const cree = await appeler('POST', '/api/propositions', PROPOSITION);
      assert.equal(cree.status, 201);
      assert.deepEqual(cree.corps.liens.map((l) => [l.activation, l.lignes]), [[0, [2]]]);
      const refuse = await appeler('POST', `/api/propositions/${cree.corps.id}/accepter`, { indices: [1, 2] });
      assert.ok(refuse.status >= 400, JSON.stringify(refuse));
      assert.match(refuse.corps.erreur ?? refuse.corps.message ?? JSON.stringify(refuse.corps), /acceptez aussi la ligne 0/);
      const accepte = await appeler('POST', `/api/propositions/${cree.corps.id}/accepter`, {});
      assert.equal(accepte.status, 200, JSON.stringify(accepte.corps));
      p = (await appeler('GET', '/api/projet')).corps;
      assert.deepEqual(p.vues, { cycles: true, automatismes: true });
      assert.deepEqual(p.operationsTypes.map((o) => [o.nom, o.capacite]), [['job.planifier', 'Traitements planifiés'], ['job.modifierPlanification', 'Traitements planifiés']]);
      assert.equal(p.capacites.find((c) => c.capacite === 'planification').activee, true);
      assert.equal(p.capacites.find((c) => c.capacite === 'planification').usages, 1);
    } finally {
      await studio.fermer();
    }
  });
});

describe('studio : choix liés faits ensemble', () => {
  const P = {
    statut: 'en attente',
    lignes: [{ indice: 0, signalements: ['hors périmètre'] }, { indice: 1, signalements: [] }, { indice: 2, signalements: [] }, { indice: 3, signalements: [] }],
    liens: [{ activation: 0, capacite: 'planification', label: 'Traitements planifiés', lignes: [2] }],
  };

  test('retenir une ligne retient sa ligne d\'activation ; écarter l\'activation écarte ses lignes ; de proche en proche', () => {
    assert.deepEqual(json(S.lignesLiees(P, 2, true)), [0]);
    assert.deepEqual(json(S.lignesLiees(P, 0, false)), [2]);
    assert.deepEqual(json(S.lignesLiees(P, 1, true)), []);
    assert.deepEqual(json(S.lignesLiees(P, 0, true)), []);
    // X requiert Y : la ligne qui active X se sert de celle qui active Y.
    const chaine = { ...P, liens: [{ activation: 0, capacite: 'y', lignes: [1] }, { activation: 1, capacite: 'x', lignes: [3] }] };
    assert.deepEqual(json(S.lignesLiees(chaine, 3, true)), [0, 1]);
    assert.deepEqual(json(S.lignesLiees(chaine, 0, false)), [1, 3]);
  });

  test('etatRevue : une ligne retenue sans son activation empêche d\'accepter, en nommant la capacité', () => {
    const r = S.etatRevue(P, { 0: 'ecarter', 1: 'garder', 2: 'garder', 3: 'garder' });
    assert.equal(r.pret, false);
    assert.equal(r.raison, 'lignes liées');
    assert.deepEqual(json(r.liensRompus), [0]);
    assert.equal(r.libelle, 'Retenez aussi l\'activation de la capacité « Traitements planifiés », dont se servent des lignes retenues');
    assert.equal(S.etatRevue(P, { 0: 'garder', 1: 'garder', 2: 'garder', 3: 'garder' }).pret, true);
    assert.equal(S.etatRevue(P, { 0: 'ecarter', 1: 'garder', 2: 'ecarter', 3: 'garder' }).pret, true);
    // Sans liens (proposition d'avant l'étape 6) : rien ne change.
    assert.equal(S.etatRevue({ ...P, liens: undefined }, { 0: 'ecarter', 1: 'garder', 2: 'garder', 3: 'garder' }).pret, true);
  });
});

// ---------------------------------------------------------------- page du studio (Playwright)

const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const sansNavigateur = (playwright && existsSync(join(WF, 'lib', 'wf.js'))) || process.env.DEFAR_NAVIGATEUR === 'obligatoire' ? false : `wf (${WF}) ou Playwright absent`;

test('page : carte des capacités, opérations des seules capacités activées, choix liés faits ensemble', { skip: sansNavigateur }, async (t) => {
  const dossier = copieSalles();
  const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
  const p = await session.proposer(PROPOSITION);
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav;
  try { nav = await playwright.chromium.launch(); } catch (e) {
    await studio.fermer();
    if (process.env.DEFAR_NAVIGATEUR === 'obligatoire') throw e;
    t.skip(`chromium indisponible : ${e.message}`);
    return;
  }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = [];
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    page.on('pageerror', (e) => problemes.push(e.message));
    await page.goto(`${studio.adresse}#/modele/application`);
    const carte = page.locator('[data-section-application="capacites"]');
    await carte.waitFor();
    assert.match(await carte.textContent(), /Traitements planifiés.*non activée/s);
    assert.match(await carte.textContent(), /Notifications.*activée/s);
    await page.goto(`${studio.adresse}#/nouvelle`);
    const ops = page.locator('[data-operations-types]');
    await ops.waitFor();
    assert.doesNotMatch(await ops.textContent(), /job\.planifier/);
    assert.match(await ops.textContent(), /Traitements planifiés \(planification\).*activerCapacite/s);
    // Revue : trois lignes dans le périmètre, sans choix ; écarter l'activation écarte le job, le garder la garde.
    await page.goto(`${studio.adresse}#/propositions/${p.id}`);
    await page.locator('wf-segmented[data-decision]').first().waitFor({ timeout: 10000 });
    const choix = () => page.locator('wf-segmented[data-decision]').evaluateAll((l) => l.map((e) => e.querySelector('.is-active, [aria-checked="true"], [aria-pressed="true"]')?.textContent.trim() ?? null));
    const choisir = (indice, texte) => page.locator(`wf-segmented[data-decision="${indice}"] button`, { hasText: texte }).click();
    const attendreChoix = async (attendus) => { for (let i = 0; i < 100 && JSON.stringify(await choix()) !== JSON.stringify(attendus); i += 1) await page.waitForTimeout(50); assert.deepEqual(await choix(), attendus); };
    assert.deepEqual(await choix(), [null, null, null], 'aucun choix fait d\'avance');
    assert.match(await page.locator('[data-lien="0"]').textContent(), /Active la capacité « Traitements planifiés », dont se sert une ligne/);
    assert.match(await page.locator('[data-lien="2"]').textContent(), /Se sert de la capacité « Traitements planifiés »/);
    await choisir(0, 'Écarter');
    await attendreChoix(['Écarter', null, 'Écarter']);
    await choisir(2, 'Garder');
    await attendreChoix(['Garder', null, 'Garder']);
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
