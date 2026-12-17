// Import du contrat d'un fournisseur (module integrations) : du contrat publié (JSON ou YAML, OpenAPI 3.0
// ou 3.1, souvent avec allOf) au contrat réduit rangé dans le module consommateur (docs/conception-primitives.md
// de defar, section 8.2). Fonctions pures : le texte est fourni par l'appelant, la lecture du YAML et
// l'empreinte par le contexte de l'outillage (ctx.lireDocument, ctx.empreinte).
//
// Étapes : lecture ; seules les opérations choisies sont gardées ; passage de 3.0 à 3.1 (nullable devient un
// type ["…", "null"]) ; extensions x-, exemples, étiquettes et adresses (servers) écartés ; allOf mis à plat
// quand ses membres sont des objets sans conflit ; composants inutilisés écartés ; contrôle du résultat par
// analyserContrat (sous-ensemble admis). Le compte rendu dit, en langage métier, ce qui a été fait ; ce qui
// sort du sous-ensemble est refusé (contrat-hors-sous-ensemble) avec la raison, opération par opération.
import { analyserContrat } from './contrat.js';

const METHODES = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options', 'trace'];
/** Rubriques dont les clés sont des noms (propriétés, schémas…) : leurs clés ne sont jamais écartées. */
const NOMS_LIBRES = new Set(['properties', 'patternProperties', '$defs', 'definitions', 'schemas', 'scopes', 'mapping', 'variables']);
/** Rubriques dont les clés sont des noms ou des codes, mais où une extension x- peut se glisser. */
const TABLES = new Set(['paths', 'responses', 'content', 'parameters', 'requestBodies', 'headers', 'securitySchemes', 'links', 'callbacks', 'encoding', 'components']);
const ECARTES = new Set(['example', 'examples', 'externalDocs', 'tags', 'servers', 'xml', '$comment']);
const MEMBRE_FUSIONNABLE = new Set(['type', 'properties', 'required', 'title', 'description']);

/** Taille maximale du texte d'un contrat publié (caractères) : au-delà, il n'est pas lu. */
export const LIMITE_TEXTE = 2_000_000;
/** Travail maximal de la mise à plat et du compte des formes (schémas visités), pour tout le contrat. */
export const LIMITE_TRAVAIL = 100_000;

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Pose une clé comme propriété propre, « __proto__ » compris (une affectation changerait le prototype). */
const poser = (objet, cle, valeur) => Object.defineProperty(objet, cle, { value: valeur, enumerable: true, writable: true, configurable: true });

/** Compteur de travail : refuse un contrat dont le traitement dépasserait LIMITE_TRAVAIL schémas visités. */
function budget(ctx) {
  let n = 0;
  return () => {
    n += 1;
    if (n > LIMITE_TRAVAIL) ctx.erreur('contrat-hors-sous-ensemble', `le contrat est trop imbriqué : son traitement dépasse ${LIMITE_TRAVAIL} schémas visités (références en cascade) ; le réduire aux opérations et aux propriétés utiles`);
  };
}
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/** Copie nettoyée : x-, exemples, étiquettes, adresses écartés ; nullable (3.0) traduit en type ["…", "null"]. */
function nettoyer(valeur, rubrique = null) {
  if (Array.isArray(valeur)) return valeur.map((v) => nettoyer(v));
  if (!estObjet(valeur)) return valeur;
  const resultat = {};
  if (NOMS_LIBRES.has(rubrique)) {
    for (const [cle, v] of Object.entries(valeur)) poser(resultat, cle, nettoyer(v));
    return resultat;
  }
  if (TABLES.has(rubrique)) {
    for (const [cle, v] of Object.entries(valeur)) if (!cle.startsWith('x-')) poser(resultat, cle, nettoyer(v, rubrique === 'components' ? cle : null));
    return resultat;
  }
  for (const [cle, v] of Object.entries(valeur)) {
    if (cle.startsWith('x-') || ECARTES.has(cle) || cle === 'nullable') continue;
    poser(resultat, cle, nettoyer(v, cle));
  }
  if (valeur.nullable === true && typeof valeur.type === 'string') resultat.type = [valeur.type, 'null'];
  if (typeof valeur.exclusiveMinimum === 'boolean') {
    delete resultat.exclusiveMinimum;
    if (valeur.exclusiveMinimum) { resultat.exclusiveMinimum = valeur.minimum; delete resultat.minimum; }
  }
  if (typeof valeur.exclusiveMaximum === 'boolean') {
    delete resultat.exclusiveMaximum;
    if (valeur.exclusiveMaximum) { resultat.exclusiveMaximum = valeur.maximum; delete resultat.maximum; }
  }
  return resultat;
}

