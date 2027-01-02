// Événements, abonnements et notifications du moteur de référence (docs/execution.md).
// Un événement est d'abord consigné (table _events), dans la transaction de l'action qui l'émet ; il
// est livré aux abonnés une fois l'action enregistrée, chaque réaction dans sa propre transaction.
import { ADRESSE_A_L_ESSAI, CANAL_COURRIEL, adresseValable, composerCourriel } from '../courriels.js';
import { estVrai } from '../evaluation.js';
import { lireDate, lireInstant } from '../operateurs.js';
import { ENTITE, estObjet, auChemin } from './commun.js';
import { Probleme } from './probleme.js';
import * as flux from './workflow.js';
import * as appels from './appels.js';
import * as actions from './actions.js';

/**
 * Profondeur au-delà de laquelle un événement n'est pas livré (chaine-trop-longue) : 0 pour une action, un
 * minuteur ou un événement de tiers ; + 1 pour ce qu'émet une réaction ou le résultat d'un appel.
 */
export const PROFONDEUR_MAX = 32;

// ---------------------------------------------------------------- émission

/** Valeur portée par une charge utile : un enregistrement y figure par sa clé métier (à défaut, son identifiant). */
function valeurDeCharge(moteur, v) {
  if (Array.isArray(v)) return v.map((x) => valeurDeCharge(moteur, x));
  if (!estObjet(v)) return v ?? null;
  const cle = v[ENTITE] ? moteur.modele.entities[v[ENTITE]].key : null;
  return (cle ? v[cle] : null) ?? v.id ?? null;
}

/** Charge utile d'un événement alimentée depuis un enregistrement (champs « from »). */
export function chargeDepuis(moteur, ev, vue) {
  const charge = {};
  for (const [nom, champ] of Object.entries(ev.payload ?? {})) {
    charge[nom] = champ.from ? valeurDeCharge(moteur, auChemin(vue, champ.from)) : null;
  }
  return charge;
}

/**
 * Consigne un événement ; il sera livré par livrer(). Sa profondeur est celle de la réaction en cours
 * (moteur.profondeur : 0 hors réaction), sauf profondeur explicite (minuteur, résultat d'un appel). Les abonnés en tout
 * ou rien (blocking) réagissent ici même, dans la transaction de l'émetteur : leur échec est le sien. personne : la
 * session de qui a fait le geste.
 */
export function emettre(moteur, ref, charge, { record = null, profondeur = moteur.profondeur ?? 0, personne = null } = {}) {
  const ev = moteur.modele.events[ref];
  if (!ev) throw new Error(`événement inconnu : ${ref}`);
  const emis = moteur.magasin.inserer('_events', {
    id: moteur.magasin.nouvelIdentifiant(),
    event: ref,
    version: ev.version ?? 1,
    entity: ev.entity ?? null,
    record,
    payload: charge,
    at: moteur.instant(),
    depth: profondeur,
    delivered: false,
  });
  for (const a of moteur.abonnes.get(ref) ?? []) {
    if (!a.blocking || (a.when !== undefined && !estVrai(moteur.evaluer(a.when, charge)))) continue;
    actions.lancer(moteur, a.reaction.run, { entity: ev.entity, record, personne });
  }
  return emis;
}

/** Émet un événement du module à propos d'un enregistrement (action emit d'une transition). */
export function emettreDepuis(moteur, refEvenement, ref, enr, options = {}) {
  const ev = moteur.modele.events[refEvenement];
  if (!ev) throw new Error(`événement inconnu : ${refEvenement}`);
  return emettre(moteur, refEvenement, chargeDepuis(moteur, ev, moteur.vue(ref, enr)), { ...options, record: enr.id });
}

