// Export d'un tableau d'écran (docs/conception-rapports.md, décisions R1 à R5 ; docs/execution.md, « Export d'un
// tableau ») : le tableau que la personne voit, avec ses filtres et ses droits, en classeur xlsx, en CSV ou en valeurs
// canoniques defar-tableau/1. Les colonnes viennent de l'écran seul : l'appelant choisit un filtre, une recherche et un
// tri, jamais une colonne de plus.
import { estAgrege } from '../agregats.js';
import { heureLocale, lireDate, lireInstant } from '../operateurs.js';
import { entiteDeLaSource } from '../delais.js';
import { tableauAExporter } from '../tableaux-exportes.js';
import { ecrireCsv, ecrireXlsx, nombreEnClair } from '../tableur/ecrire-xlsx.js';
import { cheminsDe, estObjet } from './commun.js';
import { calculable } from './agregats.js';
import { filtrerContenu } from './meta.js';
import * as journal from './journal.js';
import { interdit, introuvable, mauvaiseRequete, refuser } from './probleme.js';

export const FORMAT_TABLEAU = 'defar-tableau/1';
export const FORMATS_D_EXPORT = Object.freeze(['xlsx', 'csv']);
/** Bornes d'un export (décision R3) : au-delà, un refus qui le dit, jamais un fichier coupé en silence. */
export const LIGNES_MAX = 20000;
export const COLONNES_MAX = 100;

const TYPE_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const TYPES_GARDES = new Set(['integer', 'decimal', 'amount', 'date', 'datetime', 'time', 'boolean']);
const NOMBRES = new Set(['integer', 'decimal', 'amount']);

/** Attribut liste d'un composant : tableau, ou texte séparé par des barres. */
const listeBrute = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v.map(String) : String(v).split('|').map((x) => x.trim()));

/** Nombre à milliers séparés par une espace insécable (48 312), écrit de même par toutes les cibles. */
const milliers = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');

// ---------------------------------------------------------------- valeurs canoniques

const deux = (n) => String(n).padStart(2, '0');

