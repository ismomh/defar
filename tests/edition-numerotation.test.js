// Opérations typées de la numérotation (docs/conception-documents.md, section 11 et étape 8 de la section 12) :
// definirReferenceSequentielle, retirerReferenceSequentielle, attribuerReference et retirerAttributionDeReference,
// chacune avec un cas valide et son résumé, ses refus codés, la capacité « sequences » exigée (les retraits passent
// sans elle), l'aller et retour qui rend le projet d'épreuve tel quel, et leur place dans l'assistant.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace, clonerEspace } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition, NOMS_OPERATIONS } from '../src/edition.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { schemaOperations } from '../src/assistant/outils.js';
import { liensDActivation } from '../src/assistant/liens-capacites.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const documents = ouvrirEspace(join(racine, 'examples/epreuve-documents'), { catalogue: CATALOGUE });
const M = 'materiel';
const F = 'demander-sortie';
const DOMAINE = `modules/${M}/domain.json`;
const WORKFLOW = `modules/${M}/features/${F}/workflow.json`;
const lire = (espace, fichier) => espace.fichiers.get(fichier);
const OPERATIONS = ['definirReferenceSequentielle', 'retirerReferenceSequentielle', 'attribuerReference', 'retirerAttributionDeReference'];

const retirerAttribution = { op: 'retirerAttributionDeReference', module: M, fonctionnalite: F, transition: 'soumettre', attribut: 'numero' };
const attribuer = { op: 'attribuerReference', module: M, fonctionnalite: F, transition: 'soumettre', attribut: 'numero' };
const retirerReference = { op: 'retirerReferenceSequentielle', module: M, entite: 'DemandeSortie', attribut: 'numero' };
const definir = (format = 'DS-{year}-{n:4}', extra = {}) => ({ op: 'definirReferenceSequentielle', module: M, entite: 'DemandeSortie', attribut: 'numero', format, ...extra });

const preparer = (espace, operations) => appliquerOperations(espace, operations).espace;

async function valide(espace, operations) {
  const p = await proposer(espace, operations);
  assert.deepEqual(p.introduites, [], formaterAnomalies(p.introduites));
  return { ...p, resumes: p.changements.map((c) => c.resume) };
}

function refus(espace, operation, code, message) {
  assert.throws(() => appliquerOperations(espace, [operation]), (e) => {
    assert.ok(e instanceof ErreurEdition, String(e));
    assert.equal(e.code, code, `${operation.op} : ${e.message}`);
    if (message) assert.match(e.message, message);
    return true;
  });
}

/** Copie du projet d'épreuve où la capacité « sequences » est désactivée (activations.sequences: false). */
function sansSequences(espace) {
  const copie = clonerEspace(espace);
  (copie.fichiers.get('app.json').activations ??= {}).sequences = false;
  return copie;
}

describe('opérations de la numérotation : la liste', () => {
  test('les quatre opérations sont des opérations du noyau, avec un schéma pour l\'assistant', () => {
    const schemas = JSON.stringify(schemaOperations());
    for (const op of OPERATIONS) {
      assert.ok(NOMS_OPERATIONS.includes(op), op);
      assert.ok(schemas.includes(`"${op}"`), `schéma de ${op}`);
    }
  });
});

describe('opérations de la numérotation : cas valides et résumés', () => {
  test('retirer l\'attribution : le numéro sera attribué à la création', async () => {
    const { resumes, espace } = await valide(documents, [retirerAttribution]);
    assert.deepEqual(resumes, ['La transition « Soumettre » ne déclenche plus l\'attribution d\'un numéro à « Numéro de sortie » (s\'il est vide).']);
    assert.equal(lire(espace, WORKFLOW).transitions.find((t) => t.id === 'soumettre').onComplete, undefined);
  });

  test('retirer puis définir la référence séquentielle, puis l\'attribuer : le projet revient tel quel', async () => {
    const sans = await valide(preparer(documents, [retirerAttribution]), [retirerReference]);
    assert.deepEqual(sans.resumes, ['Modification de l\'attribut « Numéro de sortie » de « Demande de sortie » : n\'est plus une référence séquentielle.']);
    assert.equal(lire(sans.espace, DOMAINE).entities.DemandeSortie.attributes.numero.sequence, undefined);

    const defini = await valide(sans.espace, [definir()]);
    assert.deepEqual(defini.resumes, ['Modification de l\'attribut « Numéro de sortie » de « Demande de sortie » : devient une référence séquentielle, numérotée par le moteur (format « DS-{year}-{n:4} »).']);
    const remis = await valide(defini.espace, [attribuer]);
    assert.deepEqual(remis.resumes, ['La transition « Soumettre » déclenche désormais l\'attribution d\'un numéro à « Numéro de sortie » (s\'il est vide).']);
    for (const f of [DOMAINE, WORKFLOW]) assert.deepEqual(lire(remis.espace, f), lire(documents, f), f);
  });

  test('changer le format : les numéros déjà attribués restent tels quels', async () => {
    const { resumes, espace } = await valide(documents, [definir('DS-{year}{month}-{n:3}')]);
    assert.deepEqual(resumes, ['Modification de l\'attribut « Numéro de sortie » de « Demande de sortie » : format de la référence séquentielle : « DS-{year}-{n:4} » → « DS-{year}{month}-{n:3} » (les numéros déjà attribués restent tels quels).']);
    assert.deepEqual(lire(espace, DOMAINE).entities.DemandeSortie.attributes.numero.sequence, { format: 'DS-{year}{month}-{n:3}' });
  });

  test('l\'attribution se place en tête des actions de la transition (avant un document produit)', () => {
    const espace = preparer(documents, [
      { op: 'retirerAttributionDeReference', module: M, fonctionnalite: F, transition: 'soumettre', attribut: 'numero' },
      { op: 'attribuerReference', module: M, fonctionnalite: F, transition: 'valider', attribut: 'numero' },
    ]);
    assert.deepEqual(lire(espace, WORKFLOW).transitions.find((t) => t.id === 'valider').onComplete[0], { assign: 'numero' });
    assert.ok(lire(espace, WORKFLOW).transitions.find((t) => t.id === 'valider').onComplete[1].produce);
  });
});