/** Événements émis par le cycle de vie d'une entité (lifecycle) : created, updated, deleted. */
export function cycleDeVie(moteur, ref, quoi, avant, apres, personne = null) {
  for (const { ref: refEvenement, ev } of moteur.cycle.get(ref) ?? []) {
    if (ev.lifecycle.on !== quoi) continue;
    if (quoi === 'updated' && ev.lifecycle.fields
      && !ev.lifecycle.fields.some((f) => JSON.stringify(avant?.[f] ?? null) !== JSON.stringify(apres?.[f] ?? null))) continue;
    const enr = apres ?? avant;
    emettre(moteur, refEvenement, chargeDepuis(moteur, ev, moteur.vue(ref, enr)), { record: enr.id, personne });
  }
}

// ---------------------------------------------------------------- livraison

/**
 * Livre les événements en attente à leurs abonnés, jusqu'à ce qu'il n'en reste plus (une réaction peut
 * en émettre d'autres) ; puis, à l'essai, tant que des tentatives d'appel sont dues, les fait contre le
 * simulateur et livre à nouveau (au plus MAX_TENTATIVES_PAR_REQUETE tentatives : au-delà, erreur, les
 * appels restant dans la file). Sans effet si une livraison est déjà en cours : elle les prendra.
 */
export function livrer(moteur) {
  if (moteur.livraisonEnCours) return;
  moteur.livraisonEnCours = true;
  try {
    let tentatives = 0;
    for (;;) {
      livrerEvenements(moteur);
      if (!moteur.modeEssai) break;
      const dus = appels.appelsDus(moteur);
      if (!dus.length) break;
      for (const appel of dus) {
        if (tentatives >= appels.MAX_TENTATIVES_PAR_REQUETE) {
          throw new Error(`plus de ${appels.MAX_TENTATIVES_PAR_REQUETE} tentatives d'appel en une requête : les appels restent dans la file`);
        }
        appels.tenter(moteur, appel);
        tentatives += 1;
      }
    }
  } finally {
    moteur.livraisonEnCours = false;
  }
}

/**
 * Livre les événements en attente, dans l'ordre d'émission. Un événement de profondeur supérieure à
 * PROFONDEUR_MAX n'est pas livré : il est consigné comme échec (chaine-trop-longue).
 */
function livrerEvenements(moteur) {
  for (;;) {
    const ev = moteur.magasin.tous('_events').find((x) => !x.delivered);
    if (!ev) break;
    moteur.magasin.remplacer('_events', { ...ev, delivered: true });
    if ((ev.depth ?? 0) > PROFONDEUR_MAX) {
      moteur.magasin.inserer('_failures', {
        id: moteur.magasin.nouvelIdentifiant(),
        subscription: null,
        event: ev.event,
        eventId: ev.id,
        at: moteur.instant(),
        code: 'chaine-trop-longue',
        message: `l'événement ${ev.event} n'est pas livré : plus de ${PROFONDEUR_MAX} réactions en chaîne (des réactions se répondent sans fin ?)`,
        errors: [],
      });
      continue;
    }
    for (const abonnement of moteur.abonnes.get(ev.event) ?? []) if (!abonnement.blocking) reagir(moteur, abonnement, ev);
  }
}

/** Exécute la réaction d'un abonnement ; un échec annule cette réaction seule et est consigné (_failures). */
function reagir(moteur, abonnement, ev) {
  const profondeur = moteur.profondeur;
  moteur.profondeur = (ev.depth ?? 0) + 1; // ce qu'émet la réaction
  const origine = moteur.origineDuSysteme;
  moteur.origineDuSysteme = { source: 'reaction', subscription: abonnement.id }; // journal des modifications
  try {
    reagirSansProfondeur(moteur, abonnement, ev);
  } finally {
    moteur.origineDuSysteme = origine;
    moteur.profondeur = profondeur;
  }
}

