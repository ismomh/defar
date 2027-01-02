// Historique des actes du cycle de vie (chantier 18 ; docs/execution.md, « Historique » ;
// docs/conception-documents.md, décisions 1 et 2, section 4). Un journal en ajout seul, table _history du
// magasin, par enregistrement de toute entité qui a un cycle de vie : création, transitions franchies,
// décisions d'étape, clôtures de circuit. Chaque entrée est écrite dans la transaction de l'acte (annulée
// avec lui) et fige la personne (login et nom) et les libellés au moment de l'acte. Le journal n'est jamais
// purgé ; un enregistrement chargé (jeu d'essai, données de référence, given) n'y écrit rien.
import { estObjet, entierLu } from './commun.js';
import { mauvaiseRequete } from './probleme.js';
import { toursDe } from './workflow.js';

const A_UN = new Set(['manyToOne', 'oneToOne']);

export const TABLE = '_history';

/** Taille de page par défaut et maximale de GET …/{id}/_history (docs/contrat-api.md, « Historique »). */
export const TAILLE_PAR_DEFAUT = 50;
export const TAILLE_MAXIMALE = 200;

/**
 * Sortes d'entrées que le paramètre kind peut retenir (docs/conception-suivi-contrat.md, décision 7). migrated : état
 * retiré par une mise à jour, écrite par la migration d'une cible (docs/conception-mise-a-jour.md, M8), jamais ici.
 */
export const SORTES = ['created', 'transition', 'step', 'closed', 'migrated'];

/**
 * Paramètres order et kind de GET …/_history, contrôlés avant tout accès (une valeur inconnue est un 400,
 * quels que soient les droits) : { desc, sortes } (sortes : null sans filtre).
 */
export function parametresDeLecture(requete = {}) {
  const order = requete.order ?? 'asc';
  if (order !== 'asc' && order !== 'desc') mauvaiseRequete('order admis : asc ou desc');
  let sortes = null;
  if (requete.kind !== undefined) {
    const lues = String(requete.kind).split(',').map((x) => x.trim()).filter(Boolean);
    const inconnues = lues.filter((x) => !SORTES.includes(x));
    if (!lues.length || inconnues.length) mauvaiseRequete(`kind admis : ${SORTES.join(', ')}, séparés par des virgules`);
    sortes = new Set(lues);
  }
  return { desc: order === 'desc', sortes };
}

/** L'entité a-t-elle un cycle de vie (au moins un workflow) ? */
export const aUnCycleDeVie = (moteur, ref) => (moteur.workflowsDe.get(ref) ?? []).length > 0;

/** Personne de l'acte, figée : { login, label } ; le système : { login: null, label: « Système » }. */
export const personne = (moteur, session) => (session.systeme || !session.login ? { login: null, label: 'Système' } : { login: session.login, label: moteur.nomDe(session.login) });

/** Libellé d'un état (code d'énumération de l'attribut d'état), le code faute de libellé. */
function libelleEtat(moteur, ref, w, code) {
  const e = moteur.modele.entities[ref];
  return moteur.modele.enums[e.members[w.stateField]?.enum]?.values.find((x) => x.code === code)?.label ?? code;
}

/** Valeurs de l'enregistrement pour les attributs exigés d'une transition (copiées), ou undefined s'il n'en exige aucun. */
function valeursExigees(t, enr) {
  if (!t.requires?.length) return undefined;
  return Object.fromEntries(t.requires.map((nom) => [nom, structuredClone(enr[nom] ?? null)]));
}

/**
 * Ajoute une entrée au journal de l'enregistrement (ref, id), dans la transaction en cours. entree : sorte et
 * champs propres ; at, by et source sont ajoutés ici. Rien n'est écrit pendant un chargement de données, ni
 * pour une entité sans cycle de vie.
 */
