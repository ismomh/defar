// Reprise de données dans le moteur de référence (docs/conception-reprise.md, sections 7 à 9 ; docs/execution.md,
// « Reprise de données ») : contrôle à blanc d'un lot (un fichier CSV ou xlsx), puis application tout ou rien du même
// fichier sur le même modèle. Chemin propre, distinct du chargement des jeux de données (décision 15) :
//
// - chaque ligne est jugée derrière un point de reprise du magasin : une ligne refusée n'annule pas les autres pendant
//   le contrôle ; l'application, elle, est annulée au moindre refus ;
// - l'unicité (attributs et contraintes unique) se juge par des index tenus pour le lot, bâtis une fois par table à
//   partir du magasin (option unicite de Moteur.valider), et les clés des relations se résolvent par des index aussi ;
// - les valeurs par défaut s'évaluent avec la session du système ; l'audit, le périmètre et les gardes de
//   l'organisation sont ceux de l'opérateur ; les membres d'état admis et les membres readOnly s'écrivent ;
// - aucune transition n'est franchie : ni onComplete, ni événement, ni notification ; un circuit s'ouvre seulement avec
//   openCircuits, sans bruit, son auteur écarté des approbateurs ;
// - le lot (« checked », « applied », « rejected ») et ses lignes s'écrivent dans les tables _imports et _import_lines,
//   hors de la transaction du lot (le contrôle à blanc est une transaction annulée) ; la marque _import d'un
//   enregistrement se lit par ses lignes de lot appliqué.
import { createHash } from 'node:crypto';
import { lireLot, TAILLE_MAX_DU_LOT } from '../tableur/lecture.js';
import { ouvrirClasseur } from '../tableur/xlsx.js';
import { ErreurDeLot } from '../tableur/erreurs.js';
import { cleCanonique } from '../cles.js';
import { Probleme, refuser, interdit, introuvable, mauvaiseRequete } from './probleme.js';
import { estObjet, vide, entierLu } from './commun.js';
import * as flux from './workflow.js';
import * as historique from './historique.js';
import * as numerotation from './numerotation.js';
import * as organisation from './organisation.js';
import { cleDeCompteur, relireNumero } from '../numerotation.js';

export const TABLE_LOTS = '_imports';
export const TABLE_LIGNES = '_import_lines';

/** Marque d'un corps multipart reçu par le serveur (champ file : name, contentType, content en base64). */
export const MULTIPART = Symbol.for('defar.multipart');

const A_UN = new Set(['manyToOne', 'oneToOne']);
const TAILLE_PAR_DEFAUT = 200;
const TAILLE_MAXIMALE = 200;
const NIVEAUX = { none: 0, read: 1, write: 2 };

/** Le modèle déclare-t-il une reprise ? (les routes ne sont servies qu'alors) */
export const avecReprises = (moteur) => Object.keys(moteur.modele.imports ?? {}).length > 0;

/** L'entité est-elle visée par une reprise (sa lecture porte alors _import) ? */
export function entiteVisee(moteur, ref) {
  moteur.entitesReprises ??= new Set(Object.values(moteur.modele.imports ?? {}).map((r) => r.entity));
  return moteur.entitesReprises.has(ref);
}

/** Empreinte sha256 du modèle résolu (une application refuse un lot contrôlé sur un autre modèle). */
function empreinteDuModele(moteur) {
  moteur.empreinteDuModele ??= createHash('sha256').update(JSON.stringify(moteur.modele)).digest('hex');
  return moteur.empreinteDuModele;
}

/** Date-heure ISO 8601 avec fuseau (Z ou ±hh:mm), seule forme admise pour la fin de la fenêtre. */
const INSTANT_AVEC_FUSEAU = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Fenêtre de reprise (docs/conception-reprise.md, section 9) : à l'essai, ouverte, sauf importClosed ; hors de l'essai,
 * jusqu'à l'instant DEFAR_REPRISE_DE_DONNEES_JUSQUA (date-heure ISO 8601 avec fuseau), fermée sans lui. Une valeur
 * sans fuseau ou une date seule garde la fenêtre fermée : son instant dépendrait de l'horloge de la machine.
 */
export function fenetre(moteur) {
  if (moteur.modeEssai) return { open: !moteur.repriseFermee, until: null };
  const brut = process.env.DEFAR_REPRISE_DE_DONNEES_JUSQUA;
  const fin = brut && INSTANT_AVEC_FUSEAU.test(brut.trim()) ? Date.parse(brut.trim()) : NaN;
  if (!Number.isFinite(fin)) return { open: false, until: null };
  return { open: moteur.maintenant() < fin, until: new Date(fin).toISOString().replace('.000Z', 'Z') };
}

/** Reprises que citent les rôles de la session (après for), dans l'ordre du modèle. */
export function permises(moteur, session) {
  if (!session || session.systeme) return [];
  const citees = new Set((session.roles ?? []).flatMap((r) => moteur.modele.moduleRoles[r]?.imports ?? []));
  return Object.keys(moteur.modele.imports ?? {}).filter((id) => citees.has(id));
}

function definition(moteur, module, nom) {
  const id = `${module}:${nom}`;
  const r = moteur.modele.imports?.[id];
  if (!r) introuvable(`reprise inconnue : ${id}`);
  return { id, r };
}

/** Rôles de la session qui écrivent l'entité visée pour la reprise (sans for, portée all, sans filter, write, create). */
function rolesEcrivains(moteur, session, r) {
  return (session.roles ?? []).flatMap((role) => {
    const def = moteur.modele.moduleRoles[role];
    const droits = def?.entities?.[r.entity];
    if (!droits || def.for !== undefined || (def.scope !== undefined && def.scope !== 'all') || droits.filter) return [];
    if (droits.access !== 'write' || !droits.create || (r.onExisting === 'update' && !droits.update)) return [];
    return [{ role, droits }];
  });
}

/** Contrôles 2 de la section 7 : rubrique, rôle écrivain, membres repris en écriture. Rend les rôles écrivains. */
function exigerDroits(moteur, session, id, r) {
  if (!permises(moteur, session).includes(id)) interdit(`vous ne pouvez pas lancer la reprise « ${r.label} »`);
  const ecrivains = rolesEcrivains(moteur, session, r);
  if (!ecrivains.length) interdit(`la reprise « ${r.label} » demande un rôle sans réserve de structure, de portée all et sans filtre, qui crée${r.onExisting === 'update' ? ' et modifie' : ''} « ${moteur.modele.entities[r.entity].label.plural} »`);
  const e = moteur.modele.entities[r.entity];
  const etats = new Set(Object.keys(r.states ?? {}));
  const colonnes = Object.entries(r.columns).map(([texte, c]) => [c.member, texte]);
  const membres = [...colonnes, ...Object.keys(r.constants ?? {}).map((m) => [m, null]), ...(r.lines ? [[r.lines.relation, null]] : [])];
  for (const [nom, texte] of membres) {
    const m = e.members[nom];
    if (!m || etats.has(nom) || m.readOnly) continue;
    let n = 0;
    for (const { droits } of ecrivains) n = Math.max(n, NIVEAUX[droits.attributes?.[nom] ?? droits.access]);
    if (n < NIVEAUX.write) {
      throw new Probleme(403, 'attribute-not-writable', `« ${m.label} »${texte ? ` (colonne « ${texte} »)` : ''} ne se saisit pas : la reprise ne l'écrit pas`, [{ ...(texte ? { column: texte } : {}), path: nom, code: 'attribute-not-writable', message: `« ${m.label} » ne se saisit pas` }]);
    }
  }
  return ecrivains;
}