function reagirSansProfondeur(moteur, abonnement, ev) {
  moteur.magasin.transaction(() => {
    const annuler = moteur.magasin.pointDeReprise();
    try {
      if (abonnement.when !== undefined && !estVrai(moteur.evaluer(abonnement.when, ev.payload))) return;
      const r = abonnement.reaction;
      if (r.notify) {
        // Enregistrement de référence de la désignation (décision 9c) : celui de l'événement.
        const reference = ev.entity && ev.record ? { ref: ev.entity, enr: moteur.magasin.lire(ev.entity, ev.record) } : null;
        for (const login of destinataires(moteur, r.notify.to, ev.payload, moteur.SYSTEME, reference)) {
          notifier(moteur, { to: login, template: r.notify.template, donnees: ev.payload, entity: ev.entity, record: ev.record });
        }
      } else if (r.create) {
        const valeurs = Object.fromEntries(Object.entries(r.create.set).map(([nom, expr]) => [nom, moteur.evaluer(expr, ev.payload)]));
        moteur.creer(moteur.SYSTEME, r.create.entity, designerLesLiens(moteur, r.create.entity, valeurs), { interne: true });
      } else if (r.callApi) {
        appelerApi(moteur, r.callApi, ev);
      } else if (r.callService) {
        appels.mettreEnFile(moteur, abonnement, ev, r.callService);
      } else if (r.transition !== undefined) {
        // Transition directe, au nom du système, sur l'enregistrement de l'événement (section 9.1).
        if (!ev.entity || !ev.record) throw new Error(`la réaction « ${abonnement.id} » franchit une transition : l'événement ${ev.event} doit porter un enregistrement`);
        flux.franchirSansLivrer(moteur, moteur.SYSTEME, ev.entity, ev.record, r.transition, { values: {} });
      } else if (r.run !== undefined) {
        actions.lancer(moteur, r.run, { entity: ev.entity, record: ev.record });
      } else {
        moteur.ilot(r.element, 'reaction', { charge: ev.payload, evenement: { name: ev.event, version: ev.version, at: ev.at, record: ev.record } });
      }
    } catch (e) {
      annuler();
      moteur.magasin.inserer('_failures', {
        id: moteur.magasin.nouvelIdentifiant(),
        subscription: abonnement.id,
        event: ev.event,
        eventId: ev.id,
        at: moteur.instant(),
        code: e instanceof Probleme ? e.code : 'internal',
        message: e.message,
        errors: e instanceof Probleme ? e.errors : [],
      });
    }
  });
}

/**
 * Valeurs tirées d'une charge utile, pour créer ou modifier un enregistrement : un enregistrement lié y
 * est désigné par sa clé métier (valeurDeCharge), à défaut par son identifiant ; il redevient ici un
 * identifiant. Une valeur qui ne désigne rien est laissée telle quelle : la validation la refusera.
 */
function designerLesLiens(moteur, ref, valeurs) {
  const e = moteur.modele.entities[ref];
  const designer = (m, v) => {
    if (v === null || v === undefined || estObjet(v)) return v;
    const cible = moteur.modele.entities[m.target];
    const existe = typeof v === 'string' && moteur.magasin.lire(m.target, v);
    if (existe && !existe._deleted) return v;
    const parCle = cible.key ? moteur.parCle(m.target, v) : null;
    return parCle ? parCle.id : v;
  };
  return Object.fromEntries(Object.entries(valeurs).map(([nom, v]) => {
    const m = e.members[nom];
    if (!m || m.kind !== 'relation' || m.composition) return [nom, v];
    return [nom, Array.isArray(v) ? v.map((x) => designer(m, x)) : designer(m, v)];
  }));
}

