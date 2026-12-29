// Validateur global : primitives d'exécution (docs/conception-primitives.md, sections 7, 8, 11 et 14.1).
// Références des primitives produites par les traducteurs (minuteurs, services, abonnements), réactions
// callService des abonnements, cycles d'appels, simulations du jeu d'essai et des scénarios.
// Fonctions appelées par la classe Verification de validateur.js (v), sur les modules examinables.
import { pointeur } from './anomalies.js';
import { conformeAuSchema } from './primitives.js';
import { problemeEnBase } from './validateur-filtres.js';

const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const nomLocal = (ref) => ref.slice(ref.indexOf(':') + 1);

// ------------------------------------------------------------------ primitives produites

/**
 * Note les primitives produites par le traducteur d'un élément (fichier) et contrôle leurs références comme
 * si l'analyste les avait écrites (section 6.4, point 4) : événement émis déclaré, de la bonne entité, et
 * consigné comme émis ; entité et règle filter de forEach ; service unique dans le module.
 * Les abonnements produits sont contrôlés par verifierAbonnementsProduits, une fois tous les services connus.
 */
export function noterPrimitives(v, m, sortie, fichier) {
  const etat = v.etat(m);
  const prim = etat.primitives;
  for (const timer of sortie.timers ?? []) {
    prim.timers.push({ timer, fichier });
    if (!timer.emit.startsWith(`${m.nom}:`)) {
      v.erreur('evenement-inconnu', fichier, '', `le minuteur « ${timer.id} » émet « ${timer.emit} », qui n'est pas un événement du module « ${m.nom} »`);
      continue;
    }
    const nom = nomLocal(timer.emit);
    let entite = null;
    if (timer.forEach) {
      const nomEntite = nomLocal(timer.forEach.entity);
      if (!timer.forEach.entity.startsWith(`${m.nom}:`) || !m.domain.entities[nomEntite]) {
        v.erreur('reference-inconnue', fichier, '', `le minuteur « ${timer.id} » parcourt « ${timer.forEach.entity} », qui n'est pas une entité du module`);
      } else {
        entite = nomEntite;
        v.verifierAppelRegle(m, timer.forEach.filter, fichier, '', { usages: new Set(['filter']), entite });
        // Exécuté en base, sans repli en mémoire : un attribut calculé y est refusé (src/validateur-filtres.js).
        const probleme = problemeEnBase(v, m, timer.forEach.filter);
        if (probleme) v.erreur('filtre-non-traduisible', fichier, '', `le minuteur « ${timer.id} » : ${probleme}`);
      }
    }
    if (!v.verifierEmission(m, nom, fichier, '')) continue;
    const def = m.events?.events?.[nom];
    if (!def || (timer.forEach && !entite)) continue;
    if ((def.entity ?? null) !== entite) {
      v.erreur('evenement-de-minuteur-invalide', fichier, '', entite
        ? `le minuteur « ${timer.id} » émet « ${nom} » pour chaque « ${entite} » : l'événement doit concerner « ${entite} »`
        : `le minuteur « ${timer.id} » n'a pas de forEach : l'événement « ${nom} » ne doit pas avoir d'entité`);
    }
  }
  for (const [id, service] of Object.entries(sortie.services ?? {})) {
    const deja = prim.services.get(id);
    if (deja) {
      v.erreur('service-en-double', fichier, '', `le service « ${nomLocal(id)} » est déjà déclaré dans ${deja.fichier} : un nom de service est unique dans le module`);
      continue;
    }
    prim.services.set(id, { service, fichier });
  }
  for (const abonnement of sortie.subscriptions ?? []) prim.subscriptions.push({ abonnement, fichier });
}

/**
 * Ramène un abonnement produit par un traducteur (noms qualifiés : « dossiers:registre ») à la forme écrite
 * par l'analyste (noms du module sans préfixe), pour lui appliquer les mêmes contrôles. L'événement écouté
 * reste qualifié (il peut venir d'une dépendance). Rend { abonnement } ou { etranger: { code, message } }
 * si une réaction cite un élément d'un autre module, ce qu'un abonnement du module ne peut pas faire.
 */
