// Cadrage des exemples 9.1 et 9.2 de docs/conception-primitives.md (classement nocturne des brouillons
// périmés ; déclaration de l'absence au SIRH) par des opérations typées seulement : opérations du noyau
// (ajouterDependance, ajouterRegle, ajouterTransition, ajouterEvenement, ajouterAbonnement, ajouterApi,
// definirSimulation…) et opérations des types du catalogue (job.planifier, service.declarerService). Aucune
// opération générique (ajouter, remplacer, supprimer). Utilisé par tests/primitives-outillage.test.js, qui
// fait jouer ces propositions au moteur « simulé » de l'assistant sur conges d'avant l'étape 7 et compare le
// résultat aux fichiers de examples/conges.
import { readFileSync } from 'node:fs';

export const CONTRAT_FOURNISSEUR = readFileSync(new URL('./sirh-fournisseur.openapi.yaml', import.meta.url), 'utf8');

const M = 'conges';
const SAISIR = 'saisir-demandes';
const VALIDER = 'valider-demandes';

/** 9.1 : chaque nuit, un brouillon dont la date de début est passée est classé sans suite. */
export const PROPOSITION_9_1 = {
  demande: 'Chaque nuit, classer sans suite les brouillons dont la date de début est passée.',
  perimetre: [{ module: M }, { application: true }],
  operations: [
    { op: 'ajouterDependance', module: M, dependance: 'planification', version: '^1.0', utilise: ['elementTypes.job'], pourquoi: 'un traitement planifié vient du module planification' },
    {
      op: 'ajouterRegle', module: M, fonctionnalite: SAISIR, regle: 'brouillonsPerimes', pourquoi: 'retenir les brouillons périmés',
      definition: {
        label: 'Brouillons dont la date de début est passée',
        description: 'Demande en brouillon dont la date de début est strictement antérieure à aujourd\'hui : un brouillon qui commence aujourd\'hui n\'est pas encore périmé.',
        usage: 'filter', entity: 'DemandeConge',
        expr: { and: [{ '==': [{ var: 'statut' }, 'BROUILLON'] }, { '<': [{ var: 'dateDebut' }, { today: [] }] }] },
      },
    },
    { op: 'ajouterTransition', module: M, fonctionnalite: SAISIR, transition: { id: 'classer', label: 'Classer sans suite', from: 'BROUILLON', to: 'ANNULEE', system: true }, pourquoi: 'classer sans suite, par le système seul' },
    {
      op: 'ajouterEvenement', module: M, evenement: 'DemandePerimee', label: 'Demande périmée', entite: 'DemandeConge',
      description: 'Un brouillon dont la date de début est passée, relevé par le classement de nuit.',
      charge: { dateDebut: { type: 'date', from: 'dateDebut' } }, pourquoi: 'le traitement émet un événement par brouillon périmé',
    },
    { op: 'ajouterAbonnement', module: M, fonctionnalite: SAISIR, abonnement: 'classer-brouillon-perime', label: 'Classer sans suite un brouillon périmé', evenement: 'DemandePerimee', reaction: { transition: 'classer' }, pourquoi: 'la réaction classe la demande' },
    {
      op: 'job.planifier', module: M, fonctionnalite: SAISIR, element: 'classement', label: 'Classer les brouillons périmés',
      description: 'Chaque nuit, un brouillon dont la date de début est passée est classé sans suite.',
      periodicite: { daily: '02:00' }, evenement: 'DemandePerimee', pourChaque: { entite: 'DemandeConge', filtre: 'brouillonsPerimes' },
      pourquoi: 'chaque nuit',
    },
  ],
};

