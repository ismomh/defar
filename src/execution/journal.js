// Journal des modifications (docs/conception-journal-probant.md, J1 à J6 ; docs/execution.md, « Journal des
// modifications ») : table _changes, en ajout seul, pour les entités suivies (behaviors.history) et leurs compositions.
// Une entrée par écriture acceptée : création, modification (les seuls attributs changés, avant et après), suppression.
// Elle est écrite dans la transaction de l'écriture, donc annulée avec elle, et fige la personne, ses rôles, les
// libellés et la clé métier. Un chargement de données n'y écrit rien. L'historique (historique.js) garde les actes du
// cycle de vie ; ici, les valeurs.
import { createHash } from 'node:crypto';
import { estObjet, entierLu } from './commun.js';
import { interdit, introuvable, mauvaiseRequete } from './probleme.js';
import * as organisation from './organisation.js';
import { TAILLE_MAXIMALE, TAILLE_PAR_DEFAUT, parUneAction, personne, remplacee, rolesFiges } from './historique.js';

export const TABLE = '_changes';

/** Sortes d'entrées d'un enregistrement que le paramètre kind peut retenir. */
export const SORTES = ['created', 'updated', 'deleted'];

const A_UN = new Set(['manyToOne', 'oneToOne']);

/** Le journal suit-il l'entité (behaviors.history, étendu à ses compositions par la résolution) ? */
export const estSuivie = (moteur, ref) => moteur.modele.entities[ref]?.behaviors.history === true;

/** L'attribut tait-il ses valeurs (J4) : masqué, spécimen de signature, ou marqué historyValues: false ? */
export const valeursTues = (m) => Boolean(m.hidden || m.renderOnly || m.historyValues === false);

// ---------------------------------------------------------------- écriture

const texteTu = (m) => Boolean(m.renderOnly || m.historyValues === false);

/** L'attribut d'affichage donne-t-il à lire une valeur tue, lui-même ou par son calcul ? */
function affichageTu(moteur, ref) {
  const { display, members } = moteur.modele.entities[ref];
  if (!display || !members[display]) return false;
  return moteur.dependances(ref, display).some((nom) => (members[nom] ? texteTu(members[nom]) : Object.values(members).some(texteTu)));
}

/** Libellé d'un enregistrement au moment de l'acte ; null s'il donnerait à lire une valeur tue. */
const libelle = (moteur, ref, enr) => (affichageTu(moteur, ref) ? null : moteur.affichage(ref, enr));

/** Valeur gardée : un lien avec son libellé du moment ; un fichier par son nom et son empreinte ; sinon telle quelle. */
function figer(moteur, m, v) {
  if (v === null || v === undefined) return null;
  if (m.kind === 'relation') {
    const lier = (id) => {
      const cible = moteur.magasin.lire(m.target, id);
      return { id, label: cible ? libelle(moteur, m.target, cible) : null };
    };
    return A_UN.has(m.relation) ? lier(v) : v.map(lier);
  }
  if (m.type === 'file' || m.type === 'image') {
    const fichier = moteur.magasin.lire('_files', v.id);
    return { name: v.name, sha256: fichier ? createHash('sha256').update(Buffer.from(fichier.content, 'base64')).digest('hex') : null };
  }
  return structuredClone(v);
}

/** Valeurs changées entre deux états, dans l'ordre du modèle ; apres null : les dernières valeurs d'une suppression. */
function differences(moteur, ref, avant, apres, sauf) {
  const e = moteur.modele.entities[ref];
  const changes = moteur.changements(ref, avant, apres ?? {});
  return Object.entries(e.members).filter(([nom]) => changes.has(nom) && nom !== sauf).map(([nom, m]) => {
    const commun = { name: nom, label: m.label ?? nom };
    if (valeursTues(m)) return { ...commun, concealed: true };
    return { ...commun, before: figer(moteur, m, avant?.[nom]), ...(apres ? { after: figer(moteur, m, apres[nom]) } : {}) };
  });
}

/** Compositions dont les éléments sont de l'entité : [{ entity, member, inverse }], inverse : le lien de l'élément vers son parent. */
const compositionsVers = (moteur, ref) => Object.entries(moteur.modele.entities).flatMap(([entity, e]) => Object.entries(e.members)
  .filter(([, m]) => m.kind === 'relation' && m.composition && m.inverse && m.target === ref)
  .map(([member, m]) => ({ entity, member, inverse: m.inverse })));

