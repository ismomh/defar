// Types d'éléments des modules du catalogue planification (job) et integrations (service) :
// validateurs et traducteurs appelés directement, avec un contexte factice. Le branchement dans le
// validateur global et la résolution est l'étape 2 (docs/conception-primitives.md, section 19).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerAjv, valider, formaterErreurs } from '../src/schemas.js';
import verifierJob from '../examples/catalogue/planification/validators/job.js';
import traduireJob, { periodicite } from '../examples/catalogue/planification/resolvers/job.js';
import verifierService from '../examples/catalogue/integrations/validators/service.js';
import traduireService from '../examples/catalogue/integrations/resolvers/service.js';
import { analyserContrat, motifAdmis } from '../examples/catalogue/integrations/lib/contrat.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const ajv = creerAjv();
for (const chemin of ['planification/schemas/job.schema.json', 'integrations/schemas/service.schema.json']) {
  ajv.addSchema(JSON.parse(readFileSync(join(racine, 'examples/catalogue', chemin), 'utf8')));
}
const SORTIE_TRADUCTEUR = 'https://fabrique.local/schemas/primitives/v1.json';

/** Gel en profondeur : une modification de l'élément ou du contexte par un traducteur lève une exception. */
function geler(valeur) {
  if (valeur && typeof valeur === 'object') {
    for (const v of Object.values(valeur)) geler(v);
    Object.freeze(valeur);
  }
  return valeur;
}

/** Contexte factice du validateur d'un type : module « conges », anomalies consignées. */
function contexteValidation({ fichier = 'modules/conges/features/saisir-demandes/classement.json', evenements = {}, entites = ['DemandeConge'], fichiers = {} } = {}) {
  const anomalies = [];
  const noter = (gravite) => (code, chemin, message) => anomalies.push({ gravite, code, chemin: `/${chemin.join('/')}`, message });
  const ctx = {
    fichier,
    module: 'conges',
    anomalies,
    appelsRegle: [],
    verifierEntite: (nom, chemin) => (entites.includes(nom) ? {} : (noter('erreur')('reference-inconnue', chemin, nom), null)),
    verifierRegle: (ref, chemin, attentes) => { ctx.appelsRegle.push({ ref, chemin, attentes }); return true; },
    verifierEvenement: (nom, chemin) => (evenements[nom] ? true : (noter('erreur')('evenement-inconnu', chemin, nom), false)),
    evenement: (nom) => evenements[nom] ?? null,
    lireFichier: (chemin) => {
      if (!(chemin in fichiers)) throw new Error(`fichier introuvable : ${chemin}`);
      return fichiers[chemin];
    },
    erreur: noter('erreur'),
    avertissement: noter('avertissement'),
  };
  return ctx;
}

/** Contexte factice d'un traducteur (docs/types-elements.md, « Traducteur »). */
function contexteTraduction({ id = 'conges:saisir-demandes/classement', fichiers = {} } = {}) {
  const [module, reste] = id.split(':');
  const feature = `${module}:${reste.split('/')[0]}`;
  return geler({
    id, module, feature, fichier: `modules/${module}/features/${reste}.json`, version: 1,
    qualifier: (nom) => (nom.includes(':') ? nom : `${module}:${nom}`),
    qualifierRegle: (ref) => (ref.includes(':') ? ref : `${module}:${ref}`),
    expression: (expr) => expr,
    domaine: {},
    lireFichier: (chemin) => {
      if (!(chemin in fichiers)) throw new Error(`fichier introuvable : ${chemin}`);
      return fichiers[chemin];
    },
  });
}

const codes = (ctx) => ctx.anomalies.map((a) => `${a.code} ${a.chemin}`);

// ------------------------------------------------------------------ job

const JOB = {
  $schema: 'https://fabrique.local/catalogue/planification/schemas/job/v1.json',
  type: 'job',
  label: 'Classer les brouillons périmés',
  schedule: { daily: '02:00' },
  emit: 'DemandePerimee',
  forEach: { entity: 'DemandeConge', filter: 'brouillonsPerimes' },
};
const EVENEMENTS = {
  DemandePerimee: { version: 1, entity: 'DemandeConge' },
  RelanceHebdomadaire: { version: 1 },
};