/** Schéma désigné par « #/components/schemas/<nom> », sinon null. */
function cible(contrat, ref) {
  const prefixe = '#/components/schemas/';
  if (typeof ref !== 'string' || !ref.startsWith(prefixe)) return null;
  return contrat.components?.schemas?.[ref.slice(prefixe.length).replace(/~1/g, '/').replace(/~0/g, '~')] ?? null;
}

/**
 * Met à plat, en place, les allOf qui s'y prêtent : chaque membre (direct ou par $ref) est un objet sans
 * additionalProperties ni composition, et deux membres ne définissent pas la même propriété différemment.
 * Rend le nombre de mises à plat ; note dans `faits` où elles ont eu lieu.
 */
function aplatir(contrat, schema, lieu, faits, pile = [], traites = new WeakSet(), compter = () => {}) {
  if (Array.isArray(schema)) { schema.forEach((s, i) => aplatir(contrat, s, `${lieu}[${i}]`, faits, pile, traites, compter)); return; }
  if (!estObjet(schema)) return;
  // Chaque schéma n'est traité qu'une fois, par quelque chemin qu'on l'atteigne (sinon deux références au
  // même composant, sur n niveaux, font 2^n passages).
  if (traites.has(schema)) return;
  traites.add(schema);
  compter();
  for (const [cle, v] of Object.entries(schema)) {
    if (cle === 'allOf') continue;
    if (cle === 'properties' && estObjet(v)) for (const [nom, s] of Object.entries(v)) aplatir(contrat, s, `${lieu}.${nom}`, faits, pile, traites, compter);
    else if (estObjet(v) || Array.isArray(v)) aplatir(contrat, v, lieu, faits, pile, traites, compter);
  }
  if (!Array.isArray(schema.allOf)) return;
  const membres = [];
  for (const m of schema.allOf) {
    let membre = m;
    if (estObjet(m) && m.$ref !== undefined) {
      if (pile.includes(m.$ref)) return;
      membre = cible(contrat, m.$ref);
      if (!membre) return;
      aplatir(contrat, membre, m.$ref, faits, [...pile, m.$ref], traites, compter);
    } else aplatir(contrat, m, lieu, faits, pile, traites, compter);
    if (!estObjet(membre) || Object.keys(membre).some((k) => !MEMBRE_FUSIONNABLE.has(k))) return;
    if (membre.type !== undefined && membre.type !== 'object') return;
    membres.push(membre);
  }
  const proprietes = {};
  const requis = [];
  for (const membre of membres) {
    for (const [nom, s] of Object.entries(membre.properties ?? {})) {
      if (Object.hasOwn(proprietes, nom) && !egal(proprietes[nom], s)) return;
      poser(proprietes, nom, structuredClone(s));
    }
    for (const r of membre.required ?? []) if (!requis.includes(r)) requis.push(r);
  }
  for (const nom of Object.keys(schema.properties ?? {})) if (Object.hasOwn(proprietes, nom)) return;
  const { allOf, ...reste } = schema;
  for (const cle of Object.keys(schema)) delete schema[cle];
  const fusion = { ...proprietes };
  for (const [nom, s] of Object.entries(reste.properties ?? {})) poser(fusion, nom, s);
  Object.assign(schema, {
    type: 'object',
    ...(requis.length || reste.required ? { required: [...requis, ...(reste.required ?? []).filter((r) => !requis.includes(r))] } : {}),
    ...(reste.additionalProperties !== undefined ? { additionalProperties: reste.additionalProperties } : {}),
    properties: fusion,
  });
  for (const [cle, v] of Object.entries(reste)) if (!['type', 'required', 'additionalProperties', 'properties'].includes(cle)) poser(schema, cle, v);
  faits.push({ lieu, formes: allOf.length });
}

