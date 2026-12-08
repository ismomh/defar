// Cible dotnet-react : ce qui se vérifie sans SDK .NET (le reste est dans cibles/dotnet-react/outils/tester.sh et
// la fabrication des trois applications, job « dotnet-react » de l'intégration continue).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decisionsEnAttente } from '../cibles/dotnet-react/cible.js';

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
