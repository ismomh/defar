// Phrases de l'analyste pour les primitives (docs/conception-primitives.md, section 9.4) : la chaîne
// déclencheur → événement → abonnements → réactions, recomposée en français à partir du modèle source.
// Le noyau recompose les abonnements et leurs réactions (y compris callService, son succès et son échec
// définitif) ; le résumé d'un élément typé (job, service) vient du type (`resumer` de ses opérations,
// src/operations-types.js), qui reçoit ici `reactions(evenement)` et `dureeAvantEchec(tentatives)`.
// Utilisées par la comparaison (src/comparaison.js) et le studio (src/studio/vues.js).
import { contexteDuType, typeVuDuModule } from './operations-types.js';
import { messageDe } from './primitives.js';
import { libelleParDefaut } from './resolution.js';

/** Délais entre tentatives d'un appel sortant (section 8.5) : 1 min, 5 min, 15 min, 1 h, 4 h, puis 4 h. */
export const DELAIS_TENTATIVES_MIN = [1, 5, 15, 60, 240];

/** Minutes écoulées entre le premier appel et l'échec définitif, après `tentatives` nouvelles tentatives. */
export function minutesAvantEchec(tentatives) {
  let total = 0;
  for (let i = 0; i < tentatives; i += 1) total += DELAIS_TENTATIVES_MIN[Math.min(i, DELAIS_TENTATIVES_MIN.length - 1)];
  return total;
}

const NOMBRES = ['zéro', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze'];

/** « environ cinq heures », « environ une heure », « environ 21 minutes ». */
export function dureeAvantEchec(tentatives) {
  const minutes = minutesAvantEchec(tentatives);
  if (minutes < 60) return `environ ${minutes} minute${minutes > 1 ? 's' : ''}`;
  const heures = Math.round(minutes / 60);
  return `environ ${NOMBRES[heures] ?? heures} heure${heures > 1 ? 's' : ''}`;
}

const minuscule = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);
const libelleDe = (x, defaut) => (typeof x?.label === 'string' ? x.label : x?.label?.singular) ?? defaut;

function fichiersDesFonctionnalites(espace, module, motif) {
  const prefixe = `modules/${module}/features/`;
  return [...espace.fichiers].filter(([f]) => f.startsWith(prefixe) && motif.test(f.slice(prefixe.length).split('/').slice(1).join('/')));
}

/** Abonnements du projet qui écoutent un événement du module (« Evt » dans le module, « module:Evt » ailleurs). */
export function abonnesA(espace, module, evenement) {
  const resultat = [];
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/[^/]+\/subscriptions\.json$/.exec(f);
    if (!m) continue;
    for (const abo of doc?.subscriptions ?? []) {
      const qualifie = abo.event?.includes(':') ? abo.event : `${m[1]}:${abo.event}`;
      if (qualifie === `${module}:${evenement}`) resultat.push({ module: m[1], abonnement: abo });
    }
  }
  return resultat;
}

/** Libellé d'un événement du module (events.json), sinon son nom. */
export function libelleEvenement(espace, module, evenement) {
  const [m, nom] = evenement.includes(':') ? evenement.split(':') : [module, evenement];
  return espace.fichiers.get(`modules/${m}/events.json`)?.events?.[nom]?.label ?? nom;
}

/** Élément typé d'un module par son nom (service), sinon null. */
function element(espace, module, nom) {
  const trouve = fichiersDesFonctionnalites(espace, module, /\.json$/).find(([f]) => f.endsWith(`/${nom}.json`) && !/\/(feature|rules|actions|scenarios|subscriptions)\.json$/.test(f));
  return trouve ? trouve[1] : null;
}

/** Nom, sur la fiche, de la personne qu'un champ de l'événement désigne (« Demandeur ») ; null s'il n'en vient pas. */
function personneDeLEvenement(espace, module, evenement, champ) {
  const [m, nom] = String(evenement).includes(':') ? evenement.split(':') : [module, evenement];
  const e = espace.fichiers.get(`modules/${m}/events.json`)?.events?.[nom];
  const depuis = e?.payload?.[champ]?.from;
  const r = depuis && espace.fichiers.get(`modules/${m}/domain.json`)?.entities?.[e.entity]?.relations?.[depuis];
  return r ? libelleDe(r, libelleParDefaut(depuis)) : null;
}