/** Références « #/components/<rubrique>/<nom> » atteintes depuis une valeur, de proche en proche. */
function atteintes(contrat, depart) {
  const vus = new Set();
  const visiter = (v) => {
    if (Array.isArray(v)) { v.forEach(visiter); return; }
    if (!estObjet(v)) return;
    for (const [cle, x] of Object.entries(v)) {
      if (cle === '$ref' && typeof x === 'string' && x.startsWith('#/components/') && !vus.has(x)) {
        vus.add(x);
        const [, , rubrique, ...nom] = x.split('/');
        visiter(contrat.components?.[rubrique]?.[nom.join('/').replace(/~1/g, '/').replace(/~0/g, '~')]);
      } else visiter(x);
    }
  };
  visiter(depart);
  return vus;
}

/** Libellé métier d'une opération : son résumé, en minuscule initiale, ou son operationId. */
const libelleOperation = (op) => (op.summary ? op.summary.charAt(0).toLowerCase() + op.summary.slice(1) : op.operationId);

/** Authentification résolue ({ kind, header?, tokenUrl? }, lib/contrat.js) en clair. */
function decrireAuth(auth) {
  if (auth.kind === 'none') return 'aucune';
  if (auth.kind === 'bearer') return 'jeton porteur (bearer)';
  if (auth.kind === 'basic') return 'identifiant et mot de passe (basic)';
  if (auth.kind === 'oauth2ClientCredentials') return 'OAuth2, identifiants du client (client credentials)';
  if (auth.kind === 'apiKey') return `clé d'API dans l'en-tête ${auth.header}`;
  return String(auth.kind);
}

/**
 * Compositions oneOf/anyOf d'une valeur (corps, réponse), pour le compte rendu métier d'un refus. Chaque
 * référence n'est suivie qu'une fois (`memo` : référence → nombre de formes ; une référence en cours de calcul,
 * sur un cycle, compte pour 0).
 */
function formesMultiples(contrat, valeur, memo = new Map(), compter = () => {}) {
  if (Array.isArray(valeur)) return valeur.reduce((n, v) => Math.max(n, formesMultiples(contrat, v, memo, compter)), 0);
  if (!estObjet(valeur)) return 0;
  compter();
  let n = Math.max(Array.isArray(valeur.oneOf) ? valeur.oneOf.length : 0, Array.isArray(valeur.anyOf) ? valeur.anyOf.length : 0);
  for (const [cle, v] of Object.entries(valeur)) {
    if (cle === '$ref' && typeof v === 'string') {
      if (!memo.has(v)) {
        memo.set(v, 0);
        memo.set(v, formesMultiples(contrat, cible(contrat, v), memo, compter));
      }
      n = Math.max(n, memo.get(v));
    } else n = Math.max(n, formesMultiples(contrat, v, memo, compter));
  }
  return n;
}

/**
 * Contrat réduit d'un fournisseur. `source` : texte du contrat publié (JSON ou YAML) ; `choisies` : operationId
 * des opérations à garder. Rend { contrat, compteRendu, operations } ; refuse par ctx.erreur(code, message) :
 * contrat-illisible, operation-inconnue, contrat-hors-sous-ensemble.
 */
