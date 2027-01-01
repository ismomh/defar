// Liste fermée de l'édition directe (docs/conception-edition-directe.md, section 8 et décision 14 ; tests de
// la section 19, « Opérations ») : pour chacune des 29 opérations, un cas valide, chaque refus codé, le résumé
// attendu et l'application tout ou rien ; désignation gardée (position-perimee) sur une contrainte, une étape
// et un composant ; propriétés réservées ; versions du catalogue écrites partout ; retraits signalés
// « suppression » ; gardes de l'assistant.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations, proposer, ErreurEdition, NOMS_OPERATIONS } from '../src/edition.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { preparerProposition, schemaOperations } from '../src/assistant/outils.js';
import { verifierPourAssistant } from '../src/assistant/scenarios.js';
import { empreinteEspace } from '../src/assistant/propositions.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const salles = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const conges = ouvrirEspace(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
const M = 'reservations';
const F = 'reserver-salle';
const C = 'circuit-validation';
const DOMAINE = `modules/${M}/domain.json`;
const WORKFLOW = `modules/${M}/features/${F}/workflow.json`;
const LISTE = `modules/${M}/features/gerer-salles/screens/salle-list.json`;
const lire = (espace, fichier) => espace.fichiers.get(fichier);
const contrainte = (espace, n) => lire(espace, DOMAINE).entities.Reservation.constraints[n];

/** Les 29 opérations de la liste fermée (section 8). */
const LISTE_FERMEE = [
  'modifierEntite', 'modifierRelation', 'ajouterContrainte', 'modifierContrainte', 'retirerContrainte',
  'modifierEnumeration', 'modifierValeurEnumeration', 'supprimerEnumeration',
  'modifierCycle', 'modifierEtat', 'supprimerTransition',
  'modifierCircuit', 'modifierEtapeApprobation', 'retirerEtapeApprobation', 'deplacerEtapeApprobation', 'supprimerCircuit',
  'modifierRole', 'supprimerRole', 'modifierRoleApplication', 'supprimerRoleApplication',
  'modifierFonctionnalite', 'supprimerEcran', 'supprimerRegle', 'modifierVersionCatalogue',
  'ajouterExigence', 'modifierExigence', 'lierExigence', 'delierExigence', 'ajouterHypothese',
];

/** Prépare un état de départ par des opérations déjà appliquées (élément à supprimer sans usage, par exemple). */
const preparer = (espace, operations) => appliquerOperations(espace, operations).espace;

/** Propose sur l'espace : aucune anomalie nouvelle ; rend les résumés. */
const besoinDe = (espace) => espace.fichiers.get('requirements.json');
async function valide(espace, operations) {
  const p = await proposer(espace, operations);
  assert.deepEqual(p.introduites, [], formaterAnomalies(p.introduites));
  return { ...p, resumes: p.changements.map((c) => c.resume) };
}

/** Refus codé : l'opération est refusée avec ce code (et ce message, s'il est donné). */
function refus(espace, operation, code, message) {
  assert.throws(() => appliquerOperations(espace, [operation]), (e) => {
    assert.ok(e instanceof ErreurEdition, String(e));
    assert.equal(e.code, code, `${operation.op} : ${e.message}`);
    if (message) assert.match(e.message, message);
    return true;
  });
}

/** Cas valide de chaque opération : l'espace de départ, les opérations et la phrase attendue. */
const ajoutTransition = { op: 'ajouterTransition', module: M, fonctionnalite: F, transition: { id: 'reprendre', label: 'Reprendre', from: 'SOUMISE', to: 'BROUILLON' } };
const ajoutCircuit = { op: 'ajouterEtapeApprobation', module: M, fonctionnalite: F, circuit: 'circuit-court', nouveauCircuit: { label: 'Circuit court', mode: 'sequential' }, etape: { label: 'Gestionnaire', approver: { role: 'gestionnaire' } } };
const ajoutRole = { op: 'ajouterRole', module: M, role: 'observateur', label: 'Observateur', entites: { Salle: 'read' } };
const ajoutRoleApplication = { op: 'ajouterRoleApplication', role: 'observateur', label: 'Observateur', inclut: ['reservations:demandeur'] };
const ajoutEcran = { op: 'ajouterEcran', module: M, fonctionnalite: 'gerer-salles', ecran: 'salle-fiche', titre: 'Fiche d\'une salle', entite: 'Salle', contenu: [{ field: { bind: 'nom' } }] };
const ajoutRegle = { op: 'ajouterRegle', module: M, fonctionnalite: 'gerer-salles', regle: 'sallesActives', definition: { label: 'Salles actives', usage: 'filter', entity: 'Salle', expr: { '==': [{ var: 'active' }, true] } } };
const ajoutEnumeration = { op: 'ajouterEnumeration', module: M, enumeration: 'Etage', label: 'Étage', valeurs: [{ code: 'RDC', label: 'Rez-de-chaussée' }, { code: 'R1' }] };

