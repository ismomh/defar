// Workflow du moteur de référence : transitions, circuits d'approbation et échéances
// (docs/execution.md, « Workflow »). Un circuit s'ouvre quand un enregistrement entre dans l'état de
// départ d'une transition soumise à approbation ; il vit dans la table _approvals.
import { estVrai } from '../evaluation.js';
import { estObjet, vide, sansVide, dureeEnMs, isoDe, ENTITE } from './commun.js';
import { refuser, interdit, invalide, mauvaiseRequete } from './probleme.js';
import * as faits from './evenements.js';
import * as actions from './actions.js';
import * as historique from './historique.js';
import * as journal from './journal.js';
import * as documents from './documents.js';
import * as numerotation from './numerotation.js';
import * as remplacements from './remplacements.js';

const MAX_TRANSITIONS_AUTOMATIQUES = 20;

const approbations = (moteur) => moteur.magasin.tous('_approvals');
const ouvertes = (moteur, id) => approbations(moteur).filter((a) => a.record === id && a.status === 'open');

/**
 * Numéros de tour des circuits ouverts sur un enregistrement (docs/conception-suivi-contrat.md, décision 5) :
 * pour chaque circuit ouvert (run), son rang, à partir de 1, parmi ceux du même circuit (même workflow, même
 * circuit) ouverts sur l'enregistrement, dans l'ordre d'ouverture, clos compris. Calculé, jamais stocké.
 */
export function toursDe(moteur, ref, id) {
  const tours = new Map();
  const compte = new Map();
  for (const a of approbations(moteur)) {
    if (a.entity !== ref || a.record !== id) continue;
    const cle = `${a.workflow}\u0000${a.circuit}`;
    const n = (compte.get(cle) ?? 0) + 1;
    compte.set(cle, n);
    tours.set(a.id, n);
  }
  return tours;
}

/** Échéance d'une étape ouverte (décision 1) : { dueAt, late } si l'étape du modèle déclare un délai, sinon {}. */
function echeanceDe(moteur, def, openedAt) {
  const delai = dureeEnMs(def.timeout);
  if (!delai || !openedAt) return {};
  const due = Date.parse(openedAt) + delai;
  return { dueAt: isoDe(due), late: moteur.maintenant() >= due };
}
/** L'étape figée attend-elle une décision de ce login (sans regarder ses rôles) ? */
const attendLogin = (etape, login) => etape.status === 'pending' && login !== null && login !== undefined && etape.approvers.includes(login);
const definition = (moteur, a) => {
  const { w, t } = moteur.transitions.get(a.entity).get(a.transition);
  return { w, t, circuit: w.approvals[a.circuit] };
};
/**
 * L'étape i du circuit a attend-elle une décision de l'utilisateur de la session, en son nom ? La liste de ses
 * approbateurs est figée à son ouverture (ou complétée par l'escalade) ; quand l'étape ne désigne ses
 * approbateurs que par des rôles de module (approver: { role } et, après escalade, escalateTo: { role }),
 * l'utilisateur doit encore porter l'un d'eux dans la session de la requête : un rôle réservé à une structure
 * (for) qu'il a perdu en changeant de rattachement ne lui laisse plus décider. Une désignation par personne
 * ({ user }) ou par règle ({ rule }) reste acquise, sauf à la personne que le circuit écarte
 * (excludeApprovers ; docs/execution.md, « Approbateur désigné par rôle » et « Personne écartée » ; même
 * règle que MoteurDeWorkflow.attend(session, a, i) de spring-react).
 */
function attendEnPropre(moteur, session, a, i) {
  const etape = a.steps[i];
  if (!session || session.systeme || !attendLogin(etape, session.login ?? null)) return false;
  const { circuit } = definition(moteur, a);
  // Personne écartée (excludeApprovers), relue à chaque décision : le champ a pu changer depuis l'ouverture de l'étape.
  if (circuit.excludeApprovers && exclus(moteur, circuit, moteur.vue(a.entity, moteur.magasin.lire(a.entity, a.record))).has(session.login)) return false;
  const def = circuit.steps[i];
  const sources = etape.escalated ? [def.approver, def.escalateTo] : [def.approver];
  let autreDesignation = false;
  let enr;
  for (const source of sources) {
    if (!source) continue;
    if (typeof source.role === 'string') {
      if (!moteur.rolesPourDecider(session).includes(source.role)) continue;
      // Entité cloisonnée (décision 9c) : la portée du rôle doit encore couvrir l'enregistrement.
      enr ??= moteur.magasin.lire(a.entity, a.record);
      if (moteur.couvre(session, source.role, a.entity, enr)) return true;
    } else autreDesignation = true;
  }
  return autreDesignation;
}
/**
 * L'utilisateur de la session peut-il décider l'étape i à la place de absent, un de ses approbateurs, qu'il remplace
 * aujourd'hui (docs/conception-remplacements.md, D3, D4 et D8) ? Le circuit doit l'admettre (delegation), et le
 * remplaçant porter le rôle exigé, sa portée couvrant l'enregistrement. L'auteur et les personnes écartées le restent.
 * La personne absente doit pouvoir décider elle-même : un remplacement ne donne jamais plus que ce qu'elle avait, et
 * il n'y a pas de chaîne (D7).
 */
function peutRemplacer(moteur, session, a, i, absent) {
  const { w, circuit } = definition(moteur, a);
  const moi = session.login;
  if (!circuit.delegation || absent === moi || !remplacements.remplacantsDe(moteur, absent, w.module).includes(moi)) return false;
  if (ecarte(circuit, a, moi)) return false;
  const enr = moteur.magasin.lire(a.entity, a.record);
  if (circuit.excludeApprovers && exclus(moteur, circuit, moteur.vue(a.entity, enr)).has(moi)) return false;
  const { role } = circuit.delegation;
  if (role && !(moteur.rolesPourDecider(session).includes(role) && moteur.couvre(session, role, a.entity, enr))) return false;
  return moteur.annuaire.has(absent) && attendEnPropre(moteur, moteur.session(absent), a, i);
}

/**
 * À quel titre l'utilisateur de la session est-il attendu à l'étape i du circuit a ? { pour: null } en son nom,
 * { pour: login } en remplacement de cette personne, null s'il ne l'est pas. Son nom propre l'emporte. Une seule
 * décision par tour pour qui remplace (D9) : { bloque: "remplacement" } s'il a déjà décidé une étape en remplacement,
 * { bloque: "nom" } s'il a déjà décidé en son nom et n'est attendu ici qu'en remplacement.
 */