describe('type job (planification) : validateur', () => {
  test('un job correct ne produit aucune anomalie et demande une règle filter de son entité', () => {
    const ctx = contexteValidation({ evenements: EVENEMENTS });
    assert.deepEqual(verifierJob(JOB, ctx), {});
    assert.deepEqual(ctx.anomalies, []);
    assert.deepEqual(ctx.appelsRegle, [{ ref: 'brouillonsPerimes', chemin: ['forEach', 'filter'], attentes: { usage: 'filter', entity: 'DemandeConge' } }]);
  });

  test('nom de fichier hors kebab-case : nom-d-element-invalide', () => {
    const ctx = contexteValidation({ evenements: EVENEMENTS, fichier: 'modules/conges/features/saisir-demandes/Classement_Nuit.json' });
    verifierJob(JOB, ctx);
    assert.deepEqual(codes(ctx), ['nom-d-element-invalide /']);
  });

  test('événement non déclaré : signalé par le noyau (evenement-inconnu), sans autre anomalie', () => {
    const ctx = contexteValidation({ evenements: {} });
    verifierJob(JOB, ctx);
    assert.deepEqual(codes(ctx), ['evenement-inconnu /emit']);
  });

  test("avec forEach, l'événement doit avoir l'entité de forEach", () => {
    const ctx = contexteValidation({ evenements: { DemandePerimee: { version: 1 } } });
    verifierJob(JOB, ctx);
    assert.deepEqual(codes(ctx), ['evenement-de-minuteur-invalide /emit']);
  });

  test("sans forEach, l'événement ne doit pas avoir d'entité", () => {
    const ctx = contexteValidation({ evenements: EVENEMENTS });
    verifierJob({ ...JOB, forEach: undefined }, ctx);
    assert.deepEqual(codes(ctx), ['evenement-de-minuteur-invalide /emit']);
    const ctx2 = contexteValidation({ evenements: EVENEMENTS });
    verifierJob({ type: 'job', label: 'Relancer', schedule: { every: 'PT1H' }, emit: 'RelanceHebdomadaire' }, ctx2);
    assert.deepEqual(ctx2.anomalies, []);
  });

  test("entité de forEach inconnue : une seule anomalie, pas d'incohérence d'événement", () => {
    const ctx = contexteValidation({ evenements: EVENEMENTS, entites: [] });
    verifierJob(JOB, ctx);
    assert.deepEqual(codes(ctx), ['reference-inconnue /forEach/entity']);
  });

  test("contexte d'aujourd'hui (sans evenement) : pas d'échec, contrôle de l'entité de l'événement différé", () => {
    const ctx = contexteValidation({ evenements: { DemandePerimee: { version: 1 } } });
    delete ctx.evenement;
    verifierJob(JOB, ctx);
    assert.deepEqual(ctx.anomalies, []);
  });
});

describe('type job (planification) : traducteur', () => {
  test('rend un minuteur conforme à la sortie de traducteur, références qualifiées', () => {
    const sortie = traduireJob(geler(structuredClone(JOB)), contexteTraduction());
    const { valide, erreurs } = valider(ajv, SORTIE_TRADUCTEUR, sortie);
    assert.ok(valide, formaterErreurs(erreurs));
    assert.deepEqual(sortie, {
      timers: [{
        id: 'conges:saisir-demandes/classement', module: 'conges', feature: 'conges:saisir-demandes',
        label: 'Classer les brouillons périmés', schedule: { frequency: 'daily', at: '02:00' },
        emit: 'conges:DemandePerimee', forEach: { entity: 'conges:DemandeConge', filter: 'conges:brouillonsPerimes' },
      }],
    });
  });

  test('périodicités : jours de la semaine numérotés de 1 (lundi) à 7, dernier jour du mois = -1, every → interval', () => {
    assert.deepEqual(periodicite({ weekly: { day: 'monday', at: '07:30' } }), { frequency: 'weekly', day: 1, at: '07:30' });
    assert.deepEqual(periodicite({ weekly: { day: 'sunday', at: '07:30' } }), { frequency: 'weekly', day: 7, at: '07:30' });
    assert.deepEqual(periodicite({ monthly: { day: 'last', at: '23:00' } }), { frequency: 'monthly', day: -1, at: '23:00' });
    assert.deepEqual(periodicite({ monthly: { day: 28, at: '00:00' } }), { frequency: 'monthly', day: 28, at: '00:00' });
    assert.deepEqual(periodicite({ every: 'PT15M' }), { frequency: 'interval', every: 'PT15M' });
  });

  test('déterministe et sans effet sur ses entrées (élément et contexte gelés en profondeur)', () => {
    const element = geler({ ...structuredClone(JOB), description: 'Chaque nuit.', schedule: { monthly: { day: 'last', at: '23:00' } } });
    const a = traduireJob(element, contexteTraduction());
    const b = traduireJob(geler(structuredClone(element)), contexteTraduction());
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.ok(valider(ajv, SORTIE_TRADUCTEUR, a).valide);
  });
});