/** Octets du fichier reçu (multipart, champ file) : 400 sans lui, 413 au-delà de 10 Mio. */
function fichierRecu(corps) {
  if (!estObjet(corps) || corps[MULTIPART] !== true || typeof corps.content !== 'string' || typeof corps.name !== 'string') {
    mauvaiseRequete('le fichier se dépose en multipart/form-data, dans le champ file');
  }
  const octets = Buffer.from(corps.content, 'base64');
  if (octets.length > TAILLE_MAX_DU_LOT) refuser(413, 'bad-request', `le fichier pèse ${octets.length} octets : un lot pèse au plus 10 Mio ; découpez-le`);
  return octets;
}

// ---------------------------------------------------------------- lecture du lot

/** Description de lecture d'une colonne (src/tableur/conversions.js) pour un membre du modèle résolu. */
function descripteur(moteur, ref, colonne, etats) {
  const m = moteur.modele.entities[ref].members[colonne.member];
  const formats = Object.fromEntries(['dateFormat', 'decimal', 'thousands', 'true', 'false', 'values', 'split'].filter((k) => colonne[k] !== undefined).map((k) => [k, colonne[k]]));
  if (m.kind === 'relation') {
    const cible = moteur.modele.entities[m.target];
    const t = cible.members[cible.key]?.type;
    return { member: colonne.member, type: A_UN.has(m.relation) ? 'relation' : 'relations', key: t === 'integer' ? 'integer' : t === 'date' ? 'date' : 'text', ...formats };
  }
  if (m.type === 'enum') return { member: colonne.member, type: etats.has(colonne.member) ? 'state' : 'enum', enum: moteur.modele.enums[m.enum]?.values ?? [], ...formats };
  const tels = ['text', 'email', 'phone', 'url', 'integer', 'decimal', 'amount', 'date', 'datetime', 'time', 'boolean'];
  return { member: colonne.member, type: tels.includes(m.type) ? m.type : 'text', ...formats };
}

/** Lit le lot : { premiere, lignes (seconde feuille) | null, ignoredColumns, lines } ; lève une ErreurDeLot. */
function lire(moteur, r, octets) {
  const etats = new Set(Object.keys(r.states ?? {}));
  const colonnes = Object.fromEntries(Object.entries(r.columns).map(([t, c]) => [t, descripteur(moteur, r.entity, c, etats)]));
  const classeur = r.source.format === 'xlsx' && r.lines ? ouvrirClasseur(octets) : null;
  const premiere = lireLot(octets, r.source, colonnes, { fuseau: moteur.fuseau, classeur });
  let lignes = null;
  if (r.lines) {
    const l = r.lines;
    const entite = l.entity;
    const desc = Object.fromEntries(Object.entries(l.columns).map(([t, c]) => [t, descripteur(moteur, entite, c, new Set())]));
    // Colonne parent : lue comme la colonne de l'identité de la première feuille, rangée sous son en-tête.
    const { member: _m, ...parent } = colonnes[l.parent];
    desc[l.parent] = parent;
    lignes = lireLot(octets, { format: 'xlsx', sheet: l.sheet, headerRow: l.headerRow ?? 1 }, desc, { fuseau: moteur.fuseau, classeur });
  }
  return { premiere, lignes };
}

// ---------------------------------------------------------------- index du lot

/** Clé d'index d'une liste de valeurs enregistrées. */
const cleDIndex = (valeurs) => JSON.stringify(valeurs.map((v) => v ?? null));

/**
 * Juge d'unicité de la reprise (décision 15) : par table, un index par attribut unique et par contrainte unique,
 * bâti une fois depuis le magasin (enregistrements non supprimés), tenu ensuite au fil des lignes acceptées.
 * prise(ref, champs, valeurs, id) : un autre enregistrement que id porte-t-il ces valeurs ? Même résultat que le
 * parcours autres() de Moteur.valider.
 */
export class JugeDUnicite {
  constructor(moteur) {
    this.moteur = moteur;
    this.tables = new Map(); // ref → Map(champs joints → Map(clé → Set d'identifiants))
  }

  champsUniques(ref) {
    const e = this.moteur.modele.entities[ref];
    const listes = Object.entries(e.members).filter(([, m]) => m.kind === 'attribute' && m.unique && !m.computed).map(([nom]) => [nom]);
    for (const c of e.constraints ?? []) if (c.rule === 'unique') listes.push(c.fields);
    return listes;
  }

  index(ref) {
    let t = this.tables.get(ref);
    if (t) return t;
    t = new Map(this.champsUniques(ref).map((champs) => [champs.join(','), new Map()]));
    this.tables.set(ref, t);
    for (const x of this.moteur.magasin.tous(ref)) if (!x._deleted) this.ajouter(ref, x);
    return t;
  }

  ajouter(ref, enr) {
    for (const champs of this.champsUniques(ref)) {
      const valeurs = champs.map((n) => enr[n] ?? null);
      if (valeurs.some((v) => vide(v))) continue;
      const parCle = this.index(ref).get(champs.join(','));
      const cle = cleDIndex(valeurs);
      if (!parCle.has(cle)) parCle.set(cle, new Set());
      parCle.get(cle).add(enr.id);
    }
  }

  retirer(ref, enr) {
    for (const champs of this.champsUniques(ref)) {
      this.index(ref).get(champs.join(','))?.get(cleDIndex(champs.map((n) => enr[n] ?? null)))?.delete(enr.id);
    }
  }

  prise(ref, champs, valeurs, id) {
    const parCle = this.index(ref).get(champs.join(','));
    const ids = parCle?.get(cleDIndex(valeurs));
    if (!parCle) return this.moteur.magasin.tous(ref).some((x) => !x._deleted && x.id !== id && cleDIndex(champs.map((n) => x[n])) === cleDIndex(valeurs));
    return Boolean(ids && [...ids].some((x) => x !== id));
  }
}

/** Index des clés métier d'une table (forme canonique → identifiant), bâti une fois, complété par les créations du lot. */
class IndexDesCles {
  constructor(moteur) { this.moteur = moteur; this.tables = new Map(); }

