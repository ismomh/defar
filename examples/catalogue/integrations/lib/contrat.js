// Lecture d'un contrat OpenAPI 3.1 réduit (module integrations) : contrôle du sous-ensemble admis,
// résolution des $ref et forme normalisée des opérations, authentification tirée du contrat.
// Partagé par le validateur et le traducteur du type « service ». Fonctions pures : aucune
// lecture de disque (le texte du contrat est fourni par l'appelant), aucun état gardé.
// Sous-ensemble : docs/conception-primitives.md de defar, section 8.2.

const METHODES = ['get', 'put', 'post', 'delete', 'patch'];
const METHODES_HORS = ['head', 'options', 'trace'];
const MOTS_SCHEMA = new Set(['type', 'properties', 'required', 'additionalProperties', 'enum', 'items', 'format', 'minimum', 'maximum', 'minLength', 'maxLength', 'pattern']);
const ANNOTATIONS_GARDEES = new Set(['title', 'description', 'default', 'examples', 'deprecated', 'readOnly', 'writeOnly']);
const ANNOTATIONS_JETEES = new Set(['example', '$comment', 'externalDocs', 'xml']);
const TYPES = new Set(['string', 'integer', 'number', 'boolean', 'object', 'array', 'null']);
const FORMATS = new Set(['date', 'date-time']);
const ID_OPERATION = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const EN_TETE = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
export const EN_TETES_RESERVES = ['host', 'content-length', 'content-type', 'authorization', 'idempotency-key', 'connection', 'transfer-encoding'];

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Erreur de sous-ensemble levée pendant la normalisation, rattrapée par analyserContrat. */
class HorsSousEnsemble extends Error {}

// ------------------------------------------------------------------ motifs (pattern)

/**
 * Le motif appartient-il au sous-ensemble sans retour arrière ? Classes de caractères, ancres,
 * quantificateurs ?, *, +, {n}, {n,}, {n,m} sur un caractère ou une classe, alternance au
 * premier niveau ; pas de groupe, de référence arrière, d'assertion ni de quantificateur paresseux.
 * Au plus un quantificateur variable (?, *, +, {n,}, {n,m} avec m > n) par alternative, et une
 * alternative qui en a un commence par ^ : deux atomes variables qui se recouvrent (^\d*\d*$)
 * coûtent O(n^k) en retour arrière, et un atome variable sans ancre de début (\d+$) O(n²), le
 * moteur reprenant à chaque position. Ainsi borné, un motif s'évalue en temps linéaire.
 */
export function motifAdmis(motif) {
  if (typeof motif !== 'string') return false;
  try {
    new RegExp(motif, 'u'); // eslint-disable-line no-new
  } catch {
    return false;
  }
  const SYNTAXE = '^$\\.*+?()[]{}|/-';
  const CLASSES = 'dDwWsS';
  const CONTROLES = 'tnrfv';
  let i = 0;
  const n = motif.length;
  const echappement = (dansClasse) => {
    const c = motif[i + 1];
    if (c === undefined) return false;
    if (CLASSES.includes(c) || CONTROLES.includes(c) || SYNTAXE.includes(c)) { i += 2; return true; }
    // Un seul caractère désigné par son code, ou une propriété Unicode (\p{L}).
    const code = /^\\(u[0-9A-Fa-f]{4}|u\{[0-9A-Fa-f]{1,6}\}|x[0-9A-Fa-f]{2}|[pP]\{[A-Za-z_=]+\})/.exec(motif.slice(i));
    if (code) { i += code[0].length; return true; }
    return false; // références arrière, \b, \B…
  };
  const classe = () => {
    i += 1; // [
    if (motif[i] === '^') i += 1;
    let elements = 0;
    while (i < n && motif[i] !== ']') {
      if (motif[i] === '\\') { if (!echappement(true)) return false; } else if (motif[i] === '[') return false; else i += 1;
      elements += 1;
    }
    if (motif[i] !== ']' || elements === 0) return false;
    i += 1;
    return true;
  };
  let variables = 0; // quantificateurs variables de l'alternative en cours
  const quantificateur = () => {
    const c = motif[i];
    if (c === '?' || c === '*' || c === '+') { i += 1; variables += 1; }
    else if (c === '{') {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(motif.slice(i));
      if (!m) return false;
      if (m[3] !== undefined && m[3] !== '' && Number(m[3]) < Number(m[1])) return false;
      if (m[2] !== undefined && (m[3] === '' || Number(m[3]) > Number(m[1]))) variables += 1;
      i += m[0].length;
    } else return true;
    // Pas de quantificateur paresseux ni de quantificateur empilé.
    return !['?', '*', '+', '{'].includes(motif[i]);
  };
  while (i <= n) {
    // Une alternative : ^? terme* $?
    const ancree = motif[i] === '^';
    if (ancree) i += 1;
    variables = 0;
    while (i < n && motif[i] !== '|' && !(motif[i] === '$' && (i + 1 === n || motif[i + 1] === '|'))) {
      const c = motif[i];
      if (c === '\\') { if (!echappement(false)) return false; }
      else if (c === '[') { if (!classe()) return false; }
      else if ('()]{}*+?^$|'.includes(c)) return false;
      else i += 1;
      if (!quantificateur()) return false;
    }
    if (variables > 1 || (variables === 1 && !ancree)) return false;
    if (motif[i] === '$') i += 1;
    if (i >= n) return true;
    if (motif[i] !== '|') return false;
    i += 1;
  }
  return true;
}

