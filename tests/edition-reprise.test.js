// Opérations typées de la reprise de données (docs/conception-reprise.md, section 13 et étape 5 de la section 15) :
// pour chacune des dix-neuf opérations, un cas valide avec son résumé, ses refus codés, la capacité « import » exigée
// (les retraits passent sans), le dépôt d'un fichier d'import d'essai par placerDepot (jamais d'octets dans une
// opération) réservé à l'analyste, l'inventaire servi à l'assistant sans les octets, le fichier tenu à l'écart masqué,
// les liens de capacité, le comparateur d'un fichier remplacé et l'opération renommer de sorte reprise (références,
// résumé, trace des migrations, « où est utilisé »).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace, clonerEspace } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition, NOMS_OPERATIONS } from '../src/edition.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { schemaOperations, verifierEntree, preparerProposition, cibleDe, dansPerimetre } from '../src/assistant/outils.js';
import { verifierPourAssistant } from '../src/assistant/scenarios.js';
import { deposer } from '../src/depots.js';
import { entreeDeRessource } from '../src/ressources.js';
import { comparerRessources } from '../src/comparaison.js';
import { inventaireDuFichier, comparerInventaires } from '../src/tableur/inventaire.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EPREUVE = join(racine, 'examples/epreuve-reprise');
const reprise = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
const M = 'fournitures';
const R = 'demandes';
const IMPORTS = `modules/${M}/imports.json`;
const ROLES = `modules/${M}/roles.json`;
const SCENARIOS = `modules/${M}/features/reprendre/scenarios.json`;
const lire = (espace, fichier) => espace.fichiers.get(fichier);
const demandes = (espace) => lire(espace, IMPORTS).imports[R];

/** Les dix-neuf opérations de la section 13. */
const OPERATIONS_REPRISE = [
  'ajouterReprise', 'modifierReprise', 'supprimerReprise',
  'lierColonne', 'delierColonne', 'definirCorrespondanceDeValeurs',
  'fixerValeur', 'retirerValeurFixe',
  'admettreEtat', 'retirerEtat', 'ouvrirCircuitsALaReprise', 'nePasOuvrirCircuitsALaReprise',
  'exempterDeControle', 'leverExemption',
  'lierLignesDeComposition', 'delierLignesDeComposition',
  'autoriserReprise', 'retirerAutorisationDeReprise',
  'deposerFichierDImport',
];

const preparer = (espace, operations) => appliquerOperations(espace, operations).espace;

/** Propose : aucune erreur nouvelle (avertissements admis sur demande) ; rend les résumés. */
async function valide(espace, operations, { avertissements = false } = {}) {
  const p = await proposer(espace, operations);
  const erreurs = p.introduites.filter((a) => (avertissements ? a.gravite === 'erreur' : true));
  assert.deepEqual(erreurs, [], formaterAnomalies(erreurs));
  return p.changements.map((c) => c.resume);
}

function refus(espace, operation, code, message) {
  assert.throws(() => appliquerOperations(espace, [operation]), (e) => {
    assert.ok(e instanceof ErreurEdition, String(e));
    assert.equal(e.code, code, `${operation.op} : ${e.message}`);
    if (message) assert.match(e.message, message);
    return true;
  });
}

const D = "Reprise « Demandes de l'ancien registre »";
const nouvelle = { op: 'ajouterReprise', module: M, reprise: 'categories-bis', label: 'Autres catégories', entite: 'CategorieFourniture', source: { format: 'csv', encoding: 'utf-8', separator: ',' }, colonne: 'Code', membre: 'code' };

describe('opérations de la reprise : la liste', () => {
  test('les dix-neuf opérations sont des opérations du noyau, avec un schéma pour l\'assistant', () => {
    assert.equal(new Set(OPERATIONS_REPRISE).size, 19);
    const schemas = JSON.stringify(schemaOperations());
    for (const op of OPERATIONS_REPRISE) {
      assert.ok(NOMS_OPERATIONS.includes(op), op);
      assert.ok(schemas.includes(`"${op}"`), `schéma de ${op}`);
    }
  });

  test('périmètre : imports.json du module ; une autorisation touche le rôle ; le dépôt, le dossier imports/', () => {
    assert.deepEqual(cibleDe({ op: 'lierColonne', module: M, reprise: R }), { module: M, fichier: 'imports.json' });
    assert.deepEqual(cibleDe({ op: 'autoriserReprise', module: M, role: 'repreneur', reprise: R }), { module: M, role: 'repreneur' });
    assert.deepEqual(cibleDe({ op: 'deposerFichierDImport', module: M, depot: 'a', nom: 'x.csv' }), { module: M, fichier: 'imports' });
    assert.ok(dansPerimetre({ op: 'fixerValeur', module: M, reprise: R }, [{ module: M }]));
    assert.ok(!dansPerimetre({ op: 'autoriserReprise', module: M, role: 'repreneur', reprise: R }, [{ module: M, entite: 'Demande' }]));
  });
});