function titre(moteur, session, a, i) {
  if (!session || session.systeme || !session.login || a.steps[i].status !== 'pending') return null;
  const siennes = a.steps.filter((s) => s.by === session.login);
  const aRemplace = siennes.some((s) => s.onBehalfOf);
  if (attendEnPropre(moteur, session, a, i)) return aRemplace ? { bloque: 'remplacement' } : { pour: null };
  if (!definition(moteur, a).circuit.delegation) return null;
  const absent = a.steps[i].approvers.find((login) => peutRemplacer(moteur, session, a, i, login));
  if (absent === undefined) return null;
  if (siennes.length) return { bloque: aRemplace ? 'remplacement' : 'nom' };
  return { pour: absent };
}

/** L'étape i du circuit a attend-elle une décision de l'utilisateur de la session, en son nom ou en remplacement ? */
function attend(moteur, session, a, i) {
  const x = titre(moteur, session, a, i);
  return x !== null && !x.bloque;
}

/**
 * Étapes que décide un geste de l'utilisateur (accord ou refus), et à quel titre : Map(rang → login remplacé, ou null).
 * En séquence, une seule étape est en cours ; en parallèle, une décision en son nom vaut pour toutes ses étapes, une
 * décision en remplacement pour une seule (D9).
 */
function etapesDecidees(moteur, session, a) {
  const titres = a.steps.map((s, i) => [i, titre(moteur, session, a, i)]).filter(([, x]) => x && !x.bloque);
  const enPropre = titres.filter(([, x]) => x.pour === null);
  const parallele = definition(moteur, a).circuit.mode === 'parallel';
  const retenues = enPropre.length ? (parallele ? enPropre : enPropre.slice(0, 1)) : titres.slice(0, 1);
  return new Map(retenues.map(([i, x]) => [i, x.pour]));
}

/** Personnes que l'utilisateur remplace dans la décision qu'il prend (la première, s'il en remplace), ou null. */
const remplaceDans = (decidees) => [...decidees.values()].find((pour) => pour !== null) ?? null;

/**
 * Rôles exercés dans une décision (docs/conception-journal-probant.md, J7) : Map(rang → rôles qui désignent qui décide,
 * ou la personne qu'il remplace, à cette étape), à lire avant toute écriture. Une liste vide : la personne est désignée
 * par son nom ou par une règle.
 */
function rolesDesDecisions(moteur, session, a, decidees) {
  const { circuit } = definition(moteur, a);
  const enr = moteur.magasin.lire(a.entity, a.record);
  return new Map([...decidees].map(([i, pour]) => {
    const def = circuit.steps[i];
    const decideur = pour ? moteur.session(pour) : session;
    const roles = (a.steps[i].escalated ? [def.approver, def.escalateTo] : [def.approver]).map((source) => source?.role)
      .filter((role) => typeof role === 'string' && moteur.rolesPourDecider(decideur).includes(role) && moteur.couvre(decideur, role, a.entity, enr));
    return [i, roles];
  }));
}

/** Pourquoi l'utilisateur, attendu à une étape, ne peut plus décider dans ce tour (D9) ; null sinon. */
function messageDuCumul(moteur, session, a) {
  const bloque = a.steps.map((s, i) => titre(moteur, session, a, i)?.bloque).find(Boolean);
  if (!bloque) return null;
  return bloque === 'remplacement'
    ? 'Vous avez déjà décidé une étape de cette demande en remplacement'
    : 'Vous avez déjà décidé une étape de cette demande : vous ne pouvez plus en décider une autre en remplacement';
}

/** Une étape du circuit attend-elle une décision de l'utilisateur de la session ? */
const attendUneEtape = (moteur, session, a) => a.steps.some((s, i) => attend(moteur, session, a, i));

/**
 * Identifiants des enregistrements qui attendent une décision de l'utilisateur : ceux dont il est approbateur désigné, et
 * ceux qu'il peut décider en remplacement ; moins ceux où il ne peut plus décider dans ce tour (D9).
 */
function enAttenteDe(moteur, session) {
  const login = session.login ?? null;
  const attendu = (a) => a.steps.some((s, i) => {
    if (!attendLogin(s, login)) return attend(moteur, session, a, i);
    return !a.steps.some((x) => x.by === login && x.onBehalfOf);
  });
  return [...new Set(approbations(moteur).filter((a) => a.status === 'open' && attendu(a)).map((a) => a.record))];
}

/** Parties à implémenter que le moteur de workflow fournit lui-même. */
export const ILOTS_INTEGRES = new Map([
  // Règle de filtre : les instances pour lesquelles une décision de l'utilisateur connecté est attendue.
  ['business-lifecycle:rules.awaitingDecision', ({ moteur, session }) => ({ in: [{ var: 'id' }, enAttenteDe(moteur, session)] })],
]);

// ---------------------------------------------------------------- lecture

/** L'enregistrement est-il dans un état où il se modifie et se supprime ? (toujours, sans workflow) */
export function modifiable(moteur, ref, enr) {
  return (moteur.workflowsDe.get(ref) ?? []).every((w) => w.editableStates.includes(enr[w.stateField]));
}

/**
 * L'utilisateur est-il, ou a-t-il été, approbateur désigné d'un circuit de cet enregistrement ? Le
 * circuit doit porter sur cette entité : la règle ne dépend pas de l'unicité des identifiants entre entités.
 * Un remplaçant lit la demande tant qu'une étape l'attend, puis celles qu'il a décidées (D10).
 */
export function estApprobateur(moteur, session, ref, id) {
  if (session.systeme || !session.login) return false;
  return approbations(moteur).some((a) => a.entity === ref && a.record === id
    && a.steps.some((s, i) => s.approvers.includes(session.login) || s.by === session.login || (a.status === 'open' && attend(moteur, session, a, i))));
}

/** Identifiants de connexion dont une décision est attendue sur l'enregistrement. */
export function attendus(moteur, id) {
  return [...new Set(ouvertes(moteur, id).flatMap((a) => a.steps.filter((s) => s.status === 'pending').flatMap((s) => s.approvers)))].sort();
}

/**
 * Circuits ouverts sur l'enregistrement, tels qu'une explication des droits les lit (src/studio/explication.js) :
 * [{ transition (celle que le circuit autorise), onReject, label, etapes en attente : [{ label, approvers }],
 * attend : une étape attend la décision de l'utilisateur de la session }].
 */
export function circuitsOuverts(moteur, session, id) {
  return ouvertes(moteur, id).map((a) => {
    const { circuit } = definition(moteur, a);
    return {
      transition: a.transition,
      onReject: circuit.onReject ?? null,
      label: circuit.label,
      etapes: a.steps.filter((s) => s.status === 'pending').map((s) => ({ label: s.label, approvers: [...s.approvers] })),
      attend: attendUneEtape(moteur, session, a),
    };
  });
}