  table(ref) {
    let t = this.tables.get(ref);
    if (t) return t;
    t = new Map();
    this.tables.set(ref, t);
    const e = this.moteur.modele.entities[ref];
    if (e?.key) for (const x of this.moteur.magasin.tous(ref)) if (!x._deleted) { const c = this.moteur.cleDe(ref, x[e.key]); if (c !== null) t.set(c, x.id); }
    return t;
  }

  trouver(ref, cle) { return this.table(ref).get(cle) ?? null; }

  ajouter(ref, enr) {
    const e = this.moteur.modele.entities[ref];
    if (!e?.key) return;
    const c = this.moteur.cleDe(ref, enr[e.key]);
    if (c !== null) this.table(ref).set(c, enr.id);
  }
}

// ---------------------------------------------------------------- journal et marque

/** Marque _import d'un enregistrement : le dernier lot appliqué qui l'a écrit (créé ou modifié), ou null. */
export function marqueDe(moteur, ref, id) {
  const lignes = moteur.magasin.tous(TABLE_LIGNES);
  for (let i = lignes.length - 1; i >= 0; i--) {
    const l = lignes[i];
    if (l.record === id && l.entity === ref && l.applied && (l.outcome === 'created' || l.outcome === 'updated')) {
      return { import: l.import, label: l.label, run: l.run, outcome: l.outcome, at: l.at, by: { ...l.by } };
    }
  }
  return null;
}

/**
 * Dernières écritures d'une entité par un lot appliqué, bâties une fois par lot en un parcours du journal :
 * Map identifiant → dernière ligne created ou updated (reprise, version et nombre d'entrées d'historique écrits).
 */
function dernieresEcritures(moteur, ref) {
  const dernieres = new Map();
  for (const l of moteur.magasin.tous(TABLE_LIGNES)) {
    if (l.entity === ref && l.applied && l.record && (l.outcome === 'created' || l.outcome === 'updated')) dernieres.set(l.record, l);
  }
  return dernieres;
}

/** Nombre d'entrées d'historique par enregistrement d'une entité (Map identifiant → nombre), en un parcours. */
function entreesDHistorique(moteur, ref) {
  const n = new Map();
  for (const x of moteur.magasin.tous(historique.TABLE)) if (x.entity === ref) n.set(x.record, (n.get(x.record) ?? 0) + 1);
  return n;
}

/**
 * Écrit (ou réécrit) le lot et ses lignes, hors de toute transaction du lot. Une ligne created ne cite son
 * enregistrement que dans un lot appliqué : ceux d'un contrôle à blanc ou d'une application refusée viennent d'une
 * transaction annulée, et leurs identifiants seront redonnés. Une ligne écrite d'un lot appliqué garde aussi le
 * nombre d'entrées d'historique de l'enregistrement : une décision d'étape, qui n'avance pas la version, le change
 * (garde modifie-depuis).
 */
function journaliser(moteur, lot, items, { applique }) {
  const m = moteur.magasin;
  const existant = m.lire(TABLE_LOTS, lot.id);
  if (existant) m.remplacer(TABLE_LOTS, lot); else m.inserer(TABLE_LOTS, lot);
  for (const l of m.tous(TABLE_LIGNES)) if (l.run === lot.id) m.retirer(TABLE_LIGNES, l.id);
  const entrees = applique ? entreesDHistorique(moteur, lot.entity) : null;
  items.forEach((it, i) => {
    const designe = it.outcome !== 'created' || applique;
    const ecrit = applique && (it.outcome === 'created' || it.outcome === 'updated');
    m.inserer(TABLE_LIGNES, {
      id: `${lot.id}-${i + 1}`, run: lot.id, import: lot.import, label: lot.label, entity: lot.entity,
      line: it.line, ...(it.sheet ? { sheet: it.sheet } : {}), outcome: it.outcome,
      record: designe ? it.record ?? null : null, version: designe ? it.version ?? null : null,
      ...(ecrit ? { history: entrees.get(it.record) ?? 0 } : {}),
      errors: it.errors, applied: applique, at: lot.appliedAt ?? lot.checkedAt, by: lot.by,
    });
  });
}

/** Ligne reprise (non refusée) qui porte au moins un avertissement : ce que compte warnings et rend le filtre warnings. */
const avecAvertissement = (l) => l.outcome !== 'rejected' && l.errors.some((x) => x.warning);

/** Lot tel que le rend l'API : en-tête, comptes, et une page de ses lignes (outcome : rejected par défaut, ou all). */
function servirLot(moteur, lot, requete = {}) {
  const { entity: _e, modelSha256: _m, _seq, ...entete } = lot;
  const filtre = requete.outcome ?? 'rejected';
  const lignes = moteur.magasin.tous(TABLE_LIGNES).filter((l) => l.run === lot.id && (filtre === 'all' || l.outcome === filtre || (filtre === 'warnings' && avecAvertissement(l))));
  const size = Math.min(Math.max(entierLu(requete.size) || TAILLE_PAR_DEFAUT, 1), TAILLE_MAXIMALE);
  const page = Math.max(entierLu(requete.page) || 1, 1);
  const items = lignes.slice((page - 1) * size, page * size).map((l) => ({
    line: l.line, ...(l.sheet ? { sheet: l.sheet } : {}), outcome: l.outcome, ...(l.record ? { record: l.record } : {}), errors: l.errors.map((x) => ({ ...x })),
  }));
  return { ...entete, items, page, size, total: lignes.length };
}

// ---------------------------------------------------------------- jugement

/** Erreur d'une ligne : { column, path, code, message } (column omise si aucune colonne ne porte le membre). */
const erreur = (column, path, code, message, plus = {}) => ({ ...(column ? { column } : {}), path, code, message, ...plus });

/** Valeur enregistrée d'un membre repris, relations résolues en identifiants ; { erreur } si une clé est inconnue. */
function resoudre(moteur, ref, nom, valeur, cles) {
  const m = moteur.modele.entities[ref].members[nom];
  if (m.kind !== 'relation' || valeur === null || valeur === undefined) return { valeur };
  const une = (cle) => {
    const canonique = moteur.cleDe(m.target, cle) ?? (typeof cle === 'string' ? cle : null);
    return canonique === null ? null : cles.trouver(m.target, canonique);
  };
  if (Array.isArray(valeur)) {
    const ids = valeur.map(une);
    const absente = valeur.find((_, i) => ids[i] === null);
    return absente !== undefined ? { erreur: absente } : { valeur: ids };
  }
  const id = une(valeur);
  return id === null ? { erreur: valeur } : { valeur: id };
}

