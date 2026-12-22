// Opérations typées du type « service » (module integrations) et son résumé en phrase.
// Chargées par l'outillage de defar comme le validateur et le traducteur (docs/types-elements.md,
// « Opérations et migrations ») ; exposées à l'assistant sous les noms service.declarerService,
// service.modifierService, service.importerContrat et service.choisirOperations (docs/conception-primitives.md, section 14.3).
// Fonctions pures : elles rendent l'élément et le contrat réduit (fichier annexe que l'élément cite) ;
// l'outillage les écrit dans une proposition tracée. Le contrat publié par le fournisseur est importé par
// lib/import.js (YAML, OpenAPI 3.0, allOf), puis contrôlé par lib/contrat.js (sous-ensemble admis).
import { limiterContrat, reduireContrat } from '../lib/import.js';

const CONTRAT = { type: 'string', description: 'Texte du contrat publié par le fournisseur (OpenAPI 3.0 ou 3.1, JSON ou YAML), tel quel : l\'outillage le réduit et le convertit' };
const OPERATIONS = { type: 'array', minItems: 1, items: { type: 'string' }, description: 'Opérations du contrat utilisées par l\'application, par leur operationId (ex. ["declarerAbsence"])' };

export default {
  declarerService: {
    label: 'Déclarer un service externe',
    description: 'Déclare un service appelé par l\'application (élément de type service) et importe son contrat : seules les opérations choisies sont gardées, dans contracts/<élément>.openapi.json. L\'adresse et les secrets viennent de la configuration, jamais du modèle.',
    cree: true,
    parametres: {
      label: { type: 'string', description: 'Nom du service pour l\'analyste (ex. SIRH de la direction)' },
      description: { type: 'string', description: 'Ce que fait le service pour l\'application' },
      contrat: CONTRAT,
      operations: OPERATIONS,
      delai: { type: 'string', description: 'Durée maximale d\'une tentative, de PT1S à PT60S (défaut PT10S)' },
      tentatives: { type: 'integer', minimum: 0, maximum: 20, description: 'Nouvelles tentatives après la première (défaut 5 : environ cinq heures avant l\'échec définitif)' },
      auth: { description: 'À donner seulement si le contrat ne dit pas l\'authentification : none, bearer, basic, oauth2ClientCredentials ou { "apiKey": "<en-tête>" }' },
    },
    obligatoires: ['label', 'contrat', 'operations'],
    appliquer(element, params, ctx) {
      const fichier = `contracts/${ctx.element}.openapi.json`;
      const { contrat, compteRendu } = reduireContrat(params.contrat, params.operations, ctx);
      return {
        element: {
          type: 'service',
          label: params.label,
          ...(params.description ? { description: params.description } : {}),
          contract: fichier,
          ...(params.auth !== undefined ? { auth: params.auth } : {}),
          ...(params.delai !== undefined ? { timeout: params.delai } : {}),
          ...(params.tentatives !== undefined ? { retries: params.tentatives } : {}),
        },
        fichiers: { [fichier]: contrat },
        compteRendu,
      };
    },
  },

  modifierService: {
    label: 'Modifier les réglages d\'un service',
    description: 'Change le libellé, la description, la durée d\'attente ou le nombre de nouvelles tentatives d\'un service ; null revient au défaut. L\'adresse et les secrets viennent de la configuration.',
    parametres: {
      changements: {
        type: 'object',
        description: 'Ce qui change : label, description, delai (PT1S à PT60S), tentatives',
        properties: { label: { type: 'string' }, description: { type: ['string', 'null'] }, delai: { type: ['string', 'null'] }, tentatives: { type: ['integer', 'null'], minimum: 0, maximum: 20 } },
        additionalProperties: false,
        minProperties: 1,
      },
    },
    obligatoires: ['changements'],
    appliquer(element, { changements }) {
      const cles = { label: 'label', description: 'description', delai: 'timeout', tentatives: 'retries' };
      const suivant = { ...element };
      for (const [cle, valeur] of Object.entries(changements)) {
        if (valeur === null) delete suivant[cles[cle]]; else suivant[cles[cle]] = valeur;
      }
      return suivant;
    },
  },

  importerContrat: {
    label: 'Importer le contrat d\'un service',
    description: 'Remplace le contrat réduit d\'un service par celui tiré d\'un contrat publié par le fournisseur (nouvelle version, autres opérations) ; le service garde son nom et ses réglages.',
    parametres: { contrat: CONTRAT, operations: OPERATIONS },
    obligatoires: ['contrat', 'operations'],
    appliquer(element, params, ctx) {
      const { contrat, compteRendu } = reduireContrat(params.contrat, params.operations, ctx);
      return { element, fichiers: { [element.contract]: contrat }, compteRendu };
    },
  },

  choisirOperations: {
    label: 'Choisir les opérations d\'un service',
    description: 'Réduit le contrat d\'un service à certaines de ses opérations (pour en reprendre une écartée, importer à nouveau le contrat du fournisseur : importerContrat).',
    parametres: { operations: OPERATIONS },
    obligatoires: ['operations'],
    appliquer(element, params, ctx) {
      let actuel;
      try {
        actuel = JSON.parse(ctx.lireFichier(element.contract));
      } catch (e) {
        ctx.erreur('contrat-illisible', `le contrat « ${element.contract} » du service est illisible : ${e.message}`);
      }
      const { contrat, compteRendu } = limiterContrat(actuel, params.operations, ctx);
      return { element, fichiers: { [element.contract]: contrat }, compteRendu };
    },
  },

  /** Phrase de l'analyste : le service, ce qu'on lui demande, sa patience avant l'échec définitif. */
  resumer(service, ctx) {
    let operations = [];
    try {
      const contrat = JSON.parse(ctx.lireFichier(service.contract));
      for (const item of Object.values(contrat.paths ?? {})) {
        for (const op of Object.values(item ?? {})) {
          if (op?.operationId) operations.push(op.summary ? op.summary.charAt(0).toLowerCase() + op.summary.slice(1) : op.operationId);
        }
      }
    } catch {
      operations = [];
    }
    const tentatives = service.retries ?? 5;
    const patience = tentatives === 0
      ? 'un appel qui échoue n\'est pas retenté'
      : `un appel qui échoue est retenté ${tentatives} fois, ${ctx.dureeAvantEchec(tentatives)}, avant l'échec définitif`;
    const quoi = operations.length ? `l'application lui demande de ${operations.join(', ')}` : 'aucune opération n\'est lue dans son contrat';
    return `Service externe « ${service.label} » : ${quoi} ; ${patience}.`;
  },
};
