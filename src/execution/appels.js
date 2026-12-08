// Appels sortants du moteur de référence (docs/execution.md, « Appels sortants » ; docs/conception-
// primitives.md, sections 8.5, 8.6 et 11). Deux parties :
//  - une bibliothèque pure, figée par tests/vecteurs/services.json : construction d'une requête sortante,
//    simulateur du mode essai, classement des issues, table des délais, conversion de la réponse ;
//  - le branchement sur le moteur : mise en file par la réaction callService (table _calls), tentatives
//    contre le simulateur (journal _attempts), émission des résultats onSuccess et onFailure.
// La référence ne fait jamais d'appel réseau : à l'essai, l'expéditeur ne connaît que le simulateur ; hors
// de l'essai, les appels restent dans la file.
import { lireDate, lireHeure, lireInstant } from '../operateurs.js';
import { conformeAuSchema } from '../primitives.js';
import { estObjet, isoDe } from './commun.js';
import { Probleme } from './probleme.js';
import * as faits from './evenements.js';

/** Délais entre deux tentatives, comptés depuis l'instant de la précédente : 1 min, 5 min, 15 min, 1 h, 4 h, puis 4 h. */
export const DELAIS = [60_000, 300_000, 900_000, 3_600_000, 14_400_000];
/** Taille maximale d'un corps de réponse lu (1 Mo = 1 048 576 octets en UTF-8). */
export const TAILLE_MAX_REPONSE = 1_048_576;
/** Tentatives au plus par requête, à l'essai ; la suivante fait répondre 500 et les appels restent dans la file. */
export const MAX_TENTATIVES_PAR_REQUETE = 500;

// ---------------------------------------------------------------- requête sortante (bibliothèque pure)

