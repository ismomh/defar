// Valide les exemples (gestion-salles, cas valides et invalides) contre les JSON Schema.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerAjv, valider, validerFichier, formaterErreurs, schemaDuFichier } from '../src/schemas.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const ici = fileURLToPath(new URL('.', import.meta.url));
const SCHEMAS = ['app', 'module', 'domain', 'feature', 'roles', 'screen', 'rules', 'events', 'subscriptions', 'notifications', 'data', 'trial', 'scenarios', 'requirements', 'primitives', 'primitives-resolues', 'workflow', 'job', 'service', 'settings', 'actions', 'documents', 'icons', 'imports', 'signoffs', 'renames', 'lifecycle-templates', 'update-scenarios'];
const ajv = creerAjv();
// Types d'éléments fournis par le catalogue d'exemple : leur schéma vit avec le module qui les fournit.
const SCHEMAS_DE_TYPES = {
  workflow: 'business-lifecycle/schemas/workflow.schema.json',
  job: 'planification/schemas/job.schema.json',
  service: 'integrations/schemas/service.schema.json',
};
const ID_DES_TYPES = {};
for (const [type, chemin] of Object.entries(SCHEMAS_DE_TYPES)) {
  const schema = JSON.parse(readFileSync(join(racine, 'examples/catalogue', chemin), 'utf8'));
  ajv.addSchema(schema);
  ID_DES_TYPES[type] = schema.$id;
}
// Forme résolue des primitives : une définition du schéma primitives (le document racine est la sortie d'un traducteur).
ID_DES_TYPES['primitives-resolues'] = 'https://fabrique.local/schemas/primitives/v1.json#/$defs/resolved';
const idDe = (schema) => ID_DES_TYPES[schema] ?? schema;

const lireJson = (chemin) => JSON.parse(readFileSync(chemin, 'utf8'));
const listerJson = (dossier) => readdirSync(dossier).filter((f) => f.endsWith('.json')).sort();

function fichiersDeMetadonnees(dossier) {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) return fichiersDeMetadonnees(chemin);
    return schemaDuFichier(chemin) ? [chemin] : [];
  });
}

describe('exemple de référence gestion-salles', () => {
  const fichiers = fichiersDeMetadonnees(join(racine, 'examples/gestion-salles'));

  test('contient un manifeste, un module complet et ses fonctionnalités', () => {
    const noms = fichiers.map((f) => relative(join(racine, 'examples/gestion-salles'), f)).sort();
    assert.deepEqual(noms, [
      'app.json',
      'modules/reservations/data/reservations.json',
      'modules/reservations/data/salles.json',
      'modules/reservations/data/types-salle.json',
      'modules/reservations/domain.json',
      'modules/reservations/events.json',
      'modules/reservations/features/gerer-salles/feature.json',
      'modules/reservations/features/gerer-salles/scenarios.json',
      'modules/reservations/features/gerer-salles/screens/salle-detail.json',
      'modules/reservations/features/gerer-salles/screens/salle-list.json',
      'modules/reservations/features/gerer-salles/screens/type-salle-list.json',
      'modules/reservations/features/gerer-salles/subscriptions.json',
      'modules/reservations/features/reserver-salle/feature.json',
      'modules/reservations/features/reserver-salle/rules.json',
      'modules/reservations/features/reserver-salle/scenarios.json',
      'modules/reservations/features/reserver-salle/screens/reservation-detail.json',
      'modules/reservations/features/reserver-salle/screens/reservation-list.json',
      'modules/reservations/features/reserver-salle/subscriptions.json',
      'modules/reservations/features/valider-reservation/feature.json',
      'modules/reservations/features/valider-reservation/rules.json',
      'modules/reservations/features/valider-reservation/scenarios.json',
      'modules/reservations/features/valider-reservation/screens/planning-salles.json',
      'modules/reservations/features/valider-reservation/screens/reservation-validation.json',
      'modules/reservations/module.json',
      'modules/reservations/notifications.json',
      'modules/reservations/roles.json',
      'trial.json',
    ]);
  });

  for (const fichier of fichiers) {
    test(relative(racine, fichier), () => {
      const { valide, erreurs } = validerFichier(ajv, fichier);
      assert.ok(valide, `erreurs inattendues :\n${formaterErreurs(erreurs)}`);
    });
  }

  test('chaque fichier déclare le $schema correspondant à son nom', () => {
    for (const fichier of fichiers) assert.equal(lireJson(fichier).$schema, schemaDuFichier(fichier), fichier);
  });
});