/** Comparaison de deux valeurs enregistrées (canoniques). */
const egales = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Valeur du fichier égale à la valeur enregistrée d'un membre repris. Une référence séquentielle vide dans le fichier
 * égale un numéro déjà attribué : une reprise n'efface jamais un numéro, et rejouer le lot qui l'a fait attribuer ne
 * change rien (décision 9).
 */
const egaleALEnregistre = (m, enregistree, lue) => egales(enregistree, lue) || (Boolean(m?.sequence) && vide(lue) && !vide(enregistree));

/**
 * Juge toutes les lignes d'un lot dans la transaction en cours (contrôle à blanc ou application). Rend { items,
 * counts }. Chaque ligne derrière un point de reprise : refusée, elle ne laisse rien.
 */
function jugerLot(moteur, session, id, r, lu, contexte) {
  const e = moteur.modele.entities[r.entity];
  const colonneDe = new Map(Object.entries(r.columns).map(([t, c]) => [c.member, t]));
  const constantes = r.constants ?? {};
  const etatsAdmis = r.states ?? {};
  const exemptions = { notInPast: new Set(r.exempt?.notInPast ?? []), rules: new Set(r.exempt?.rules ?? []) };
  const juge = new JugeDUnicite(moteur);
  const cles = new IndexDesCles(moteur);
  const membresRepris = [...new Set([...Object.values(r.columns).map((c) => c.member), ...Object.keys(constantes)])];
  const w = (moteur.workflowsDe.get(r.entity) ?? [])[0] ?? null;
  const chemin = organisation.cheminDe(moteur.modele, r.entity);
  const l = r.lines;
  const relationLignes = l ? e.members[l.relation] : null;

  // Index du lot, bâtis avant toute écriture, donc hors de tout point de reprise : une ligne refusée, annulée par le
  // sien, ne doit rien y laisser (le juge d'unicité rend alors la même réponse que le parcours autres()).
  juge.index(r.entity);
  if (relationLignes) juge.index(relationLignes.target);
  const cibles = (ref, colonnes) => Object.values(colonnes).map((x) => moteur.modele.entities[ref].members[x.member]).filter((m) => m?.kind === 'relation').map((m) => m.target);
  for (const ref of new Set([r.entity, ...cibles(r.entity, r.columns), ...(l ? cibles(relationLignes.target, l.columns) : [])])) cles.table(ref);
  contexte.identites = new Map();
  for (const x of moteur.magasin.tous(r.entity)) if (!x._deleted) contexte.identites.set(cleDIndex(r.match.map((n) => x[n])), x.id);
  // Dernières écritures par une reprise et nombre d'entrées d'historique (garde de onExisting: update), lignes de
  // composition vivantes par parent, dans l'ordre (comparaison et remplacement) : un parcours chacun.
  contexte.dernieres = dernieresEcritures(moteur, r.entity);
  contexte.historiques = entreesDHistorique(moteur, r.entity);
  if (relationLignes) {
    contexte.composition = new Map();
    for (const x of moteur.magasin.tous(relationLignes.target)) {
      if (x._deleted || vide(x[relationLignes.inverse])) continue;
      if (!contexte.composition.has(x[relationLignes.inverse])) contexte.composition.set(x[relationLignes.inverse], []);
      contexte.composition.get(x[relationLignes.inverse]).push(x);
    }
  }

  // Seconde feuille : lignes par valeur d'identité du parent.
  const enfantsDe = new Map();
  const items = [];
  if (l) {
    const colonneEnfant = new Map(Object.entries(l.columns).map(([t, c]) => [c.member, t]));
    for (const row of lu.lignes.rows) {
      const parent = row.values?.[l.parent] ?? null;
      const cle = cleDIndex([parent]);
      if (!enfantsDe.has(cle)) enfantsDe.set(cle, []);
      enfantsDe.get(cle).push({ ...row, colonneDe: colonneEnfant });
    }
  }

  // Première passe : identités et clés du fichier (doublons, ordre des références internes, compteurs).
  const rows = lu.premiere.rows.map((row) => ({ ...row, valeurs: row.values ? { ...constantes, ...row.values } : null }));
  const identite = (row) => r.match.map((n) => row.valeurs?.[n] ?? null);
  const parIdentite = new Map();
  for (const row of rows) {
    if (!row.valeurs || identite(row).some(vide)) continue;
    const cle = cleDIndex(identite(row));
    parIdentite.set(cle, (parIdentite.get(cle) ?? 0) + 1);
  }
  // Compteurs des références séquentielles portés au plus grand rang repris, dans la transaction (décision 7).
  for (const [nom, m] of Object.entries(e.members)) {
    if (m.kind !== 'attribute' || !m.sequence || !colonneDe.has(nom)) continue;
    for (const row of rows) {
      const lu2 = relireNumero(m.sequence.format, row.valeurs?.[nom]);
      if (lu2) moteur.magasin.porterCompteur(cleDeCompteur(r.entity, nom, lu2.periode), lu2.n);
    }
  }
  // Ordre d'écriture : une ligne qui désigne par sa clé une autre ligne du fichier (même entité) vient après elle.
  const ordre = ordonner(moteur, r.entity, rows, colonneDe);

  const parLigne = new Map();
  const enfantsDeLaLigne = new Map(); // ligne de la première feuille → ses lignes de la seconde
  for (const { row, cycle } of ordre) {
    const item = { line: row.line, outcome: 'rejected', errors: [] };
    parLigne.set(row, item);
    if (cycle) { item.errors.push(cycle); continue; }
    if (row.errors) { item.errors.push(...row.errors.map((x) => erreur(x.column, x.path ?? '', x.code, x.message))); continue; }
    const enfants = l ? enfantsDe.get(cleDIndex([row.values?.[r.match[0]] ?? null])) ?? [] : [];
    if (l) { enfantsDe.delete(cleDIndex([row.values?.[r.match[0]] ?? null])); enfantsDeLaLigne.set(row, enfants); }
    const vides = r.match.filter((n) => vide(row.valeurs[n]));
    if (vides.length) {
      item.errors.push(...vides.map((n) => erreur(colonneDe.get(n), n, 'required', `l'identité de la ligne (« ${e.members[n].label} ») est vide`)));
      continue;
    }
    if (parIdentite.get(cleDIndex(identite(row))) > 1) {
      item.errors.push(erreur(colonneDe.get(r.match[0]), r.match[0], 'doublon', `une autre ligne du fichier a la même identité (${identite(row).join(', ')})`));
      continue;
    }
    const annuler = moteur.magasin.pointDeReprise();
    try {
      jugerLigne(moteur, session, { id, r, e, w, chemin, row, item, enfants, colonneDe, membresRepris, etatsAdmis, exemptions, juge, cles, relationLignes, contexte });
    } catch (x) {
      if (!(x instanceof Probleme)) throw x;
      item.errors.push(erreur(null, '', x.status === 403 ? 'forbidden' : x.code, x.message));
    }
    if (item.outcome === 'rejected') {
      annuler();
      delete item.record;
      delete item.version;
    }
  }
  // Lignes de la seconde feuille dont le parent est refusé, absent ou illisible : refusées (parent). Les erreurs
  // propres d'une ligne de la seconde feuille sont rendues sur la ligne de son parent (chemin lignes.<rang>.<membre>).
  const secondes = [];
  if (l) {
    for (const row of rows) {
      if (parLigne.get(row)?.outcome !== 'rejected') continue;
      for (const enfant of enfantsDeLaLigne.get(row) ?? []) {
        secondes.push({ line: enfant.line, sheet: l.sheet, outcome: 'rejected', errors: [erreur(l.parent, '', 'parent', `la ligne ${row.line} de la feuille principale, son parent, est refusée`)] });
      }
    }
    for (const restes of enfantsDe.values()) {
      for (const enfant of restes) {
        secondes.push({ line: enfant.line, sheet: l.sheet, outcome: 'rejected', errors: [erreur(l.parent, '', 'parent', enfant.values
          ? `aucune ligne lisible de la feuille principale n'a la valeur « ${enfant.values[l.parent] ?? ''} »`
          : 'la ligne est illisible : son parent ne se trouve pas')] });
      }
    }
    secondes.sort((a, b) => a.line - b.line);
  }
  const tous = [...rows.map((row) => parLigne.get(row)), ...secondes];
  const counts = { created: 0, updated: 0, unchanged: 0, rejected: 0, warnings: 0 };
  for (const it of tous) {
    counts[it.outcome] += 1;
    if (avecAvertissement(it)) counts.warnings += 1; // des lignes reprises, pas des avertissements
  }
  return { items: tous, counts };
}