/** Règle nommée qui sert de garde ({ "rule": "nom" }), ou null. */
function regleNommee(moteur, expr) {
  if (!estObjet(expr) || Object.keys(expr).length !== 1 || expr.rule === undefined) return null;
  const ref = Array.isArray(expr.rule) ? expr.rule[0] : expr.rule;
  const def = typeof ref === 'string' ? moteur.modele.rules[ref] : null;
  return def ? { ref, def } : null;
}

/** Refus de la garde d'une transition ({ message, errors }), ou null si elle est satisfaite. */
function garde(moteur, session, ref, enr, t) {
  if (t.when === undefined) return null;
  if (estVrai(moteur.evaluer(t.when, moteur.vue(ref, enr, session), session))) return null;
  const regle = regleNommee(moteur, t.when);
  const message = regle?.def.message ?? (regle?.def.label ? `« ${t.label} » n'est pas possible. Condition à remplir : ${regle.def.label}` : `les conditions de « ${t.label} » ne sont pas réunies`);
  return { message, errors: regle ? [{ path: '', code: 'rule', rule: regle.ref, message }] : [] };
}

/**
 * L'utilisateur a-t-il le droit de déclencher la transition ?
 *  - transition soumise à approbation : les approbateurs de l'étape en cours, eux seuls ;
 *  - transition de refus d'un circuit ouvert : aussi les approbateurs de l'étape en cours ;
 *  - transition avec rôles : un de ces rôles, s'il donne à l'utilisateur accès à cet enregistrement ;
 *  - sinon : le droit de modifier l'enregistrement.
 * Une transition system (réservée au système) n'est permise à aucun utilisateur.
 */
function autorise(moteur, session, enr, w, t, acces) {
  if (session.systeme) return true;
  if (t.system) return false; // transition réservée au système : refusée à tout utilisateur
  const enCours = ouvertes(moteur, enr.id);
  if (t.approval) return enCours.some((a) => a.transition === t.id && attendUneEtape(moteur, session, a));
  if (enCours.some((a) => w.approvals[a.circuit]?.onReject === t.id && attendUneEtape(moteur, session, a))) return true;
  if (t.roles.length) return acces.roles.some((r) => t.roles.includes(r.role));
  return acces.update;
}

/**
 * Rôles au titre desquels l'utilisateur déclenche une transition permise (docs/conception-journal-probant.md, J7) : le
 * premier titre qu'autorise reconnaît, dans le même ordre. Une transition soumise à approbation tient les siens de la
 * décision qui l'achève (approuver).
 */
function rolesExerces(moteur, session, enr, w, t, acces) {
  if (session.systeme || t.approval) return [];
  const refuse = ouvertes(moteur, enr.id).filter((a) => w.approvals[a.circuit]?.onReject === t.id && attendUneEtape(moteur, session, a));
  if (refuse.length) return refuse.flatMap((a) => [...rolesDesDecisions(moteur, session, a, etapesDecidees(moteur, session, a)).values()].flat());
  return acces.roles.filter((r) => (t.roles.length ? t.roles.includes(r.role) : r.droits.update)).map((r) => r.role);
}

const majuscule = (texte) => (texte ? texte[0].toUpperCase() + texte.slice(1) : texte);

/** Libellé de l'état de l'enregistrement dans le workflow (le code, faute de libellé). */
function libelleEtat(moteur, ref, enr, w) {
  const e = moteur.modele.entities[ref];
  return moteur.modele.enums[e.members[w.stateField]?.enum]?.values.find((x) => x.code === enr[w.stateField])?.label ?? enr[w.stateField];
}

/**
 * Motif pour lequel l'utilisateur ne peut pas déclencher la transition maintenant ({ code, message,
 * rule? }), ou null s'il le peut. Les contrôles suivent l'ordre de declencher ; la garde n'est évaluée
 * que pour qui a le droit de déclencher, et un motif ne dit rien que l'utilisateur ne puisse déjà lire
 * (docs/contrat-api.md, « Enregistrement ») :
 *  - state : l'état n'est pas un état de départ (son libellé, si l'utilisateur lit l'attribut d'état) ;
 *  - approval : transition soumise à approbation, circuit ouvert, l'utilisateur n'est pas attendu ;
 *  - forbidden : l'utilisateur n'a pas le droit de la déclencher ;
 *  - condition : la garde est fausse (message et règle, comme dans le refus 409).
 */
function indisponibilite(moteur, session, ref, enr, w, t, acces) {
  if (!t.from.includes(enr[w.stateField])) {
    const lisible = session.systeme || acces.niveau(w.stateField) !== 'none';
    return { code: 'state', message: lisible ? `Impossible dans l'état « ${libelleEtat(moteur, ref, enr, w)} »` : 'Impossible dans l\'état actuel' };
  }
  if (!autorise(moteur, session, enr, w, t, acces)) {
    const circuit = t.approval ? ouvertes(moteur, enr.id).find((a) => a.transition === t.id) : null;
    if (circuit) {
      const cumul = messageDuCumul(moteur, session, circuit);
      if (cumul) return { code: 'approval', message: cumul };
      const etapes = circuit.steps.filter((s) => s.status === 'pending').map((s) => `« ${s.label} »`);
      return { code: 'approval', message: etapes.length ? `En attente d'approbation : ${etapes.join(', ')}` : 'En attente d\'approbation' };
    }
    return { code: 'forbidden', message: `Vous ne pouvez pas déclencher « ${t.label} »` };
  }
  const refus = garde(moteur, session, ref, enr, t);
  if (refus) return sansVide({ code: 'condition', message: majuscule(refus.message), rule: refus.errors[0]?.rule });
  return null;
}

/**
 * Transitions de l'enregistrement pour l'utilisateur : celles qu'il peut déclencher maintenant
 * (transitions) et, pour chacune des autres, le motif (unavailable).
 */
export function transitionsPermises(moteur, session, ref, enr, acces = moteur.acces(session, ref, enr)) {
  const transitions = [];
  const unavailable = {};
  for (const w of moteur.workflowsDe.get(ref) ?? []) {
    for (const t of w.transitions) {
      if (t.system && !session.systeme) continue; // absente de _allowed : ni permise, ni motif
      const motif = indisponibilite(moteur, session, ref, enr, w, t, acces);
      if (motif === null) transitions.push(t.id);
      else unavailable[t.id] ??= motif;
    }
  }
  return { transitions, unavailable };
}

