// Application d'épreuve des primitives (examples/epreuve-primitives, conception-primitives.md, étape 4) :
// modèle valide sans anomalie, résolu en defar-modele/2 avec ses trois capacités, scénarios verts sur la
// référence, et contrôles dérivés des transitions réservées au système.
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
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { jouerControles, rapportControles } from '../src/fabrication/controles.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/epreuve-primitives');
const CATALOGUE = join(racine, 'examples/catalogue');

async function preparer() {
  const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
  const { modele, essai } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  const moteur = creerMoteur(modele, { implementations, essai });
  moteur.reinitialiser();
  return { projet, modele, essai, transport: transportLocal(creerApi(moteur)) };
}

describe('application d\'épreuve des primitives', () => {
  test('modèle valide, sans aucune anomalie', async () => {
    const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    const { anomalies } = verifierProjet(projet);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
  });

  test('résolue en defar-modele/2 : deux minuteurs, un service, trois capacités', async () => {
    const { modele, essai } = await preparer();
    assert.equal(modele.format, 'defar-modele/2');
    assert.deepEqual(modele.capabilities, ['services/1', 'systemTransitions/1', 'timers/1']);
    const minuteurs = Object.fromEntries(modele.timers.map((t) => [t.id, [t.schedule, t.emit, t.forEach ?? null]]));
    assert.deepEqual(minuteurs, {
      'fournitures:commander-fournitures/rappel': [{ frequency: 'weekly', day: 1, at: '08:00' }, 'fournitures:RappelHebdomadaire', null],
      'fournitures:demander-fournitures/classement': [{ frequency: 'daily', at: '02:00' }, 'fournitures:DemandePerimee',
        { entity: 'fournitures:DemandeFourniture', filter: 'fournitures:brouillonsPerimes' }],
    });
    assert.deepEqual(Object.keys(modele.services), ['fournitures:fournisseur']);
    const service = modele.services['fournitures:fournisseur'];
    assert.equal(service.config, 'DEFAR_SERVICE__FOURNITURES__FOURNISSEUR');
    assert.deepEqual(service.auth, { kind: 'bearer' });
    assert.deepEqual(Object.keys(service.operations), ['passerCommande']);
    assert.deepEqual(Object.keys(essai.services), ['fournitures:fournisseur']);
    const systeme = modele.workflows[0].transitions.filter((t) => t.system).map((t) => t.id);
    assert.deepEqual(systeme, ['classer', 'rouvrir']);
  });

  test('tous les scénarios sont verts sur la référence, dont deux tenus à l\'écart', async () => {
    const { modele, essai, transport } = await preparer();
    const bilan = await jouerScenarios({ modele, essai, transport });
    const echecs = bilan.resultats.filter((r) => !r.ok).map((r) => `${r.id} : ${r.erreur ?? r.etapes.find((e) => !e.ok)?.erreurs.join(' ; ')}`);
    assert.deepEqual(echecs, []);
    assert.equal(bilan.total, 11);
    assert.deepEqual(bilan.resultats.filter((r) => r.holdout).map((r) => r.id).sort(), ['fournitures:deux-commandes-reprises', 'fournitures:primitives-limites']);
  });

  test('transitions réservées au système : jamais annoncées, refusées à tous ; une cible qui les annonce est prise en défaut', async () => {
    const juste = await preparer();
    const bilan = await jouerControles({ modele: juste.modele, essai: juste.essai, transport: juste.transport, familles: ['transitions'] });
    assert.equal(bilan.ok, true, rapportControles(bilan));
    const systeme = bilan.controles.filter((c) => /réservée au système/.test(c.description));
    assert.ok(systeme.length >= 8, rapportControles(bilan));
    assert.ok(systeme.some((c) => c.description === 'fatou : « classer », réservée au système, n\'est pas annoncée pour « Classeurs à levier » et son refus est 403'));
    assert.ok(systeme.some((c) => c.description === 'fatou : « rouvrir », réservée au système, n\'est pas annoncée pour « Classeurs à levier » et son refus est 409'));

    // Une cible qui annonce la transition système parmi les transitions indisponibles, comme une autre.
    const faux = await preparer();
    const annonce = (t) => async (methode, chemin, options = {}) => {
      const r = await t(methode, chemin, options);
      const marquer = (x) => { if (x?._allowed) x._allowed.unavailable = { ...x._allowed.unavailable, classer: { code: 'forbidden', message: 'Réservée' } }; };
      if (methode === 'GET' && r.status === 200) { marquer(r.corps); for (const x of r.corps?.items ?? []) marquer(x); }
      return r;
    };
    const ko = await jouerControles({ modele: faux.modele, essai: faux.essai, transport: annonce(faux.transport), familles: ['transitions'] });
    assert.equal(ko.ok, false);
    assert.ok(ko.controles.some((c) => !c.ok && c.description === 'fatou : « classer », réservée au système, n\'est pas annoncée pour « Classeurs à levier » et son refus est 403'), rapportControles(ko));
  });
});