/** Date-heure à la minute dans le fuseau de l'application : « 2027-02-03T09:05 ». */
function dateHeureLocale(ms, fuseau) {
  const d = new Date(heureLocale(ms, fuseau));
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}T${deux(d.getUTCHours())}:${deux(d.getUTCMinutes())}`;
}

const libelleDEnum = (moteur, ref, code) => moteur.modele.enums[ref]?.values?.find((v) => v.code === code)?.label ?? String(code);

/** Valeur canonique d'une valeur servie, selon le membre ou la colonne d'agrégat qui la décrit. */
export function canonique(moteur, m, v) {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.length ? v.map((x) => (estObjet(x) ? x._display : String(x))).join(', ') : null;
  if (estObjet(v)) return v._display ?? v.name ?? null;
  if (m.type === 'enum') return libelleDEnum(moteur, m.enum, v);
  if (NOMBRES.has(m.type)) return Number(v);
  if (m.type === 'boolean') return Boolean(v);
  if (m.type === 'date') return String(v).slice(0, 10);
  if (m.type === 'time') return String(v).slice(0, 5);
  if (m.type === 'datetime') return dateHeureLocale(lireInstant(v, moteur.fuseau), moteur.fuseau);
  return String(v);
}

function colonneCanonique(cle, label, m) {
  const colonne = { key: cle, label, type: TYPES_GARDES.has(m.type) ? m.type : 'text' };
  if (m.type === 'amount') colonne.scale = m.scale ?? 2;
  else if (m.type === 'decimal' && m.scale !== undefined) colonne.scale = m.scale;
  if (m.type === 'amount' && m.currency) colonne.currency = m.currency;
  return colonne;
}

// ---------------------------------------------------------------- filtres en clair

/** Membre au bout d'un chemin qui ne traverse que des relations vers un enregistrement, et son libellé. */
function resoudreChemin(modele, ref, chemin, source) {
  let e = entiteDeLaSource(modele.entities[ref], source);
  let m = null;
  const libelles = [];
  let cible = null;
  const segments = chemin.split('.');
  for (const [i, nom] of segments.entries()) {
    m = e?.members[nom];
    if (!m || m.hidden) return null;
    cible = i === segments.length - 1 ? e : null;
    libelles.push(m.label ?? nom);
    e = m.kind === 'relation' ? modele.entities[m.target] : null;
  }
  // « Salle » plutôt que « Salle – Nom » quand le chemin mène à l'attribut d'affichage de la relation.
  if (libelles.length > 1 && cible?.display === segments[segments.length - 1]) libelles.pop();
  return { membre: m, label: libelles.join(' – ') };
}

const dateEnClair = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const COMPARAISONS = { '==': '=', '!=': '≠', '<': '<', '<=': '≤', '>': '>', '>=': '≥' };
const AVANCE = 'filtre avancé';

/**
 * Phrase d'un filtre (expression JSON Logic) pour la feuille « À propos ». Ce que la phrase ne sait pas dire est
 * annoncé comme « filtre avancé » ; un enregistrement que la personne ne voit pas n'est jamais nommé.
 */
function phrase(moteur, session, ref, expr, source, imbriquee = false) {
  if (!estObjet(expr)) return AVANCE;
  const [op] = Object.keys(expr);
  const args = expr[op];
  if (op === 'rule') {
    const nom = Array.isArray(args) ? args[0] : args;
    const regle = typeof nom === 'string' ? moteur.modele.rules[nom.includes(':') ? nom : `${ref.split(':')[0]}:${nom}`] : null;
    return regle ? `« ${regle.label ?? regle.name ?? nom} »` : AVANCE;
  }
  if ((op === 'and' || op === 'or') && Array.isArray(args) && args.length) {
    const texte = args.map((a) => phrase(moteur, session, ref, a, source, args.length > 1)).join(op === 'and' ? ' et ' : ' ou ');
    return imbriquee && args.length > 1 ? `(${texte})` : texte;
  }
  if (!Array.isArray(args) || args.length !== 2) return AVANCE;
  const chemin = (x) => (estObjet(x) && typeof x.var === 'string' && Object.keys(x).length === 1 ? resoudreChemin(moteur.modele, ref, x.var, source) : null);
  const [gauche, droite] = args;
  if (op === 'in' && typeof gauche === 'string') {
    const c = chemin(droite);
    return c ? `${c.label} contient « ${gauche} »` : AVANCE;
  }
  const c = chemin(gauche);
  if (!c) return AVANCE;
  const valeur = (v) => {
    const m = c.membre;
    if (m.kind === 'relation') {
      if (typeof v !== 'string') return null;
      try {
        return moteur.affichage(m.target, moteur.visible(session, m.target, v).enr);
      } catch {
        return 'un enregistrement que vous ne voyez pas';
      }
    }
    if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
    if (typeof v === 'number') return nombreEnClair(v);
    if (typeof v !== 'string') return null;
    if (m.type === 'enum') return libelleDEnum(moteur, m.enum, v);
    if (m.type === 'date' && lireDate(v) !== null) return dateEnClair(v);
    if (m.type === 'datetime') {
      const ms = lireInstant(v, moteur.fuseau);
      if (ms !== null) { const l = dateHeureLocale(ms, moteur.fuseau); return `${dateEnClair(l)} ${l.slice(11)}`; }
    }
    return `« ${v} »`;
  };
  if (op === 'in' && Array.isArray(droite)) {
    const valeurs = droite.map(valeur);
    return valeurs.length && !valeurs.includes(null) ? `${c.label} parmi ${valeurs.join(', ')}` : AVANCE;
  }
  if (!Object.hasOwn(COMPARAISONS, op)) return AVANCE;
  if (droite === null || droite === '') return op === '==' ? `${c.label} vide` : op === '!=' ? `${c.label} non vide` : AVANCE;
  const v = valeur(droite);
  return v === null ? AVANCE : `${c.label} ${COMPARAISONS[op]} ${v}`;
}

/** Filtres appliqués, en clair : celui de l'écran, ceux de la personne (un par ligne), sa recherche. */
function filtresEnClair(moteur, session, ref, corps, { filter, q }) {
  const phrases = [];
  if (corps.filter) phrases.push(`Filtre de l'écran : ${phrase(moteur, session, ref, { rule: corps.filter })}`);
  if (filter !== undefined && filter !== null) {
    const termes = estObjet(filter) && Array.isArray(filter.and) && filter.and.length && Object.keys(filter).length === 1 ? filter.and : [filter];
    for (const t of termes) phrases.push(phrase(moteur, session, ref, t, corps.source));
  }
  if (q) phrases.push(`Recherche : « ${q} »`);
  return phrases;
}

// ---------------------------------------------------------------- tableau

const tropGrand = (detail) => refuser(422, 'export-too-large', detail);

/** Refuse plus de lignes que la borne. */
export function verifierLignes(total, max) {
  if (total > max) tropGrand(`${milliers(total)} lignes à exporter, ${milliers(max)} au plus : ajoutez un filtre, par exemple une période`);
}

