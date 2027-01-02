// Opérations typées des documents (docs/conception-documents.md, section 11 et étape 7 de la section 12) : pour
// chacune des vingt opérations, un cas valide avec son résumé, chaque refus codé, la capacité « documents » exigée,
// les dépôts mis en place par placerDepot (jamais d'octets dans une opération), l'approbation réservée à l'analyste
// (opérations génériques refusées sur signoffs.json, assistant refusé) et la suppression d'un document en cascade.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition, NOMS_OPERATIONS } from '../src/edition.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { schemaOperations, operationDeSaisie, verifierEntree, preparerProposition } from '../src/assistant/outils.js';
import { masquerTenusAEcart, sansCellesDeLAnalyste, verifierPourAssistant } from '../src/assistant/scenarios.js';
import { deposer } from '../src/depots.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EPREUVE = join(racine, 'examples/epreuve-documents');
const documents = ouvrirEspace(EPREUVE, { catalogue: CATALOGUE });
const salles = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const M = 'materiel';
const F = 'demander-sortie';
const D = 'bon-de-sortie';
const DOCS = `modules/${M}/documents.json`;
const ROLES = `modules/${M}/roles.json`;
const WORKFLOW = `modules/${M}/features/${F}/workflow.json`;
const DOMAINE = `modules/${M}/domain.json`;
const lire = (espace, fichier) => espace.fichiers.get(fichier);

/** Les vingt opérations de l'étape 7. */
const OPERATIONS_DOCUMENTS = [
  'nommerEtape',
  'ajouterDocument', 'modifierDocument', 'supprimerDocument',
  'lierChampDeDocument', 'delierChampDeDocument', 'laisserChampVide',
  'produireALaCloture', 'retirerProductionALaCloture',
  'autoriserDocument', 'retirerAutorisationDeDocument',
  'reserverAuRendu', 'leverReserveAuRendu',
  'deposerGabarit', 'deposerLogo', 'deposerPolice', 'deposerFichierDEssai', 'retirerRessource',
  'modifierSystemeDeDesign',
  'approuverDocument',
];

const preparer = (espace, operations) => appliquerOperations(espace, operations).espace;