/** Encodage RFC 3986 d'un texte : seuls les caractères non réservés (A-Z a-z 0-9 - . _ ~) restent tels quels. */
export function encoder(texte) {
  return encodeURIComponent(texte).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Adresse de base et chemin joints par un seul « / », le préfixe de chemin de l'adresse de base gardé. */
export function joindre(base, chemin) {
  return `${base.replace(/\/+$/, '')}/${chemin.replace(/^\/+/, '')}`;
}

/**
 * Valeur sortante sous la forme canonique du contrat d'API : un instant (schéma format date-time) en UTC
 * avec millisecondes (…T…:…:….sssZ ; une valeur sans décalage est lue dans le fuseau de l'application) ;
 * une liste élément par élément ; le reste tel quel (date AAAA-MM-JJ, décimal en nombre JSON).
 */
export function valeurSortante(v, schema, fuseau = 'UTC') {
  if (Array.isArray(v)) return v.map((x) => valeurSortante(x, schema?.items, fuseau));
  if (typeof v === 'string' && schema?.format === 'date-time') {
    const ms = lireInstant(v, fuseau);
    return ms === null ? v : new Date(ms).toISOString();
  }
  return v;
}

/**
 * Texte d'un nombre dans un chemin ou une requête : chiffres décimaux, sans exposant ni zéro de fin — la
 * plus courte écriture décimale qui redonne le même nombre en double précision (12.5, 0.0000001,
 * 1000000000000000000000 ; 12.0 s'écrit 12).
 */
export function texteDeNombre(n) {
  const t = String(n); // plus courte écriture qui redonne le nombre ; exposant hors de [1e-6, 1e21[
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(t);
  if (!m) return t;
  const [, signe, unite, fraction = '', exposant] = m;
  const chiffres = unite + fraction;
  const virgule = 1 + Number(exposant); // chiffres avant la virgule
  if (virgule <= 0) return `${signe}0.${'0'.repeat(-virgule)}${chiffres}`;
  if (virgule >= chiffres.length) return `${signe}${chiffres}${'0'.repeat(virgule - chiffres.length)}`;
  return `${signe}${chiffres.slice(0, virgule)}.${chiffres.slice(virgule)}`;
}

/** Texte d'une valeur scalaire dans un chemin ou une requête ; null pour un objet ou une liste. */
function texteDe(v) {
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return texteDeNombre(v);
  if (typeof v === 'boolean') return String(v);
  return null;
}

/**
 * Construit la requête d'une opération résolue (section 8.6) à partir des valeurs de with, dans leur ordre.
 * Rend { requete: { method, path, body } } — path : chemin relatif à l'adresse de base, paramètres de
 * chemin encodés par segment, puis « ? » et les paramètres de requête dans l'ordre de with (null omis,
 * liste en paramètres répétés) ; body : objet des autres valeurs (null omis pour une propriété facultative
 * dont le schéma refuse null), ou null sans corps — ou
 * { problemes: [texte] } si une valeur n'est pas conforme au schéma de l'opération ou si un paramètre de
 * chemin est vide, « . » ou « .. » (la réaction échoue alors, code parametre-invalide).
 */
export function construireRequete(operation, valeurs, fuseau = 'UTC') {
  const problemes = [];
  const parChemin = new Map(operation.pathParams.map((p) => [p.name, p]));
  const parRequete = new Map(operation.queryParams.map((p) => [p.name, p]));
  let path = operation.path;
  for (const p of operation.pathParams) {
    const v = valeurSortante(valeurs[p.name], p.schema, fuseau);
    const texte = v === undefined || v === null ? null : texteDe(v);
    if (texte === null || texte === '' || texte === '.' || texte === '..') {
      problemes.push(`paramètre de chemin « ${p.name} » : ${texte === null ? 'valeur absente ou non scalaire' : `valeur « ${texte} » interdite`}`);
      continue;
    }
    problemes.push(...conformeAuSchema(v, p.schema, p.name));
    let encode;
    try {
      encode = encoder(texte);
    } catch {
      problemes.push(`paramètre de chemin « ${p.name} » : texte mal formé`);
      continue;
    }
    path = path.replace(`{${p.name}}`, encode);
  }
  const requete = [];
  const corps = {};
  for (const [nom, brute] of Object.entries(valeurs)) {
    if (parChemin.has(nom)) continue;
    const p = parRequete.get(nom);
    if (p) {
      const v = valeurSortante(brute, p.schema, fuseau);
      if (v === null || v === undefined) continue;
      problemes.push(...conformeAuSchema(v, p.schema, nom));
      for (const x of Array.isArray(v) ? v : [v]) {
        const texte = texteDe(x);
        if (texte === null) { problemes.push(`paramètre de requête « ${nom} » : valeur non scalaire`); continue; }
        try {
          requete.push(`${encoder(nom)}=${encoder(texte)}`);
        } catch {
          problemes.push(`paramètre de requête « ${nom} » : texte mal formé`);
        }
      }
    } else {
      const schema = operation.body?.properties?.[nom] ?? (estObjet(operation.body?.additionalProperties) ? operation.body.additionalProperties : undefined);
      // null d'une propriété facultative dont le schéma refuse null : propriété omise (un champ facultatif
      // vide ne doit pas faire échouer l'appel) ; gardé si le schéma l'admet ou si la propriété est requise.
      if (brute === null && operation.body && !(operation.body.required ?? []).includes(nom) && conformeAuSchema(null, schema, nom).length) continue;
      corps[nom] = valeurSortante(brute, schema, fuseau);
    }
  }
  for (const p of operation.queryParams) {
    if (p.required && (valeurs[p.name] === undefined || valeurs[p.name] === null)) problemes.push(`paramètre de requête « ${p.name} » : obligatoire`);
  }
  let body = null;
  if (operation.body) {
    body = corps;
    problemes.push(...conformeAuSchema(body, operation.body, ''));
  } else if (Object.keys(corps).length) {
    problemes.push(`l'opération n'a pas de corps : ${Object.keys(corps).join(', ')} ne sont pas des paramètres`);
  }
  if (problemes.length) return { problemes };
  return { requete: { method: operation.method, path: requete.length ? `${path}?${requete.join('&')}` : path, body } };
}

// ---------------------------------------------------------------- simulateur et issues (bibliothèque pure)

/**
 * Réponse simulée à la tentative n d'un appel (section 11) : une simulation { status, body? } répond à
 * chaque tentative ; une liste donne sa n-ième réponse, la dernière se répétant ; { timeout: true } est un
 * délai dépassé ; sans simulation, 200 sans corps. Le simulateur contrôle d'abord le corps de la requête
 * contre le schéma de l'opération : non conforme, il répond 400. Rend { status, body? } ou { timeout: true },
 * plus tropGros: true pour un corps de plus de TAILLE_MAX_REPONSE octets d'une réponse 2xx (le corps
 * d'une autre réponse n'est pas lu).
 */
export function simuler(simulation, tentative, operation, requete) {
  if (operation.body && conformeAuSchema(requete.body, operation.body, '').length) return { status: 400 };
  let r = simulation ?? { status: 200 };
  if (Array.isArray(r)) r = r[Math.min(tentative, r.length) - 1];
  if (r.timeout) return { timeout: true };
  const reponse = Object.hasOwn(r, 'body') ? { status: r.status, body: r.body } : { status: r.status };
  // Le corps n'est lu, donc borné, que pour une réponse 2xx (seul onSuccess le lit).
  const succes = r.status >= 200 && r.status < 300;
  if (succes && Object.hasOwn(r, 'body') && Buffer.byteLength(JSON.stringify(r.body) ?? '', 'utf8') > TAILLE_MAX_REPONSE) reponse.tropGros = true;
  return reponse;
}

/**
 * Catégorie d'un résultat de tentative (section 8.5) : succes, renouveler (401 d'un service
 * oauth2ClientCredentials, premier pour ce jeton : le jeton est renouvelé et la requête refaite aussitôt,
 * dans la même tentative), transitoire (408, 425, 429, 5xx, délai dépassé, erreur de réseau, point de jeton
 * injoignable ou en 5xx) ou definitif (autre 4xx, 3xx, point de jeton en 4xx, réponse 2xx au corps
 * illisible ou trop gros ; le corps d'une autre réponse n'est pas lu).
 * resultat : { status?, timeout?, reseau?, illisible?, tropGros?, jeton? (statut du point de jeton, ou
 * « injoignable ») } ; options : { oauth2, renouvele }.
 */
export function categorie(resultat, { oauth2 = false, renouvele = false } = {}) {
  if (resultat.jeton !== undefined) {
    if (resultat.jeton === 'injoignable' || resultat.jeton >= 500) return 'transitoire';
    if (resultat.jeton >= 400) return 'definitif';
  }
  if (resultat.timeout || resultat.reseau) return 'transitoire';
  const s = resultat.status;
  // Le corps n'est lu que pour une réponse 2xx : illisible ou de plus de 1 Mo, il ne compte que là.
  if (s >= 200 && s < 300) return resultat.illisible || resultat.tropGros ? 'definitif' : 'succes';
  if (s === 401 && oauth2 && !renouvele) return 'renouveler';
  if (s === 408 || s === 425 || s === 429 || s >= 500) return 'transitoire';
  return 'definitif';
}

/** Issue d'une tentative : succeeded, retrying s'il reste des tentatives (retries après la première), sinon failed. */
export function issue(cat, tentative, retries) {
  if (cat === 'succes') return 'succeeded';
  if (cat === 'transitoire' && tentative <= retries) return 'retrying';
  return 'failed';
}

/** Délai avant la tentative suivante, après la tentative n (à partir de 1). */
export const delaiApres = (tentative) => DELAIS[Math.min(tentative, DELAIS.length) - 1];

/** Valeur désignée par un pointeur JSON (RFC 6901) dans un document ; undefined si elle n'existe pas. */
export function pointeur(document, chemin) {
  if (chemin === '') return document;
  if (typeof chemin !== 'string' || !chemin.startsWith('/')) return undefined;
  let v = document;
  for (const brut of chemin.slice(1).split('/')) {
    const cle = brut.replaceAll('~1', '/').replaceAll('~0', '~');
    if (Array.isArray(v)) {
      if (!/^(0|[1-9]\d*)$/.test(cle) || Number(cle) >= v.length) return undefined;
      v = v[Number(cle)];
    } else if (estObjet(v) && Object.hasOwn(v, cle)) v = v[cle];
    else return undefined;
  }
  return v;
}

/** Instant admis dans une réponse : RFC 3339 restreint, secondes obligatoires, décalage Z ou ±HH:MM. */
const INSTANT_DE_REPONSE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
/** Heure admise dans une réponse : HH:MM ou HH:MM:SS, sans fraction ni décalage. */
const HEURE_DE_REPONSE = /^\d{2}:\d{2}(:\d{2})?$/;

/**
 * Valeur de la réponse convertie au type déclaré d'un champ d'événement (table fermée) : texte → text (et
 * email, phone, url) ; entier JSON → integer ; nombre → decimal, amount ; AAAA-MM-JJ → date ; instant
 * AAAA-MM-JJTHH:MM:SS[.fraction] avec décalage Z ou ±HH:MM → datetime (UTC, fraction tronquée à la
 * milliseconde) ; HH:MM ou HH:MM:SS → time ; booléen → boolean ; texte → enum ; sinon null.
 */
export function convertir(v, type) {
  switch (type) {
    case 'text': case 'email': case 'phone': case 'url': case 'enum':
      return typeof v === 'string' ? v : null;
    case 'integer':
      return typeof v === 'number' && Number.isInteger(v) ? v : null;
    case 'decimal': case 'amount':
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    case 'date':
      return typeof v === 'string' && lireDate(v) !== null && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v) ? v : null;
    case 'datetime': {
      const ms = typeof v === 'string' && INSTANT_DE_REPONSE.test(v) ? lireInstant(v) : null;
      return ms === null ? null : isoDe(Math.floor(ms));
    }
    case 'time': {
      const ms = typeof v === 'string' && HEURE_DE_REPONSE.test(v) ? lireHeure(v) : null;
      return ms === null || ms >= 86_400_000 ? null : new Date(ms).toISOString().slice(11, 19);
    }
    case 'boolean':
      return typeof v === 'boolean' ? v : null;
    default:
      return null;
  }
}