describe('opérations de la reprise : cas valides et résumés', () => {
  test('ajouterReprise : une reprise naît avec sa première colonne', async () => {
    const resumes = await valide(reprise, [nouvelle, { op: 'lierColonne', module: M, reprise: 'categories-bis', colonne: 'Intitulé', membre: 'libelle' }], { avertissements: true });
    assert.deepEqual(resumes, ['Ajout de la reprise « Autres catégories » vers « Catégorie de fourniture » (CSV en utf-8, séparateur « virgule »), 2 colonnes liées.']);
    const apres = preparer(reprise, [nouvelle]);
    assert.deepEqual(lire(apres, IMPORTS).imports['categories-bis'], { label: 'Autres catégories', entity: 'CategorieFourniture', source: { format: 'csv', encoding: 'utf-8', separator: ',' }, columns: { Code: { member: 'code' } } });
  });

  test('ajouterReprise crée imports.json quand le module n\'en a pas', () => {
    const sans = clonerEspace(reprise);
    sans.fichiers.delete(IMPORTS);
    const apres = preparer(sans, [nouvelle]);
    assert.equal(lire(apres, IMPORTS).$schema, 'https://fabrique.local/schemas/imports/v1.json');
    assert.deepEqual(Object.keys(lire(apres, IMPORTS).imports), ['categories-bis']);
  });

  test('modifierReprise : libellé et source', async () => {
    assert.deepEqual(await valide(reprise, [{ op: 'modifierReprise', module: M, reprise: R, changements: { label: 'Demandes reprises', source: { format: 'xlsx', sheet: 'Demandes', headerRow: 2 } } }]), [
      "La reprise « Demandes de l'ancien registre » s'appelle désormais « Demandes reprises ».",
      'Reprise « Demandes reprises » : source classeur xlsx, feuille « Demandes » → classeur xlsx, feuille « Demandes », en-tête ligne 2.',
    ]);
  });

  test('supprimerReprise : la rubrique imports des rôles suit', async () => {
    const avant = preparer(reprise, [nouvelle, { op: 'autoriserReprise', module: M, role: 'repreneur', reprise: 'categories-bis' }]);
    assert.deepEqual(await valide(avant, [{ op: 'supprimerReprise', module: M, reprise: 'categories-bis' }]), [
      'Suppression de la reprise « Autres catégories ».',
      'Le rôle « Reprise des données » ne peut plus lancer la reprise « Autres catégories ».',
    ]);
    assert.ok(!lire(preparer(avant, [{ op: 'supprimerReprise', module: M, reprise: 'categories-bis' }]), ROLES).roles.repreneur.imports.includes('categories-bis'));
  });

  test('supprimerReprise de la dernière reprise retire imports.json', () => {
    const seule = preparer(reprise, []);
    lire(seule, IMPORTS).imports = { 'categories-bis': structuredClone(lire(preparer(reprise, [nouvelle]), IMPORTS).imports['categories-bis']) };
    const apres = preparer(seule, [{ op: 'supprimerReprise', module: M, reprise: 'categories-bis' }]);
    assert.ok(!apres.fichiers.has(IMPORTS));
  });

  test('lierColonne : une colonne nouvelle, une colonne reliée avec un format', async () => {
    const avant = preparer(reprise, [{ op: 'delierColonne', module: M, reprise: R, colonne: 'Motif du refus' }]);
    assert.deepEqual(await valide(avant, [
      { op: 'lierColonne', module: M, reprise: R, colonne: 'Motif', membre: 'motifRefus' },
      { op: 'lierColonne', module: M, reprise: R, colonne: 'Date de la demande', membre: 'dateOrigine', formats: { dateFormat: 'DD.MM.YYYY' } },
    ]), [
      `${D} : colonne « Motif » liée à « Motif du refus ».`,
      `${D} : colonne « Date de la demande » liée à « Date de la demande d'origine », dates au format DD.MM.YYYY.`,
    ]);
    // Reliée au même membre, la colonne garde sa table des valeurs.
    const statut = preparer(reprise, [{ op: 'lierColonne', module: M, reprise: R, colonne: 'Statut', membre: 'statut' }]);
    assert.ok(demandes(statut).columns.Statut.values.Validée);
  });

  test('delierColonne', async () => {
    assert.deepEqual(await valide(reprise, [{ op: 'delierColonne', module: M, reprise: R, colonne: 'Motif du refus' }]), [`${D} : colonne « Motif du refus » déliée (elle remplissait « Motif du refus »).`]);
  });

  test('definirCorrespondanceDeValeurs : la table, puis null la retire', async () => {
    assert.deepEqual(await valide(reprise, [{ op: 'definirCorrespondanceDeValeurs', module: M, reprise: R, colonne: 'Statut', valeurs: { Validée: 'VALIDEE', Refusée: 'REFUSEE', 'En attente': 'SOUMISE' } }]), [
      `${D} : colonne « Statut » liée à « Statut », Validée → Validée, Refusée → Refusée, En attente → Soumise.`,
    ]);
    const sans = preparer(reprise, [{ op: 'definirCorrespondanceDeValeurs', module: M, reprise: R, colonne: 'Statut', valeurs: null }]);
    assert.equal(demandes(sans).columns.Statut.values, undefined);
  });

  test('fixerValeur et retirerValeurFixe', async () => {
    const avant = preparer(reprise, [{ op: 'delierColonne', module: M, reprise: R, colonne: 'Urgent' }]);
    assert.deepEqual(await valide(avant, [{ op: 'fixerValeur', module: M, reprise: R, membre: 'urgent', valeur: false }]), [`${D} : « Urgent » vaut toujours « faux ».`]);
    assert.deepEqual(await valide(reprise, [{ op: 'retirerValeurFixe', module: M, reprise: R, membre: 'origine' }]), [`${D} : « Origine » n'a plus de valeur fixe.`]);
    assert.equal(demandes(preparer(reprise, [{ op: 'retirerValeurFixe', module: M, reprise: R, membre: 'origine' }])).constants, undefined, 'constants vide retiré');
  });

  test('admettreEtat et retirerEtat', async () => {
    assert.deepEqual(await valide(reprise, [{ op: 'admettreEtat', module: M, reprise: R, membre: 'statut', etat: 'LIVREE' }]), [`${D} : états admis pour « Statut » : « Validée », « Refusée », « Soumise », « Livrée ».`]);
    assert.deepEqual(await valide(reprise, [{ op: 'retirerEtat', module: M, reprise: R, membre: 'statut', etat: 'REFUSEE' }]), [`${D} : états admis pour « Statut » : « Validée », « Soumise ».`]);
  });

  test('nePasOuvrirCircuitsALaReprise, puis ouvrirCircuitsALaReprise avec son auteur', async () => {
    const sansAttente = preparer(reprise, [{ op: 'retirerEtat', module: M, reprise: R, membre: 'statut', etat: 'SOUMISE' }]);
    assert.deepEqual(await valide(sansAttente, [{ op: 'nePasOuvrirCircuitsALaReprise', module: M, reprise: R }]), [`${D} : aucun circuit ne s'ouvre à la reprise.`]);
    const ferme = preparer(sansAttente, [{ op: 'nePasOuvrirCircuitsALaReprise', module: M, reprise: R }]);
    assert.deepEqual(await valide(ferme, [{ op: 'ouvrirCircuitsALaReprise', module: M, reprise: R, auteur: 'demandeur' }, { op: 'admettreEtat', module: M, reprise: R, membre: 'statut', etat: 'SOUMISE' }]), [
      `${D} : états admis pour « Statut » : « Validée », « Refusée », « Soumise ».`,
      `${D} : les circuits des états d'attente repris s'ouvrent à la reprise, sans notification ; auteur écarté des approbateurs : « Demandeur ».`,
    ]);
  });

  test('leverExemption et exempterDeControle', async () => {
    const leves = [{ op: 'leverExemption', module: M, reprise: R, regle: 'montantPlafonne' }, { op: 'leverExemption', module: M, reprise: R, membre: 'dateBesoin' }];
    assert.deepEqual(await valide(reprise, leves), [
      `${D} : « Date du besoin » de nouveau soumis au contrôle « pas dans le passé ».`,
      `${D} : règle « Montant estimé plafonné » de nouveau appliquée.`,
    ]);
    const sans = preparer(reprise, leves);
    assert.equal(demandes(sans).exempt, undefined, 'exempt vide retiré');
    assert.deepEqual(await valide(sans, [{ op: 'exempterDeControle', module: M, reprise: R, regle: 'montantPlafonne' }, { op: 'exempterDeControle', module: M, reprise: R, membre: 'dateBesoin' }]), [
      `${D} : « Date du besoin » exempté du contrôle « pas dans le passé ».`,
      `${D} : règle « Montant estimé plafonné » exemptée.`,
    ]);
  });

  test('delierLignesDeComposition et lierLignesDeComposition', async () => {
    assert.deepEqual(await valide(reprise, [{ op: 'delierLignesDeComposition', module: M, reprise: R }]), [`${D} : plus de lignes de composition.`]);
    const sans = preparer(reprise, [{ op: 'delierLignesDeComposition', module: M, reprise: R }]);
    const lier = { op: 'lierLignesDeComposition', module: M, reprise: R, relation: 'lignes', feuille: 'Lignes', parent: 'N° registre', colonnes: { Article: 'article', Quantité: 'quantite' }, ligneDEntete: 1 };
    assert.deepEqual(await valide(sans, [lier]), [
      `${D} : lignes « Lignes » lues de la feuille « Lignes », rattachées par la colonne « N° registre » : colonne « Article » liée à « Article » ; colonne « Quantité » liée à « Quantité ».`,
    ]);
    assert.deepEqual(demandes(preparer(sans, [lier])).lines, demandes(reprise).lines, 'même déclaration que l\'épreuve');
  });

  test('retirerAutorisationDeReprise et autoriserReprise', async () => {
    const retrait = { op: 'retirerAutorisationDeReprise', module: M, role: 'repreneur', reprise: 'categories' };
    assert.deepEqual(await valide(reprise, [retrait]), ["Le rôle « Reprise des données » ne peut plus lancer la reprise « Catégories de l'ancien registre »."]);
    assert.deepEqual(await valide(preparer(reprise, [retrait]), [{ op: 'autoriserReprise', module: M, role: 'repreneur', reprise: 'categories' }]), [
      "Le rôle « Reprise des données » peut désormais lancer la reprise « Catégories de l'ancien registre ».",
    ]);
  });
});

