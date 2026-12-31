// Charge d'un événement tirée d'un chemin (DA-51) : l'édition et le validateur admettent et refusent les mêmes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { appliquerOperations } from '../src/edition.js';
import { clonerEspace, ouvrirEspace, validerEspace } from '../src/espace.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const catalogue = `${racine}examples/catalogue`;
const espace = ouvrirEspace(`${racine}examples/gestion-salles`, { catalogue });
const M = 'reservations';
const EVENEMENTS = `modules/${M}/events.json`;
const charge = (from) => ({ x: { type: 'text', from } });
const ajouter = (from) => ({ op: 'ajouterEvenement', module: M, evenement: 'EssaiFait', label: 'Essai fait', entite: 'Reservation', charge: charge(from) });
const existant = Object.entries(espace.fichiers.get(EVENEMENTS).events).find(([, e]) => e.entity === 'Reservation')[0];
const modifier = (from) => ({ op: 'modifierEvenement', module: M, evenement: existant, changements: { payload: { ...espace.fichiers.get(EVENEMENTS).events[existant].payload, ...charge(from) } } });

/** Verdict de l'édition : null si l'opération s'applique, sinon son message. */
const parLEdition = (op) => { try { appliquerOperations(espace, [op]); return null; } catch (e) { assert.equal(e.code, 'charge-invalide', e.message); return e.message; } };
/** Verdict du validateur sur le même événement écrit directement dans le fichier. */
async function parLeValidateur(from) {
  const e = clonerEspace(espace);
  e.fichiers.get(EVENEMENTS).events.EssaiFait = { label: 'Essai fait', version: 1, entity: 'Reservation', payload: charge(from) };
  return (await validerEspace(e, { catalogue })).anomalies.filter((a) => a.gravite === 'erreur' && a.chemin.includes('EssaiFait'))[0]?.message ?? null;
}

const CAS = [
  ['objet', true], ['salle', true],
  ['salle.nom', true], ['demandeur.matricule', true], ['demandeur.structure.code', true],
  ['absent', false], ['salle.absent', false], ['demandeur.absent', false], ['objet.nom', false], ['demandeur.structure.absent', false],
];
for (const [from, admis] of CAS) {
  test(`charge tirée de « ${from} » : ${admis ? 'admise' : 'refusée'} à l'ajout, à la modification et par le validateur`, async () => {
    const verdicts = [parLEdition(ajouter(from)), parLEdition(modifier(from)), await parLeValidateur(from)];
    assert.deepEqual(verdicts.map((v) => v === null), [admis, admis, admis], JSON.stringify(verdicts));
    if (!admis) {
      // La même raison, dite une fois par l'édition et une fois par le validateur.
      const raison = verdicts[2].replace(/ \(bind .*$/, '');
      assert.ok(verdicts[0].endsWith(raison) && verdicts[1].endsWith(raison), JSON.stringify(verdicts));
    }
  });
}

test('un événement créé avec un chemin laisse le projet valide', async () => {
  const e = appliquerOperations(espace, [ajouter('demandeur.matricule')]).espace;
  assert.deepEqual((await validerEspace(e, { catalogue })).anomalies.filter((a) => a.gravite === 'erreur'), []);
});
