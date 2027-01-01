// Document OpenAPI 3.1 de l'application (GET /api/openapi.json, docs/contrat-api.md) : le contrat
// d'API décrit pour l'utilisateur courant. Il se déduit de ce que lui sert /api/meta/app (entités,
// attributs, workflows auxquels il a droit) et des API déclarées des fonctionnalités qui lui sont
// ouvertes : rien n'y est écrit à la main, et il ne décrit rien que l'utilisateur ne puisse déjà lire.
// Le socle spring-react en est le portage (defar.socle.api.OpenApi) : même entrée, même document.
import { reprisesPermises } from './reprise.js';

const REF = (nom) => ({ $ref: `#/components/schemas/${nom}` });
const NUL = { type: 'null' };
const nullable = (schema) => {
  if (!schema.type) return { anyOf: [schema, NUL] };
  const s = { ...schema, type: [schema.type, 'null'] };
  if (s.enum) s.enum = [...s.enum, null];
  return s;
};
const nomDe = (ref) => ref.replace(':', '.');
const json = (schema) => ({ 'application/json': { schema } });
const reponse = (description, schema) => (schema ? { description, content: json(schema) } : { description });
const PROBLEME = { $ref: '#/components/responses/Probleme' };
const PARAMETRE = (nom) => ({ $ref: `#/components/parameters/${nom}` });
const LISTE = ['page', 'size', 'sort', 'q', 'filter', 'fields', 'screen'].map(PARAMETRE);
const PAGINATION = ['page', 'size'].map(PARAMETRE);

/** Schéma de la valeur d'un attribut (lecture, ou écriture : ecriture vrai). */
function schemaAttribut(meta, m, ecriture = false) {
  let s;
  switch (m.type) {
    case 'text': case 'phone': s = { type: 'string' }; break;
    case 'email': s = { type: 'string', format: 'email' }; break;
    case 'url': s = { type: 'string', format: 'uri' }; break;
    case 'enum': s = { type: 'string', enum: (meta.enums[m.enum]?.values ?? []).map((v) => v.code) }; break;
    case 'integer': s = { type: 'integer' }; break;
    case 'decimal': case 'amount': s = { type: 'number' }; break;
    case 'boolean': s = { type: 'boolean' }; break;
    case 'date': s = { type: 'string', format: 'date' }; break;
    case 'datetime': s = { type: 'string', format: 'date-time' }; break;
    case 'time': s = { type: 'string', pattern: '^\\d{2}:\\d{2}(:\\d{2})?$' }; break;
    // En écriture, un fichier déposé se désigne par son identifiant (ou { id }), comme un lien.
    // Un spécimen de signature (renderOnly) est servi sans identifiant : il n'est servi à personne (FichierRenduSeul).
    case 'file': case 'image': return nullable(REF(ecriture ? 'LienEcrit' : m.renderOnly ? 'FichierRenduSeul' : 'Fichier'));
    default: s = {};
  }
  if (typeof m.maxLength === 'number') s.maxLength = m.maxLength;
  if (typeof m.pattern === 'string') s.pattern = `^(?:${m.pattern})$`;
  if (typeof m.min === 'number' && s.type !== 'string') s.minimum = m.min;
  if (typeof m.max === 'number' && s.type !== 'string') s.maximum = m.max;
  return s.type ? nullable(s) : s;
}

/** Schéma d'un membre, ou null s'il ne figure pas dans l'enregistrement (oneToMany sans composition). */
function schemaMembre(meta, m, ecriture) {
  let s;
  if (m.kind === 'relation') {
    const lien = ecriture ? REF('LienEcrit') : REF('Lien');
    if (m.composition) s = { type: 'array', items: REF(nomDe(m.target) + (ecriture ? '.ecriture' : '')), ...(ecriture && typeof m.maxItems === 'number' ? { maxItems: m.maxItems } : {}) };
    else if (m.relation === 'manyToOne' || m.relation === 'oneToOne') s = nullable(lien);
    else if (m.relation === 'manyToMany') s = { type: 'array', items: lien };
    else return null;
  } else {
    s = schemaAttribut(meta, m, ecriture);
  }
  const plus = { title: m.label };
  if (typeof m.description === 'string') plus.description = m.description;
  if (!ecriture && m.access === 'read') plus.readOnly = true;
  return s.$ref ? { allOf: [s], ...plus } : { ...s, ...plus };
}

/** Schémas d'une entité : l'enregistrement lu, et ce qu'on peut écrire. */
function schemasEntite(meta, ref, e) {
  const enfant = Boolean(e.compositionOf);
  const lu = { id: { type: 'string' }, _display: { type: 'string' } };
  if (e.behaviors?.optimisticLock) lu._version = { type: 'integer' };
  if (e.behaviors?.audit) lu._audit = REF('Audit');
  if (!enfant) {
    lu._allowed = REF('Permissions');
    lu._approval = nullable(REF('Approbation'));
  }
  const ecrit = {};
  if (enfant) ecrit.id = { type: 'string' };
  if (e.behaviors?.optimisticLock && !enfant) ecrit._version = { type: 'integer' };
  for (const [nom, m] of Object.entries(e.members)) {
    const s = schemaMembre(meta, m, false);
    if (!s) continue;
    lu[nom] = s;
    if (m.access === 'write' && !m.computed) ecrit[nom] = schemaMembre(meta, m, true);
  }
  const titre = e.label?.singular ?? e.name;
  const description = typeof e.description === 'string' ? { description: e.description } : {};
  return {
    [nomDe(ref)]: { type: 'object', title: titre, ...description, required: ['id', '_display'], properties: lu },
    [`${nomDe(ref)}.ecriture`]: { type: 'object', title: `${titre} (écriture)`, properties: ecrit, patternProperties: { '^_': {} }, additionalProperties: false },
  };
}

const page = (items) => ({
  type: 'object',
  required: ['items', 'page', 'size', 'total'],
  properties: { items: { type: 'array', items }, page: { type: 'integer' }, size: { type: 'integer' }, total: { type: 'integer' } },
});

const operation = (id, resume, module, plus = {}) => ({ operationId: id, summary: resume, tags: [module], ...plus });

/**
 * Paramètres d'un agrégat sur une entité : les descriptions de group et measure énumèrent les membres
 * directs admis (vus par l'utilisateur ; la règle « lisible partout » s'applique en plus).
 */
function parametresAgregat(e, avecCircuit) {
  const admisGroupe = [];
  const nombres = [];
  const temps = [];
  for (const [nom, m] of Object.entries(e.members)) {
    if (m.kind === 'relation') {
      if (m.relation === 'manyToOne' || m.relation === 'oneToOne') admisGroupe.push(nom);
      continue;
    }
    if (m.type === 'date') admisGroupe.push(`${nom} (day:, month:, year:)`);
    else if (m.type === 'datetime') admisGroupe.push(`day:${nom}, month:${nom}, year:${nom}`);
    else if (['enum', 'boolean', 'integer', 'email'].includes(m.type) || (m.type === 'text' && !m.multiline)) admisGroupe.push(nom);
    if (['integer', 'decimal', 'amount'].includes(m.type)) nombres.push(nom);
    if (['date', 'datetime', 'time'].includes(m.type)) temps.push(nom);
  }
  const liste = (l) => (l.length ? l.join(', ') : 'aucun');
  return [
    { name: 'group', in: 'query', schema: { type: 'string' }, description: `Regroupements séparés par des virgules (0 à 2) : un chemin, ou day:, month:, year: devant une date. Membres directs admis : ${liste(admisGroupe)}.` },
    { name: 'measure', in: 'query', required: true, schema: { type: 'string' }, description: `Mesures séparées par des virgules (1 à 8) : count, ou countDistinct:, sum:, avg:, min:, max: devant un chemin. Nombres (sum, avg, min, max) : ${liste(nombres)} ; dates et heures (min, max) : ${liste(temps)}.` },
    ...(avecCircuit ? [{ name: 'source', in: 'query', schema: { enum: ['steps'] }, description: 'steps : compter les étapes décidées des circuits, avec leur délai, au lieu des enregistrements. group, measure et filter citent alors aussi step, circuit, outcome, round, openedAt, decidedAt et duration (heures)' }] : []),
    PARAMETRE('filter'),
    { name: 'sort', in: 'query', schema: { type: 'string' }, description: 'Colonnes de group ou de measure séparées par des virgules, - devant pour décroissant (défaut : les regroupements)' },
    { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 500, default: 500 }, description: 'Nombre de groupes rendus, après le tri' },
  ];
}

