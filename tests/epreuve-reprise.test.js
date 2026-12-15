// Projet d'épreuve de la reprise de données (examples/epreuve-reprise, fictif ; docs/conception-reprise.md, étape 2) :
// modèle valide sans anomalie, résolu en defar-modele/2 avec import/1 (reprises du module, rubrique imports du rôle),
// scénarios verts sur la référence (celui tenu à l'écart compris), contrôles dérivés verts, fichiers d'import d'essai
// identiques à ce que produit scripts/fichiers-d-import-d-essai.mjs.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { jouerControles, rapportControles } from '../src/fabrication/controles.js';
import { FICHIERS_DE_L_EPREUVE } from '../scripts/fichiers-d-import-d-essai.mjs';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/epreuve-reprise');
const CATALOGUE = join(racine, 'examples/catalogue');

async function preparer() {
  const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
  const { modele, essai, ressources } = resoudreProjet(projet);
  const moteur = creerMoteur(modele, { implementations: new Map(), essai, ressources });
  moteur.reinitialiser();
  return { projet, modele, essai, ressources, transport: transportLocal(creerApi(moteur)) };
}

describe('projet d\'épreuve de la reprise de données', () => {
  test('modèle valide, sans aucune anomalie', async () => {
    const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    const { anomalies } = verifierProjet(projet);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
  });

  test('résolu en defar-modele/2 avec import/1 : quatre reprises, dont deux d\'entités de rh-socle, citées par le rôle du repreneur', async () => {
    const { modele, essai } = await preparer();
    assert.equal(modele.format, 'defar-modele/2');
    assert.deepEqual(modele.capabilities, ['dataScope/1', 'import/1', 'organization/1', 'sequences/1']);
    assert.deepEqual(Object.fromEntries(Object.entries(modele.imports).map(([id, r]) => [id, [r.entity, r.match, r.onExisting]])), {
      'fournitures:categories': ['fournitures:CategorieFourniture', ['code'], 'reject'],
      'fournitures:structures': ['rh-socle:Structure', ['code'], 'reject'],
      'fournitures:agents': ['rh-socle:Agent', ['matricule'], 'reject'],
      'fournitures:demandes': ['fournitures:Demande', ['numeroAncien'], 'update'],
    });
    const demandes = modele.imports['fournitures:demandes'];
    assert.deepEqual(demandes.states, { statut: ['VALIDEE', 'REFUSEE', 'SOUMISE'] });
    assert.deepEqual(demandes.openCircuits, { author: 'demandeur' });
    assert.deepEqual(demandes.exempt, { notInPast: ['dateBesoin'], rules: ['fournitures:montantPlafonne'] });
    assert.equal(demandes.lines.entity, 'fournitures:LigneDemande');
    assert.deepEqual(modele.moduleRoles['fournitures:repreneur'].imports, ['fournitures:categories', 'fournitures:structures', 'fournitures:agents', 'fournitures:demandes']);
    // Les fichiers d'import d'essai sont des ressources du seul jeu d'essai, cités par les étapes, jamais par le modèle.
    assert.ok(!JSON.stringify(modele).includes('demandes-essai.xlsx'));
    const etape = essai.scenarios.flatMap((s) => s.steps).find((x) => x.import === 'fournitures:demandes');
    assert.match(etape.file.resource, /^[0-9a-f]{64}$/);
  });

  test('tous les scénarios sont verts sur la référence, celui tenu à l\'écart compris', async () => {
    const { modele, essai, ressources, transport } = await preparer();
    const bilan = await jouerScenarios({ modele, essai, ressources, transport });
    assert.equal(bilan.total, 16);
    assert.ok(bilan.resultats.some((r) => r.ok && r.holdout && r.id === 'fournitures:demande-modifiee-depuis-la-reprise'));
    assert.ok(bilan.ok, JSON.stringify(bilan.resultats.filter((r) => !r.ok), null, 2));
  });

  test('sans les ressources de l\'essai, une étape import échoue en le disant', async () => {
    const { modele, essai, transport } = await preparer();
    const bilan = await jouerScenarios({ modele, essai, transport, scenarios: essai.scenarios.filter((s) => s.id === 'fournitures:fenetre-fermee') });
    assert.equal(bilan.ok, false);
    assert.match(bilan.resultats[0].etapes[0].erreurs[0], /ressource absente/);
  });

  test('application refusée (422 import-rejected) : le constat import lit le lot refusé que porte la réponse', async () => {
    // Le refus n'est pas atteignable par une étape seule (contrôle et application s'enchaînent sans rien entre eux) :
    // le transport fait saisir à Léo, juste avant l'application, une demande sous le numéro R-103 de l'ancien registre.
    const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    const { modele, essai, ressources } = resoudreProjet(projet);
    const moteur = creerMoteur(modele, { implementations: new Map(), essai, ressources });
    moteur.reinitialiser();
    const api = creerApi(moteur);
    const local = transportLocal(api);
    const transport = async (methode, chemin, options) => {
      if (methode === 'POST' && chemin.endsWith('/apply')) {
        const categorie = moteur.magasin.tous('fournitures:CategorieFourniture')[0].id;
        await local('POST', '/api/data/fournitures/Demande', { persona: 'leo', corps: { numeroAncien: 'R-103', objet: 'Saisie concurrente', dateBesoin: '2027-01-20', categorie } });
      }
      return local(methode, chemin, options);
    };
    const modeleDeScenario = essai.scenarios.find((x) => x.id === 'fournitures:demandes-reprises-sans-effet');
    const scenario = {
      ...modeleDeScenario, id: 'fournitures:application-refusee', label: 'Application refusée', holdout: false,
      steps: [{ ...modeleDeScenario.steps[0], names: undefined, expect: {
        refused: 'import-rejected',
        import: { status: 'rejected', created: 3, rejected: 2, errors: [
          { line: 4, column: 'N° registre', code: 'existe' },
          { line: 5, sheet: 'Lignes', code: 'parent' },
        ] },
      } }],
    };
    delete scenario.steps[0].names;
    const bilan = await jouerScenarios({ modele, essai, ressources, transport, scenarios: [scenario] });
    assert.ok(bilan.ok, JSON.stringify(bilan.resultats, null, 2));
  });

  test('tous les contrôles dérivés passent sur la référence, famille reprise comprise (fichiers d\'import d\'essai transmis)', async () => {
    const { modele, essai, ressources, transport } = await preparer();
    const bilan = await jouerControles({ modele, essai, ressources, transport });
    assert.ok(bilan.ok, rapportControles(bilan));
    assert.ok(bilan.controles.filter((c) => c.famille === 'reprise').length > 200, 'famille reprise jouée sur les fichiers d\'essai');
  });

  test('fichiers d\'import d\'essai identiques à ce que produit le script', () => {
    for (const [nom, produire] of Object.entries(FICHIERS_DE_L_EPREUVE)) {
      assert.ok(readFileSync(join(PROJET, 'modules/fournitures/imports', nom)).equals(produire()), nom);
    }
  });
});