describe('opérations de la reprise : refus codés', () => {
  test('capacite-non-activee sans « import » ; les retraits passent sans', () => {
    const sans = clonerEspace(reprise);
    delete lire(sans, 'app.json').activations.import;
    for (const op of [
      nouvelle,
      { op: 'lierColonne', module: M, reprise: R, colonne: 'Note', membre: 'motifRefus' },
      { op: 'fixerValeur', module: M, reprise: R, membre: 'origine', valeur: 'SAISIE' },
      { op: 'admettreEtat', module: M, reprise: R, membre: 'statut', etat: 'LIVREE' },
      { op: 'exempterDeControle', module: M, reprise: R, regle: 'montantPlafonne' },
      { op: 'autoriserReprise', module: M, role: 'repreneur', reprise: R },
      { op: 'deposerFichierDImport', module: M, depot: 'a'.repeat(64), nom: 'x.csv' },
    ]) refus(sans, op, 'capacite-non-activee', /activerCapacite, capacité « import »/);
    preparer(sans, [
      { op: 'delierColonne', module: M, reprise: R, colonne: 'Motif du refus' },
      { op: 'retirerValeurFixe', module: M, reprise: R, membre: 'origine' },
      { op: 'leverExemption', module: M, reprise: R, regle: 'montantPlafonne' },
      { op: 'retirerAutorisationDeReprise', module: M, role: 'repreneur', reprise: R },
      { op: 'delierLignesDeComposition', module: M, reprise: R },
    ]);
  });

  test('ajouterReprise', () => {
    refus(reprise, { ...nouvelle, reprise: 'Demandes' }, 'parametres-invalides', /minuscules/);
    refus(reprise, { ...nouvelle, label: ' ' }, 'parametres-invalides');
    refus(reprise, { ...nouvelle, reprise: R }, 'reprise-existante');
    refus(reprise, { ...nouvelle, entite: 'Inconnue' }, 'entite-inconnue');
    refus(reprise, { ...nouvelle, entite: 'planification:Tache' }, 'entite-inconnue', /dépendance/);
    refus(reprise, { ...nouvelle, entite: 'rh-socle:Inconnue' }, 'entite-inconnue');
    refus(reprise, { ...nouvelle, source: { format: 'xlsx' } }, 'parametres-invalides', /feuille/);
    refus(reprise, { ...nouvelle, source: { format: 'csv', encoding: 'utf-16' } }, 'parametres-invalides');
    refus(reprise, { ...nouvelle, colonne: '' }, 'parametres-invalides');
    refus(reprise, { ...nouvelle, membre: 'inconnu' }, 'membre-inconnu');
    refus(reprise, { ...nouvelle, entite: 'Demande', membre: 'lignes' }, 'membre-non-reprenable', /composition/);
    // Une entité d'une dépendance exportée en lecture seule (rh-socle d'avant 1.6.0).
    const lecture = clonerEspace(reprise);
    const fournisseur = JSON.parse(readFileSync(join(CATALOGUE, 'rh-socle/module.json'), 'utf8'));
    fournisseur.exports.entities.Agent = 'read';
    lecture.fichiers.set('modules/rh-socle/module.json', fournisseur);
    lecture.fichiers.set('modules/rh-socle/domain.json', JSON.parse(readFileSync(join(CATALOGUE, 'rh-socle/domain.json'), 'utf8')));
    refus(lecture, { ...nouvelle, entite: 'rh-socle:Agent', membre: 'matricule' }, 'entite-en-lecture');
  });

  test('modifierReprise', () => {
    refus(reprise, { op: 'modifierReprise', module: M, reprise: 'inconnue', changements: { label: 'x' } }, 'reprise-inconnue');
    refus(reprise, { op: 'modifierReprise', module: M, reprise: R, changements: { columns: {} } }, 'propriete-reservee', /lierColonne/);
    refus(reprise, { op: 'modifierReprise', module: M, reprise: R, changements: { entity: 'CategorieFourniture' } }, 'propriete-reservee');
    refus(reprise, { op: 'modifierReprise', module: M, reprise: R, changements: { onExisting: 'ignorer' } }, 'parametres-invalides');
    refus(reprise, { op: 'modifierReprise', module: M, reprise: R, changements: { label: null } }, 'parametres-invalides');
    refus(reprise, { op: 'modifierReprise', module: M, reprise: R, changements: { source: null } }, 'parametres-invalides');
    refus(reprise, { op: 'modifierReprise', module: M, reprise: R, changements: { source: { format: 'csv' } } }, 'lignes-sur-csv');
    refus(reprise, { op: 'modifierReprise', module: M, reprise: R, changements: { match: ['inconnu'] } }, 'membre-inconnu');
    refus(reprise, { op: 'modifierReprise', module: M, reprise: R, changements: { match: [] } }, 'parametres-invalides');
  });

  test('supprimerReprise : une reprise jouée par un scénario ou citée par le besoin reste', () => {
    refus(reprise, { op: 'supprimerReprise', module: M, reprise: R }, 'reprise-utilisee', /scénario/);
    refus(reprise, { op: 'supprimerReprise', module: M, reprise: 'inconnue' }, 'reprise-inconnue');
    const avant = preparer(reprise, [nouvelle]);
    avant.fichiers.set('requirements.json', { $schema: 'https://fabrique.local/schemas/requirements/v1.json', requirements: [{ id: 'E1', text: 'Reprendre.', realizedBy: [`${M}:imports.categories-bis`] }] });
    refus(avant, { op: 'supprimerReprise', module: M, reprise: 'categories-bis' }, 'reprise-utilisee', /exigence E1/);
  });

  test('lierColonne', () => {
    const op = { op: 'lierColonne', module: M, reprise: R, colonne: 'Montant', membre: 'montant' };
    refus(reprise, op, 'membre-deja-repris', /Montant estimé/);
    refus(reprise, { ...op, membre: 'origine' }, 'membre-deja-repris', /retirerValeurFixe/);
    refus(reprise, { ...op, colonne: 'Montant estimé', formats: { dateFormat: 'DD/MM/YYYY' } }, 'format-invalide', /dateFormat/);
    refus(reprise, { ...op, colonne: 'Montant estimé', formats: { decimal: ',', thousands: ',' } }, 'format-invalide');
    refus(reprise, { ...op, colonne: 'Date de la demande', membre: 'dateOrigine', formats: { dateFormat: 'YYYY/MM/DD' } }, 'format-invalide', /hors de la liste/);
    refus(reprise, { ...op, colonne: 'Statut', membre: 'statut', formats: { values: { a: 'VALIDEE' } } }, 'propriete-reservee', /definirCorrespondanceDeValeurs/);
    refus(reprise, { ...op, colonne: 'Montant estimé', formats: { arrondi: 2 } }, 'parametres-invalides');
    refus(reprise, { ...op, membre: 'inconnu' }, 'membre-inconnu');
    refus(reprise, { ...op, membre: 'lignes' }, 'membre-non-reprenable');
  });

  test('delierColonne : colonne inconnue, citée, dernière', () => {
    refus(reprise, { op: 'delierColonne', module: M, reprise: R, colonne: 'Inconnue' }, 'colonne-inconnue');
    refus(reprise, { op: 'delierColonne', module: M, reprise: R, colonne: 'N° registre' }, 'colonne-citee', /identité.*colonne parent/);
    refus(reprise, { op: 'delierColonne', module: M, reprise: R, colonne: 'Statut' }, 'colonne-citee', /états admis/);
    refus(reprise, { op: 'delierColonne', module: M, reprise: R, colonne: 'Demandeur (matricule)' }, 'colonne-citee', /auteur/);
    refus(preparer(reprise, [nouvelle]), { op: 'delierColonne', module: M, reprise: 'categories-bis', colonne: 'Code' }, 'derniere-colonne');
  });

  test('definirCorrespondanceDeValeurs', () => {
    const op = { op: 'definirCorrespondanceDeValeurs', module: M, reprise: R, colonne: 'Statut', valeurs: { Validée: 'VALIDEE' } };
    refus(reprise, { ...op, colonne: 'Objet' }, 'membre-incompatible');
    refus(reprise, { ...op, valeurs: { Validée: 'INCONNU' } }, 'code-inconnu');
    refus(reprise, { ...op, valeurs: {} }, 'parametres-invalides');
    refus(reprise, { ...op, colonne: 'Inconnue' }, 'colonne-inconnue');
    refus(reprise, { ...op, colonne: 'Objet', valeurs: null }, 'parametres-invalides', /pas de table/);
  });

  test('fixerValeur et retirerValeurFixe', () => {
    refus(reprise, { op: 'fixerValeur', module: M, reprise: R, membre: 'objet', valeur: 'x' }, 'membre-deja-repris', /delierColonne/);
    refus(reprise, { op: 'fixerValeur', module: M, reprise: R, membre: 'origine', valeur: 'AILLEURS' }, 'code-inconnu');
    refus(preparer(reprise, [{ op: 'delierColonne', module: M, reprise: R, colonne: 'Urgent' }]), { op: 'fixerValeur', module: M, reprise: R, membre: 'urgent', valeur: 'oui' }, 'valeur-invalide', /booléen/);
    refus(reprise, { op: 'fixerValeur', module: M, reprise: R, membre: 'origine', valeur: { code: 'SAISIE' } }, 'parametres-invalides');
    refus(reprise, { op: 'retirerValeurFixe', module: M, reprise: R, membre: 'objet' }, 'valeur-fixe-inconnue');
    // Une valeur fixe citée (ici, l'auteur des circuits ouverts fixé en constante).
    const fixe = preparer(reprise, []);
    const r = demandes(fixe);
    delete r.columns['Demandeur (matricule)'];
    r.constants.demandeur = 'N003';
    refus(fixe, { op: 'retirerValeurFixe', module: M, reprise: R, membre: 'demandeur' }, 'valeur-fixe-citee', /auteur/);
  });

  test('admettreEtat et retirerEtat', () => {
    const op = { op: 'admettreEtat', module: M, reprise: R, membre: 'statut', etat: 'LIVREE' };
    refus(reprise, { ...op, membre: 'urgent' }, 'membre-incompatible');
    refus(reprise, { ...op, etat: 'ARCHIVEE' }, 'etat-inconnu');
    refus(reprise, { ...op, etat: 'VALIDEE' }, 'deja-admis');
    const sansStatut = preparer(reprise, []);
    delete demandes(sansStatut).columns.Statut;
    refus(sansStatut, op, 'membre-non-repris');
    const ferme = preparer(reprise, [{ op: 'retirerEtat', module: M, reprise: R, membre: 'statut', etat: 'SOUMISE' }, { op: 'nePasOuvrirCircuitsALaReprise', module: M, reprise: R }]);
    refus(ferme, { ...op, etat: 'SOUMISE' }, 'etat-d-attente', /ouvrirCircuitsALaReprise/);
    refus(reprise, { op: 'retirerEtat', module: M, reprise: R, membre: 'statut', etat: 'LIVREE' }, 'etat-non-admis');
    const un = preparer(reprise, [{ op: 'retirerEtat', module: M, reprise: R, membre: 'statut', etat: 'VALIDEE' }, { op: 'retirerEtat', module: M, reprise: R, membre: 'statut', etat: 'REFUSEE' }]);
    refus(un, { op: 'retirerEtat', module: M, reprise: R, membre: 'statut', etat: 'SOUMISE' }, 'dernier-etat');
  });

  test('ouvrirCircuitsALaReprise et nePasOuvrirCircuitsALaReprise', () => {
    refus(reprise, { op: 'ouvrirCircuitsALaReprise', module: M, reprise: R, auteur: 'categorie' }, 'auteur-invalide', /utilisateurs/);
    refus(reprise, { op: 'ouvrirCircuitsALaReprise', module: M, reprise: R, auteur: 'objet' }, 'auteur-invalide', /relation/);
    refus(reprise, { op: 'ouvrirCircuitsALaReprise', module: M, reprise: R, auteur: 'demandeur' }, 'deja-ouvert');
    refus(reprise, { op: 'nePasOuvrirCircuitsALaReprise', module: M, reprise: R }, 'etat-d-attente', /SOUMISE/);
    refus(reprise, { op: 'nePasOuvrirCircuitsALaReprise', module: M, reprise: 'categories' }, 'circuits-non-ouverts');
  });

  test('exempterDeControle et leverExemption', () => {
    const op = { op: 'exempterDeControle', module: M, reprise: R };
    refus(reprise, { ...op, regle: 'montantPlafonne' }, 'deja-exempte');
    refus(reprise, { ...op, membre: 'dateBesoin' }, 'deja-exempte');
    refus(reprise, { ...op, membre: 'objet' }, 'exemption-sans-objet', /notInPast/);
    refus(reprise, { ...op, regle: 'inconnue' }, 'regle-inconnue');
    refus(reprise, { ...op }, 'parametres-invalides');
    refus(reprise, { ...op, membre: 'dateBesoin', regle: 'montantPlafonne' }, 'parametres-invalides');
    refus(reprise, { ...op, reprise: 'agents', membre: 'matricule' }, 'exemption-sur-dependance');
    const sansDate = preparer(reprise, [{ op: 'leverExemption', module: M, reprise: R, membre: 'dateBesoin' }]);
    delete demandes(sansDate).columns['Date du besoin'];
    refus(sansDate, { ...op, membre: 'dateBesoin' }, 'membre-non-repris');
    refus(reprise, { op: 'leverExemption', module: M, reprise: R, membre: 'objet' }, 'exemption-inconnue');
  });

  test('lierLignesDeComposition et delierLignesDeComposition', () => {
    const op = { op: 'lierLignesDeComposition', module: M, reprise: R, relation: 'lignes', feuille: 'Lignes', parent: 'N° registre', colonnes: { Article: 'article' } };
    refus(reprise, { ...op, reprise: 'categories' }, 'lignes-sur-csv');
    refus(reprise, { ...op, relation: 'categorie' }, 'membre-incompatible');
    refus(reprise, { ...op, relation: 'inconnue' }, 'membre-inconnu');
    refus(reprise, { ...op, parent: 'Inconnue' }, 'colonne-inconnue');
    refus(reprise, { ...op, colonnes: { Article: 'inconnu' } }, 'membre-inconnu');
    refus(reprise, { ...op, colonnes: { Demande: 'demande' } }, 'membre-non-reprenable', /parent/);
    refus(reprise, { ...op, colonnes: {} }, 'parametres-invalides');
    refus(reprise, { op: 'delierLignesDeComposition', module: M, reprise: 'categories' }, 'lignes-non-liees');
  });

  test('autoriserReprise et retirerAutorisationDeReprise', () => {
    refus(reprise, { op: 'autoriserReprise', module: M, role: 'demandeur', reprise: R }, 'role-restreint', /portée/);
    refus(reprise, { op: 'autoriserReprise', module: M, role: 'repreneur', reprise: R }, 'deja-autorise');
    refus(reprise, { op: 'autoriserReprise', module: M, role: 'inconnu', reprise: R }, 'role-inconnu');
    refus(reprise, { op: 'autoriserReprise', module: M, role: 'repreneur', reprise: 'inconnue' }, 'reprise-inconnue');
    refus(reprise, { op: 'retirerAutorisationDeReprise', module: M, role: 'chef', reprise: R }, 'autorisation-inconnue');
  });
});