/** Réaction callApi : appelle une API déclarée par le module, avec la charge utile en entrée. */
function appelerApi(moteur, refApi, ev) {
  const api = Object.values(moteur.modele.features).flatMap((f) => f.api).find((a) => a.id === refApi);
  if (!api) throw new Error(`API inconnue : ${refApi}`);
  const restreindre = (valeurs) => (api.fields ? Object.fromEntries(Object.entries(valeurs).filter(([nom]) => api.fields.includes(nom))) : valeurs);
  if (api.operation === 'custom') {
    moteur.ilot(`${refApi.replace(':', ':api.')}`, 'api', { entree: ev.payload });
  } else if (api.operation === 'create') {
    moteur.creer(moteur.SYSTEME, api.entity, designerLesLiens(moteur, api.entity, restreindre(ev.payload)), { interne: true });
  } else if (api.operation === 'transition' && ev.record) {
    flux.declencher(moteur, moteur.SYSTEME, api.entity, ev.record, api.transition, { values: {} });
  } else if (api.operation === 'update' && ev.record) {
    moteur.modifier(moteur.SYSTEME, api.entity, ev.record, designerLesLiens(moteur, api.entity, restreindre(ev.payload)), { interne: true });
  } else {
    throw new Error(`l'API « ${refApi} » (${api.operation}) ne peut pas être appelée en réaction à un événement`);
  }
}

// ---------------------------------------------------------------- notifications

/** Identifiants de connexion des destinataires : rôle du module, ou expression qui désigne des utilisateurs. */
export function destinataires(moteur, to, donnees, session = moteur.SYSTEME, reference = undefined) {
  // Un rôle désigne ses porteurs, réduits par la portée sur l'enregistrement de référence (décision 9c) : celui
  // de l'événement, ou celui de la vue (notify d'un circuit).
  const ref = reference !== undefined ? reference : donnees?.[ENTITE] ? { ref: donnees[ENTITE], enr: donnees } : null;
  if (estObjet(to) && Object.keys(to).length === 1 && typeof to.role === 'string') return moteur.membresDuRole(to.role, ref);
  // Expression (roleMembers, directement ou par une règle) : même enregistrement de référence, que les données
  // évaluées (la charge utile d'un événement) ne portent pas ; sans enregistrement, pas de réduction.
  const valeur = moteur.avecReferenceDeDesignation(ref, () => moteur.evaluer(to, donnees, session));
  return [...new Set([].concat(valeur ?? []).map((v) => moteur.loginDe(v)).filter(Boolean))];
}

/** Définition du membre au bout d'un chemin depuis une entité, ou null. */
export function membreAuChemin(moteur, ref, chemin) {
  let entite = moteur.modele.entities[ref];
  let membre = null;
  for (const segment of chemin.split('.')) {
    membre = entite?.members[segment] ?? null;
    if (!membre) return null;
    entite = membre.kind === 'relation' ? moteur.modele.entities[membre.target] : null;
  }
  return membre;
}

/**
 * Écrit une valeur dans un message : dates et heures dans le fuseau et la langue de l'application. Avec selonLeType
 * (valeurs canoniques d'un document, que toute cible reproduit), la mise en forme suit le type du membre quand il est
 * connu : un texte qui ressemble à une date reste tel quel ; sans membre, la valeur est reconnue à sa forme.
 */
export function formater(moteur, v, membre = null, { selonLeType = false } = {}) {
  const langue = moteur.modele.app.locale?.language ?? 'fr';
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map((x) => formater(moteur, x, membre, { selonLeType })).join(', ');
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (typeof v === 'number') return new Intl.NumberFormat(langue).format(v);
  if (estObjet(v)) return String(v._display ?? v.name ?? v.id ?? '');
  if (membre?.type === 'enum') return moteur.modele.enums[membre.enum]?.values.find((x) => x.code === v)?.label ?? v;
  if (selonLeType && membre?.kind === 'attribute' && membre.type !== 'date' && membre.type !== 'datetime') return String(v);
  if (lireDate(v) !== null && !(selonLeType && membre?.type === 'datetime')) {
    const [annee, mois, jour] = v.split('-').map(Number);
    return new Intl.DateTimeFormat(langue, { timeZone: 'UTC', dateStyle: 'short' }).format(new Date(Date.UTC(annee, mois - 1, jour)));
  }
  const ms = lireInstant(v, moteur.fuseau);
  if (ms !== null) return new Intl.DateTimeFormat(langue, { timeZone: moteur.fuseau, dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms));
  return String(v);
}