describe('opérations de la numérotation : refus codés', () => {
  test('capacité « sequences » exigée pour définir et attribuer ; les retraits passent sans elle', () => {
    const sans = sansSequences(documents);
    refus(sans, definir('X-{n}'), 'capacite-non-activee', /« Références séquentielles » \(sequences\).*activerCapacite/);
    refus(sans, { ...attribuer, transition: 'valider' }, 'capacite-non-activee');
    const espace = preparer(sans, [retirerAttribution, retirerReference]);
    assert.equal(lire(espace, DOMAINE).entities.DemandeSortie.attributes.numero.sequence, undefined);
  });

  test('definirReferenceSequentielle', () => {
    refus(documents, definir('X-{n}', { attribut: 'absent' }), 'membre-inconnu');
    refus(documents, definir('X-{n}', { attribut: 'quantite' }), 'attribut-incompatible', /n'est pas un texte/);
    refus(documents, definir('X-{n}', { attribut: 'reference' }), 'attribut-incompatible', /la clé métier/);
    refus(documents, definir('X-{n}', { attribut: 'motif' }), 'attribut-incompatible', /obligatoire/);
    refus(documents, definir('DS-{year}'), 'format-invalide', /\{n\}/);
    refus(documents, definir('{month}-{n}'), 'format-invalide', /\{month\} demande \{year\}/);
    refus(documents, definir(), 'deja-defini');
    refus(documents, { ...definir('X-{n}'), entite: 'Absente' }, 'entite-inconnue');
    // Un rôle qui écrit l'attribut, une fois la référence retirée : la redéfinir est refusé.
    const roles = clonerEspace(preparer(documents, [retirerAttribution, retirerReference]));
    roles.fichiers.get(`modules/${M}/roles.json`).roles.demandeur.entities.DemandeSortie.attributes = { numero: 'write' };
    refus(roles, definir(), 'attribut-incompatible', /« demandeur ».*accordez read/);
  });

  test('definirReferenceSequentielle : motif ou longueur maximale refusés (le numéro attribué serait refusé à la validation)', () => {
    refus(documents, definir('X-{n}', { attribut: 'motifRefus' }), 'attribut-incompatible', /borné en longueur \(retirez maxLength/);
    const motif = clonerEspace(preparer(documents, [retirerAttribution, retirerReference]));
    lire(motif, DOMAINE).entities.DemandeSortie.attributes.numero.pattern = '^DS-';
    refus(motif, definir(), 'attribut-incompatible', /contraint par un motif \(retirez pattern/);
  });

  test('definirReferenceSequentielle : une transition qui exige l\'attribut ou l\'écrit par set est refusée, avec son lieu', () => {
    const base = preparer(documents, [retirerAttribution, retirerReference]);
    const exige = clonerEspace(base);
    lire(exige, WORKFLOW).transitions.find((t) => t.id === 'soumettre').requires = ['numero'];
    refus(exige, definir(), 'attribut-incompatible', /« demander-sortie \/ soumettre » l'exige \(requires\)/);
    const ecrit = clonerEspace(base);
    (lire(ecrit, WORKFLOW).transitions.find((t) => t.id === 'valider').onComplete ??= []).push({ set: { field: 'numero', value: 'X' } });
    refus(ecrit, definir(), 'attribut-incompatible', /« demander-sortie \/ valider » l'écrit \(set\)/);
  });

  test('retirerReferenceSequentielle', () => {
    refus(documents, retirerReference, 'reference-attribuee', /« demander-sortie \/ soumettre ».*retirerAttributionDeReference/);
    refus(documents, { ...retirerReference, attribut: 'motif' }, 'reference-sequentielle-inconnue');
    refus(documents, { ...retirerReference, attribut: 'absent' }, 'membre-inconnu');
  });

  test('attribuerReference et retirerAttributionDeReference', () => {
    refus(documents, attribuer, 'deja-attribue');
    refus(documents, { ...attribuer, attribut: 'motif' }, 'attribut-incompatible', /definirReferenceSequentielle/);
    refus(documents, { ...attribuer, attribut: 'absent' }, 'membre-inconnu');
    refus(documents, { ...attribuer, transition: 'absente' }, 'transition-inconnue');
    refus(documents, { ...retirerAttribution, transition: 'valider' }, 'attribution-inconnue');
  });
});

describe('assistant : lien vers la ligne qui active la capacité', () => {
  test('une ligne de numérotation se lie à activerCapacite « sequences » de la même proposition', async () => {
    // Sans aucune numérotation (le numéro d'inventaire des équipements est retiré aussi).
    const sans = preparer(sansSequences(documents), [retirerAttribution, retirerReference, { ...retirerReference, entite: 'Equipement', attribut: 'inventaire' }]);
    const operations = [{ op: 'activerCapacite', capacite: 'sequences' }, definir(), attribuer];
    const liens = await liensDActivation(sans, operations);
    const lien = liens.find((l) => l.capacite === 'sequences');
    assert.ok(lien, JSON.stringify(liens));
    assert.equal(lien.activation, 0);
    assert.deepEqual(lien.lignes, [1, 2]);
  });
});