/** Enregistrements qui contiennent celui-ci, du plus proche au plus lointain : [{ entity, id, label, member }], member : la composition qui le contient. */
function contenants(moteur, ref, enr) {
  const trouves = [];
  let courant = { ref, enr };
  while (courant) {
    const { ref: r, enr: x } = courant;
    courant = null;
    for (const { entity, member, inverse } of compositionsVers(moteur, r)) {
      const parent = x[inverse] ? moteur.magasin.lire(entity, x[inverse]) : null;
      if (!parent) continue;
      trouves.push({ entity, id: parent.id, label: libelle(moteur, entity, parent), member });
      courant = { ref: entity, enr: parent };
      break;
    }
  }
  return trouves;
}

/**
 * Consigne une écriture acceptée, dans la transaction en cours. auteur : la personne au nom de qui le système écrit un
 * enregistrement contenu ; roles : ceux qui permettent l'acte ; transition : celle qui change ces valeurs ; reprise :
 * { reprise, lot }. Une modification qui ne change aucune valeur n'écrit rien.
 */
function consigner(moteur, ref, kind, avant, apres, session, { auteur = null, roles = [], transition = null, pour = null, reprise = null } = {}) {
  if (moteur.chargementEnCours || !estSuivie(moteur, ref)) return;
  const e = moteur.modele.entities[ref];
  let values;
  if (kind === 'updated') {
    values = differences(moteur, ref, avant, apres, transition?.champEtat);
    if (!values.length) return;
  } else if (kind === 'deleted' && !e.behaviors.softDelete) values = differences(moteur, ref, avant, null);
  const enr = apres ?? avant;
  const acte = parUneAction(moteur, session);
  const qui = session.systeme && auteur && !auteur.systeme ? auteur : acte.session;
  const parents = contenants(moteur, ref, enr);
  const source = reprise ? { source: 'import', import: reprise.reprise.id, importLabel: reprise.reprise.label, run: reprise.lot }
    : acte.traces.action ? { source: 'action', ...acte.traces }
      : qui.systeme ? { ...(moteur.origineDuSysteme ?? { source: 'system' }) } : { source: 'user' };
  const entree = {
    entity: ref,
    record: enr.id,
    kind,
    key: e.key && !valeursTues(e.members[e.key]) ? enr[e.key] ?? null : null,
    label: libelle(moteur, ref, enr),
    parents,
    transition: transition?.id,
    transitionLabel: transition?.label,
    onBehalfOf: remplacee(moteur, pour),
    roles: rolesFiges(moteur, qui, roles),
    values,
    at: moteur.instant(),
    by: personne(moteur, qui),
    ...source,
  };
  ecrire(moteur, [Object.fromEntries(Object.entries(entree).filter(([, v]) => v !== undefined))]);
}

/** Écrit des entrées, ou les met de côté si une écriture qui les contient n'a pas encore écrit la sienne (differer). */
export function ecrire(moteur, entrees) {
  if (moteur.journalDiffere) { moteur.journalDiffere.push(...entrees); return; }
  for (const x of entrees) moteur.magasin.inserer(TABLE, { id: `modification-${moteur.magasin.sequence + 1}`, ...x });
}

/** Exécute fn en mettant de côté les entrées des enregistrements contenus, à écrire après celle du parent. */
export function differer(moteur, fn) {
  const precedent = moteur.journalDiffere;
  const contenus = [];
  moteur.journalDiffere = contenus;
  try {
    return { resultat: fn(), contenus };
  } finally {
    moteur.journalDiffere = precedent;
  }
}

export const creation = (moteur, ref, enr, session, options) => consigner(moteur, ref, 'created', null, enr, session, options);
export const modification = (moteur, ref, avant, apres, session, options) => consigner(moteur, ref, 'updated', avant, apres, session, options);
export const suppression = (moteur, ref, enr, session, options) => consigner(moteur, ref, 'deleted', enr, null, session, options);

