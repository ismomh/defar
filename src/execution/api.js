// API du moteur de référence, conforme à docs/contrat-api.md. C'est un routeur pur :
// traiter({ methode, chemin, requete, corps, identifiant }) → { status, corps }, sans rien savoir de
// HTTP. Le serveur (serveur.js) n'en est qu'un habillage, et l'exécuteur de scénarios l'appelle
// directement.
import { Probleme, refuser, interdit, introuvable, mauvaiseRequete } from './probleme.js';
import { ENTITE, estObjet, dureeEnMs, auChemin, entierLu } from './commun.js';
import * as flux from './workflow.js';
import * as faits from './evenements.js';
import * as historique from './historique.js';
import * as journal from './journal.js';
import * as documents from './documents.js';
import { metaPublique, metaSession, metaApplication, ressourcesDuTheme } from './meta.js';
import { openApiPour } from './openapi.js';
import { etatDesMinuteurs } from './minuteurs.js';
import * as parametres from './parametres.js';
import * as reprise from './reprise.js';
import * as remplacements from './remplacements.js';
import { exporter, formatDExport } from './exports.js';
import { ajvPartage, valider } from '../schemas.js';
import { extensionDuTransport } from '../ressources.js';

/** Forme d'une simulation du jeu d'essai, appliquée aussi aux simulations d'un scénario. */
const SIMULATION = 'https://fabrique.local/schemas/trial/v1.json#/$defs/simulation';

const ok = (corps, status = 200) => ({ status, corps });

/** Paramètres d'un agrégat lus dans la requête (docs/contrat-api.md, « Agrégat »). */
function parametresDAgregat(requete) {
  const liste = (v) => (v === undefined || v === '' ? [] : String(v).split(',').map((x) => x.trim()));
  let filter = null;
  if (requete.filter !== undefined && requete.filter !== '') {
    try {
      filter = JSON.parse(requete.filter);
    } catch {
      mauvaiseRequete('filter : expression JSON illisible');
    }
  }
  return { source: requete.source, group: liste(requete.group), measure: liste(requete.measure), sort: liste(requete.sort), limit: requete.limit, filter };
}

/** Paramètres d'une liste lus dans la requête (docs/contrat-api.md, « Paramètres d'une liste »). */
function parametresDeListe(requete) {
  const liste = (v) => (v === undefined || v === '' ? [] : String(v).split(',').map((x) => x.trim()).filter(Boolean));
  let filter;
  if (requete.filter !== undefined && requete.filter !== '') {
    try {
      filter = JSON.parse(requete.filter);
    } catch {
      mauvaiseRequete('filter : expression JSON illisible');
    }
  }
  return {
    page: requete.page,
    size: requete.size,
    sort: liste(requete.sort),
    q: requete.q,
    filter,
    fields: requete.fields === undefined ? null : liste(requete.fields),
    screen: requete.screen || undefined,
  };
}

/** Transition enchaînée à une création (paramètre transition ; absent ou vide : aucune). */
const transitionDe = (requete) => (requete.transition === undefined || requete.transition === null || requete.transition === '' ? {} : { transition: String(requete.transition) });

const paginer = (items, requete) => {
  const size = Math.min(Math.max(entierLu(requete.size) || 20, 1), 200);
  const page = Math.max(entierLu(requete.page) || 1, 1);
  return { items: items.slice((page - 1) * size, page * size), page, size, total: items.length };
};

/** Ce qu'on observe d'une valeur à l'essai : un enregistrement lié y figure par son identifiant et sa clé métier. */
function observer(moteur, v) {
  if (Array.isArray(v)) return v.map((x) => observer(moteur, x));
  if (!estObjet(v) || !v[ENTITE]) return v ?? null;
  const cle = moteur.modele.entities[v[ENTITE]].key;
  return { id: v.id, key: cle ? v[cle] ?? null : null, _display: v._display };
}