/**
 * Ordre d'écriture des lignes : une ligne dont une relation vers l'entité même désigne, par sa clé métier, une autre
 * ligne du fichier passe après elle (une structure et son parent, plus bas dans le fichier). Une boucle refuse les
 * lignes qui la forment (cycle). Rend [{ row, cycle? }].
 */
function ordonner(moteur, ref, rows, colonneDe) {
  const e = moteur.modele.entities[ref];
  const relations = Object.entries(e.members).filter(([nom, m]) => m.kind === 'relation' && A_UN.has(m.relation) && m.target === ref && colonneDe.has(nom)).map(([nom]) => nom);
  if (!relations.length || !e.key) return rows.map((row) => ({ row }));
  const parCle = new Map();
  for (const row of rows) {
    const c = row.valeurs ? moteur.cleDe(ref, row.valeurs[e.key]) : null;
    if (c !== null) parCle.set(c, row);
  }
  const resultat = [];
  const etat = new Map(); // row → 'en-cours' | 'fait'
  const enCycle = new Map();
  const visiter = (row, pile) => {
    if (etat.get(row) === 'fait') return;
    if (etat.get(row) === 'en-cours') {
      for (const x of pile.slice(pile.indexOf(row))) enCycle.set(x, true);
      return;
    }
    etat.set(row, 'en-cours');
    pile.push(row);
    for (const nom of relations) {
      const dep = row.valeurs ? parCle.get(moteur.cleDe(ref, row.valeurs[nom])) : undefined;
      if (dep && dep !== row) visiter(dep, pile);
    }
    pile.pop();
    etat.set(row, 'fait');
    resultat.push(row);
  };
  for (const row of rows) visiter(row, []);
  return resultat.map((row) => (enCycle.has(row)
    ? { row, cycle: erreur(colonneDe.get(relations[0]), relations[0], 'cycle', 'les lignes du fichier se désignent les unes les autres en boucle') }
    : { row }));
}

/** Juge une ligne (création, inchangée, mise à jour ou refus) ; remplit item (outcome, errors, record, version). */
function jugerLigne(moteur, session, c) {
  const { r, e, w, row, item, enfants, colonneDe, membresRepris, etatsAdmis, juge, cles, relationLignes } = c;
  const err = (nom, code, message, plus) => item.errors.push(erreur(colonneDe.get(nom), nom, code, message, plus));
  // Relations résolues par la clé de leur cible (base et lignes déjà écrites du lot).
  const valeurs = {};
  for (const nom of membresRepris) {
    const res = resoudre(moteur, r.entity, nom, row.valeurs[nom] ?? null, cles);
    if (res.erreur !== undefined) err(nom, 'reference', `« ${e.members[nom].label} » : aucun enregistrement n'a la clé « ${res.erreur} »`);
    else valeurs[nom] = res.valeur;
  }
  // Lignes de composition (seconde feuille), relations résolues aussi.
  let lignes = null;
  if (relationLignes) {
    lignes = [];
    enfants.forEach((enfant, rang) => {
      if (enfant.errors) {
        for (const x of enfant.errors) item.errors.push(erreur(x.column, x.path ? `${r.lines.relation}.${rang}.${x.path}` : '', x.code, `feuille « ${r.lines.sheet} », ligne ${enfant.line} : ${x.message}`));
        return;
      }
      const v = {};
      for (const [nom, valeur] of Object.entries(enfant.values)) {
        if (nom === r.lines.parent) continue;
        const res = resoudre(moteur, r.lines.entity, nom, valeur, cles);
        if (res.erreur !== undefined) item.errors.push(erreur(enfant.colonneDe.get(nom), `${r.lines.relation}.${rang}.${nom}`, 'reference', `feuille « ${r.lines.sheet} », ligne ${enfant.line} : aucun enregistrement n'a la clé « ${res.erreur} »`));
        else v[nom] = res.valeur;
      }
      lignes.push(v);
    });
  }
  if (item.errors.length) return;

  // Enregistrement existant de même identité (hors supprimés).
  const existant = trouverExistant(moteur, r, valeurs, c);
  if (existant) {
    const differents = membresRepris.filter((nom) => !egaleALEnregistre(e.members[nom], existant[nom], valeurs[nom]));
    const enfantsExistants = relationLignes ? c.contexte.composition.get(existant.id) ?? [] : [];
    const lignesDifferentes = relationLignes && !egalesCompositions(enfantsExistants, lignes, Object.values(r.lines.columns).map((x) => x.member));
    item.record = existant.id;
    if (!differents.length && !lignesDifferentes) { item.outcome = 'unchanged'; item.version = existant._version; return; }
    if (r.onExisting !== 'update') { err(r.match[0], 'existe', `un enregistrement de même identité existe déjà avec d'autres valeurs (${differents.map((n) => `« ${e.members[n].label} »`).join(', ') || 'lignes'})`); return; }
    const derniere = c.contexte.dernieres.get(existant.id);
    if (!derniere || derniere.import !== c.id) { err(r.match[0], 'existe', 'un enregistrement de même identité existe déjà, et cette reprise ne l\'a pas écrit : il ne se corrige pas par un fichier'); return; }
    // Modifié, avancé ou approuvé depuis : la version a changé, ou l'historique a reçu une entrée (une décision
    // d'étape d'un circuit en plusieurs étapes n'avance pas la version).
    if (derniere.version !== existant._version || (derniere.history ?? 0) !== (c.contexte.historiques.get(existant.id) ?? 0)) {
      err(r.match[0], 'modifie-depuis', 'l\'enregistrement a été modifié, avancé ou approuvé dans l\'application depuis la reprise');
      return;
    }
    if (w && differents.includes(w.stateField)) { err(w.stateField, 'etat-modifie', 'l\'état d\'un enregistrement existant ne change jamais par une reprise'); return; }
    mettreAJour(moteur, session, c, existant, valeurs, differents, lignesDifferentes ? lignes : null);
    return;
  }

  // États admis : un état vide n'en est pas un (l'enregistrement sortirait de son cycle de vie).
  for (const [nom, admis] of Object.entries(etatsAdmis)) {
    if (vide(valeurs[nom])) err(nom, 'etat-non-admis', `l'état est vide : la reprise attend l'un des états qu'elle admet (${admis.map((x) => `« ${libelleDe(moteur, e.members[nom], x)} »`).join(', ')})`);
    else if (!admis.includes(valeurs[nom])) err(nom, 'etat-non-admis', `l'état « ${libelleDe(moteur, e.members[nom], valeurs[nom])} » n'est pas admis par cette reprise`);
  }
  if (item.errors.length) return;
  creer(moteur, session, c, valeurs, lignes);
}