function consigner(moteur, ref, id, session, entree, source = 'engine') {
  if (moteur.chargementEnCours || !aUnCycleDeVie(moteur, ref)) return;
  const magasin = moteur.magasin;
  // L'identifiant suit l'ordre d'insertion du magasin (restauré à l'annulation) : il ne consomme pas le
  // compteur des identifiants d'enregistrement.
  magasin.inserer(TABLE, {
    id: `historique-${magasin.sequence + 1}`,
    entity: ref,
    record: id,
    ...Object.fromEntries(Object.entries(entree).filter(([, v]) => v !== undefined)),
    at: moteur.instant(),
    by: personne(moteur, session),
    source,
  });
}

/** Personne remplacée par l'auteur d'une décision (docs/conception-remplacements.md, D11), figée comme by ; undefined sinon. */
export const remplacee = (moteur, login) => (login ? { login, label: moteur.nomDe(login) } : undefined);

/**
 * Rôles au titre desquels la personne a agi (docs/conception-journal-probant.md, J7), figés avec leur libellé et rangés
 * par nom ; undefined pour le système, ou si aucun rôle n'a permis l'acte (désignation par nom ou par règle).
 */
export function rolesFiges(moteur, session, roles) {
  if (session.systeme || !roles?.length) return undefined;
  return [...new Set(roles)].sort().map((name) => ({ name, label: moteur.modele.moduleRoles[name]?.label ?? name }));
}

/**
 * Acte fait par une action métier (docs/conception-actions-metier.md, A11) : au nom de la personne dont le geste l'a
 * lancée, avec le nom de l'action ; { session, traces } inchangés hors d'une action.
 */
export function parUneAction(moteur, session) {
  const enCours = session.systeme ? moteur.actionEnCours : null;
  if (!enCours) return { session, traces: {} };
  const { action, actionLabel } = moteur.origineDuSysteme;
  return { session: enCours.auteur ?? session, traces: { action, actionLabel } };
}

/** Création d'un enregistrement, par une personne ou le système. roles : ceux qui la lui permettent. */
export function creation(moteur, ref, enr, session, roles = []) {
  const acte = parUneAction(moteur, session);
  consigner(moteur, ref, enr.id, acte.session, { kind: 'created', ...acte.traces, roles: rolesFiges(moteur, session, roles) });
}

/**
 * Création par une reprise de données (docs/conception-reprise.md, section 8) : au nom de l'opérateur, source
 * import, avec la reprise, son libellé, le lot et l'état écrit (sans transition).
 */
export function creationParReprise(moteur, ref, enr, session, { reprise, lot, roles = [] }) {
  const w = (moteur.workflowsDe.get(ref) ?? [])[0];
  consigner(moteur, ref, enr.id, session, {
    kind: 'created',
    import: reprise.id,
    importLabel: reprise.label,
    run: lot,
    to: w ? enr[w.stateField] ?? undefined : undefined,
    toLabel: w && enr[w.stateField] ? libelleEtat(moteur, ref, w, enr[w.stateField]) : undefined,
    roles: rolesFiges(moteur, session, roles),
  }, 'import');
}

/** Transition franchie (y compris par le dernier accord ou par le système) : états, libellés, attributs exigés. */
export function transition(moteur, session, ref, w, t, depart, apres, { pour = null, roles = [] } = {}) {
  const acte = parUneAction(moteur, session);
  consigner(moteur, ref, apres.id, acte.session, {
    kind: 'transition',
    ...acte.traces,
    transition: t.id,
    transitionLabel: t.label,
    from: depart,
    fromLabel: libelleEtat(moteur, ref, w, depart),
    to: t.to,
    toLabel: libelleEtat(moteur, ref, w, t.to),
    onBehalfOf: remplacee(moteur, pour),
    roles: rolesFiges(moteur, session, roles),
    values: valeursExigees(t, apres),
  });
}

/**
 * Décision d'une étape (rang i du circuit a) : outcome approved, rejected ou skipped. openedAt : instant où
 * l'étape est devenue attendue (null pour une étape passée sans l'avoir jamais été). pour : la personne
 * remplacée par qui décide. valeurs : celles d'un
 * accord (attributs exigés par la transition du circuit). Une étape passée l'est par le système.
 */
