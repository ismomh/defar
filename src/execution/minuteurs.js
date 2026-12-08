// Minuteurs du moteur de référence (docs/execution.md, « Minuteurs » ; docs/conception-primitives.md,
// sections 7.3 et 7.4). Deux parties :
//  - une bibliothèque pure, figée par tests/vecteurs/minuteurs.json : échéances d'une périodicité dans un
//    fuseau (derniereEcheance, prochaineEcheance) et état d'un minuteur (etatInitial, etatApresPassage,
//    etatRecale) ;
//  - le branchement sur le moteur : état dans la table _timers, initialisation, passage (une transaction
//    par minuteur), recalage quand l'horloge d'essai recule.
import { heureLocale, instantLocal } from '../operateurs.js';
import { estVrai } from '../evaluation.js';
import { isoDe } from './commun.js';
import { Probleme } from './probleme.js';
import * as faits from './evenements.js';

const MS_PAR_MINUTE = 60_000;
const MS_PAR_JOUR = 86_400_000;
/** Enregistrements retenus au plus par un minuteur forEach ; au-delà, l'exécution échoue. */
export const MAX_ENREGISTREMENTS_PAR_MINUTEUR = 10_000;

// ---------------------------------------------------------------- échéances (bibliothèque pure)

/** Jours depuis le 1er janvier 1970 d'une date civile (mois de 1 à 12). */
const numeroDeJour = (annee, mois, jour) => Math.floor(Date.UTC(annee, mois - 1, jour) / MS_PAR_JOUR);
/** Date civile { annee, mois, jour, semaine (1 = lundi … 7) } d'un numéro de jour. */
function dateDuJour(n) {
  const d = new Date(n * MS_PAR_JOUR);
  return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, jour: d.getUTCDate(), semaine: ((d.getUTCDay() + 6) % 7) + 1 };
}
const dernierJourDuMois = (annee, mois) => new Date(Date.UTC(annee, mois, 0)).getUTCDate();
/** Minutes depuis minuit d'une heure « HH:MM ». */
const minutesDe = (at) => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));
/** Durée d'un intervalle admis (PT5M … PT12H) en millisecondes, ou null. */
export function dureeDIntervalle(every) {
  const m = /^PT(\d+)([MH])$/.exec(every ?? '');
  return m ? Number(m[1]) * (m[2] === 'H' ? 60 : 1) * MS_PAR_MINUTE : null;
}

/** Instant d'une heure locale (jour n, minutes depuis minuit) dans le fuseau, résolu comme java.time. */
const occurrence = (n, minutes, fuseau) => instantLocal(n * MS_PAR_JOUR + minutes * MS_PAR_MINUTE, fuseau);

/**
 * Échéances d'une périodicité qui encadrent un instant : la liste des occurrences des jours (ou des mois)
 * voisins de la date locale de l'instant, en ordre croissant. Assez large pour contenir la dernière
 * échéance inférieure ou égale à l'instant et la première qui le suit.
 */
function occurrencesAutour(schedule, ms, fuseau) {
  const jour = Math.floor(heureLocale(ms, fuseau) / MS_PAR_JOUR);
  const minutes = minutesDe(schedule.at);
  const liste = [];
  if (schedule.frequency === 'daily') {
    for (let n = jour - 2; n <= jour + 2; n += 1) liste.push(occurrence(n, minutes, fuseau));
  } else if (schedule.frequency === 'weekly') {
    for (let n = jour - 8; n <= jour + 8; n += 1) if (dateDuJour(n).semaine === schedule.day) liste.push(occurrence(n, minutes, fuseau));
  } else if (schedule.frequency === 'monthly') {
    const { annee, mois } = dateDuJour(jour);
    for (let k = -2; k <= 2; k += 1) {
      const a = annee + Math.floor((mois - 1 + k) / 12);
      const m = ((((mois - 1 + k) % 12) + 12) % 12) + 1;
      const j = schedule.day === -1 ? dernierJourDuMois(a, m) : schedule.day;
      liste.push(occurrence(numeroDeJour(a, m, j), minutes, fuseau));
    }
  } else {
    throw new Error(`périodicité inconnue : ${schedule.frequency}`);
  }
  return liste;
}