/**
 * Charge utile de l'événement onSuccess (section 8.5) : chaque champ prend la valeur désignée par la
 * correspondance (pointeur JSON dans le corps de la réponse), à défaut la propriété de premier niveau de
 * même nom, convertie au type du champ.
 */
export function chargeDeSucces(corps, champs, correspondance = {}) {
  const echapper = (nom) => nom.replaceAll('~', '~0').replaceAll('/', '~1');
  return Object.fromEntries(Object.entries(champs ?? {}).map(([nom, champ]) => {
    const chemin = Object.hasOwn(correspondance ?? {}, nom) ? correspondance[nom] : `/${echapper(nom)}`;
    const v = pointeur(corps, chemin);
    return [nom, v === undefined ? null : convertir(v, champ.type)];
  }));
}

// ---------------------------------------------------------------- branchement sur le moteur

/**
 * Réaction callService (dans la transaction de la réaction) : évalue with sur la charge utile, construit
 * et contrôle la requête, puis écrit l'appel dans la file (_calls). Aucun appel n'est fait ici. Un
 * contrôle en échec fait échouer la réaction (parametre-invalide) : aucun appel.
 */
export function mettreEnFile(moteur, abonnement, ev, cs) {
  const service = moteur.modele.services?.[cs.service];
  const operation = service && Object.hasOwn(service.operations, cs.operation) ? service.operations[cs.operation] : null;
  if (!operation) throw new Error(`opération inconnue : ${cs.service} ${cs.operation}`);
  const valeurs = Object.fromEntries(Object.entries(cs.with ?? {}).map(([nom, expr]) => [nom, moteur.evaluer(expr, ev.payload) ?? null]));
  const { requete, problemes } = construireRequete(operation, valeurs, moteur.fuseau);
  if (problemes) throw new Probleme(422, 'parametre-invalide', `requête non conforme à l'opération ${cs.operation} : ${problemes.join(' ; ')}`);
  return moteur.magasin.inserer('_calls', {
    id: moteur.magasin.nouvelIdentifiant(),
    service: cs.service,
    operation: cs.operation,
    method: requete.method,
    path: requete.path,
    body: requete.body,
    key: `${ev.id}:${abonnement.id}`,
    state: 'a_envoyer',
    attempt: 0,
    nextAt: moteur.maintenant(),
    depth: ev.depth ?? 0,
    event: ev.event,
    eventId: ev.id,
    subscription: abonnement.id,
    entity: ev.entity,
    record: ev.record,
    values: valeurs,
    lastError: null,
  });
}