/** Chemins de l'API des données d'une entité (docs/contrat-api.md, « Données » et « Workflow »). */
function cheminsEntite(meta, ref, e) {
  const chemins = {};
  const base = `/api/data/${e.module}/${e.name}`;
  const lu = REF(nomDe(ref));
  const ecrit = REF(`${nomDe(ref)}.ecriture`);
  const corps = { required: true, content: json(ecrit) };
  const n = nomDe(ref);
  const libelle = e.label?.plural ?? e.name;
  const id = PARAMETRE('id');

  // Création suivie d'une transition (docs/contrat-api.md, « Création suivie d'une transition »).
  const transitionsDeLEntite = meta.workflows.filter((x) => x.entity === ref).flatMap((w) => w.transitions.map((t) => t.id));
  const parametreTransition = transitionsDeLEntite.length
    ? [{ name: 'transition', in: 'query', schema: { type: 'string', enum: [...new Set(transitionsDeLEntite)] }, description: 'Transition déclenchée sur l\'enregistrement créé, dans la même transaction (création seulement)' }]
    : [];
  const liste = { get: operation(`lister.${n}`, `Liste : ${libelle}`, e.module, { parameters: LISTE, responses: { 200: reponse('Liste paginée', page(lu)), default: PROBLEME } }) };
  if (e.create) {
    liste.post = operation(`creer.${n}`, `Création : ${libelle}`, e.module, {
      ...(parametreTransition.length ? { parameters: parametreTransition } : {}),
      requestBody: corps,
      responses: { 201: reponse(parametreTransition.length ? "Enregistrement créé, ou { id } s'il n'est plus visible après la transition" : 'Enregistrement créé', parametreTransition.length ? { anyOf: [lu, { type: 'object', required: ['id'], properties: { id: { type: 'string' } } }] } : lu), default: PROBLEME },
    });
  }
  chemins[base] = liste;
  if (e.create) {
    chemins[`${base}/defaults`] = {
      get: operation(`defauts.${n}`, `Valeurs par défaut : ${libelle}`, e.module, {
        responses: { 200: reponse('Valeurs par défaut (sans id) et permissions d\'un enregistrement neuf', { type: 'object', required: ['_allowed'], properties: { _allowed: REF('PermissionsCreation') } }), default: PROBLEME },
      }),
    };
  }
  if (e.create || e.update) {
    chemins[`${base}/validate`] = {
      post: operation(`valider.${n}`, `Validation sans enregistrement : ${libelle}`, e.module, {
        ...(e.create && parametreTransition.length ? { parameters: parametreTransition } : {}),
        requestBody: corps,
        responses: { 200: reponse('Erreurs de validation', REF('Erreurs')), default: PROBLEME },
      }),
    };
  }
  chemins[`${base}/aggregate`] = {
    get: operation(`agreger.${n}`, `Agrégat : ${libelle}`, e.module, {
      parameters: parametresAgregat(e, meta.workflows.some((w) => w.entity === ref && w.transitions.some((t) => t.approval))),
      responses: { 200: reponse('Groupes et mesures', REF('Agregat')), default: PROBLEME },
    }),
  };
  const un = { parameters: [id], get: operation(`lire.${n}`, `Lecture : ${libelle}`, e.module, { responses: { 200: reponse('Enregistrement', lu), default: PROBLEME } }) };
  if (e.update) un.patch = operation(`modifier.${n}`, `Modification : ${libelle}`, e.module, { requestBody: corps, responses: { 200: reponse('Enregistrement modifié', lu), default: PROBLEME } });
  if (e.delete) un.delete = operation(`supprimer.${n}`, `Suppression : ${libelle}`, e.module, { responses: { 204: reponse('Supprimé'), default: PROBLEME } });
  chemins[`${base}/{id}`] = un;

  for (const [nom, m] of Object.entries(e.members)) {
    if (m.kind !== 'relation' || m.composition || (m.relation !== 'oneToMany' && m.relation !== 'manyToMany')) continue;
    const cible = meta.entities[m.target] ? REF(nomDe(m.target)) : { type: 'object' };
    chemins[`${base}/{id}/${nom}`] = {
      parameters: [id],
      get: operation(`lies.${n}.${nom}`, `${m.label} (enregistrements liés)`, e.module, { parameters: LISTE, responses: { 200: reponse('Liste paginée', page(cible)), default: PROBLEME } }),
    };
  }

  // Historique d'un enregistrement d'une entité qui a un cycle de vie (docs/contrat-api.md, « Historique »).
  if (meta.workflows.some((x) => x.entity === ref)) {
    chemins[`${base}/{id}/_history`] = {
      parameters: [id],
      get: operation(`historique.${n}`, `Historique : ${libelle}`, e.module, {
        parameters: [PARAMETRE('page'), PARAMETRE('tailleHistorique'), PARAMETRE('ordreHistorique'), PARAMETRE('sortesHistorique')],
        responses: { 200: reponse('Entrées du journal, dans l\'ordre demandé (la plus ancienne d\'abord par défaut)', page(REF('EntreeHistorique'))), default: PROBLEME },
      }),
    };
  }

  // Journal des modifications (docs/contrat-api.md, « Journal des modifications ») : décrit à qui le lit.
  if (e.changes) {
    const entrees = page(REF('EntreeModification'));
    const parametres = [PARAMETRE('page'), PARAMETRE('tailleHistorique'), PARAMETRE('ordreHistorique')];
    chemins[`${base}/{id}/_changes`] = {
      parameters: [id],
      get: operation(`modifications.${n}`, `Modifications : ${libelle}`, e.module, {
        parameters: [...parametres, { name: 'kind', in: 'query', schema: { type: 'string' }, description: 'Sortes retenues, séparées par des virgules : created, updated, deleted' }],
        responses: { 200: reponse('Entrées du journal de l\'enregistrement et de ceux qu\'il contient', entrees), default: PROBLEME },
      }),
    };
    chemins[`${base}/_changes`] = {
      get: operation(`suppressions.${n}`, `Suppressions et exports : ${libelle}`, e.module, {
        parameters: [...parametres, { name: 'kind', in: 'query', required: true, schema: { type: 'string' }, description: 'deleted, exported, ou les deux séparées par une virgule' }],
        responses: { 200: reponse('Entrées du journal de l\'entité', entrees), default: PROBLEME },
      }),
    };
  }

  // Documents à la demande de l'entité (docs/contrat-api.md, « Documents ») : le PDF, ou ses valeurs canoniques.
  for (const d of e.documents ?? []) {
    chemins[`${base}/{id}/_documents/${d.name}`] = {
      parameters: [id],
      get: operation(`document.${n}.${d.name}`, `Document à la demande : ${d.label}`, e.module, {
        parameters: [{ name: 'format', in: 'query', required: false, schema: { type: 'string', enum: ['values'] }, description: 'values : les valeurs canoniques au lieu du PDF' }],
        responses: {
          200: { description: 'Le PDF marqué « Document non définitif », ou ses valeurs canoniques', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } }, ...json(REF('ValeursDeDocument')) } },
          default: PROBLEME,
        },
      }),
    };
  }

  for (const w of meta.workflows.filter((x) => x.entity === ref)) {
    for (const t of w.transitions) {
      const corpsTransition = { content: json(REF('CorpsTransition')) };
      chemins[`${base}/{id}/transitions/${t.id}`] = {
        parameters: [id],
        post: operation(`transition.${n}.${t.id}`, `Transition : ${t.label ?? t.id}`, e.module, {
          requestBody: corpsTransition,
          responses: { 200: reponse("L'enregistrement, ou { id } s'il n'est plus visible", { anyOf: [lu, { type: 'object', required: ['id'], properties: { id: { type: 'string' } } }] }), default: PROBLEME },
        }),
      };
      chemins[`${base}/{id}/transitions/${t.id}/validate`] = {
        parameters: [id],
        post: operation(`validerTransition.${n}.${t.id}`, `Validation à blanc : ${t.label ?? t.id}`, e.module, { requestBody: corpsTransition, responses: { 200: reponse('Erreurs de validation', REF('Erreurs')), default: PROBLEME } }),
      };
    }
  }
  return chemins;
}