export function etape(moteur, session, a, i, outcome, { openedAt = null, valeurs, pour = null, roles = [] } = {}) {
  const { t, circuit } = definitionDuCircuit(moteur, a);
  const def = circuit.steps[i];
  consigner(moteur, a.entity, a.record, outcome === 'skipped' ? moteur.SYSTEME : session, {
    kind: 'step',
    circuit: circuit.id,
    circuitLabel: circuit.label,
    run: a.id,
    step: def.name,
    rank: i + 1,
    stepLabel: def.label,
    openedAt,
    outcome,
    onBehalfOf: remplacee(moteur, pour),
    roles: outcome === 'skipped' ? undefined : rolesFiges(moteur, session, roles),
    values: outcome === 'approved' ? valeurs ?? valeursExigeesDe(moteur, a, t) : undefined,
  });
}

/**
 * Clôture d'un circuit : approved, rejected ou cancelled ; closedBy : la transition qui l'a close, ou « deleted ».
 * roles : ceux de qui supprime l'enregistrement, seul acte sans entrée propre ; une transition porte déjà les siens.
 */
export function cloture(moteur, session, a, outcome, closedBy, roles = []) {
  const { circuit } = definitionDuCircuit(moteur, a);
  // Le libellé du circuit est figé ici aussi (décision 1) : une clôture n'a pas toujours d'entrée d'étape du
  // même tour (annulation par une autre transition, refus par qui n'était pas attendu, suppression).
  consigner(moteur, a.entity, a.record, session, { kind: 'closed', circuit: circuit.id, circuitLabel: circuit.label, run: a.id, outcome, closedBy, roles: rolesFiges(moteur, session, roles) });
}

function definitionDuCircuit(moteur, a) {
  const { w, t } = moteur.transitions.get(a.entity).get(a.transition);
  return { w, t, circuit: w.approvals[a.circuit] };
}

function valeursExigeesDe(moteur, a, t) {
  const enr = moteur.magasin.lire(a.entity, a.record);
  return enr ? valeursExigees(t, enr) : undefined;
}

// ---------------------------------------------------------------- lecture

/** Entrées du journal d'un enregistrement, dans l'ordre des actes (ordre d'insertion). */
export const entreesDe = (moteur, ref, id) => moteur.magasin.tous(TABLE).filter((x) => x.entity === ref && x.record === id);

/** Forme servie d'une entrée : sans ses champs internes, valeurs mises en forme par presenterValeurs. */
function servir(entree, presenterValeurs, tours) {
  const { id: _id, entity: _e, record: _r, _seq, values, ...reste } = entree;
  const sortie = { ...reste };
  // Numéro du tour, après run (décision 5) ; absent si le circuit est inconnu du moteur.
  if ((sortie.kind === 'step' || sortie.kind === 'closed') && tours?.has(sortie.run)) {
    const avecTour = {};
    for (const [k, v] of Object.entries(sortie)) { avecTour[k] = v; if (k === 'run') avecTour.round = tours.get(v); }
    for (const k of Object.keys(sortie)) delete sortie[k];
    Object.assign(sortie, avecTour);
  }
  if (values !== undefined) {
    const lues = presenterValeurs(values);
    if (Object.keys(lues).length) sortie.values = lues;
  }
  // Ordre des clés : kind, champs propres, values, puis at, by, source (docs/contrat-api.md, « Historique »).
  const { at, by, source, ...propres } = sortie;
  return { ...propres, at, by, source };
}