/** Ce que fait une réaction, à l'infinitif (« déclarer l'absence au SIRH »), suites comprises pour callService. */
export function phraseReaction(espace, module, abonnement, profondeur = 0) {
  const r = abonnement.reaction ?? {};
  const base = abonnement.label ? minuscule(abonnement.label) : null;
  const condition = abonnement.when !== undefined ? ' (sous condition)' : '';
  if (r.notify) {
    const roles = espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {};
    const personne = typeof r.notify.to?.var === 'string' ? personneDeLEvenement(espace, module, abonnement.event, r.notify.to.var) : null;
    const qui = r.notify.to?.role ? `le rôle « ${libelleDe(roles[r.notify.to.role], r.notify.to.role)} »` : personne ? `la personne « ${personne} »` : 'les destinataires calculés';
    return `${base ?? `prévenir ${qui}`}${condition}`;
  }
  if (r.create) {
    const e = espace.fichiers.get(`modules/${module}/domain.json`)?.entities?.[r.create.entity];
    return `${base ?? `créer « ${libelleDe(e, r.create.entity)} »`}${condition}`;
  }
  if (r.run) {
    const action = Object.assign({}, ...fichiersDesFonctionnalites(espace, module, /^actions\.json$/).map(([, d]) => d?.actions ?? {}))[r.run];
    return `${base ?? minuscule(action?.label ?? r.run)}${condition}${abonnement.blocking ? ', en même temps (un refus arrête tout)' : ''}`;
  }
  if (r.callApi) return `${base ?? `appeler l'API « ${r.callApi} »`}${condition}`;
  if (r.transition) return `${base ?? `franchir la transition « ${r.transition} »`}${condition}`;
  if (r.toImplement) return `${base ?? minuscule(r.toImplement)}${condition} (à développer)`;
  if (r.callService) {
    const appel = r.callService;
    const service = element(espace, module, appel.service);
    const nomService = service?.label ?? appel.service;
    let texte = `${base ?? `appeler « ${nomService} » (${appel.operation})`}${condition}`;
    if (profondeur >= 3) return texte;
    const suites = (evt) => (evt ? abonnesA(espace, module, evt).map(({ module: m, abonnement: a }) => phraseReaction(espace, m, a, profondeur + 1)) : []);
    const succes = suites(appel.onSuccess?.emit);
    const echec = suites(appel.onFailure?.emit);
    if (succes.length) texte += ` ; si l'appel réussit : ${succes.join(' ; ')}`;
    if (appel.onFailure?.emit) {
      const tentatives = service?.retries ?? 5;
      const si = tentatives === 0 ? `si « ${nomService} » refuse ou ne répond pas` : `si « ${nomService} » refuse ou reste indisponible ${dureeAvantEchec(tentatives)}`;
      texte += ` ; ${si} : ${echec.length ? echec.join(' ; ') : `« ${libelleEvenement(espace, module, appel.onFailure.emit)} » est émis, sans abonné`}`;
    }
    return texte;
  }
  return base ?? 'réaction inconnue';
}

/** Ce que font les abonnés d'un événement du module : une phrase à l'infinitif par abonnement. */
export function reactionsA(espace, module, evenement) {
  return abonnesA(espace, module, evenement).map(({ module: m, abonnement }) => phraseReaction(espace, m, abonnement));
}

/** « Quand « Demande validée » survient : déclarer l'absence au SIRH ; si l'appel réussit : … » */
export function phraseAbonnement(espace, module, abonnement) {
  return `Quand « ${libelleEvenement(espace, module, abonnement.event)} » survient : ${phraseReaction(espace, module, abonnement)}.`;
}

/**
 * Résumé en phrase d'un élément typé, par le `resumer` de son type (table chargée) ; null si le type n'en
 * a pas ou s'il échoue (la comparaison garde alors son résumé générique).
 */
export function phraseElement(espace, table, module, doc) {
  const type = typeVuDuModule(table, espace, module, doc?.type);
  if (!type?.resumer) return null;
  try {
    const ctx = contexteDuType(espace, module, {
      reactions: (evenement) => reactionsA(espace, module, evenement),
      dureeAvantEchec,
    });
    const phrase = type.resumer(structuredClone(doc), ctx);
    return typeof phrase === 'string' && phrase.trim() ? phrase.trim() : null;
  } catch (e) {
    return `(résumé indisponible : ${messageDe(e)})`;
  }
}

/**
 * Phrases d'un projet pour le bon de livraison (section 13, relecture de l'étape 8) : les mêmes que le studio.
 * Rend { elements: { « module:fonctionnalité/nom » → phrase du type }, appels: { « module:abonnement » → phrase } },
 * clés des éléments comme `origin.element` du modèle résolu, des abonnements comme leur identifiant résolu.
 */
export function phrasesDuProjet(espace, table) {
  const elements = {};
  const appels = {};
  for (const [f, doc] of espace.fichiers) {
    const element = /^modules\/([^/]+)\/features\/([^/]+)\/([^/]+)\.json$/.exec(f);
    if (!element) continue;
    const [, module, fonctionnalite, nom] = element;
    if (nom === 'subscriptions') {
      for (const abo of doc?.subscriptions ?? []) if (abo?.id) appels[`${module}:${abo.id}`] = phraseAbonnement(espace, module, abo);
    } else if (typeof doc?.type === 'string' && !['feature', 'rules', 'scenarios', 'workflow'].includes(nom)) {
      const phrase = phraseElement(espace, table, module, doc);
      if (phrase) elements[`${module}:${fonctionnalite}/${nom}`] = phrase;
    }
  }
  return { elements, appels };
}