/** Chemins des API déclarées par les fonctionnalités ouvertes à l'utilisateur (rubrique api de feature.json). */
function cheminsApis(meta, apis) {
  const chemins = {};
  for (const def of apis) {
    const [module, nom] = def.id.split(':');
    const base = def.visibility === 'external' ? `/api/external/v${def.version ?? 1}/${module}/${nom}` : `/api/services/${module}/${nom}`;
    const lu = def.entity && meta.entities[def.entity] ? REF(nomDe(def.entity)) : { type: 'object' };
    const ecrit = def.entity && meta.entities[def.entity] ? REF(`${nomDe(def.entity)}.ecriture`) : { type: 'object' };
    const resume = def.label ?? def.id;
    const id = `api.${nomDe(def.id)}`;
    const surEnregistrement = ['read', 'update', 'delete', 'transition'].includes(def.operation);
    const methode = { list: 'get', read: 'get', create: 'post', update: 'patch', delete: 'delete', transition: 'post', custom: 'post' }[def.operation];
    if (!methode) continue;
    const plus = {};
    if (def.operation === 'list') plus.parameters = LISTE;
    if (def.operation === 'create' || def.operation === 'update') plus.requestBody = { required: true, content: json(ecrit) };
    if (def.operation === 'transition') plus.requestBody = { content: json(REF('CorpsTransition')) };
    if (def.operation === 'custom') plus.requestBody = { content: json({ type: 'object' }) };
    const reussite = {
      list: [200, reponse('Liste paginée', page(lu))],
      read: [200, reponse('Enregistrement', lu)],
      create: [201, reponse('Enregistrement créé', lu)],
      update: [200, reponse('Enregistrement modifié', lu)],
      delete: [204, reponse('Supprimé')],
      transition: [200, reponse('Enregistrement', lu)],
      custom: [200, reponse('Résultat', {})],
    }[def.operation];
    const op = operation(id, resume, module, { ...plus, responses: { [reussite[0]]: reussite[1], default: PROBLEME } });
    if (typeof def.description === 'string') op.description = def.description;
    // Seulement les attributs que l'utilisateur voit (rien de plus que /api/meta/app).
    if (def.fields) op['x-defar-fields'] = def.fields.filter((f) => meta.entities[def.entity]?.members?.[f]);
    if (surEnregistrement) chemins[`${base}/{recordId}`] = { parameters: [PARAMETRE('recordId')], [methode]: op };
    else chemins[base] = { [methode]: op };
  }
  return chemins;
}