/** Enregistrement existant de même identité (relations résolues), hors supprimés ; index bâti au début du lot. */
function trouverExistant(moteur, r, valeurs, c) {
  const id = c.contexte.identites.get(cleDIndex(r.match.map((n) => valeurs[n])));
  const enr = id ? moteur.magasin.lire(r.entity, id) : null;
  return enr && !enr._deleted ? enr : null;
}

/** Deux compositions sont égales quand leurs lignes le sont, dans l'ordre, sur les seuls membres repris. */
function egalesCompositions(existants, lignes, membres) {
  if (existants.length !== lignes.length) return false;
  return existants.every((x, i) => membres.every((n) => egales(x[n], lignes[i][n])));
}

function libelleDe(moteur, m, code) {
  return moteur.modele.enums[m.enum]?.values.find((v) => v.code === code)?.label ?? code;
}

/** Valeurs complètes d'un nouvel enregistrement : défauts du système, puis valeurs reprises. */
function nouvelEnregistrement(moteur, ref, valeurs) {
  const e = moteur.modele.entities[ref];
  const enr = { id: moteur.magasin.nouvelIdentifiant(), _version: 1, _deleted: false };
  const brouillon = { ...valeurs };
  for (const [nom, m] of Object.entries(e.members)) {
    if (m.kind === 'attribute' && m.computed) continue;
    if (m.kind === 'relation' && !moteur.porteLaRelation(ref, nom, m)) continue;
    const d = valeurs[nom] !== undefined ? undefined : moteur.defaut(ref, nom, m, brouillon, moteur.SYSTEME);
    enr[nom] = valeurs[nom] !== undefined ? valeurs[nom] : d ?? (m.kind === 'relation' && !A_UN.has(m.relation) ? [] : null);
    brouillon[nom] = enr[nom];
  }
  return enr;
}

/** Erreurs de validation d'un enregistrement écrit, rapportées aux colonnes (préfixe : chemin d'une ligne de composition). */
function rapporter(item, erreurs, colonneDe, prefixe = '', colonneEnfant = null) {
  for (const x of erreurs) {
    const membre = String(x.path ?? '').split('.')[0];
    const column = prefixe ? colonneEnfant?.get(membre) : colonneDe.get(membre);
    item.errors.push(erreur(column, prefixe ? `${prefixe}${x.path}` : x.path, x.code, x.message, x.rule ? { rule: x.rule } : {}));
  }
}

/** Valide un enregistrement avec le juge d'unicité du lot et les exemptions de la reprise. */
function validerEcrit(moteur, session, c, ref, avant, apres, ecrites = []) {
  const exemptions = ref === c.r.entity ? c.exemptions : null;
  return moteur.valider(ref, avant, apres, session, { ecrites, auteur: session, unicite: c.juge, exemptions });
}

/** Garde de l'organisation et périmètre de l'opérateur : refus de la ligne (forbidden). */
function garder(moteur, session, c, operation, avant, apres) {
  try {
    moteur.garderOrganisation(session, c.r.entity, operation, avant, apres, c.contexte.ecrivains);
  } catch (x) {
    if (!(x instanceof Probleme)) throw x;
    c.item.errors.push(erreur(null, '', 'forbidden', x.message));
    return false;
  }
  return true;
}

/** Écrit les lignes de composition d'un parent (créées) ; rend les enregistrements écrits. */
function ecrireLignes(moteur, session, c, parent, lignes) {
  const { r, item } = c;
  const ecrits = [];
  const m = moteur.modele.entities[r.entity].members[r.lines.relation];
  const colonneEnfant = new Map(Object.entries(r.lines.columns).map(([t, x]) => [x.member, t]));
  lignes.forEach((v, rang) => {
    const enfant = nouvelEnregistrement(moteur, m.target, { ...v, [m.inverse]: parent.id });
    for (const nom of moteur.numerotesALaCreation.get(m.target) ?? []) if (vide(enfant[nom])) enfant[nom] = numerotation.prochainNumero(moteur, m.target, nom);
    moteur.auditer(enfant, session, true);
    moteur.magasin.inserer(m.target, enfant);
    rapporter(item, validerEcrit(moteur, session, c, m.target, null, enfant), c.colonneDe, `${r.lines.relation}.${rang}.`, colonneEnfant);
    ecrits.push(enfant);
  });
  return ecrits;
}