describe('opérations de la reprise : fichier d\'import déposé (placerDepot)', () => {
  let dossier;
  let espace;
  const octets = (nom) => readFileSync(join(EPREUVE, `modules/${M}/imports/${nom}`));
  before(() => {
    dossier = mkdtempSync(join(tmpdir(), 'defar-edition-reprise-'));
    cpSync(EPREUVE, dossier, { recursive: true, filter: (x) => !/[\\/]\.defar($|[\\/])/.test(x) });
    espace = ouvrirEspace(dossier, { catalogue: CATALOGUE });
  });
  after(() => rmSync(dossier, { recursive: true, force: true }));

  test('deposerFichierDImport : le dépôt est placé sous imports/, dit par son extraction', async () => {
    const { depot } = deposer(dossier, octets('categories.csv'), { sorte: 'fichier-d-import', nom: 'categories-2.csv', module: M });
    const p = await proposer(espace, [{ op: 'deposerFichierDImport', module: M, depot, nom: 'categories-2.csv' }]);
    assert.ok(p.espace.ressources.has(`modules/${M}/imports/categories-2.csv`));
    assert.deepEqual(p.changements.map((c) => c.resume), ['Dépôt du fichier d\'import d\'essai « categories-2.csv » du module « fournitures » (CSV, 4 lignes, 123 o).']);
    refus(espace, { op: 'deposerFichierDImport', module: M, depot, nom: 'sous/dossier.csv' }, 'emplacement-non-admis');
  });

  test('un fichier remplacé se dit par son inventaire : colonnes ajoutées, lignes au lieu de', () => {
    const rel = `modules/${M}/imports/demandes-essai.xlsx`;
    const avant = preparer(espace, []);
    const apres = preparer(espace, []);
    apres.ressources.set(rel, entreeDeRessource(octets('demandes-erreurs.xlsx')));
    const [c] = comparerRessources(avant, apres);
    const ia = inventaireDuFichier(octets('demandes-essai.xlsx'), { source: { format: 'xlsx', sheet: 'Demandes' } });
    const ib = inventaireDuFichier(octets('demandes-erreurs.xlsx'), { source: { format: 'xlsx', sheet: 'Demandes' } });
    const attendues = comparerInventaires(ia, ib);
    assert.ok(attendues.length, 'les deux fichiers d\'essai diffèrent par leur inventaire');
    assert.equal(c.resume, `Remplacement du fichier d'import d'essai « demandes-essai.xlsx » du module « fournitures » : ${attendues.join(' ; ')}.`);
  });
});

