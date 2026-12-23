// Descripteurs de références des documents (docs/conception-documents.md, section 9 ; REFERENCES_NOYAU de
// src/references.js) : un renommage suit la clé d'un document, les rôles qui le citent, l'action produce, les
// constats de scénario et le besoin ; un renommage d'entité ou de membre suit le registre des spécimens et attachTo.
// L'opération renommer de sorte document vient à l'étape 7 ; ici, les seuls descripteurs, par renommerDansEspace.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { renommerDansEspace } from '../src/references.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const ouvrir = () => ouvrirEspace(join(racine, 'examples/epreuve-documents'), { catalogue: join(racine, 'examples/catalogue') });
const lieux = (modifications) => modifications.map((x) => `${x.fichier} ${x.chemin.join('/')}`);

describe('références des documents', () => {
  test('renommer un document : clé, rubrique documents des rôles, produce, constats des scénarios, besoin', () => {
    const e = ouvrir();
    e.fichiers.set('requirements.json', { requirements: [{ id: 'E1', text: 'Le bon de sortie est produit, figé.', realizedBy: ['materiel:documents.bon-de-sortie', 'materiel:entities.DemandeSortie'] }] });
    const m = renommerDansEspace(e, { genre: 'document', module: 'materiel', ancien: 'bon-de-sortie', nouveau: 'bon-de-retrait' });
    const vus = lieux(m);
    assert.ok(vus.includes('modules/materiel/documents.json documents/bon-de-sortie'));
    assert.ok(vus.includes('modules/materiel/roles.json roles/chef/documents/0'));
    assert.ok(vus.includes('modules/materiel/features/demander-sortie/workflow.json transitions/1/onComplete/0/produce/document'));
    assert.ok(vus.includes('modules/materiel/features/viser-sorties/scenarios.json scenarios/1/steps/2/expect/document/name'));
    assert.ok(vus.includes('requirements.json requirements/0/realizedBy/0'));
    assert.equal(vus.filter((l) => l.startsWith('requirements.json')).length, 1, 'l\'entité citée par le besoin ne bouge pas');
    assert.ok(e.fichiers.get('modules/materiel/documents.json').documents['bon-de-retrait']);
    assert.deepEqual(e.fichiers.get('requirements.json').requirements[0].realizedBy, ['materiel:documents.bon-de-retrait', 'materiel:entities.DemandeSortie']);
    assert.equal(JSON.stringify([...e.fichiers.values()]).includes('"bon-de-sortie"'), false, 'plus aucune citation de l\'ancien nom');
  });

  test('renommer l\'entité du registre ou l\'attribut attaché : specimens et attachTo suivent', () => {
    const e = ouvrir();
    const m = renommerDansEspace(e, { genre: 'entite', module: 'materiel', ancien: 'Specimen', nouveau: 'Paraphe' });
    assert.ok(lieux(m).includes('modules/materiel/documents.json documents/bon-de-sortie/specimens'));
    assert.equal(e.fichiers.get('modules/materiel/documents.json').documents['bon-de-sortie'].specimens, 'Paraphe.image');
    const f = ouvrir();
    renommerDansEspace(f, { genre: 'membre', module: 'materiel', entite: 'Specimen', ancien: 'image', nouveau: 'trace' });
    assert.equal(f.fichiers.get('modules/materiel/documents.json').documents['bon-de-sortie'].specimens, 'Specimen.trace');
    const g = ouvrir();
    const n = renommerDansEspace(g, { genre: 'membre', module: 'materiel', entite: 'DemandeSortie', ancien: 'bonSigne', nouveau: 'bonFige' });
    assert.ok(lieux(n).includes('modules/materiel/features/demander-sortie/workflow.json transitions/1/onComplete/0/produce/attachTo'));
  });

  test('renommer un attribut lu par un champ : le chemin de la valeur suit, à travers une relation aussi', () => {
    const e = ouvrir();
    renommerDansEspace(e, { genre: 'membre', module: 'materiel', entite: 'Equipement', ancien: 'libelle', nouveau: 'designation' });
    assert.deepEqual(e.fichiers.get('modules/materiel/documents.json').documents['bon-de-sortie'].fields.equipement, { value: 'equipement.designation' });
  });

  test('lignes répétées : la composition, l\'attribut de la ligne et celui qu\'elle atteint suivent leur renommage', () => {
    const rangees = (e) => e.fichiers.get('modules/materiel/documents.json').documents['bon-de-sortie'].rows.complements;
    const e = ouvrir();
    renommerDansEspace(e, { genre: 'membre', module: 'materiel', entite: 'DemandeSortie', ancien: 'complements', nouveau: 'annexes' });
    assert.equal(rangees(e).relation, 'annexes', 'le préfixe des champs du gabarit, lui, ne bouge pas');
    renommerDansEspace(e, { genre: 'membre', module: 'materiel', entite: 'LigneComplement', ancien: 'quantite', nouveau: 'nombre' });
    renommerDansEspace(e, { genre: 'membre', module: 'materiel', entite: 'Equipement', ancien: 'libelle', nouveau: 'designation' });
    assert.deepEqual(rangees(e), { relation: 'annexes', count: 10, fields: { equipement: { value: 'equipement.designation' }, quantite: { value: 'nombre' }, fragile: { value: 'fragile' } } });
    // L'attribut homonyme de la demande n'est pas celui de la ligne.
    const f = ouvrir();
    renommerDansEspace(f, { genre: 'membre', module: 'materiel', entite: 'DemandeSortie', ancien: 'quantite', nouveau: 'nombre' });
    assert.deepEqual([rangees(f).fields.quantite, f.fichiers.get('modules/materiel/documents.json').documents['bon-de-sortie'].fields.quantite], [{ value: 'quantite' }, { value: 'nombre' }]);
  });
});