const COMPOSANTS = {
  Probleme: {
    type: 'object',
    required: ['type', 'title', 'status', 'code'],
    properties: {
      type: { type: 'string' }, title: { type: 'string' }, status: { type: 'integer' }, code: { type: 'string' }, detail: { type: 'string' },
      errors: { type: 'array', items: REF('Erreur') },
    },
  },
  Erreur: {
    type: 'object',
    required: ['path', 'code', 'message'],
    properties: { path: { type: 'string' }, code: { type: 'string' }, message: { type: 'string' }, rule: { type: 'string' } },
  },
  Erreurs: { type: 'object', required: ['errors'], properties: { errors: { type: 'array', items: REF('Erreur') } } },
  Lien: { type: 'object', required: ['id', '_display'], properties: { id: { type: 'string' }, _display: { type: 'string' } } },
  LienEcrit: { anyOf: [{ type: 'string' }, { type: 'object', required: ['id'], properties: { id: { type: 'string' } } }] },
  Fichier: {
    type: 'object',
    required: ['id', 'name', 'size', 'contentType'],
    properties: { id: { type: 'string' }, name: { type: 'string' }, size: { type: 'integer' }, contentType: { type: 'string' } },
  },
  Utilisateur: { type: 'object', required: ['login', 'label'], properties: { login: { type: ['string', 'null'] }, label: { type: 'string' } } },
  Audit: {
    type: 'object',
    properties: { createdBy: REF('Utilisateur'), createdAt: { type: 'string', format: 'date-time' }, updatedBy: REF('Utilisateur'), updatedAt: { type: 'string', format: 'date-time' } },
  },
  Permissions: {
    type: 'object',
    required: ['update', 'delete', 'transitions', 'unavailable'],
    properties: {
      update: { type: 'boolean' }, delete: { type: 'boolean' }, transitions: { type: 'array', items: { type: 'string' } },
      unavailable: {
        type: 'object',
        additionalProperties: {
          type: 'object', required: ['code', 'message'],
          properties: { code: { enum: ['state', 'approval', 'forbidden', 'condition'] }, message: { type: 'string' }, rule: { type: 'string' } },
        },
      },
    },
  },
  Approbation: {
    type: 'object',
    properties: {
      transition: { type: 'string' }, transitionLabel: { type: 'string' }, circuit: { type: 'string' }, label: { type: 'string' },
      run: { type: 'string' }, round: { type: 'integer', minimum: 1 },
      since: { type: 'string', format: 'date-time' }, canDecide: { type: 'boolean' }, declaredAuthor: REF('Utilisateur'),
      steps: {
        type: 'array',
        items: {
          type: 'object', required: ['label', 'status'],
          properties: {
            label: { type: 'string' }, status: { enum: ['waiting', 'pending', 'approved', 'skipped', 'rejected', 'cancelled'] }, expected: { const: false },
            by: REF('Utilisateur'), at: { type: 'string' }, since: { type: 'string' },
            dueAt: { type: 'string', format: 'date-time' }, late: { type: 'boolean' }, approvers: { type: 'array', items: REF('Utilisateur') },
          },
        },
      },
    },
  },
  PermissionsCreation: {
    type: 'object',
    required: ['create', 'transitions', 'unavailable'],
    properties: {
      create: { const: true }, transitions: { type: 'array', items: { type: 'string' } },
      unavailable: {
        type: 'object',
        additionalProperties: { type: 'object', required: ['code', 'message'], properties: { code: { enum: ['state', 'forbidden'] }, message: { type: 'string' } } },
      },
    },
  },
  ErreursEtape: {
    type: 'object',
    required: ['errors'],
    properties: {
      errors: {
        type: 'array',
        items: {
          type: 'object',
          required: ['path', 'code', 'message', 'step'],
          properties: { path: { type: 'string' }, code: { type: 'string' }, message: { type: 'string' }, rule: { type: 'string' }, step: { type: ['integer', 'null'], minimum: 1 } },
        },
      },
    },
  },
  // Entrée de l'historique (docs/contrat-api.md, « Historique ») : les champs présents dépendent de kind.
  EntreeHistorique: {
    type: 'object',
    required: ['kind', 'at', 'by', 'source'],
    properties: {
      kind: { type: 'string', enum: ['created', 'transition', 'step', 'closed', 'migrated'] },
      transition: { type: 'string' }, transitionLabel: { type: 'string' },
      from: { type: 'string' }, fromLabel: { type: 'string' }, to: { type: 'string' }, toLabel: { type: 'string' },
      circuit: { type: 'string' }, circuitLabel: { type: 'string' }, run: { type: 'string' }, round: { type: 'integer', minimum: 1 },
      step: { type: 'string' }, rank: { type: 'integer', minimum: 1 }, stepLabel: { type: 'string' },
      openedAt: { type: ['string', 'null'] },
      outcome: { type: 'string', enum: ['approved', 'rejected', 'skipped', 'cancelled'] },
      closedBy: { type: 'string' },
      roles: { type: 'array', items: { type: 'object', required: ['name', 'label'], properties: { name: { type: 'string' }, label: { type: 'string' } } } },
      values: { type: 'object' },
      at: { type: 'string' }, by: REF('Utilisateur'), source: { type: 'string', enum: ['engine', 'reconstitue', 'import', 'update'] },
    },
  },
  EntreeModification: {
    type: 'object',
    required: ['kind', 'entity', 'at', 'by', 'source'],
    properties: {
      kind: { type: 'string', enum: ['created', 'updated', 'deleted', 'exported'] },
      entity: { type: 'string' },
      record: { type: 'object', required: ['id', 'key', 'label'], properties: { id: { type: 'string' }, key: {}, label: { type: ['string', 'null'] } } },
      parent: { type: 'object', required: ['entity', 'id', 'label'], properties: { entity: { type: 'string' }, id: { type: 'string' }, label: { type: ['string', 'null'] } } },
      transition: { type: 'string' }, transitionLabel: { type: 'string' },
      roles: { type: 'array', items: { type: 'object', required: ['name', 'label'], properties: { name: { type: 'string' }, label: { type: 'string' } } } },
      values: {
        type: 'array',
        items: {
          type: 'object',
          required: ['name', 'label'],
          properties: { name: { type: 'string' }, label: { type: 'string' }, before: {}, after: {}, concealed: { type: 'boolean', description: 'La valeur a changé, sans être gardée' } },
        },
      },
      screen: { type: 'string' }, screenLabel: { type: 'string' }, format: { type: 'string' }, lines: { type: 'integer' }, search: { type: 'boolean' },
      filters: { type: 'array', items: { type: 'object', required: ['name', 'label'], properties: { name: { type: 'string' }, label: { type: 'string' } } } },
      at: { type: 'string' }, by: REF('Utilisateur'), onBehalfOf: REF('Utilisateur'),
      source: { type: 'string', enum: ['user', 'import', 'reaction', 'system'] },
      import: { type: 'string' }, importLabel: { type: 'string' }, run: { type: 'string' }, subscription: { type: 'string' },
      request: { type: 'string', description: "Référence de la requête, qui mène au journal technique de l'application" },
    },
  },
  CorpsTransition: { type: 'object', properties: { values: { type: 'object' }, _version: { type: 'integer' } } },
  Tache: {
    type: 'object',
    required: ['id', 'entity', 'record', 'transition', 'transitionLabel', 'reject', 'step', 'since', 'late', 'screen'],
    properties: {
      id: { type: 'string' }, entity: { type: 'string' }, record: REF('Lien'), transition: { type: 'string' }, transitionLabel: { type: 'string' },
      reject: { type: ['string', 'null'] }, step: { type: 'string' }, since: { type: 'string', format: 'date-time' }, dueAt: { type: 'string', format: 'date-time' }, late: { type: 'boolean' }, screen: { type: ['string', 'null'] },
      structure: { anyOf: [REF('Lien'), { type: 'null' }] },
    },
  },
  Notification: {
    type: 'object',
    properties: {
      id: { type: 'string' }, template: { type: 'string' }, label: { type: 'string' }, channels: { type: 'array', items: { type: 'string' } },
      subject: { type: ['string', 'null'] }, body: { type: ['string', 'null'] }, entity: { type: ['string', 'null'] }, record: { type: ['string', 'null'] },
      screen: { type: ['string', 'null'] }, at: { type: 'string', format: 'date-time' }, read: { type: 'boolean' },
    },
  },
  Compte: { type: 'object', required: ['count'], properties: { count: { type: 'integer' } } },
  Agregat: {
    type: 'object',
    required: ['entity', 'columns', 'rows', 'total', 'truncated'],
    properties: {
      entity: { type: 'string' }, columns: { type: 'array', items: REF('ColonneDAgregat') },
      rows: { type: 'array', items: { type: 'object', description: 'Un groupe : valeur de chaque colonne, indexée par sa clé' } },
      total: { type: 'integer', description: 'Nombre de groupes avant limit' }, truncated: { type: 'boolean' },
    },
  },
  ColonneDAgregat: {
    type: 'object',
    required: ['key', 'kind', 'label', 'type'],
    properties: {
      key: { type: 'string' }, kind: { enum: ['group', 'measure'] }, function: { enum: ['count', 'countDistinct', 'sum', 'avg', 'min', 'max'] },
      granularity: { enum: ['day', 'month', 'year'] }, path: { type: 'string' }, label: { type: 'string' }, type: { type: 'string' },
      target: { type: 'string' }, enum: { type: 'string' }, currency: { type: 'string' }, scale: { type: 'integer' }, unit: { enum: ['hours'] },
    },
  },
  TableauExporte: {
    type: 'object',
    required: ['format', 'screen', 'title', 'table', 'columns', 'rows', 'total', 'filters'],
    properties: {
      format: { const: 'defar-tableau/1' }, screen: { type: 'string' }, title: { type: 'string' }, table: { type: ['string', 'null'] },
      columns: {
        type: 'array',
        items: {
          type: 'object',
          required: ['key', 'label', 'type'],
          properties: {
            key: { type: 'string' }, label: { type: 'string' }, type: { enum: ['text', 'integer', 'decimal', 'amount', 'date', 'datetime', 'time', 'boolean'] },
            scale: { type: 'integer' }, currency: { type: 'string' }, kind: { enum: ['group'] },
          },
        },
      },
      rows: { type: 'array', items: { type: 'array', items: { type: ['string', 'number', 'boolean', 'null'] } }, description: 'Une valeur par colonne' },
      total: { type: 'integer' }, limit: { type: 'integer', description: "Présent quand l'écran limite la synthèse à ses premières lignes" },
      filters: { type: 'array', items: { type: 'string' }, description: 'Filtres appliqués, en clair' },
    },
  },
};

