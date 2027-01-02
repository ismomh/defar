// Capacités activables, étape 5 (docs/conception-capacites.md, section 9 ; docs/edition.md, « Capacités ») :
// opérations activerCapacite et desactiverCapacite, garde des opérations génériques sur app.json (chemin et
// fichier entier) et message de module-du-type-non-declare (décision 6). Les phrases de la comparaison sont
// dans tests/comparaison.test.js. Sur gestion-salles (et conges), avec le catalogue d'exemple.
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace, validerEspace } from '../src/espace.js';
import { appliquerOperations, proposer } from '../src/edition.js';
import { chargerTableDesTypes } from '../src/operations-types.js';
import { CAPACITES_DU_NOYAU } from '../src/capacites.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const salles = () => ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const M = 'reservations';

/** Code de l'ErreurEdition levée par les opérations, ou null si elles s'appliquent. */
function refus(espace, operations) {
  try {
    appliquerOperations(espace, operations);
    return null;
  } catch (e) {
    return { code: e.code ?? null, message: e.message, indice: e.indice };
  }
}
const codeDe = (espace, operations) => refus(espace, operations)?.code ?? null;
const cles = (anomalies) => anomalies.map((a) => `${a.gravite} ${a.code} ${a.fichier} ${a.chemin}`);

before(async () => { await chargerTableDesTypes(CATALOGUE); });