function creer(moteur, session, c, valeurs, lignes) {
  const { r, e, w, item, colonneDe } = c;
  const enr = nouvelEnregistrement(moteur, r.entity, valeurs);
  // Référence séquentielle (décision 7) : gardée telle quelle si reprise ; absente, attribuée à la création si aucune
  // action assign ne la cite, sinon laissée vide (avertissement).
  const aLaCreation = new Set(moteur.numerotesALaCreation.get(r.entity) ?? []);
  for (const [nom, m] of Object.entries(e.members)) {
    if (m.kind !== 'attribute' || !m.sequence || !vide(enr[nom])) continue;
    if (aLaCreation.has(nom)) enr[nom] = numerotation.prochainNumero(moteur, r.entity, nom);
    else item.errors.push(erreur(colonneDe.get(nom), nom, 'reference-absente', `« ${m.label} » reste vide : il est attribué par une transition que la reprise ne franchit pas`, { warning: true }));
  }
  if (!garder(moteur, session, c, 'create', null, enr)) return;
  moteur.auditer(enr, session, true);
  moteur.magasin.inserer(r.entity, enr);
  const ecrits = lignes ? ecrireLignes(moteur, session, c, enr, lignes) : [];
  // Les erreurs du parent d'abord, puis celles de ses lignes (même ordre que l'API), puis les avertissements.
  const deja = item.errors.splice(0);
  rapporter(item, validerEcrit(moteur, session, c, r.entity, null, enr), colonneDe);
  item.errors.push(...deja.filter((x) => !x.warning), ...deja.filter((x) => x.warning));
  if (item.errors.some((x) => !x.warning)) return;
  if (!moteur.acces(session, r.entity, enr).roles.some((x) => x.droits.create)) {
    item.errors.unshift(erreur(null, '', 'forbidden', 'cet enregistrement sortirait de votre périmètre'));
    return;
  }
  if (c.chemin && organisation.structureDeLEnregistrement(moteur, r.entity, enr) === null) {
    item.errors.push(erreur(colonneDe.get(c.chemin[0]), c.chemin[0], 'hors-de-toute-portee', 'l\'enregistrement n\'est rattaché à aucune structure : seule une portée all le verra', { warning: true }));
  }
  // Un circuit ouvert sans auteur n'écarte personne (décision 6) : la ligne qui en ouvrirait un sans personne
  // désignée, ou sans identifiant de connexion, est refusée.
  const auteur = w && r.openCircuits ? moteur.loginDe(enr[r.openCircuits.author]) : null;
  if (w && r.openCircuits && auteur === null && ouvriraitUnCircuit(moteur, r.entity, enr)) {
    const nom = r.openCircuits.author;
    item.errors.unshift(erreur(colonneDe.get(nom), nom, 'required', vide(enr[nom])
      ? `« ${e.members[nom].label} » est vide : un circuit s'ouvre avec la personne qui l'a soumis, écartée des approbateurs`
      : `« ${e.members[nom].label} » désigne une personne sans identifiant de connexion : elle ne serait pas écartée des approbateurs du circuit ouvert`));
    return;
  }
  // Historique : la création de source import, avec l'état écrit, avant le circuit qu'elle ouvre.
  historique.reprise(moteur, r.entity, enr, session, { import: c.id, importLabel: r.label, run: c.contexte.lot });
  if (w && r.openCircuits) {
    const etat = enr[w.stateField];
    flux.ouvrirCircuits(moteur, r.entity, enr.id, moteur.SYSTEME, { chargement: true, auteur });
    if (moteur.magasin.lire(r.entity, enr.id)?.[w.stateField] !== etat) {
      item.errors.unshift(erreur(colonneDe.get(w.stateField), w.stateField, 'circuit-franchi', 'le circuit d\'approbation se franchirait dès son ouverture (aucun approbateur à attendre) : la transition et ses effets seraient exécutés'));
      return;
    }
  }
  item.outcome = 'created';
  item.record = enr.id;
  item.version = moteur.magasin.lire(r.entity, enr.id)._version;
  c.juge.ajouter(r.entity, enr);
  if (ecrits.length) {
    const cible = moteur.modele.entities[r.entity].members[r.lines.relation].target;
    for (const x of ecrits) c.juge.ajouter(cible, x);
  }
  c.cles.ajouter(r.entity, enr);
  c.contexte.identites.set(cleDIndex(r.match.map((n) => enr[n])), enr.id);
  c.contexte.composition?.set(enr.id, ecrits);
}

/** L'enregistrement est-il dans l'état de départ d'une transition à approbation (ouvrirCircuits y ouvrirait un circuit) ? */
function ouvriraitUnCircuit(moteur, ref, enr) {
  return (moteur.workflowsDe.get(ref) ?? []).some((w) => w.transitions.some((t) => t.approval && t.from.includes(enr[w.stateField])));
}

function mettreAJour(moteur, session, c, avant, valeurs, differents, lignes) {
  const { r, item, colonneDe } = c;
  const apres = { ...avant };
  for (const nom of differents) {
    // Un numéro attribué ne se remplace jamais (docs/execution.md, « Références séquentielles »).
    const m = c.e.members[nom];
    if (m.sequence && !vide(avant[nom])) { item.errors.push(erreur(colonneDe.get(nom), nom, 'attribute-not-writable', `« ${m.label} » : un numéro attribué ne se remplace jamais`)); return; }
    apres[nom] = valeurs[nom];
  }
  if (!garder(moteur, session, c, 'update', avant, apres)) return;
  apres._version = avant._version + 1;
  moteur.auditer(apres, session, false);
  moteur.magasin.remplacer(r.entity, apres);
  let ecrits = [];
  const retires = [];
  if (lignes) {
    // Lignes de la composition remplacées en bloc.
    const m = moteur.modele.entities[r.entity].members[r.lines.relation];
    const cible = moteur.modele.entities[m.target];
    for (const x of c.contexte.composition.get(avant.id) ?? []) {
      retires.push(x);
      if (cible.behaviors?.softDelete) {
        const supprime = { ...x, _deleted: true, _version: x._version + 1 };
        moteur.auditer(supprime, session, false);
        moteur.magasin.remplacer(m.target, supprime);
      } else moteur.magasin.retirer(m.target, x.id);
    }
    ecrits = ecrireLignes(moteur, session, c, apres, lignes);
  }
  const deja = item.errors.splice(0);
  rapporter(item, validerEcrit(moteur, session, c, r.entity, avant, apres, lignes ? [r.lines.relation] : []), colonneDe);
  item.errors.push(...deja);
  if (item.errors.some((x) => !x.warning)) return;
  if (!moteur.acces(session, r.entity, apres).update) {
    item.errors.unshift(erreur(null, '', 'forbidden', 'cet enregistrement sortirait de votre périmètre'));
    return;
  }
  item.outcome = 'updated';
  item.record = apres.id;
  item.version = apres._version;
  c.juge.retirer(r.entity, avant);
  c.juge.ajouter(r.entity, apres);
  if (lignes) {
    const cible = moteur.modele.entities[r.entity].members[r.lines.relation].target;
    for (const x of retires) c.juge.retirer(cible, x);
    for (const x of ecrits) c.juge.ajouter(cible, x);
  }
  c.cles.ajouter(r.entity, apres);
  if (lignes) c.contexte.composition.set(apres.id, ecrits);
}

// ---------------------------------------------------------------- routes

/** GET /api/imports : reprises permises et état de la fenêtre. */
export function lister(moteur, session) {
  return {
    window: fenetre(moteur),
    items: permises(moteur, session).map((id) => {
      const r = moteur.modele.imports[id];
      return { id, label: r.label, ...(r.description ? { description: r.description } : {}), entity: r.entity, source: { ...r.source } };
    }),
  };
}