// ------------------------------------------------------------------ service

const CONTRAT_SIRH = {
  openapi: '3.1.0',
  info: { title: 'SIRH', version: '1.0' },
  servers: [{ url: 'https://sirh.example/api' }],
  security: [{ sirhOauth: [] }],
  paths: {
    '/absences': {
      post: {
        operationId: 'declarerAbsence',
        requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Absence' } } } },
        responses: {
          202: { description: 'acceptée' },
          201: { description: 'créée', content: { 'application/json': { schema: { type: 'object', properties: { reference: { type: 'string' } } } } } },
          400: { description: 'refusée' },
        },
      },
    },
    '/absences/{reference}': {
      parameters: [{ name: 'reference', in: 'path', required: true, schema: { type: 'string', pattern: '^ABS-[0-9]{4}-[0-9]{4}$' } }],
      get: {
        operationId: 'lireAbsence',
        parameters: [{ name: 'champs', in: 'query', schema: { type: 'array', items: { type: 'string' } } }],
        responses: { 200: { $ref: '#/components/responses/Absence' } },
      },
      delete: { responses: { 204: { description: 'supprimée' } } },
    },
  },
  components: {
    schemas: {
      Absence: {
        type: 'object', required: ['matricule', 'debut', 'fin'], additionalProperties: false,
        properties: {
          matricule: { type: 'string', example: 'A001' },
          debut: { type: 'string', format: 'date' },
          fin: { type: 'string', format: 'date' },
          nature: { $ref: '#/components/schemas/Nature' },
        },
      },
      Nature: { type: 'string', enum: ['ANNUEL', 'MALADIE', 'EXCEPTIONNEL'], description: 'Nature de l\'absence' },
    },
    responses: { Absence: { description: 'absence', content: { 'application/json': { schema: { $ref: '#/components/schemas/Absence' } } } } },
    securitySchemes: { sirhOauth: { type: 'oauth2', flows: { clientCredentials: { tokenUrl: 'https://sirh.example/oauth/token', scopes: {} } } } },
  },
};
const SERVICE = {
  $schema: 'https://fabrique.local/catalogue/integrations/schemas/service/v1.json',
  type: 'service', label: 'SIRH de la direction', contract: 'contracts/sirh.openapi.json',
};
const avecContrat = (contrat) => ({ 'contracts/sirh.openapi.json': typeof contrat === 'string' ? contrat : JSON.stringify(contrat) });
const modifie = (modifier) => { const c = structuredClone(CONTRAT_SIRH); modifier(c); return c; };

function verifier(element, contrat, fichier = 'modules/conges/features/valider-demandes/sirh.json') {
  const ctx = contexteValidation({ fichier, fichiers: avecContrat(contrat) });
  verifierService(element, ctx);
  return ctx;
}