export function localiserAbonnement(m, abonnement) {
  const M = `${m.nom}:`;
  let etranger = null;
  const local = (valeur, code, quoi) => {
    if (typeof valeur !== 'string') return valeur;
    if (valeur.startsWith(M)) return valeur.slice(M.length);
    etranger ??= { code, message: `${quoi} « ${valeur} » n'est pas du module « ${m.nom} »` };
    return valeur;
  };
  const sansPrefixe = (valeur) => (typeof valeur === 'string' && valeur.startsWith(M) ? valeur.slice(M.length) : valeur);
  // Expressions : appels de règles du module et rôles cités (inverse de reecritures().expression).
  const expression = (expr) => {
    if (Array.isArray(expr)) return expr.map(expression);
    if (!estObjet(expr)) return expr;
    const cles = Object.keys(expr);
    if (cles.length !== 1) return Object.fromEntries(cles.map((k) => [k, expression(expr[k])]));
    const [op] = cles;
    const args = expr[op];
    if (op === 'var') return expr;
    if (op === 'rule') {
      const [ref, params] = Array.isArray(args) ? args : [args];
      if (typeof ref !== 'string') return expr;
      if (params === undefined) return { rule: sansPrefixe(ref) };
      const parametres = estObjet(params) ? Object.fromEntries(Object.entries(params).map(([nom, valeur]) => [nom,
        typeof valeur === 'string' ? (nom === 'role' ? sansPrefixe(valeur) : valeur) : expression(valeur)])) : params;
      return { rule: [sansPrefixe(ref), parametres] };
    }
    if (op === 'hasRole') {
      const [role] = Array.isArray(args) ? args : [args];
      return { hasRole: typeof role === 'string' ? sansPrefixe(role) : expression(role) };
    }
    if (op === 'measure' && Array.isArray(args)) return { measure: [args[0], sansPrefixe(args[1]), ...args.slice(2).map(expression)] };
    return { [op]: expression(args) };
  };
  const copie = structuredClone(abonnement);
  if (copie.when !== undefined) copie.when = expression(copie.when);
  const r = copie.reaction ?? {};
  if (r.notify) {
    const { to } = r.notify;
    if (estObjet(to) && Object.keys(to).length === 1 && 'role' in to) to.role = local(to.role, 'reference-inconnue', 'le rôle');
    else r.notify.to = expression(to);
    r.notify.template = local(r.notify.template, 'reference-inconnue', 'le modèle de notification');
  }
  if (r.create) {
    r.create.entity = local(r.create.entity, 'reference-inconnue', "l'entité");
    r.create.set = Object.fromEntries(Object.entries(r.create.set ?? {}).map(([k, v]) => [k, expression(v)]));
  }
  if (r.callApi !== undefined) r.callApi = local(r.callApi, 'reference-inconnue', "l'API");
  if (r.callService) {
    const cs = r.callService;
    cs.service = local(cs.service, 'service-inconnu', 'le service');
    if (cs.with) cs.with = Object.fromEntries(Object.entries(cs.with).map(([k, v]) => [k, expression(v)]));
    for (const issue of ['onSuccess', 'onFailure']) if (cs[issue]) cs[issue].emit = local(cs[issue].emit, 'evenement-inconnu', "l'événement");
  }
  return etranger ? { etranger } : { abonnement: copie };
}

/**
 * Abonnements produits par les traducteurs : mêmes contrôles que ceux de l'analyste (section 6.4, point 4),
 * sur la forme ramenée au module (localiserAbonnement) ; anomalies rapportées sur le fichier de l'élément,
 * chemin vide, message préfixé par l'identifiant de l'abonnement produit.
 */
