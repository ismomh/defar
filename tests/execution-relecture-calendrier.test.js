// Relecture adverse du calendrier et de l'assistant (décembre 2026) : défauts prouvés côté référence.
// Le calendrier appelle sa règle dans le filtre d'une liste ({"rule": …}) : seules les règles qui donnent
// un prédicat y sont admises (docs/expressions.md, « Traduction en requête »).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';

const SALLES = fileURLToPath(new URL('../examples/gestion-salles', import.meta.url));
const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const salles = await demarrer(SALLES, { catalogue: CATALOGUE });
const appel = (methode, chemin, identifiant = null, corps = null, requete = {}) => salles.api.traiter({ methode, chemin, identifiant, corps, requete });
const RESERVATIONS = '/api/data/reservations/Reservation';
const filtrer = (filtre, chemin = RESERVATIONS) => appel('GET', chemin, 'fatou', null, { size: '200', filter: JSON.stringify(filtre) });

describe('règles dans le filtre d\'une liste ou d\'un agrégat', () => {
  test('une règle à implémenter qui n\'est pas un filtre (validation, approbateurs) est refusée : 400', () => {
    for (const regle of ['reservations:pasDeChevauchement', 'reservations:chefDuDemandeur', 'rh-socle:managerOf']) {
      for (const filtre of [{ rule: regle }, { and: [{ '==': [1, 1] }, { rule: [regle, {}] }] }]) {
        for (const chemin of [RESERVATIONS, `${RESERVATIONS}/aggregate`]) {
          const r = appel('GET', chemin, 'fatou', null, { size: '200', measure: 'count', filter: JSON.stringify(filtre) });
          assert.equal(r.status, 400, `${regle} ${chemin} : ${JSON.stringify(r.corps)}`);
          assert.match(r.corps.detail, /est à implémenter et n'est pas un filtre : elle ne peut pas servir dans le filtre d'une liste/);
        }
      }
    }
  });

  test('une règle inconnue est refusée (400), même appelée par une autre règle', () => {
    const r = filtrer({ rule: 'reservations:inconnue' });
    assert.equal(r.status, 400);
    assert.equal(r.corps.detail, 'filtre : la règle « reservations:inconnue » a échoué : règle inconnue : reservations:inconnue');
  });

  test('currentUser sans attribut (field) : 400 qui le dit, comme spring-react', () => {
    const r = filtrer({ rule: 'currentUser' });
    assert.equal(r.status, 400);
    assert.equal(r.corps.detail, 'filtre : la règle « currentUser » attend le nom d\'un attribut dans son paramètre « field »');
    assert.equal(filtrer({ rule: ['currentUser', { field: 'demandeur' }] }).status, 200);
  });

  test('les règles de filtre et de condition restent admises', () => {
    assert.equal(filtrer({ rule: 'reservations:reservationsPlanifiees' }).status, 200);
    assert.equal(filtrer({ rule: 'reservations:aTraiter' }).status, 200);
    assert.equal(filtrer({ rule: 'reservations:capaciteMax' }).status, 200);
  });
});