/**
 * Permissions d'un enregistrement neuf, à l'état initial (_allowed de GET …/defaults) : transitions qui
 * partent de l'état initial de leur workflow, sans approbation (un circuit ne s'ouvre que sur un
 * enregistrement qui existe), que les rôles de l'utilisateur permettent (un des rôles de la transition
 * parmi ceux qu'il a sur l'entité, ou à défaut le droit de modifier l'entité). Les gardes ne sont pas
 * évaluées. Pour chacune des autres, dans l'ordre des workflows : state ou forbidden.
 */
export function transitionsALaCreation(moteur, session, ref) {
  const transitions = [];
  const unavailable = {};
  const roles = moteur.rolesSur(session, ref);
  const lisible = session.systeme || ((w) => moteur.niveauEntite(session, ref, w.stateField) !== 'none');
  for (const w of moteur.workflowsDe.get(ref) ?? []) {
    for (const t of w.transitions) {
      if (t.system && !session.systeme) continue; // réservée au système : absente de _allowed
      if (!t.from.includes(w.initial)) {
        const libelle = moteur.modele.enums[moteur.modele.entities[ref].members[w.stateField]?.enum]?.values.find((x) => x.code === w.initial)?.label ?? w.initial;
        unavailable[t.id] ??= { code: 'state', message: lisible === true || lisible(w) ? `Impossible dans l'état « ${libelle} »` : 'Impossible dans l\'état actuel' };
        continue;
      }
      const permise = session.systeme || (!t.approval && (t.roles.length ? roles.some((r) => t.roles.includes(r.role)) : roles.some((r) => r.droits.update)));
      if (permise) transitions.push(t.id);
      else unavailable[t.id] ??= { code: 'forbidden', message: `Vous ne pouvez pas déclencher « ${t.label} »` };
    }
  }
  return { transitions, unavailable };
}

/** Transitions que l'utilisateur peut déclencher maintenant sur l'enregistrement. */
export function transitionsPossibles(moteur, session, ref, enr, acces = moteur.acces(session, ref, enr)) {
  return transitionsPermises(moteur, session, ref, enr, acces).transitions;
}

/** Remplaçants qui peuvent décider l'étape i à la place de l'approbateur absent aujourd'hui, avec la session de chacun. */
function remplacantsPossibles(moteur, a, i, absent) {
  const { w, circuit } = definition(moteur, a);
  if (!circuit.delegation) return [];
  return remplacements.remplacantsDe(moteur, absent, w.module).filter((login) => {
    if (!moteur.annuaire.has(login)) return false;
    const session = moteur.session(login);
    return Boolean(titre(moteur, session, a, i)?.pour) && peutRemplacer(moteur, session, a, i, absent);
  });
}

/** replacedBy d'un approbateur attendu : à qui s'adresser en son absence ; ni dates, ni modules (D11). */
function remplacePar(moteur, a, i, absent) {
  const logins = remplacantsPossibles(moteur, a, i, absent);
  return logins.length ? { replacedBy: logins.map((login) => ({ login, label: moteur.nomDe(login) })) } : {};
}

/** Circuit d'approbation en cours sur l'enregistrement, tel que le voit l'utilisateur (_approval), ou null. */
export function approbationEnCours(moteur, session, ref, enr) {
  const a = ouvertes(moteur, enr.id)[0];
  if (!a) return null;
  const { t, circuit } = definition(moteur, a);
  // Une étape à venir que l'enregistrement, tel qu'il est, ferait passer : elle le saura à son tour (ouvrir).
  const inutile = (s, i) => s.status === 'waiting' && circuit.steps[i]?.when !== undefined && !estVrai(moteur.evaluer(circuit.steps[i].when, moteur.vue(ref, enr)));
  return {
    transition: a.transition,
    transitionLabel: t.label,
    circuit: a.circuit,
    label: circuit.label,
    // Tour (docs/conception-suivi-contrat.md, décisions 4 et 5) : run est celui des entrées de l'historique.
    run: a.id,
    round: toursDe(moteur, a.entity, a.record).get(a.id),
    since: a.openedAt,
    steps: a.steps.map((s, i) => sansVide({
      label: s.label,
      status: s.status,
      expected: inutile(s, i) ? false : undefined,
      by: s.by ? { login: s.by, label: moteur.nomDe(s.by) } : undefined,
      onBehalfOf: s.onBehalfOf ? { login: s.onBehalfOf, label: moteur.nomDe(s.onBehalfOf) } : undefined,
      at: s.at ?? undefined,
      since: s.status === 'pending' ? s.openedAt : undefined,
      ...(s.status === 'pending' ? echeanceDe(moteur, circuit.steps[i], s.openedAt) : {}),
      approvers: s.status === 'pending' ? s.approvers.map((login) => ({ login, label: moteur.nomDe(login), ...remplacePar(moteur, a, i, login) })) : undefined,
    })),
    canDecide: !session.systeme && attendUneEtape(moteur, session, a),
    // Circuit ouvert par une reprise de données avec un auteur d'origine déclaré par le fichier, écarté des approbateurs.
    ...(a.declaredAuthor ? { declaredAuthor: { login: a.declaredAuthor, label: moteur.nomDe(a.declaredAuthor) } } : {}),
  };
}

/**
 * Rang d'un écran pour ouvrir un enregistrement (docs/execution.md, « Écran d'un enregistrement ») :
 * form et detail 0, masterDetail 1, wizard 2, list 3, tous les autres (dashboard, calendar) 4.
 */
export const rangEcran = (s) => ({ form: 0, detail: 0, masterDetail: 1, wizard: 2, list: 3 }[s.template] ?? 4);

/**
 * Écran qui montre un enregistrement de l'entité, parmi ceux auxquels l'utilisateur a accès (le premier
 * selon rangEcran, à rang égal dans l'ordre du modèle) ; null sinon.
 */
function ecranDe(moteur, session, ref) {
  const acces = moteur.fonctionnalitesDe(session);
  const candidats = Object.entries(moteur.modele.screens).filter(([, s]) => s.entity === ref && acces.has(s.feature));
  candidats.sort(([, a], [, b]) => rangEcran(a) - rangEcran(b));
  return candidats[0]?.[0] ?? null;
}