export function verifierAbonnementsProduits(v, m, apis) {
  for (const { abonnement, fichier } of v.etat(m).primitives?.subscriptions ?? []) {
    const avant = v.anomalies.length;
    const { abonnement: local, etranger } = localiserAbonnement(m, abonnement);
    if (etranger) v.erreur(etranger.code, fichier, '', etranger.message);
    else v.verifierAbonnement(m, local, fichier, [], apis, { sansUses: true });
    for (const a of v.anomalies.slice(avant)) {
      if (a.fichier !== fichier) continue;
      a.chemin = '';
      a.message = `abonnement produit « ${abonnement.id} » : ${a.message}`;
    }
  }
}

// ------------------------------------------------------------------ réaction callService

/** Types JSON admis par un schéma (null : tout type). */
const typesDuSchema = (schema) => (schema?.type === undefined ? null : new Set([schema.type].flat()));

/**
 * Le type d'un champ de charge utile (types du domaine) est-il compatible avec un schéma du contrat ?
 * Rend null si oui, sinon la raison. codes : codes de l'énumération du champ, s'ils sont connus.
 */
export function incompatibilite(typeChamp, schema, codes = null) {
  const types = typesDuSchema(schema);
  if (!types) return null;
  const chaine = (formats) => {
    if (!types.has('string')) return `le contrat attend ${[...types].join(' ou ')}`;
    if (schema.format !== undefined && !formats.includes(schema.format)) return `le contrat attend une chaîne au format ${schema.format}`;
    return null;
  };
  switch (typeChamp) {
    case 'integer': return types.has('integer') || types.has('number') ? null : `le contrat attend ${[...types].join(' ou ')}`;
    case 'decimal': case 'amount': return types.has('number') ? null : `le contrat attend ${[...types].join(' ou ')}`;
    case 'boolean': return types.has('boolean') ? null : `le contrat attend ${[...types].join(' ou ')}`;
    case 'date': return chaine(['date']);
    case 'datetime': return chaine(['date-time']);
    case 'enum': {
      const raison = chaine([]);
      if (raison) return raison;
      if (schema.enum && codes) {
        const absents = codes.filter((c) => !schema.enum.includes(c));
        if (absents.length) return `les codes ${absents.join(', ')} ne sont pas admis par le contrat (${schema.enum.join(', ')})`;
      }
      return null;
    }
    case 'file': case 'image': return 'un fichier ne se transmet pas à un service';
    default: return chaine([]); // text, email, phone, url, time, reference
  }
}

/** Sous-schéma désigné par un pointeur JSON dans un schéma normalisé (properties, items), ou undefined. */
function schemaAuPointeur(schema, ptr) {
  let courant = schema;
  for (const brut of ptr.split('/').slice(1)) {
    const segment = brut.replaceAll('~1', '/').replaceAll('~0', '~');
    if (!courant || typeof courant !== 'object') return undefined;
    if (courant.properties && Object.hasOwn(courant.properties, segment)) courant = courant.properties[segment];
    else if (courant.items && /^\d+$/.test(segment)) courant = courant.items;
    else return undefined;
  }
  return courant;
}

/** Codes d'une énumération qui alimente un champ de charge utile (from vers un attribut enum), ou null. */
function codesDuChamp(v, m, defEvenement, champ) {
  const from = defEvenement?.payload?.[champ]?.from;
  const entite = defEvenement?.entity ? m.domain.entities[defEvenement.entity] : null;
  const attribut = from && !from.includes('.') ? entite?.attributes?.[from] : null;
  if (attribut?.type !== 'enum') return null;
  const def = m.domain.enums?.[attribut.enum];
  if (!def) return null;
  return Array.isArray(def) ? def : def.values.map((x) => x.code);
}

/** Une expression est-elle un littéral (pas d'opérateur JSON Logic) ? */
const estLitteral = (expr) => (Array.isArray(expr) ? expr.every(estLitteral) : !estObjet(expr));