/**
 * Dernière échéance inférieure ou égale à un instant (millisecondes depuis 1970), dans le fuseau de
 * l'application : daily, weekly, monthly à l'heure locale (une heure qui n'existe pas est décalée de la
 * durée du saut, une heure qui existe deux fois compte à sa première occurrence) ; interval en multiples
 * de l'intervalle depuis le 1er janvier 1970 à 00:00 UTC.
 */
export function derniereEcheance(schedule, ms, fuseau = 'UTC') {
  if (schedule.frequency === 'interval') {
    const p = dureeDIntervalle(schedule.every);
    if (!p) throw new Error(`intervalle inconnu : ${schedule.every}`);
    return Math.floor(ms / p) * p;
  }
  return Math.max(...occurrencesAutour(schedule, ms, fuseau).filter((t) => t <= ms));
}

/** Première échéance strictement postérieure à un instant. */
export function prochaineEcheance(schedule, ms, fuseau = 'UTC') {
  if (schedule.frequency === 'interval') {
    const p = dureeDIntervalle(schedule.every);
    if (!p) throw new Error(`intervalle inconnu : ${schedule.every}`);
    return (Math.floor(ms / p) + 1) * p;
  }
  return Math.min(...occurrencesAutour(schedule, ms, fuseau).filter((t) => t > ms));
}

// ---------------------------------------------------------------- état d'un minuteur (bibliothèque pure)

/**
 * État d'un minuteur : { fingerprint, last, runs } — empreinte de la définition qui l'a produit, dernière
 * échéance traitée (millisecondes), nombre d'exécutions.
 */

/** Initialisation (démarrage, réinitialisation de l'essai) : la dernière échéance passée, sans exécution. */
export function etatInitial(minuteur, ms, fuseau) {
  return { fingerprint: minuteur.fingerprint, last: derniereEcheance(minuteur.schedule, ms, fuseau), runs: 0 };
}

/**
 * Passage d'un minuteur à l'instant ms (section 7.4) : rend { etat, executer }.
 *  - pas d'état : initialisation, sans exécution ;
 *  - empreinte changée (périodicité, événement ou forEach) : réinitialisation sur l'échéance due, sans
 *    exécution ;
 *  - échéance due déjà traitée : rien (le passage ne fait jamais reculer last) ;
 *  - sinon une exécution, qui fusionne les échéances manquées : last := due, runs + 1.
 */
export function etatApresPassage(etat, minuteur, ms, fuseau) {
  if (!etat) return { etat: etatInitial(minuteur, ms, fuseau), executer: false };
  const due = derniereEcheance(minuteur.schedule, ms, fuseau);
  if (etat.fingerprint !== minuteur.fingerprint) return { etat: { ...etat, fingerprint: minuteur.fingerprint, last: due }, executer: false };
  if (due <= etat.last) return { etat, executer: false };
  return { etat: { ...etat, last: due, runs: etat.runs + 1 }, executer: true };
}

/**
 * Horloge d'essai ramenée avant la dernière échéance traitée : last est ramenée à la dernière échéance
 * inférieure ou égale au nouvel instant, sans exécution. Sans effet sinon.
 */
export function etatRecale(etat, minuteur, ms, fuseau) {
  const due = derniereEcheance(minuteur.schedule, ms, fuseau);
  return etat.last > due ? { ...etat, last: due } : etat;
}

// ---------------------------------------------------------------- branchement sur le moteur

const TABLE = '_timers';
const versLigne = (id, etat) => ({ id, fingerprint: etat.fingerprint, last: isoDe(etat.last), runs: etat.runs });
const depuisLigne = (ligne) => (ligne ? { fingerprint: ligne.fingerprint, last: Date.parse(ligne.last), runs: ligne.runs } : null);

/** Initialise l'état des minuteurs qui n'en ont pas (INSERT … ON CONFLICT DO NOTHING), hors du passage. */
export function initialiserMinuteurs(moteur) {
  const ms = moteur.maintenant();
  moteur.magasin.transaction(() => {
    for (const t of moteur.modele.timers ?? []) {
      if (!moteur.magasin.lire(TABLE, t.id)) moteur.magasin.inserer(TABLE, versLigne(t.id, etatInitial(t, ms, moteur.fuseau)));
    }
  });
}