// ------------------------------------------------------------------ références internes

/** Cible d'un $ref local « #/components/<rubrique>/<nom> ». */
function cible(contrat, ref, rubrique, lieu) {
  const prefixe = `#/components/${rubrique}/`;
  if (typeof ref !== 'string' || !ref.startsWith(prefixe)) {
    throw new HorsSousEnsemble(`${lieu} : référence « ${ref} » non admise (seules les références #/components/${rubrique}/… le sont)`);
  }
  const nom = ref.slice(prefixe.length).replace(/~1/g, '/').replace(/~0/g, '~');
  const valeur = contrat.components?.[rubrique]?.[nom];
  if (valeur === undefined) throw new HorsSousEnsemble(`${lieu} : référence « ${ref} » introuvable dans le contrat`);
  return valeur;
}

/** Objet désigné directement ou par un $ref vers components/<rubrique>. */
function deref(contrat, objet, rubrique, lieu) {
  if (estObjet(objet) && objet.$ref !== undefined) return cible(contrat, objet.$ref, rubrique, lieu);
  return objet;
}

// ------------------------------------------------------------------ schémas

/**
 * Bornes de la forme normalisée d'un contrat (ses $ref résolus) : sans elles, des références en graphe
 * (deux propriétés vers le même schéma, sur plusieurs niveaux) doublent la taille à chaque niveau — un
 * contrat de 3 Ko donnerait un modèle de 60 Mo.
 */
export const LIMITE_SCHEMAS = 10000; // schémas de la forme normalisée, pour tout le contrat
export const LIMITE_PROFONDEUR = 32; // imbrication de properties, items et additionalProperties

/** Budget de normalisation d'un contrat : un par analyse, partagé par toutes ses opérations. */
export const nouveauBudget = () => ({ schemas: 0 });