/**
 * Réaction callService d'un abonnement écrit par l'analyste (section 8.3) : service et opération connus,
 * paramètres (inconnus, ambigus, manquants, incompatibles, peut-être vides), événements de résultat
 * (émis, du module, de la bonne entité, sans from) et correspondance de la réponse.
 * def : définition de l'événement écouté (undefined si elle n'est pas disponible).
 */
export function verifierAppelSortant(v, m, abonnement, def, fichier, base) {
  const cs = abonnement.reaction.callService;
  const chemin = (...k) => pointeur(...base, 'callService', ...k);
  const [prefixe] = abonnement.event.includes(':') ? abonnement.event.split(':') : [m.nom];
  const entiteEcoutee = def?.entity ? `${prefixe}:${def.entity}` : null;

  // Événements de résultat : émis par le module (consignés), entité de l'événement écouté ou aucune, sans from.
  const resultats = {};
  for (const issue of ['onSuccess', 'onFailure']) {
    if (!cs[issue]) continue;
    const nom = cs[issue].emit;
    if (!v.verifierEmission(m, nom, fichier, chemin(issue, 'emit'))) continue;
    const r = m.events?.events?.[nom];
    if (!r) continue;
    resultats[issue] = r;
    const entite = r.entity ? `${m.nom}:${r.entity}` : null;
    if (def !== undefined && entite && entite !== entiteEcoutee) {
      v.erreur('charge-de-reponse', fichier, chemin(issue, 'emit'),
        `l'événement « ${nom} » concerne « ${r.entity} » : un événement de résultat a l'entité de l'événement écouté (${entiteEcoutee ?? 'aucune'}) ou aucune`);
    }
    const alimentes = Object.entries(r.payload ?? {}).filter(([, f]) => f.from).map(([k]) => k);
    if (alimentes.length) {
      v.erreur('charge-de-reponse', fichier, chemin(issue, 'emit'),
        `les champs ${alimentes.join(', ')} de « ${nom} » sont alimentés depuis l'entité (from) : un événement de résultat prend ses valeurs dans la réponse ou dans les paramètres de l'appel`);
    }
  }
  for (const champ of Object.keys(cs.onSuccess?.payload ?? {})) {
    if (resultats.onSuccess && !Object.hasOwn(resultats.onSuccess.payload ?? {}, champ)) {
      v.erreur('charge-de-reponse', fichier, chemin('onSuccess', 'payload', champ), `« ${champ} » n'est pas un champ de la charge utile de « ${cs.onSuccess.emit} »`);
    }
  }

  // Service et opération, parmi les primitives produites par les traducteurs du module.
  const prim = v.etat(m).primitives;
  const id = `${m.nom}:${cs.service}`;
  const service = prim?.services.get(id)?.service;
  if (!service) {
    if (prim?.complet) v.erreur('service-inconnu', fichier, chemin('service'), `le service « ${cs.service} » n'est déclaré par aucun élément service du module « ${m.nom} »`);
    return;
  }
  const operation = Object.hasOwn(service.operations, cs.operation) ? service.operations[cs.operation] : undefined;
  if (!operation) {
    v.erreur('operation-inconnue', fichier, chemin('operation'),
      `le contrat du service « ${cs.service} » n'a pas d'opération « ${cs.operation} » (opérations : ${Object.keys(service.operations).join(', ')})`);
    return;
  }
  (v.appelsUtilises ??= new Map()).set(`${id}#${cs.operation}`, { service: id, operation: cs.operation, fichier, chemin: chemin('operation') });

  // Paramètres : chemin, requête, propriétés du corps.
  const parametres = new Map([...operation.pathParams, ...operation.queryParams].map((p) => [p.name, p]));
  const corps = operation.body;
  const proprietes = corps?.properties ?? {};
  const with_ = cs.with ?? {};
  for (const [nom, expr] of Object.entries(with_)) {
    const ptr = chemin('with', nom);
    const parametre = parametres.get(nom);
    const propriete = Object.hasOwn(proprietes, nom) ? proprietes[nom] : undefined;
    if (parametre && propriete) {
      v.erreur('parametre-ambigu', fichier, ptr, `« ${nom} » est à la fois un paramètre et une propriété du corps de « ${cs.operation} »`);
      continue;
    }
    let schema = parametre?.schema ?? propriete;
    if (!parametre && propriete === undefined) {
      if (!corps || corps.additionalProperties === false) {
        const connus = [...parametres.keys(), ...Object.keys(proprietes)];
        v.erreur('parametre-inconnu', fichier, ptr, `« ${cs.operation} » n'a ni paramètre ni propriété « ${nom} »${connus.length ? ` (connus : ${connus.join(', ')})` : ''}`);
        continue;
      }
      schema = estObjet(corps.additionalProperties) ? corps.additionalProperties : undefined;
    }
    const obligatoire = parametre ? parametre.required : (corps?.required ?? []).includes(nom);
    if (estLitteral(expr)) {
      const problemes = conformeAuSchema(expr, schema, nom);
      if (problemes.length) v.erreur('parametre-incompatible', fichier, ptr, `valeur refusée par le contrat : ${problemes.join(' ; ')}`);
      if (obligatoire && expr === null) v.erreur('parametre-incompatible', fichier, ptr, `« ${nom} » est obligatoire : il ne peut pas valoir null`);
      continue;
    }
    const variable = estObjet(expr) && Object.keys(expr).length === 1 && 'var' in expr ? [expr.var].flat()[0] : null;
    if (typeof variable !== 'string' || variable.includes('.') || !Object.hasOwn(def?.payload ?? {}, variable)) continue;
    const champ = def.payload[variable];
    const raison = incompatibilite(champ.type, schema, codesDuChamp(v, m, def, variable));
    if (raison) v.erreur('parametre-incompatible', fichier, ptr, `le champ « ${variable} » est de type ${champ.type} : ${raison}`);
    else if (obligatoire && !champ.required) {
      v.avertissement('parametre-peut-etre-vide', fichier, ptr,
        `« ${nom} » est obligatoire pour « ${cs.operation} » mais le champ « ${variable} » de « ${abonnement.event} » peut être vide (required absent) : l'appel serait alors refusé`);
    }
  }
  const manquants = [
    ...operation.pathParams.map((p) => p.name),
    ...operation.queryParams.filter((p) => p.required).map((p) => p.name),
    ...(corps?.required ?? []),
  ].filter((nom) => !Object.hasOwn(with_, nom));
  for (const nom of manquants) {
    v.erreur('parametre-manquant', fichier, chemin(Object.hasOwn(cs, 'with') ? 'with' : 'operation'), `« ${cs.operation} » attend « ${nom} » : l'ajouter dans with`);
  }

  // Correspondance de la réponse : pointeurs vers la réponse retenue, types compatibles.
  for (const [champ, ptr] of Object.entries(cs.onSuccess?.payload ?? {})) {
    const lieu = chemin('onSuccess', 'payload', champ);
    const cible = schemaAuPointeur(operation.response?.schema, ptr);
    if (cible === undefined) {
      v.erreur('reponse-inconnue', fichier, lieu, `« ${ptr} » ne désigne aucune propriété de la réponse ${operation.response?.status ?? ''} de « ${cs.operation} »`.replace(/  +/g, ' '));
      continue;
    }
    const typeChamp = resultats.onSuccess?.payload?.[champ]?.type;
    const raison = typeChamp && incompatibilite(typeChamp, cible);
    if (raison) v.erreur('reponse-inconnue', fichier, lieu, `le champ « ${champ} » est de type ${typeChamp} : ${raison.replace('le contrat attend', 'la réponse donne')}`);
  }
}