/**
 * Produit une notification : le modèle est rendu avec les valeurs de l'enregistrement (ou de la charge
 * utile) ; extra apporte les valeurs propres au moteur ({{_step}}, {{_since}}…). complement : { chemin, texte }, phrase
 * ajoutée au corps d'un modèle qui ne cite pas ce chemin.
 */
export function notifier(moteur, { to, template, donnees, entity = null, record = null, extra = {}, complement = null }) {
  const modele = moteur.modele.notifications[template];
  if (!modele) throw new Error(`modèle de notification inconnu : ${template}`);
  const refEntite = estObjet(donnees) ? donnees[ENTITE] ?? null : null;
  const rendre = (texte) => (texte ?? '').replace(/\{\{\s*([^{}\s]+)\s*\}\}/g, (_, chemin) => {
    if (Object.hasOwn(extra, chemin)) return formater(moteur, extra[chemin]);
    return formater(moteur, auChemin(donnees, chemin), refEntite ? membreAuChemin(moteur, refEntite, chemin) : null);
  });
  const cite = (texte) => new RegExp(`\\{\\{\\s*${complement.chemin}\\s*\\}\\}`).test(texte ?? '');
  const corps = complement && !cite(modele.subject) && !cite(modele.body) ? [modele.body, complement.texte].filter(Boolean).join(' ') : modele.body;
  return moteur.magasin.inserer('_notifications', {
    id: moteur.magasin.nouvelIdentifiant(),
    to,
    template,
    label: modele.label,
    channels: modele.channels ?? ['inApp'],
    subject: rendre(modele.subject),
    body: rendre(corps),
    entity,
    record: estObjet(record) ? record.id : record,
    screen: modele.screen ?? null,
    at: moteur.instant(),
    read: false,
  });
}

/** Notifications d'un utilisateur, les plus récentes d'abord. */
export function notificationsDe(moteur, session, { unread = false } = {}) {
  return moteur.magasin.tous('_notifications')
    .filter((n) => n.to === session.login && n.channels.includes('inApp') && (!unread || !n.read))
    .sort((a, b) => b._seq - a._seq)
    .map(({ _seq, to, ...n }) => n);
}

/** Notification d'un utilisateur, quel que soit son canal ; celle d'autrui n'existe pas pour lui (404). */
function notificationDe(moteur, session, id) {
  const n = moteur.magasin.lire('_notifications', id);
  if (!n || n.to !== session.login) throw new Probleme(404, 'not-found', 'notification inconnue');
  return n;
}

/** Une notification, telle que la liste la sert ; aussi celle du seul canal email, dont le courriel porte le lien. */
export function lireNotification(moteur, session, id) {
  const { _seq, to, ...n } = notificationDe(moteur, session, id);
  return n;
}

export function marquerLue(moteur, session, id) {
  const n = notificationDe(moteur, session, id);
  if (!n.read) moteur.magasin.remplacer('_notifications', { ...n, read: true });
}

/**
 * Journal d'essai des courriels, dans l'ordre des notifications qui portent le canal email : le message exact, sans
 * aucun envoi (docs/conception-courriels.md, C9). L'adresse vient de la fiche de la personne (auth.user.email), lue
 * au moment de composer ; sans adresse valable, status vaut « no-address » et rien n'est composé.
 */
export function courriels(moteur) {
  const { app } = moteur.modele;
  const attribut = app.auth?.user?.email;
  return moteur.magasin.tous('_notifications').filter((n) => n.channels.includes(CANAL_COURRIEL)).sort((a, b) => a._seq - b._seq).map((n) => {
    const adresse = attribut ? moteur.enregistrementUtilisateur(n.to)?.[attribut] : null;
    const entete = { notification: n.id, to: n.to, template: n.template, at: n.at };
    if (!adresseValable(adresse)) return { ...entete, status: 'no-address', address: null, subject: null, text: null };
    return { ...entete, status: 'composed', address: adresse, ...composerCourriel({ app, adressePublique: ADRESSE_A_L_ESSAI, notification: n }) };
  });
}