/** Schéma du sous-ensemble, $ref résolus (refus des cycles) ; annotations non retenues écartées. */
export function normaliserSchema(contrat, schema, lieu, pile = [], budget = nouveauBudget(), profondeur = 0) {
  if (!estObjet(schema)) throw new HorsSousEnsemble(`${lieu} : un schéma doit être un objet`);
  if (schema.$ref !== undefined) {
    const autres = Object.keys(schema).filter((k) => k !== '$ref' && !ANNOTATIONS_GARDEES.has(k) && !ANNOTATIONS_JETEES.has(k) && !k.startsWith('x-'));
    if (autres.length) throw new HorsSousEnsemble(`${lieu} : « ${autres[0]} » à côté de $ref n'est pas admis`);
    if (pile.includes(schema.$ref)) throw new HorsSousEnsemble(`${lieu} : référence cyclique « ${schema.$ref} »`);
    return normaliserSchema(contrat, cible(contrat, schema.$ref, 'schemas', lieu), `${lieu} → ${schema.$ref}`, [...pile, schema.$ref], budget, profondeur);
  }
  budget.schemas += 1;
  if (budget.schemas > LIMITE_SCHEMAS) {
    throw new HorsSousEnsemble(`${lieu} : une fois ses références résolues, le contrat dépasse ${LIMITE_SCHEMAS} schémas (références imbriquées en cascade) ; le réduire aux opérations et aux propriétés utiles`);
  }
  if (profondeur > LIMITE_PROFONDEUR) {
    throw new HorsSousEnsemble(`${lieu} : schéma imbriqué sur plus de ${LIMITE_PROFONDEUR} niveaux`);
  }
  const sous = (s, ou) => normaliserSchema(contrat, s, ou, pile, budget, profondeur + 1);
  const resultat = {};
  for (const [cle, valeur] of Object.entries(schema)) {
    if (cle.startsWith('x-') || ANNOTATIONS_JETEES.has(cle)) continue;
    if (ANNOTATIONS_GARDEES.has(cle)) { resultat[cle] = structuredClone(valeur); continue; }
    if (!MOTS_SCHEMA.has(cle)) {
      throw new HorsSousEnsemble(`${lieu} : le mot-clé « ${cle} » sort du sous-ensemble admis${['oneOf', 'anyOf', 'allOf', 'discriminator'].includes(cle) ? ' (une seule forme possible, sans composition)' : ''}`);
    }
    switch (cle) {
      case 'type': {
        const types = Array.isArray(valeur) ? valeur : [valeur];
        if (!types.length || types.some((t) => !TYPES.has(t))) throw new HorsSousEnsemble(`${lieu} : type « ${JSON.stringify(valeur)} » non admis`);
        resultat.type = structuredClone(valeur);
        break;
      }
      case 'properties':
        if (!estObjet(valeur)) throw new HorsSousEnsemble(`${lieu} : properties doit être un objet`);
        resultat.properties = Object.fromEntries(Object.entries(valeur).map(([nom, s]) => [nom, sous(s, `${lieu}.properties.${nom}`)]));
        break;
      case 'items':
        resultat.items = sous(valeur, `${lieu}.items`);
        break;
      case 'additionalProperties':
        resultat.additionalProperties = typeof valeur === 'boolean' ? valeur : sous(valeur, `${lieu}.additionalProperties`);
        break;
      case 'format':
        if (!FORMATS.has(valeur)) throw new HorsSousEnsemble(`${lieu} : format « ${valeur} » non admis (seuls date et date-time le sont)`);
        resultat.format = valeur;
        break;
      case 'pattern':
        if (!motifAdmis(valeur)) throw new HorsSousEnsemble(`${lieu} : le motif « ${valeur} » sort du sous-ensemble sans retour arrière`);
        resultat.pattern = valeur;
        break;
      case 'required':
      case 'enum':
        if (!Array.isArray(valeur) || (cle === 'enum' && !valeur.length)) throw new HorsSousEnsemble(`${lieu} : ${cle} doit être une liste${cle === 'enum' ? ' non vide' : ''}`);
        resultat[cle] = structuredClone(valeur);
        break;
      default: // minimum, maximum, minLength, maxLength
        if (typeof valeur !== 'number' || (cle.endsWith('Length') && (!Number.isInteger(valeur) || valeur < 0))) {
          throw new HorsSousEnsemble(`${lieu} : ${cle} doit être un nombre${cle.endsWith('Length') ? ' entier positif' : ''}`);
        }
        resultat[cle] = valeur;
    }
  }
  return resultat;
}

// ------------------------------------------------------------------ opérations