describe('inventaire d\'un fichier d\'import', () => {
  const octets = (nom) => readFileSync(join(EPREUVE, `modules/${M}/imports/${nom}`));

  test('CSV : encodage et séparateur devinés pour l\'affichage, type, vides, valeurs distinctes', () => {
    const i = inventaireDuFichier(octets('categories.csv'));
    assert.equal(i.format, 'csv');
    assert.equal(i.encodage, 'windows-1252');
    assert.equal(i.separateur, ';');
    assert.equal(i.devine, true);
    const [f] = i.feuilles;
    assert.equal(f.lignes, 3);
    assert.deepEqual(f.colonnes.map((c) => c.entete), ['Code', 'Libellé', 'Ancienne note']);
    assert.deepEqual(f.colonnes[0], { entete: 'Code', type: 'texte', vides: 0, distinctes: ['BUR', 'MOB', 'PAP'] });
    assert.equal(f.colonnes[2].vides, 1);
  });

  test('classeur : chaque feuille de calcul, types devinés (date, nombre, oui/non)', () => {
    const i = inventaireDuFichier(octets('demandes-essai.xlsx'), { source: { format: 'xlsx', sheet: 'Demandes' } });
    assert.deepEqual(i.feuilles.map((f) => f.nom), ['Demandes', 'Lignes']);
    const par = Object.fromEntries(i.feuilles[0].colonnes.map((c) => [c.entete, c]));
    assert.equal(par['Date du besoin'].type, 'date');
    assert.equal(par['Montant estimé'].type, 'nombre');
    assert.equal(par.Urgent.type, 'booleen');
    assert.deepEqual(par.Urgent.distinctes, ['Non', 'Oui']);
  });

  test('au-delà de vingt valeurs distinctes, aucune n\'est listée', () => {
    const texte = ['Code', ...Array.from({ length: 25 }, (_, n) => `C${n}`)].join('\n');
    const [f] = inventaireDuFichier(Buffer.from(texte)).feuilles;
    assert.deepEqual(f.colonnes[0], { entete: 'Code', type: 'texte', vides: 0, distinctes: null, plusDeVingt: true });
  });

  test('fichier illisible : l\'erreur du lecteur, sans exception', () => {
    const i = inventaireDuFichier(Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]));
    assert.equal(i.format, 'xlsx');
    assert.equal(i.erreur.code, 'fichier-illisible');
  });
});