/**
 * Journal servi à la session (GET /api/data/{module}/{Entité}/{id}/_history) : permis à qui lit l'enregistrement,
 * par la même règle (visible : 404, ou 403 sans aucun droit sur l'entité), ancien approbateur et portée compris.
 * Les valeurs sont filtrées par le niveau de lecture du membre, comme dans la fiche ; une valeur qui désigne un
 * enregistrement lié est servie comme le lien de la fiche ({ id, _display }), jamais avec les membres de la cible.
 * Paginé (page à partir de 1, size 50 par défaut, 200 au plus), le plus ancien d'abord, ou le plus récent
 * d'abord avec order=desc ; kind retient certaines sortes, avant la pagination (total compte les retenues).
 * Les entrées step et closed portent round, le numéro du tour, calculé ici et jamais stocké
 * (docs/conception-suivi-contrat.md, décisions 5 à 7).
 */
export function lire(moteur, session, ref, id, requete = {}) {
  const { desc, sortes } = parametresDeLecture(requete);
  const { acces } = moteur.visible(session, ref, id);
  const e = moteur.modele.entities[ref];
  const presenterValeurs = (valeurs) => {
    const sortie = {};
    for (const [nom, v] of Object.entries(valeurs)) {
      const m = e.members[nom];
      if (!m || m.hidden || acces.niveau(nom) === 'none') continue;
      sortie[nom] = valeurServie(moteur, session, m, v, acces);
    }
    return sortie;
  };
  const tours = toursDe(moteur, ref, id);
  const toutes = entreesDe(moteur, ref, id).filter((x) => !sortes || sortes.has(x.kind)).map((x) => servir(x, presenterValeurs, tours));
  if (desc) toutes.reverse();
  const size = Math.min(Math.max(entierLu(requete.size) || TAILLE_PAR_DEFAUT, 1), TAILLE_MAXIMALE);
  const page = Math.max(entierLu(requete.page) || 1, 1);
  return { items: toutes.slice((page - 1) * size, page * size), page, size, total: toutes.length };
}

/**
 * Valeur d'un membre telle que la fiche la sert : un lien { id, _display } pour une relation vers un
 * enregistrement. Comme la fiche (Moteur.vue), un lien vers une cible supprimée depuis reste servi.
 */
function valeurServie(moteur, session, m, v, acces) {
  if (m.kind !== 'relation') return v ?? null;
  if (A_UN.has(m.relation)) {
    const cibleId = estObjet(v) ? v.id : v;
    const cible = cibleId === null || cibleId === undefined ? null : moteur.magasin.lire(m.target, cibleId);
    return cible ? { id: cible.id, _display: moteur.affichage(m.target, cible) } : null;
  }
  // Plusieurs-plusieurs : cibles visibles seulement (décision 9d du cloisonnement), comme dans la fiche.
  return (Array.isArray(v) ? v : []).map((x) => moteur.magasin.lire(m.target, x)).filter((c) => c && !c._deleted && moteur.cibleVisible(session, m.target, c, acces.roles ?? []))
    .map((c) => ({ id: c.id, _display: moteur.affichage(m.target, c) }));
}

/**
 * Journal observé à l'essai (POST /api/essai/observer, history: true), sans contrôle de droits : toutes les
 * entrées, y compris celles d'un enregistrement supprimé ; un enregistrement lié y figure comme
 * { id, key, _display }, comme dans values.
 */
export function observer(moteur, ref, id) {
  const e = moteur.modele.entities[ref];
  const lier = (m, x) => {
    const cible = x === null || x === undefined ? null : moteur.magasin.lire(m.target, estObjet(x) ? x.id : x);
    if (!cible) return null;
    const cle = moteur.modele.entities[m.target].key;
    return { id: cible.id, key: cle ? cible[cle] ?? null : null, _display: moteur.affichage(m.target, cible) };
  };
  const presenterValeurs = (valeurs) => Object.fromEntries(Object.entries(valeurs).map(([nom, v]) => {
    const m = e.members[nom];
    if (!m || m.kind !== 'relation') return [nom, v ?? null];
    return [nom, A_UN.has(m.relation) ? lier(m, v) : (Array.isArray(v) ? v : []).map((x) => lier(m, x))];
  }));
  return entreesDe(moteur, ref, id).map((x) => servir(x, presenterValeurs));
}
