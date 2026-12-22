// Opérations typées des scénarios (docs/conception-ecrans-scenarios.md, section 3.2, étape 5) : modifier et supprimer
// un scénario ; modifier, déplacer et retirer une étape. Refus codés, résumés, attente changée signalée dans la revue,
// scénarios tenus à l'écart inconnus de l'assistant.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition } from '../src/edition.js';
import { attenteChangee, nomsCites } from '../src/etapes-scenario.js';
import { cibleDe, preparerProposition, schemaOperations } from '../src/assistant/outils.js';
import { OPERATIONS_SUR_UN_SCENARIO, verifierPourAssistant } from '../src/assistant/scenarios.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const salles = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: join(racine, 'examples/catalogue') });
const M = 'reservations';
const S = 'reservation-nominale';
const FICHIER = `modules/${M}/features/reserver-salle/scenarios.json`;
const TENU = 'creneaux-qui-se-suivent';
const scenario = (espace, id = S) => espace.fichiers.get(FICHIER).scenarios.find((s) => s.id === id);
const etapes = scenario(salles).steps;
const surEtape = (op, position, reste = {}, id = S) => ({ op, module: M, scenario: id, position, attendue: scenario(salles, id).steps[position], ...reste });
const appliquer = (...operations) => appliquerOperations(salles, operations).espace;

async function valide(operations) {
  const p = await proposer(salles, operations);
  assert.deepEqual(p.introduites, []);
  return { espace: p.espace, resumes: p.changements.map((c) => c.resume).join('\n') };
}

function refus(operation, code, message, espace = salles) {
  assert.throws(() => appliquerOperations(espace, [operation]), (e) => {
    assert.ok(e instanceof ErreurEdition, String(e));
    assert.equal(e.code, code, e.message);
    if (message) assert.match(e.message, message);
    return true;
  });
}