/** Étapes d'approbation qui attendent une décision de l'utilisateur (GET /api/tasks), les plus anciennes d'abord. */
export function taches(moteur, session) {
  const liste = [];
  for (const a of approbations(moteur)) {
    if (a.status !== 'open') continue;
    const enr = moteur.magasin.lire(a.entity, a.record);
    if (!enr || enr._deleted) continue;
    const { t, circuit } = definition(moteur, a);
    a.steps.forEach((s, i) => {
      const vient = titre(moteur, session, a, i);
      if (!vient || vient.bloque) return;
      const { dueAt, late = false } = echeanceDe(moteur, circuit.steps[i], s.openedAt);
      liste.push(sansVide({
        id: `${a.id}.${i}`,
        entity: a.entity,
        record: { id: enr.id, _display: moteur.affichage(a.entity, enr) },
        transition: a.transition,
        transitionLabel: t.label,
        reject: circuit.onReject ?? null,
        step: s.label,
        onBehalfOf: vient.pour ? { login: vient.pour, label: moteur.nomDe(vient.pour) } : undefined,
        since: s.openedAt,
        dueAt,
        late,
        screen: ecranDe(moteur, session, a.entity),
      }));
    });
  }
  return liste.sort((x, y) => (x.since < y.since ? -1 : Number(x.since > y.since)));
}

/**
 * Structure de chaque tâche d'une page (docs/conception-structure-des-taches.md), quand la session la lit ; ajoutée
 * après la pagination, pour ne lire que les enregistrements servis.
 */
export function avecStructures(moteur, session, page) {
  const items = page.items.map((t) => sansVide({ ...t, structure: moteur.structureLisible(session, t.entity, moteur.magasin.lire(t.entity, t.record.id)) }));
  return { ...page, items };
}

// ---------------------------------------------------------------- circuits d'approbation

/** Identifiants de connexion désignés par un approbateur : rôle du module, personne nommée ou règle approver. */
function resoudreApprobateurs(moteur, approbateur, vue) {
  if (!approbateur) return [];
  // Réduits aux porteurs dont la portée couvre l'enregistrement du circuit (décision 9c).
  if (approbateur.role) return moteur.membresDuRole(approbateur.role, { ref: vue?.[ENTITE], enr: vue });
  if (approbateur.user) return [approbateur.user];
  const params = Object.fromEntries(Object.entries(approbateur.with ?? {}).map(([nom, v]) => [nom, typeof v === 'string' ? v : moteur.evaluer(v, vue)]));
  const designes = moteur.appelerRegle(approbateur.rule, params, vue);
  return [...new Set([].concat(designes ?? []).map((v) => moteur.loginDe(v)).filter(Boolean))].sort();
}

/**
 * Personnes écartées des approbateurs d'un circuit (séparation des tâches) : l'auteur de la demande (openedBy) et,
 * pour un circuit ouvert par une reprise de données, l'auteur d'origine déclaré par le fichier (declaredAuthor ;
 * docs/conception-reprise.md, section 0.2, décision 6). Aucune avec allowSelfApproval.
 */
const ecarte = (circuit, a, login) => !circuit.allowSelfApproval && Boolean(login) && (login === a.openedBy || login === a.declaredAuthor);

/**
 * Personnes que désignent les relations excludeApprovers du circuit sur l'enregistrement (le bénéficiaire d'une demande
 * faite pour lui ; docs/conception-exclusion-approbateurs.md), par identifiant de connexion. allowSelfApproval ne les
 * rétablit pas ; un champ vide n'écarte personne.
 */
const exclus = (moteur, circuit, vue) => new Set((circuit.excludeApprovers ?? []).map((nom) => moteur.loginDe(vue?.[nom])).filter(Boolean));

/**
 * Approbateurs désignés (approver ou escalateTo), moins l'auteur de la demande (sauf allowSelfApproval) et les personnes
 * écartées par le circuit : { logins, videParExclusion } ; videParExclusion : il n'en reste aucun, et l'une des
 * personnes désignées est écartée par excludeApprovers (fût-elle aussi l'auteur : l'option l'emporte).
 */
function designer(moteur, circuit, approbateur, a, vue) {
  const designes = resoudreApprobateurs(moteur, approbateur, vue);
  const ecartes = exclus(moteur, circuit, vue);
  const logins = designes.filter((login) => !ecarte(circuit, a, login) && !ecartes.has(login));
  return { logins, videParExclusion: !logins.length && designes.some((login) => ecartes.has(login)) };
}
const approbateursDe = (moteur, circuit, etape, a, vue) => designer(moteur, circuit, etape.approver, a, vue).logins;

/**
 * Reprise de données (docs/conception-reprise.md, section 0.2, décision 6) : les circuits que l'ouverture d'une
 * reprise ouvrirait sur l'enregistrement enr peuvent-ils s'ouvrir sans passage automatique ? Rend null, ou le code du
 * refus de la ligne : circuit-franchi (une étape ouverte d'emblée se passerait, sa condition when étant fausse) ou
 * circuit-sans-approbateur (une étape ouverte d'emblée n'aurait aucun approbateur, quel que soit onNoApprover).
 * Étapes ouvertes d'emblée : la première d'un circuit séquentiel, toutes d'un circuit parallèle.
 */
export function previsionDesCircuits(moteur, ref, enr, { openedBy = null, declaredAuthor = null } = {}) {
  const vue = moteur.vue(ref, enr);
  for (const w of moteur.workflowsDe.get(ref) ?? []) {
    for (const t of w.transitions) {
      if (!t.approval || !t.from.includes(enr[w.stateField])) continue;
      const circuit = w.approvals[t.approval];
      const a = { openedBy, declaredAuthor };
      const ouvertes = circuit.mode === 'parallel' ? circuit.steps : circuit.steps.slice(0, 1);
      for (const def of ouvertes) {
        if (def.when !== undefined && !estVrai(moteur.evaluer(def.when, vue))) return 'circuit-franchi';
        if (!approbateursDe(moteur, circuit, def, a, vue).length) return 'circuit-sans-approbateur';
      }
    }
  }
  return null;
}

/**
 * Demande une décision aux approbateurs donnés d'une étape, puis à ceux qui les remplacent aujourd'hui (D12) : même
 * modèle, une seule fois par personne, avec {{_onBehalfOf}} ; un modèle qui ne le cite pas est complété d'une phrase.
 */
function demander(moteur, a, etape, enr, logins, modele = 'approval-requested') {
  const e = moteur.modele.entities[a.entity];
  const envoyer = (to, pour) => faits.notifier(moteur, {
    to,
    template: modele,
    donnees: moteur.vue(a.entity, enr),
    entity: a.entity,
    record: enr,
    extra: { _step: etape.label, _entity: e.label.singular, _since: etape.openedAt, _onBehalfOf: pour ? moteur.nomDe(pour) : null },
    complement: pour ? { chemin: '_onBehalfOf', texte: 'En remplacement de {{_onBehalfOf}}.' } : null,
  });
  for (const login of logins) envoyer(login, null);
  const i = a.steps.indexOf(etape);
  const prevenus = new Set();
  for (const absent of logins) {
    for (const login of remplacantsPossibles(moteur, a, i, absent)) {
      if (prevenus.has(login)) continue;
      prevenus.add(login);
      envoyer(login, absent);
    }
  }
}

