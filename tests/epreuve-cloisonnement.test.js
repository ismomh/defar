// Application d'épreuve du cloisonnement par structure (examples/epreuve-cloisonnement, projet fictif ;
// docs/conception-cloisonnement.md, étapes 3 et 4) : modèle valide sans anomalie, résolu en defar-modele/2 avec
// organization/1 et dataScope/1, scénarios verts sur la référence (dont le formulaire réservé à un site par for,
// le cas F3 générique, et le formulaire offert sur chaque site, cloisonné par dataScope, aux approbateurs par
// { level }), démarrage sans avertissement, contrôles dérivés tous verts.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { demarrer } from '../src/execution/demarrage.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { jouerControles, rapportControles } from '../src/fabrication/controles.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/epreuve-cloisonnement');
const CATALOGUE = join(racine, 'examples/catalogue');

async function preparer() {
  const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
  const { modele, essai } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  const moteur = creerMoteur(modele, { implementations, essai });
  moteur.reinitialiser();
  return { projet, modele, essai, transport: transportLocal(creerApi(moteur)) };
}

describe('application d\'épreuve du cloisonnement', () => {
  test('modèle valide, sans aucune anomalie', async () => {
    const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    const { anomalies } = verifierProjet(projet);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
  });

  test('résolue en defar-modele/2 avec organization/1 et dataScope/1 : trois rôles réservés au site Nord, cinq rôles à portée', async () => {
    const { modele } = await preparer();
    assert.equal(modele.format, 'defar-modele/2');
    assert.deepEqual(modele.capabilities, ['changes/1', 'dataScope/1', 'delegation/1', 'organization/1', 'settings/1']);
    assert.deepEqual(modele.organization, {
      module: 'rh-socle', entity: 'rh-socle:Structure', parent: 'parent', level: 'niveau', members: { entity: 'rh-socle:Agent', structure: 'structure' },
    });
    const conditions = Object.fromEntries(Object.entries(modele.moduleRoles).filter(([r]) => r.startsWith('acces:')).map(([r, d]) => [r, d.for ?? null]));
    assert.deepEqual(conditions, {
      'acces:demandeur-nord': { structure: 'SITE-NORD', includeDescendants: true },
      'acces:chef-securite-nord': { structure: 'SITE-NORD', includeDescendants: true },
      'acces:responsable-nord': { structure: 'SITE-NORD', includeDescendants: false },
      'acces:superviseur': null,
      'acces:demandeur-materiel': null,
      'acces:gestionnaire-materiel': null,
      'acces:responsable-materiel': null,
      'acces:correspondant-materiel': null,
      'acces:controleur-materiel': null,
    });
    // Étape 4 : une portée par rôle qui touche une entité cloisonnée, chaque forme représentée.
    const portees = Object.fromEntries(Object.entries(modele.moduleRoles).filter(([r, d]) => r.startsWith('acces:') && d.scope !== undefined).map(([r, d]) => [r, d.scope]));
    assert.deepEqual(portees, {
      'acces:demandeur-materiel': { level: 'SITE' },
      'acces:gestionnaire-materiel': { level: 'SITE' },
      'acces:responsable-materiel': 'descendants',
      'acces:correspondant-materiel': 'structure',
      'acces:controleur-materiel': 'all',
    });
    // dataScope en segments ; l'enfant de la composition est cloisonné d'office par <inverse>.<chemin du parent>.
    assert.deepEqual(modele.entities['acces:Equipement'].behaviors.dataScope, ['structure']);
    assert.deepEqual(modele.entities['acces:DemandeMateriel'].behaviors.dataScope, ['demandeur', 'structure']);
    assert.deepEqual(modele.entities['acces:LigneMateriel'].behaviors.dataScope, ['demande', 'demandeur', 'structure']);
    assert.equal(modele.entities['acces:DemandeAcces'].behaviors.dataScope, undefined);
    // La rubrique suit moduleRoles.
    const rubriques = Object.keys(modele);
    assert.equal(rubriques.indexOf('organization'), rubriques.indexOf('moduleRoles') + 1);
  });

  test('tous les scénarios sont verts sur la référence', async () => {
    const { modele, essai, transport } = await preparer();
    const bilan = await jouerScenarios({ modele, essai, transport });
    assert.equal(bilan.total, 22);
    // Les quatre de la relecture de l'étape 3 vivent dans une fonctionnalité à part (suivre-escalades).
    for (const nom of ['escalade-au-responsable-du-site', 'refus-notifie-au-responsable', 'approbateur-mute', 'organigramme-de-sa-propre-structure']) {
      assert.ok(bilan.resultats.some((r) => r.ok && r.id === `acces:${nom}`), nom);
    }
    // Les dix de l'étape 4 (dataScope et scope) : demandes de matériel et équipements.
    for (const nom of ['demande-accordee-par-son-site', 'chaque-site-son-gestionnaire', 'refus-aux-responsables-de-la-structure',
      'escalade-aux-responsables-de-la-structure', 'portee-des-listes', 'equipement-hors-portee', 'site-sans-gestionnaire',
      'historique-suit-le-demandeur', 'equipements-du-site', 'expedition-dans-le-site']) {
      assert.ok(bilan.resultats.some((r) => r.ok && r.id === `acces:${nom}`), nom);
    }
    assert.ok(bilan.ok, JSON.stringify(bilan.resultats.filter((r) => !r.ok), null, 2));
  });

  test('le démarrage ne signale aucun rôle réservé à une structure absente', async () => {
    const { avertissements } = await demarrer(PROJET, { catalogue: CATALOGUE });
    assert.deepEqual(avertissements, []);
  });

  test('tous les contrôles dérivés passent sur la référence, famille portee comprise', async () => {
    const { modele, essai, transport } = await preparer();
    const bilan = await jouerControles({ modele, essai, transport });
    assert.ok(bilan.ok, rapportControles(bilan));
    assert.ok(bilan.familles.portee.total >= 55, `${bilan.familles.portee.total} contrôles portee`);
  });
});