describe('exemples valides', () => {
  for (const schema of SCHEMAS) {
    for (const nom of listerJson(join(ici, 'valides', schema))) {
      test(`${schema}/${nom}`, () => {
        const { valide, erreurs } = valider(ajv, idDe(schema), lireJson(join(ici, 'valides', schema, nom)));
        assert.ok(valide, `erreurs inattendues :\n${formaterErreurs(erreurs)}`);
      });
    }
  }
});

describe('exemples invalides', () => {
  const { $comment, ...attendus } = lireJson(join(ici, 'invalides/attendus.json'));
  const presents = SCHEMAS.flatMap((s) => listerJson(join(ici, 'invalides', s)).map((n) => `${s}/${n}`));

  test('chaque exemple invalide a une erreur attendue, et inversement', () => {
    assert.deepEqual(presents.sort(), Object.keys(attendus).sort());
  });

  for (const cas of presents) {
    test(cas, () => {
      const [schema] = cas.split('/');
      const { valide, erreurs } = valider(ajv, idDe(schema), lireJson(join(ici, 'invalides', cas)));
      assert.equal(valide, false, 'le document aurait dû être refusé');
      const { chemin, motCle } = attendus[cas];
      assert.ok(
        erreurs.some((e) => e.instancePath === chemin && e.keyword === motCle),
        `erreur attendue « ${motCle} » sur ${chemin}, obtenu :\n${formaterErreurs(erreurs)}`,
      );
    });
  }
});

describe('schémas', () => {
  test('les schémas sont eux-mêmes valides (draft 2020-12, mode strict)', () => {
    for (const schema of SCHEMAS) {
      assert.ok(ajv.getSchema(ID_DES_TYPES[schema] ?? `https://fabrique.local/schemas/${schema}/v1.json`), schema);
    }
  });

  test("les modules du catalogue d'exemple sont valides, et la version de chaque type est celle du $id de son schéma", () => {
    const catalogue = join(racine, 'examples/catalogue');
    for (const nom of readdirSync(catalogue)) {
      const chemin = join(catalogue, nom, 'module.json');
      const { valide, erreurs } = validerFichier(ajv, chemin);
      assert.ok(valide, `${nom} : erreurs inattendues :\n${formaterErreurs(erreurs)}`);
      for (const [type, def] of Object.entries(lireJson(chemin).elementTypes ?? {})) {
        const id = lireJson(join(catalogue, nom, def.schema)).$id;
        assert.match(id, new RegExp(`/v${def.version ?? 1}\\.json$`), `${nom}:${type}`);
        assert.equal(def.generators, undefined, `${nom}:${type} : generators est obsolète`);
      }
    }
  });
});

test('paramètre numérique sans bornes : un seul message métier, et un minimum seul n\'est pas dit « propriété non prévue » (relecture de l\'étape 9 du chantier 13)', () => {
  const ajv = creerAjv();
  const messages = (def) => valider(ajv, 'settings', { settings: { seuil: { label: 'Seuil', ...def } } }).erreurs.map((e) => [e.instancePath, e.message]);
  const attendu = [['/settings/seuil', 'un nombre entier a une valeur minimale (min) et une valeur maximale (max) : indiquez les deux']];
  assert.deepEqual(messages({ type: 'integer', default: 3 }), attendu);
  assert.deepEqual(messages({ type: 'integer', default: 3, min: 1 }), attendu);
  assert.deepEqual(messages({ type: 'integer', default: 3, min: 1, max: 9 }), []);
  assert.match(messages({ type: 'amount', default: 3 })[0][1], /indiquez les deux/);
});
