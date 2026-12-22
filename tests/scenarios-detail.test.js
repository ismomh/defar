// Compte rendu détaillé des scénarios (docs/conception-ecrans-scenarios.md, section 7, étape 6) : même verdict et mêmes
// messages avec et sans détail sur tous les scénarios d'exemple ; attentes jugées une à une ; un constat accepté comme
// attente laisse le scénario vert ; passages gardés par scénario, périmés par ce qui a changé.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { creerPassages } from '../src/studio/passages.js';

const EXEMPLES = join(fileURLToPath(new URL('..', import.meta.url)), 'examples');
const CATALOGUE = join(EXEMPLES, 'catalogue');

async function atelier(nom) {
  const projet = await chargerProjet(join(EXEMPLES, nom), { catalogue: CATALOGUE });
  const { modele, essai, ressources } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  const jouer = (options = {}) => {
    const moteur = creerMoteur(modele, { implementations, essai, ressources });
    moteur.reinitialiser();
    return jouerScenarios({ modele, essai, ressources, transport: transportLocal(creerApi(moteur)), ...options });
  };
  return { essai, jouer };
}

const sansDetail = (bilan) => ({ ...bilan, resultats: bilan.resultats.map((r) => ({ ...r, etapes: r.etapes.map(({ attentes, refus, constats, ...e }) => e) })) });

describe('détail', () => {
  for (const nom of readdirSync(EXEMPLES).filter((n) => existsSync(join(EXEMPLES, n, 'trial.json')))) {
    test(`${nom} : même verdict avec et sans détail, et les constats font des attentes vraies`, async () => {
      const { essai, jouer } = await atelier(nom);
      const court = await jouer();
      const long = await jouer({ detail: true });
      assert.ok(court.ok);
      assert.deepEqual(sansDetail(long), court);
      // Chaque constat d'une étape verte, ajouté à ce qu'elle attend, est vérifié au passage suivant.
      const completes = essai.scenarios.map((s, i) => ({ ...s, steps: s.steps.map((e, n) => {
        const { constats } = long.resultats[i].etapes[n];
        if (!constats) return e;
        const { values, entite, elements, count, ...reste } = constats;
        const x = e.expect ?? {};
        // Un nom donné plus tard dans le scénario n'est jamais cité : il n'existe pas encore à cette étape.
        return { ...e, expect: { ...reste, ...(e.list && count !== undefined ? { count, contains: elements.map((y) => y.cible).filter(Boolean) } : {}), ...x, ...(values || x.values ? { values: { ...values, ...x.values } } : {}) } };
      }) }));
      const rejoue = await jouer({ scenarios: completes });
      assert.deepEqual(rejoue.resultats.filter((r) => !r.ok).map((r) => [r.id, r.erreur, r.etapes.at(-1)?.erreurs]), []);
    });
  }

  test('une étape en échec : chaque attente jugée, attendu et obtenu, le reste dit « pas vérifié »', async () => {
    const { essai, jouer } = await atelier('gestion-salles');
    const s = structuredClone(essai.scenarios.find((x) => x.id === 'reservations:reservation-nominale' || x.id === 'reservation-nominale'));
    s.steps[1].expect = { ...s.steps[1].expect, values: { statut: 'VALIDEE' }, awaiting: ['moussa', 'fatou'], can: ['annuler', 'delete'] };
    const etapes = (await jouer({ scenarios: [s], detail: true })).resultats[0].etapes;
    assert.equal(etapes.length, 2, 'le scénario s\'arrête à l\'étape en échec');
    const jugees = etapes[1].attentes.map((a) => [a.cle, a.membre ?? null, a.attendu, a.obtenu ?? null, a.ok]);
    for (const attendue of [
      ['refused', null, false, false, true], ['values', 'statut', 'VALIDEE', 'SOUMISE', false], ['awaiting', null, ['moussa', 'fatou'], ['moussa'], false],
      ['can', null, 'annuler', null, true], ['can', null, 'delete', null, false],
    ]) assert.ok(jugees.some((j) => JSON.stringify(j) === JSON.stringify(attendue)), JSON.stringify([attendue, jugees]));
    assert.deepEqual(etapes[1].attentes.flatMap((a) => a.ecarts ?? []), etapes[1].erreurs, 'un seul juge');

    s.steps[1].as = 'fatou';
    const refusee = (await jouer({ scenarios: [s], detail: true })).resultats[0].etapes[1];
    assert.equal(refusee.refus.code, 'transition-forbidden');
    assert.ok(!refusee.constats);
    assert.deepEqual(refusee.attentes.filter((a) => a.ok === null).map((a) => a.cle).sort(), ['awaiting', 'can', 'cannot', 'notified', 'values']);
  });

  test('un champ vide est nommé dans le refus', async () => {
    const { essai, jouer } = await atelier('gestion-salles');
    const s = { ...essai.scenarios[0], steps: [{ as: 'awa', create: 'reservations:Reservation', with: { salle: 'Baobab' } }] };
    const { refus } = (await jouer({ scenarios: [s], detail: true })).resultats[0].etapes[0];
    assert.ok(refus.erreurs.some((e) => e.code === 'required' && e.membre === 'objet'), JSON.stringify(refus));
  });
});