/**
 * Ouvre les circuits des transitions soumises à approbation qui partent de l'état de l'enregistrement.
 * session : l'utilisateur dont l'action a fait entrer l'enregistrement dans cet état (l'auteur de la
 * demande, écarté des approbateurs) ; le système ou un chargement de données n'écartent personne.
 */
export function ouvrirCircuits(moteur, ref, id, session, { chargement = false, profondeur = 0, auteur = undefined, reprise = null } = {}) {
  for (const w of moteur.workflowsDe.get(ref) ?? []) {
    for (const t of w.transitions) {
      const enr = moteur.magasin.lire(ref, id);
      if (!enr || enr._deleted) return;
      if (!t.approval || !t.from.includes(enr[w.stateField])) continue;
      if (ouvertes(moteur, id).some((a) => a.transition === t.id)) continue;
      const circuit = w.approvals[t.approval];
      const a = moteur.magasin.inserer('_approvals', {
        id: moteur.magasin.nouvelIdentifiant(),
        entity: ref,
        record: id,
        workflow: w.id,
        transition: t.id,
        circuit: circuit.id,
        status: 'open',
        openedBy: auteur !== undefined ? auteur : session.systeme ? null : session.login,
        // Circuit ouvert par une reprise (reprise : { declaredAuthor }) : l'auteur d'origine déclaré par le fichier,
        // écarté des approbateurs ; l'ouvreur reste l'opérateur (décision 6).
        ...(reprise ? { declaredAuthor: reprise.declaredAuthor ?? null, source: 'import' } : {}),
        openedAt: moteur.instant(),
        closedBy: null,
        closedAt: null,
        steps: circuit.steps.map((s) => ({ label: s.label, status: 'waiting', approvers: [], openedAt: null, by: null, at: null, reminders: 0, escalated: false })),
      });
      avancer(moteur, a.id, session, { silencieux: chargement, profondeur });
    }
  }
}

/**
 * Fait avancer un circuit : ouvre l'étape suivante (ou toutes, en parallèle), passe celles qui ne
 * s'appliquent pas, et franchit la transition quand le circuit est complet.
 */
function avancer(moteur, idApprobation, session, { silencieux = false, profondeur = 0, pour = null, roles = [] } = {}) {
  const a = structuredClone(moteur.magasin.lire('_approvals', idApprobation));
  const { w, t, circuit } = definition(moteur, a);
  const enr = moteur.magasin.lire(a.entity, a.record);
  const vue = moteur.vue(a.entity, enr);
  const nouvelles = [];
  const ouvrir = (i) => {
    const def = circuit.steps[i];
    const etape = a.steps[i];
    // Une étape passée à son ouverture l'est à l'instant où elle est devenue attendue (historique : openedAt).
    const passer = () => { etape.status = 'skipped'; historique.etape(moteur, session, a, i, 'skipped', { openedAt: moteur.instant() }); };
    if (def.when !== undefined && !estVrai(moteur.evaluer(def.when, vue))) { passer(); return; }
    const { logins, videParExclusion } = designer(moteur, circuit, def.approver, a, vue);
    // Une étape vidée par excludeApprovers attend un autre approbateur : la passer ferait valider sans accord (décision 5).
    if (!logins.length && circuit.onNoApprover === 'skip' && !videParExclusion) { passer(); return; }
    Object.assign(etape, { status: 'pending', approvers: logins, openedAt: moteur.instant() });
    nouvelles.push(etape);
  };
  let complet;
  if (circuit.mode === 'parallel') {
    a.steps.forEach((s, i) => { if (s.status === 'waiting') ouvrir(i); });
    const enAttente = a.steps.filter((s) => s.status === 'pending');
    const unAccord = a.steps.some((s) => s.status === 'approved');
    complet = circuit.quorum === 'any' ? unAccord || enAttente.length === 0 : enAttente.length === 0;
    if (complet) {
      for (const s of enAttente) {
        s.status = 'skipped';
        historique.etape(moteur, session, a, a.steps.indexOf(s), 'skipped', { openedAt: s.openedAt });
      }
    }
  } else {
    while (!a.steps.some((s) => s.status === 'pending')) {
      const i = a.steps.findIndex((s) => s.status === 'waiting');
      if (i === -1) break;
      ouvrir(i);
    }
    complet = a.steps.every((s) => s.status === 'approved' || s.status === 'skipped');
  }
  moteur.magasin.remplacer('_approvals', a);
  if (complet) {
    franchir(moteur, session, a.entity, enr, w, t, {}, { parApprobation: true, profondeur: profondeur + 1, auteur: a.openedBy, pour, roles });
  } else if (!silencieux) {
    for (const etape of nouvelles) demander(moteur, a, etape, enr, etape.approvers);
  }
}

/** Accord d'un approbateur : son étape est approuvée, puis le circuit avance. */
function approuver(moteur, session, ref, enr, w, t, valeurs) {
  const a = structuredClone(ouvertes(moteur, enr.id).find((x) => x.transition === t.id));
  const decidees = etapesDecidees(moteur, session, a);
  const roles = rolesDesDecisions(moteur, session, a, decidees);
  for (const [i, pour] of decidees) {
    Object.assign(a.steps[i], { status: 'approved', by: session.login, ...(pour ? { onBehalfOf: pour } : {}), at: moteur.instant() });
  }
  moteur.magasin.remplacer('_approvals', a);
  let courant = enr;
  if (Object.keys(valeurs).length) {
    courant = { ...enr, ...valeurs, _version: enr._version + 1 };
    moteur.auditer(courant, session, false);
    moteur.magasin.remplacer(ref, courant);
    const erreurs = moteur.valider(ref, enr, courant, session);
    if (erreurs.length) invalide(erreurs);
    journal.modification(moteur, ref, enr, courant, session, { transition: { id: t.id, label: t.label }, pour: remplaceDans(decidees), roles: [...roles.values()].flat() });
    actions.pendant(moteur, enr.id, null, () => faits.cycleDeVie(moteur, ref, 'updated', enr, courant, session));
  }
  // Historique : chaque étape approuvée, avec les valeurs de l'accord (attributs exigés, lus sur l'enregistrement).
  for (const [i, pour] of decidees) historique.etape(moteur, session, a, i, 'approved', { openedAt: a.steps[i].openedAt, pour, roles: roles.get(i) });
  avancer(moteur, a.id, session, { pour: remplaceDans(decidees), roles: [...roles.values()].flat() });
}

