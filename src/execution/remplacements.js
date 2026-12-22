// Remplacement d'un approbateur absent dans le moteur de référence (docs/conception-remplacements.md ;
// docs/execution.md, « Remplacements » ; docs/contrat-api.md, « Remplacements »).
//
// Un remplacement est une ligne de la table _replacements : une personne (absent) est remplacée par une autre
// (replacement) du jour from au jour to compris, dans le fuseau de l'application, pour tous les modules (modules: null)
// ou pour ceux qu'elle cite. La ligne ne se modifie ni ne se supprime : on l'arrête. Rien n'en est recopié dans les
// circuits : workflow.js demande ici, à chaque requête, qui remplace qui (décision D3).
import { refuser, interdit, introuvable, invalide, mauvaiseRequete } from './probleme.js';
import { estObjet, entierLu } from './commun.js';
import { lireDate } from '../operateurs.js';
import * as faits from './evenements.js';
import * as flux from './workflow.js';

const TABLE = '_replacements';

/** Durée maximale : la fin est au plus 366 jours après le début (décision D6). */
export const JOURS_MAX = 366;
/** Recherche d'une personne : lettres exigées et nombre de résultats rendus. */
export const LETTRES_MIN = 2;
export const CANDIDATS_MAX = 20;

const lignes = (moteur) => moteur.magasin.tous(TABLE);
const nommer = (moteur, login) => ({ login, label: moteur.nomDe(login) });

/** Le modèle a-t-il un circuit qui admet un remplaçant (capacité delegation/1 ; routes, clé de /api/meta/app, OpenAPI) ? */
export const avecRemplacements = (moteur) => (moteur.modele.capabilities ?? []).includes('delegation/1');

/** Circuits qui admettent un remplaçant, par module : Map(module → [{ role: rôle exigé, ou null }]), dans l'ordre du modèle. */
function circuitsAdmettant(moteur) {
  const parModule = new Map();
  for (const w of moteur.modele.workflows) {
    for (const c of Object.values(w.approvals ?? {})) {
      if (!c.delegation) continue;
      if (!parModule.has(w.module)) parModule.set(w.module, []);
      parModule.get(w.module).push({ role: c.delegation.role ?? null });
    }
  }
  return parModule;
}

/** Modules pour lesquels la session déclare et arrête les remplacements d'autrui (rubrique replacements d'un rôle). */
export function modulesGeres(moteur, session) {
  const geres = new Set((session.roles ?? []).map((r) => moteur.modele.moduleRoles[r]).filter((r) => r?.replacements === 'write').map((r) => r.module));
  return [...circuitsAdmettant(moteur).keys()].filter((m) => geres.has(m));
}

/** Clé replacements de /api/meta/app : modules où un remplacement a un effet, et ceux que l'utilisateur gère. */
export const metaRemplacements = (moteur, session) => ({
  modules: [...circuitsAdmettant(moteur).keys()].map((name) => ({ name, label: moteur.modele.modules[name]?.label ?? name })),
  managed: modulesGeres(moteur, session),
});

// ---------------------------------------------------------------- qui remplace qui

const enCours = (moteur, x) => !x.stoppedAt && x.from <= moteur.aujourdhui() && moteur.aujourdhui() <= x.to;
const viseLeModule = (x, module) => x.modules === null || x.modules.includes(module);

/** Remplaçants d'une personne aujourd'hui, pour les circuits d'un module, dans l'ordre des déclarations. */
export function remplacantsDe(moteur, absent, module) {
  return [...new Set(lignes(moteur).filter((x) => x.absent === absent && enCours(moteur, x) && viseLeModule(x, module)).map((x) => x.replacement))];
}

/** Statut servi d'une ligne : upcoming, active, ended ou stopped. */
function statutDe(moteur, x) {
  if (x.stoppedAt) return 'stopped';
  if (moteur.aujourdhui() < x.from) return 'upcoming';
  return moteur.aujourdhui() <= x.to ? 'active' : 'ended';
}

const chevauchent = (a, b) => a.from <= b.to && b.from <= a.to && (a.modules === null || b.modules === null || a.modules.some((m) => b.modules.includes(m)));