/** Consigne un export d'un tableau de l'entité (J9) : la personne, l'écran, le format, le nombre de lignes, les attributs filtrés. */
export function exportation(moteur, ref, session, { screen, screenLabel, format, lines, filters, search }) {
  if (!estSuivie(moteur, ref)) return;
  const roles = moteur.rolesSur(session, ref).filter((r) => r.droits.access !== 'none').map((r) => r.role);
  moteur.magasin.transaction(() => ecrire(moteur, [{
    entity: ref, record: null, kind: 'exported', parents: [], screen, screenLabel, format, lines, filters, search,
    ...(roles.length ? { roles: rolesFiges(moteur, session, roles) } : {}),
    at: moteur.instant(), by: personne(moteur, session), source: 'user',
  }]));
}

// ---------------------------------------------------------------- lecture

/** Un rôle de la session lit-il les modifications de l'entité (droit history) ? */
export const lecteur = (moteur, session, ref) => estSuivie(moteur, ref) && (session.systeme || moteur.rolesSur(session, ref).some((r) => r.droits.history));

/** Paramètres order et kind, contrôlés avant tout accès. */
function parametres(requete, sortes) {
  const order = requete.order ?? 'asc';
  if (order !== 'asc' && order !== 'desc') mauvaiseRequete('order admis : asc ou desc');
  const lues = requete.kind === undefined ? sortes : String(requete.kind).split(',').map((x) => x.trim()).filter(Boolean);
  if (!lues.length || lues.some((x) => !sortes.includes(x))) mauvaiseRequete(`kind admis : ${sortes.join(', ')}, séparés par des virgules`);
  return { desc: order === 'desc', sortes: new Set(lues) };
}

const exigerSuivie = (moteur, ref) => {
  if (!estSuivie(moteur, ref)) introuvable(`les modifications de « ${moteur.modele.entities[ref].name} » ne sont pas suivies`);
};

function paginer(entrees, desc, requete, presenter) {
  if (desc) entrees.reverse();
  const size = Math.min(Math.max(entierLu(requete.size) || TAILLE_PAR_DEFAUT, 1), TAILLE_MAXIMALE);
  const page = Math.max(entierLu(requete.page) || 1, 1);
  return { items: entrees.slice((page - 1) * size, page * size).map(presenter), page, size, total: entrees.length };
}

const parentServi = ([{ member: _member, ...parent }]) => parent;

/** Forme servie (docs/contrat-api.md, « Journal des modifications ») ; admise(ref, nom, m) : le lecteur lit-il ce membre ? */
function servir(moteur, session, entree, admise, roles) {
  const { id: _id, _seq, parents, values, ...reste } = entree;
  const { kind, entity, record, key, label, at, by, source, ...propres } = reste;
  const membres = moteur.modele.entities[entity].members;
  // Une plusieurs-plusieurs ne cite que ses cibles vivantes et visibles, comme la fiche (décision 9d du cloisonnement).
  const visibles = (m, v) => (Array.isArray(v) && m.kind === 'relation' ? v.filter((x) => {
    const cible = moteur.magasin.lire(m.target, x.id);
    return cible && !cible._deleted && moteur.cibleVisible(session, m.target, cible, roles);
  }) : v);
  const lues = values?.filter((x) => membres[x.name] && !membres[x.name].hidden && admise(entity, x.name)).map((x) => {
    if (x.concealed) return x;
    const sortie = { ...x, before: visibles(membres[x.name], x.before) };
    if (Object.hasOwn(x, 'after')) sortie.after = visibles(membres[x.name], x.after);
    return sortie;
  });
  return {
    kind, entity, ...(record === null ? {} : { record: { id: record, key, label } }),
    ...(parents.length ? { parent: parentServi(parents) } : {}),
    ...propres,
    ...(lues ? { values: lues } : {}),
    at, by, source,
  };
}

/** Entrées d'un enregistrement et de ceux qu'il contient, dans l'ordre des écritures. */
const entreesDe = (moteur, ref, id) => moteur.magasin.tous(TABLE)
  .filter((x) => (x.entity === ref && x.record === id) || x.parents.some((p) => p.entity === ref && p.id === id));

/**
 * GET …/{id}/_changes : l'enregistrement est lu comme sa fiche (404, ou 403 sans aucun droit sur l'entité), et un des
 * rôles qui le montrent à la personne lui donne le droit history (403 sinon, ancien approbateur compris).
 */
