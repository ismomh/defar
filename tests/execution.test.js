// Moteur d'exécution de référence et exécuteur de scénarios, sur le projet de référence.
// 1. Tous les scénarios de gestion-salles passent contre le moteur.
// 2. L'exécuteur détecte les écarts : chaque mutation d'un scénario (ou le retrait d'une partie à
//    implémenter) doit faire échouer le scénario visé, à l'étape et pour la raison attendues.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';

const PROJET = fileURLToPath(new URL('../examples/gestion-salles', import.meta.url));
const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const preparer = () => demarrer(PROJET, { catalogue: CATALOGUE });

const reference = await preparer();

describe('scénarios du projet de référence', () => {
  test('le projet a ses 22 scénarios et toutes ses parties à implémenter', () => {
    assert.equal(reference.essai.scenarios.length, 22);
    assert.deepEqual(reference.absentes, []);
  });
  for (const scenario of reference.essai.scenarios) {
    test(scenario.id, async () => {
      const { modele, essai, api } = reference;
      const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(api), scenarios: [scenario] });
      const [resultat] = bilan.resultats;
      const echec = resultat.etapes.find((e) => !e.ok);
      assert.ok(resultat.ok, resultat.erreur ?? `étape ${echec?.index} : ${echec?.erreurs.join(' | ')}`);
      assert.equal(resultat.etapes.length, scenario.steps.length);
    });
  }
});

/** Joue un scénario muté ; rend { ok, etape, erreurs } du premier échec. */
async function jouerMute(id, muter, { sansPartie } = {}) {
  const ctx = await preparer();
  if (sansPartie) ctx.moteur.implementations.delete(sansPartie);
  const scenario = structuredClone(ctx.essai.scenarios.find((s) => s.id === `reservations:${id}`));
  muter?.(scenario);
  const bilan = await jouerScenarios({ modele: ctx.modele, essai: ctx.essai, transport: transportLocal(ctx.api), scenarios: [scenario] });
  const [resultat] = bilan.resultats;
  const echec = resultat.etapes.find((e) => !e.ok);
  return { ok: resultat.ok, etape: echec?.index ?? null, erreurs: (echec?.erreurs ?? []).join(' | ') };
}