// ---------------------------------------------------------------- lecture

/** La session gère-t-elle un module que vise la ligne ? */
const gere = (moteur, session, x) => modulesGeres(moteur, session).some((m) => viseLeModule(x, m));
const concerne = (session, x) => session.login === x.absent || session.login === x.replacement;

function presenter(moteur, session, x) {
  const status = statutDe(moteur, x);
  const ouvert = status === 'active' || status === 'upcoming';
  return {
    id: x.id,
    absent: nommer(moteur, x.absent),
    replacement: nommer(moteur, x.replacement),
    from: x.from,
    to: x.to,
    modules: x.modules === null ? null : [...x.modules],
    status,
    // Le remplaçant est lui-même remplacé sur une partie de la période : il n'y a pas de chaîne (décision D7).
    replacementAbsent: ouvert && lignes(moteur).some((y) => y.absent === x.replacement && !y.stoppedAt && chevauchent(x, y)),
    createdBy: nommer(moteur, x.createdBy),
    createdAt: x.createdAt,
    ...(x.stoppedAt ? { stoppedBy: nommer(moteur, x.stoppedBy), stoppedAt: x.stoppedAt } : {}),
    canStop: ouvert && (concerne(session, x) || gere(moteur, session, x)),
  };
}

/** GET /api/replacements : ceux de la personne, donnés et reçus ; scope=managed : ceux qui touchent les modules qu'elle gère. */
export function lister(moteur, session, requete = {}) {
  if (requete.scope !== undefined && requete.scope !== 'managed') mauvaiseRequete('scope admis : managed');
  if (requete.scope === 'managed' && !modulesGeres(moteur, session).length) interdit('vous ne gérez les remplacements d\'aucun module');
  const garder = requete.scope === 'managed' ? (x) => gere(moteur, session, x) : (x) => concerne(session, x);
  // Les plus récents d'abord : par date de début, puis par ordre de déclaration.
  const vus = lignes(moteur).filter(garder).sort((a, b) => (a.from === b.from ? b._seq - a._seq : a.from < b.from ? 1 : -1));
  const size = Math.min(Math.max(entierLu(requete.size) || 20, 1), 200);
  const page = Math.max(entierLu(requete.page) || 1, 1);
  return { items: vus.slice((page - 1) * size, page * size).map((x) => presenter(moteur, session, x)), page, size, total: vus.length };
}

/** Le remplaçant aurait-il un effet : l'un des modules a-t-il un circuit qui l'admet (tout utilisateur, ou le rôle exigé) ? */
function admisQuelquePart(moteur, login, modules) {
  const roles = moteur.session(login).roles ?? [];
  return [...circuitsAdmettant(moteur)].some(([m, circuits]) => (modules === null || modules.includes(m)) && circuits.some((c) => c.role === null || roles.includes(c.role)));
}

/** Texte comparé sans accents ni majuscules. */
const simplifier = (texte) => String(texte ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * GET /api/replacements/candidates?q= : personnes de l'annuaire dont le nom ou l'identifiant contient le texte cherché, nom
 * et identifiant seulement. Celles qu'aucun circuit des modules visés n'admettrait n'y sont pas. role=absent (réservé au
 * gestionnaire) : la personne à remplacer, donc tout l'annuaire.
 */
export function candidats(moteur, session, requete = {}) {
  const role = requete.role ?? 'replacement';
  if (role !== 'replacement' && role !== 'absent') mauvaiseRequete('role admis : replacement ou absent');
  const geres = modulesGeres(moteur, session);
  if (role === 'absent' && !geres.length) interdit('vous ne gérez les remplacements d\'aucun module');
  const modules = requete.modules ? String(requete.modules).split(',').map((m) => m.trim()).filter(Boolean) : null;
  const q = simplifier(requete.q).trim();
  if (q.length < LETTRES_MIN) return { items: [] };
  const items = [...moteur.annuaire.values()]
    .filter((u) => role === 'absent' || (u.login !== session.login && admisQuelquePart(moteur, u.login, modules)))
    .map((u) => nommer(moteur, u.login))
    .filter((u) => simplifier(u.label).includes(q) || simplifier(u.login).includes(q))
    .sort((a, b) => (simplifier(a.label) < simplifier(b.label) ? -1 : simplifier(a.label) > simplifier(b.label) ? 1 : a.login < b.login ? -1 : 1));
  return { items: items.slice(0, CANDIDATS_MAX) };
}