const PARAMETRES = {
  id: { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: "Identifiant de l'enregistrement" },
  recordId: { name: 'recordId', in: 'path', required: true, schema: { type: 'string' }, description: "Identifiant de l'enregistrement" },
  page: { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 }, description: 'Page, à partir de 1' },
  size: { name: 'size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 20 }, description: 'Taille de la page' },
  tailleHistorique: { name: 'size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 }, description: "Taille de la page de l'historique" },
  ordreHistorique: { name: 'order', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'], default: 'asc' }, description: "Ordre des entrées : asc, la plus ancienne d'abord ; desc, la plus récente d'abord" },
  sortesHistorique: { name: 'kind', in: 'query', schema: { type: 'string' }, description: 'Sortes retenues, séparées par des virgules : created, transition, step, closed' },
  sort: { name: 'sort', in: 'query', schema: { type: 'string' }, description: 'Attributs séparés par des virgules, - devant pour décroissant' },
  q: { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Recherche simple' },
  filter: { name: 'filter', in: 'query', schema: { type: 'string' }, description: 'Expression JSON Logic (sous-ensemble traduisible en requête)' },
  fields: { name: 'fields', in: 'query', schema: { type: 'string' }, description: 'Attributs à renvoyer, séparés par des virgules' },
  screen: { name: 'screen', in: 'query', schema: { type: 'string' }, description: "Référence d'un écran dont la liste reprend filtre, tri et recherche" },
};

/** Chemins communs à toute application (métadonnées, tâches, notifications, fichiers, conditions d'affichage). */
function cheminsCommuns() {
  const objet = { type: 'object' };
  const op = (id, resume, plus) => operation(id, resume, 'application', plus);
  const lire = (id, resume, schema, plus = {}) => ({ get: op(id, resume, { ...plus, responses: { 200: reponse(resume, schema), default: PROBLEME } }) });
  return {
    '/api/openapi.json': lire('openapi', 'Document OpenAPI de l\'application (vu par l\'utilisateur courant)', objet),
    '/api/meta/public': { get: op('metaPublique', 'Métadonnées publiques', { security: [], responses: { 200: reponse('Métadonnées publiques', objet), default: PROBLEME } }) },
    '/api/meta/session': lire('metaSession', 'Utilisateur courant', objet),
    '/api/meta/app': lire('metaApplication', "Le modèle vu par l'utilisateur courant (defar-meta/1)", objet),
    '/api/tasks': lire('taches', "Étapes d'approbation en attente", page(REF('Tache')), { parameters: PAGINATION }),
    '/api/tasks/count': lire('nombreDeTaches', 'Nombre de tâches', REF('Compte')),
    '/api/notifications': lire('notifications', 'Notifications', page(REF('Notification')), {
      parameters: [...PAGINATION, { name: 'unread', in: 'query', schema: { type: 'boolean' }, description: 'Seulement les non lues' }],
    }),
    '/api/notifications/count': lire('nombreDeNotifications', 'Notifications non lues', REF('Compte')),
    '/api/notifications/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      ...lire('notification', "Une notification de l'utilisateur", REF('Notification')),
    },
    '/api/notifications/{id}/read': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      post: op('lireNotification', 'Marque une notification comme lue', { responses: { 204: reponse('Lue'), default: PROBLEME } }),
    },
    '/api/files': {
      post: op('deposerFichier', 'Dépose un fichier', {
        requestBody: {
          required: true,
          content: { 'multipart/form-data': { schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', contentMediaType: 'application/octet-stream' }, entity: { type: 'string' }, attribute: { type: 'string' } } } } },
        },
        responses: { 201: reponse('Fichier déposé', REF('Fichier')), default: PROBLEME },
      }),
    },
    '/api/files/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      get: op('lireFichier', 'Télécharge un fichier', { responses: { 200: { description: 'Contenu du fichier', content: { 'application/octet-stream': {} } }, default: PROBLEME } }),
    },
    '/api/screens/{module}/{screen}/conditions': {
      parameters: [
        { name: 'module', in: 'path', required: true, schema: { type: 'string' } },
        { name: 'screen', in: 'path', required: true, schema: { type: 'string' } },
      ],
      post: op('conditions', "Conditions d'affichage d'un écran", {
        requestBody: { content: json(objet) },
        responses: { 200: reponse('Valeur de chaque règle citée par un when, et des membres calculés que montre l\'écran', { type: 'object', required: ['conditions'], properties: { conditions: { type: 'object', additionalProperties: { type: 'boolean' } }, computed: { type: 'object', additionalProperties: true } } }), default: PROBLEME },
      }),
    },
    '/api/screens/{module}/{screen}/export': {
      parameters: [
        { name: 'module', in: 'path', required: true, schema: { type: 'string' } },
        { name: 'screen', in: 'path', required: true, schema: { type: 'string' } },
      ],
      get: op('exporterTableau', "Export d'un tableau d'un écran (docs/contrat-api.md, « Export d'un tableau »)", {
        parameters: [
          { name: 'format', in: 'query', schema: { type: 'string', enum: ['xlsx', 'csv', 'values'], default: 'xlsx' }, description: 'xlsx, csv, ou values : les valeurs canoniques au lieu du fichier' },
          { name: 'table', in: 'query', schema: { type: 'string' }, description: "Attribut id du tableau (défaut : la première liste de l'écran, sinon sa première synthèse)" },
          PARAMETRE('filter'), PARAMETRE('q'), PARAMETRE('sort'),
        ],
        responses: {
          200: { description: 'Le fichier, ou ses valeurs canoniques', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } }, 'text/csv': { schema: { type: 'string' } }, ...json(REF('TableauExporte')) } },
          default: PROBLEME,
        },
      }),
    },
  };
}

/** Schémas des paramètres applicatifs, ajoutés au document seulement si le modèle en déclare. */
const COMPOSANTS_PARAMETRES = {
  Parametre: {
    type: 'object',
    required: ['id', 'module', 'name', 'label', 'type', 'default', 'value', 'isDefault', 'editable', '_version'],
    properties: {
      id: { type: 'string', description: 'module:nom' }, module: { type: 'string' }, name: { type: 'string' }, label: { type: 'string' }, description: { type: 'string' },
      type: { enum: ['integer', 'decimal', 'amount', 'boolean', 'date', 'enum'] }, default: {}, min: {}, max: {}, enum: { type: 'string' }, unit: { type: 'string' },
      value: {}, isDefault: { type: 'boolean' }, editable: { type: 'boolean' }, _version: { type: 'integer', minimum: 0 },
    },
  },
  ChangementDeParametre: {
    type: 'object',
    required: ['at', 'by', 'before', 'after', 'reset'],
    properties: { at: { type: 'string', format: 'date-time' }, by: REF('Utilisateur'), before: {}, after: {}, reset: { type: 'boolean' } },
  },
};

/** Valeurs canoniques d'un document (defar-document-valeurs/1) et réponse de la vérification d'un code. */
const COMPOSANTS_DOCUMENTS = {
  ValeursDeDocument: {
    type: 'object',
    required: ['format', 'document', 'template', 'record', 'definitive', 'producedAt', 'fields'],
    properties: {
      format: { const: 'defar-document-valeurs/1' },
      document: { type: 'string' },
      template: { type: 'string', description: 'Empreinte sha256 du gabarit' },
      record: { type: 'string' },
      definitive: { type: 'boolean' },
      producedAt: { type: 'string', format: 'date-time' },
      fields: { type: 'object', additionalProperties: true },
    },
  },
  VerificationDeDocument: {
    type: 'object',
    required: ['document', 'label', 'producedAt', 'sha256'],
    properties: {
      document: { type: 'string' },
      label: { type: 'string', description: 'Libellé du document' },
      producedAt: { type: 'string', format: 'date-time' },
      sha256: { type: 'string' },
      record: { type: 'object', required: ['id', 'label'], properties: { id: { type: 'string' }, label: { type: 'string' } }, description: "Présent si l'utilisateur lit l'enregistrement" },
    },
  },
};

/** Vérification d'un document figé par son code (docs/contrat-api.md, « Documents »). */
function cheminsDocuments() {
  return {
    '/api/documents/verification/{code}': {
      parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string' }, description: 'Code de vérification (douze caractères, groupés par quatre)' }],
      get: operation('verifierDocument', "Vérifie un document produit par son code (ouvert à tout utilisateur connecté)", 'application', {
        responses: { 200: reponse('Le document, et son enregistrement si vous le lisez', REF('VerificationDeDocument')), default: PROBLEME },
      }),
    },
  };
}