/**
 * Ferme les circuits ouverts d'un enregistrement (suppression, sortie de l'état). suppression : la session de
 * celui qui supprime l'enregistrement ; l'historique dit alors closedBy « deleted », à son nom, avec les rôles qui le
 * lui permettent (roles).
 */
export function fermerCircuits(moteur, ref, id, statut, { transition = null, session = moteur.SYSTEME, suppression = null, roles = [] } = {}) {
  for (const a of ouvertes(moteur, id)) {
    const { circuit } = definition(moteur, a);
    // Franchie : approuvé ; refusée par la transition de refus du circuit : rejeté ; sinon : annulé.
    const issue = statut ?? (a.transition === transition ? 'approved' : circuit.onReject === transition ? 'rejected' : 'cancelled');
    const login = session.systeme ? null : session.login;
    const maintenant = moteur.instant();
    const decisions = []; // étapes passées ou rejetées à la clôture, pour l'historique
    const refusees = issue === 'rejected' ? etapesDecidees(moteur, session, a) : new Map();
    const rolesDesRefus = rolesDesDecisions(moteur, session, a, refusees);
    moteur.magasin.remplacer('_approvals', {
      ...a,
      status: issue,
      closedBy: login,
      closedAt: maintenant,
      steps: a.steps.map((s, i) => {
        if (s.status !== 'pending' && s.status !== 'waiting') return s;
        if (issue === 'approved') { decisions.push([i, 'skipped', s.openedAt]); return { ...s, status: 'skipped' }; }
        if (refusees.has(i)) {
          const pour = refusees.get(i);
          decisions.push([i, 'rejected', s.openedAt, pour]);
          return { ...s, status: 'rejected', by: login, ...(pour ? { onBehalfOf: pour } : {}), at: maintenant };
        }
        return { ...s, status: 'cancelled' };
      }),
    });
    // Historique : les étapes décidées à la clôture (refus, étapes passées), puis la clôture et ce qui l'a faite.
    for (const [i, issueDEtape, ouverte, pour = null] of decisions) historique.etape(moteur, session, a, i, issueDEtape, { openedAt: ouverte ?? null, pour, roles: rolesDesRefus.get(i) });
    historique.cloture(moteur, suppression ?? session, a, issue, suppression ? 'deleted' : transition, roles);
  }
}

// ---------------------------------------------------------------- transitions

/** Personne que l'utilisateur remplace en refusant par la transition t un circuit ouvert de l'enregistrement, ou null. */
function remplaceEnRefusant(moteur, session, w, t, id) {
  const a = ouvertes(moteur, id).find((x) => w.approvals[x.circuit]?.onReject === t.id);
  return a ? remplaceDans(etapesDecidees(moteur, session, a)) : null;
}

/** Change l'état de l'enregistrement, exécute les actions de la transition et ouvre les circuits du nouvel état. */
function franchir(moteur, session, ref, enr, w, t, valeurs, { parApprobation = false, profondeur = 0, auteur = null, pour = null, roles = [] } = {}) {
  if (profondeur > MAX_TRANSITIONS_AUTOMATIQUES) throw new Error(`workflow « ${w.id} » : les transitions s'enchaînent sans fin`);
  const ecrire = (avant, changements) => {
    const apres = { ...avant, ...changements, _version: avant._version + 1 };
    moteur.auditer(apres, session, false);
    moteur.magasin.remplacer(ref, apres);
    const erreurs = moteur.valider(ref, avant, apres, session);
    if (erreurs.length) invalide(erreurs);
    return apres;
  };
  // Refus en remplacement (transition onReject d'un circuit ouvert) : la transition porte aussi le nom remplacé (D11).
  const enRemplacement = pour ?? (parApprobation ? null : remplaceEnRefusant(moteur, session, w, t, enr.id));
  let courant = ecrire(enr, { ...valeurs, [w.stateField]: t.to });
  // Historique : la transition (avec ses attributs exigés, dont le motif d'un refus), puis la clôture des circuits.
  historique.transition(moteur, session, ref, w, t, enr[w.stateField], courant, { pour: enRemplacement, roles });
  fermerCircuits(moteur, ref, enr.id, null, { transition: t.id, session });
  // Une action, ou un abonné en tout ou rien, qui change cette fiche le fait ici même : le changement est de la transition.
  const ensemble = (fn) => actions.pendant(moteur, enr.id, (changements) => { courant = ecrire(courant, changements); }, fn);
  for (const action of t.onComplete) {
    if (action.set) {
      const valeur = moteur.evaluer(action.set.value, moteur.vue(ref, courant, session), session);
      courant = ecrire(courant, moteur.normaliser(ref, { [action.set.field]: valeur }, { session, id: enr.id, confiance: true }));
    } else if (action.notify) {
      const vue = moteur.vue(ref, courant, session);
      for (const login of faits.destinataires(moteur, action.notify.to, vue, session)) {
        faits.notifier(moteur, { to: login, template: action.notify.template, donnees: vue, entity: ref, record: courant });
      }
    } else if (action.emit) {
      ensemble(() => faits.emettreDepuis(moteur, action.emit, ref, courant, { personne: session }));
    } else if (action.run !== undefined) {
      ensemble(() => actions.lancer(moteur, action.run, { entity: ref, record: enr.id, personne: session }));
    } else if (action.assign !== undefined) {
      // Référence séquentielle (docs/execution.md, « Références séquentielles ») : le prochain numéro, dans la
      // transaction, seulement si l'attribut est vide (un refus suivi d'une nouvelle soumission garde le numéro).
      const numero = numerotation.attribuer(moteur, ref, courant, action.assign);
      if (numero !== undefined) courant = ecrire(courant, { [action.assign]: numero });
    } else if (action.produce) {
      // Document figé (docs/execution.md, « Documents ») : produit dans la transaction, après les actions qui le
      // précèdent, attaché à l'attribut attachTo ; un échec de rendu fait échouer la transition.
      courant = ecrire(courant, { [action.produce.attachTo]: documents.produire(moteur, ref, courant, action.produce) });
    }
  }
  // Cloisonnement (section 6) : une transition ordinaire ne sort pas l'enregistrement de la portée des rôles qui
  // la permettent (son set, ou ses valeurs, changent sa structure). Le système et les approbateurs ne changent pas.
  if (!session.systeme && !parApprobation && moteur.avecCloisonnement) {
    const roles = moteur.rolesSur(session, ref).filter((r) => (t.roles.length ? t.roles.includes(r.role) : r.droits.update));
    if (roles.length && !roles.some((r) => moteur.couvre(session, r.role, ref, courant))) interdit('cet enregistrement sortirait de votre périmètre');
  }
  // Journal des modifications : les valeurs saisies ou posées par la transition ; l'historique dit déjà l'état.
  journal.modification(moteur, ref, enr, courant, session, { transition: { id: t.id, label: t.label, champEtat: w.stateField }, pour: enRemplacement, roles });
  actions.pendant(moteur, enr.id, null, () => faits.cycleDeVie(moteur, ref, 'updated', enr, courant, session));
  // L'auteur de la demande est celui qui fait entrer l'enregistrement dans l'état par une transition
  // ordinaire. Un accord d'approbation ne fait pas de l'approbateur l'auteur : le circuit suivant garde
  // l'auteur du circuit qui vient d'aboutir, qui reste écarté de ses approbateurs.
  ouvrirCircuits(moteur, ref, enr.id, parApprobation ? moteur.SYSTEME : session, { profondeur, auteur: parApprobation ? auteur : undefined });
}