/** Appels dont une tentative est due (à envoyer ou à reprendre, prochaine tentative ≤ maintenant). */
export function appelsDus(moteur) {
  const maintenant = moteur.maintenant();
  return moteur.magasin.tous('_calls').filter((a) => (a.state === 'a_envoyer' || a.state === 'a_reprendre') && a.nextAt <= maintenant);
}

/** Émet l'événement de résultat d'un appel : entity et record de l'événement d'origine, profondeur + 1. */
function emettreResultat(moteur, appel, refEvenement, charge) {
  const ev = moteur.modele.events[refEvenement];
  if (!ev) throw new Error(`événement inconnu : ${refEvenement}`);
  faits.emettre(moteur, refEvenement, charge, { record: ev.entity ? appel.record : null, profondeur: (appel.depth ?? 0) + 1 });
}

/**
 * Une tentative d'un appel, à l'essai, contre le simulateur : réponse, issue, entrée du journal
 * (_attempts), nouvel état de l'appel et événement de résultat, écrits ensemble.
 */
export function tenter(moteur, appel) {
  moteur.magasin.transaction(() => {
    const service = moteur.modele.services[appel.service];
    const operation = service.operations[appel.operation];
    const abonnement = moteur.modele.subscriptions.find((a) => a.id === appel.subscription);
    const cs = abonnement?.reaction?.callService ?? {};
    const tentative = appel.attempt + 1;
    const requete = { method: appel.method, path: appel.path, body: appel.body };
    const simulation = moteur.simulations?.[appel.service]?.[appel.operation];
    const oauth2 = service.auth?.kind === 'oauth2ClientCredentials';
    let resultat = simuler(simulation, tentative, operation, requete);
    let cat = categorie(resultat, { oauth2 });
    if (cat === 'renouveler') {
      // Jeton renouvelé, requête refaite aussitôt, dans la même tentative.
      resultat = simuler(simulation, tentative, operation, requete);
      cat = categorie(resultat, { oauth2, renouvele: true });
    }
    const outcome = issue(cat, tentative, service.retries ?? 5);
    const maintenant = moteur.maintenant();
    moteur.magasin.inserer('_attempts', {
      id: moteur.magasin.nouvelIdentifiant(),
      call: appel.id,
      service: appel.service,
      operation: appel.operation,
      attempt: tentative,
      method: appel.method,
      path: appel.path,
      body: appel.body,
      key: appel.key,
      status: resultat.timeout ? null : resultat.status,
      timeout: Boolean(resultat.timeout),
      interrupted: false,
      outcome,
      at: isoDe(maintenant),
      event: appel.event,
      eventId: appel.eventId,
      subscription: appel.subscription,
    });
    const suite = { ...appel, attempt: tentative };
    if (outcome === 'succeeded') suite.state = 'succeeded';
    else if (outcome === 'retrying') Object.assign(suite, { state: 'a_reprendre', nextAt: maintenant + delaiApres(tentative) });
    else {
      const message = resultat.timeout ? 'délai dépassé' : resultat.tropGros ? 'corps de réponse de plus de 1 Mo' : `réponse ${resultat.status}`;
      Object.assign(suite, { state: 'failed', lastError: { status: resultat.timeout ? null : resultat.status ?? null, code: resultat.timeout ? 'timeout' : 'http', message: message.slice(0, 500) } });
    }
    moteur.magasin.remplacer('_calls', suite);
    if (outcome === 'succeeded' && cs.onSuccess) {
      const champs = moteur.modele.events[cs.onSuccess.emit]?.payload;
      emettreResultat(moteur, appel, cs.onSuccess.emit, chargeDeSucces(resultat.body, champs, cs.onSuccess.payload));
    }
    if (outcome === 'failed' && cs.onFailure) {
      const champs = moteur.modele.events[cs.onFailure.emit]?.payload ?? {};
      emettreResultat(moteur, appel, cs.onFailure.emit, Object.fromEntries(Object.keys(champs).map((nom) => [nom, appel.values?.[nom] ?? null])));
    }
  });
}