/** Types qu'admettent le logo et la police (docs/contrat-api.md, « Métadonnées »), dans l'ordre de spring-react. */
const TYPES_DES_RESSOURCES_DU_THEME = ['image/png', 'image/jpeg', 'font/ttf', 'font/otf'];

/** Logo et police du système de design (docs/contrat-api.md, « Métadonnées ») : route anonyme, décrite si le modèle en cite. */
function cheminsRessourcesDuTheme() {
  return {
    '/api/meta/assets/{resource}': {
      parameters: [{ name: 'resource', in: 'path', required: true, schema: { type: 'string', pattern: '^[0-9a-f]{64}$' }, description: 'Empreinte SHA-256 de la ressource, citée par designSystem.logo ou designSystem.font' }],
      get: operation('ressourceDuTheme', 'Logo ou police du système de design (anonyme, immuable)', 'application', {
        security: [],
        responses: {
          200: { description: 'Les octets de la ressource, avec son type', content: Object.fromEntries(TYPES_DES_RESSOURCES_DU_THEME.map((t) => [t, { schema: { type: 'string', format: 'binary' } }])) },
          default: PROBLEME,
        },
      }),
    },
  };
}

/** Paramètres applicatifs (docs/contrat-api.md, « Paramètres applicatifs ») : lecture, modification, retour au défaut, journal. */
function cheminsParametres() {
  const op = (id, resume, plus) => operation(id, resume, 'application', plus);
  const chemin = [
    { name: 'module', in: 'path', required: true, schema: { type: 'string' } },
    { name: 'name', in: 'path', required: true, schema: { type: 'string' } },
  ];
  return {
    '/api/settings': {
      get: op('parametres', 'Paramètres applicatifs : définition, valeur courante, droit de modification', {
        responses: { 200: reponse('Paramètres applicatifs', { type: 'object', required: ['items'], properties: { items: { type: 'array', items: REF('Parametre') } } }), default: PROBLEME },
      }),
    },
    '/api/settings/{module}/{name}': {
      parameters: chemin,
      put: op('modifierParametre', "Modifie la valeur d'un paramètre", {
        requestBody: { required: true, content: json({ type: 'object', required: ['value'], properties: { value: {}, _version: { type: 'integer', minimum: 0 } } }) },
        responses: { 200: reponse('Paramètre modifié', REF('Parametre')), default: PROBLEME },
      }),
      delete: op('revenirAuDefaut', 'Ramène un paramètre à sa valeur par défaut', {
        requestBody: { content: json({ type: 'object', properties: { _version: { type: 'integer', minimum: 0 } } }) },
        responses: { 200: reponse('Paramètre revenu au défaut', REF('Parametre')), default: PROBLEME },
      }),
    },
    '/api/settings/{module}/{name}/history': {
      parameters: chemin,
      get: op('journalDuParametre', "Journal des changements d'un paramètre (droit de modification requis)", {
        parameters: PAGINATION,
        responses: { 200: reponse('Changements, le plus récent d\'abord', page(REF('ChangementDeParametre'))), default: PROBLEME },
      }),
    },
  };
}

/** Remplacement d'un approbateur absent (docs/contrat-api.md, « Remplacements ») : schémas propres et champs ajoutés. */
function composantsRemplacements() {
  const avec = (schema, plus) => ({ ...schema, properties: { ...schema.properties, ...plus } });
  const approbation = structuredClone(COMPOSANTS.Approbation);
  Object.assign(approbation.properties.steps.items.properties, {
    onBehalfOf: REF('Utilisateur'),
    approvers: { type: 'array', items: { type: 'object', required: ['login', 'label'], properties: { login: { type: 'string' }, label: { type: 'string' }, replacedBy: { type: 'array', items: REF('Utilisateur') } } } },
  });
  return {
    Approbation: approbation,
    EntreeHistorique: avec(COMPOSANTS.EntreeHistorique, { onBehalfOf: REF('Utilisateur') }),
    Tache: avec(COMPOSANTS.Tache, { onBehalfOf: REF('Utilisateur') }),
    Remplacement: {
      type: 'object',
      required: ['id', 'absent', 'replacement', 'from', 'to', 'modules', 'status', 'replacementAbsent', 'createdBy', 'createdAt', 'canStop'],
      properties: {
        id: { type: 'string' }, absent: REF('Utilisateur'), replacement: REF('Utilisateur'),
        from: { type: 'string', format: 'date' }, to: { type: 'string', format: 'date' },
        modules: { type: ['array', 'null'], items: { type: 'string' }, description: 'Modules concernés ; null : tous' },
        status: { enum: ['upcoming', 'active', 'ended', 'stopped'] },
        replacementAbsent: { type: 'boolean', description: 'Le remplaçant est lui-même remplacé sur une partie de la période' },
        createdBy: REF('Utilisateur'), createdAt: { type: 'string', format: 'date-time' },
        stoppedBy: REF('Utilisateur'), stoppedAt: { type: 'string', format: 'date-time' }, canStop: { type: 'boolean' },
      },
    },
    NouveauRemplacement: {
      type: 'object',
      required: ['replacement', 'from', 'to'],
      properties: {
        absent: { type: 'string', description: 'Personne absente ; réservé à qui gère les remplacements, sinon soi-même' },
        replacement: { type: 'string' }, from: { type: 'string', format: 'date' }, to: { type: 'string', format: 'date' },
        modules: { type: 'array', items: { type: 'string' }, minItems: 1 },
      },
      additionalProperties: false,
    },
  };
}

function cheminsRemplacements() {
  const op = (id, resume, plus) => operation(id, resume, 'remplacements', plus);
  const texte = (name, description, plus = {}) => ({ name, in: 'query', schema: { type: 'string', ...plus }, description });
  return {
    '/api/replacements': {
      get: op('remplacements', "Remplacements donnés et reçus par l'utilisateur", {
        parameters: [texte('scope', 'managed : ceux qui touchent les modules dont il gère les remplacements', { enum: ['managed'] }), ...PAGINATION],
        responses: { 200: reponse("Remplacements, le début le plus récent d'abord", page(REF('Remplacement'))), default: PROBLEME },
      }),
      post: op('declarerRemplacement', 'Nomme un remplaçant pour une période', {
        requestBody: { required: true, content: json(REF('NouveauRemplacement')) },
        responses: { 201: reponse('Remplacement déclaré', REF('Remplacement')), default: PROBLEME },
      }),
    },
    '/api/replacements/candidates': {
      get: op('candidatsAuRemplacement', "Personnes de l'annuaire qu'un circuit admettrait comme remplaçant", {
        parameters: [
          texte('q', 'Nom ou identifiant cherché, deux lettres au moins'),
          texte('modules', 'Modules visés, séparés par des virgules ; tous par défaut'),
          texte('role', 'replacement (par défaut), ou absent : la personne à remplacer, réservé à qui gère les remplacements', { enum: ['replacement', 'absent'] }),
        ],
        responses: { 200: reponse('Personnes trouvées, vingt au plus', { type: 'object', required: ['items'], properties: { items: { type: 'array', items: REF('Utilisateur') } } }), default: PROBLEME },
      }),
    },
    '/api/replacements/{id}/stop': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      post: op('arreterRemplacement', 'Met fin à un remplacement en cours ou à venir', {
        responses: { 200: reponse('Remplacement arrêté', REF('Remplacement')), default: PROBLEME },
      }),
    },
  };
}