export function lire(moteur, session, ref, id, requete = {}) {
  exigerSuivie(moteur, ref);
  const { desc, sortes } = parametres(requete, SORTES);
  const { acces } = moteur.visible(session, ref, id);
  if (!session.systeme && !acces.roles.some((r) => r.droits.history)) interdit('vous ne pouvez pas lire les modifications de cet enregistrement');
  const admise = (entity, nom) => entity !== ref || acces.niveau(nom) !== 'none';
  // Ce qu'il contient se lit par la composition qui le porte : illisible pour la personne, elle l'est ici aussi.
  const lisible = (x) => x.entity === ref || acces.niveau(x.parents.find((p) => p.entity === ref && p.id === id)?.member) !== 'none';
  return paginer(entreesDe(moteur, ref, id).filter((x) => sortes.has(x.kind) && lisible(x)), desc, requete, (x) => servir(moteur, session, x, admise, acces.roles));
}

/** Rôles de la session qui lisent les modifications de toute l'entité : droit history, sans filtre, sur toutes les structures. */
function rolesSansLimite(moteur, session, ref) {
  const cloisonnee = Boolean(organisation.cheminDe(moteur.modele, ref));
  return moteur.rolesSur(session, ref).filter(({ role, droits }) => droits.history && !droits.filter
    && (!cloisonnee || moteur.modele.moduleRoles[role].scope === 'all'));
}

/** La session lit-elle les suppressions et les exports de l'entité (entityChanges de /api/meta/app) ? */
export const lecteurDeLEntite = (moteur, session, ref) => estSuivie(moteur, ref) && (session.systeme || rolesSansLimite(moteur, session, ref).length > 0);

/** Sortes d'entrées que la route de l'entité sert : celles qui n'ont plus, ou pas, d'enregistrement à relire. */
export const SORTES_DE_L_ENTITE = ['deleted', 'exported'];

/** GET /api/data/{module}/{Entité}/_changes?kind=deleted,exported : suppressions, dont la portée ne se calcule plus, et exports (J6, J9). */
export function lireDeLEntite(moteur, session, ref, requete = {}) {
  exigerSuivie(moteur, ref);
  if (requete.kind === undefined) mauvaiseRequete(`kind est obligatoire : ${SORTES_DE_L_ENTITE.join(', ')} ; les autres entrées se lisent par enregistrement`);
  const { desc, sortes } = parametres(requete, SORTES_DE_L_ENTITE);
  moteur.exigerDroitSurEntite(session, ref);
  const roles = rolesSansLimite(moteur, session, ref);
  if (!session.systeme && !roles.length) interdit('vous ne pouvez pas lire les suppressions ni les exports de cette entité');
  const admise = (_entity, nom) => session.systeme || roles.some(({ droits }) => (droits.attributes[nom] ?? droits.access) !== 'none');
  const entrees = moteur.magasin.tous(TABLE).filter((x) => x.entity === ref && sortes.has(x.kind));
  return paginer(entrees, desc, requete, (x) => servir(moteur, session, x, admise, roles));
}

/**
 * Entrées observées à l'essai (constat changes d'un scénario), sans contrôle de droits, même d'un enregistrement
 * supprimé ; un enregistrement lié y porte aussi sa clé métier, comme dans values.
 */
export function observer(moteur, ref, id) {
  const avecCle = (m, v) => {
    if (Array.isArray(v)) return v.map((x) => avecCle(m, x));
    if (!estObjet(v)) return v;
    const cle = moteur.modele.entities[m.target].key;
    return { ...v, key: cle ? moteur.magasin.lire(m.target, v.id)?.[cle] ?? null : null };
  };
  return entreesDe(moteur, ref, id).map(({ id: _id, _seq, parents, record, key, label, values, ...x }) => ({
    ...x,
    record: { id: record, key, label },
    ...(parents.length ? { parent: parentServi(parents) } : {}),
    ...(values ? { values: values.map((c) => {
      const m = moteur.modele.entities[x.entity].members[c.name];
      if (c.concealed || m?.kind !== 'relation') return c;
      return { ...c, before: avecCle(m, c.before), ...(Object.hasOwn(c, 'after') ? { after: avecCle(m, c.after) } : {}) };
    }) } : {}),
  }));
}