/** Contrôles 1 à 5 de la section 7 ; rend { id, r, octets, ecrivains }. */
function controlesCommuns(moteur, session, module, nom, corps) {
  const { id, r } = definition(moteur, module, nom);
  const ecrivains = exigerDroits(moteur, session, id, r);
  if (!fenetre(moteur).open) refuser(409, 'import-closed', 'la reprise de données est fermée : l\'exploitant ne l\'a pas ouverte, ou l\'instant fixé est passé');
  const octets = fichierRecu(corps);
  return { id, r, octets, ecrivains };
}

const sha256 = (octets) => createHash('sha256').update(octets).digest('hex');
const personne = (moteur, session) => ({ login: session.login, label: moteur.nomDe(session.login) });

/** Lit le lot ou rend l'erreur de lot (422, code de l'erreur). */
function lireOuRefuser(moteur, r, octets) {
  try {
    return lire(moteur, r, octets);
  } catch (x) {
    if (x instanceof ErreurDeLot) refuser(422, x.code, x.message);
    throw x;
  }
}

/** Juge le lot dans une transaction toujours annulée (contrôle à blanc). */
function jugerABlanc(moteur, session, id, r, lu, contexte) {
  const ANNULER = Symbol('annuler');
  let rendu;
  try {
    moteur.magasin.transaction(() => {
      rendu = jugerLot(moteur, session, id, r, lu, contexte);
      throw ANNULER;
    });
  } catch (x) {
    if (x !== ANNULER) throw x;
  }
  return rendu;
}

/** POST /api/imports/{m}/{n}/check : contrôle à blanc → 201 et le lot. */
export function controler(moteur, session, module, nom, corps) {
  const { id, r, octets, ecrivains } = controlesCommuns(moteur, session, module, nom, corps);
  const lu = lireOuRefuser(moteur, r, octets);
  const lotId = moteur.magasin.nouvelIdentifiant();
  const { items, counts } = jugerABlanc(moteur, session, id, r, lu, { ecrivains, lot: lotId });
  // L'identifiant du lot est pris avant la transaction annulée, qui ne le restaure donc pas.
  const lot = entete(moteur, session, id, r, lotId, octets, lu, counts, 'checked');
  journaliser(moteur, lot, items, { applique: false });
  return servirLot(moteur, lot);
}

function entete(moteur, session, id, r, lotId, octets, lu, counts, status) {
  return {
    id: lotId, import: id, label: r.label, status, entity: r.entity,
    by: personne(moteur, session), checkedAt: moteur.instant(), appliedAt: null, windowUntil: fenetre(moteur).until,
    file: { sha256: sha256(octets), size: octets.length, lines: lu.premiere.rows.length },
    modelSha256: empreinteDuModele(moteur),
    counts, ignoredColumns: [...lu.premiere.ignoredColumns, ...(lu.lignes?.ignoredColumns ?? []).map((t) => `${r.lines.sheet} : ${t}`)],
  };
}

/** POST /api/imports/{m}/{n}/runs/{id}/apply : application tout ou rien. */
export function appliquer(moteur, session, module, nom, idLot, corps) {
  const { id, r, octets, ecrivains } = controlesCommuns(moteur, session, module, nom, corps);
  const lot = moteur.magasin.lire(TABLE_LOTS, idLot);
  if (!lot || lot.import !== id) introuvable(`lot inconnu : ${idLot}`);
  if (lot.status === 'applied') refuser(409, 'import-applied', 'ce lot est déjà appliqué');
  if (lot.file.sha256 !== sha256(octets)) refuser(409, 'import-file-changed', 'le fichier n\'est pas celui du contrôle : contrôlez-le de nouveau');
  if (lot.modelSha256 !== empreinteDuModele(moteur)) refuser(409, 'import-stale', 'l\'application a changé depuis le contrôle : contrôlez le fichier de nouveau');
  if (lot.counts.rejected > 0) refuser(409, 'import-has-rejections', 'le contrôle de ce lot a refusé des lignes : corrigez le fichier, puis contrôlez-le de nouveau');
  const lu = lireOuRefuser(moteur, r, octets);
  const REFUS = Symbol('refus');
  let rendu;
  try {
    moteur.magasin.transaction(() => {
      rendu = jugerLot(moteur, session, id, r, lu, { ecrivains, lot: lot.id });
      if (rendu.counts.rejected > 0) throw REFUS;
    });
  } catch (x) {
    if (x !== REFUS) throw x;
    const refuse = { ...lot, status: 'rejected', by: personne(moteur, session), counts: rendu.counts, appliedAt: null };
    journaliser(moteur, refuse, rendu.items, { applique: false });
    throw new Probleme(422, 'import-rejected', `${rendu.counts.rejected} ligne(s) refusée(s) à l'application : rien n'a été écrit`, [], { run: servirLot(moteur, refuse) });
  }
  const applique = { ...lot, status: 'applied', by: personne(moteur, session), counts: rendu.counts, appliedAt: moteur.instant() };
  journaliser(moteur, applique, rendu.items, { applique: true });
  return servirLot(moteur, applique);
}

/** GET …/runs : journal des lots de la reprise, le plus récent d'abord (lisible fenêtre fermée). */
export function lots(moteur, session, module, nom, requete = {}) {
  const { id, r } = definition(moteur, module, nom);
  if (!permises(moteur, session).includes(id)) interdit(`vous ne pouvez pas lancer la reprise « ${r.label} »`);
  const tous = moteur.magasin.tous(TABLE_LOTS).filter((x) => x.import === id).reverse();
  const size = Math.min(Math.max(entierLu(requete.size) || 20, 1), TAILLE_MAXIMALE);
  const page = Math.max(entierLu(requete.page) || 1, 1);
  return { items: tous.slice((page - 1) * size, page * size).map(({ entity: _e, modelSha256: _m, _seq, ...x }) => x), page, size, total: tous.length };
}

/** GET …/runs/{id} : le lot et une page de son compte rendu. */
export function lot(moteur, session, module, nom, idLot, requete = {}) {
  const { id, r } = definition(moteur, module, nom);
  if (!permises(moteur, session).includes(id)) interdit(`vous ne pouvez pas lancer la reprise « ${r.label} »`);
  const l = moteur.magasin.lire(TABLE_LOTS, idLot);
  if (!l || l.import !== id) introuvable(`lot inconnu : ${idLot}`);
  if (requete.outcome !== undefined && !['rejected', 'created', 'updated', 'unchanged', 'warnings', 'all'].includes(requete.outcome)) {
    mauvaiseRequete('outcome admis : rejected, created, updated, unchanged, warnings, all');
  }
  return servirLot(moteur, l, requete);
}