describe('scénario', () => {
  test('modifierScenario : titre, description, éléments couverts, tenu à l\'écart ; jamais l\'identifiant ni les étapes', async () => {
    const { espace, resumes } = await valide([{ op: 'modifierScenario', module: M, scenario: S, changements: { label: 'Une réservation est validée deux fois', description: 'Cas nominal', covers: ['rules.capaciteMax'], holdout: true } }]);
    const s = scenario(espace);
    assert.deepEqual([s.id, s.label, s.description, s.covers, s.holdout, s.steps.length], [S, 'Une réservation est validée deux fois', 'Cas nominal', ['rules.capaciteMax'], true, 4]);
    assert.match(resumes, /Modification du scénario « Une réservation est validée deux fois »/);
    const leve = appliquer({ op: 'modifierScenario', module: M, scenario: TENU, changements: { holdout: false } });
    assert.ok(!Object.hasOwn(scenario(leve, TENU), 'holdout'), 'la marque retirée ne laisse pas de trace');
    assert.ok(!Object.hasOwn(scenario(appliquer({ op: 'modifierScenario', module: M, scenario: S, changements: { covers: [] } })), 'covers'));
    for (const changements of [{ id: 'x' }, { steps: [] }, { given: [] }]) refus({ op: 'modifierScenario', module: M, scenario: S, changements }, 'propriete-reservee');
    for (const changements of [{ label: null }, { label: ' ' }, { holdout: 'oui' }, {}]) refus({ op: 'modifierScenario', module: M, scenario: S, changements }, 'parametres-invalides');
    assert.throws(() => appliquer({ op: 'modifierScenario', module: M, scenario: 'inconnu', changements: { label: 'x' } }), /le scénario « inconnu » n'existe pas/);
  });

  test('supprimerScenario : le dernier emporte le fichier, qui ne peut pas être vide', async () => {
    const { espace, resumes } = await valide([{ op: 'supprimerScenario', module: M, scenario: S }]);
    assert.equal(scenario(espace), undefined);
    assert.match(resumes, /Suppression du scénario « Une réservation soumise/);
    const tous = salles.fichiers.get(FICHIER).scenarios.map((s) => ({ op: 'supprimerScenario', module: M, scenario: s.id }));
    assert.ok(!appliquer(...tous).fichiers.has(FICHIER));
    assert.ok(salles.fichiers.has(FICHIER), 'l\'espace de départ est intact');
  });
});

describe('étapes', () => {
  test('modifierEtape : remplace l\'étape ; un enregistrement renommé est suivi par les étapes suivantes', async () => {
    const etape = { ...etapes[0], name: 'point-hebdo' };
    const { espace, resumes } = await valide([surEtape('modifierEtape', 0, { etape })]);
    assert.deepEqual(scenario(espace).steps.map((e) => e.name ?? e.on), ['point-hebdo', 'point-hebdo', 'point-hebdo', 'point-hebdo']);
    assert.match(resumes, /4 étapes modifiées/);
    assert.doesNotMatch(resumes, /attend/, 'un nom suivi ne change pas ce qu\'on attend');
    refus(surEtape('modifierEtape', 1, { attendue: { ...etapes[1], as: 'fatou' }, etape: etapes[1] }), 'position-perimee', /l'étape 2 du scénario a changé/);
    refus(surEtape('modifierEtape', 9, { attendue: etapes[1], etape: etapes[1] }), 'position-perimee', /plus rien à cette position/);
    refus(surEtape('modifierEtape', -1, { attendue: etapes[1], etape: etapes[1] }), 'parametres-invalides');
    refus(surEtape('modifierEtape', 0, { etape: 'x' }), 'parametres-invalides');
  });

  test('un nom est suivi partout où il désigne un enregistrement, jamais dans un texte', () => {
    const pas = [
      { as: 'awa', create: 'Salle', name: 'grande', with: { nom: 'grande' } },
      { as: 'awa', create: 'Reservation', name: 'reunion', with: { salle: { ref: 'grande' }, objet: 'grande' }, expect: { values: { salle: { ref: 'grande' } } } },
      { as: 'awa', list: 'Salle', search: 'grande', expect: { contains: ['grande', { entity: 'Salle', key: 'grande' }], excludes: ['reunion'] } },
      { as: 'awa', read: 'grande' },
    ];
    const base = appliquer({ op: 'ajouterScenario', module: M, fonctionnalite: 'gerer-salles', scenario: { id: 'noms', label: 'Noms', steps: pas } });
    const lire = (e) => e.fichiers.get(`modules/${M}/features/gerer-salles/scenarios.json`).scenarios.at(-1).steps;
    const r = lire(appliquerOperations(base, [{ op: 'modifierEtape', module: M, scenario: 'noms', position: 0, attendue: pas[0], etape: { ...pas[0], name: 'vaste' } }]).espace);
    assert.deepEqual(r.slice(1), [
      { as: 'awa', create: 'Reservation', name: 'reunion', with: { salle: { ref: 'vaste' }, objet: 'grande' }, expect: { values: { salle: { ref: 'vaste' } } } },
      { as: 'awa', list: 'Salle', search: 'grande', expect: { contains: ['vaste', { entity: 'Salle', key: 'grande' }], excludes: ['reunion'] } },
      { as: 'awa', read: 'vaste' },
    ]);
    assert.deepEqual([...nomsCites(pas[2])], ['grande', 'reunion']);
    refus({ op: 'modifierEtape', module: M, scenario: 'noms', position: 0, attendue: pas[0], etape: { ...pas[0], name: 'reunion' } }, 'parametres-invalides', /nomme déjà/, base);
  });

  test('deplacerEtape : jamais avant l\'étape qui crée l\'enregistrement cité, dans les deux sens', async () => {
    const { espace, resumes } = await valide([surEtape('deplacerEtape', 3, { nouvellePosition: 2 })]);
    assert.deepEqual(scenario(espace).steps[2], etapes[3]);
    assert.match(resumes, /1 étape déplacée/);
    refus(surEtape('deplacerEtape', 2, { nouvellePosition: 0 }), 'etape-dependante', /l'étape 3 se sert de « reunion », que crée l'étape 1/);
    refus(surEtape('deplacerEtape', 0, { nouvellePosition: 3 }), 'etape-dependante', /l'étape 2 se sert de « reunion »/);
    refus(surEtape('deplacerEtape', 1, { nouvellePosition: 4 }), 'position-invalide');
    refus(surEtape('deplacerEtape', 1, { nouvellePosition: 1 }), 'parametres-invalides');
    refus(surEtape('deplacerEtape', 1, { attendue: etapes[2], nouvellePosition: 2 }), 'position-perimee');
  });

  test('retirerEtape : la dernière ne se retire pas ; un enregistrement encore cité devient une anomalie', async () => {
    const { espace, resumes } = await valide([surEtape('retirerEtape', 3)]);
    assert.deepEqual(scenario(espace).steps, etapes.slice(0, 3));
    assert.match(resumes, /1 étape retirée/);
    const p = await proposer(salles, [surEtape('retirerEtape', 0)]);
    assert.ok(p.introduites.length, 'les étapes suivantes citent un enregistrement que rien ne crée');
    refus(surEtape('retirerEtape', 0, { attendue: etapes[1] }), 'position-perimee');
    const seul = appliquer(...[3, 2, 1].map((n) => surEtape('retirerEtape', n)));
    refus(surEtape('retirerEtape', 0), 'derniere-etape', /supprimez le scénario/, seul);
  });
});

describe('ce que lit et propose l\'assistant', () => {
  const signalements = async (...operations) => (await preparerProposition(salles, { demande: 'x', perimetre: [{ module: M, fonctionnalite: 'reserver-salle' }], operations })).lignes.map((l) => l.signalements);

  test('une attente changée ou retirée est à trancher ; une attente ajoutée ne l\'est pas', async () => {
    const avec = (expect) => surEtape('modifierEtape', 0, { etape: { ...etapes[0], expect } });
    const { expect } = etapes[0];
    const { can, ...sansCan } = expect;
    assert.deepEqual(await signalements(avec({ ...expect, values: { ...expect.values, statut: 'SOUMISE' } })), [['attente modifiée', 'sensible']]);
    assert.deepEqual(await signalements(avec(sansCan)), [['attente modifiée', 'sensible']]);
    assert.deepEqual(await signalements(avec({ ...expect, can: can.slice(1) })), [['attente modifiée', 'sensible']]);
    assert.deepEqual(await signalements(avec({ ...expect, refused: true })), [['attente modifiée', 'sensible']]);
    assert.deepEqual(await signalements(avec({ ...expect, values: { ...expect.values, participants: 8 }, notified: [] })), [[]]);
    assert.deepEqual(await signalements(surEtape('modifierEtape', 0, { etape: { ...etapes[0], label: 'Autre phrase' } })), [[]]);
    assert.deepEqual(await signalements(surEtape('retirerEtape', 3), { op: 'supprimerScenario', module: M, scenario: 'annulation' }), [['suppression', 'sensible'], ['suppression', 'sensible']]);
    const { resumes } = await valide([avec(sansCan)]);
    assert.match(resumes, /ce qu'on attend change à l'étape 1/);
  });

  test('attenteChangee : décideurs et avis sont des ensembles exacts', () => {
    const e = (expect) => ({ as: 'awa', read: 'x', expect });
    assert.ok(attenteChangee(e({ awaiting: ['moussa'] }), e({ awaiting: ['moussa', 'fatou'] })));
    assert.ok(attenteChangee(e({ refused: 'forbidden' }), e({ refused: true })));
    assert.ok(!attenteChangee(e({ contains: ['a'] }), e({ contains: ['a', 'b'] })));
    assert.ok(!attenteChangee(e({ values: { a: 1, b: { ref: 'x' } } }), e({ values: { b: { ref: 'x' }, a: 1 } })), 'l\'ordre des clés ne compte pas');
    assert.ok(!attenteChangee({ as: 'awa', read: 'x' }, { as: 'fatou', read: 'x' }));
  });

  test('un scénario tenu à l\'écart est refusé comme un scénario inconnu, et la marque est à l\'analyste', () => {
    const message = (operation) => { try { verifierPourAssistant({ operations: [operation] }, salles); return null; } catch (e) { return e.message; } };
    for (const op of OPERATIONS_SUR_UN_SCENARIO) {
      assert.equal(message({ op, module: M, scenario: TENU }), `le scénario « ${TENU} » n'existe pas dans le module « ${M} »`, op);
      assert.equal(message({ op, module: M, scenario: S }), null, op);
    }
    for (const holdout of [true, false, null]) assert.match(message({ op: 'modifierScenario', module: M, scenario: S, changements: { holdout } }), /seul l'analyste/);
  });

  test('chaque opération a son schéma, et se rattache à la fonctionnalité du scénario', () => {
    const texte = JSON.stringify(schemaOperations());
    for (const op of OPERATIONS_SUR_UN_SCENARIO) {
      assert.ok(texte.includes(`"${op}"`), op);
      assert.deepEqual(cibleDe({ op, module: M, scenario: S }, salles), { module: M, fonctionnalite: 'reserver-salle' });
    }
  });
});