/** Reprise de données (docs/conception-reprise.md, section 7) : schémas, décrits seulement à qui une reprise est permise. */
const PERSONNE = { type: 'object', required: ['login', 'label'], properties: { login: { type: ['string', 'null'] }, label: { type: 'string' } } };
const COMPOSANTS_REPRISE = {
  Reprise: {
    type: 'object',
    required: ['id', 'label', 'entity', 'source', 'after', 'lastApplied'],
    properties: {
      id: { type: 'string', description: 'module:nom' }, label: { type: 'string' }, description: { type: 'string' }, entity: { type: 'string' },
      source: { type: 'object', description: 'Format (csv), encodage, séparateur, ligne d\'en-tête' },
      columns: {
        type: 'array',
        description: 'Colonnes que le fichier doit porter, avec le membre rempli et la conversion déclarée',
        items: { type: 'object', required: ['header', 'member', 'label', 'type', 'required'], properties: { header: { type: 'string' }, member: { type: 'string' }, label: { type: 'string' }, type: { type: 'string' }, required: { type: 'boolean' }, dateFormat: { type: 'string' }, decimal: { type: 'string' }, thousands: { type: 'string' }, true: { type: 'array', items: { type: 'string' } }, false: { type: 'array', items: { type: 'string' } }, values: { type: 'object', additionalProperties: { type: 'string' } }, split: { type: 'string' } } },
      },
      exemptions: { type: 'array', items: REF('ExemptionDeReprise') },
      after: { type: 'array', items: { type: 'string' }, description: 'Reprises à appliquer avant (indication)' },
      lastApplied: { type: ['object', 'null'], properties: { at: { type: 'string' }, run: { type: 'string' }, counts: { type: 'object' } } },
    },
  },
  ExemptionDeReprise: {
    type: 'object',
    required: ['kind'],
    properties: { kind: { enum: ['notInPast', 'rule'] }, member: { type: 'string' }, rule: { type: 'string' }, label: { type: 'string' } },
  },
  LigneDeLot: {
    type: 'object',
    required: ['line', 'outcome'],
    properties: {
      line: { type: 'integer' }, outcome: { enum: ['created', 'updated', 'unchanged', 'rejected'] }, record: { type: 'string' }, closedCorrection: { type: 'boolean' },
      errors: { type: 'array', items: { type: 'object', required: ['path', 'code', 'message'], properties: { column: { type: 'string' }, path: { type: 'string' }, code: { type: 'string' }, message: { type: 'string' } } } },
      warnings: { type: 'array', items: { type: 'object', required: ['path', 'code', 'message'], properties: { column: { type: 'string' }, path: { type: 'string' }, code: { type: 'string' }, message: { type: 'string' } } } },
    },
  },
  LotDeReprise: {
    type: 'object',
    required: ['id', 'import', 'label', 'status', 'by', 'checkedAt', 'file', 'plan', 'counts'],
    properties: {
      id: { type: 'string' }, import: { type: 'string' }, label: { type: 'string' }, entity: { type: 'string' }, status: { enum: ['checked', 'applied', 'rejected'] }, by: PERSONNE,
      checkedAt: { type: 'string' }, appliedAt: { type: ['string', 'null'] }, rejectedAt: { type: 'string' }, windowUntil: { type: ['string', 'null'] },
      file: { type: 'object', properties: { sha256: { type: 'string' }, size: { type: 'integer' }, lines: { type: 'integer' } } },
      model: { type: 'string' }, declaration: { type: 'string' }, plan: { type: 'object', properties: { sha256: { type: 'string' } } },
      counts: { type: 'object', properties: { created: { type: 'integer' }, updated: { type: 'integer' }, unchanged: { type: 'integer' }, rejected: { type: 'integer' }, warnings: { type: 'integer' } } },
      ignoredColumns: { type: 'array', items: { type: 'string' } }, exemptions: { type: 'array', items: REF('ExemptionDeReprise') },
      columns: { type: 'object', description: 'Par en-tête : lignes qui portent au moins une erreur (errors) ou un avertissement (warnings) sur la colonne', additionalProperties: { type: 'object', properties: { errors: { type: 'integer' }, warnings: { type: 'integer' } } } },
      items: { type: 'array', items: REF('LigneDeLot') }, page: { type: 'integer' }, size: { type: 'integer' }, total: { type: 'integer' },
    },
  },
};
const MARQUE_DE_REPRISE = {
  type: 'object',
  description: 'Dernier lot de reprise qui a écrit cet enregistrement ; servi sur la fiche seulement, jamais dans les listes.',
  required: ['import', 'label', 'run', 'outcome', 'at', 'by'],
  properties: { import: { type: 'string' }, label: { type: 'string' }, run: { type: 'string' }, outcome: { enum: ['created', 'updated', 'corrected'] }, at: { type: 'string' }, by: PERSONNE },
};

function cheminsReprise() {
  const op = (id, resume, plus) => operation(id, resume, 'application', plus);
  const chemin = [{ name: 'module', in: 'path', required: true, schema: { type: 'string' } }, { name: 'name', in: 'path', required: true, schema: { type: 'string' } }];
  const lot = [...chemin, { name: 'run', in: 'path', required: true, schema: { type: 'string' } }];
  const fichier = (plan) => ({
    required: true,
    content: { 'multipart/form-data': { schema: { type: 'object', required: plan ? ['file', 'plan'] : ['file'], properties: { file: { type: 'string', format: 'binary' }, ...(plan ? { plan: { type: 'string', description: 'Empreinte du plan confirmé (plan.sha256 du lot contrôlé)' } } : {}) } } } },
  });
  return {
    '/api/imports': { get: op('reprises', 'Reprises de données que l\'utilisateur peut lancer, et la fenêtre', { responses: { 200: reponse('Fenêtre et reprises', { type: 'object', required: ['window', 'items'], properties: { window: { type: 'object', properties: { open: { type: 'boolean' }, until: { type: ['string', 'null'] }, reason: { type: ['string', 'null'], description: 'Motif donné par l\'exploitant à l\'ouverture' } } }, items: { type: 'array', items: REF('Reprise') } } }), default: PROBLEME } }) },
    '/api/imports/{module}/{name}/check': { parameters: chemin, post: op('controlerReprise', 'Contrôle à blanc d\'un fichier : rien n\'est écrit', { requestBody: fichier(false), responses: { 201: reponse('Lot contrôlé', REF('LotDeReprise')), default: PROBLEME } }) },
    '/api/imports/{module}/{name}/runs': { parameters: chemin, get: op('lotsDeReprise', 'Journal des lots, le plus récent d\'abord', { parameters: PAGINATION, responses: { 200: reponse('Lots', page(REF('LotDeReprise'))), default: PROBLEME } }) },
    '/api/imports/{module}/{name}/runs/{run}': { parameters: lot, get: op('lotDeReprise', 'Un lot et son compte rendu', { parameters: [...PAGINATION, { name: 'outcome', in: 'query', schema: { enum: ['rejected', 'warnings', 'created', 'updated', 'unchanged', 'all'] } }, { name: 'column', in: 'query', description: 'Seulement les lignes qui portent une erreur ou un avertissement sur cette colonne (son en-tête)', schema: { type: 'string' } }], responses: { 200: reponse('Lot', REF('LotDeReprise')), default: PROBLEME } }) },
    '/api/imports/{module}/{name}/runs/{run}/apply': { parameters: lot, post: op('appliquerReprise', 'Application tout ou rien du lot contrôlé, sur le même fichier et le plan confirmé', { requestBody: fichier(true), responses: { 200: reponse('Lot appliqué', REF('LotDeReprise')), default: PROBLEME } }) },
    '/api/imports/{module}/{name}/runs/{run}/report': { parameters: lot, get: op('compteRenduDeReprise', 'Compte rendu du lot en CSV, sans valeur du fichier', { responses: { 200: { description: 'CSV', content: { 'text/csv': { schema: { type: 'string' } } } }, default: PROBLEME } }) },
  };
}