const CAS = {
  modifierEntite: { operations: [{ op: 'modifierEntite', module: M, entite: 'Reservation', changements: { description: 'Demande d\'une salle', behaviors: { softDelete: false, history: true } } }],
    resume: 'Modification de l\'entité « Réservation » : description « Demande d\'une salle » ajoutée ; suppression logique : oui → non ; trace des modifications : non (par défaut) → oui.' },
  modifierRelation: { operations: [{ op: 'modifierRelation', module: M, entite: 'Salle', relation: 'reservations', changements: { label: 'Réservations de la salle' } }],
    resume: 'Modification de la relation « Réservations de la salle » de « Salle » : libellé « Réservations de la salle » ajouté.' },
  ajouterContrainte: { operations: [{ op: 'ajouterContrainte', module: M, entite: 'Salle', contrainte: { rule: 'between', field: 'capacite', min: 1, max: 500, message: 'Capacité entre 1 et 500' } }],
    resume: 'Modification de l\'entité « Salle » : contrainte « Capacité » entre 1 et 500 ajoutée.' },
  modifierContrainte: { operations: [{ op: 'modifierContrainte', module: M, entite: 'Reservation', position: 0, attendue: contrainte(salles, 0), changements: { message: 'La fin suit le début' } }],
    resume: 'Modification de l\'entité « Réservation » : contrainte « fin » après « Début » modifiée (message : « La fin doit être après le début » → « La fin suit le début »).' },
  retirerContrainte: { operations: [{ op: 'retirerContrainte', module: M, entite: 'Reservation', position: 1, attendue: contrainte(salles, 1) }],
    resume: 'Modification de l\'entité « Réservation » : contrainte « commentaire » obligatoire si « statut » est « Rejetée » retirée.' },
  modifierEnumeration: { operations: [{ op: 'modifierEnumeration', module: M, enumeration: 'StatutReservation', changements: { label: 'Statut' } }],
    resume: 'Modification de la liste « Statut » : libellé : « Statut d\'une réservation » → « Statut ».' },
  modifierValeurEnumeration: { operations: [{ op: 'modifierValeurEnumeration', module: M, enumeration: 'StatutReservation', code: 'VALIDEE', label: 'Confirmée' }],
    resume: 'Modification de la liste « Statut d\'une réservation » : valeur « Validée » modifiée (libellé : « Validée » → « Confirmée »).' },
  supprimerEnumeration: { depart: [ajoutEnumeration], operations: [{ op: 'supprimerEnumeration', module: M, enumeration: 'Etage' }],
    resume: 'Suppression de la liste « Étage ».' },
  modifierCycle: { operations: [{ op: 'modifierCycle', module: M, fonctionnalite: F, changements: { label: 'Cycle d\'une réservation' } }],
    resume: 'Cycle de vie « Cycle d\'une réservation » : libellé : « Cycle de vie d\'une réservation » → « Cycle d\'une réservation ».' },
  modifierEtat: { operations: [{ op: 'modifierEtat', module: M, fonctionnalite: F, code: 'VALIDEE', changements: { modifiable: true } }],
    resume: 'Cycle de vie « Cycle de vie d\'une réservation » : états modifiables : ajout de « Validée ».' },
  supprimerTransition: { depart: [ajoutTransition], operations: [{ op: 'supprimerTransition', module: M, fonctionnalite: F, transition: 'reprendre' }],
    resume: 'Suppression de la transition « Reprendre » du cycle de vie « Cycle de vie d\'une réservation ».' },
  modifierCircuit: { operations: [{ op: 'modifierCircuit', module: M, fonctionnalite: F, circuit: C, changements: { label: 'Validation', onNoApprover: 'block' } }],
    resume: 'Circuit d\'approbation « Validation » : libellé : « Validation d\'une réservation » → « Validation » ; conduite sans approbateur : « skip » → « block ».' },
  modifierEtapeApprobation: { operations: [{ op: 'modifierEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 1, libelle: 'Gestionnaire des salles', changements: { timeout: 'P3D' } }],
    resume: 'Étape « Gestionnaire des salles » du circuit d\'approbation « Validation d\'une réservation » : délai « P3D » ajouté.' },
  retirerEtapeApprobation: { operations: [{ op: 'retirerEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 2, libelle: 'Directeur' }],
    resume: 'Retrait de l\'étape « Directeur » du circuit d\'approbation « Validation d\'une réservation ».' },
  deplacerEtapeApprobation: { operations: [{ op: 'deplacerEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 2, libelle: 'Directeur', nouvellePosition: 1 }],
    resume: 'Circuit d\'approbation « Validation d\'une réservation » : ordre des étapes modifié (« Chef de service », « Directeur » et « Gestionnaire des salles »).' },
  supprimerCircuit: { depart: [ajoutCircuit], operations: [{ op: 'supprimerCircuit', module: M, fonctionnalite: F, circuit: 'circuit-court' }], resume: /circuit d'approbation « Circuit court »/ },
  modifierRole: { operations: [{ op: 'modifierRole', module: M, role: 'directeur', changements: { label: 'Direction' } }],
    resume: 'Modification du rôle « Direction » : libellé : « Directeur » → « Direction ».' },
  supprimerRole: { depart: [ajoutRole], operations: [{ op: 'supprimerRole', module: M, role: 'observateur' }], resume: /rôle « Observateur »/ },
  modifierRoleApplication: { operations: [{ op: 'modifierRoleApplication', role: 'directeur', changements: { label: 'Direction' }, inclure: ['rh-socle:lecteur'] }],
    resume: 'Modification du manifeste du projet : rôle applicatif « Direction » modifié (libellé : « Directeur » → « Direction », inclut désormais « lecteur (rh-socle) »).' },
  supprimerRoleApplication: { depart: [ajoutRoleApplication], operations: [{ op: 'supprimerRoleApplication', role: 'observateur' }],
    resume: 'Modification du manifeste du projet : rôle applicatif « Observateur » retiré.' },
  modifierFonctionnalite: { operations: [{ op: 'modifierFonctionnalite', module: M, fonctionnalite: 'gerer-salles', changements: { label: 'Administrer les salles' } }],
    resume: 'Modification de la fonctionnalité « Administrer les salles » : libellé : « Gérer les salles » → « Administrer les salles ».' },
  supprimerEcran: { depart: [ajoutEcran], operations: [{ op: 'supprimerEcran', module: M, ecran: 'salle-fiche' }], resume: 'Suppression de l\'écran « Fiche d\'une salle ».' },
  supprimerRegle: { depart: [ajoutRegle], operations: [{ op: 'supprimerRegle', module: M, regle: 'sallesActives' }], resume: /règle « Salles actives »/ },
  modifierVersionCatalogue: { operations: [{ op: 'modifierVersionCatalogue', dependance: 'rh-socle', version: '^1.5' }],
    resume: 'Modification du manifeste du projet : version du module du catalogue « rh-socle » : « ^1.4 » → « ^1.5 ».' },
  ajouterExigence: { espace: conges, operations: [{ op: 'ajouterExigence', identifiant: 'E99', texte: 'Consulter son solde à tout moment.' }],
    resume: 'Ajout de l\'exigence E99 : « Consulter son solde à tout moment. ».', introduites: ['exigence-non-realisee', 'exigence-sans-scenario'] },
  modifierExigence: { espace: conges, operations: [{ op: 'modifierExigence', identifiant: 'E1', changements: { note: 'Revu avec le service RH.' } }],
    resume: 'Exigence E1 modifiée (note).' },
  lierExigence: { espace: conges, operations: [{ op: 'lierExigence', identifiant: 'E1', element: 'conges:enums.TypeConge' }],
    resume: /^Exigence E1 modifiée \(réalisée désormais par l'énumération « TypeConge » \(conges\)\)\.$/ },
  delierExigence: { espace: conges, operations: [{ op: 'delierExigence', identifiant: 'E1', element: 'conges:roles.demandeur' }],
    resume: /^Exigence E1 modifiée \(plus réalisée par le rôle « .+ » \(conges\)\)\.$/ },
  ajouterHypothese: { espace: conges, operations: [{ op: 'ajouterHypothese', identifiant: 'H99', texte: 'Les demi-journées comptent pour moitié.' }],
    resume: 'Ajout de l\'hypothèse H99, à confirmer : « Les demi-journées comptent pour moitié. ».' },
};

describe('liste fermée : les 29 opérations', () => {
  test('elles sont toutes des opérations du noyau, avec un schéma pour l\'assistant', () => {
    assert.equal(LISTE_FERMEE.length, 29);
    assert.equal(new Set(LISTE_FERMEE).size, 29);
    const schemas = schemaOperations();
    for (const op of LISTE_FERMEE) {
      assert.ok(NOMS_OPERATIONS.includes(op), op);
      assert.ok(CAS[op], `cas valide de ${op}`);
      assert.ok(JSON.stringify(schemas).includes(`"${op}"`), `schéma de ${op}`);
    }
  });

  for (const op of LISTE_FERMEE) {
    test(`${op} : cas valide, résumé attendu`, async () => {
      const cas = CAS[op];
      const depart = cas.depart ? preparer(cas.espace ?? salles, cas.depart) : cas.espace ?? salles;
      const p = await proposer(depart, cas.operations);
      assert.deepEqual(p.introduites.map((a) => a.code).sort(), cas.introduites ?? [], formaterAnomalies(p.introduites));
      const resumes = p.changements.map((c) => c.resume);
      if (cas.resume instanceof RegExp) assert.ok(resumes.some((r) => cas.resume.test(r)), resumes.join('\n'));
      else assert.ok(resumes.includes(cas.resume), resumes.join('\n'));
    });

    test(`${op} : tout ou rien (une ligne refusée après elle, rien n'est écrit)`, () => {
      const cas = CAS[op];
      const depart = cas.depart ? preparer(cas.espace ?? salles, cas.depart) : cas.espace ?? salles;
      const avant = empreinteEspace(depart);
      const refusee = { op: 'modifierEntite', module: 'inconnu', entite: 'X', changements: { description: 'x' } };
      assert.throws(() => appliquerOperations(depart, [...cas.operations, refusee]), (e) => e instanceof ErreurEdition && e.indice === cas.operations.length);
      assert.equal(empreinteEspace(depart), avant);
    });
  }
});

describe('domaine', () => {
  test('modifierEntite : libellé fusionné, comportement remis au défaut par null ; clés réservées refusées', () => {
    const { espace } = appliquerOperations(salles, [{ op: 'modifierEntite', module: M, entite: 'Reservation', changements: { label: { plural: 'Demandes' }, behaviors: { audit: null } } }]);
    const e = lire(espace, DOMAINE).entities.Reservation;
    assert.deepEqual(e.label, { singular: 'Réservation', plural: 'Demandes' });
    assert.equal(e.behaviors.audit, undefined);
    refus(salles, { op: 'modifierEntite', module: M, entite: 'Reservation', changements: { behaviors: { dataScope: 'demandeur.structure' } } }, 'propriete-reservee', /cloisonnerEntite/);
    refus(salles, { op: 'modifierEntite', module: M, entite: 'Salle', changements: { key: 'localisation' } }, 'propriete-reservee', /clé métier/);
    refus(salles, { op: 'modifierEntite', module: M, entite: 'Salle', changements: { attributes: {} } }, 'propriete-reservee', /ajouterAttribut/);
    refus(salles, { op: 'modifierEntite', module: M, entite: 'Salle', changements: { behaviors: { archive: true } } }, 'propriete-reservee');
    refus(salles, { op: 'modifierEntite', module: M, entite: 'Salle', changements: { behaviors: { audit: 'oui' } } }, 'parametres-invalides');
    refus(salles, { op: 'modifierEntite', module: M, entite: 'Salle', changements: {} }, 'parametres-invalides');
    refus(salles, { op: 'modifierEntite', module: M, entite: 'Inconnue', changements: { description: 'x' } }, 'entite-inconnue');
  });

  test('contrainte mal formée : refus dans les mots de la fiche, sans le vocabulaire du schéma, avec la précision en cause', () => {
    const cas = [
      [{ foo: 1 }, /^précisez la sorte de contrainte : « après », .* et « expression »$/, 'rule'],
      [{ rule: 'after', field: 'capacite' }, /^la contrainte « après » n'est pas complète : précisez la valeur ou le champ de comparaison$/, 'value'],
      [{ rule: 'greaterThan' }, /^la contrainte « supérieur à » n'est pas complète : précisez le champ contrôlé et la valeur ou le champ de comparaison$/, 'field'],
      [{ rule: 'greaterThan', than: 'capacite' }, /^la contrainte « supérieur à » n'est pas complète : précisez le champ contrôlé$/, 'field'],
      [{ rule: 'after', field: 'capacite', than: 'nom', value: 3 }, /pas aux deux/, 'value'],
      [{ rule: 'between', field: 'capacite' }, /^la contrainte « entre » n'est pas complète : précisez la borne basse et la borne haute$/, 'min'],
      [{ rule: 'unique', fields: ['nom'], message: 'x' }, /porte sur au moins deux champs/, 'fields'],
      [{ rule: 'unique', fields: ['nom', 'capacite'] }, /précisez le message affiché/, 'message'],
      [{ rule: 'requiredIf', field: 'capacite' }, /précisez la condition$/, 'when'],
      [{ rule: 'after', field: 'Capacité', value: 3 }, /le champ contrôlé doit désigner un champ de l'entité/, 'field'],
      [{ rule: 'after', field: 'capacite', value: 3, foo: 1 }, /porte une précision qu'elle ne connaît pas/, 'foo'],
    ];
    for (const [c, message, champ] of cas) {
      assert.throws(() => appliquerOperations(salles, [{ op: 'ajouterContrainte', module: M, entite: 'Salle', contrainte: c }]), (e) => {
        assert.equal(e.code, 'contrainte-invalide', JSON.stringify(c));
        assert.match(e.message, message, JSON.stringify(c));
        assert.doesNotMatch(e.message, /requiert|propriété|than|must|doit correspondre|unevaluated/, JSON.stringify(c));
        assert.equal(e.champ, champ, JSON.stringify(c));
        return true;
      });
    }
  });

  test('modifierRelation : relation inconnue', () => {
    refus(salles, { op: 'modifierRelation', module: M, entite: 'Salle', relation: 'inconnue', changements: { label: 'x' } }, 'relation-inconnue');
  });

  test('modifierRelation : une relation qui cesse d\'être une composition perd son nombre de lignes au plus', () => {
    const op = (changements) => ({ op: 'modifierRelation', module: M, entite: 'Salle', relation: 'reservations', changements });
    const relation = (...operations) => appliquerOperations(salles, operations).espace.fichiers.get(`modules/${M}/domain.json`).entities.Salle.relations.reservations;
    assert.equal(relation(op({ composition: true, maxItems: 10 })).maxItems, 10);
    assert.equal(relation(op({ composition: true, maxItems: 10 }), op({ composition: null })).maxItems, undefined);
  });

  test('contraintes : forme contrôlée par le schéma, désignation gardée (position-perimee)', () => {
    refus(salles, { op: 'ajouterContrainte', module: M, entite: 'Salle', contrainte: { rule: 'between', field: 'capacite' } }, 'contrainte-invalide');
    refus(salles, { op: 'ajouterContrainte', module: M, entite: 'Salle', contrainte: { rule: 'unique', fields: ['nom'], message: 'x' } }, 'contrainte-invalide');
    refus(salles, { op: 'modifierContrainte', module: M, entite: 'Reservation', position: 0, attendue: contrainte(salles, 0), changements: { rule: 'inconnue' } }, 'contrainte-invalide');
    // La contrainte attendue a changé (une autre saisie l'a modifiée), ou il n'y a plus rien à cette position.
    const autre = preparer(salles, [{ op: 'modifierContrainte', module: M, entite: 'Reservation', position: 0, attendue: contrainte(salles, 0), changements: { message: 'Autre message' } }]);
    refus(autre, { op: 'modifierContrainte', module: M, entite: 'Reservation', position: 0, attendue: contrainte(salles, 0), changements: { message: 'x' } }, 'position-perimee', /a changé depuis que vous l'avez lu/);
    refus(salles, { op: 'retirerContrainte', module: M, entite: 'Reservation', position: 0, attendue: contrainte(salles, 1) }, 'position-perimee');
    refus(salles, { op: 'retirerContrainte', module: M, entite: 'Reservation', position: 5, attendue: contrainte(salles, 1) }, 'position-perimee', /plus rien à cette position/);
    refus(salles, { op: 'retirerContrainte', module: M, entite: 'Reservation', position: -1, attendue: contrainte(salles, 1) }, 'parametres-invalides');
    // Deux retraits : la liste vide disparaît.
    const { espace } = appliquerOperations(salles, [
      { op: 'retirerContrainte', module: M, entite: 'Reservation', position: 1, attendue: contrainte(salles, 1) },
      { op: 'retirerContrainte', module: M, entite: 'Reservation', position: 0, attendue: contrainte(salles, 0) },
    ]);
    assert.equal(lire(espace, DOMAINE).entities.Reservation.constraints, undefined);
  });

  test('énumérations : codes réservés, valeur inconnue, liste utilisée, forme courte réécrite', async () => {
    refus(salles, { op: 'modifierEnumeration', module: M, enumeration: 'StatutReservation', changements: { values: [] } }, 'propriete-reservee', /ajouterValeurEnumeration/);
    refus(salles, { op: 'modifierEnumeration', module: M, enumeration: 'Inconnue', changements: { label: 'x' } }, 'enumeration-inconnue');
    refus(salles, { op: 'modifierValeurEnumeration', module: M, enumeration: 'StatutReservation', code: 'PERDUE', label: 'x' }, 'valeur-inconnue');
    refus(salles, { op: 'modifierValeurEnumeration', module: M, enumeration: 'StatutReservation', code: 'VALIDEE', label: ' ' }, 'parametres-invalides');
    refus(salles, { op: 'supprimerEnumeration', module: M, enumeration: 'StatutReservation' }, 'enumeration-utilisee', /attribut « statut » de « Réservation »/);
    refus(salles, { op: 'supprimerEnumeration', module: M, enumeration: 'Inconnue' }, 'enumeration-inconnue');
    // Forme courte : réécrite en forme longue, seul le libellé changé se dit.
    const court = preparer(salles, [{ op: 'ajouter', fichier: DOMAINE, chemin: '/enums/Etage', valeur: ['RDC', 'R1'] }]);
    const { espace, resumes } = await valide(court, [{ op: 'modifierValeurEnumeration', module: M, enumeration: 'Etage', code: 'RDC', label: 'Rez-de-chaussée' }]);
    assert.deepEqual(lire(espace, DOMAINE).enums.Etage, { values: [{ code: 'RDC', label: 'Rez-de-chaussée' }, { code: 'R1', label: 'R1' }] });
    assert.deepEqual(resumes, ['Modification de la liste « Etage » : valeur « RDC » modifiée (libellé : « RDC » → « Rez-de-chaussée »).']);
  });
});

describe('cycles de vie et circuits', () => {
  test('modifierCycle et modifierEtat : état inconnu, initial obligatoire, propriétés réservées', async () => {
    refus(salles, { op: 'modifierCycle', module: M, fonctionnalite: F, changements: { initial: 'PERDUE' } }, 'etat-inconnu');
    refus(salles, { op: 'modifierCycle', module: M, fonctionnalite: F, changements: { initial: null } }, 'parametres-invalides');
    refus(salles, { op: 'modifierCycle', module: M, fonctionnalite: F, changements: { transitions: [] } }, 'propriete-reservee', /ajouterTransition/);
    refus(salles, { op: 'modifierCycle', module: M, fonctionnalite: 'gerer-salles', changements: { label: 'x' } }, 'cycle-inconnu');
    refus(salles, { op: 'modifierEtat', module: M, fonctionnalite: F, code: 'PERDUE', changements: { final: true } }, 'etat-inconnu');
    refus(salles, { op: 'modifierEtat', module: M, fonctionnalite: F, code: 'VALIDEE', changements: { code: 'X' } }, 'propriete-reservee');
    refus(salles, { op: 'modifierEtat', module: M, fonctionnalite: F, code: 'VALIDEE', changements: { final: 'oui' } }, 'parametres-invalides');
    // Le libellé d'un état est celui de la valeur de la liste ; final et modifiable vont dans le cycle.
    const { espace } = await valide(salles, [{ op: 'modifierEtat', module: M, fonctionnalite: F, code: 'BROUILLON', changements: { label: 'En préparation', modifiable: false } }]);
    assert.equal(lire(espace, DOMAINE).enums.StatutReservation.values[0].label, 'En préparation');
    // « Aucun état » s'écrit : sans liste, l'état de départ resterait modifiable.
    assert.deepEqual(lire(espace, WORKFLOW).editableStates, []);
  });

  test('supprimerTransition : transition inconnue', () => {
    refus(salles, { op: 'supprimerTransition', module: M, fonctionnalite: F, transition: 'inconnue' }, 'transition-inconnue');
  });

  test('supprimerEtat : ses transitions partent avec lui, une transition qui part aussi d\'ailleurs reste', () => {
    const { espace } = appliquerOperations(salles, [{ op: 'supprimerEtat', module: M, fonctionnalite: F, code: 'VALIDEE' }]);
    const w = lire(espace, WORKFLOW);
    assert.deepEqual(w.transitions.map((t) => t.id), ['soumettre', 'rejeter', 'annuler']);
    assert.equal(w.transitions[2].from, 'SOUMISE');
    assert.deepEqual(lire(espace, DOMAINE).enums.StatutReservation.values.map((v) => v.code), ['BROUILLON', 'SOUMISE', 'REJETEE', 'ANNULEE']);
    assert.deepEqual(lire(appliquerOperations(salles, [{ op: 'supprimerEtat', module: M, fonctionnalite: F, code: 'ANNULEE' }]).espace, WORKFLOW).final, ['REJETEE']);
  });

  test('supprimerEtat : un état tout juste ajouté s\'en va sans rien laisser, sous forme longue ou courte', async () => {
    const ajout = { op: 'ajouterEtat', module: M, fonctionnalite: F, code: 'ARCHIVEE', label: 'Archivée', final: true, modifiable: true };
    const retrait = { op: 'supprimerEtat', module: M, fonctionnalite: F, code: 'ARCHIVEE' };
    assert.equal(empreinteEspace(preparer(salles, [ajout, retrait])), empreinteEspace(salles));
    const { resumes } = await valide(preparer(salles, [ajout]), [retrait]);
    assert.ok(resumes.includes('Modification de la liste « Statut d\'une réservation » : valeur « Archivée » retirée.'), resumes.join('\n'));
    const court = preparer(salles, []);
    lire(court, DOMAINE).enums.StatutReservation = ['BROUILLON', 'SOUMISE', 'VALIDEE', 'REJETEE', 'ANNULEE'];
    assert.deepEqual(lire(preparer(court, [{ ...retrait, code: 'ANNULEE' }]), DOMAINE).enums.StatutReservation, ['BROUILLON', 'SOUMISE', 'VALIDEE', 'REJETEE']);
  });

  test('supprimerEtat : état inconnu, état de départ', () => {
    refus(salles, { op: 'supprimerEtat', module: M, fonctionnalite: F, code: 'PERDUE' }, 'etat-inconnu');
    refus(salles, { op: 'supprimerEtat', module: M, fonctionnalite: F, code: 'BROUILLON' }, 'etat-de-depart', /un autre départ/);
    assert.ok(preparer(salles, [{ op: 'modifierCycle', module: M, fonctionnalite: F, changements: { initial: 'SOUMISE' } }, { op: 'supprimerEtat', module: M, fonctionnalite: F, code: 'BROUILLON' }]));
  });

  test('supprimerCycle : le cycle part avec ses transitions et ses circuits, l\'attribut d\'état reste', async () => {
    const operation = { op: 'supprimerCycle', module: M, fonctionnalite: F };
    const p = await proposer(salles, [operation]);
    assert.equal(p.espace ? lire(p.espace, WORKFLOW) : undefined, undefined);
    assert.ok(p.changements.some((c) => c.resume === 'Suppression du cycle de vie « Cycle de vie d\'une réservation ».'));
    assert.deepEqual(lire(preparer(salles, [operation]), DOMAINE), lire(salles, DOMAINE));
    refus(preparer(salles, [operation]), operation, 'cycle-inconnu');
  });

  test('modifierCircuit écarte des personnes, dit lesquelles, et les retire ; une relation qui n\'est pas une personne est une anomalie', async () => {
    const change = (depart, excludeApprovers) => valide(depart, [{ op: 'modifierCircuit', module: M, fonctionnalite: F, circuit: C, changements: { excludeApprovers } }]);
    const { espace, resumes } = await change(salles, ['demandeur']);
    assert.deepEqual(lire(espace, WORKFLOW).approvals[C].excludeApprovers, ['demandeur']);
    assert.deepEqual(resumes, ['Circuit d\'approbation « Validation d\'une réservation » : personnes écartées des approbateurs « demandeur » ajoutées.']);
    const retour = await change(espace, null);
    assert.equal(lire(retour.espace, WORKFLOW).approvals[C].excludeApprovers, undefined);
    const p = await proposer(salles, [{ op: 'modifierCircuit', module: M, fonctionnalite: F, circuit: C, changements: { excludeApprovers: ['salle'] } }]);
    assert.ok(JSON.stringify(p).includes('exclusion-invalide'));
  });

  test('circuits : circuit inconnu ou utilisé, dernière étape, étapes réservées', () => {
    refus(salles, { op: 'modifierCircuit', module: M, fonctionnalite: F, circuit: 'inconnu', changements: { label: 'x' } }, 'circuit-inconnu');
    refus(salles, { op: 'modifierCircuit', module: M, fonctionnalite: F, circuit: C, changements: { steps: [] } }, 'propriete-reservee', /ajouterEtapeApprobation/);
    refus(salles, { op: 'supprimerCircuit', module: M, fonctionnalite: F, circuit: C }, 'circuit-utilise', /transition « Valider »/);
    refus(salles, { op: 'supprimerCircuit', module: M, fonctionnalite: F, circuit: 'inconnu' }, 'circuit-inconnu');
    const court = preparer(salles, [ajoutCircuit]);
    refus(court, { op: 'retirerEtapeApprobation', module: M, fonctionnalite: F, circuit: 'circuit-court', position: 0, libelle: 'Gestionnaire' }, 'derniere-etape', /supprimez plutôt le circuit/);
    const cite = preparer(court, [{ op: 'modifierTransition', module: M, fonctionnalite: F, transition: 'rejeter', changements: { approval: 'circuit-court' } }]);
    refus(cite, { op: 'retirerEtapeApprobation', module: M, fonctionnalite: F, circuit: 'circuit-court', position: 0, libelle: 'Gestionnaire' }, 'derniere-etape', /retirez le circuit de la transition qui le cite \(« Rejeter »\), puis supprimez le circuit/);
  });

  test('étapes : désignation gardée par le libellé attendu (position-perimee), positions', () => {
    refus(salles, { op: 'modifierEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 1, libelle: 'Directeur', changements: { timeout: 'P1D' } }, 'position-perimee', /attendue : « Directeur »/);
    // Une autre saisie a déplacé l'étape : la même désignation est périmée au lieu de viser à côté.
    const deplace = preparer(salles, [{ op: 'deplacerEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 2, libelle: 'Directeur', nouvellePosition: 0 }]);
    refus(deplace, { op: 'retirerEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 2, libelle: 'Directeur' }, 'position-perimee');
    refus(salles, { op: 'retirerEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 7, libelle: 'Directeur' }, 'position-perimee');
    refus(salles, { op: 'modifierEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 0, libelle: 'Chef de service', changements: { approver: null } }, 'parametres-invalides');
    refus(salles, { op: 'modifierEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 0, libelle: 'Chef de service', changements: { steps: [] } }, 'propriete-reservee');
    refus(salles, { op: 'modifierEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 0, changements: { timeout: 'P1D' } }, 'parametres-invalides');
    refus(salles, { op: 'deplacerEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 2, libelle: 'Directeur', nouvellePosition: 3 }, 'position-invalide');
    refus(salles, { op: 'deplacerEtapeApprobation', module: M, fonctionnalite: F, circuit: C, position: 2, libelle: 'Directeur', nouvellePosition: 2 }, 'parametres-invalides');
  });
});

describe('rôles, fonctionnalités, écrans, règles', () => {
  test('modifierRole et supprimerRole : propriétés réservées, rôle inconnu', () => {
    for (const cle of ['features', 'entities', 'settings', 'scope', 'for']) {
      refus(salles, { op: 'modifierRole', module: M, role: 'directeur', changements: { [cle]: {} } }, 'propriete-reservee');
    }
    refus(salles, { op: 'modifierRole', module: M, role: 'directeur', changements: { label: null } }, 'parametres-invalides');
    refus(salles, { op: 'modifierRole', module: M, role: 'inconnu', changements: { label: 'x' } }, 'role-inconnu');
    refus(salles, { op: 'supprimerRole', module: M, role: 'inconnu' }, 'role-inconnu');
  });

  test('rôles applicatifs : inclure, retirer, refus', async () => {
    const { espace, resumes } = await valide(salles, [{ op: 'modifierRoleApplication', role: 'gestionnaire-salles', retirer: ['rh-socle:lecteur'], inclure: ['reservations:directeur'] }]);
    assert.deepEqual(lire(espace, 'app.json').roles['gestionnaire-salles'].includes, ['reservations:gestionnaire', 'reservations:directeur']);
    assert.deepEqual(resumes, ['Modification du manifeste du projet : rôle applicatif « Gestionnaire des salles » modifié (inclut désormais « directeur (reservations) », n\'inclut plus « lecteur (rh-socle) »).']);
    refus(salles, { op: 'modifierRoleApplication', role: 'inconnu', changements: { label: 'x' } }, 'role-applicatif-inconnu');
    refus(salles, { op: 'modifierRoleApplication', role: 'agent' }, 'parametres-invalides');
    refus(salles, { op: 'modifierRoleApplication', role: 'agent', retirer: ['reservations:directeur'] }, 'role-non-inclus');
    refus(salles, { op: 'modifierRoleApplication', role: 'agent', inclure: ['reservations:inconnu'] }, 'role-inconnu');
    refus(salles, { op: 'modifierRoleApplication', role: 'agent', inclure: ['inconnu:role'] }, 'role-inconnu');
    refus(salles, { op: 'modifierRoleApplication', role: 'agent', changements: { includes: [] } }, 'propriete-reservee');
    refus(salles, { op: 'supprimerRoleApplication', role: 'inconnu' }, 'role-applicatif-inconnu');
  });

  test('modifierFonctionnalite : nom, menu et API réservés', () => {
    for (const cle of ['name', 'menu', 'api']) refus(salles, { op: 'modifierFonctionnalite', module: M, fonctionnalite: 'gerer-salles', changements: { [cle]: 'x' } }, 'propriete-reservee');
    refus(salles, { op: 'modifierFonctionnalite', module: M, fonctionnalite: 'gerer-salles', changements: { label: null } }, 'parametres-invalides');
  });

  test('supprimerEcran et supprimerRegle : le fichier part, et rules.json vide aussi', () => {
    const depart = preparer(salles, [ajoutEcran, ajoutRegle]);
    const regles = `modules/${M}/features/gerer-salles/rules.json`;
    assert.ok(depart.fichiers.has(regles));
    const { espace } = appliquerOperations(depart, [{ op: 'supprimerEcran', module: M, ecran: 'salle-fiche' }, { op: 'supprimerRegle', module: M, regle: 'sallesActives' }]);
    assert.ok(!espace.fichiers.has(`modules/${M}/features/gerer-salles/screens/salle-fiche.json`));
    assert.ok(!espace.fichiers.has(regles));
    refus(salles, { op: 'supprimerEcran', module: M, ecran: 'inconnu' }, 'ecran-inconnu');
    refus(salles, { op: 'supprimerRegle', module: M, regle: 'inconnue' }, 'regle-inconnue');
  });
});

describe('composants : désignation gardée (décision 14)', () => {
  const ecran = lire(salles, LISTE);
  const bouton = ecran.content[0].heading.content[1];

  test('le composant attendu est celui qui est là : l\'opération passe', () => {
    const { espace } = appliquerOperations(salles, [
      { op: 'modifierComposant', module: M, ecran: 'salle-list', composant: '/content/0/heading/content/1', attendu: bouton, changements: { content: 'Exporter la liste' } },
    ]);
    assert.equal(lire(espace, LISTE).content[0].heading.content[1].button.content, 'Exporter la liste');
    // Un enfant ajouté ou retiré dans un conteneur ne le périme pas : seul son type et ses propriétés propres comptent.
    appliquerOperations(salles, [{ op: 'ajouterComposant', module: M, ecran: 'salle-list', parent: '/content/0', parentAttendu: { heading: { title: 'Salles' } }, composant: { text: { content: 'x' } } }]);
  });

  test('composant changé, déplacé ou disparu : position-perimee', () => {
    const autre = preparer(salles, [{ op: 'modifierComposant', module: M, ecran: 'salle-list', composant: '/content/0/heading/content/1', changements: { content: 'Télécharger' } }]);
    refus(autre, { op: 'retirerComposant', module: M, ecran: 'salle-list', composant: '/content/0/heading/content/1', attendu: bouton }, 'position-perimee', /le composant visé/);
    refus(salles, { op: 'modifierComposant', module: M, ecran: 'salle-list', composant: '/content/0/heading/content/0', attendu: bouton, changements: { content: 'x' } }, 'position-perimee');
    refus(salles, { op: 'deplacerComposant', module: M, ecran: 'salle-list', composant: '/content/0/heading/content/1', attendu: bouton, parent: '/content/0', parentAttendu: { table: {} }, position: 0 }, 'position-perimee', /le conteneur visé/);
    refus(salles, { op: 'ajouterComposant', module: M, ecran: 'salle-list', parent: '/content/0', parentAttendu: { heading: { title: 'Autre' } }, composant: { text: { content: 'x' } } }, 'position-perimee');
    refus(salles, { op: 'retirerComposant', module: M, ecran: 'salle-list', composant: '/content/9', attendu: bouton }, 'position-perimee');
  });
});

describe('versions du catalogue', () => {
  test('modifierVersionCatalogue écrit app.json et chaque dependsOn qui porte une version', async () => {
    const guichet = ouvrirEspace(join(racine, 'examples/guichet-epreuve'), { catalogue: CATALOGUE });
    const { espace, journal } = appliquerOperations(guichet, [{ op: 'modifierVersionCatalogue', dependance: 'rh-socle', version: '^1.5' }]);
    assert.equal(lire(espace, 'app.json').modules.catalog.find((c) => c.name === 'rh-socle').version, '^1.5');
    const locaux = lire(espace, 'app.json').modules.local;
    for (const m of locaux) assert.equal(lire(espace, `modules/${m}/module.json`).dependsOn.find((d) => d.module === 'rh-socle').version, '^1.5', m);
    assert.deepEqual(journal[0].modules, locaux);
    // business-lifecycle n'a pas bougé.
    assert.equal(lire(espace, 'modules/acces/module.json').dependsOn.find((d) => d.module === 'business-lifecycle').version, '^2.0');
    // Le résumé dit la version par fichier, sans « dépendances modifiées ».
    const { comparer } = await import('../src/comparaison.js');
    const resumes = comparer(guichet, espace, { journal }).map((c) => c.resume);
    assert.ok(resumes.includes('Modification de la fiche du module « Accès » : version de la dépendance « rh-socle » : « ^1.4 » → « ^1.5 ».'), resumes.join('\n'));
    assert.ok(!resumes.some((r) => /dépendances modifiées/.test(r)), resumes.join('\n'));
    assert.equal(resumes.filter((r) => /version de la dépendance « rh-socle »/.test(r)).length, locaux.length);
  });

  test('refus : module non déclaré, version absente, non satisfaite, inchangée', () => {
    refus(salles, { op: 'modifierVersionCatalogue', dependance: 'planification', version: '^1.1' }, 'module-inconnu');
    refus(salles, { op: 'modifierVersionCatalogue', dependance: 'rh-socle' }, 'version-obligatoire');
    refus(salles, { op: 'modifierVersionCatalogue', dependance: 'rh-socle', version: ' ' }, 'version-obligatoire');
    refus(salles, { op: 'modifierVersionCatalogue', dependance: 'rh-socle', version: '^2.0' }, 'version-non-satisfaite', /prenez « \^1\.7 »/);
    refus(salles, { op: 'modifierVersionCatalogue', dependance: 'rh-socle', version: '^1.4' }, 'parametres-invalides');
  });
});

describe('besoin : exigences et hypothèses', () => {
  test('ajouterExigence crée requirements.json au besoin ; numéros contrôlés', () => {
    const { espace } = appliquerOperations(salles, [{ op: 'ajouterExigence', identifiant: 'E1', texte: 'Réserver une salle en ligne.' }]);
    assert.deepEqual(lire(espace, 'requirements.json').requirements, [{ id: 'E1', text: 'Réserver une salle en ligne.' }]);
    refus(conges, { op: 'ajouterExigence', identifiant: 'E1', texte: 'x' }, 'identifiant-pris');
    refus(conges, { op: 'ajouterExigence', identifiant: 'H1', texte: 'x' }, 'identifiant-pris');
    refus(conges, { op: 'ajouterExigence', identifiant: 'e100', texte: 'x' }, 'parametres-invalides');
    refus(conges, { op: 'ajouterExigence', identifiant: 'E100', texte: '' }, 'parametres-invalides');
  });

  test('modifierExigence : liens et numéro réservés', () => {
    for (const cle of ['id', 'realizedBy', 'verifiedBy']) refus(conges, { op: 'modifierExigence', identifiant: 'E1', changements: { [cle]: [] } }, 'propriete-reservee');
    refus(conges, { op: 'modifierExigence', identifiant: 'E1', changements: { text: null } }, 'parametres-invalides');
    refus(conges, { op: 'modifierExigence', identifiant: 'E404', changements: { note: 'x' } }, 'exigence-inconnue');
    refus(salles, { op: 'modifierExigence', identifiant: 'E1', changements: { note: 'x' } }, 'exigence-inconnue', /requirements\.json absent/);
  });

  test('supprimerExigence retire aussi son numéro des hypothèses, qui restent', async () => {
    const h = besoinDe(conges).assumptions.find((x) => x.requirements?.length);
    const id = h.requirements[0];
    const { espace } = await valide(conges, [{ op: 'supprimerExigence', identifiant: id }]);
    assert.ok(!besoinDe(espace).requirements.some((x) => x.id === id));
    assert.ok(!(besoinDe(espace).assumptions.find((x) => x.id === h.id).requirements ?? []).includes(id));
    refus(conges, { op: 'supprimerExigence', identifiant: 'E404' }, 'exigence-inconnue');
  });

  test('deplacerExigence change la place, jamais le numéro', async () => {
    const { espace } = await valide(conges, [{ op: 'deplacerExigence', identifiant: 'E3', position: 0 }]);
    assert.deepEqual(besoinDe(espace).requirements.slice(0, 3).map((x) => x.id), ['E3', 'E1', 'E2']);
    refus(conges, { op: 'deplacerExigence', identifiant: 'E3', position: 99 }, 'position-invalide');
  });

  test('modifierEnonce écrit, remplace ou retire le texte du besoin, en tête du fichier', async () => {
    const { espace } = appliquerOperations(salles, [{ op: 'modifierEnonce', texte: ' Réserver une salle. ' }]);
    assert.equal(besoinDe(espace).statement, 'Réserver une salle.');
    const sans = (await valide(conges, [{ op: 'modifierEnonce', texte: null }])).espace;
    assert.equal(besoinDe(sans).statement, undefined);
    refus(conges, { op: 'modifierEnonce', texte: '  ' }, 'parametres-invalides');
  });

  test('modifierHypothese et supprimerHypothese : une hypothèse tranchée garde son texte et reste', async () => {
    const { espace: base } = appliquerOperations(conges, [{ op: 'ajouterHypothese', identifiant: 'H90', texte: 'Un stagiaire ne pose pas de congé.', origine: 'analyst' }]);
    const { espace } = await valide(base, [{ op: 'modifierHypothese', identifiant: 'H90', changements: { text: 'Un stagiaire pose des congés.', requirements: ['E1'] } }]);
    assert.deepEqual(besoinDe(espace).assumptions.find((x) => x.id === 'H90').requirements, ['E1']);
    const vide = appliquerOperations(espace, [{ op: 'modifierHypothese', identifiant: 'H90', changements: { requirements: [] } }]).espace;
    assert.ok(!('requirements' in besoinDe(vide).assumptions.find((x) => x.id === 'H90')));
    refus(base, { op: 'modifierHypothese', identifiant: 'H90', changements: { requirements: ['E404'] } }, 'exigence-inconnue');
    refus(base, { op: 'modifierHypothese', identifiant: 'H90', changements: { status: 'confirmed' } }, 'propriete-reservee');
    const { espace: tranchee } = appliquerOperations(base, [{ op: 'rejeterHypothese', identifiant: 'H90' }]);
    refus(tranchee, { op: 'modifierHypothese', identifiant: 'H90', changements: { text: 'x' } }, 'hypothese-tranchee');
    refus(tranchee, { op: 'supprimerHypothese', identifiant: 'H90' }, 'hypothese-tranchee');
    appliquerOperations(tranchee, [{ op: 'modifierHypothese', identifiant: 'H90', changements: { requirements: ['E2'] } }]);
    assert.ok(!besoinDe(appliquerOperations(base, [{ op: 'supprimerHypothese', identifiant: 'H90' }]).espace).assumptions.some((x) => x.id === 'H90'));
  });

  test('une hypothèse se relie et se délie comme une exigence', async () => {
    const h = besoinDe(conges).assumptions.find((x) => x.realizedBy?.length);
    const element = h.realizedBy[0];
    const { espace } = await valide(conges, [{ op: 'delierExigence', identifiant: h.id, element }]);
    await valide(espace, [{ op: 'lierExigence', identifiant: h.id, element }]);
  });

  test('lierExigence et delierExigence : élément ou scénario, existants, sans doublon', async () => {
    const { espace } = await valide(conges, [{ op: 'lierExigence', identifiant: 'E3', scenario: 'conges:solde-insuffisant' }]);
    assert.ok(lire(espace, 'requirements.json').requirements.find((e) => e.id === 'E3').verifiedBy.includes('conges:solde-insuffisant'));
    refus(conges, { op: 'lierExigence', identifiant: 'E1', element: 'conges:entities.DemandeConge' }, 'deja-lie');
    refus(conges, { op: 'lierExigence', identifiant: 'E1', element: 'conges:entities.Inconnue' }, 'reference-inconnue');
    refus(conges, { op: 'lierExigence', identifiant: 'E1', element: 'conges:entities.DemandeConge.attributes.inconnu' }, 'reference-inconnue');
    refus(conges, { op: 'lierExigence', identifiant: 'E1', element: 'DemandeConge' }, 'reference-inconnue');
    refus(conges, { op: 'lierExigence', identifiant: 'E1', scenario: 'conges:inconnu' }, 'reference-inconnue');
    refus(conges, { op: 'lierExigence', identifiant: 'E1' }, 'parametres-invalides');
    refus(conges, { op: 'lierExigence', identifiant: 'E1', element: 'conges:entities.DemandeConge', scenario: 'conges:demande-nominale' }, 'parametres-invalides');
    refus(conges, { op: 'delierExigence', identifiant: 'E1', element: 'conges:enums.TypeConge' }, 'lien-inconnu');
    // Un module du catalogue déclaré est admis tel quel.
    appliquerOperations(conges, [{ op: 'lierExigence', identifiant: 'E1', element: 'rh-socle:entities.Agent' }]);
  });

  test('ajouterHypothese : toujours à confirmer, origine analyste par défaut', () => {
    const { espace } = appliquerOperations(conges, [{ op: 'ajouterHypothese', identifiant: 'H99', texte: 'x' }]);
    assert.deepEqual(lire(espace, 'requirements.json').assumptions.at(-1), { id: 'H99', text: 'x', origin: 'analyst', status: 'toConfirm' });
    refus(conges, { op: 'ajouterHypothese', identifiant: 'H99', texte: 'x', origine: 'ia' }, 'parametres-invalides');
    refus(conges, { op: 'ajouterHypothese', identifiant: 'H1', texte: 'x' }, 'identifiant-pris');
  });
});

describe('assistant : périmètre, suppressions et gardes', () => {
  test('les retraits sont signalés « suppression »', async () => {
    const depart = preparer(salles, [ajoutEcran, ajoutRoleApplication]);
    const p = await preparerProposition(depart, { demande: 'nettoyer', perimetre: [{ application: true }, { module: M }], operations: [
      { op: 'supprimerEcran', module: M, ecran: 'salle-fiche' },
      { op: 'retirerContrainte', module: M, entite: 'Reservation', position: 1, attendue: contrainte(salles, 1) },
      { op: 'modifierRoleApplication', role: 'observateur', changements: { label: 'Lecteur' } },
      { op: 'modifierRoleApplication', role: 'gestionnaire-salles', retirer: ['rh-socle:lecteur'] },
      { op: 'supprimerRoleApplication', role: 'observateur' },
    ] });
    assert.deepEqual(p.lignes.map((l) => l.signalements.includes('suppression')), [true, true, false, true, true]);
  });

  test('un scénario tenu à l\'écart ne se lie ni ne se délie par l\'assistant', () => {
    const tenu = { op: 'lierExigence', identifiant: 'E1', scenario: 'conges:solde-cas-limites' };
    assert.throws(() => verifierPourAssistant({ operations: [tenu] }, conges), (e) => e.code === 'reference-inconnue' && /n'existe pas dans le module « conges »/.test(e.message));
    assert.throws(() => verifierPourAssistant({ operations: [{ ...tenu, op: 'delierExigence', identifiant: 'E2' }] }, conges), (e) => e.code === 'reference-inconnue');
    verifierPourAssistant({ operations: [{ op: 'lierExigence', identifiant: 'E3', scenario: 'conges:solde-insuffisant' }] }, conges);
  });

  test('l\'assistant prend ses hypothèses à son nom, à confirmer', () => {
    assert.throws(() => verifierPourAssistant({ operations: [{ op: 'ajouterHypothese', identifiant: 'H99', texte: 'x' }] }, conges), (e) => e.code === 'parametres-invalides' && /origine « assistant »/.test(e.message));
    assert.throws(() => verifierPourAssistant({ operations: [{ op: 'ajouterHypothese', identifiant: 'H99', texte: 'x', origine: 'analyst' }] }, conges));
    verifierPourAssistant({ operations: [{ op: 'ajouterHypothese', identifiant: 'H99', texte: 'x', origine: 'assistant' }] }, conges);
  });
});
