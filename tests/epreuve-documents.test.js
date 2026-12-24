// Projet d'épreuve des documents (examples/epreuve-documents, fictif ; docs/conception-documents.md, section 12,
// étape 4) : modèle valide sans anomalie, résolu en defar-modele/2 avec documents/1 (gabarit par son empreinte et son
// inventaire, registre des spécimens), scénarios verts sur la référence (holdout compris), contrôles dérivés verts.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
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
import { fermerLePont } from '../src/pdf/pont.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/epreuve-documents');
const CATALOGUE = join(racine, 'examples/catalogue');
after(() => fermerLePont());

async function preparer() {
  const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
  const { modele, essai, ressources } = resoudreProjet(projet);
  const moteur = creerMoteur(modele, { implementations: new Map(), essai, ressources });
  moteur.reinitialiser();
  return { projet, modele, essai, transport: transportLocal(creerApi(moteur)) };
}

describe('projet d\'épreuve des documents', () => {
  test('modèle valide, sans aucune anomalie', async () => {
    const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    const { anomalies } = verifierProjet(projet);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
  });

  test('résolu en defar-modele/2 avec changes/1, delegation/1, documentRows/1, documents/1, excludedApprovers/1, maxItems/1 et sequences/1 : un document, son gabarit inventorié, son registre de spécimens, une référence séquentielle', async () => {
    const { modele } = await preparer();
    assert.equal(modele.format, 'defar-modele/2');
    assert.deepEqual(modele.capabilities, ['changes/1', 'delegation/1', 'documentRows/1', 'documents/1', 'excludedApprovers/1', 'maxItems/1', 'sequences/1']);
    // Référence séquentielle (étape 8) : unique et en lecture seule d'office, attribuée à la soumission.
    const numero = modele.entities['materiel:DemandeSortie'].members.numero;
    assert.deepEqual([numero.sequence, numero.readOnly, numero.unique, numero.required], [{ format: 'DS-{year}-{n:4}' }, true, true, undefined]);
    assert.deepEqual(modele.workflows[0].transitions.find((t) => t.id.endsWith('soumettre')).onComplete, [{ assign: 'numero' }]);
    const d = modele.documents['materiel:bon-de-sortie'];
    assert.equal(d.entity, 'materiel:DemandeSortie');
    assert.deepEqual(d.specimens, { entity: 'materiel:Specimen', attribute: 'image' });
    assert.match(d.template.resource, /^[0-9a-f]{64}$/);
    assert.equal(d.template.name, 'bon-de-sortie.pdf');
    assert.equal(d.template.inventory.fields.length, Object.keys(d.fields).length + d.blank.length);
    // Lignes répétées (docs/conception-rapports.md, décision R7) : une source par champ de rangée, lue depuis la ligne.
    assert.deepEqual(d.rows, { complements: { relation: 'complements', count: 10 } });
    assert.deepEqual(d.fields['complements.10.equipement'], { row: { relation: 'complements', index: 10 }, value: 'equipement.libelle' });
    assert.equal(modele.entities['materiel:DemandeSortie'].members.complements.maxItems, 10);
    assert.deepEqual(modele.moduleRoles['materiel:chef'].documents, ['materiel:bon-de-sortie']);
    assert.deepEqual(modele.entities['materiel:Specimen'].members.image.renderOnly, { holder: 'titulaire' });
  });

  test('tous les scénarios sont verts sur la référence, celui tenu à l\'écart compris', async () => {
    const { modele, essai, transport } = await preparer();
    const bilan = await jouerScenarios({ modele, essai, transport });
    assert.equal(bilan.total, 26);
    assert.ok(bilan.resultats.some((r) => r.ok && r.id === 'materiel:bon-de-mariama-sans-specimen'));
    assert.ok(bilan.resultats.some((r) => r.ok && r.id === 'materiel:inventaire-a-la-creation'));
    assert.ok(bilan.ok, JSON.stringify(bilan.resultats.filter((r) => !r.ok), null, 2));
  });

  test('tous les contrôles dérivés passent sur la référence', async () => {
    const { modele, essai, transport } = await preparer();
    const bilan = await jouerControles({ modele, essai, transport });
    assert.ok(bilan.ok, rapportControles(bilan));
  });
});