describe('passages du studio', () => {
  const M = 'reservations';
  const S = `${M}:reservation-nominale`;
  const AUTRE = `${M}:capacite-depassee`;
  const depart = ouvrirEspace(join(EXEMPLES, 'gestion-salles'), { catalogue: CATALOGUE });
  const apres = (...operations) => appliquerOperations(depart, operations).espace;
  const lire = (passages, espace) => { const e = passages.etats(espace); return [e.get(S), e.get(AUTRE)].map((x) => [x.etat, x.cause ?? null]); };

  test('modifier un scénario ne périme que lui ; modifier le modèle les périme tous ; revenir en arrière les rend', async () => {
    const passages = creerPassages();
    assert.deepEqual(lire(passages, depart), [['non joué', null], ['non joué', null]]);
    assert.equal(passages.aJour(depart), null);
    await passages.jouer(depart, S);
    assert.deepEqual(lire(passages, depart), [['vert', null], ['non joué', null]]);
    await passages.jouer(depart);
    const steps = depart.fichiers.get(`modules/${M}/features/reserver-salle/scenarios.json`).scenarios[0].steps;
    const scenario = apres({ op: 'retirerEtape', module: M, scenario: 'reservation-nominale', position: 3, attendue: steps[3] });
    assert.deepEqual(lire(passages, scenario), [['périmé', 'scenario'], ['vert', null]]);
    assert.ok(!passages.aJour(scenario).resultats.has(S));
    assert.deepEqual(lire(passages, apres({ op: 'modifierScenario', module: M, scenario: 'reservation-nominale', changements: { label: 'Autre titre' } })), [['vert', null], ['vert', null]]);
    const modele = apres({ op: 'modifierRegle', module: M, regle: 'capaciteMax', changements: { message: 'Trop de monde' } });
    assert.deepEqual(lire(passages, modele), [['périmé', 'modele'], ['périmé', 'modele']]);
    assert.equal(passages.aJour(modele), null);
    assert.deepEqual(lire(passages, depart), [['vert', null], ['vert', null]]);
  });

  test('un modèle avec des erreurs ne se joue pas et n\'efface rien', async () => {
    const passages = creerPassages();
    await passages.jouer(depart);
    const casse = { ...depart, fichiers: new Map([...depart.fichiers, [`modules/${M}/domain.json`, { entities: {} }]]) };
    const r = await passages.jouer(casse);
    assert.equal(r.valide, false);
    assert.equal(passages.aJour(casse).valide, false);
    assert.deepEqual(lire(passages, depart), [['vert', null], ['vert', null]]);
  });
});
