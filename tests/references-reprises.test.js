// Descripteurs de références des reprises de données (docs/conception-reprise.md, section 13 ; REFERENCES_NOYAU de
// src/references.js) : un renommage suit la clé d'une reprise et la rubrique imports des rôles ; un renommage
// d'entité ou de membre suit l'entité visée, l'identité, les colonnes, les constantes, les états admis, l'auteur
// d'origine et les exemptions. Les en-têtes de colonne sont des données de l'ancien outil : jamais renommés.
// L'opération renommer de sorte reprise vient avec l'outillage (étape 5) ; ici, les seuls descripteurs.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { renommerDansEspace } from '../src/references.js';
import { indexDesUtilisations } from '../src/utilisations.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const ouvrir = () => ouvrirEspace(join(racine, 'examples/epreuve-reprise'), { catalogue: join(racine, 'examples/catalogue') });
const lieux = (modifications) => modifications.map((x) => `${x.fichier} ${x.chemin.join('/')}`);
const IMPORTS = 'modules/fournitures/imports.json';

describe('références des reprises', () => {
  test('renommer une reprise : clé et rubrique imports des rôles', () => {
    const e = ouvrir();
    const vus = lieux(renommerDansEspace(e, { genre: 'reprise', module: 'fournitures', ancien: 'demandes', nouveau: 'demandes-anciennes' }));
    assert.ok(vus.includes(`${IMPORTS} imports/demandes`));
    assert.ok(vus.includes('modules/fournitures/roles.json roles/repreneur/imports/1'));
    assert.ok(e.fichiers.get(IMPORTS).imports['demandes-anciennes']);
    assert.deepEqual(e.fichiers.get('modules/fournitures/roles.json').roles.repreneur.imports, ['categories', 'demandes-anciennes']);
  });

  test('renommer l\'entité visée et ses membres : entity, match, colonnes, constantes, états, auteur, exemptions', () => {
    const e = ouvrir();
    renommerDansEspace(e, { genre: 'entite', module: 'fournitures', ancien: 'Demande', nouveau: 'DemandeFournitures' });
    assert.equal(e.fichiers.get(IMPORTS).imports.demandes.entity, 'DemandeFournitures');
    for (const [ancien, nouveau] of [['numeroAncien', 'numeroRegistre'], ['origine', 'provenance'], ['statut', 'etat'], ['demandeur', 'auteur'], ['dateBesoin', 'echeance']]) {
      renommerDansEspace(e, { genre: 'membre', module: 'fournitures', entite: 'DemandeFournitures', ancien, nouveau });
    }
    const r = e.fichiers.get(IMPORTS).imports.demandes;
    assert.deepEqual(r.match, ['numeroRegistre']);
    assert.equal(r.columns['N° registre'].member, 'numeroRegistre');
    assert.ok('N° registre' in r.columns, 'l\'en-tête ne bouge pas');
    assert.deepEqual(Object.keys(r.constants), ['provenance']);
    assert.deepEqual(Object.keys(r.states), ['etat']);
    assert.equal(r.openCircuits.author, 'auteur');
    assert.deepEqual(r.exempt.notInPast, ['echeance']);
  });

  test('« où est utilisé » : la reprise est citée par le rôle qui la porte, et cite son entité', () => {
    const index = indexDesUtilisations(ouvrir());
    const citeurs = index.pour({ sorte: 'reprise', module: 'fournitures', nom: 'demandes' });
    assert.ok(citeurs.some((l) => l.source?.sorte === 'role' && l.source.nom === 'repreneur'), JSON.stringify(citeurs));
    const surEntite = index.pour({ sorte: 'entite', module: 'fournitures', nom: 'Demande' });
    assert.ok(surEntite.some((l) => l.source?.sorte === 'reprise' && l.source.nom === 'demandes'), JSON.stringify(surEntite));
  });
});