// ---------------------------------------------------------------- déclaration et arrêt

/** Erreurs de la période (décision D6), dans l'ordre des champs. */
function erreursDePeriode(moteur, { from, to }) {
  const erreurs = [];
  for (const [path, v, nom] of [['from', from, 'la date de début'], ['to', to, 'la date de fin']]) {
    if (v === undefined || v === null || v === '') erreurs.push({ path, code: 'required', message: `${nom} est obligatoire` });
    else if (typeof v !== 'string' || lireDate(v) === null) erreurs.push({ path, code: 'format', message: `${nom} s'écrit AAAA-MM-JJ` });
  }
  if (erreurs.length) return erreurs;
  if (from < moteur.aujourdhui()) erreurs.push({ path: 'from', code: 'notInPast', message: 'un remplacement commence aujourd\'hui ou plus tard' });
  if (to < from) erreurs.push({ path: 'to', code: 'after', message: 'la fin ne peut pas précéder le début' });
  else if (lireDate(to) - lireDate(from) > JOURS_MAX) erreurs.push({ path: 'to', code: 'max', message: `un remplacement dure au plus ${JOURS_MAX} jours` });
  return erreurs;
}

/**
 * POST /api/replacements { absent?, replacement, from, to, modules? } : la personne nomme son remplaçant ; absent, réservé
 * au gestionnaire, le nomme pour une autre, dans les seuls modules qu'il gère et jamais à son propre profit (décision D5).
 */
export function declarer(moteur, session, corps) {
  if (!estObjet(corps)) mauvaiseRequete('le corps de la requête est un objet JSON');
  for (const nom of Object.keys(corps)) if (!['absent', 'replacement', 'from', 'to', 'modules'].includes(nom)) mauvaiseRequete(`« ${nom} » n'est pas attendu par un remplacement`);
  return moteur.magasin.transaction(() => {
    const absent = corps.absent ?? session.login;
    const pourAutrui = absent !== session.login;
    const connus = [...circuitsAdmettant(moteur).keys()];
    const geres = modulesGeres(moteur, session);
    if (pourAutrui && !geres.length) interdit('vous ne pouvez nommer un remplaçant que pour vous-même');
    let modules = corps.modules ?? null;
    if (modules !== null && (!Array.isArray(modules) || !modules.length || !modules.every((m) => typeof m === 'string'))) mauvaiseRequete('modules : liste non vide de noms de modules');
    if (pourAutrui && modules?.some((m) => connus.includes(m) && !geres.includes(m))) interdit('vous ne gérez pas les remplacements de tous ces modules');
    if (modules !== null) modules = connus.filter((m) => modules.includes(m)).concat(modules.filter((m) => !connus.includes(m)));
    else if (pourAutrui) modules = geres;

    const erreurs = [];
    const refus = (path, code, message) => erreurs.push({ path, code, message });
    if (typeof absent !== 'string' || !moteur.annuaire.has(absent)) refus('absent', 'reference', 'cette personne n\'est pas connue de l\'application');
    const { replacement } = corps;
    if (replacement === undefined || replacement === null || replacement === '') refus('replacement', 'required', 'le remplaçant est obligatoire');
    else if (typeof replacement !== 'string' || !moteur.annuaire.has(replacement)) refus('replacement', 'reference', 'cette personne n\'est pas connue de l\'application');
    else if (replacement === absent) refus('replacement', 'self', 'une personne ne se remplace pas elle-même');
    else if (pourAutrui && replacement === session.login) refus('replacement', 'self', 'vous ne pouvez pas vous nommer vous-même remplaçant d\'une autre personne');
    const inconnus = (modules ?? []).filter((m) => !connus.includes(m));
    if (inconnus.length) refus('modules', 'reference', `aucun circuit n'admet de remplaçant dans : ${inconnus.join(', ')}`);
    erreurs.push(...erreursDePeriode(moteur, corps));
    if (!erreurs.length) {
      const ligne = { absent, replacement, from: corps.from, to: corps.to, modules };
      if (!admisQuelquePart(moteur, replacement, modules)) refus('replacement', 'noEffect', 'aucun circuit n\'admet cette personne comme remplaçant : il lui manque le rôle exigé');
      else if (lignes(moteur).some((x) => x.absent === absent && x.replacement === replacement && !x.stoppedAt && chevauchent(x, ligne))) {
        refus('replacement', 'unique', 'cette personne est déjà nommée sur une période qui chevauche celle-ci');
      }
    }
    if (erreurs.length) invalide(erreurs);

    const x = moteur.magasin.inserer(TABLE, {
      id: moteur.magasin.nouvelIdentifiant(),
      absent, replacement, from: corps.from, to: corps.to, modules,
      createdBy: session.login, createdAt: moteur.instant(), stoppedBy: null, stoppedAt: null, announced: false,
    });
    const commence = enCours(moteur, x);
    // Le remplaçant qui commence aujourd'hui n'est prévenu qu'une fois, par replacement-started.
    if (pourAutrui) prevenirDuGeste(moteur, x, session, 'Déclaré', commence ? [absent] : [absent, replacement]);
    if (commence) annoncer(moteur, x);
    return presenter(moteur, session, moteur.magasin.lire(TABLE, x.id));
  });
}