describe('type service (integrations) : validateur', () => {
  test("un service correct ne produit qu'un avertissement : l'opération sans operationId", () => {
    assert.deepEqual(codes(verifier(SERVICE, CONTRAT_SIRH)), ['operation-sans-identifiant /contract']);
  });

  test('nom de fichier hors kebab-case : nom-d-element-invalide', () => {
    const ctx = verifier(SERVICE, modifie((c) => { delete c.paths['/absences/{reference}'].delete; }), 'modules/conges/features/valider-demandes/SIRH.json');
    assert.deepEqual(codes(ctx), ['nom-d-element-invalide /']);
  });

  test('contrat absent, JSON illisible ou sans paths : contrat-illisible', () => {
    const ctx = contexteValidation({ fichier: 'x/sirh.json', fichiers: {} });
    verifierService(SERVICE, ctx);
    assert.deepEqual(codes(ctx), ['contrat-illisible /contract']);
    assert.deepEqual(codes(verifier(SERVICE, '{ pas du json')), ['contrat-illisible /contract']);
    assert.deepEqual(codes(verifier(SERVICE, { openapi: '3.1.0' })), ['contrat-illisible /contract']);
  });

  const horsSousEnsemble = [
    ['OpenAPI 3.0', (c) => { c.openapi = '3.0.3'; }],
    ['oneOf', (c) => { c.components.schemas.Nature = { oneOf: [{ type: 'string' }, { type: 'integer' }] }; }],
    ['allOf non aplati', (c) => { c.components.schemas.Absence = { allOf: [{ type: 'object' }] }; }],
    ['$ref cyclique', (c) => { c.components.schemas.Absence.properties.suivante = { $ref: '#/components/schemas/Absence' }; }],
    ['$ref externe', (c) => { c.components.schemas.Absence.properties.nature = { $ref: 'commun.json#/Nature' }; }],
    ['format hors liste', (c) => { c.components.schemas.Absence.properties.matricule.format = 'uuid'; }],
    ['motif avec retour arrière', (c) => { c.components.schemas.Absence.properties.matricule.pattern = '^(a+)+$'; }],
    ['motif à retour arrière polynomial (deux quantificateurs variables)', (c) => { c.components.schemas.Absence.properties.matricule.pattern = '^\\d*\\d*$'; }],
    ['références en graphe profond (forme normalisée démesurée)', (c) => {
      for (let i = 0; i < 20; i += 1) c.components.schemas[`N${i}`] = { type: 'object', properties: { a: { $ref: `#/components/schemas/N${i + 1}` }, b: { $ref: `#/components/schemas/N${i + 1}` } } };
      c.components.schemas.N20 = { type: 'string' };
      c.components.schemas.Absence.properties.detail = { $ref: '#/components/schemas/N0' };
    }],
    ['paramètre en en-tête', (c) => { c.paths['/absences/{reference}'].get.parameters.push({ name: 'X-Trace', in: 'header', schema: { type: 'string' } }); }],
    ['corps non JSON', (c) => { c.paths['/absences'].post.requestBody.content = { 'text/plain': { schema: { type: 'string' } } }; }],
    ['aucune réponse 2xx', (c) => { c.paths['/absences'].post.responses = { 400: { description: 'refusée' } }; }],
    ['paramètre de chemin non décrit', (c) => { delete c.paths['/absences/{reference}'].parameters; }],
    ['nom à la fois paramètre et propriété', (c) => { c.paths['/absences'].post.parameters = [{ name: 'matricule', in: 'query', schema: { type: 'string' } }]; }],
    ['méthode HEAD', (c) => { c.paths['/absences'].head = { operationId: 'sonder', responses: { 200: { description: 'ok' } } }; }],
  ];
  for (const [cas, modifier] of horsSousEnsemble) {
    test(`hors du sous-ensemble : ${cas}`, () => {
      const ctx = verifier(SERVICE, modifie((c) => { delete c.paths['/absences/{reference}'].delete; modifier(c); }));
      assert.ok(codes(ctx).includes('contrat-hors-sous-ensemble /contract'), codes(ctx).join(', '));
      assert.ok(ctx.anomalies.every((a) => a.code === 'contrat-hors-sous-ensemble'), codes(ctx).join(', '));
    });
  }

  test('plusieurs authentifications ou schéma non pris en charge : authentification-indeterminee, levée par auth', () => {
    const deux = modifie((c) => {
      delete c.paths['/absences/{reference}'].delete;
      c.components.securitySchemes.cle = { type: 'apiKey', in: 'header', name: 'X-Api-Key' };
      c.paths['/absences/{reference}'].get.security = [{ cle: [] }];
    });
    assert.deepEqual(codes(verifier(SERVICE, deux)), ['authentification-indeterminee /']);
    assert.deepEqual(codes(verifier({ ...SERVICE, auth: 'bearer' }, deux)), []);
    const cookie = modifie((c) => {
      delete c.paths['/absences/{reference}'].delete;
      c.components.securitySchemes.sirhOauth = { type: 'apiKey', in: 'cookie', name: 'session' };
    });
    assert.deepEqual(codes(verifier(SERVICE, cookie)), ['authentification-indeterminee /']);
  });

  test('auth qui contredit le contrat : avertissement auth-incoherente', () => {
    const contrat = modifie((c) => { delete c.paths['/absences/{reference}'].delete; });
    assert.deepEqual(codes(verifier({ ...SERVICE, auth: 'basic' }, contrat)), ['auth-incoherente /auth']);
    assert.deepEqual(codes(verifier({ ...SERVICE, auth: 'oauth2ClientCredentials' }, contrat)), []);
  });

  test("contexte d'aujourd'hui (sans lireFichier) : seul le nom est vérifié", () => {
    const ctx = contexteValidation({ fichier: 'x/sirh.json' });
    delete ctx.lireFichier;
    assert.deepEqual(verifierService(SERVICE, ctx), {});
    assert.deepEqual(ctx.anomalies, []);
  });
});

