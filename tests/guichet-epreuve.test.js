// Projet d'épreuve du chantier 14 (examples/guichet-epreuve, analyse-pilote-formulaires.md, section 6) :
// modèle fictif à l'échelle d'une vraie application, valide sans anomalie, résolu, aux tailles visées,
// et dont tous les scénarios passent sur le moteur de référence.
import { test, describe, before } from 'node:test';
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
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/guichet-epreuve');
const CATALOGUE = join(racine, 'examples/catalogue');
const LOCAUX = ['guichet', 'personnel', 'sante', 'finances', 'acces', 'moyens', 'monetique'];

const local = (nom) => LOCAUX.includes(nom.split(':')[0]);

describe('projet d\'épreuve du chantier 14 (guichet de formulaires, fictif)', () => {
  let projet;
  let resolu;
  before(async () => {
    projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    resolu = resoudreProjet(projet);
  });

  test('projet valide, sans erreur ni avertissement', () => {
    const { anomalies } = verifierProjet(projet);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
  });

  test('résolu en defar-modele/1, aux tailles d\'une vraie application', () => {
    const { modele } = resolu;
    assert.equal(modele.format, 'defar-modele/1');
    assert.deepEqual(Object.keys(modele.modules).filter(local).sort(), [...LOCAUX].sort());
    const entites = Object.keys(modele.entities).filter(local);
    assert.ok(entites.length >= 40, `${entites.length} entités`);
    assert.ok(modele.workflows.length >= 30, `${modele.workflows.length} workflows`);
    const ecrans = Object.keys(modele.screens).filter(local);
    assert.ok(ecrans.length >= 60, `${ecrans.length} écrans`);
    assert.ok(Object.keys(modele.roles).length >= 10, `${Object.keys(modele.roles).length} rôles applicatifs`);
    assert.ok(Object.keys(modele.moduleRoles).filter(local).length >= 30);
    // Option A : une entité et un workflow par formulaire, mêmes membres communs partout.
    const formulaires = modele.workflows.map((w) => w.entity);
    assert.equal(new Set(formulaires).size, 30);
    for (const nom of formulaires) {
      const membres = modele.entities[nom].members;
      for (const commun of ['statut', 'dateSoumission', 'motif', 'piece', 'motifRefus', 'observations', 'dateTraitement', 'intitule', 'demandeur', 'agentTraitant']) {
        assert.ok(membres[commun], `${nom}.${commun}`);
      }
    }
    // Aucune notion non exécutée : ni capacité, ni partie à implémenter propre au projet.
    assert.equal(modele.capabilities, undefined);
    assert.deepEqual(modele.toImplement.filter((t) => local(t.element)), []);
  });

  test('chaque rôle applicatif est porté par au moins un persona', () => {
    const { modele, essai } = resolu;
    const portes = new Set(Object.values(essai.personas).flatMap((p) => p.roles));
    assert.deepEqual(Object.keys(modele.roles).filter((r) => !portes.has(r)), []);
  });

  test('tous les scénarios passent sur la référence, au moins un par module, deux tenus à l\'écart', async () => {
    const { modele, essai } = resolu;
    const { implementations } = await chargerImplementations(projet, modele);
    const moteur = creerMoteur(modele, { implementations, essai });
    moteur.reinitialiser();
    const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(creerApi(moteur)) });
    const echecs = bilan.resultats.filter((r) => !r.ok).map((r) => `${r.id} : ${r.erreur ?? r.etapes.find((e) => !e.ok)?.erreurs.join(' ; ')}`);
    assert.deepEqual(echecs, []);
    assert.ok(bilan.total >= 60, `${bilan.total} scénarios`);
    const modules = new Set(bilan.resultats.map((r) => r.id.split(':')[0]));
    assert.deepEqual([...modules].sort(), [...LOCAUX].sort());
    assert.ok(bilan.resultats.some((r) => r.id === 'acces:niveau-acces-reserve-site-nord'));
    assert.deepEqual(bilan.resultats.filter((r) => r.holdout).map((r) => r.id).sort(), ['finances:sous-le-seuil', 'moyens:etape-hors-periode']);
  });
});