describe('activerCapacite', () => {
  test('noyau : retire le false d\'une capacité par défaut ; app.json revient à son état d\'origine', () => {
    const e = salles();
    const { espace: desactive } = appliquerOperations(e, [{ op: 'desactiverCapacite', capacite: 'files' }]);
    assert.deepEqual(desactive.fichiers.get('app.json').activations, { files: false });
    const { espace } = appliquerOperations(desactive, [{ op: 'activerCapacite', capacite: 'files' }]);
    assert.deepEqual(espace.fichiers.get('app.json'), e.fichiers.get('app.json'));
    assert.equal(Object.hasOwn(espace.fichiers.get('app.json'), 'activations'), false);
  });

  test('noyau : écrit true pour une capacité au besoin (niveau prêté le temps du test)', () => {
    const niveau = CAPACITES_DU_NOYAU.externalApi.level;
    CAPACITES_DU_NOYAU.externalApi.level = 'onDemand';
    try {
      const { espace } = appliquerOperations(salles(), [{ op: 'activerCapacite', capacite: 'externalApi' }]);
      assert.deepEqual(espace.fichiers.get('app.json').activations, { externalApi: true });
      // Au besoin et non écrite, elle n'est pas activée : rien à désactiver.
      assert.equal(codeDe(salles(), [{ op: 'desactiverCapacite', capacite: 'externalApi' }]), 'capacite-deja-inactive');
      // Un false écrit à la main sur une capacité au besoin (redondant, permis) devient true.
      const e = salles();
      e.fichiers.set('app.json', { ...e.fichiers.get('app.json'), activations: { externalApi: false } });
      const { espace: e2 } = appliquerOperations(e, [{ op: 'activerCapacite', capacite: 'externalApi' }]);
      assert.deepEqual(e2.fichiers.get('app.json').activations, { externalApi: true });
    } finally {
      CAPACITES_DU_NOYAU.externalApi.level = niveau;
    }
  });

  test('catalogue, avec un module : déclare le module et ajoute la dépendance et ses types ; projet valide, relevé à jour', async () => {
    const e = salles();
    const p = await proposer(e, [{ op: 'activerCapacite', capacite: 'planification', module: M, version: '^1.1' }]);
    assert.deepEqual(p.espace.fichiers.get('app.json').modules.catalog.at(-1), { name: 'planification', version: '^1.1' });
    assert.deepEqual(p.espace.fichiers.get(`modules/${M}/module.json`).dependsOn.at(-1), { module: 'planification', version: '^1.1', uses: ['elementTypes.job'] });
    assert.equal(p.valide, true);
    assert.deepEqual(p.introduites, []);
    const { releve } = await validerEspace(p.espace);
    const planification = releve.capacites.find((x) => x.capacite === 'planification');
    assert.deepEqual({ ...planification, usages: planification.usages.length }, {
      capacite: 'planification', label: 'Traitements planifiés', level: 'onDemand', origine: 'catalogue', activee: true,
      source: 'modules.catalog', verifiee: true, execution: ['timers/1'], usages: 0,
    });
  });

  test('catalogue, sans module : seul le manifeste change', () => {
    const e = salles();
    const { espace } = appliquerOperations(e, [{ op: 'activerCapacite', capacite: 'integrations', version: '^1.1' }]);
    assert.deepEqual(espace.fichiers.get('app.json').modules.catalog.at(-1), { name: 'integrations', version: '^1.1' });
    assert.deepEqual(espace.fichiers.get(`modules/${M}/module.json`), e.fichiers.get(`modules/${M}/module.json`));
  });

  test('activer puis utiliser dans la même proposition : la capacité, puis l\'opération de son type', async () => {
    const p = await proposer(salles(), [
      { op: 'activerCapacite', capacite: 'planification', module: M, version: '^1.1' },
      { op: 'ajouterEvenement', module: M, evenement: 'PurgeDemandee', label: 'Purge demandée' },
      { op: 'job.planifier', module: M, fonctionnalite: 'reserver-salle', element: 'purge', label: 'Purger', periodicite: { daily: '03:00' }, evenement: 'PurgeDemandee' },
    ]);
    assert.equal(p.espace.fichiers.get(`modules/${M}/features/reserver-salle/purge.json`).type, 'job');
    assert.equal(p.valide, true, JSON.stringify(p.anomalies));
    assert.deepEqual(p.introduites, []);
  });

  test('refus faute d\'un requires : la capacité à activer d\'abord est nommée, sans cascade', () => {
    const e = salles();
    const sans = [{ op: 'desactiverCapacite', capacite: 'notifications' }, { op: 'desactiverCapacite', capacite: 'business-lifecycle' }];
    const r = refus(e, [...sans, { op: 'activerCapacite', capacite: 'business-lifecycle', version: '^2.2' }]);
    assert.equal(r.code, 'capacite-requise-non-active');
    assert.equal(r.indice, 2);
    assert.match(r.message, /« Cycle de vie et approbations » \(business-lifecycle\) requiert la capacité « Notifications » \(notifications\), qui n'est pas activée : activez-la d'abord, dans la même proposition \(activerCapacite, capacité « notifications »\)/);
    // L'exigence activée d'abord, dans la même proposition : accepté.
    const { espace } = appliquerOperations(e, [...sans, { op: 'activerCapacite', capacite: 'notifications' }, { op: 'activerCapacite', capacite: 'business-lifecycle', version: '^2.2' }]);
    assert.ok(espace.fichiers.get('app.json').modules.catalog.some((c) => c.name === 'business-lifecycle'));
    assert.equal(Object.hasOwn(espace.fichiers.get('app.json'), 'activations'), false);
  });

  test('ajouterDependance vers une capacité non déclarée : mêmes refus qu\'activerCapacite (requires, version)', () => {
    const e = salles();
    const sans = [{ op: 'desactiverCapacite', capacite: 'notifications' }, { op: 'desactiverCapacite', capacite: 'business-lifecycle' }];
    const dep = (version) => ({ op: 'ajouterDependance', module: M, dependance: 'business-lifecycle', version });
    const r = refus(e, [...sans, dep('^2.2')]);
    assert.equal(r.code, 'capacite-requise-non-active');
    assert.equal(r.indice, 2);
    assert.match(r.message, /requiert la capacité « Notifications » \(notifications\)/);
    const v = refus(e, [sans[1], dep('^9.0')]);
    assert.equal(v.code, 'version-non-satisfaite');
    // Exigence active, version admise : la dépendance déclare la capacité (elle l'active, comme le dit la comparaison).
    const { espace } = appliquerOperations(e, [sans[1], dep('^2.2')]);
    assert.ok(espace.fichiers.get('app.json').modules.catalog.some((c) => c.name === 'business-lifecycle'));
  });

  test('refus : un code par motif', () => {
    const e = salles();
    const cas = {
      'capacite-deja-active': [{ op: 'activerCapacite', capacite: 'files' }],
      'capacite-du-coeur': [{ op: 'activerCapacite', capacite: 'events' }],
      'capacite-inconnue': [{ op: 'activerCapacite', capacite: 'inconnue' }],
      'version-obligatoire': [{ op: 'activerCapacite', capacite: 'planification' }],
      'version-non-satisfaite': [{ op: 'activerCapacite', capacite: 'planification', version: '^2.0' }],
      'parametres-invalides': [{ op: 'activerCapacite', capacite: 'files', module: M }],
      'module-inconnu': [{ op: 'activerCapacite', capacite: 'planification', module: 'absent', version: '^1.1' }],
    };
    for (const [code, ops] of Object.entries(cas)) assert.equal(codeDe(e, ops), code, code);
  });

  test('messages des refus : niveau, module de contenu, catalogue absent, version proposée', () => {
    const e = salles();
    assert.match(refus(e, [{ op: 'activerCapacite', capacite: 'files' }]).message, /« Fichiers » \(files\) est déjà activée \(par son niveau, « par défaut »\)/);
    assert.match(refus(e, [{ op: 'activerCapacite', capacite: 'events' }]).message, /« events » \(Événements\) fait partie du cœur : toujours actif, il ne s'active ni ne se désactive/);
    const contenu = refus(e, [{ op: 'activerCapacite', capacite: 'rh-socle' }]);
    assert.equal(contenu.code, 'capacite-inconnue');
    assert.match(contenu.message, /« rh-socle » est un module de contenu du catalogue, pas une capacité : un module local le déclare par ajouterDependance/);
    assert.match(refus(e, [{ op: 'activerCapacite', capacite: 'inconnue' }]).message, /capacités du noyau notifications, aggregates, files, externalApi, settings, organization, documents, import, sequences, actions, changes, capacités du catalogue business-lifecycle, integrations, planification/);
    const sansCatalogue = ouvrirEspace(join(racine, 'examples/gestion-salles'));
    const r = refus(sansCatalogue, [{ op: 'activerCapacite', capacite: 'planification', version: '^1.1' }]);
    assert.equal(r.code, 'capacite-inconnue');
    assert.match(r.message, /sans catalogue, aucune capacité du catalogue n'est connue/);
    assert.match(refus(e, [{ op: 'activerCapacite', capacite: 'planification' }]).message, /version disponible 1\.1\.0 : « \^1\.1 »/);
  });

  test('capacité du catalogue déjà déclarée : le refus nomme ajouterDependance pour un module qui ne s\'en sert pas encore', () => {
    const e = salles();
    const declaree = refus(e, [{ op: 'activerCapacite', capacite: 'business-lifecycle', version: '^2.0' }]);
    assert.equal(declaree.code, 'capacite-deja-active');
    assert.match(declaree.message, /déjà activée \(déclarée dans modules\.catalog\)/);
    const { espace } = appliquerOperations(e, [{ op: 'activerCapacite', capacite: 'planification', version: '^1.1' }]);
    const r = refus(espace, [{ op: 'activerCapacite', capacite: 'planification', module: M, version: '^1.1' }]);
    assert.equal(r.code, 'capacite-deja-active');
    assert.match(r.message, /ajoutez-lui la dépendance \(ajouterDependance, module « reservations », dependance « planification », utilise \["elementTypes\.job"\]\)/);
  });
});

describe('desactiverCapacite', () => {
  test('noyau : écrit false ; une capacité utilisée introduit capacite-non-activee, et elle seule', async () => {
    const p = await proposer(salles(), [{ op: 'desactiverCapacite', capacite: 'files' }]);
    assert.deepEqual(p.espace.fichiers.get('app.json').activations, { files: false });
    assert.equal(p.valide, false);
    assert.deepEqual(cles(p.introduites), ['erreur capacite-non-activee modules/reservations/domain.json /entities/Salle/attributes/photo']);
    assert.match(p.introduites[0].message, /activez-la \(activerCapacite, capacité « files »\)/);
  });

  test('noyau : une capacité inutilisée se désactive sans anomalie, et le relevé la dit désactivée', async () => {
    const p = await proposer(salles(), [{ op: 'desactiverCapacite', capacite: 'aggregates' }]);
    assert.equal(p.valide, true);
    assert.deepEqual(p.introduites, []);
    const { releve } = await validerEspace(p.espace);
    const c = releve.capacites.find((x) => x.capacite === 'aggregates');
    assert.equal(c.activee, false);
    assert.equal(c.source, 'activations');
  });

  test('catalogue : retire le module et les dépendances qui le visent ; les usages restants sortent en anomalies introduites', async () => {
    const conges = ouvrirEspace(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
    const p = await proposer(conges, [{ op: 'desactiverCapacite', capacite: 'planification' }]);
    assert.equal(p.espace.fichiers.get('app.json').modules.catalog.some((c) => c.name === 'planification'), false);
    assert.equal((p.espace.fichiers.get('modules/conges/module.json').dependsOn ?? []).some((d) => d.module === 'planification'), false);
    assert.deepEqual(p.journal[0].dependancesRetirees, ['conges']);
    assert.equal(p.valide, false);
    assert.ok(p.introduites.some((a) => a.code === 'type-element-inconnu' && a.fichier.endsWith('/classement.json')), JSON.stringify(cles(p.introduites)));
  });

  test('désactiver une exigence d\'une capacité active : dependance-de-capacite introduite (pas de refus)', async () => {
    const p = await proposer(salles(), [{ op: 'desactiverCapacite', capacite: 'notifications' }]);
    assert.ok(cles(p.introduites).includes('erreur dependance-de-capacite app.json /modules/catalog/1'), JSON.stringify(cles(p.introduites)));
  });

  test('refus : capacité déjà inactive, notion du cœur, module de contenu', () => {
    const e = salles();
    assert.equal(codeDe(e, [{ op: 'desactiverCapacite', capacite: 'files' }, { op: 'desactiverCapacite', capacite: 'files' }]), 'capacite-deja-inactive');
    const r = refus(e, [{ op: 'desactiverCapacite', capacite: 'planification' }]);
    assert.equal(r.code, 'capacite-deja-inactive');
    assert.match(r.message, /son module n'est pas déclaré dans modules\.catalog/);
    assert.equal(codeDe(e, [{ op: 'desactiverCapacite', capacite: 'roles' }]), 'capacite-du-coeur');
    assert.equal(codeDe(e, [{ op: 'desactiverCapacite', capacite: 'rh-socle' }]), 'capacite-inconnue');
  });
});

describe('garde des opérations génériques', () => {
  test('chemin : activations ne s\'écrit pas par ajouter, remplacer ni supprimer', () => {
    const e = salles();
    const ajout = refus(e, [{ op: 'ajouter', fichier: 'app.json', chemin: '/activations', valeur: { files: false } }]);
    assert.equal(ajout.code, 'activation-reservee');
    assert.match(ajout.message, /activerCapacite ou desactiverCapacite/);
    const desactive = [{ op: 'desactiverCapacite', capacite: 'files' }];
    assert.equal(codeDe(e, [...desactive, { op: 'remplacer', fichier: 'app.json', chemin: '/activations/files', valeur: true }]), 'activation-reservee');
    assert.equal(codeDe(e, [...desactive, { op: 'ajouter', fichier: 'app.json', chemin: '/activations/aggregates', valeur: false }]), 'activation-reservee');
    assert.equal(codeDe(e, [...desactive, { op: 'supprimer', fichier: 'app.json', chemin: '/activations/files' }]), 'activation-reservee');
    assert.equal(codeDe(e, [...desactive, { op: 'supprimer', fichier: 'app.json', chemin: '/activations' }]), 'activation-reservee');
  });

  test('chemin : un module porteur d\'un bloc activation ne s\'ajoute pas à modules.catalog ; un module de contenu, si', () => {
    const e = salles();
    const r = refus(e, [{ op: 'ajouter', fichier: 'app.json', chemin: '/modules/catalog/-', valeur: { name: 'planification', version: '^1.1' } }]);
    assert.equal(r.code, 'activation-reservee');
    assert.match(r.message, /« planification » est la capacité du catalogue « Traitements planifiés » : elle s'active par activerCapacite \(capacité « planification », version « \^1\.1 »\)/);
    // Retirer puis remettre un module de contenu : permis.
    assert.equal(codeDe(e, [
      { op: 'supprimer', fichier: 'app.json', chemin: '/modules/catalog/0' },
      { op: 'ajouter', fichier: 'app.json', chemin: '/modules/catalog/-', valeur: { name: 'rh-socle', version: '^1.4' } },
    ]), null);
    // Changer la contrainte de version d'une capacité déclarée : permis (ni ajout ni activation).
    assert.equal(codeDe(e, [{ op: 'remplacer', fichier: 'app.json', chemin: '/modules/catalog/1/version', valeur: '^2.2' }]), null);
    // Retirer une capacité déclarée : la section 9 ne garde que l'ajout ; la comparaison la dit désactivée.
    assert.equal(codeDe(e, [{ op: 'supprimer', fichier: 'app.json', chemin: '/modules/catalog/1' }]), null);
  });

  test('sans catalogue : aucun module ne s\'ajoute à modules.catalog par une opération générique', () => {
    const e = ouvrirEspace(join(racine, 'examples/gestion-salles'));
    const r = refus(e, [{ op: 'ajouter', fichier: 'app.json', chemin: '/modules/catalog/-', valeur: { name: 'planification', version: '^1.1' } }]);
    assert.equal(r?.code, 'activation-reservee');
    assert.match(r.message, /sans catalogue.*activerCapacite.*ajouterDependance/);
    const app = e.fichiers.get('app.json');
    assert.equal(codeDe(e, [{ op: 'remplacer', fichier: 'app.json', chemin: '', valeur: { ...app, modules: { ...app.modules, catalog: [...app.modules.catalog, { name: 'x', version: '^1.0' }] } } }]), 'activation-reservee');
    // Le reste du manifeste s'écrit ; retirer un module déclaré aussi.
    assert.equal(codeDe(e, [{ op: 'remplacer', fichier: 'app.json', chemin: '/label', valeur: 'Salles' }]), null);
    assert.equal(codeDe(e, [{ op: 'remplacer', fichier: 'app.json', chemin: '/modules/catalog/1/version', valeur: '^2.2' }]), null);
  });

  test('fichier entier : refusé si les activations ou les capacités déclarées changent, permis sinon', () => {
    const e = salles();
    const app = e.fichiers.get('app.json');
    assert.equal(codeDe(e, [{ op: 'remplacer', fichier: 'app.json', chemin: '', valeur: { ...app, activations: { files: false } } }]), 'activation-reservee');
    assert.equal(codeDe(e, [{ op: 'remplacer', fichier: 'app.json', chemin: '', valeur: { ...app, modules: { ...app.modules, catalog: [...app.modules.catalog, { name: 'integrations', version: '^1.1' }] } } }]), 'activation-reservee');
    assert.equal(codeDe(e, [{ op: 'remplacer', fichier: 'app.json', chemin: '', valeur: { ...app, label: 'Salles' } }]), null);
    // Activations écrites par la ligne typée, puis app.json entier réécrit sans y toucher : permis ; le supprimer : refusé.
    const { espace } = appliquerOperations(e, [{ op: 'desactiverCapacite', capacite: 'aggregates' }]);
    const avecActivations = espace.fichiers.get('app.json');
    assert.equal(codeDe(espace, [{ op: 'remplacer', fichier: 'app.json', chemin: '', valeur: { ...avecActivations, label: 'Salles' } }]), null);
    assert.equal(codeDe(espace, [{ op: 'supprimer', fichier: 'app.json', chemin: '' }]), 'activation-reservee');
  });

  test('les autres fichiers ne sont pas gardés : un bloc activation dans un module local relève du validateur', async () => {
    const p = await proposer(salles(), [{ op: 'ajouter', fichier: `modules/${M}/module.json`, chemin: '/activation', valeur: { label: 'X', level: 'default' } }]);
    assert.deepEqual(cles(p.introduites), [`erreur activation-hors-catalogue modules/${M}/module.json /activation`]);
  });
});

describe('module-du-type-non-declare nomme l\'opération qui déclare le fournisseur (décision 6)', () => {
  const op = { op: 'job.planifier', module: M, fonctionnalite: 'reserver-salle', element: 'purge', label: 'Purger', periodicite: { daily: '03:00' }, evenement: 'ReservationValidee' };
  test('capacité non déclarée : activerCapacite, avec le module et la version proposée', () => {
    const r = refus(salles(), [op]);
    assert.equal(r.code, 'module-du-type-non-declare');
    assert.match(r.message, /déclarez-le d'abord, dans la même proposition \(activerCapacite, capacité « planification » \(Traitements planifiés\), module « reservations », version « \^1\.1 »\)/);
    assert.doesNotMatch(r.message, /ajouterDependance/);
  });
  test('capacité déclarée par le projet, absente des dépendances du module : ajouterDependance', () => {
    const r = refus(salles(), [{ op: 'activerCapacite', capacite: 'planification', version: '^1.1' }, op]);
    assert.equal(r.code, 'module-du-type-non-declare');
    assert.match(r.message, /\(ajouterDependance, module « reservations », dependance « planification », utilise \["elementTypes\.job"\]\)/);
  });
  test('migration d\'un type non déclaré : même remède', () => {
    const r = refus(salles(), [{ op: 'migrerElements', module: M, type: 'job' }]);
    assert.equal(r.code, 'module-du-type-non-declare');
    assert.match(r.message, /activerCapacite, capacité « planification »/);
  });
});