/** POST /api/replacements/{id}/stop : la personne absente, son remplaçant ou un gestionnaire d'un module visé y met fin. */
export function arreter(moteur, session, id) {
  return moteur.magasin.transaction(() => {
    const x = moteur.magasin.lire(TABLE, id);
    if (!x || !(concerne(session, x) || gere(moteur, session, x))) introuvable('remplacement inconnu');
    if (!['active', 'upcoming'].includes(statutDe(moteur, x))) refuser(409, 'conflict', 'ce remplacement est déjà terminé');
    const arrete = { ...x, stoppedBy: session.login, stoppedAt: moteur.instant() };
    moteur.magasin.remplacer(TABLE, arrete);
    prevenirDuGeste(moteur, arrete, session, 'Arrêté', [x.absent, x.replacement]);
    return presenter(moteur, session, arrete);
  });
}

// ---------------------------------------------------------------- notifications (décision D12)

const variables = (moteur, x) => ({ _absent: moteur.nomDe(x.absent), _replacement: moteur.nomDe(x.replacement), _from: x.from, _to: x.to });

/** replacement-changed : aux personnes concernées par un geste, sauf à qui l'a fait. */
function prevenirDuGeste(moteur, x, session, geste, logins) {
  for (const to of logins.filter((l) => l !== session.login)) {
    faits.notifier(moteur, { to, template: 'replacement-changed', donnees: {}, extra: { ...variables(moteur, x), _change: geste, _by: moteur.nomDe(session.login) } });
  }
}

/** replacement-started : au remplaçant, une seule fois, le premier jour ; dit combien de demandes l'attendent déjà. */
function annoncer(moteur, x) {
  const session = moteur.annuaire.has(x.replacement) ? moteur.session(x.replacement) : null;
  const attendues = session ? flux.taches(moteur, session).filter((t) => t.onBehalfOf?.login === x.absent).length : 0;
  moteur.magasin.remplacer(TABLE, { ...x, announced: true });
  faits.notifier(moteur, { to: x.replacement, template: 'replacement-started', donnees: {}, extra: { ...variables(moteur, x), _pending: attendues } });
}

/** Annonce les remplacements entrés dans leur période depuis le dernier passage (moteur.passage). */
export function annoncerLesDebuts(moteur) {
  if (!avecRemplacements(moteur)) return;
  moteur.magasin.transaction(() => {
    for (const x of lignes(moteur).filter((y) => !y.announced && enCours(moteur, y))) annoncer(moteur, x);
  });
}