describe('type service (integrations) : traducteur', () => {
  const ctx = () => contexteTraduction({ id: 'conges:valider-demandes/sirh', fichiers: avecContrat(CONTRAT_SIRH) });

  test('rend un service normalisé : $ref résolus, plus petit 2xx, auth et URL de jeton du contrat, valeurs par défaut', () => {
    const sortie = traduireService(geler(structuredClone(SERVICE)), ctx());
    const { valide, erreurs } = valider(ajv, SORTIE_TRADUCTEUR, sortie);
    assert.ok(valide, formaterErreurs(erreurs));
    const service = sortie.services['conges:sirh'];
    assert.equal(service.id, 'conges:sirh');
    assert.equal(service.feature, 'conges:valider-demandes');
    assert.deepEqual(service.auth, { kind: 'oauth2ClientCredentials', tokenUrl: 'https://sirh.example/oauth/token' });
    assert.equal(service.timeout, 'PT10S');
    assert.equal(service.retries, 5);
    assert.deepEqual(Object.keys(service.operations), ['declarerAbsence', 'lireAbsence']);
    const declarer = service.operations.declarerAbsence;
    assert.equal(declarer.method, 'POST');
    assert.deepEqual(declarer.response, { status: 201, schema: { type: 'object', properties: { reference: { type: 'string' } } } });
    assert.deepEqual(declarer.body.properties.nature, { type: 'string', enum: ['ANNUEL', 'MALADIE', 'EXCEPTIONNEL'], description: 'Nature de l\'absence' });
    assert.deepEqual(declarer.body.properties.matricule, { type: 'string' }, 'example est écarté');
    const lire = service.operations.lireAbsence;
    assert.deepEqual(lire.pathParams, [{ name: 'reference', required: true, schema: { type: 'string', pattern: '^ABS-[0-9]{4}-[0-9]{4}$' } }]);
    assert.deepEqual(lire.queryParams, [{ name: 'champs', required: false, schema: { type: 'array', items: { type: 'string' } } }]);
    assert.equal(lire.body, null);
    assert.equal(lire.response.status, 200);
    assert.ok(!JSON.stringify(sortie).includes('$ref'));
  });

  test("auth de l'élément prioritaire ; clé d'API ; délai et reprises recopiés", () => {
    const sortie = traduireService({ ...SERVICE, auth: { apiKey: 'X-Api-Key' }, timeout: 'PT30S', retries: 0 }, ctx());
    const service = sortie.services['conges:sirh'];
    assert.deepEqual(service.auth, { kind: 'apiKey', header: 'X-Api-Key' });
    assert.equal(service.timeout, 'PT30S');
    assert.equal(service.retries, 0);
    assert.ok(valider(ajv, SORTIE_TRADUCTEUR, sortie).valide);
  });

  test('déterministe ; un contrat refusé fait échouer la traduction', () => {
    assert.equal(JSON.stringify(traduireService(SERVICE, ctx())), JSON.stringify(traduireService(geler(structuredClone(SERVICE)), ctx())));
    const refuse = contexteTraduction({ id: 'conges:valider-demandes/sirh', fichiers: avecContrat(modifie((c) => { c.openapi = '3.0.0'; })) });
    assert.throws(() => traduireService(SERVICE, refuse), /OpenAPI 3\.0\.0/);
  });

  test('sans authentification exigée : kind none', () => {
    const contrat = modifie((c) => { delete c.security; });
    const sortie = traduireService(SERVICE, contexteTraduction({ id: 'conges:valider-demandes/sirh', fichiers: avecContrat(contrat) }));
    assert.deepEqual(sortie.services['conges:sirh'].auth, { kind: 'none' });
  });
});

