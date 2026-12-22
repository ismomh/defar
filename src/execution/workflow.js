// Workflow du moteur de référence : transitions, circuits d'approbation et échéances
// (docs/execution.md, « Workflow »). Un circuit s'ouvre quand un enregistrement entre dans l'état de
// départ d'une transition soumise à approbation ; il vit dans la table _approvals.
import { estVrai } from '../evaluation.js';
import { estObjet, vide, sansVide, dureeEnMs, isoDe, ENTITE } from './commun.js';
import { refuser, interdit, invalide, mauvaiseRequete } from './probleme.js';
import * as faits from './evenements.js';
import * as historique from './historique.js';
import * as documents from './documents.js';
import * as numerotation from './numerotation.js';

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
 * L'étape i du circuit a attend-elle une décision de l'utilisateur de la session ? La liste de ses
 * approbateurs est figée à son ouverture (ou complétée par l'escalade) ; quand l'étape ne désigne ses
 * approbateurs que par des rôles de module (approver: { role } et, après escalade, escalateTo: { role }),
 * l'utilisateur doit encore porter l'un d'eux dans la session de la requête : un rôle réservé à une structure
 * (for) qu'il a perdu en changeant de rattachement ne lui laisse plus décider. Une désignation par personne
 * ({ user }) ou par règle ({ rule }) reste acquise, sauf à la personne que le circuit écarte
 * (excludeApprovers ; docs/execution.md, « Approbateur désigné par rôle » et « Personne écartée » ; même
 * règle que MoteurDeWorkflow.attend(session, a, i) de spring-react).
 */
function attend(moteur, session, a, i) {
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
/** Une étape du circuit attend-elle une décision de l'utilisateur de la session ? */
const attendUneEtape = (moteur, session, a) => a.steps.some((s, i) => attend(moteur, session, a, i));

/** Identifiants des enregistrements qui attendent une décision de l'utilisateur. */
function enAttenteDe(moteur, login) {
  return [...new Set(approbations(moteur).filter((a) => a.status === 'open' && a.steps.some((s) => attendLogin(s, login))).map((a) => a.record))];
}

/** Parties à implémenter que le moteur de workflow fournit lui-même. */
export const ILOTS_INTEGRES = new Map([
  // Règle de filtre : les instances pour lesquelles une décision de l'utilisateur connecté est attendue.
  ['business-lifecycle:rules.awaitingDecision', ({ moteur, session }) => ({ in: [{ var: 'id' }, enAttenteDe(moteur, session.login ?? null)] })],
]);

// ---------------------------------------------------------------- lecture

/** L'enregistrement est-il dans un état où il se modifie et se supprime ? (toujours, sans workflow) */
export function modifiable(moteur, ref, enr) {
  return (moteur.workflowsDe.get(ref) ?? []).every((w) => w.editableStates.includes(enr[w.stateField]));
}

/**
 * L'utilisateur est-il, ou a-t-il été, approbateur désigné d'un circuit de cet enregistrement ? Le
 * circuit doit porter sur cette entité : la règle ne dépend pas de l'unicité des identifiants entre entités.
 */
export function estApprobateur(moteur, session, ref, id) {
  if (session.systeme || !session.login) return false;
  return approbations(moteur).some((a) => a.entity === ref && a.record === id && a.steps.some((s) => s.approvers.includes(session.login)));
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
  const message = regle?.def.message ?? `les conditions de « ${t.label} » ne sont pas réunies`;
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

/** Circuit d'approbation en cours sur l'enregistrement, tel que le voit l'utilisateur (_approval), ou null. */
export function approbationEnCours(moteur, session, ref, id) {
  const a = ouvertes(moteur, id)[0];
  if (!a) return null;
  const { t, circuit } = definition(moteur, a);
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
      by: s.by ? { login: s.by, label: moteur.nomDe(s.by) } : undefined,
      at: s.at ?? undefined,
      since: s.status === 'pending' ? s.openedAt : undefined,
      ...(s.status === 'pending' ? echeanceDe(moteur, circuit.steps[i], s.openedAt) : {}),
      approvers: s.status === 'pending' ? s.approvers.map((login) => ({ login, label: moteur.nomDe(login) })) : undefined,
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
      if (!attend(moteur, session, a, i)) return;
      const { dueAt, late = false } = echeanceDe(moteur, circuit.steps[i], s.openedAt);
      liste.push(sansVide({
        id: `${a.id}.${i}`,
        entity: a.entity,
        record: { id: enr.id, _display: moteur.affichage(a.entity, enr) },
        transition: a.transition,
        transitionLabel: t.label,
        reject: circuit.onReject ?? null,
        step: s.label,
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

function demander(moteur, a, etape, enr, logins, modele = 'approval-requested') {
  const e = moteur.modele.entities[a.entity];
  for (const login of logins) {
    faits.notifier(moteur, {
      to: login,
      template: modele,
      donnees: moteur.vue(a.entity, enr),
      entity: a.entity,
      record: enr,
      extra: { _step: etape.label, _entity: e.label.singular, _since: etape.openedAt },
    });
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
function avancer(moteur, idApprobation, session, { silencieux = false, profondeur = 0 } = {}) {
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
    franchir(moteur, session, a.entity, enr, w, t, {}, { parApprobation: true, profondeur: profondeur + 1, auteur: a.openedBy });
  } else if (!silencieux) {
    for (const etape of nouvelles) demander(moteur, a, etape, enr, etape.approvers);
  }
}

/** Accord d'un approbateur : son étape est approuvée, puis le circuit avance. */
function approuver(moteur, session, ref, enr, w, t, valeurs) {
  const a = structuredClone(ouvertes(moteur, enr.id).find((x) => x.transition === t.id));
  const circuit = w.approvals[a.circuit];
  const siennes = a.steps.map((s, i) => i).filter((i) => attend(moteur, session, a, i));
  // En séquence, une seule étape est en cours ; en parallèle, un accord vaut pour toutes les étapes de l'approbateur.
  const approuvees = circuit.mode === 'parallel' ? siennes : siennes.slice(0, 1);
  for (const i of approuvees) {
    Object.assign(a.steps[i], { status: 'approved', by: session.login, at: moteur.instant() });
  }
  moteur.magasin.remplacer('_approvals', a);
  let courant = enr;
  if (Object.keys(valeurs).length) {
    courant = { ...enr, ...valeurs, _version: enr._version + 1 };
    moteur.auditer(courant, session, false);
    moteur.magasin.remplacer(ref, courant);
    const erreurs = moteur.valider(ref, enr, courant, session);
    if (erreurs.length) invalide(erreurs);
    faits.cycleDeVie(moteur, ref, 'updated', enr, courant);
  }
  // Historique : chaque étape approuvée, avec les valeurs de l'accord (attributs exigés, lus sur l'enregistrement).
  for (const i of approuvees) historique.etape(moteur, session, a, i, 'approved', { openedAt: a.steps[i].openedAt });
  avancer(moteur, a.id, session);
}

/**
 * Ferme les circuits ouverts d'un enregistrement (suppression, sortie de l'état). suppression : la session de
 * celui qui supprime l'enregistrement ; l'historique dit alors closedBy « deleted », à son nom.
 */
export function fermerCircuits(moteur, ref, id, statut, { transition = null, session = moteur.SYSTEME, suppression = null } = {}) {
  for (const a of ouvertes(moteur, id)) {
    const { circuit } = definition(moteur, a);
    // Franchie : approuvé ; refusée par la transition de refus du circuit : rejeté ; sinon : annulé.
    const issue = statut ?? (a.transition === transition ? 'approved' : circuit.onReject === transition ? 'rejected' : 'cancelled');
    const login = session.systeme ? null : session.login;
    const maintenant = moteur.instant();
    const decisions = []; // étapes passées ou rejetées à la clôture, pour l'historique
    moteur.magasin.remplacer('_approvals', {
      ...a,
      status: issue,
      closedBy: login,
      closedAt: maintenant,
      steps: a.steps.map((s, i) => {
        if (s.status !== 'pending' && s.status !== 'waiting') return s;
        if (issue === 'approved') { decisions.push([i, 'skipped', s.openedAt]); return { ...s, status: 'skipped' }; }
        if (issue === 'rejected' && attend(moteur, session, a, i)) { decisions.push([i, 'rejected', s.openedAt]); return { ...s, status: 'rejected', by: login, at: maintenant }; }
        return { ...s, status: 'cancelled' };
      }),
    });
    // Historique : les étapes décidées à la clôture (refus, étapes passées), puis la clôture et ce qui l'a faite.
    for (const [i, issueDEtape, ouverte] of decisions) historique.etape(moteur, session, a, i, issueDEtape, { openedAt: ouverte ?? null });
    historique.cloture(moteur, suppression ?? session, a, issue, suppression ? 'deleted' : transition);
  }
}

// ---------------------------------------------------------------- transitions

/** Change l'état de l'enregistrement, exécute les actions de la transition et ouvre les circuits du nouvel état. */
function franchir(moteur, session, ref, enr, w, t, valeurs, { parApprobation = false, profondeur = 0, auteur = null } = {}) {
  if (profondeur > MAX_TRANSITIONS_AUTOMATIQUES) throw new Error(`workflow « ${w.id} » : les transitions s'enchaînent sans fin`);
  const ecrire = (avant, changements) => {
    const apres = { ...avant, ...changements, _version: avant._version + 1 };
    moteur.auditer(apres, session, false);
    moteur.magasin.remplacer(ref, apres);
    const erreurs = moteur.valider(ref, avant, apres, session);
    if (erreurs.length) invalide(erreurs);
    return apres;
  };
  let courant = ecrire(enr, { ...valeurs, [w.stateField]: t.to });
  // Historique : la transition (avec ses attributs exigés, dont le motif d'un refus), puis la clôture des circuits.
  historique.transition(moteur, session, ref, w, t, enr[w.stateField], courant);
  fermerCircuits(moteur, ref, enr.id, null, { transition: t.id, session });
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
      faits.emettreDepuis(moteur, action.emit, ref, courant);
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
  faits.cycleDeVie(moteur, ref, 'updated', enr, courant);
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
    else franchir(moteur, session, ref, enr, w, t, valeurs);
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