function verifierColonnes(nombre, max) {
  if (nombre > max) tropGrand(`${milliers(nombre)} colonnes à exporter, ${milliers(max)} au plus`);
  if (!nombre) interdit('aucune colonne de ce tableau ne vous est lisible');
}

/** Tableau canonique d'une liste. */
function tableauDeListe(moteur, session, ref, corps, params, bornes) {
  const { items, total } = moteur.lister(session, ref, {
    ...params, sort: params.sort.length ? params.sort : corps.sort ?? [], fields: corps.bind, rule: corps.filter ?? null, recherche: corps.search ?? null,
    complet: (n) => verifierLignes(n, bornes.lignes),
  });
  const titres = listeBrute(corps.columns);
  const colonnes = [];
  for (const [i, chemin] of corps.bind.entries()) {
    const resolu = resoudreChemin(moteur.modele, ref, chemin);
    if (!resolu) continue;
    const [premier, ...suite] = chemin.split('.');
    // Une colonne que la personne ne peut pas lire est absente, sauf si une ligne la porte (approbateur désigné).
    if (moteur.niveauEntite(session, ref, premier) === 'none' && !items.some((x) => Object.hasOwn(x, premier))) continue;
    if (suite.length && moteur.suiteIllisible(session, ref, chemin)) continue;
    colonnes.push({ colonne: colonneCanonique(chemin, titres[i] || resolu.label, resolu.membre), membre: resolu.membre, premier, suite: suite.join('.') });
  }
  verifierColonnes(colonnes.length, bornes.colonnes);
  return {
    columns: colonnes.map((c) => c.colonne),
    rows: items.map((x) => colonnes.map((c) => canonique(moteur, c.membre, c.suite ? x[c.premier]?.[c.suite] : x[c.premier]))),
    total,
  };
}

/** Tableau canonique d'une synthèse (tableau agrégé), dans la limite que l'écran lui donne. */
function tableauDeSynthese(moteur, session, ref, corps, params, bornes) {
  if (params.q) mauvaiseRequete('q : une synthèse n\'a pas de recherche');
  const liste = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  const termes = [...(corps.filter ? [{ rule: corps.filter }] : []), ...(params.filter === undefined || params.filter === null ? [] : [params.filter])];
  const agregat = moteur.agreger(session, ref, {
    source: corps.source, group: liste(corps.group), measure: liste(corps.measure), sort: params.sort.length ? params.sort : corps.sort ?? [], limit: corps.limit,
    filter: termes.length > 1 ? { and: termes } : termes[0] ?? null,
  }, { limiteMax: bornes.lignes });
  if (corps.limit === undefined) verifierLignes(agregat.total, bornes.lignes);
  const titres = listeBrute(corps.columns);
  verifierColonnes(agregat.columns.length, bornes.colonnes);
  const colonnes = agregat.columns.map((c, i) => {
    const m = c.granularity === 'day' ? { type: 'date' } : c;
    const titre = (titres.length === agregat.columns.length && titres[i]) || c.label;
    // Un tableur reçoit le nombre : son titre dit l'unité.
    const colonne = colonneCanonique(c.key, c.unit === 'hours' ? `${titre}, en heures` : titre, m);
    if (c.kind === 'group') colonne.kind = 'group';
    return { cle: c.key, colonne, membre: m, mois: c.granularity === 'month' };
  });
  return {
    columns: colonnes.map((c) => c.colonne),
    rows: agregat.rows.map((r) => colonnes.map((c) => {
      const v = r[c.cle] ?? null;
      return c.mois && v !== null ? `${MOIS[Number(v.slice(5, 7)) - 1]} ${v.slice(0, 4)}` : canonique(moteur, c.membre, v);
    })),
    total: agregat.total,
    ...(corps.limit !== undefined && agregat.truncated ? { limit: Number(corps.limit) } : {}),
  };
}

/**
 * Tableau canonique defar-tableau/1 d'un écran pour une session : { format, screen, title, table, columns, rows,
 * total, limit?, filters }, et l'entité du tableau (entite), que la réponse ne sert pas. params : { table, filter, q, sort }.
 */