/** Validation d'une étape de chaque assistant servi à l'utilisateur (docs/contrat-api.md, « Validation d'une étape »). */
function cheminsAssistants(meta) {
  const chemins = {};
  for (const [ref, s] of Object.entries(meta.screens ?? {})) {
    if (s.template !== 'wizard' || !s.entity || !meta.entities[s.entity]) continue;
    let etapes = 0;
    const compter = (n) => {
      if (Array.isArray(n)) { n.forEach(compter); return; }
      if (!n || typeof n !== 'object') return;
      const [nom] = Object.keys(n);
      const corps = n[nom];
      if (!corps || typeof corps !== 'object' || Array.isArray(corps)) { compter(corps); return; }
      if (nom === 'wizard') { etapes = [].concat(corps.content ?? []).filter((x) => x && typeof x === 'object' && Object.keys(x)[0] === 'step').length; return; }
      compter(corps.content);
    };
    compter(s.content);
    const [module, id] = ref.split(':');
    chemins[`/api/screens/${module}/${id}/validate`] = {
      post: operation(`validerEtape.${nomDe(ref)}`, `Validation d'une étape : ${s.title ?? id}`, module, {
        parameters: [{ name: 'step', in: 'query', required: true, schema: { type: 'integer', minimum: 1, maximum: etapes }, description: 'Numéro de l\'étape, à partir de 1 (étapes masquées comprises)' }],
        requestBody: { required: true, content: json(REF(`${nomDe(s.entity)}.ecriture`)) },
        responses: { 200: reponse('Erreurs jugeables à cette étape, chacune avec son étape', REF('ErreursEtape')), default: PROBLEME },
      }),
    };
  }
  return chemins;
}

/**
 * Document OpenAPI 3.1. meta : le document /api/meta/app de l'utilisateur ; apis : les API déclarées
 * des fonctionnalités qui lui sont ouvertes (modèle résolu, rubrique api) ; essai : mode essai
 * (authentification HTTP Basic) ou production (jeton porteur OIDC).
 */
export function documentOpenApi(meta, apis, { essai = false, reprises = [], entitesReprises = [] } = {}) {
  const schemas = { ...COMPOSANTS };
  const paths = cheminsCommuns();
  for (const [ref, e] of Object.entries(meta.entities)) {
    Object.assign(schemas, schemasEntite(meta, ref, e));
    if (!e.compositionOf) Object.assign(paths, cheminsEntite(meta, ref, e));
  }
  Object.assign(paths, cheminsApis(meta, apis));
  Object.assign(paths, cheminsAssistants(meta));
  // Documents : schémas des valeurs canoniques et route de vérification, si une entité servie a des documents.
  if (Object.values(meta.entities).some((e) => e.documents?.length)) {
    Object.assign(schemas, COMPOSANTS_DOCUMENTS);
    Object.assign(paths, cheminsDocuments());
    // _allowed.documents : décrit seulement ici, comme la route de vérification (un modèle sans document garde le
    // schéma Permissions qu'il avait, et que les cibles reproduisent).
    const { properties, ...permissions } = schemas.Permissions;
    schemas.Permissions = {
      ...permissions,
      properties: {
        ...properties,
        documents: { type: 'array', items: { type: 'string' }, description: 'Documents que l\'utilisateur peut obtenir à la demande sur cet enregistrement (noms courts) ; seulement sur une entité qui a des documents.' },
      },
    };
  }
  // Spécimens de signature servis (attribut renderOnly) : leur forme sans identifiant.
  if (Object.values(meta.entities).some((e) => Object.values(e.members ?? {}).some((m) => m.renderOnly))) {
    schemas.FichierRenduSeul = {
      type: 'object',
      description: 'Spécimen de signature (attribut image renderOnly) : son nom, sa taille et son type, jamais son identifiant ; seul le rendu d\'un document le lit.',
      required: ['name', 'size', 'contentType'],
      properties: { name: { type: 'string' }, size: { type: 'integer' }, contentType: { type: 'string' } },
    };
  }
  // Logo et police : la route anonyme qui les sert, seulement si le système de design en cite (un modèle sans eux garde
  // le document OpenAPI que les cibles reproduisent).
  if (meta.app?.designSystem?.logo || meta.app?.designSystem?.font) Object.assign(paths, cheminsRessourcesDuTheme());
  // Paramètres applicatifs : chemins et schémas seulement si le modèle en déclare (clé settings de meta).
  if (meta.settings !== undefined) {
    Object.assign(schemas, COMPOSANTS_PARAMETRES);
    Object.assign(paths, cheminsParametres());
  }
  // Remplacement d'un approbateur : chemins, schémas et champs onBehalfOf et replacedBy, seulement si un circuit en admet.
  if (meta.replacements !== undefined) {
    Object.assign(schemas, composantsRemplacements());
    Object.assign(paths, cheminsRemplacements());
  }
  // Reprise de données : la marque _import au schéma de lecture de chaque entité visée, pour qui la lit ; chemins et
  // schémas des reprises seulement pour qui en a une permise (docs/conception-reprise.md, section 7).
  for (const ref of entitesReprises) {
    const lu = schemas[nomDe(ref)];
    if (lu && !meta.entities[ref]?.compositionOf) lu.properties = { ...lu.properties, _import: nullable(REF('MarqueDeReprise')) };
    if (lu) schemas.MarqueDeReprise = MARQUE_DE_REPRISE;
  }
  if (reprises.length) {
    Object.assign(schemas, COMPOSANTS_REPRISE);
    Object.assign(paths, cheminsReprise());
  }
  const info = { title: meta.app.label ?? meta.app.name, version: meta.app.version ?? '0.0.0' };
  const schemeAuth = essai ? { essai: { type: 'http', scheme: 'basic', description: 'Mode essai : identifiant d\'un persona, mot de passe ignoré' } } : { oidc: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Jeton porteur OIDC' } };
  return {
    openapi: '3.1.0',
    info,
    tags: [{ name: 'application' }, ...Object.entries(meta.modules).map(([nom, m]) => (typeof m.label === 'string' ? { name: nom, description: m.label } : { name: nom }))],
    security: [{ [Object.keys(schemeAuth)[0]]: [] }],
    paths,
    components: {
      schemas,
      parameters: PARAMETRES,
      responses: { Probleme: { description: 'Erreur (RFC 9457)', content: { 'application/problem+json': { schema: REF('Probleme') } } } },
      securitySchemes: schemeAuth,
    },
  };
}

/** Document OpenAPI vu par une session du moteur de référence. */
export function openApiPour(moteur, session, meta) {
  const fonctionnalites = moteur.fonctionnalitesDe(session);
  const apis = Object.entries(moteur.modele.features).filter(([ref]) => fonctionnalites.has(ref)).flatMap(([, f]) => f.api ?? []);
  // Une transition réservée au système (system: true) n'est déclenchable par aucun utilisateur : elle n'est pas décrite.
  const systeme = (ref, id) => Boolean(moteur.transitions.get(ref)?.get(id)?.t.system);
  const utiles = { ...meta, workflows: meta.workflows.map((w) => ({ ...w, transitions: w.transitions.filter((t) => !systeme(w.entity, t.id)) })) };
  return documentOpenApi(utiles, apis, { essai: moteur.modeEssai, reprises: reprisesPermises(moteur, session), entitesReprises: [...moteur.entitesReprises] });
}