describe('contrat réduit : sous-ensemble', () => {
  test('motifs admis et refusés', () => {
    for (const motif of ['^[A-Z][0-9]{3}$', '^\\d+', 'a|b', '^abc$|^d$', '^[\\u00C0-\\u00FF]+$', '^\\p{L}+$', '^$', '^[a-z-]{2,}$', '^[A-Z]{2}[0-9]{4}$', '^a+$|^b?$', 'x[0-9]{2}']) assert.ok(motifAdmis(motif), motif);
    for (const motif of ['^(a+)+$', '(?=a)', '\\1', 'a*?', 'a**', '[]', 'x$y', 'a{2,1}', '[a', '\\bmot']) assert.ok(!motifAdmis(motif), motif);
    // Retour arrière polynomial (relecture des étapes 1-2) : au plus un quantificateur variable par
    // alternative, et une alternative qui en a un commence par ^ (sinon O(n²) : chaque position de départ).
    for (const motif of ['^\\d*\\d*$', '^[a-z]*[a-z]*!$', '^[a-z]+-[a-z]+$', '^a?b?$', '\\d+', '\\d+$', '[a-z-]{2,}', '^a$|b+']) assert.ok(!motifAdmis(motif), motif);
  });

  test('motif admis évalué en temps linéaire sur une longue valeur', () => {
    const debut = Date.now();
    assert.equal(new RegExp('^\\d*x$', 'u').test(`${'1'.repeat(200000)}#`), false);
    assert.ok(Date.now() - debut < 1000);
  });

  test('operationId pris dans le prototype (toString, constructor) : admis, sans faux doublon', () => {
    const contrat = modifie((c) => {
      c.paths['/absences'].post.operationId = 'toString';
      c.paths['/absences/{reference}'].get.operationId = 'constructor';
    });
    const { operations, problemes } = analyserContrat(JSON.stringify(contrat));
    assert.deepEqual(problemes.map((p) => p.code), ['operation-sans-identifiant']);
    assert.deepEqual(Object.keys(operations), ['toString', 'constructor']);
  });

  test('graphe de références de 10 niveaux : admis (sous la borne de la forme normalisée)', () => {
    const contrat = modifie((c) => {
      for (let i = 0; i < 10; i += 1) c.components.schemas[`N${i}`] = { type: 'object', properties: { a: { $ref: `#/components/schemas/N${i + 1}` }, b: { $ref: `#/components/schemas/N${i + 1}` } } };
      c.components.schemas.N10 = { type: 'string' };
      c.components.schemas.Absence.properties.detail = { $ref: '#/components/schemas/N0' };
    });
    const debut = Date.now();
    const { problemes } = analyserContrat(JSON.stringify(contrat));
    assert.deepEqual(problemes.map((p) => p.code), ['operation-sans-identifiant']);
    assert.ok(Date.now() - debut < 2000);
  });

  test("forme normalisée sans annotation d'extension (x-…) et sans $ref", () => {
    const contrat = modifie((c) => { c.components.schemas.Absence['x-interne'] = true; });
    const { operations, problemes } = analyserContrat(JSON.stringify(contrat));
    assert.deepEqual(problemes.map((p) => p.code), ['operation-sans-identifiant']);
    assert.ok(!('x-interne' in operations.declarerAbsence.body));
  });
});