/** 9.2 : une demande validée est déclarée au SIRH ; sa référence est rangée ; la DRH est prévenue d'un échec. */
export const PROPOSITION_9_2 = {
  demande: 'Déclarer au SIRH chaque demande validée, ranger la référence qu\'il rend, et prévenir la DRH si la déclaration échoue.',
  perimetre: [{ module: M }, { application: true }],
  operations: [
    { op: 'ajouterDependance', module: M, dependance: 'integrations', version: '^1.0', utilise: ['elementTypes.service'], pourquoi: 'un service externe vient du module integrations' },
    {
      op: 'ajouterAttribut', module: M, entite: 'DemandeConge', attribut: 'referenceSirh', pourquoi: 'ranger la référence rendue par le SIRH',
      definition: { type: 'text', readOnly: true, label: 'Référence SIRH', description: 'Référence de l\'absence rendue par le SIRH de la direction quand il accepte la déclaration.' },
    },
    {
      op: 'modifierTransition', module: M, fonctionnalite: SAISIR, transition: 'valider', pourquoi: 'la validation émet l\'événement qui déclenche la déclaration',
      changements: { onComplete: [{ notify: { to: { var: 'agent' }, template: 'demande-validee' } }, { emit: 'DemandeValidee' }] },
    },
    {
      op: 'ajouterEvenement', module: M, evenement: 'DemandeValidee', label: 'Demande validée', entite: 'DemandeConge',
      description: 'Une demande a franchi tout le circuit de validation.', pourquoi: 'déclencher la déclaration',
      charge: {
        agent: { type: 'text', from: 'agent', required: true, description: 'Matricule de l\'agent (clé métier)' },
        type: { type: 'enum', from: 'type', required: true },
        dateDebut: { type: 'date', from: 'dateDebut', required: true },
        dateFin: { type: 'date', from: 'dateFin', required: true },
      },
    },
    {
      op: 'ajouterEvenement', module: M, evenement: 'AbsenceDeclaree', label: 'Absence déclarée au SIRH', entite: 'DemandeConge',
      description: 'Le SIRH a accepté la déclaration de l\'absence et rendu sa référence.', charge: { referenceSirh: { type: 'text' } }, pourquoi: 'issue réussie de l\'appel',
    },
    {
      op: 'ajouterEvenement', module: M, evenement: 'DeclarationAbsenceEchouee', label: 'Déclaration au SIRH échouée', entite: 'DemandeConge',
      description: 'Le SIRH a refusé la déclaration, ou est resté indisponible après toutes les tentatives.',
      charge: { matricule: { type: 'text' }, debut: { type: 'date' }, fin: { type: 'date' } }, pourquoi: 'échec définitif de l\'appel',
    },
    {
      op: 'service.declarerService', module: M, fonctionnalite: VALIDER, element: 'sirh', label: 'SIRH de la direction',
      description: 'Système d\'information des ressources humaines : reçoit la déclaration des absences validées et rend leur référence.',
      contrat: CONTRAT_FOURNISSEUR, operations: ['declarerAbsence'], delai: 'PT10S', tentatives: 5, pourquoi: 'le SIRH est appelé par l\'application',
    },
    { op: 'ajouterApi', module: M, fonctionnalite: VALIDER, api: { id: 'ranger-reference-sirh', label: 'Ranger la référence du SIRH', operation: 'update', entity: 'DemandeConge', fields: ['referenceSirh'] }, pourquoi: 'ranger la référence sur la demande' },
    {
      op: 'ajouterNotification', module: M, notification: 'declaration-sirh-echouee', pourquoi: 'prévenir la DRH',
      definition: {
        label: 'Déclaration au SIRH échouée', event: 'DeclarationAbsenceEchouee',
        subject: 'La déclaration au SIRH de l\'absence de {{matricule}} a échoué',
        body: 'La déclaration au SIRH de l\'absence de {{matricule}} du {{debut}} au {{fin}} a échoué ; elle reste dans la file des appels en échec.',
      },
    },
    {
      op: 'ajouterAbonnement', module: M, fonctionnalite: VALIDER, abonnement: 'declarer-absence-sirh', label: 'Déclarer l\'absence au SIRH', evenement: 'DemandeValidee', pourquoi: 'déclarer chaque demande validée',
      reaction: {
        callService: {
          service: 'sirh', operation: 'declarerAbsence',
          with: { matricule: { var: 'agent' }, debut: { var: 'dateDebut' }, fin: { var: 'dateFin' }, nature: { var: 'type' } },
          onSuccess: { emit: 'AbsenceDeclaree', payload: { referenceSirh: '/reference' } },
          onFailure: { emit: 'DeclarationAbsenceEchouee' },
        },
      },
    },
    { op: 'ajouterAbonnement', module: M, fonctionnalite: VALIDER, abonnement: 'ranger-reference-sirh', label: 'Ranger la référence du SIRH sur la demande', evenement: 'AbsenceDeclaree', reaction: { callApi: 'ranger-reference-sirh' }, pourquoi: 'ranger la référence' },
    { op: 'ajouterAbonnement', module: M, fonctionnalite: VALIDER, abonnement: 'prevenir-drh-declaration', label: 'Prévenir la DRH d\'une déclaration échouée', evenement: 'DeclarationAbsenceEchouee', reaction: { notify: { to: { role: 'drh' }, template: 'declaration-sirh-echouee' } }, pourquoi: 'prévenir la DRH' },
    { op: 'definirSimulation', module: M, service: 'sirh', operation: 'declarerAbsence', reponse: { status: 201, body: { reference: 'ABS-2027-0001' } }, pourquoi: 'en essai, le SIRH accepte' },
  ],
};

/**
 * Scripts du moteur simulé, un par demande de l'analyste : lire le projet et le catalogue (où l'assistant
 * trouve les opérations des types), puis proposer. L'analyste accepte entre les deux (une proposition se
 * prépare sur l'état courant du projet).
 */
export const SCRIPT_9_1 = [
  { outil: 'projet_resume', entree: {} },
  { outil: 'catalogue_resume', entree: {} },
  { outil: 'proposer', entree: PROPOSITION_9_1 },
  { reponse: 'Une proposition : le classement nocturne des brouillons périmés (9.1).' },
];
export const SCRIPT_9_2 = [
  { outil: 'projet_resume', entree: {} },
  { outil: 'proposer', entree: PROPOSITION_9_2 },
  { reponse: 'Une proposition : la déclaration des demandes validées au SIRH (9.2).' },
];