describe('opérations de la reprise : l\'assistant', () => {
  test('deposerFichierDImport est réservé à l\'analyste ; les autres opérations lui sont ouvertes', () => {
    assert.throws(() => verifierPourAssistant({ operations: [{ op: 'deposerFichierDImport', module: M, depot: 'a', nom: 'x.csv' }] }, reprise), (e) => e.code === 'reserve-a-l-analyste');
    verifierPourAssistant({ operations: [{ op: 'lierColonne', module: M, reprise: R, colonne: 'Observations', membre: 'motifRefus' }] }, reprise);
  });

  test('projet_fichiers : l\'inventaire d\'un fichier d\'import, lu avec la source de la reprise qui le joue, jamais ses octets', async () => {
    const { creerOutils, executerOutil } = await import('../src/assistant/outils-mcp.js');
    const { ouvrirSession } = await import('../src/assistant/outils.js');
    const r = await executerOutil(creerOutils(ouvrirSession(EPREUVE, { catalogue: CATALOGUE })), 'projet_fichiers');
    const lu = JSON.parse(r.texte);
    const csv = lu.ressources.find((x) => x.chemin === `modules/${M}/imports/categories.csv`);
    assert.equal(csv.sorte, 'fichier-d-import');
    assert.equal(csv.inventaire.encodage, 'windows-1252');
    assert.equal(csv.inventaire.devine, false, 'la source de la reprise « categories »');
    assert.deepEqual(csv.inventaire.reprises, ['categories']);
    assert.deepEqual(csv.inventaire.feuilles[0].colonnes.map((c) => c.entete), ['Code', 'Libellé', 'Ancienne note']);
    const xlsx = lu.ressources.find((x) => x.chemin === `modules/${M}/imports/demandes-essai.xlsx`);
    assert.deepEqual(xlsx.inventaire.feuilles.map((f) => f.nom), ['Demandes', 'Lignes']);
    assert.ok(!/octets|base64|PK\\u0003|"data"/.test(r.texte), 'jamais les octets');
  });

  test('un fichier d\'import que seuls des scénarios tenus à l\'écart jouent est masqué', async () => {
    const { ressourcesPourAssistant } = await import('../src/assistant/outils.js');
    const espace = preparer(reprise, []);
    const rel = `modules/${M}/imports/demandes-cachees.xlsx`;
    espace.ressources.set(rel, entreeDeRessource(readFileSync(join(EPREUVE, `modules/${M}/imports/demandes-essai.xlsx`))));
    const chemins = (e) => ressourcesPourAssistant(e).map((x) => x.chemin);
    assert.ok(chemins(espace).includes(rel), 'que rien ne cite : montré');
    // Le scénario tenu à l'écart le joue (étape import, file par son seul nom) : masqué.
    const doc = lire(espace, SCENARIOS);
    const tenu = doc.scenarios.find((x) => x.holdout);
    assert.ok(tenu, 'l\'épreuve a un scénario tenu à l\'écart');
    tenu.steps.push({ as: tenu.steps.find((e) => e.as)?.as ?? 'reprise', import: R, file: 'demandes-cachees.xlsx', apply: false });
    assert.ok(!chemins(espace).includes(rel));
    // Un scénario ordinaire le joue aussi : montré.
    const ordinaire = doc.scenarios.find((x) => !x.holdout && (x.steps ?? []).some((e) => e.import === R));
    ordinaire.steps.push({ ...ordinaire.steps.find((e) => e.import === R), file: 'demandes-cachees.xlsx' });
    assert.ok(chemins(espace).includes(rel));
  });

  test('liens de capacité : les lignes de la reprise sont rattachées à l\'activation de « import »', async () => {
    const sans = clonerEspace(reprise);
    delete lire(sans, 'app.json').activations.import;
    const operations = [
      { op: 'activerCapacite', capacite: 'import', pourquoi: 'reprise' },
      { op: 'fixerValeur', module: M, reprise: R, membre: 'origine', valeur: 'SAISIE', pourquoi: 'p' },
      { op: 'retirerAutorisationDeReprise', module: M, role: 'repreneur', reprise: 'categories', pourquoi: 'p' },
      { op: 'autoriserReprise', module: M, role: 'repreneur', reprise: 'categories', pourquoi: 'p' },
    ];
    const p = await preparerProposition(sans, { demande: 'reprise', perimetre: [{ application: true }, { module: M }, { module: M, role: 'repreneur' }], operations });
    // Retirer une autorisation passe sans la capacité, mais la rubrique imports qu'elle touche est un usage de
    // « import » (capacite-non-activee sans elle) : la ligne est rattachée à l'activation, comme celles qui écrivent.
    assert.deepEqual(p.liens.map((l) => [l.activation, l.capacite, l.lignes]), [[0, 'import', [1, 2, 3]]]);
    appliquerOperations(sans, [operations[2]]);
  });
});

