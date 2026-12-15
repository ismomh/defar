// Descripteurs de références des reprises de données (docs/conception-reprise.md, section 13 ; REFERENCES_NOYAU de
// src/references.js et genres reprise et cle-reprise de src/utilisations.js) : un renommage de membre, d'entité ou de
// règle réécrit imports.json à chaque endroit qui les cite, et « Utilisé par » d'un membre, d'une entité de
// composition, d'une règle exemptée ou d'une reprise cite imports.json, roles.json et les étapes import des scénarios.
// L'opération renommer de sorte reprise vient à l'étape 5 ; ici, les seuls descripteurs, par renommerDansEspace.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { renommerDansEspace } from '../src/references.js';
import { indexDesUtilisations, cleElement } from '../src/utilisations.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const ouvrir = () => ouvrirEspace(join(racine, 'examples/epreuve-reprise'), { catalogue: join(racine, 'examples/catalogue') });
const IMPORTS = 'modules/fournitures/imports.json';
const ROLES = 'modules/fournitures/roles.json';
const SCENARIOS = 'modules/fournitures/features/reprendre/scenarios.json';
/** Lieux de imports.json touchés par un renommage (chemins joints par « / »). */
const dansLesReprises = (modifications) => modifications.filter((x) => x.fichier === IMPORTS).map((x) => x.chemin.join('/')).sort();
const renommer = (cible) => {
  const e = ouvrir();
  const modifications = renommerDansEspace(e, { module: 'fournitures', ...cible });
  return { e, modifications, reprise: e.fichiers.get(IMPORTS).imports.demandes };
};

describe('références des reprises de données : renommage', () => {
  test('membre de l\'identité (match) et de sa colonne', () => {
    const { modifications, reprise } = renommer({ genre: 'membre', entite: 'Demande', ancien: 'numeroAncien', nouveau: 'numeroDuRegistre' });
    assert.deepEqual(dansLesReprises(modifications), ['imports/demandes/columns/N° registre/member', 'imports/demandes/match/0']);
    assert.deepEqual(reprise.match, ['numeroDuRegistre']);
  });

  test('membre fixé en constante et membre d\'état : les clés de constants et de states suivent', () => {
    const constante = renommer({ genre: 'membre', entite: 'Demande', ancien: 'origine', nouveau: 'provenance' });
    assert.deepEqual(dansLesReprises(constante.modifications), ['imports/demandes/constants/origine']);
    assert.deepEqual(constante.reprise.constants, { provenance: 'ANCIEN_REGISTRE' });
    const etat = renommer({ genre: 'membre', entite: 'Demande', ancien: 'statut', nouveau: 'etat' });
    assert.deepEqual(dansLesReprises(etat.modifications), ['imports/demandes/columns/Statut/member', 'imports/demandes/states/statut']);
    assert.deepEqual(Object.keys(etat.reprise.states), ['etat']);
    assert.equal(etat.reprise.columns.Statut.member, 'etat');
  });

  test('auteur des circuits ouverts, exemption notInPast, relation de la composition', () => {
    const auteur = renommer({ genre: 'membre', entite: 'Demande', ancien: 'demandeur', nouveau: 'auteur' });
    assert.deepEqual(dansLesReprises(auteur.modifications), ['imports/demandes/columns/Demandeur (matricule)/member', 'imports/demandes/openCircuits/author']);
    assert.equal(auteur.reprise.openCircuits.author, 'auteur');
    const besoin = renommer({ genre: 'membre', entite: 'Demande', ancien: 'dateBesoin', nouveau: 'dateDuBesoin' });
    assert.deepEqual(dansLesReprises(besoin.modifications), ['imports/demandes/columns/Date du besoin/member', 'imports/demandes/exempt/notInPast/0']);
    assert.deepEqual(besoin.reprise.exempt.notInPast, ['dateDuBesoin']);
    const lignes = renommer({ genre: 'membre', entite: 'Demande', ancien: 'lignes', nouveau: 'articles' });
    assert.deepEqual(dansLesReprises(lignes.modifications), ['imports/demandes/lines/relation']);
    assert.equal(lignes.reprise.lines.relation, 'articles');
  });

  test('membre d\'une ligne de composition : la colonne de la seconde feuille suit', () => {
    const { modifications, reprise } = renommer({ genre: 'membre', entite: 'LigneDemande', ancien: 'article', nouveau: 'designation' });
    assert.deepEqual(dansLesReprises(modifications), ['imports/demandes/lines/columns/Article/member']);
    assert.equal(reprise.lines.columns.Article.member, 'designation');
  });

  test('entité visée et entité des lignes', () => {
    const visee = renommer({ genre: 'entite', ancien: 'Demande', nouveau: 'DemandeDeFourniture' });
    assert.deepEqual(dansLesReprises(visee.modifications), ['imports/demandes/entity']);
    assert.equal(visee.reprise.entity, 'DemandeDeFourniture');
    const lignes = renommer({ genre: 'entite', ancien: 'LigneDemande', nouveau: 'LigneDeDemande' });
    assert.deepEqual(dansLesReprises(lignes.modifications), ['imports/demandes/lines/entity']);
    assert.equal(lignes.reprise.lines.entity, 'LigneDeDemande');
  });

  test('règle exemptée', () => {
    const { modifications, reprise } = renommer({ genre: 'regle', ancien: 'montantPlafonne', nouveau: 'plafondDeMontant' });
    assert.deepEqual(dansLesReprises(modifications), ['imports/demandes/exempt/rules/0']);
    assert.deepEqual(reprise.exempt.rules, ['plafondDeMontant']);
  });
});

describe('références des reprises de données : « Utilisé par »', () => {
  const index = indexDesUtilisations(ouvrir());
  const lieux = (element) => (index.utilisations.get(cleElement({ module: 'fournitures', ...element })) ?? []).map((u) => `${u.fichier} ${u.chemin}`);

  test('un membre repris, une entité de composition, une règle exemptée citent imports.json', () => {
    assert.ok(lieux({ sorte: 'membre', entite: 'Demande', nom: 'objet' }).includes(`${IMPORTS} /imports/demandes/columns/Objet/member`));
    assert.ok(lieux({ sorte: 'entite', nom: 'LigneDemande' }).includes(`${IMPORTS} /imports/demandes/lines/entity`));
    assert.deepEqual(lieux({ sorte: 'regle', nom: 'montantPlafonne' }), [`${IMPORTS} /imports/demandes/exempt/rules/0`]);
  });

  test('une reprise est citée par la rubrique imports d\'un rôle et par les étapes import des scénarios', () => {
    const vus = lieux({ sorte: 'reprise', nom: 'demandes' });
    assert.ok(vus.includes(`${ROLES} /roles/repreneur/imports/3`));
    assert.ok(vus.includes(`${SCENARIOS} /scenarios/3/steps/0/import`));
    assert.ok(!vus.some((l) => l.startsWith(IMPORTS)), 'sa déclaration n\'est pas une utilisation');
  });
});