function normaliserParametres(contrat, communs, propres, chemin, lieu, budget) {
  const parCle = new Map();
  for (const [liste, ou] of [[communs, `${lieu}.parameters (chemin)`], [propres, `${lieu}.parameters`]]) {
    if (liste === undefined) continue;
    if (!Array.isArray(liste)) throw new HorsSousEnsemble(`${ou} : parameters doit être une liste`);
    liste.forEach((p0, i) => {
      const p = deref(contrat, p0, 'parameters', `${ou}[${i}]`);
      if (!estObjet(p) || typeof p.name !== 'string' || !p.name) throw new HorsSousEnsemble(`${ou}[${i}] : paramètre sans nom`);
      parCle.set(`${p.in}:${p.name}`, { p, ou: `${ou}[${i}]` });
    });
  }
  const pathParams = [];
  const queryParams = [];
  const noms = new Set();
  for (const { p, ou } of parCle.values()) {
    if (p.in !== 'path' && p.in !== 'query') throw new HorsSousEnsemble(`${ou} : paramètre « ${p.name} » ${p.in === undefined ? 'sans emplacement' : `en ${p.in}`} (seuls les paramètres de chemin et de requête sont admis)`);
    if (p.content !== undefined || p.schema === undefined) throw new HorsSousEnsemble(`${ou} : le paramètre « ${p.name} » doit être décrit par schema`);
    const styleAdmis = p.in === 'path' ? 'simple' : 'form';
    if ((p.style !== undefined && p.style !== styleAdmis) || p.explode === false || p.allowReserved === true) {
      throw new HorsSousEnsemble(`${ou} : sérialisation du paramètre « ${p.name} » non admise (style ${styleAdmis} par défaut seulement)`);
    }
    if (noms.has(p.name)) throw new HorsSousEnsemble(`${ou} : « ${p.name} » est à la fois paramètre de chemin et de requête`);
    noms.add(p.name);
    const schema = normaliserSchema(contrat, p.schema, `${ou}.schema`, [], budget);
    if (p.in === 'path') {
      if (p.required !== true) throw new HorsSousEnsemble(`${ou} : un paramètre de chemin doit être required`);
      pathParams.push({ name: p.name, required: true, schema });
    } else {
      queryParams.push({ name: p.name, required: p.required === true, schema });
    }
  }
  const dansChemin = [...chemin.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
  for (const nom of dansChemin) {
    if (!pathParams.some((p) => p.name === nom)) throw new HorsSousEnsemble(`${lieu} : le paramètre de chemin « ${nom} » n'est pas décrit`);
  }
  for (const p of pathParams) {
    if (!dansChemin.includes(p.name)) throw new HorsSousEnsemble(`${lieu} : le paramètre de chemin « ${p.name} » n'apparaît pas dans ${chemin}`);
  }
  return { pathParams, queryParams };
}

function normaliserCorps(contrat, corps0, lieu, budget) {
  if (corps0 === undefined) return null;
  const corps = deref(contrat, corps0, 'requestBodies', `${lieu}.requestBody`);
  const types = Object.keys(corps?.content ?? {});
  if (!types.length) return null;
  if (types.length !== 1 || types[0] !== 'application/json') {
    throw new HorsSousEnsemble(`${lieu}.requestBody : seul un corps application/json est admis (${types.join(', ')})`);
  }
  const schema = corps.content['application/json'].schema;
  if (schema === undefined) return {};
  const normalise = normaliserSchema(contrat, schema, `${lieu}.requestBody`, [], budget);
  if (normalise.type !== 'object') throw new HorsSousEnsemble(`${lieu}.requestBody : le corps doit être un objet (type: object)`);
  return normalise;
}

function normaliserReponse(contrat, reponses, lieu, budget) {
  const codes = Object.keys(reponses ?? {}).filter((c) => /^2\d\d$/.test(c)).map(Number).sort((a, b) => a - b);
  if (!codes.length) throw new HorsSousEnsemble(`${lieu}.responses : aucune réponse 2xx déclarée`);
  const status = codes[0];
  const reponse = deref(contrat, reponses[String(status)], 'responses', `${lieu}.responses.${status}`);
  const contenu = reponse?.content ?? {};
  if (!Object.keys(contenu).length) return { status, schema: null };
  if (!contenu['application/json']) throw new HorsSousEnsemble(`${lieu}.responses.${status} : seule une réponse application/json est lisible`);
  const schema = contenu['application/json'].schema;
  return { status, schema: schema === undefined ? {} : normaliserSchema(contrat, schema, `${lieu}.responses.${status}`, [], budget) };
}

// ------------------------------------------------------------------ authentification

/** Authentification déclarée dans l'élément → forme résolue, ou null. */
export function authDeclaree(auth) {
  if (auth === undefined) return null;
  if (typeof auth === 'string') return { kind: auth };
  return { kind: 'apiKey', header: auth.apiKey };
}

/** Forme résolue d'un schéma de sécurité OpenAPI, ou null s'il n'est pas pris en charge. */
function authDuSchema(s) {
  if (!estObjet(s)) return null;
  if (s.type === 'http' && String(s.scheme).toLowerCase() === 'bearer') return { kind: 'bearer' };
  if (s.type === 'http' && String(s.scheme).toLowerCase() === 'basic') return { kind: 'basic' };
  if (s.type === 'apiKey' && s.in === 'header' && EN_TETE.test(s.name ?? '') && !EN_TETES_RESERVES.includes(String(s.name).toLowerCase())) {
    return { kind: 'apiKey', header: s.name };
  }
  if (s.type === 'oauth2' && estObjet(s.flows?.clientCredentials)) {
    const url = s.flows.clientCredentials.tokenUrl;
    return typeof url === 'string' && /^https?:\/\//.test(url) ? { kind: 'oauth2ClientCredentials', tokenUrl: url } : { kind: 'oauth2ClientCredentials' };
  }
  return null;
}

/** Authentification tirée des exigences de sécurité des opérations : { auth } ou { raison }. */
function authDuContrat(contrat, exigences) {
  const schemas = contrat.components?.securitySchemes ?? {};
  const retenus = new Set();
  for (const { exigence, lieu } of exigences) {
    if (exigence === undefined || (Array.isArray(exigence) && !exigence.length)) continue;
    if (!Array.isArray(exigence)) return { raison: `${lieu} : security doit être une liste` };
    const alternatives = exigence.map((e) => Object.keys(e ?? {}));
    if (alternatives.some((a) => !a.length)) {
      if (alternatives.every((a) => !a.length)) continue; // [{}] : sans authentification
      return { raison: `${lieu} : authentification facultative` };
    }
    if (alternatives.length > 1 || alternatives[0].length > 1) return { raison: `${lieu} : plusieurs exigences de sécurité` };
    retenus.add(alternatives[0][0]);
  }
  if (!retenus.size) return { auth: { kind: 'none' } };
  if (retenus.size > 1) return { raison: `les opérations demandent des authentifications différentes (${[...retenus].join(', ')})` };
  const [nom] = retenus;
  const auth = authDuSchema(schemas[nom]);
  if (!auth) return { raison: `le schéma de sécurité « ${nom} » n'est pas pris en charge (clé en requête ou en cookie, openIdConnect, mutualTLS…) ou est introuvable` };
  return { auth };
}

/** Deux authentifications résolues désignent-elles la même chose ? (tokenUrl n'est qu'une valeur par défaut.) */
export function memeAuth(a, b) {
  return a.kind === b.kind && (a.kind !== 'apiKey' || String(a.header).toLowerCase() === String(b.header).toLowerCase());
}

// ------------------------------------------------------------------ contrat

/**
 * Analyse le texte d'un contrat réduit.
 * Rend { contrat, operations, auth, raisonAuth, problemes } :
 *  - contrat : objet lu, ou null s'il est illisible ;
 *  - operations : { operationId: { method, path, pathParams, queryParams, body, response } } ;
 *  - auth : authentification tirée du contrat, ou null (raisonAuth dit pourquoi) ;
 *  - problemes : [{ code, gravite: 'erreur' | 'avertissement', message }], codes contrat-illisible,
 *    contrat-hors-sous-ensemble, operation-sans-identifiant.
 */
export function analyserContrat(texte) {
  const problemes = [];
  const erreur = (code, message) => problemes.push({ code, gravite: 'erreur', message });
  let contrat;
  try {
    contrat = JSON.parse(texte);
  } catch (e) {
    erreur('contrat-illisible', `le contrat n'est pas un JSON lisible : ${e.message}`);
    return { contrat: null, operations: {}, auth: null, raisonAuth: null, problemes };
  }
  if (!estObjet(contrat) || typeof contrat.openapi !== 'string' || !estObjet(contrat.paths)) {
    erreur('contrat-illisible', "le contrat doit être un document OpenAPI (openapi et paths)");
    return { contrat: null, operations: {}, auth: null, raisonAuth: null, problemes };
  }
  if (!/^3\.1\.\d+$/.test(contrat.openapi)) {
    erreur('contrat-hors-sous-ensemble', `le contrat est en OpenAPI ${contrat.openapi} : seul OpenAPI 3.1 est admis (le contrat d'un fournisseur s'importe par l'opération importerContrat, qui le convertit)`);
    return { contrat, operations: {}, auth: null, raisonAuth: null, problemes };
  }

  const operations = {};
  const exigences = [];
  const budget = nouveauBudget();
  for (const [chemin, element] of Object.entries(contrat.paths)) {
    const lieuChemin = `paths.${chemin}`;
    try {
      if (!chemin.startsWith('/')) throw new HorsSousEnsemble(`${lieuChemin} : un chemin commence par /`);
      if (!estObjet(element) || element.$ref !== undefined) throw new HorsSousEnsemble(`${lieuChemin} : élément de chemin non admis`);
      for (const methode of METHODES_HORS) {
        if (element[methode] !== undefined) throw new HorsSousEnsemble(`${lieuChemin}.${methode} : méthode non admise`);
      }
    } catch (e) {
      if (!(e instanceof HorsSousEnsemble)) throw e;
      erreur('contrat-hors-sous-ensemble', e.message);
      continue;
    }
    for (const methode of METHODES) {
      const op = element[methode];
      if (op === undefined) continue;
      const lieu = `${lieuChemin}.${methode}`;
      if (typeof op?.operationId !== 'string' || !op.operationId) {
        problemes.push({ code: 'operation-sans-identifiant', gravite: 'avertissement', message: `${lieu} : opération sans operationId, inutilisable par callService` });
        continue;
      }
      try {
        if (!ID_OPERATION.test(op.operationId)) throw new HorsSousEnsemble(`${lieu} : operationId « ${op.operationId} » non admis (lettres, chiffres, _ . -)`);
        if (Object.hasOwn(operations, op.operationId)) throw new HorsSousEnsemble(`${lieu} : operationId « ${op.operationId} » en double`);
        const { pathParams, queryParams } = normaliserParametres(contrat, element.parameters, op.parameters, chemin, lieu, budget);
        const body = normaliserCorps(contrat, op.requestBody, lieu, budget);
        if (body) {
          for (const nom of Object.keys(body.properties ?? {})) {
            if ([...pathParams, ...queryParams].some((p) => p.name === nom)) {
              throw new HorsSousEnsemble(`${lieu} : « ${nom} » est à la fois paramètre et propriété du corps`);
            }
          }
        }
        const response = normaliserReponse(contrat, op.responses, lieu, budget);
        operations[op.operationId] = { method: methode.toUpperCase(), path: chemin, pathParams, queryParams, body, response };
        exigences.push({ exigence: op.security ?? contrat.security, lieu });
      } catch (e) {
        if (!(e instanceof HorsSousEnsemble)) throw e;
        erreur('contrat-hors-sous-ensemble', e.message);
      }
    }
  }
  if (!problemes.some((p) => p.gravite === 'erreur') && !Object.keys(operations).length) {
    erreur('contrat-hors-sous-ensemble', 'le contrat ne décrit aucune opération utilisable');
  }
  const { auth = null, raison = null } = authDuContrat(contrat, exigences);
  return { contrat, operations, auth, raisonAuth: raison, problemes };
}