export function reduireContrat(source, choisies, ctx) {
  let brut;
  let yaml = false;
  const compter = budget(ctx);
  if (typeof source === 'string' && source.length > LIMITE_TEXTE) ctx.erreur('contrat-illisible', `le contrat fait ${source.length} caractères : au-delà de ${LIMITE_TEXTE}, il n'est pas lu ; le réduire aux opérations utiles`);
  if (typeof source === 'string') {
    try { brut = JSON.parse(source); } catch {
      try { brut = ctx.lireDocument(source); yaml = true; } catch (e) { ctx.erreur('contrat-illisible', `le contrat n'est ni un JSON ni un YAML lisible : ${e.message}`); }
    }
  } else brut = source;
  if (!estObjet(brut)) ctx.erreur('contrat-illisible', 'le contrat doit être un document OpenAPI (objet)');
  if (brut.swagger !== undefined) ctx.erreur('contrat-hors-sous-ensemble', `le contrat est en Swagger ${brut.swagger} (OpenAPI 2) : seuls OpenAPI 3.0 et 3.1 s'importent`);
  if (typeof brut.openapi !== 'string' || !estObjet(brut.paths)) ctx.erreur('contrat-illisible', 'le contrat doit être un document OpenAPI (openapi et paths)');
  if (!/^3\.[01]\.\d+$/.test(brut.openapi)) ctx.erreur('contrat-hors-sous-ensemble', `le contrat est en OpenAPI ${brut.openapi} : seuls OpenAPI 3.0 et 3.1 s'importent`);

  // Opérations du contrat publié, puis celles qu'on garde.
  const toutes = new Map();
  for (const [chemin, element] of Object.entries(brut.paths)) {
    if (!estObjet(element)) continue;
    for (const m of METHODES) if (estObjet(element[m]) && typeof element[m].operationId === 'string') toutes.set(element[m].operationId, { chemin, methode: m, op: element[m] });
  }
  if (!Array.isArray(choisies) || !choisies.length) ctx.erreur('operation-inconnue', 'choisissez au moins une opération du contrat (operationId)');
  const inconnues = choisies.filter((o) => !toutes.has(o));
  if (inconnues.length) {
    ctx.erreur('operation-inconnue', `le contrat n'a pas d'opération ${inconnues.map((o) => `« ${o} »`).join(', ')} (opérations : ${[...toutes.keys()].join(', ') || 'aucune'})`);
  }
  const paths = {};
  for (const [chemin, element] of Object.entries(brut.paths)) {
    if (!estObjet(element)) continue;
    const garde = METHODES.filter((m) => choisies.includes(element[m]?.operationId));
    if (!garde.length) continue;
    const item = {};
    for (const [cle, v] of Object.entries(element)) if (!METHODES.includes(cle) || garde.includes(cle)) poser(item, cle, v);
    poser(paths, chemin, item);
  }

  // Refus métier : une opération qui accepte ou rend plusieurs formes (oneOf, anyOf).
  const refus = [];
  for (const id of choisies) {
    const { op } = toutes.get(id);
    const memo = new Map();
    const corps = formesMultiples(brut, op.requestBody, memo, compter);
    if (corps > 1) refus.push(`l'opération « ${libelleOperation(op)} » accepte ${corps} formes de corps ; une seule peut être utilisée : réduisez le contrat à celle-là`);
    const reponses = formesMultiples(brut, op.responses, memo, compter);
    if (reponses > 1) refus.push(`l'opération « ${libelleOperation(op)} » rend ${reponses} formes de réponse ; une seule peut être lue : réduisez le contrat à celle-là`);
  }
  if (refus.length) ctx.erreur('contrat-hors-sous-ensemble', refus.join(' ; '));

  const nombreOriginal = brut.openapi;
  const travail = nettoyer({
    openapi: brut.openapi,
    info: brut.info ?? {},
    ...(brut.security !== undefined ? { security: brut.security } : {}),
    paths,
    ...(brut.components !== undefined ? { components: brut.components } : {}),
  });
  // Mises à plat des allOf, dans les opérations gardées puis dans les schémas des composants.
  const faits = [];
  const traites = new WeakSet();
  aplatir(travail, travail.paths, 'paths', faits, [], traites, compter);
  for (const [nom, s] of Object.entries(travail.components?.schemas ?? {})) aplatir(travail, s, nom, faits, [`#/components/schemas/${nom}`], traites, compter);

  // Composants atteints depuis les opérations gardées ; schémas de sécurité cités.
  const refs = atteintes(travail, travail.paths);
  const schemesCites = new Set();
  const exigences = [travail.security, ...Object.values(travail.paths).flatMap((item) => METHODES.filter((m) => item[m]).map((m) => item[m].security))];
  for (const liste of exigences) for (const exigence of liste ?? []) for (const nom of Object.keys(exigence ?? {})) schemesCites.add(nom);
  const components = {};
  let ecartes = 0;
  for (const [rubrique, table] of Object.entries(travail.components ?? {})) {
    if (!estObjet(table)) continue;
    const garde = Object.fromEntries(Object.entries(table).filter(([nom]) => (rubrique === 'securitySchemes' ? schemesCites.has(nom) : refs.has(`#/components/${rubrique}/${nom.replace(/~/g, '~0').replace(/\//g, '~1')}`))));
    ecartes += Object.keys(table).length - Object.keys(garde).length;
    if (Object.keys(garde).length) poser(components, rubrique, garde);
  }
  const n = choisies.length;
  const info = {
    ...(travail.info.title !== undefined ? { title: travail.info.title } : {}),
    ...(travail.info.version !== undefined ? { version: travail.info.version } : {}),
    description: n > 1 ? 'Contrat réduit : seules les opérations utilisées par l\'application sont gardées.' : 'Contrat réduit : seule l\'opération utilisée par l\'application est gardée.',
  };
  const contrat = {
    openapi: '3.1.0',
    info,
    ...(travail.security !== undefined ? { security: travail.security } : {}),
    paths: travail.paths,
    ...(Object.keys(components).length ? { components } : {}),
  };

  const analyse = analyserContrat(JSON.stringify(contrat));
  const erreurs = analyse.problemes.filter((p) => p.gravite === 'erreur');
  if (erreurs.length) ctx.erreur('contrat-hors-sous-ensemble', `le contrat réduit sort du sous-ensemble admis : ${erreurs.map((p) => p.message).join(' ; ')}`);

  const titre = brut.info?.title ? `« ${brut.info.title} »${brut.info.version ? ` (version ${brut.info.version})` : ''}` : 'du fournisseur';
  const compteRendu = [
    `Contrat ${titre} : ${pluriel(n, 'opération gardée', 'opérations gardées')} sur ${toutes.size}, ${choisies.map((id) => `${libelleOperation(toutes.get(id).op)} (${id})`).join(', ')}.`,
  ];
  if (yaml) compteRendu.push('Lu en YAML, rangé en JSON.');
  if (!nombreOriginal.startsWith('3.1')) compteRendu.push(`Converti d'OpenAPI ${nombreOriginal} en OpenAPI 3.1.`);
  if (brut.servers !== undefined || Object.values(paths).some((p) => p.servers !== undefined)) compteRendu.push('Adresse du service (servers) écartée : elle vient de la configuration de l\'application, jamais du modèle.');
  const formes = faits.filter((f) => f.lieu.startsWith('paths') || components.schemas?.[f.lieu]);
  for (const f of formes) compteRendu.push(`${f.formes} formes combinées (allOf) mises à plat en une seule${f.lieu.startsWith('paths') ? '' : ` dans « ${f.lieu} »`}.`);
  if (ecartes) compteRendu.push(`${pluriel(ecartes, 'composant inutilisé écarté', 'composants inutilisés écartés')} (schémas, sécurité des autres opérations).`);
  if (analyse.auth) compteRendu.push(`Authentification tirée du contrat : ${decrireAuth(analyse.auth)}.`);
  else if (analyse.raisonAuth) compteRendu.push(`Authentification à préciser (auth) : ${analyse.raisonAuth}.`);

  contrat['x-defar-original'] = { empreinte: ctx.empreinte(typeof source === 'string' ? source : JSON.stringify(source)), openapi: nombreOriginal };
  return { contrat, compteRendu, operations: Object.keys(analyse.operations) };
}

/** Le même contrat réduit, limité à certaines de ses opérations (choisirOperations). */
export function limiterContrat(contrat, choisies, ctx) {
  const { 'x-defar-original': original, ...reste } = contrat;
  const resultat = reduireContrat(JSON.stringify(reste), choisies, ctx);
  if (original) resultat.contrat['x-defar-original'] = original;
  return resultat;
}