// ------------------------------------------------------------------ cycles d'appels

/**
 * Cycles du graphe événement → abonnement → événements émis par la réaction (section 14.1) : résultats d'un
 * appel sortant (onSuccess, onFailure ; arc « appel »), émissions de la transition franchie par une réaction
 * transition ou un callApi vers une API transition (arc « transition »). Erreur pour un cycle qui ne passe que
 * par des résultats d'appels (il tournerait sans fin en production), avertissement pour un cycle qui passe
 * par une transition (il s'arrête quand l'état change).
 */
export function verifierCyclesDAppels(v) {
  const arcs = []; // { de, vers, nature, fichier, chemin }
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom)) continue;
    const etat = v.etat(m);
    const q = (nom) => (nom.includes(':') ? nom : `${m.nom}:${nom}`);
    const emissionsDeTransition = (entite, id) => {
      const emis = [];
      for (const { document: w } of etat.workflows ?? []) {
        if (w.entity !== entite) continue;
        for (const t of w.transitions ?? []) if (t.id === id) for (const a of t.onComplete ?? []) if (a.emit) emis.push(q(a.emit));
      }
      return emis;
    };
    const apis = new Map();
    for (const f of m.features.values()) for (const a of f.document?.api ?? []) apis.set(a.id, a);
    const ajouter = (reaction, evenement, entiteLocale, fichier, chemin) => {
      if (reaction.callService) {
        for (const issue of ['onSuccess', 'onFailure']) {
          if (reaction.callService[issue]) arcs.push({ de: evenement, vers: q(reaction.callService[issue].emit), nature: 'appel', fichier, chemin });
        }
      }
      let transition = null;
      let entite = entiteLocale;
      if (reaction.transition !== undefined) transition = reaction.transition;
      if (reaction.callApi) {
        const api = apis.get(nomLocal(q(reaction.callApi)));
        if (api?.operation === 'transition') { transition = api.transition; entite = api.entity; }
      }
      if (transition && entite) {
        for (const vers of emissionsDeTransition(entite, transition)) arcs.push({ de: evenement, vers, nature: 'transition', fichier, chemin });
      }
    };
    const entiteDe = (evenement) => {
      if (!evenement.startsWith(`${m.nom}:`)) return null;
      return m.events?.events?.[nomLocal(evenement)]?.entity ?? null;
    };
    for (const f of m.features.values()) {
      (f.subscriptions?.document?.subscriptions ?? []).forEach((a, i) => {
        const evenement = q(a.event);
        ajouter(a.reaction ?? {}, evenement, entiteDe(evenement), f.subscriptions.fichier, pointeur('subscriptions', i));
      });
    }
    for (const { abonnement, fichier } of etat.primitives?.subscriptions ?? []) {
      ajouter(abonnement.reaction ?? {}, abonnement.event, entiteDe(abonnement.event), fichier, '');
    }
  }
  const signales = [];
  const composantes = (liste) => {
    // Composantes fortement connexes (Tarjan) qui contiennent un cycle.
    const succ = new Map();
    for (const a of liste) {
      if (!succ.has(a.de)) succ.set(a.de, []);
      succ.get(a.de).push(a.vers);
    }
    const index = new Map(); const bas = new Map(); const pile = []; const sur = new Set(); const resultat = [];
    let n = 0;
    const visiter = (x) => {
      index.set(x, n); bas.set(x, n); n += 1; pile.push(x); sur.add(x);
      for (const y of succ.get(x) ?? []) {
        if (!index.has(y)) { visiter(y); bas.set(x, Math.min(bas.get(x), bas.get(y))); } else if (sur.has(y)) bas.set(x, Math.min(bas.get(x), index.get(y)));
      }
      if (bas.get(x) === index.get(x)) {
        const comp = new Set();
        let y;
        do { y = pile.pop(); sur.delete(y); comp.add(y); } while (y !== x);
        const boucle = comp.size > 1 || (succ.get(x) ?? []).includes(x);
        if (boucle) resultat.push(comp);
      }
    };
    for (const x of [...succ.keys()].sort()) if (!index.has(x)) visiter(x);
    return resultat;
  };
  const signaler = (comp, liste, gravite) => {
    const interne = liste.filter((a) => comp.has(a.de) && comp.has(a.vers)).sort((a, b) => `${a.fichier}${a.chemin}`.localeCompare(`${b.fichier}${b.chemin}`));
    const [premier] = interne;
    const evenements = [...comp].sort();
    const message = gravite === 'erreur'
      ? `les appels sortants s'enchaînent en boucle (${evenements.join(' → ')} → …) : le résultat d'un appel réémet l'événement qui le déclenche, sans fin en production`
      : `les événements s'enchaînent en boucle à travers une transition (${evenements.join(' → ')} → …) : la boucle ne s'arrête que si la transition n'est plus possible`;
    v[gravite]('cycle-d-appels', premier.fichier, premier.chemin, message);
    signales.push(comp);
  };
  const appels = arcs.filter((a) => a.nature === 'appel');
  for (const comp of composantes(appels)) signaler(comp, appels, 'erreur');
  for (const comp of composantes(arcs)) {
    if (signales.some((s) => [...s].every((x) => comp.has(x)))) continue;
    if (!arcs.some((a) => a.nature === 'transition' && comp.has(a.de) && comp.has(a.vers))) continue;
    signaler(comp, arcs, 'avertissement');
  }
}

