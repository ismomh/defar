// Cible dotnet-react : ce qui se vérifie sans SDK .NET (le reste est dans cibles/dotnet-react/outils/tester.sh et
// la fabrication des trois applications, job « dotnet-react » de l'intégration continue).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decisionsEnAttente, versionSystemeDe } from '../cibles/dotnet-react/cible.js';

describe('cible dotnet-react : décisions de migration en attente', () => {
  test('toutes celles de l\'historique, pas seulement de la migration écrite à l\'instant ; une décision tranchée ne compte plus', () => {
    const dossier = mkdtempSync(join(tmpdir(), 'defar-migrations-'));
    try {
      writeFileSync(join(dossier, 'V1__initiale.sql'), 'CREATE TABLE "t" ("id" uuid);\n');
      writeFileSync(join(dossier, 'V2__version_0_2_0.sql'), '-- À DÉCIDER : table « t » : type de « a » changé (bigint → numeric)\n-- ALTER TABLE "t" ALTER COLUMN "a" TYPE numeric;\n');
      writeFileSync(join(dossier, 'V10__version_0_10_0.sql'), '-- DÉCIDÉ : table « t » : colonne « b » retirée\n'
        // Une marque écrite en forme décomposée (NFD, certains éditeurs) reste une marque.
        + '-- À DÉCIDER : table « t » : « c » devient unique\n'.normalize('NFD'));
      writeFileSync(join(dossier, 'V2.modele.json'), '{}');
      assert.deepEqual(decisionsEnAttente(dossier), [
        'V2__version_0_2_0.sql : table « t » : type de « a » changé (bigint → numeric)',
        'V10__version_0_10_0.sql : table « t » : « c » devient unique',
      ]);
      assert.deepEqual(decisionsEnAttente(join(dossier, 'absent')), []);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});

describe('cible dotnet-react : version des tables du système', () => {
  test('lue dans l\'en-tête de la migration V<n> ; 1 sans en-tête (migration écrite avant l\'annuaire persistant)', () => {
    const dossier = mkdtempSync(join(tmpdir(), 'defar-migrations-'));
    try {
      writeFileSync(join(dossier, 'V1__initiale.sql'), '-- Migration initiale de « x » 0.1.0\nCREATE SEQUENCE "defar_ordre";\n');
      writeFileSync(join(dossier, 'V2__version_0_2_0.sql'), '-- Migration suivante\n-- Tables du système mises à jour depuis la version 1.\n-- Tables du système : version 2.\n');
      writeFileSync(join(dossier, 'V12__version_1_0_0.sql'), '-- Tables du système : version 2.\n'.normalize('NFD'));
      assert.equal(versionSystemeDe(dossier, 1), 1);
      assert.equal(versionSystemeDe(dossier, 2), 2);
      assert.equal(versionSystemeDe(dossier, 12), 2);
      assert.equal(versionSystemeDe(dossier, 3), 1);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });

  test('le compose crée un compte restreint pour l\'application', () => {
    const compose = readFileSync(new URL('../cibles/dotnet-react/gabarit/compose.yaml', import.meta.url), 'utf8');
    const script = readFileSync(new URL('../cibles/dotnet-react/gabarit/base/initdb/10-compte-application.sh', import.meta.url), 'utf8');
    assert.match(compose, /\.\/base\/initdb:\/docker-entrypoint-initdb\.d:ro/);
    assert.doesNotMatch(compose, /POSTGRES_USER/);
    assert.match(compose, /DEFAR_OIDC_AUDIENCES: \$\{DEFAR_OIDC_AUDIENCES:-\{\{nom\}\}\}/);
    assert.match(script, /NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS/);
    // Syntaxe du script (une apostrophe seule dans un message « ${…:?…} » le casse).
    execFileSync('bash', ['-n', fileURLToPath(new URL('../cibles/dotnet-react/gabarit/base/initdb/10-compte-application.sh', import.meta.url))]);
  });
});