describe('renommer une reprise', () => {
  test('la clé, la rubrique des rôles, les étapes import des scénarios et realizedBy suivent', () => {
    const depart = preparer(reprise, []);
    depart.fichiers.set('requirements.json', {
      $schema: 'https://fabrique.local/schemas/requirements/v1.json',
      requirements: [{ id: 'E1', text: 'Reprendre l\'ancien registre.', realizedBy: [`${M}:imports.${R}`] }],
    });
    const { espace } = appliquerOperations(depart, [{ op: 'renommer', genre: 'reprise', module: M, ancien: R, nouveau: 'demandes-anciennes' }]);
    assert.ok(lire(espace, IMPORTS).imports['demandes-anciennes'] && !lire(espace, IMPORTS).imports[R]);
    assert.ok(lire(espace, ROLES).roles.repreneur.imports.includes('demandes-anciennes'));
    const etapes = lire(espace, SCENARIOS).scenarios.flatMap((s) => s.steps ?? []).filter((e) => e.import !== undefined);
    assert.ok(etapes.length && etapes.every((e) => e.import !== R), 'plus aucune étape ne joue l\'ancien nom');
    assert.deepEqual(lire(espace, 'requirements.json').requirements[0].realizedBy, [`${M}:imports.demandes-anciennes`]);
  });

  test('refus : reprise inconnue, nom invalide, nom pris', () => {
    refus(reprise, { op: 'renommer', genre: 'reprise', module: M, ancien: 'inconnue', nouveau: 'x' }, 'reprise-inconnue');
    refus(reprise, { op: 'renommer', genre: 'reprise', module: M, ancien: R, nouveau: 'Demandes' }, 'parametres-invalides');
    refus(reprise, { op: 'renommer', genre: 'reprise', module: M, ancien: R, nouveau: 'categories' }, 'reprise-existante');
  });

  test('par l\'assistant et la saisie : le genre reprise est admis par le schéma et par verifierEntree', () => {
    const renommer = schemaOperations().oneOf.find((x) => x.properties?.op?.const === 'renommer');
    assert.ok(renommer.properties.genre.enum.includes('reprise'));
    verifierEntree({ operations: [{ op: 'renommer', module: M, genre: 'reprise', ancien: R, nouveau: 'demandes-anciennes', pourquoi: 'p' }] });
    assert.deepEqual(cibleDe({ op: 'renommer', module: M, genre: 'reprise', ancien: R, nouveau: 'x' }), { module: M, fichier: 'imports.json' });
  });

  test('résumé du renommage : la reprise par son libellé et sa clé, bloc « reprises », sans anomalie', async () => {
    const p = await proposer(reprise, [{ op: 'renommer', genre: 'reprise', module: M, ancien: R, nouveau: 'demandes-anciennes' }]);
    assert.deepEqual(p.introduites, []);
    assert.equal(p.changements.length, 1);
    assert.equal(p.changements[0].bloc, 'reprises');
    assert.match(p.changements[0].resume, /^Renommage de la reprise « Demandes de l'ancien registre » \(demandes\) en « demandes-anciennes » \(\d+ références mises à jour\)\.$/);
  });

  test('trace des renommages : le renommage d\'une reprise accepté entre dans la trace des migrations', async () => {
    const { ouvrirSession } = await import('../src/assistant/outils.js');
    const { renommagesDuProjet, lireRenommages } = await import('../src/fabrication/renommages.js');
    const { writeFileSync } = await import('node:fs');
    const dossier = mkdtempSync(join(tmpdir(), 'defar-renommer-reprise-'));
    try {
      cpSync(EPREUVE, dossier, { recursive: true, filter: (x) => !/[\\/]\.defar($|[\\/])/.test(x) });
      const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
      const p = await session.proposer({ demande: 'Nom plus clair', perimetre: [{ application: true }, { module: M }], operations: [{ op: 'renommer', genre: 'reprise', module: M, ancien: R, nouveau: 'demandes-anciennes', pourquoi: 'demande' }] });
      assert.equal(p.valide, true, JSON.stringify(p.introduites ?? p));
      await session.accepter(p.id);
      const { renommages } = renommagesDuProjet(dossier);
      assert.deepEqual(renommages.map(({ date, ...r }) => r), [{ genre: 'reprise', module: M, ancien: R, nouveau: 'demandes-anciennes', source: `proposition ${p.id}, ligne 1` }]);
      const fichier = join(dossier, 'trace.json');
      writeFileSync(fichier, JSON.stringify({ format: 'defar-renommages/1', renommages }));
      assert.equal(lireRenommages(fichier).renommages[0].genre, 'reprise');
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });

  test('« où est utilisé » : la rubrique des rôles et les scénarios citent la reprise', async () => {
    const { indexDesUtilisations } = await import('../src/utilisations.js');
    const index = indexDesUtilisations(reprise);
    const sortes = new Set(index.pour({ sorte: 'reprise', module: M, nom: R }).map((u) => u.source.sorte));
    for (const s of ['role', 'scenario']) assert.ok(sortes.has(s), `${s} : ${[...sortes].join(', ')}`);
  });
});