// ------------------------------------------------------------------ simulations

/**
 * Simulations du jeu d'essai (trial.json, services : « module:service » → opération → réponse) et des
 * scénarios (services : nom court ou qualifié) : service et opération connus (simulation-inconnue) ;
 * opération appelée par un callService sans simulation au jeu d'essai (appel-non-simule ⚠).
 */
export function verifierSimulations(v) {
  const service = (id) => {
    const [nomModule] = id.split(':');
    if (!v.modules.has(nomModule)) return { inconnu: true }; // aucun module de ce nom dans le projet
    const m = v.examinable(nomModule);
    const prim = m && v.etats.has(m.nom) ? v.etat(m).primitives : null;
    if (!prim) return { inconnu: false }; // module connu mais non examinable (invalide, catalogue absent)
    const trouve = prim.services.get(id)?.service;
    return trouve ? { service: trouve } : { inconnu: prim.complet };
  };
  const controler = (simulations, fichier, base, qualifierService) => {
    for (const [cle, operations] of Object.entries(simulations ?? {})) {
      const { service: s, inconnu } = service(qualifierService(cle));
      if (inconnu) v.erreur('simulation-inconnue', fichier, pointeur(...base, cle), `aucun service « ${qualifierService(cle)} » n'est déclaré : simulation sans objet`);
      if (!s) continue;
      for (const op of Object.keys(operations ?? {})) {
        if (!Object.hasOwn(s.operations, op)) v.erreur('simulation-inconnue', fichier, pointeur(...base, cle, op), `le service « ${qualifierService(cle)} » n'a pas d'opération « ${op} »`);
      }
    }
  };
  const essai = v.projet.trial?.document;
  controler(essai?.services, 'trial.json', ['services'], (cle) => cle);
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom)) continue;
    for (const f of m.features.values()) {
      (f.scenarios?.document?.scenarios ?? []).forEach((s, i) => {
        controler(s.services, f.scenarios.fichier, ['scenarios', i, 'services'], (cle) => (cle.includes(':') ? cle : `${m.nom}:${cle}`));
      });
    }
  }
  if (v.projet.trial && !essai) return; // trial.json invalide : déjà signalé
  for (const { service: id, operation } of v.appelsUtilises?.values() ?? []) {
    if (essai?.services?.[id]?.[operation] !== undefined) continue;
    v.avertissement('appel-non-simule', 'trial.json', essai?.services ? '/services' : '',
      `l'opération « ${operation} » du service « ${id} » est appelée mais n'a pas de réponse simulée dans trial.json (services) : à l'essai, elle répondra 200 sans corps`);
  }
}