export function creerApi(moteur) {
  const { modele } = moteur;
  const entiteDe = (p) => {
    const ref = `${p.module}:${p.entite}`;
    if (!modele.entities[ref]) introuvable(`entité inconnue : ${ref}`);
    return ref;
  };
  const objet = (corps) => {
    if (!estObjet(corps)) mauvaiseRequete('le corps de la requête est un objet JSON');
    return corps;
  };

  // ---- API déclarées par les fonctionnalités (rubrique api de feature.json)
  const apiDeclaree = (p, session, visibilite) => {
    const ref = `${p.module}:${p.api}`;
    const [refFeature, def] = Object.entries(modele.features).flatMap(([f, feature]) => feature.api.map((a) => [f, a])).find(([, a]) => a.id === ref) ?? [];
    if (!def || def.visibility !== visibilite || (visibilite === 'external' && p.version !== `v${def.version ?? 1}`)) introuvable(`API inconnue : ${ref}`);
    if (!moteur.fonctionnalitesDe(session).has(refFeature)) interdit(`vous n'avez pas accès à l'API « ${def.label ?? p.api} »`);
    return def;
  };
  const restreindre = (def, enr) => {
    if (!def.fields || !estObjet(enr)) return enr;
    return Object.fromEntries(Object.entries(enr).filter(([nom]) => nom === 'id' || nom.startsWith('_') || def.fields.includes(nom)));
  };
  const entreeRestreinte = (def, corps) => {
    for (const nom of Object.keys(objet(corps))) {
      if (def.fields && !nom.startsWith('_') && nom !== 'id' && !def.fields.includes(nom)) mauvaiseRequete(`« ${nom} » ne fait pas partie de cette API`);
    }
    return corps;
  };
  const servir = (visibilite) => ({ methode, p, session, requete, corps }) => {
    const def = apiDeclaree(p, session, visibilite);
    const attendu = { list: 'GET', read: 'GET', create: 'POST', update: 'PATCH', delete: 'DELETE', transition: 'POST', custom: 'POST' }[def.operation];
    const surEnregistrement = ['read', 'update', 'delete', 'transition'].includes(def.operation);
    if (methode !== attendu || surEnregistrement !== (p.id !== undefined)) refuser(404, 'not-found', `l'API « ${def.id} » (${def.operation}) ne s'appelle pas ainsi`);
    switch (def.operation) {
      case 'list': {
        const params = parametresDeListe(requete);
        const page = moteur.lister(session, def.entity, { ...params, rule: def.filter ?? null, sort: params.sort.length ? params.sort : def.sort ?? [], fields: def.fields ?? params.fields });
        return ok({ ...page, items: page.items.map((x) => restreindre(def, x)) });
      }
      case 'read': return ok(restreindre(def, moteur.lire(session, def.entity, p.id)));
      case 'create': return ok(restreindre(def, moteur.creer(session, def.entity, entreeRestreinte(def, corps))), 201);
      case 'update': return ok(restreindre(def, moteur.modifier(session, def.entity, p.id, entreeRestreinte(def, corps))));
      case 'delete': moteur.supprimer(session, def.entity, p.id); return ok(null, 204);
      case 'transition': return ok(restreindre(def, moteur.transition(session, def.entity, p.id, def.transition, corps ?? {})));
      default: return ok(moteur.ilot(def.id.replace(':', ':api.'), 'api', { entree: corps ?? {} }, session) ?? null);
    }
  };

  // ---- mode essai
  const essai = (fn) => (contexte) => {
    if (!moteur.modeEssai) introuvable("le mode essai n'est pas actif");
    return fn(contexte);
  };
  const suite = (tous, requete, forme = (x) => x) => ok({ items: tous.slice(Number(requete.depuis) || 0).map(forme), total: tous.length });
  const depuis = (table, requete, forme) => suite(moteur.magasin.tous(table), requete, forme);

  /** Routes : [méthode, motif, traitement, { anonyme }]. Les segments littéraux passent avant les paramètres. */
  const routes = [
    ['GET', 'meta/public', () => ok(metaPublique(moteur)), { anonyme: true }],
    ['GET', 'meta/session', ({ session }) => ok(metaSession(moteur, session))],
    ['GET', 'meta/app', ({ session }) => ok(metaApplication(moteur, session))],
    // Logo et police du système de design (docs/contrat-api.md, « Métadonnées ») : anonyme, comme meta/public qui les
    // cite ; ne sert que les ressources citées par designSystem, jamais un gabarit ni un fichier d'essai (404).
    ['GET', 'meta/assets/:empreinte', ({ p }) => {
      const mediaType = ressourcesDuTheme(modele).get(p.empreinte);
      if (!mediaType) introuvable(`aucune ressource du système de design n'a l'empreinte « ${p.empreinte} »`);
      const r = moteur.ressources.get(p.empreinte);
      const octets = r?.octets ?? r;
      if (!octets) throw new Error(`ressource du système de design absente des ressources reçues avec le modèle (${p.empreinte})`);
      return { status: 200, corps: Buffer.from(octets).toString('base64'), type: mediaType, nom: `${p.empreinte}.${extensionDuTransport(mediaType)}`, cache: 'public, max-age=31536000, immutable' };
    }, { anonyme: true }],
    ['GET', 'openapi.json', ({ session }) => ok(openApiPour(moteur, session, metaApplication(moteur, session)))],

    ['GET', 'data/:module/:entite', ({ p, session, requete }) => ok(moteur.lister(session, entiteDe(p), parametresDeListe(requete)))],
    ['POST', 'data/:module/:entite', ({ p, session, corps, requete }) => ok(moteur.creer(session, entiteDe(p), objet(corps), transitionDe(requete)), 201)],
    ['GET', 'data/:module/:entite/aggregate', ({ p, session, requete }) => {
      const ref = entiteDe(p);
      moteur.exigerDroitSurEntite(session, ref);
      return ok(moteur.agreger(session, ref, parametresDAgregat(requete)));
    }],
    ['GET', 'data/:module/:entite/defaults', ({ p, session }) => ok(moteur.defauts(session, entiteDe(p)))],
    ['POST', 'data/:module/:entite/validate', ({ p, session, corps, requete }) => ok(moteur.verifier(session, entiteDe(p), objet(corps), transitionDe(requete)))],
    ['GET', 'data/:module/:entite/:id', ({ p, session }) => ok(moteur.lire(session, entiteDe(p), p.id))],
    ['PATCH', 'data/:module/:entite/:id', ({ p, session, corps }) => ok(moteur.modifier(session, entiteDe(p), p.id, objet(corps)))],
    ['DELETE', 'data/:module/:entite/:id', ({ p, session }) => { moteur.supprimer(session, entiteDe(p), p.id); return ok(null, 204); }],
    ['POST', 'data/:module/:entite/:id/transitions/:transition', ({ p, session, corps }) => ok(moteur.transition(session, entiteDe(p), p.id, p.transition, corps ?? {}))],
    ['POST', 'data/:module/:entite/:id/transitions/:transition/validate', ({ p, session, corps }) => ok(moteur.verifierTransition(session, entiteDe(p), p.id, p.transition, corps ?? {}))],
    // Historique d'un enregistrement d'une entité qui a un cycle de vie (docs/contrat-api.md, « Historique ») :
    // le segment littéral l'emporte sur :relation, et _history ne peut pas être un nom de membre.
    ['GET', 'data/:module/:entite/:id/_history', ({ p, session, requete }) => {
      const ref = entiteDe(p);
      if (!historique.aUnCycleDeVie(moteur, ref)) introuvable(`« ${p.entite} » n'a pas de cycle de vie, donc pas d'historique`);
      return ok(historique.lire(moteur, session, ref, p.id, requete));
    }],
    // Journal des modifications (docs/contrat-api.md, « Journal des modifications ») : droit history de roles.json.
    ['GET', 'data/:module/:entite/:id/_changes', ({ p, session, requete }) => ok(journal.lire(moteur, session, entiteDe(p), p.id, requete))],
    ['GET', 'data/:module/:entite/_changes', ({ p, session, requete }) => ok(journal.lireDeLEntite(moteur, session, entiteDe(p), requete))],
    // Document à la demande (docs/contrat-api.md, « Documents ») : le PDF marqué « Document non définitif », ou ses
    // valeurs canoniques avec format=values. Le segment _documents ne peut pas être un nom de membre.
    ['GET', 'data/:module/:entite/:id/_documents/:nom', ({ p, session, requete }) => {
      // Format contrôlé d'abord : un format inconnu est un 400, quels que soient les droits, et rien n'est rendu.
      if (requete.format !== undefined && requete.format !== 'values') mauvaiseRequete('format admis : values');
      const rendu = documents.aLaDemande(moteur, session, entiteDe(p), p.id, p.nom, { format: requete.format });
      if (requete.format === 'values') return ok(rendu.valeurs);
      return { status: 200, corps: Buffer.from(rendu.pdf).toString('base64'), type: 'application/pdf', nom: rendu.nom, cache: 'no-store' };
    }],
    ['GET', 'data/:module/:entite/:id/:relation', ({ p, session, requete }) => {
      const ref = entiteDe(p);
      const { enr, acces } = moteur.visible(session, ref, p.id);
      const m = modele.entities[ref].members[p.relation];
      if (!m || m.hidden || m.kind !== 'relation' || m.relation === 'manyToOne' || m.relation === 'oneToOne') introuvable(`« ${p.relation} » n'est pas une relation vers plusieurs éléments de « ${p.entite} »`);
      if (acces.niveau(p.relation) === 'none') interdit(`vous n'avez pas accès à « ${m.label} »`);
      const ids = new Set(moteur.lies(ref, enr, p.relation, m).map((x) => x.id));
      return ok(moteur.lister(session, m.target, { ...parametresDeListe(requete), parmi: ids }));
    }],

    ['POST', 'screens/:module/:ecran/validate', ({ p, session, corps, requete }) => ok(moteur.validerEtape(session, `${p.module}:${p.ecran}`, requete.step, corps))],
    ['POST', 'screens/:module/:ecran/conditions', ({ p, session, corps }) => ok(moteur.conditions(session, `${p.module}:${p.ecran}`, corps ?? {}))],

    // Export d'un tableau de l'écran (docs/contrat-api.md, « Export d'un tableau ») : le format d'abord (400), puis l'écran.
    ['GET', 'screens/:module/:ecran/export', ({ p, session, requete }) => {
      const format = formatDExport(requete.format);
      const { sort, q, filter } = parametresDeListe(requete);
      return exporter(moteur, session, `${p.module}:${p.ecran}`, { format, table: requete.table || undefined, sort, q, filter });
    }],

    ['GET', 'tasks', ({ session, requete }) => ok(flux.avecStructures(moteur, session, paginer(flux.taches(moteur, session), requete)))],
    ['GET', 'tasks/count', ({ session }) => ok({ count: flux.taches(moteur, session).length })],

    ['GET', 'notifications', ({ session, requete }) => ok(paginer(faits.notificationsDe(moteur, session, { unread: requete.unread === 'true' }), requete))],
    ['GET', 'notifications/count', ({ session }) => ok({ count: faits.notificationsDe(moteur, session, { unread: true }).length })],
    ['GET', 'notifications/:id', ({ p, session }) => ok(faits.lireNotification(moteur, session, p.id))],
    ['POST', 'notifications/:id/read', ({ p, session }) => { faits.marquerLue(moteur, session, p.id); return ok(null, 204); }],

    ['POST', 'files', ({ session, corps }) => ok(moteur.deposerFichier(session, objet(corps)), 201)],
    // Vérification d'un document figé par son code, ouverte à tout utilisateur connecté (servie si le modèle a des documents).
    ...(documents.avecDocuments(moteur) ? [
      // Le code arrive décodé par traiter (un code mal encodé y est un chemin inconnu : 404, comme un code inconnu).
      ['GET', 'documents/verification/:code', ({ p, session }) => ok(documents.verifier(moteur, session, p.code))],
    ] : []),
    ['GET', 'files/:id', ({ p, session }) => {
      const f = moteur.lireFichier(session, p.id);
      return { status: 200, corps: f.content, type: f.contentType, nom: f.name };
    }],

    // Paramètres applicatifs (docs/contrat-api.md, « Paramètres applicatifs ») : routes servies seulement
    // si le modèle déclare un paramètre ; sinon le chemin est inconnu (404), comme avant la capacité.
    ...(parametres.avecParametres(moteur) ? [
      ['GET', 'settings', ({ session }) => ok(parametres.lister(moteur, session))],
      ['PUT', 'settings/:module/:nom', ({ p, session, corps }) => ok(parametres.modifier(moteur, session, p.module, p.nom, corps))],
      ['DELETE', 'settings/:module/:nom', ({ p, session, corps }) => ok(parametres.revenirAuDefaut(moteur, session, p.module, p.nom, corps ?? {}))],
      ['GET', 'settings/:module/:nom/history', ({ p, session, requete }) => ok(parametres.historique(moteur, session, p.module, p.nom, requete))],
    ] : []),

    // Reprise de données (docs/contrat-api.md, « Reprise de données ») : servie seulement si le modèle déclare une reprise.
    ...(reprise.avecReprises(moteur) ? [
      ['GET', 'imports', ({ session }) => ok(reprise.lister(moteur, session))],
      ['POST', 'imports/:module/:nom/check', ({ p, session, corps }) => ok(reprise.controler(moteur, session, p.module, p.nom, corps), 201)],
      ['GET', 'imports/:module/:nom/runs', ({ p, session, requete }) => ok(reprise.lots(moteur, session, p.module, p.nom, requete))],
      ['GET', 'imports/:module/:nom/runs/:id', ({ p, session, requete }) => ok(reprise.lot(moteur, session, p.module, p.nom, p.id, requete))],
      ['POST', 'imports/:module/:nom/runs/:id/apply', ({ p, session, corps }) => ok(reprise.appliquer(moteur, session, p.module, p.nom, p.id, corps))],
      ['GET', 'imports/:module/:nom/runs/:id/report', ({ p, session }) => reprise.compteRendu(moteur, session, p.module, p.nom, p.id)],
    ] : []),

    // Remplacements (docs/contrat-api.md, « Remplacements ») : servis seulement si un circuit du modèle les admet.
    ...(remplacements.avecRemplacements(moteur) ? [
      ['GET', 'replacements', ({ session, requete }) => ok(remplacements.lister(moteur, session, requete))],
      ['POST', 'replacements', ({ session, corps }) => ok(remplacements.declarer(moteur, session, corps), 201)],
      ['GET', 'replacements/candidates', ({ session, requete }) => ok(remplacements.candidats(moteur, session, requete))],
      ['POST', 'replacements/:id/stop', ({ p, session }) => ok(remplacements.arreter(moteur, session, p.id))],
    ] : []),

    ['*', 'services/:module/:api', servir('internal')],
    ['*', 'services/:module/:api/:id', servir('internal')],
    ['*', 'external/:version/:module/:api', servir('external')],
    ['*', 'external/:version/:module/:api/:id', servir('external')],

    ['GET', 'essai/personas', essai(() => ok({ personas: Object.fromEntries([...moteur.annuaire.values()].map((u) => [u.id, { label: u.label, login: u.login, roles: u.appRoles }])) })), { anonyme: true }],
    ['POST', 'essai/reinitialiser', essai(({ corps }) => {
      const services = corps?.services ?? {};
      if (!estObjet(services) || !Object.values(services).every(estObjet)) mauvaiseRequete('services : simulations attendues par service puis par opération');
      // Chaque simulation a la forme d'une simulation du jeu d'essai (trial.schema.json, $defs/simulation).
      for (const [service, operations] of Object.entries(services)) {
        for (const [operation, simulation] of Object.entries(operations)) {
          const { valide, erreurs } = valider(ajvPartage(), SIMULATION, simulation);
          if (!valide) mauvaiseRequete(`services : simulation de ${service} ${operation} invalide : ${erreurs.map((e) => `${e.instancePath || '/'} ${e.message}`).join(' ; ')}`);
        }
      }
      if (corps?.importClosed !== undefined && typeof corps.importClosed !== 'boolean') mauvaiseRequete('importClosed : vrai ou faux');
      const noms = moteur.reinitialiser({ horloge: corps?.clock ?? undefined, donnees: corps?.given ?? [], services, settings: corps?.settings ?? null, importClosed: corps?.importClosed === true });
      return ok({ instant: moteur.instant(), refs: Object.fromEntries(noms) });
    }), { anonyme: true }],
    ['POST', 'essai/resoudre', essai(({ corps }) => {
      const { entity, key } = objet(corps);
      const e = modele.entities[entity];
      if (!e) introuvable(`entité inconnue : ${entity}`);
      const enr = moteur.parCle(entity, key);
      if (!enr) introuvable(`aucun enregistrement de ${entity} n'a pour clé ${JSON.stringify(key)}`);
      return ok({ entity, id: enr.id });
    }), { anonyme: true }],
    ['GET', 'essai/horloge', essai(() => ok({ instant: moteur.instant(), frozen: moteur.horlogeFigee !== null })), { anonyme: true }],
    ['POST', 'essai/horloge', essai(({ corps }) => {
      const { instant, avancer } = objet(corps);
      if (avancer !== undefined) {
        const ms = dureeEnMs(avancer);
        if (ms === null) mauvaiseRequete(`durée illisible : ${avancer}`);
        // Au-delà de l'an 9999, l'instant ne s'écrit plus (Date invalide) : refus, et non erreur interne.
        if (!(moteur.maintenant() + ms <= Date.UTC(9999, 11, 31, 23, 59, 59, 999))) mauvaiseRequete(`durée hors de portée : ${avancer}`);
        moteur.avancerHorloge(ms);
      } else {
        moteur.figerHorloge(instant ?? null);
        moteur.passage();
      }
      return ok({ instant: moteur.instant(), frozen: moteur.horlogeFigee !== null });
    }), { anonyme: true }],
    ['POST', 'essai/evenement', essai(({ corps }) => {
      const { event, payload = {}, record = null } = objet(corps);
      const def = modele.events[event];
      if (!def) introuvable(`événement inconnu : ${event}`);
      for (const nom of Object.keys(objet(payload))) if (!def.payload?.[nom]) mauvaiseRequete(`« ${nom} » n'est pas un champ de l'événement ${event}`);
      const ev = moteur.magasin.transaction(() => faits.emettre(moteur, event, payload, { record }));
      faits.livrer(moteur);
      return ok({ id: ev.id }, 202);
    }), { anonyme: true }],
    ['POST', 'essai/observer', essai(({ corps }) => {
      const { entity, id, paths = [], history = false, changes = false, document = null } = objet(corps);
      if (!modele.entities[entity]) introuvable(`entité inconnue : ${entity}`);
      // history : le journal de l'enregistrement, sans contrôle de droits, même supprimé (constat history d'un scénario).
      const observes = history ? { history: historique.observer(moteur, entity, id) } : {};
      // changes : le journal des modifications de l'enregistrement et de ceux qu'il contient (constat changes).
      if (changes) observes.changes = journal.observer(moteur, entity, id);
      // document : { name, produced } : valeurs canoniques du document (figé : celles jointes au fichier produit), sans
      // contrôle de droits (constat document d'un scénario).
      if (document !== null) {
        if (!estObjet(document) || typeof document.name !== 'string') mauvaiseRequete('document : { name, produced }');
        const lu = documents.observer(moteur, entity, id, document.name, { produced: document.produced === true });
        if (lu.erreur) mauvaiseRequete(lu.erreur);
        observes.document = lu.valeurs;
      }
      const enr = moteur.magasin.lire(entity, id);
      if (!enr || enr._deleted) return ok({ exists: false, values: {}, awaiting: [], ...observes });
      const vue = moteur.vue(entity, enr);
      return ok({ exists: true, values: Object.fromEntries(paths.map((c) => [c, observer(moteur, auChemin(vue, c))])), awaiting: flux.attendus(moteur, id), ...observes });
    }), { anonyme: true }],
    ['GET', 'essai/evenements', essai(({ requete }) => depuis('_events', requete, ({ id, event, version, entity, record, payload, at }) => ({ id, event, version, entity, record, payload, at }))), { anonyme: true }],
    ['GET', 'essai/notifications', essai(({ requete }) => depuis('_notifications', requete, ({ _seq, read, ...n }) => n)), { anonyme: true }],
    ['GET', 'essai/courriels', essai(({ requete }) => suite(faits.courriels(moteur), requete)), { anonyme: true }],
    ['GET', 'essai/echecs', essai(({ requete }) => depuis('_failures', requete, ({ _seq, ...f }) => f)), { anonyme: true }],
    ['GET', 'essai/appels', essai(({ requete }) => depuis('_attempts', requete, ({ _seq, ...t }) => t)), { anonyme: true }],
    ['GET', 'essai/minuteurs', essai(() => ok({ items: etatDesMinuteurs(moteur) })), { anonyme: true }],
    ['GET', 'essai/non-implementes', essai(() => ok({
      items: modele.toImplement.filter((x) => !moteur.implementations.has(x.element)).map((x) => ({ element: x.element, usage: x.usage, description: x.description ?? null, called: moteur.nonImplementes.has(x.element) })),
    })), { anonyme: true }],
  ].map(([methode, motif, traitement, options = {}]) => ({ methode, segments: motif.split('/'), traitement, anonyme: Boolean(options.anonyme) }));

  const litteraux = (route) => route.segments.filter((s) => !s.startsWith(':')).length;

  /** Route qui sert un chemin : même nombre de segments, les littéraux égaux ; à défaut, sait-on que le chemin existe ? */
  function trouver(methode, segments) {
    const candidates = routes.filter((r) => r.segments.length === segments.length && r.segments.every((s, i) => s.startsWith(':') || s === segments[i]));
    candidates.sort((a, b) => litteraux(b) - litteraux(a));
    const route = candidates.find((r) => r.methode === methode || r.methode === '*');
    return { route, cheminConnu: candidates.length > 0 };
  }

  /**
   * Traite une requête. identifiant : utilisateur authentifié (identifiant de connexion, ou nom d'un
   * persona à l'essai), null sinon. Rend { status, corps } ; pour un fichier, corps est son contenu et
   * type son type MIME.
   */
  function traiter({ methode, chemin, requete = {}, corps = null, identifiant = null }) {
    try {
      // Un segment mal encodé (« %E0%A4%A ») ne désigne rien : 404, et non une erreur inattendue.
      const decoder = (s) => {
        try {
          return decodeURIComponent(s);
        } catch {
          return introuvable(`chemin inconnu : ${chemin}`);
        }
      };
      const segments = chemin.replace(/^\/+|\/+$/g, '').split('/').map(decoder);
      if (segments[0] !== 'api') introuvable(`chemin inconnu : ${chemin}`);
      const { route, cheminConnu } = trouver(methode.toUpperCase(), segments.slice(1));
      if (!route) refuser(cheminConnu ? 405 : 404, cheminConnu ? 'bad-request' : 'not-found', cheminConnu ? `méthode ${methode} non admise sur ${chemin}` : `chemin inconnu : ${chemin}`);
      const p = {};
      route.segments.forEach((s, i) => { if (s.startsWith(':')) p[s.slice(1)] = segments[i + 1]; });
      let session = null;
      if (!route.anonyme) {
        if (identifiant === null || identifiant === undefined) refuser(401, 'unauthenticated', 'authentification requise');
        session = moteur.session(identifiant);
      }
      return route.traitement({ methode: methode.toUpperCase(), p, session, requete, corps });
    } catch (e) {
      if (e instanceof Probleme) return { status: e.status, corps: e.enJson(), type: 'application/problem+json' };
      const interne = new Probleme(500, 'internal', moteur.modeEssai ? `${e.message}` : 'erreur inattendue');
      const json = interne.enJson();
      if (moteur.modeEssai) json.trace = String(e.stack ?? '').split('\n').slice(0, 8);
      return { status: 500, corps: json, type: 'application/problem+json' };
    }
  }

  // Liste des routes ({ methode, motif, anonyme }), que tests/voies-acces.test.js compare à la matrice des voies d'accès.
  return { traiter, moteur, routes: routes.map((r) => ({ methode: r.methode, motif: r.segments.join('/'), anonyme: r.anonyme })) };
}