/** Propose : aucune erreur nouvelle (les avertissements du gabarit libre sont admis) ; rend les résumés. */
async function valide(espace, operations, { avertissements = false } = {}) {
  const p = await proposer(espace, operations);
  const erreurs = p.introduites.filter((a) => avertissements ? a.gravite === 'erreur' : true);
  assert.deepEqual(erreurs, [], formaterAnomalies(erreurs));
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

const ajoutEtape = { op: 'ajouterEtapeApprobation', module: M, fonctionnalite: F, circuit: 'visas', etape: { label: 'Visa du contrôle', approver: { role: 'controleur' } } };
const approbation = {
  op: 'approuverDocument', document: `${M}:${D}`, scenario: `${M}:apercu-du-brouillon`, enregistrement: 'sortie', persona: 'awa',
  valeurs: { reference: 'S-0001' }, empreintes: { template: 'a'.repeat(64), element: 'b'.repeat(64), font: null }, par: 'Analyste fictif', instant: '2026-12-15T10:00:00Z',
};

describe('opérations des documents : la liste', () => {
  test('les vingt opérations sont des opérations du noyau, avec un schéma pour l\'assistant', () => {
    assert.equal(new Set(OPERATIONS_DOCUMENTS).size, 20);
    const schemas = JSON.stringify(schemaOperations());
    for (const op of OPERATIONS_DOCUMENTS) {
      assert.ok(NOMS_OPERATIONS.includes(op), op);
      assert.ok(schemas.includes(`"${op}"`), `schéma de ${op}`);
    }
  });
});

describe('opérations des documents : cas valides et résumés', () => {
  test('nommerEtape : nomme une étape que rien ne cite, puis retire le nom', async () => {
    const depart = preparer(documents, [ajoutEtape]);
    const { resumes, espace } = await valide(depart, [{ op: 'nommerEtape', module: M, fonctionnalite: F, circuit: 'visas', position: 2, libelle: 'Visa du contrôle', nom: 'controle' }]);
    assert.deepEqual(resumes, ['Étape « Visa du contrôle » du circuit d\'approbation « Visas de la sortie » : nom cité par les documents « controle » ajouté.']);
    // name juste avant label, comme à la main.
    assert.deepEqual(Object.keys(lire(espace, WORKFLOW).approvals.visas.steps[2]).slice(0, 2), ['name', 'label']);
    const retire = await valide(espace, [{ op: 'nommerEtape', module: M, fonctionnalite: F, circuit: 'visas', position: 2, libelle: 'Visa du contrôle', nom: null }]);
    assert.equal(lire(retire.espace, WORKFLOW).approvals.visas.steps[2].name, undefined);
  });

  test('ajouterDocument, lierChampDeDocument, laisserChampVide : un document neuf sur le gabarit déposé', async () => {
    const { resumes, espace } = await valide(documents, [
      { op: 'ajouterDocument', module: M, document: 'fiche-sortie', label: 'Fiche de sortie', entite: 'DemandeSortie', gabarit: 'templates/bon-de-sortie.pdf' },
      { op: 'lierChampDeDocument', module: M, document: 'fiche-sortie', champ: 'reference', source: { value: 'reference' } },
      { op: 'laisserChampVide', module: M, document: 'fiche-sortie', champ: 'motif' },
    ], { avertissements: true });
    assert.deepEqual(resumes, ['Ajout du document « Fiche de sortie » sur « Demande de sortie », gabarit « templates/bon-de-sortie.pdf », 1 champ lié, 1 champ laissé vide.']);
    assert.deepEqual(lire(espace, DOCS).documents['fiche-sortie'], { label: 'Fiche de sortie', entity: 'DemandeSortie', template: 'templates/bon-de-sortie.pdf', fields: { reference: { value: 'reference' } }, blank: ['motif'] });
  });

  test('ajouterDocument crée documents.json quand le module n\'en a pas', async () => {
    const sans = preparer(documents, []);
    sans.fichiers.delete(DOCS);
    for (const r of Object.values(lire(sans, ROLES).roles)) delete r.documents;
    const w = lire(sans, WORKFLOW);
    for (const t of w.transitions) delete t.onComplete;
    for (const f of sans.fichiers.keys()) if (f.endsWith('/scenarios.json')) sans.fichiers.delete(f);
    const { espace } = appliquerOperations(sans, [{ op: 'ajouterDocument', module: M, document: 'fiche', label: 'Fiche', entite: 'DemandeSortie', gabarit: 'templates/bon-de-sortie.pdf', specimens: 'Specimen.image' }]);
    assert.equal(lire(espace, DOCS).$schema, 'https://fabrique.local/schemas/documents/v1.json');
    assert.equal(lire(espace, DOCS).documents.fiche.specimens, 'Specimen.image');
  });

  test('modifierDocument : libellé et description', async () => {
    const { resumes } = await valide(documents, [{ op: 'modifierDocument', module: M, document: D, changements: { label: 'Bon de sortie', description: null } }]);
    assert.deepEqual(resumes, ['Le document « Bon de sortie de matériel » s\'appelle désormais « Bon de sortie ».', 'Document « Bon de sortie » : description retirée.']);
  });

  test('lierChampDeDocument sur un champ déjà lié : la source change ; un champ vide lié quitte blank', async () => {
    const { resumes, espace } = await valide(documents, [
      { op: 'lierChampDeDocument', module: M, document: D, champ: 'motif', source: { value: 'equipement.libelle' } },
      { op: 'lierChampDeDocument', module: M, document: D, champ: 'cadre_reserve_magasin', source: { status: true } },
    ]);
    // Mêmes phrases que la fiche du document (src/phrases-documents.js) : libellés, jamais les noms techniques.
    assert.ok(resumes.includes('Document « Bon de sortie de matériel » : le champ « motif » montre désormais la valeur « Équipement › Libellé » (au lieu de la valeur « Motif »).'), resumes.join('\n'));
    assert.ok(resumes.includes('Document « Bon de sortie de matériel » : le champ « cadre_reserve_magasin » montre la mention « Document définitif » ou « Document non définitif ».'), resumes.join('\n'));
    assert.equal(lire(espace, DOCS).documents[D].blank, undefined);
  });

  test('lierChampDeDocument à une étape ou à une transition : l\'étape et son circuit, la transition, par leurs libellés', async () => {
    const { resumes } = await valide(documents, [
      { op: 'lierChampDeDocument', module: M, document: D, champ: 'cadre_reserve_magasin', source: { step: 'visas.chef', show: 'by' } },
      { op: 'lierChampDeDocument', module: M, document: D, champ: 'motif', source: { transition: 'soumettre', show: 'at' } },
    ], { avertissements: true });
    assert.ok(resumes.includes('Document « Bon de sortie de matériel » : le champ « cadre_reserve_magasin » montre le nom de la personne qui a décidé l\'étape « Visa du chef de service » (circuit « Visas de la sortie »).'), resumes.join('\n'));
    assert.ok(resumes.includes('Document « Bon de sortie de matériel » : le champ « motif » montre désormais la date de la transition « Soumettre » (au lieu de la valeur « Motif »).'), resumes.join('\n'));
  });

  test('delierChampDeDocument et laisserChampVide : le champ part, ou devient vide', async () => {
    // Les scénarios citent tous les champs du bon : on les écarte, ils gardent sinon le champ délié (reference-inconnue).
    const depart = preparer(documents, []);
    for (const f of [...depart.fichiers.keys()]) if (f.endsWith('/scenarios.json')) depart.fichiers.delete(f);
    const p = await proposer(depart, [{ op: 'delierChampDeDocument', module: M, document: D, champ: 'code' }]);
    assert.deepEqual(p.changements.map((c) => c.resume), ['Document « Bon de sortie de matériel » : le champ « code » n\'est plus lié.']);
    // Le gabarit porte toujours le champ : avertissement « champ-de-gabarit-libre », jamais une erreur.
    assert.deepEqual(p.introduites.map((a) => a.code), ['champ-de-gabarit-libre']);
    const vide = await proposer(documents, [{ op: 'laisserChampVide', module: M, document: D, champ: 'code' }]);
    assert.deepEqual(vide.changements.map((c) => c.resume), ['Document « Bon de sortie de matériel » : le champ « code » est laissé vide.']);
  });

  test('produireALaCloture et retirerProductionALaCloture', async () => {
    const sans = await valide(documents, [{ op: 'retirerProductionALaCloture', module: M, fonctionnalite: F, transition: 'valider', document: D }]);
    assert.deepEqual(sans.resumes, ['La transition « Valider » ne déclenche plus la production figée du document « Bon de sortie de matériel », jointe à « Bon de sortie ».']);
    assert.equal(lire(sans.espace, WORKFLOW).transitions.find((t) => t.id === 'valider').onComplete, undefined);
    const remis = await valide(sans.espace, [{ op: 'produireALaCloture', module: M, fonctionnalite: F, transition: 'valider', document: D, attribut: 'bonSigne' }]);
    assert.deepEqual(remis.resumes, ['La transition « Valider » déclenche désormais la production figée du document « Bon de sortie de matériel », jointe à « Bon de sortie ».']);
  });

  test('autoriserDocument et retirerAutorisationDeDocument', async () => {
    const { resumes, espace } = await valide(documents, [{ op: 'autoriserDocument', module: M, role: 'controleur', document: D }]);
    assert.deepEqual(resumes, ['Le rôle « Contrôleur » obtient désormais le document « Bon de sortie de matériel » à la demande.']);
    assert.deepEqual(lire(espace, ROLES).roles.controleur.documents, [D]);
    const retrait = await valide(documents, [{ op: 'retirerAutorisationDeDocument', module: M, role: 'chef', document: D }]);
    assert.deepEqual(retrait.resumes, ['Le rôle « Chef de service » n\'obtient plus le document « Bon de sortie de matériel » à la demande.']);
    assert.equal(lire(retrait.espace, ROLES).roles.chef.documents, undefined);
  });

  test('reserverAuRendu et leverReserveAuRendu : un attribut image devient un spécimen, puis ne l\'est plus', async () => {
    // Le registre du bon doit d'abord changer : on retire le registre, puis on lève et on réserve à nouveau.
    const depart = preparer(documents, [{ op: 'modifierDocument', module: M, document: D, changements: { specimens: null } }]);
    const leve = await proposer(depart, [{ op: 'leverReserveAuRendu', module: M, entite: 'Specimen', attribut: 'image' }]);
    assert.deepEqual(leve.changements.map((c) => c.resume), ['Modification de l\'attribut « Spécimen » de « Spécimen de signature » : n\'est plus réservé au rendu des documents.']);
    assert.equal(lire(leve.espace, DOMAINE).entities.Specimen.attributes.image.renderOnly, undefined);
    const remis = await proposer(leve.espace, [{ op: 'reserverAuRendu', module: M, entite: 'Specimen', attribut: 'image', titulaire: 'titulaire' }]);
    assert.deepEqual(remis.changements.map((c) => c.resume), ['Modification de l\'attribut « Spécimen » de « Spécimen de signature » : devient un spécimen de signature, réservé au rendu des documents (titulaire : « titulaire »).']);
    assert.deepEqual(lire(remis.espace, DOMAINE).entities.Specimen.attributes.image.renderOnly, { holder: 'titulaire' });
  });

  test('modifierSystemeDeDesign : couleurs, une à une ; null retire', async () => {
    const { resumes, espace } = await valide(documents, [{ op: 'modifierSystemeDeDesign', changements: { primaryColor: '#0B3D6E', secondaryColor: '#C8A24A' } }]);
    assert.deepEqual(resumes, ['Modification du manifeste du projet : couleur principale du thème : « #7A3E12 » → « #0B3D6E » ; couleur secondaire du thème : « #C8A24A ».']);
    const retrait = await valide(espace, [{ op: 'modifierSystemeDeDesign', changements: { secondaryColor: null } }]);
    assert.deepEqual(retrait.resumes, ['Modification du manifeste du projet : couleur secondaire du thème retirée.']);
  });

  test('modifierSystemeDeDesign : logo: null et font: null retirent la citation ; le fichier reste, orphelin, jusqu\'à retirerRessource', async () => {
    const sansLogo = await proposer(documents, [{ op: 'modifierSystemeDeDesign', changements: { logo: null } }]);
    assert.deepEqual(sansLogo.changements.map((c) => c.resume), ['Modification du manifeste du projet : logo du thème retiré.']);
    assert.equal(lire(sansLogo.espace, 'app.json').designSystem.logo, undefined);
    assert.ok(sansLogo.espace.ressources.has('assets/logo.png'));
    assert.deepEqual(sansLogo.introduites.map((a) => [a.gravite, a.code, a.fichier]), [['avertissement', 'ressource-orpheline', 'assets/logo.png']]);
    // Puis la police : retour à la police par défaut ; et les deux fichiers retirés, sans anomalie.
    const { resumes, espace } = await valide(sansLogo.espace, [
      { op: 'modifierSystemeDeDesign', changements: { font: null } },
      { op: 'retirerRessource', chemin: 'assets/logo.png' },
      { op: 'retirerRessource', chemin: 'assets/polices/texte.ttf' },
    ]);
    assert.ok(resumes.includes('Modification du manifeste du projet : police du thème retirée.'), resumes.join('\n'));
    assert.ok(resumes.some((r) => /^Retrait du logo « logo\.png »/.test(r)), resumes.join('\n'));
    assert.equal(lire(espace, 'app.json').designSystem.font, undefined);
    assert.ok(!espace.ressources.has('assets/logo.png') && !espace.ressources.has('assets/polices/texte.ttf'));
  });

  test('approuverDocument : écrit signoffs.json, dit en clair', async () => {
    const sans = preparer(documents, []);
    sans.fichiers.delete('signoffs.json');
    const { resumes, espace } = await valide(sans, [approbation]);
    assert.deepEqual(resumes, ['Approbation du rendu du document « Bon de sortie de matériel » par Analyste fictif, sur le rendu de « sortie » à la fin du scénario « materiel:apercu-du-brouillon », pour « awa ».']);
    assert.deepEqual(lire(espace, 'signoffs.json'), {
      $schema: 'https://fabrique.local/schemas/signoffs/v1.json',
      documents: { [`${M}:${D}`]: { scenario: `${M}:apercu-du-brouillon`, record: 'sortie', persona: 'awa', template: 'a'.repeat(64), element: 'b'.repeat(64), font: null, values: { reference: 'S-0001' }, by: 'Analyste fictif', at: '2026-12-15T10:00:00Z' } },
    });
    // Une seconde approbation remplace la première.
    const nouvelle = await valide(documents, [approbation]);
    assert.deepEqual(nouvelle.resumes, ['Nouvelle approbation du rendu du document « Bon de sortie de matériel » par Analyste fictif, sur le rendu de « sortie » à la fin du scénario « materiel:apercu-du-brouillon », pour « awa ».']);
  });

  test('supprimerDocument : autorisations et approbation partent avec lui', async () => {
    // Le bon est produit et cité par des scénarios : on retire d'abord ces usages.
    const depart = preparer(documents, [{ op: 'retirerProductionALaCloture', module: M, fonctionnalite: F, transition: 'valider', document: D }, approbation]);
    for (const f of [...depart.fichiers.keys()]) if (f.endsWith('/scenarios.json')) depart.fichiers.delete(f);
    const { espace, changements } = appliquerOperations(depart, [{ op: 'supprimerDocument', module: M, document: D }]);
    assert.equal(espace.fichiers.has(DOCS), false);
    assert.equal(espace.fichiers.has('signoffs.json'), false);
    for (const r of Object.values(lire(espace, ROLES).roles)) assert.equal(r.documents, undefined);
    assert.ok(changements === undefined || Array.isArray(changements));
    const p = await proposer(depart, [{ op: 'supprimerDocument', module: M, document: D }]);
    const resumes = p.changements.map((c) => c.resume);
    assert.ok(resumes.includes('Suppression du document « Bon de sortie de matériel ».') || resumes.some((r) => /Suppression du document/.test(r)), resumes.join('\n'));
    assert.ok(resumes.some((r) => /Le rôle « Demandeur » n'obtient plus le document/.test(r)), resumes.join('\n'));
    assert.ok(resumes.some((r) => /n'est plus approuvé/.test(r)), resumes.join('\n'));
  });
});

describe('opérations des documents : refus codés', () => {
  test('capacité « documents » exigée', () => {
    refus(salles, { op: 'ajouterDocument', module: 'reservations', document: 'fiche', label: 'Fiche', entite: 'Salle', gabarit: 'templates/fiche.pdf' }, 'capacite-non-activee');
    refus(salles, { op: 'reserverAuRendu', module: 'reservations', entite: 'Salle', attribut: 'photo', titulaire: 'x' }, 'capacite-non-activee');
    refus(salles, { op: 'deposerGabarit', module: 'reservations', depot: 'a'.repeat(64), nom: 'fiche.pdf' }, 'capacite-non-activee');
  });

  test('nommerEtape', () => {
    const avecEtape = preparer(documents, [ajoutEtape]);
    const nommer = { op: 'nommerEtape', module: M, fonctionnalite: F, circuit: 'visas', position: 2, libelle: 'Visa du contrôle' };
    refus(avecEtape, { ...nommer, nom: 'Contrôle' }, 'parametres-invalides');
    refus(avecEtape, { ...nommer, nom: 'chef' }, 'etape-en-double');
    refus(avecEtape, { ...nommer, nom: null }, 'parametres-invalides', /n'a pas de nom/);
    refus(avecEtape, { ...nommer, libelle: 'Autre libellé', nom: 'controle' }, 'position-perimee');
    // Un nom existant ne change pas, cité ou non : les étapes ne se renomment pas avant le chantier 8 (l'historique
    // garde le nom écrit au moment de l'acte, la source « step » d'un document le retrouve par égalité).
    refus(documents, { ...nommer, position: 0, libelle: 'Visa du chef de service', nom: 'chef-service' }, 'etape-nommee', /chantier 8/);
    const nommee = preparer(avecEtape, [{ ...nommer, nom: 'controle' }]);
    refus(nommee, { ...nommer, nom: 'controle-2' }, 'etape-nommee');
    // Un nom cité par un document ne se retire pas ; un nom que rien ne cite, si (cas valide plus haut).
    refus(documents, { ...nommer, position: 0, libelle: 'Visa du chef de service', nom: null }, 'etape-citee');
  });

  test('ajouterDocument et modifierDocument', () => {
    const ajout = { op: 'ajouterDocument', module: M, document: 'fiche', label: 'Fiche', entite: 'DemandeSortie', gabarit: 'templates/bon-de-sortie.pdf' };
    refus(documents, { ...ajout, document: D }, 'document-existant');
    refus(documents, { ...ajout, document: 'Fiche' }, 'parametres-invalides');
    refus(documents, { ...ajout, label: ' ' }, 'parametres-invalides');
    refus(documents, { ...ajout, gabarit: 'bon.pdf' }, 'parametres-invalides');
    refus(documents, { ...ajout, gabarit: 'templates/absent.pdf' }, 'gabarit-introuvable');
    refus(documents, { ...ajout, entite: 'Inconnue' }, 'entite-inconnue');
    refus(documents, { ...ajout, specimens: 'Specimen.titulaire' }, 'membre-inconnu');
    refus(documents, { ...ajout, specimens: 'Equipement.libelle' }, 'attribut-incompatible');
    refus(documents, { ...ajout, specimens: 'image' }, 'parametres-invalides');
    const modif = { op: 'modifierDocument', module: M, document: D };
    refus(documents, { ...modif, document: 'absent' }, 'document-inconnu');
    refus(documents, { ...modif, changements: { entity: 'Equipement' } }, 'propriete-reservee');
    refus(documents, { ...modif, changements: { fields: {} } }, 'propriete-reservee');
    refus(documents, { ...modif, changements: { template: null } }, 'parametres-invalides');
    refus(documents, { ...modif, changements: { label: null } }, 'parametres-invalides');
    refus(documents, { ...modif, changements: { template: 'templates/absent.pdf' } }, 'gabarit-introuvable');
  });

  test('supprimerDocument : refusé tant qu\'il est produit, cité par un scénario ou par le besoin', () => {
    refus(documents, { op: 'supprimerDocument', module: M, document: D }, 'document-utilise', /transition « valider »/);
    // Sans production : encore cité par les constats des scénarios.
    const sansProduction = preparer(documents, [{ op: 'retirerProductionALaCloture', module: M, fonctionnalite: F, transition: 'valider', document: D }]);
    refus(sansProduction, { op: 'supprimerDocument', module: M, document: D }, 'document-utilise', /scénario « apercu-du-brouillon »/);
    // Sans scénario : encore cité par une exigence du besoin.
    const parLeBesoin = preparer(sansProduction, []);
    for (const f of [...parLeBesoin.fichiers.keys()]) if (f.endsWith('/scenarios.json')) parLeBesoin.fichiers.delete(f);
    parLeBesoin.fichiers.set('requirements.json', {
      $schema: 'https://fabrique.local/schemas/requirements/v1.json',
      requirements: [{ id: 'E1', text: 'Le magasin remet un bon de sortie.', realizedBy: [`${M}:documents.${D}`] }],
    });
    refus(parLeBesoin, { op: 'supprimerDocument', module: M, document: D }, 'document-utilise', /exigence E1/);
    refus(documents, { op: 'supprimerDocument', module: M, document: 'absent' }, 'document-inconnu');
    refus(salles, { op: 'supprimerDocument', module: 'reservations', document: 'fiche' }, 'document-inconnu');
  });

  test('champs : source fermée, champ non lié, déjà vide', () => {
    const lier = { op: 'lierChampDeDocument', module: M, document: D, champ: 'motif' };
    for (const source of [{ value: 'Motif' }, { step: 'visas', show: 'by' }, { transition: 'soumettre', show: 'outcome' }, { status: false }, { value: 'motif', options: {} }, { expr: { var: 'motif' } }, 'motif']) {
      refus(documents, { ...lier, source }, 'parametres-invalides');
    }
    refus(documents, { ...lier, champ: '', source: { value: 'motif' } }, 'parametres-invalides');
    refus(documents, { op: 'delierChampDeDocument', module: M, document: D, champ: 'cadre_reserve_magasin' }, 'champ-non-lie');
    refus(documents, { op: 'laisserChampVide', module: M, document: D, champ: 'cadre_reserve_magasin' }, 'deja-vide');
  });

  test('lignes répétées : composition seule, colonnes liées depuis la ligne, retrait', async () => {
    const L = { module: M, document: D, prefixe: 'complements' };
    refus(documents, { op: 'repeterLignes', ...L, relation: 'absente', rangees: 10 }, 'relation-inconnue');
    refus(documents, { op: 'repeterLignes', ...L, relation: 'equipement', rangees: 10 }, 'relation-incompatible', /n'est pas une composition/);
    refus(documents, { op: 'repeterLignes', ...L, relation: 'complements', rangees: 0 }, 'parametres-invalides');
    refus(documents, { op: 'lierColonneDeLignes', ...L, prefixe: 'autres', colonne: 'quantite', source: { value: 'quantite' } }, 'lignes-inconnues');
    refus(documents, { op: 'lierColonneDeLignes', ...L, colonne: 'absente', source: null }, 'champ-non-lie');
    refus(documents, { op: 'lierColonneDeLignes', ...L, colonne: 'quantite', source: { status: true } }, 'parametres-invalides', /valeur de la ligne/);
    refus(documents, { op: 'retirerLignesRepetees', ...L, prefixe: 'autres' }, 'lignes-inconnues');
    refus(documents, { op: 'modifierDocument', module: M, document: D, changements: { rows: null } }, 'propriete-reservee', /repeterLignes/);
    const sans = preparer(documents, [{ op: 'retirerLignesRepetees', ...L }]);
    assert.equal(lire(sans, DOCS).documents[D].rows, undefined);
    const operations = [
      { op: 'repeterLignes', ...L, relation: 'complements', rangees: 10 },
      ...['equipement', 'quantite', 'fragile'].map((colonne) => ({ op: 'lierColonneDeLignes', ...L, colonne, source: { value: colonne === 'equipement' ? 'equipement.libelle' : colonne } })),
    ];
    const p = await valide(sans, operations);
    assert.deepEqual(lire(p.espace ?? preparer(sans, operations), DOCS).documents[D].rows, lire(documents, DOCS).documents[D].rows, 'les mêmes lignes répétées que le projet');
    assert.match(p.resumes.join('\n'), /Équipements complémentaires/);
    // Même composition, plus de rangées : les colonnes restent.
    const relu = lire(preparer(documents, [{ op: 'repeterLignes', ...L, relation: 'complements', rangees: 12 }]), DOCS).documents[D].rows.complements;
    assert.deepEqual([relu.count, Object.keys(relu.fields)], [12, ['equipement', 'quantite', 'fragile']]);
    const delie = lire(preparer(documents, [{ op: 'lierColonneDeLignes', ...L, colonne: 'fragile', source: null }]), DOCS).documents[D].rows.complements;
    assert.deepEqual(Object.keys(delie.fields), ['equipement', 'quantite']);
    verifierEntree({ operations: operations.map((o) => ({ ...o, pourquoi: 'p' })) });
  });

  test('production à la clôture', () => {
    const produire = { op: 'produireALaCloture', module: M, fonctionnalite: F, transition: 'valider', document: D, attribut: 'bonSigne' };
    refus(documents, produire, 'deja-produit');
    refus(documents, { ...produire, transition: 'soumettre', attribut: 'motif' }, 'attribut-incompatible');
    refus(documents, { ...produire, transition: 'soumettre', attribut: 'absent' }, 'membre-inconnu');
    refus(documents, { ...produire, transition: 'absente' }, 'transition-inconnue');
    refus(documents, { op: 'retirerProductionALaCloture', module: M, fonctionnalite: F, transition: 'soumettre', document: D }, 'production-inconnue');
  });

  test('autorisations', () => {
    refus(documents, { op: 'autoriserDocument', module: M, role: 'chef', document: D }, 'deja-autorise');
    refus(documents, { op: 'autoriserDocument', module: M, role: 'absent', document: D }, 'role-inconnu');
    refus(documents, { op: 'autoriserDocument', module: M, role: 'controleur', document: 'absent' }, 'document-inconnu');
    refus(documents, { op: 'retirerAutorisationDeDocument', module: M, role: 'controleur', document: D }, 'autorisation-inconnue');
  });

  test('spécimens réservés au rendu', () => {
    refus(documents, { op: 'reserverAuRendu', module: M, entite: 'Specimen', attribut: 'image', titulaire: 'titulaire' }, 'deja-reserve');
    refus(documents, { op: 'reserverAuRendu', module: M, entite: 'DemandeSortie', attribut: 'motif', titulaire: 'demandeur' }, 'attribut-incompatible');
    refus(documents, { op: 'reserverAuRendu', module: M, entite: 'Specimen', attribut: 'absent', titulaire: 'titulaire' }, 'membre-inconnu');
    refus(documents, { op: 'leverReserveAuRendu', module: M, entite: 'Specimen', attribut: 'image' }, 'specimen-utilise');
    refus(documents, { op: 'leverReserveAuRendu', module: M, entite: 'DemandeSortie', attribut: 'motif' }, 'reserve-inconnue');
  });

  test('système de design', () => {
    refus(documents, { op: 'modifierSystemeDeDesign', changements: { primaryColor: 'bleu' } }, 'parametres-invalides');
    refus(documents, { op: 'modifierSystemeDeDesign', changements: { logo: 'assets/autre.png' } }, 'propriete-reservee');
    refus(documents, { op: 'modifierSystemeDeDesign', changements: { font: 'assets/polices/autre.ttf' } }, 'propriete-reservee');
    const sansLogo = preparer(documents, [{ op: 'modifierSystemeDeDesign', changements: { logo: null } }]);
    refus(sansLogo, { op: 'modifierSystemeDeDesign', changements: { logo: null } }, 'parametres-invalides', /pas de logo/);
  });

  test('approbation', () => {
    refus(documents, { ...approbation, document: D }, 'parametres-invalides');
    refus(documents, { ...approbation, document: `${M}:absent` }, 'document-inconnu');
    // Même code que le validateur sur signoffs.json (scenario-inconnu).
    refus(documents, { ...approbation, scenario: `${M}:inconnu` }, 'scenario-inconnu');
    refus(documents, { ...approbation, scenario: `${M}:demandeur-sans-specimen`, enregistrement: 'absent' }, 'parametres-invalides', /ne nomme aucun enregistrement/);
    refus(documents, { ...approbation, persona: 'personne' }, 'parametres-invalides');
    refus(documents, { ...approbation, par: '' }, 'parametres-invalides');
    refus(documents, { ...approbation, instant: 'hier' }, 'parametres-invalides');
    const tenu = JSON.parse(readFileSync(join(EPREUVE, 'modules/materiel/features/viser-sorties/scenarios.json'), 'utf8')).scenarios.find((s) => s.holdout);
    refus(documents, { ...approbation, scenario: `${M}:${tenu.id}` }, 'scenario-tenu-a-l-ecart');
  });

  test('signoffs.json ne s\'écrit que par approuverDocument : les opérations génériques sont refusées', () => {
    const depart = preparer(documents, [approbation]);
    refus(documents, { op: 'ajouter', fichier: 'signoffs.json', chemin: '', valeur: { documents: {} } }, 'approbation-reservee');
    refus(depart, { op: 'remplacer', fichier: 'signoffs.json', chemin: `/documents/${M}:${D}/by`, valeur: 'Autre' }, 'approbation-reservee');
    refus(depart, { op: 'supprimer', fichier: 'signoffs.json', chemin: '' }, 'approbation-reservee');
  });
});

describe('opérations des documents : ressources déposées (placerDepot)', () => {
  let dossier;
  let espace;
  const octets = (rel) => readFileSync(join(EPREUVE, rel));
  before(() => {
    dossier = mkdtempSync(join(tmpdir(), 'defar-edition-documents-'));
    cpSync(EPREUVE, dossier, { recursive: true });
    espace = ouvrirEspace(dossier, { catalogue: CATALOGUE });
  });
  after(() => rmSync(dossier, { recursive: true, force: true }));

  test('deposerGabarit : le dépôt est placé sous templates/, puis cité par un document', async () => {
    const { depot } = deposer(dossier, octets('modules/materiel/templates/bon-de-sortie.pdf'), { sorte: 'gabarit', nom: 'fiche.pdf', module: M });
    const { espace: apres, changements } = await proposer(espace, [
      { op: 'deposerGabarit', module: M, depot, nom: 'fiche.pdf' },
      { op: 'ajouterDocument', module: M, document: 'fiche', label: 'Fiche', entite: 'DemandeSortie', gabarit: 'templates/fiche.pdf' },
    ]);
    assert.ok(apres.ressources.has(`modules/${M}/templates/fiche.pdf`));
    const resumes = changements.map((c) => c.resume);
    assert.ok(resumes.some((r) => /fiche\.pdf/.test(r) && /[Dd]ép/.test(r)), resumes.join('\n'));
    // L'opération ne porte jamais d'octets : seulement l'empreinte du dépôt.
    assert.ok(!JSON.stringify({ op: 'deposerGabarit', module: M, depot, nom: 'fiche.pdf' }).includes('%PDF'));
  });

  test('deposerLogo, deposerPolice, deposerFichierDEssai, retirerRessource : résumés tirés de l\'extraction', async () => {
    const logo = deposer(dossier, octets('assets/logo.png'), { sorte: 'logo', nom: 'logo-2.png' });
    const police = deposer(dossier, octets('assets/polices/texte.ttf'), { sorte: 'police', nom: 'texte-2.ttf' });
    const essai = deposer(dossier, octets('assets/logo.png'), { sorte: 'fichier-d-essai', nom: 'photo.png', module: M });
    const resumes = async (ops) => (await proposer(espace, ops)).changements.map((c) => c.resume);
    assert.deepEqual(await resumes([{ op: 'deposerLogo', depot: logo.depot, nom: 'logo-2.png' }, { op: 'retirerRessource', chemin: 'assets/logo.png' }]), [
      'Modification du manifeste du projet : logo du thème : « assets/logo.png » → « assets/logo-2.png ».',
      'Dépôt du logo « logo-2.png » (PNG, 64 × 64, 268 o).',
      'Retrait du logo « logo.png » (PNG, 64 × 64, 268 o).',
    ]);
    assert.deepEqual(await resumes([{ op: 'deposerPolice', depot: police.depot, nom: 'texte-2.ttf' }]), [
      'Modification du manifeste du projet : police du thème : « assets/polices/texte.ttf » → « assets/polices/texte-2.ttf ».',
      'Dépôt de la police « texte-2.ttf » (TrueType, police « DejaVu Serif », 372 Kio).',
    ]);
    assert.deepEqual(await resumes([{ op: 'deposerFichierDEssai', module: M, depot: essai.depot, nom: 'photo.png' }]), [
      'Dépôt du fichier d\'essai « photo.png » du module « materiel » (PNG, 64 × 64, 268 o).',
    ]);
  });

  test('deposerLogo et deposerPolice citent la ressource dans le système de design', () => {
    const logo = deposer(dossier, octets('assets/logo.png'), { sorte: 'logo', nom: 'logo-2.png' });
    const police = deposer(dossier, octets('assets/polices/texte.ttf'), { sorte: 'police', nom: 'texte-2.ttf' });
    const { espace: apres } = appliquerOperations(espace, [{ op: 'deposerLogo', depot: logo.depot, nom: 'logo-2.png' }, { op: 'deposerPolice', depot: police.depot, nom: 'texte-2.ttf' }]);
    assert.equal(lire(apres, 'app.json').designSystem.logo, 'assets/logo-2.png');
    assert.equal(lire(apres, 'app.json').designSystem.font, 'assets/polices/texte-2.ttf');
    assert.ok(apres.ressources.has('assets/logo-2.png') && apres.ressources.has('assets/polices/texte-2.ttf'));
    // L'ancien logo n'est plus cité : il peut partir ; le nouveau, non.
    appliquerOperations(apres, [{ op: 'retirerRessource', chemin: 'assets/logo.png' }]);
    refus(apres, { op: 'retirerRessource', chemin: 'assets/logo-2.png' }, 'ressource-citee');
  });

  test('deposerFichierDEssai : sous data/files/ du module', () => {
    const { depot } = deposer(dossier, octets('assets/logo.png'), { sorte: 'fichier-d-essai', nom: 'photo.png', module: M });
    const { espace: apres } = appliquerOperations(espace, [{ op: 'deposerFichierDEssai', module: M, depot, nom: 'photo.png' }]);
    assert.ok(apres.ressources.has(`modules/${M}/data/files/photo.png`));
  });

  test('refus : dépôt inconnu, empreinte mal formée, emplacement non admis, sorte refusée, ressource citée ou absente', () => {
    const { depot } = deposer(dossier, octets('assets/logo.png'), { sorte: 'logo', nom: 'x.png' });
    refus(espace, { op: 'deposerGabarit', module: M, depot: 'f'.repeat(64), nom: 'fiche.pdf' }, 'depot-introuvable');
    refus(espace, { op: 'deposerGabarit', module: M, depot: 'abc', nom: 'fiche.pdf' }, 'parametres-invalides');
    refus(espace, { op: 'deposerLogo', depot, nom: 'sous/dossier.png' }, 'emplacement-non-admis');
    refus(espace, { op: 'deposerLogo', depot, nom: '.cache.png' }, 'emplacement-non-admis');
    // Un PNG n'est pas un gabarit : le dépôt est refusé à sa mise en place, même code que le dépôt.
    refus(espace, { op: 'deposerGabarit', module: M, depot, nom: 'fiche.pdf' }, 'depot-refuse');
    // Une image n'est pas une police, une police n'est pas un fichier d'essai (format reconnu aux premiers octets).
    refus(espace, { op: 'deposerPolice', depot, nom: 'x.ttf' }, 'depot-refuse', /TrueType, OpenType attendu/);
    const police = deposer(dossier, octets('assets/polices/texte.ttf'), { sorte: 'police', nom: 'y.ttf' });
    refus(espace, { op: 'deposerFichierDEssai', module: M, depot: police.depot, nom: 'y.png' }, 'depot-refuse', /PNG, JPEG, PDF attendu/);
    refus(espace, { op: 'retirerRessource', chemin: 'modules/materiel/templates/bon-de-sortie.pdf' }, 'ressource-citee', /document « bon-de-sortie »/);
    refus(espace, { op: 'retirerRessource', chemin: 'assets/polices/texte.ttf' }, 'ressource-citee', /police/);
    refus(espace, { op: 'retirerRessource', chemin: 'assets/absent.png' }, 'ressource-inconnue');
    refus(espace, { op: 'retirerRessource', chemin: 'modules/materiel/domain.json' }, 'emplacement-non-admis');
  });
});

describe('opérations des documents : l\'assistant et la saisie', () => {
  test('dépôts, retraits de ressource et approbation sont réservés à l\'analyste', () => {
    for (const op of ['deposerGabarit', 'deposerLogo', 'deposerPolice', 'deposerFichierDEssai', 'retirerRessource', 'approuverDocument']) {
      assert.throws(() => verifierPourAssistant({ operations: [{ op }] }, documents), (e) => e.code === 'reserve-a-l-analyste', op);
    }
    // Leur forme ne lui est pas servie non plus.
    const servies = new Set(sansCellesDeLAnalyste(schemaOperations()).oneOf.map((v) => v.properties.op.const));
    for (const op of ['deposerGabarit', 'retirerRessource', 'approuverDocument', 'confirmerHypothese']) assert.ok(!servies.has(op), op);
    assert.ok(servies.has('lierChampDeDocument') && servies.has('enregistrerAction'));
    // Les autres opérations des documents sont ouvertes à l'assistant.
    verifierPourAssistant({ operations: [{ op: 'autoriserDocument', module: M, role: 'controleur', document: D }] }, documents);
  });

  test('projet_fichiers : les ressources par leur extraction, jamais leurs octets ; inventaire d\'un gabarit', async () => {
    const { creerOutils, executerOutil } = await import('../src/assistant/outils-mcp.js');
    const { ouvrirSession } = await import('../src/assistant/outils.js');
    const r = await executerOutil(creerOutils(ouvrirSession(EPREUVE, { catalogue: CATALOGUE })), 'projet_fichiers');
    const lu = JSON.parse(r.texte);
    assert.ok(lu.fichiers.includes(DOCS));
    const gabarit = lu.ressources.find((x) => x.chemin === `modules/${M}/templates/bon-de-sortie.pdf`);
    assert.equal(gabarit.sorte, 'gabarit');
    assert.ok(gabarit.champs.some((c) => c.nom === 'priorite' && Array.isArray(c.options)));
    assert.deepEqual(lu.ressources.find((x) => x.chemin === 'assets/logo.png'), { chemin: 'assets/logo.png', sorte: 'logo', format: 'png', taille: 268, largeur: 64, hauteur: 64, empreinte: 'de8e8df4c0ca' });
    assert.ok(!/octets|base64|%PDF|"data"/.test(r.texte), 'jamais les octets');
  });

  test('une ressource que seuls des scénarios tenus à l\'écart citent est masquée, comme eux', async () => {
    const { ressourcesPourAssistant } = await import('../src/assistant/outils.js');
    const { entreeDeRessource } = await import('../src/ressources.js');
    const espace = preparer(documents, []);
    const rel = `modules/${M}/data/files/indice.png`;
    espace.ressources.set(rel, entreeDeRessource(readFileSync(join(EPREUVE, 'assets/logo.png')).subarray(0)));
    const empreinte = espace.ressources.get(rel).empreinte;
    const chemins = (e) => ressourcesPourAssistant(e).map((x) => x.chemin);
    assert.ok(chemins(espace).includes(rel), 'que rien ne cite : montrée');
    // Le scénario tenu à l'écart la cite (empreinte d'une image dans un constat) : masquée.
    const fichier = `modules/${M}/features/viser-sorties/scenarios.json`;
    const tenu = lire(espace, fichier).scenarios.find((x) => x.holdout);
    tenu.steps.at(-1).expect = { ...(tenu.steps.at(-1).expect ?? {}), document: { name: D, fields: { visa_chef_signature: { image: empreinte } } } };
    assert.ok(!chemins(espace).includes(rel));
    // Un scénario ordinaire la cite aussi (par son chemin dans le module) : montrée.
    lire(espace, fichier).scenarios.find((x) => !x.holdout).description = 'data/files/indice.png';
    assert.ok(chemins(espace).includes(rel));
  });

  test('signoffs.json lu par l\'assistant : une approbation sur un scénario tenu à l\'écart ne dit ni son nom ni son rendu', () => {
    const espace = preparer(documents, []);
    const tenu = lire(espace, `modules/${M}/features/viser-sorties/scenarios.json`).scenarios.find((x) => x.holdout);
    const ordinaire = lire(espace, 'signoffs.json');
    assert.equal(masquerTenusAEcart('signoffs.json', ordinaire, espace), ordinaire, 'approbation ordinaire : servie telle quelle');
    const doc = structuredClone(ordinaire);
    doc.documents[`${M}:${D}`].scenario = `${M}:${tenu.id}`;
    const lu = masquerTenusAEcart('signoffs.json', doc, espace);
    assert.deepEqual(lu.documents[`${M}:${D}`], { scenario: '(tenu à l\'écart)' });
    assert.ok(!JSON.stringify(lu).includes(tenu.id) && !JSON.stringify(lu).includes('Awa Diop'));
  });

  test('liens de capacité : les lignes des documents sont rattachées à l\'activation de « documents »', async () => {
    const sans = preparer(documents, []);
    delete lire(sans, 'app.json').activations;
    const operations = [
      { op: 'activerCapacite', capacite: 'documents', pourquoi: 'documents' },
      { op: 'autoriserDocument', module: M, role: 'controleur', document: D, pourquoi: 'p' },
      { op: 'lierChampDeDocument', module: M, document: D, champ: 'cadre_reserve_magasin', source: { status: true }, pourquoi: 'p' },
      { op: 'laisserChampVide', module: M, document: D, champ: 'code', pourquoi: 'p' },
      { op: 'delierChampDeDocument', module: M, document: D, champ: 'motif', pourquoi: 'p' },
    ];
    const p = await preparerProposition(sans, { demande: 'documents', perimetre: [{ application: true }, { module: M }], operations });
    // Délier est un retrait : il passe sans la capacité (docs/edition.md, « Activation »).
    assert.deepEqual(p.liens.map((l) => [l.activation, l.capacite, l.lignes]), [[0, 'documents', [1, 2, 3]]]);
  });

  test('approuver n\'est pas une saisie : seule « Approuver ce rendu » l\'écrit', () => {
    assert.throws(() => operationDeSaisie({ op: 'approuverDocument' }), (e) => e.code === 'approbation-reservee');
  });
});

describe('renommer un document', () => {
  test('la clé, la rubrique des rôles, produce, signoffs.json, les constats de scénario et realizedBy suivent', () => {
    const depart = preparer(documents, [approbation]);
    depart.fichiers.set('requirements.json', {
      $schema: 'https://fabrique.local/schemas/requirements/v1.json',
      requirements: [{ id: 'E1', text: 'Le magasin remet un bon de sortie.', realizedBy: [`${M}:documents.${D}`] }],
    });
    const { espace } = appliquerOperations(depart, [{ op: 'renommer', genre: 'document', module: M, ancien: D, nouveau: 'bon-sortie' }]);
    // Hors de la trace, qui garde l'ancien nom.
    const texte = JSON.stringify([...espace.fichiers].filter(([f]) => f !== 'renames.json'));
    assert.ok(!texte.includes(`"${D}"`) && !texte.includes(`:${D}"`) && !texte.includes(`.${D}"`), 'plus aucune citation de l\'ancien nom');
    assert.ok(lire(espace, DOCS).documents['bon-sortie']);
    assert.deepEqual(lire(espace, ROLES).roles.chef.documents, ['bon-sortie']);
    assert.equal(lire(espace, WORKFLOW).transitions.find((t) => t.id === 'valider').onComplete[0].produce.document, 'bon-sortie');
    assert.ok(lire(espace, 'signoffs.json').documents[`${M}:bon-sortie`]);
    assert.equal(lire(espace, `modules/${M}/features/${F}/scenarios.json`).scenarios[0].steps[0].expect.document.name, 'bon-sortie');
    assert.deepEqual(lire(espace, 'requirements.json').requirements[0].realizedBy, [`${M}:documents.bon-sortie`]);
  });

  test('par l\'assistant et la saisie : le genre document est admis par le schéma et par verifierEntree', () => {
    const renommer = schemaOperations().oneOf.find((x) => x.properties?.op?.const === 'renommer');
    assert.ok(renommer.properties.genre.enum.includes('document'));
    verifierEntree({ operations: [{ op: 'renommer', module: M, genre: 'document', ancien: D, nouveau: 'bon-de-retrait', pourquoi: 'p' }] });
  });

  test('résumé du renommage : le document par son libellé et sa clé, bloc « documents », sans anomalie', async () => {
    const p = await proposer(documents, [{ op: 'renommer', genre: 'document', module: M, ancien: D, nouveau: 'bon-sortie' }]);
    assert.deepEqual(p.introduites, []);
    assert.deepEqual(p.changements.map((c) => [c.bloc, c.resume]), [['documents', 'Renommage du document « Bon de sortie de matériel » (bon-de-sortie) en « bon-sortie » (27 références mises à jour).']]);
  });

  test('trace des renommages : le renommage d\'un document accepté entre dans la trace des migrations', async () => {
    const { ouvrirSession } = await import('../src/assistant/outils.js');
    const { renommagesDuProjet, lireRenommages } = await import('../src/fabrication/renommages.js');
    const { writeFileSync } = await import('node:fs');
    const dossier = mkdtempSync(join(tmpdir(), 'defar-renommer-document-'));
    try {
      cpSync(EPREUVE, dossier, { recursive: true, filter: (x) => !/[\\/]\.defar($|[\\/])/.test(x) });
      const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
      const p = await session.proposer({ demande: 'Nom plus court', perimetre: [{ application: true }, { module: M }], operations: [{ op: 'renommer', genre: 'document', module: M, ancien: D, nouveau: 'bon-sortie', pourquoi: 'demande' }] });
      assert.equal(p.valide, true, JSON.stringify(p.introduites ?? p));
      await session.accepter(p.id);
      const { renommages } = renommagesDuProjet(dossier);
      assert.deepEqual(renommages.map(({ date, ...r }) => r), [{ genre: 'document', module: M, ancien: D, nouveau: 'bon-sortie', source: 'renames.json, ligne 1' }]);
      const fichier = join(dossier, 'trace.json');
      writeFileSync(fichier, JSON.stringify({ format: 'defar-renommages/1', renommages }));
      assert.equal(lireRenommages(fichier).renommages[0].genre, 'document');
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });

  test('« où est utilisé » : la rubrique des rôles, la production, les scénarios et l\'approbation citent le document', async () => {
    const { indexDesUtilisations } = await import('../src/utilisations.js');
    const index = indexDesUtilisations(preparer(documents, [approbation]));
    const sortes = new Set(index.pour({ sorte: 'document', module: M, nom: D }).map((u) => u.source.sorte));
    for (const s of ['role', 'cycle', 'scenario', 'approbation']) assert.ok(sortes.has(s), `${s} : ${[...sortes].join(', ')}`);
  });
});