/** Horloge d'essai ramenée en arrière : last ramenée à la dernière échéance inférieure ou égale à l'instant, sans exécution. */
export function recalerMinuteurs(moteur) {
  const ms = moteur.maintenant();
  moteur.magasin.transaction(() => {
    for (const t of moteur.modele.timers ?? []) {
      const ligne = moteur.magasin.lire(TABLE, t.id);
      if (!ligne) continue;
      const etat = depuisLigne(ligne);
      const recale = etatRecale(etat, t, ms, moteur.fuseau);
      if (recale !== etat) moteur.magasin.remplacer(TABLE, versLigne(t.id, recale));
    }
  });
}

/**
 * Exécution d'un minuteur, à l'instant du passage : sans forEach, un événement sans enregistrement ;
 * avec forEach, un événement par enregistrement vivant que retient la règle filter (lu sans droits, au
 * plus MAX_ENREGISTREMENTS_PAR_MINUTEUR), charge utile tirée par les from. Profondeur 0.
 */
function executer(moteur, t) {
  const ev = moteur.modele.events[t.emit];
  if (!ev) throw new Error(`événement inconnu : ${t.emit}`);
  if (!t.forEach) {
    faits.emettre(moteur, t.emit, faits.chargeDepuis(moteur, ev, {}), { record: null, profondeur: 0 });
    return;
  }
  const { entity, filter } = t.forEach;
  const retenus = moteur.magasin.tous(entity)
    .filter((enr) => !enr._deleted && estVrai(moteur.appelerRegle(filter, {}, moteur.vue(entity, enr))));
  if (retenus.length > MAX_ENREGISTREMENTS_PAR_MINUTEUR) {
    throw new Probleme(500, 'trop-d-enregistrements', `le minuteur retient ${retenus.length} enregistrements, plus que les ${MAX_ENREGISTREMENTS_PAR_MINUTEUR} admis`);
  }
  for (const enr of retenus) faits.emettreDepuis(moteur, t.emit, entity, enr, { profondeur: 0 });
}

/**
 * Passage des minuteurs (section 7.4) : chacun dans sa propre transaction. Une exécution en échec est
 * annulée jusqu'à son point de reprise, consignée dans _failures ({ timer, at, code, message }) et
 * consomme quand même l'échéance ; elle n'empêche pas les autres minuteurs. Les événements émis sont
 * livrés ensuite, par l'appelant (moteur.passage).
 */
export function passerMinuteurs(moteur) {
  for (const t of moteur.modele.timers ?? []) {
    moteur.magasin.transaction(() => {
      const ms = moteur.maintenant();
      const avant = depuisLigne(moteur.magasin.lire(TABLE, t.id));
      const { etat, executer: aExecuter } = etatApresPassage(avant, t, ms, moteur.fuseau);
      if (aExecuter) {
        const annuler = moteur.magasin.pointDeReprise();
        try {
          executer(moteur, t);
        } catch (e) {
          annuler();
          moteur.magasin.inserer('_failures', {
            id: moteur.magasin.nouvelIdentifiant(),
            timer: t.id,
            subscription: null,
            event: null,
            eventId: null,
            at: moteur.instant(),
            code: e instanceof Probleme ? e.code : 'internal',
            message: e.message,
            errors: e instanceof Probleme ? e.errors : [],
          });
        }
      }
      if (!avant) moteur.magasin.inserer(TABLE, versLigne(t.id, etat));
      else if (etat !== avant) moteur.magasin.remplacer(TABLE, versLigne(t.id, etat));
    });
  }
}

/** État des minuteurs servi par GET /api/essai/minuteurs : { id, last, next, runs }. */
export function etatDesMinuteurs(moteur) {
  const ms = moteur.maintenant();
  return (moteur.modele.timers ?? []).map((t) => {
    const ligne = moteur.magasin.lire(TABLE, t.id);
    return { id: t.id, last: ligne?.last ?? null, next: isoDe(prochaineEcheance(t.schedule, ms, moteur.fuseau)), runs: ligne?.runs ?? 0 };
  });
}