// [nom, scénario, mutation, étape en échec, extrait du message, options]
const MUTATIONS = [
  ['valeur attendue fausse', 'reservation-nominale', (s) => { s.steps[0].expect.values.duree = 2; }, 1, 'duree : attendu 2, obtenu 1.5'],
  ['relation attendue fausse', 'reservation-nominale', (s) => { s.steps[0].expect.values.demandeur = 'A002'; }, 1, 'demandeur : attendu "A002", obtenu "A001"'],
  ['chemin à travers une relation', 'reservation-nominale', (s) => { s.steps[0].expect.values['salle.capacite'] = 13; }, 1, 'salle.capacite : attendu 13, obtenu 12'],
  ['can en trop', 'reservation-nominale', (s) => { s.steps[0].expect.can.push('valider'); }, 1, 'awa devrait pouvoir : valider'],
  ['cannot en trop', 'reservation-nominale', (s) => { s.steps[0].expect.cannot.push('soumettre'); }, 1, 'awa ne devrait pas pouvoir : soumettre'],
  ['mauvais approbateur attendu', 'reservation-nominale', (s) => { s.steps[1].expect.awaiting = ['fatou']; }, 2, 'décision attendue de : fatou ; en réalité : moussa'],
  ['aucun approbateur attendu à tort', 'reservation-nominale', (s) => { s.steps[1].expect.awaiting = []; }, 2, 'décision attendue de : personne'],
  ['notification attendue en trop', 'reservation-nominale', (s) => { s.steps[3].expect.notified.push({ to: 'fatou', template: 'reservations:preparer-salle' }); }, 4, 'notifications attendues'],
  ['notification produite non attendue', 'reservation-nominale', (s) => { s.steps[3].expect.notified = []; }, 4, 'notifications attendues : aucune'],
  ['événement émis non attendu', 'reservation-nominale', (s) => { s.steps[3].expect.emitted = []; }, 4, 'événements attendus : aucun'],
  ['événement attendu non émis', 'reservation-nominale', (s) => { s.steps[1].expect.emitted = ['reservations:ReservationValidee']; }, 2, 'émis : aucun'],
  ['refus attendu à tort', 'reservation-nominale', (s) => { s.steps[1].expect = { refused: true }; }, 2, 'devait être refusée'],
  ['mauvais motif de refus', 'capacite-depassee', (s) => { s.steps[1].expect.refused = 'forbidden'; }, 2, 'refus attendu : forbidden ; refus obtenu : transition-not-available'],
  ['refus non prévu', 'capacite-depassee', (s) => { delete s.steps[1].expect; }, 2, "l'action a été refusée : transition-not-available"],
  ['nombre attendu faux', 'chacun-ses-reservations', (s) => { s.steps[0].expect.count = 3; }, 1, "nombre d'instances : attendu 3, obtenu 2"],
  ['instance attendue absente de la liste', 'chacun-ses-reservations', (s) => { s.steps[0].expect.contains.push('comite-direction'); }, 1, 'devrait contenir "comite-direction"'],
  ['instance exclue présente dans la liste', 'chacun-ses-reservations', (s) => { s.steps[0].expect.excludes.push('point-projet'); }, 1, 'ne devrait pas contenir "point-projet"'],
  ['attribut visible attendu masqué', 'annuaire-en-lecture', (s) => { s.steps[0].expect.hidden = ['nomComplet']; }, 1, 'ne devrait pas voir : nomComplet'],
  ['relance attendue trop tôt', 'relance-de-l-approbateur', (s) => { s.steps[0].expect.notified = [{ to: 'moussa', template: 'approval-reminder' }]; }, 1, 'produites : aucune'],
  ['relance non attendue', 'relance-de-l-approbateur', (s) => { s.steps[1].expect.notified = []; }, 2, 'produites : approval-reminder → moussa'],
  ['persona sans le droit', 'administration-des-salles', (s) => { s.steps[0].as = 'awa'; }, 1, 'forbidden'],
  ["nom d'instance inconnu", 'annulation', (s) => { s.steps[0].on = 'inconnue'; }, 1, 'ne désigne aucune instance'],
  ['clé métier inconnue', 'administration-des-salles', (s) => { s.steps[2].update.key = 'Palmier'; }, 3, 'not-found'],
  ['recherche sans résultat', 'recherche-et-tri-des-salles', (s) => { s.steps[1].search = 'zzz'; }, 2, 'attendu 1, obtenu 0'],
  ['sans la règle de chevauchement', 'double-reservation-refusee', null, 1, 'devait être refusée (pasDeChevauchement)', { sansPartie: 'reservations:rules.pasDeChevauchement' }],
  ['sans la règle de chevauchement (scénario tenu à l\'écart)', 'creneaux-qui-se-suivent', null, 3, 'devait être refusée (pasDeChevauchement)', { sansPartie: 'reservations:rules.pasDeChevauchement' }],
  ['sans la règle du responsable hiérarchique', 'reservation-nominale', null, 2, 'décision attendue de : moussa ; en réalité : fatou', { sansPartie: 'rh-socle:rules.managerOf' }],
  ["sans la réaction au départ d'un agent", 'agent-parti', null, 2, 'statut : attendu "ANNULEE", obtenu "SOUMISE"', { sansPartie: 'reservations:subscriptions.liberer-salles-agent-parti' }],
];

describe("l'exécuteur de scénarios détecte les écarts", () => {
  for (const [nom, id, muter, etape, extrait, options] of MUTATIONS) {
    test(nom, async () => {
      const verdict = await jouerMute(id, muter, options);
      assert.equal(verdict.ok, false, 'le scénario muté devait échouer');
      assert.equal(verdict.etape, etape);
      assert.ok(verdict.erreurs.includes(extrait), `message obtenu : ${verdict.erreurs}`);
    });
  }
});