export function tableauExporte(moteur, session, refEcran, params, bornes = { lignes: LIGNES_MAX, colonnes: COLONNES_MAX }) {
  const ecran = moteur.modele.screens[refEcran];
  if (!ecran) introuvable(`écran inconnu : ${refEcran}`);
  if (!session.systeme && !moteur.fonctionnalitesDe(session).has(ecran.feature)) interdit(`vous n'avez pas accès à l'écran « ${ecran.title} »`);
  // L'écran tel que la personne le reçoit : un tableau réservé à d'autres rôles, ou qu'elle ne peut pas calculer, n'existe pas.
  const contenu = filtrerContenu(ecran.content, new Set(session.roles), (corps) => calculable(moteur, session, corps.entity ?? ecran.entity, corps));
  const corps = tableauAExporter(contenu, params.table);
  if (!corps) introuvable(`aucun tableau${params.table ? ` « ${params.table} »` : ''} à exporter dans l'écran « ${ecran.title} »`);
  const ref = corps.entity ?? ecran.entity;
  const tableau = (estAgrege(corps) ? tableauDeSynthese : tableauDeListe)(moteur, session, ref, corps, params, bornes);
  return {
    format: FORMAT_TABLEAU,
    screen: refEcran,
    title: ecran.title,
    table: corps.id === undefined ? null : String(corps.id),
    ...tableau,
    filters: filtresEnClair(moteur, session, ref, corps, params),
    entite: ref,
    source: corps.source,
  };
}

/** Attributs que cite le filtre d'une personne, sans leurs valeurs (journal des modifications, J9). */
function filtresCites(moteur, ref, filter, source) {
  if (!estObjet(filter)) return [];
  return [...cheminsDe(filter)].sort().flatMap((chemin) => {
    const resolu = resoudreChemin(moteur.modele, ref, chemin, source);
    return resolu ? [{ name: chemin, label: resolu.label }] : [];
  });
}

// ---------------------------------------------------------------- fichier

/** Titre de l'écran sans les caractères qu'un système de fichiers refuse, suivi du jour. */
export function nomDuFichier(titre, jour, extension) {
  const propre = titre.replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100).trim().replace(/\.+$/, '');
  return `${propre || 'export'} ${jour}.${extension}`;
}

/** Lignes de la feuille « À propos » (décision R4). */
function aPropos(moteur, session, tableau, instant) {
  const n = tableau.rows.length;
  return (coupees) => [
    ['Application', moteur.modele.app.label ?? moteur.modele.app.name],
    ['Écran', tableau.title],
    ['Exporté le', `${dateEnClair(instant)} à ${instant.slice(11)}`],
    ['Par', moteur.nomDe(session.login)],
    ...(tableau.filters.length ? tableau.filters : ['Aucun']).map((f, i) => [i === 0 ? 'Filtres' : '', f]),
    ['Lignes', milliers(n)],
    ...(tableau.limit !== undefined ? [['Limite', `L'écran montre les ${milliers(tableau.limit)} premières lignes sur ${milliers(tableau.total)}`]] : []),
    ...(coupees ? [['Textes coupés', `${milliers(coupees)} (un tableur n'accepte que 32\u00a0767 caractères par cellule)`]] : []),
    ['Portée', 'Ce fichier contient ce que cette personne pouvait voir à cet instant.'],
  ];
}

/** Réponse de GET /api/screens/{module}/{écran}/export : valeurs canoniques, ou fichier. requete : paramètres déjà lus. */
export function exporter(moteur, session, refEcran, { format, ...params }) {
  const { entite, source, ...tableau } = tableauExporte(moteur, session, refEcran, params, moteur.bornesDExport);
  // Un export fait sortir les données : il s'inscrit au journal de l'entité suivie, avant que rien ne soit rendu (J9).
  journal.exportation(moteur, entite, session, {
    screen: refEcran, screenLabel: tableau.title, format, lines: tableau.rows.length, filters: filtresCites(moteur, entite, params.filter, source), search: Boolean(params.q),
  });
  if (format === 'values') return { status: 200, corps: tableau };
  const instant = dateHeureLocale(moteur.maintenant(), moteur.fuseau);
  const octets = format === 'csv' ? ecrireCsv(tableau) : ecrireXlsx(tableau, aPropos(moteur, session, tableau, instant));
  return {
    status: 200,
    corps: octets.toString('base64'),
    type: format === 'csv' ? 'text/csv;charset=utf-8' : TYPE_XLSX,
    nom: nomDuFichier(tableau.title, instant.slice(0, 10), format === 'csv' ? 'csv' : 'xlsx'),
    cache: 'no-store',
  };
}

/** Format demandé, contrôlé avant tout le reste : absent vaut xlsx. */
export function formatDExport(format) {
  if (format === undefined || format === '') return 'xlsx';
  if (![...FORMATS_D_EXPORT, 'values'].includes(format)) mauvaiseRequete('format admis : xlsx, csv ou values');
  return format;
}