/**
 * Déclenche une transition (POST …/transitions/{transition}). corps : { values, _version }.
 * Contrôles, dans l'ordre : enregistrement visible, transition connue, état de départ, droit de
 * déclencher, version, garde, attributs exigés. Une transition soumise à approbation enregistre
 * l'accord de l'approbateur ; l'état ne change qu'au dernier accord.
 */
export function declencher(moteur, session, ref, id, idTransition, corps = {}) {
  franchirSansLivrer(moteur, session, ref, id, idTransition, corps);
  faits.livrer(moteur);
}

/**
 * Contrôles et effets d'une transition, sans livrer les événements : pour l'enchaîner dans la
 * transaction d'une création (POST …?transition=t), qui les livre une fois la transaction validée.
 */
export function franchirSansLivrer(moteur, session, ref, id, idTransition, corps = {}) {
  if (!estObjet(corps)) mauvaiseRequete('le corps d\'une transition est un objet { values, _version }');
  const e = moteur.entite(ref);
  moteur.magasin.transaction(() => {
    const { enr, acces } = moteur.visible(session, ref, id);
    const trouvee = moteur.transitions.get(ref)?.get(idTransition);
    if (!trouvee) refuser(404, 'not-found', `« ${idTransition} » n'est pas une transition de « ${e.name} »`);
    const { w, t } = trouvee;
    if (!t.from.includes(enr[w.stateField])) {
      // L'état n'est nommé que pour qui lit l'attribut d'état (même motif que _allowed.unavailable).
      const lisible = session.systeme || acces.niveau(w.stateField) !== 'none';
      refuser(409, 'transition-not-available', `« ${t.label} » n'est pas possible dans l'état ${lisible ? `« ${libelleEtat(moteur, ref, enr, w)} »` : 'actuel'}`);
    }
    if (!autorise(moteur, session, enr, w, t, acces)) interdit(`vous ne pouvez pas déclencher « ${t.label} » sur « ${moteur.affichage(ref, enr)} »`, 'transition-forbidden');
    if (corps._version !== undefined && e.behaviors.optimisticLock && corps._version !== enr._version) {
      refuser(409, 'conflict', 'cet enregistrement a été modifié entre-temps : rechargez-le');
    }
    const refus = garde(moteur, session, ref, enr, t);
    if (refus) refuser(409, 'transition-not-available', refus.message, refus.errors);
    const valeurs = moteur.normaliser(ref, corps.values ?? {}, { session, id: enr.id });
    for (const nom of Object.keys(valeurs)) {
      if (!t.requires.includes(nom)) mauvaiseRequete(`« ${nom} » n'est pas attendu par la transition « ${t.label} »`);
    }
    const manquants = t.requires.filter((nom) => vide(valeurs[nom] === undefined ? enr[nom] : valeurs[nom]));
    if (manquants.length) {
      invalide(manquants.map((nom) => ({ path: nom, code: 'required', message: `« ${e.members[nom]?.label ?? nom} » est obligatoire pour « ${t.label} »` })));
    }
    // Le système franchit une transition soumise à approbation sans attendre les approbateurs.
    if (t.approval && !session.systeme) approuver(moteur, session, ref, enr, w, t, valeurs);
    else franchir(moteur, session, ref, enr, w, t, valeurs, { roles: rolesExerces(moteur, session, enr, w, t, acces) });
  });
}

// ---------------------------------------------------------------- échéances

/**
 * Traite les échéances des étapes en attente : relances (remind) à chaque délai écoulé, escalade
 * (escalate) au premier, et nouvelle recherche d'approbateurs pour une étape qui n'en avait trouvé
 * aucun. À appeler régulièrement, et après chaque avance de l'horloge à l'essai (moteur.passage, qui
 * enchaîne les minuteurs puis livre : livrer: false).
 */
export function echeances(moteur, { livrer = true } = {}) {
  moteur.magasin.transaction(() => {
    const maintenant = moteur.maintenant();
    for (const origine of approbations(moteur).filter((x) => x.status === 'open')) {
      const enr = moteur.magasin.lire(origine.entity, origine.record);
      if (!enr || enr._deleted) continue;
      const a = structuredClone(origine);
      const { circuit } = definition(moteur, a);
      const vue = moteur.vue(a.entity, enr);
      let change = false;
      a.steps.forEach((etape, i) => {
        if (etape.status !== 'pending') return;
        const def = circuit.steps[i];
        if (!etape.approvers.length) {
          const trouves = approbateursDe(moteur, circuit, def, a, vue);
          if (trouves.length) { etape.approvers = trouves; change = true; demander(moteur, a, etape, enr, trouves); }
          return;
        }
        const delai = dureeEnMs(def.timeout);
        if (!delai) return;
        const ecoulees = Math.floor((maintenant - Date.parse(etape.openedAt)) / delai);
        if (def.onTimeout === 'remind') {
          while (etape.reminders < ecoulees) {
            etape.reminders += 1;
            change = true;
            demander(moteur, a, etape, enr, etape.approvers, 'approval-reminder');
          }
        } else if (def.onTimeout === 'escalate' && ecoulees >= 1 && !etape.escalated) {
          // L'escalade ajoute des approbateurs : ceux de départ peuvent toujours décider.
          const ajoutes = designer(moteur, circuit, def.escalateTo, a, vue).logins.filter((login) => !etape.approvers.includes(login));
          etape.escalated = true;
          etape.approvers.push(...ajoutes);
          change = true;
          demander(moteur, a, etape, enr, ajoutes);
        }
      });
      if (change) moteur.magasin.remplacer('_approvals', a);
    }
  });
  if (livrer) faits.livrer(moteur);
}
