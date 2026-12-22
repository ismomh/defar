// Reprise de données dans le moteur de référence (docs/conception-reprise.md, sections 0.2, 7, 8 et 9 ; première
// version en CSV seul, section 0.8). Une reprise est ponctuelle : un opérateur dépose un fichier exporté de l'ancien
// outil, le moteur le contrôle à blanc (lot « checked », plan ligne par ligne), puis l'applique tout ou rien quand
// l'opérateur confirme ce plan (lot « applied »). Jamais un ETL ni une synchronisation.
//
// Règles tenues ici :
// - le lot est lié à l'opérateur, au fichier (sha256), au modèle résolu, à la déclaration de la reprise et au plan :
//   l'application rejuge tout dans une transaction et refuse le moindre écart (import-plan-changed) ;
// - aucune valeur de cellule n'entre dans un message : numéro de ligne, colonne, chemin, code et message fixe ;
// - le fichier n'est jamais écrit : ses octets ne vivent que le temps de la requête, l'application le reçoit à nouveau ;
// - aucun effet externe : ni événement du cycle de vie, ni notification, ni livraison, ni appel ; les états s'écrivent
//   sans transition ; les circuits ne s'ouvrent qu'avec openCircuits, sans passage automatique d'étape ;
// - une mise à jour (onExisting: update) ne touche qu'un enregistrement écrit par la même reprise et intact depuis ;
//   l'état ne change jamais ; un état non modifiable n'est corrigé qu'avec correctClosed ;
// - le lot contrôlé et le lot refusé sont journalisés hors de la transaction annulée ; le lot appliqué, ses lignes et
//   les marques _import s'écrivent dans la transaction des écritures métier.
import { createHash } from 'node:crypto';
import { lireFichier, convertir, ErreurDeLot } from '../tableur/index.js';
import { jsonCanonique } from '../documents.js';
import { cleDeCompteur, relireNumero } from '../numerotation.js';
import { identifiantDe } from './magasin.js';
import { Probleme, refuser, interdit, introuvable, mauvaiseRequete } from './probleme.js';
import { estObjet, entierLu, vide } from './commun.js';
import * as flux from './workflow.js';
import * as historique from './historique.js';
import * as journal from './journal.js';
import * as numerotation from './numerotation.js';
import * as organisation from './organisation.js';

/** Taille maximale d'un fichier à reprendre (décision 10) : 10 Mio. */
export const TAILLE_MAXIMALE = 10 * 1024 * 1024;

/** Tables du système : lots (avec leurs lignes et leurs erreurs) et marques des enregistrements repris. */
export const LOTS = '_imports';
export const MARQUES = '_import_marks';

const A_UN = new Set(['manyToOne', 'oneToOne']);
const ISSUES = ['created', 'updated', 'unchanged', 'rejected'];

/**
 * Messages fixes des erreurs de ligne, par code : ceux de la validation commune citent parfois la valeur reçue (« la
 * valeur « … » est déjà utilisée ») ; sur le chemin de la reprise, ils sont remplacés par ces phrases, précédées du
 * libellé du membre (décisions 11 et 17). Les autres codes gardent leur message, écrit par le modèle.
 */
const MESSAGES = {
  required: 'est obligatoire',
  reference: 'désigne un enregistrement introuvable',
  unique: 'reprend une valeur déjà utilisée',
  format: "n'a pas une forme admise",
  maxLength: 'dépasse la longueur admise',
  maxItems: 'dépasse le nombre de lignes admis',
  pattern: "n'a pas la forme attendue",
  min: 'est sous le minimum admis',
  max: 'dépasse le maximum admis',
  notInPast: 'ne peut pas être dans le passé',
  cycle: 'formerait une boucle de structures',
  doublon: "désigne le même enregistrement qu'une autre ligne du fichier",
  existe: "désigne un enregistrement qui existe déjà avec d'autres valeurs",
  'modifie-depuis': "désigne un enregistrement modifié dans l'application depuis la dernière reprise",
  'etat-modifie': "changerait l'état d'un enregistrement existant",
  'etat-non-admis': "donne un état que la reprise n'admet pas",
  'etat-clos': "désigne un enregistrement dans un état qui ne se modifie plus",
  'attribute-not-writable': 'ne se remplace pas',
};

/** Messages fixes des refus d'une ligne qui ne portent pas sur un membre. */
const MESSAGES_DE_LIGNE = {
  forbidden: "l'écriture de cette ligne est refusée (droits ou règles de l'organisation)",
  'hors-de-toute-portee': "l'enregistrement n'aurait aucune structure : seule une portée « toutes les structures » le verrait",
  'circuit-sans-approbateur': "une étape du circuit d'approbation à ouvrir n'a aucun approbateur",
  'circuit-franchi': "une étape du circuit d'approbation à ouvrir se passerait dès l'ouverture",
  'reference-absente': "la référence séquentielle reste vide : elle est attribuée par une transition que la reprise ne franchit pas",
  cycle: 'les lignes se désignent les unes les autres',
};

const sha256 = (octets) => createHash('sha256').update(octets).digest('hex');
const ANNULER = Symbol('annuler la transaction du lot');

// ---------------------------------------------------------------- modèle

/** Le modèle déclare-t-il une reprise ? (routes servies seulement alors ; capacité import/1) */
export const avecReprises = (moteur) => Object.keys(moteur.modele.imports ?? {}).length > 0;

/** Reprise désignée par son module et son nom : { id, ...déclaration résolue } ; 404 si inconnue. */
function repriseDe(moteur, module, nom) {
  const id = `${module}:${nom}`;
  const r = moteur.modele.imports?.[id];
  if (!r) introuvable(`reprise inconnue : ${id}`);
  return { id, ...r };
}

/** Entités visées par au moins une reprise : leur fiche porte la marque _import. */
export function entitesReprises(modele) {
  return new Set(Object.values(modele.imports ?? {}).map((r) => r.entity));
}

/** Reprises que la session peut lancer : citées par un de ses rôles de module (après for). */
export function reprisesPermises(moteur, session) {
  const ids = new Set();
  for (const role of session?.roles ?? []) for (const id of moteur.modele.moduleRoles[role]?.imports ?? []) ids.add(id);
  return Object.keys(moteur.modele.imports ?? {}).filter((id) => ids.has(id));
}

/** Empreinte du modèle résolu, calculée une fois (le modèle d'un moteur ne change pas). */
function empreinteDuModele(moteur) {
  moteur.empreinteDuModeleResolu ??= sha256(jsonCanonique(moteur.modele));
  return moteur.empreinteDuModeleResolu;
}

const empreinteDeLaDeclaration = (moteur, id) => sha256(jsonCanonique(moteur.modele.imports[id]));

/** Membres repris : ceux des colonnes, puis ceux des valeurs fixes ; membre → colonne (null pour une valeur fixe). */
function membresRepris(reprise) {
  const colonnes = new Map();
  for (const [colonne, c] of Object.entries(reprise.columns)) colonnes.set(c.member, colonne);
  for (const nom of Object.keys(reprise.constants ?? {})) if (!colonnes.has(nom)) colonnes.set(nom, null);
  return colonnes;
}

/** Type de la clé métier d'une entité, pour lire une relation : text, integer ou date. */
function typeDeCle(modele, ref) {
  const e = modele.entities[ref];
  const t = e?.key ? e.members[e.key]?.type : null;
  return t === 'integer' || t === 'date' ? t : 'text';
}

/** Descripteur d'un membre pour les conversions de src/tableur (voir l'en-tête de conversions.js). */
function descripteur(modele, m) {
  if (m.kind === 'relation') return { type: 'relation', plusieurs: !A_UN.has(m.relation), cle: typeDeCle(modele, m.target) };
  if (m.type === 'enum') return { type: 'enum', valeurs: modele.enums[m.enum]?.values ?? [] };
  return { type: m.type };
}

// ---------------------------------------------------------------- droits et fenêtre

/** Fenêtre de la reprise : à l'essai, ouverte sauf importClosed (section 9) ; aucune fin dans la référence. */
/**
 * Fenêtre de la reprise (section 9) : { open, until, reason }. À l'essai, ouverte sauf importClosed ; la référence ne
 * connaît ni fin ni motif (until et reason null). En production, until et reason sont l'instant et le motif fixés par
 * l'exploitant (DEFAR_REPRISE_DE_DONNEES_JUSQUA, DEFAR_REPRISE_DE_DONNEES_MOTIF).
 */
export const fenetre = (moteur) => ({ open: !moteur.repriseFermee, until: null, reason: null });

/** Contrôle 2 de la section 7, première partie : un rôle de la session cite la reprise. */
function exigerRubrique(moteur, session, reprise) {
  if (!reprisesPermises(moteur, session).includes(reprise.id)) interdit(`vous ne pouvez pas lancer la reprise « ${reprise.label} »`);
}

/**
 * Contrôle 2 de la section 7, suite : un rôle de la session, sans for, de portée all s'il en porte une et sans filter
 * sur l'entité, a write avec create (et update si onExisting vaut update) ; puis chaque membre repris, hors membre
 * d'état cité par states, membre readOnly du domaine et référence séquentielle, est en write pour la session.
 */
function exigerDroits(moteur, session, reprise) {
  const ref = reprise.entity;
  const e = moteur.modele.entities[ref];
  const admis = (session.roles ?? []).some((role) => {
    const def = moteur.modele.moduleRoles[role];
    if (!def || def.for !== undefined || (def.scope !== undefined && def.scope !== 'all')) return false;
    const d = def.entities?.[ref];
    return Boolean(d && d.access === 'write' && !d.filter && d.create && (reprise.onExisting !== 'update' || d.update));
  });
  if (!admis) interdit(`vous ne pouvez pas écrire les ${e.label.plural.toLowerCase()} de la reprise « ${reprise.label} »`);
  for (const [nom, colonne] of membresRepris(reprise)) {
    const m = e.members[nom];
    if (m.readOnly || m.sequence || reprise.states?.[nom]) continue;
    if (moteur.niveauEntite(session, ref, nom, (droits) => droits.create) !== 'write') {
      interdit(`${colonne ? `la colonne « ${colonne} » remplit` : 'la reprise remplit'} « ${m.label} », qui ne se saisit pas`, 'attribute-not-writable');
    }
  }
}

function exigerFenetre(moteur) {
  if (moteur.repriseFermee) refuser(409, 'import-closed', "la reprise de données est fermée : l'exploitant l'ouvre pour la mise en service");
}

/** Octets du fichier reçu (champ file d'un envoi multipart, déjà décodé : { content } en base64). */
function octetsDu(corps) {
  if (!estObjet(corps) || typeof corps.content !== 'string') mauvaiseRequete('le fichier se dépose en multipart/form-data, champ file');
  const octets = Buffer.from(corps.content, 'base64');
  if (octets.length > TAILLE_MAXIMALE) refuser(413, 'too-large', 'le fichier dépasse 10 Mio');
  return octets;
}

// ---------------------------------------------------------------- juge d'unicité par index

/**
 * Juge d'unicité par index (décision 15) : pour chaque entité et chaque liste de membres uniques, la table des clés
 * vers les identifiants, construite à la première question depuis le magasin, puis tenue à jour par les seules lignes
 * acceptées (une ligne refusée est annulée par son point de reprise et n'est jamais notée). Même réponse que le
 * parcours de la table de Moteur.valider.
 */
class JugeDUnicite {
  constructor(moteur) { this.moteur = moteur; this.index = new Map(); }

  static cle(noms, enr) { return JSON.stringify(noms.map((n) => enr[n] ?? null)); }

  table(ref, noms) {
    const id = `${ref}|${noms.join(',')}`;
    let t = this.index.get(id);
    if (!t) {
      t = { ref, noms, cles: new Map() };
      for (const x of this.moteur.magasin.tous(ref)) if (!x._deleted) this.ajouter(t, x);
      this.index.set(id, t);
    }
    return t;
  }

  ajouter(t, enr) {
    const k = JugeDUnicite.cle(t.noms, enr);
    if (!t.cles.has(k)) t.cles.set(k, new Set());
    t.cles.get(k).add(enr.id);
  }

  prise(ref, noms, apres) {
    const ids = this.table(ref, noms).cles.get(JugeDUnicite.cle(noms, apres));
    return Boolean(ids && [...ids].some((id) => id !== apres.id));
  }

  /** Une ligne acceptée : l'enregistrement quitte son ancienne clé et prend la nouvelle, dans chaque table de son entité. */
  noter(ref, avant, apres) {
    for (const t of this.index.values()) {
      if (t.ref !== ref) continue;
      if (avant) t.cles.get(JugeDUnicite.cle(t.noms, avant))?.delete(avant.id);
      this.ajouter(t, apres);
    }
  }
}

// ---------------------------------------------------------------- jugement d'un fichier

/**
 * Juge toutes les lignes d'un fichier, dans la transaction ouverte par l'appelant (annulée pour un contrôle à blanc) :
 * lecture et conversions, identité, existant, états, écriture avec les contrôles d'une création ou d'une
 * modification, référence séquentielle, circuits. Rend { lignes, plan, ignorees, counts } ; lève 422 sur une erreur
 * de lot (fichier illisible, colonne absente, lot trop grand…).
 */
function juger(moteur, session, reprise, octets, lot) {
  const { modele, magasin } = moteur;
  const ref = reprise.entity;
  const e = modele.entities[ref];
  let lu;
  try {
    lu = lireFichier(octets, reprise.source, { colonnes: Object.keys(reprise.columns) });
  } catch (x) {
    if (x instanceof ErreurDeLot) refuser(422, x.code, x.message);
    throw x;
  }
  const colonnes = membresRepris(reprise);
  const contexte = { fuseau: moteur.fuseau, date1904: lu.date1904 };
  const exemptions = { notInPast: new Set(reprise.exempt?.notInPast ?? []), rules: new Set(reprise.exempt?.rules ?? []) };
  const juge = new JugeDUnicite(moteur);
  const createurs = moteur.rolesSur(session, ref).filter((r) => r.droits.create);
  const etats = new Map((moteur.workflowsDe.get(ref) ?? []).map((w) => [w.stateField, w]));

  // Erreur d'une ligne sur un membre : colonne qui le remplit, chemin, code, message fixe.
  const erreurSur = (nom, code, message = null) => {
    const m = e.members[nom];
    const colonne = colonnes.get(nom) ?? null;
    const texte = MESSAGES[code] ? `« ${m?.label ?? nom} » ${MESSAGES[code]}` : message ?? `« ${m?.label ?? nom} » : contrôle non respecté`;
    return { ...(colonne ? { column: colonne } : {}), path: nom, code, message: texte };
  };
  const erreurDeLigne = (code, message = null) => ({ path: '', code, message: MESSAGES_DE_LIGNE[code] ?? message ?? 'ligne refusée' });

  // 1. Conversions, puis valeurs fixes.
  const lignes = lu.lignes.map((l) => {
    const ligne = { line: l.numero, errors: [], warnings: [], valeurs: {} };
    if (l.erreur) { ligne.errors.push(erreurDeLigne(l.erreur, l.message)); return ligne; }
    for (const [colonne, c] of Object.entries(reprise.columns)) {
      const m = e.members[c.member];
      const r = convertir(l.cellules[colonne], descripteur(modele, m), c, contexte);
      if (r.erreur) ligne.errors.push({ column: colonne, path: c.member, code: r.erreur.code, message: `« ${colonne} » : ${r.erreur.message}` });
      else ligne.valeurs[c.member] = r.valeur;
    }
    for (const [nom, v] of Object.entries(reprise.constants ?? {})) ligne.valeurs[nom] = v;
    return ligne;
  });

  // 2. Identité : membres de match tous renseignés ; deux lignes de même identité sont refusées toutes les deux.
  const identite = (valeurs) => JSON.stringify(reprise.match.map((n) => valeurs[n] ?? null));
  const parIdentite = new Map();
  for (const ligne of lignes) {
    if (ligne.errors.length) continue;
    const manquants = reprise.match.filter((n) => vide(ligne.valeurs[n]));
    if (manquants.length) { for (const n of manquants) ligne.errors.push(erreurSur(n, 'required')); continue; }
    const k = identite(ligne.valeurs);
    if (!parIdentite.has(k)) parIdentite.set(k, []);
    parIdentite.get(k).push(ligne);
  }
  for (const memes of parIdentite.values()) {
    if (memes.length > 1) for (const ligne of memes) ligne.errors.push(erreurSur(reprise.match[0], 'doublon'));
  }

  // Clés métier présentes dans le fichier, pour une relation de l'entité vers elle-même (une structure qui désigne
  // son parent par une ligne plus loin) : la ligne attend celle qui crée sa cible (deux passes).
  const cleDeLEntite = e.key;
  const clesDuFichier = new Map();
  if (cleDeLEntite) {
    for (const ligne of lignes) {
      if (!ligne.errors.length && !vide(ligne.valeurs[cleDeLEntite])) clesDuFichier.set(moteur.cleDe(ref, ligne.valeurs[cleDeLEntite]), ligne);
    }
  }

  // Index de l'existant par identité (hors supprimés), construit une fois.
  const existants = new Map();
  for (const x of magasin.tous(ref)) if (!x._deleted) existants.set(JSON.stringify(reprise.match.map((n) => x[n] ?? null)), x);

  const marqueDe = (id) => magasin.lire(MARQUES, `${ref}|${id}`);
  const memesValeurs = (enr, valeurs) => Object.entries(valeurs).every(([nom, v]) => {
    const m = e.members[nom];
    const a = enr[nom] ?? null;
    if (m.kind === 'relation' && !A_UN.has(m.relation)) return JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(v ?? [])].sort());
    return JSON.stringify(a) === JSON.stringify(v ?? null);
  });

  /** Résout les relations (clé métier → identifiant). Rend { valeurs, attend } ; attend : la ligne du fichier attendue. */
  const resoudre = (ligne) => {
    const valeurs = { ...ligne.valeurs };
    // Gardées à part : une ligne qui attend sera rejugée, ses erreurs ne doivent pas compter deux fois.
    const erreurs = [];
    for (const [nom, v] of Object.entries(ligne.valeurs)) {
      const m = e.members[nom];
      if (m.kind !== 'relation' || v === null) continue;
      const cles = Array.isArray(v) ? v : [v];
      const ids = [];
      for (const cle of cles) {
        const cible = moteur.parCle(m.target, cle);
        if (cible) { ids.push(cible.id); continue; }
        const attendue = m.target === ref ? clesDuFichier.get(moteur.cleDe(ref, cle)) : null;
        // Une ligne attendue déjà refusée ne créera pas sa cible : la référence est introuvable, comme pour une clé absente.
        if (attendue && attendue !== ligne && !attendue.issue && !attendue.errors.length) return { attend: attendue };
        erreurs.push(erreurSur(nom, 'reference'));
        break;
      }
      valeurs[nom] = Array.isArray(v) ? ids : ids[0] ?? null;
    }
    ligne.errors.push(...erreurs);
    return { valeurs };
  };

  /** Juge et écrit une ligne (derrière un point de reprise). Rend 'attend' si elle attend une autre ligne. */
  const traiter = (ligne) => {
    const { valeurs, attend } = resoudre(ligne);
    if (attend) { ligne.attend = attend; return 'attend'; }
    if (ligne.errors.length) return null;
    const annuler = magasin.pointDeReprise();
    try {
      const existant = existants.get(JSON.stringify(reprise.match.map((n) => valeurs[n] ?? null))) ?? null;
      if (existant) traiterExistant(ligne, existant, valeurs);
      else creer(ligne, valeurs);
      if (ligne.errors.length) annuler();
    } catch (x) {
      annuler();
      if (!(x instanceof Probleme)) throw x;
      if (x.code === 'validation') for (const err of x.errors) ligne.errors.push(err.path ? erreurSur(err.path, err.code, err.message) : erreurDeLigne(err.code, err.message));
      else if (x.code === 'attribute-not-writable') ligne.errors.push(erreurDeLigne('forbidden'));
      else ligne.errors.push(erreurDeLigne(x.code));
    }
    return null;
  };

  const validerOuRefuser = (avant, apres) => {
    const erreurs = moteur.valider(ref, avant, apres, session, { exemptions, unicite: juge });
    for (const err of erreurs) ligne_.errors.push(err.path ? erreurSur(err.path, err.code, err.message) : erreurDeLigne(err.code, err.message));
  };
  let ligne_ = null;

  const traiterExistant = (ligne, avant, recues) => {
    ligne.record = avant.id;
    ligne.existant = true;
    ligne.version = avant._version;
    // Valeurs effectives, celles qu'écrirait une création : une cellule vide vaut la valeur par défaut (session du
    // système) ; une référence séquentielle vide garde le numéro attribué.
    const valeurs = {};
    const brouillon = { ...avant, ...recues };
    for (const [nom, v] of Object.entries(recues)) {
      const m = e.members[nom];
      if (!vide(v)) { valeurs[nom] = v; continue; }
      if (m.kind === 'attribute' && m.sequence) continue;
      valeurs[nom] = moteur.defaut(ref, nom, m, brouillon, moteur.SYSTEME) ?? (m.kind === 'relation' && !A_UN.has(m.relation) ? [] : null);
    }
    if (memesValeurs(avant, valeurs)) { ligne.issue = 'unchanged'; return; }
    if (reprise.onExisting !== 'update') { ligne.errors.push(erreurSur(reprise.match[0], 'existe')); return; }
    const marque = marqueDe(avant.id);
    if (!marque || marque.import !== reprise.id) { ligne.errors.push(erreurSur(reprise.match[0], 'existe')); return; }
    if (marque.version !== avant._version) { ligne.errors.push(erreurSur(reprise.match[0], 'modifie-depuis')); return; }
    for (const sf of etats.keys()) {
      if (valeurs[sf] !== undefined && valeurs[sf] !== avant[sf]) { ligne.errors.push(erreurSur(sf, 'etat-modifie')); return; }
    }
    const clos = !flux.modifiable(moteur, ref, avant);
    if (clos && !reprise.correctClosed) { ligne.errors.push(erreurSur(reprise.match[0], 'etat-clos')); return; }
    const apres = { ...avant };
    for (const [nom, v] of Object.entries(valeurs)) {
      const m = e.members[nom];
      // Un numéro attribué ne se remplace jamais (décision 4 du premier document).
      if (m.sequence && !vide(avant[nom]) && JSON.stringify(avant[nom]) !== JSON.stringify(v ?? null)) { ligne.errors.push(erreurSur(nom, 'attribute-not-writable')); return; }
      apres[nom] = v;
    }
    moteur.garderOrganisation(session, ref, 'update', avant, apres, moteur.rolesSur(session, ref).filter((r) => r.droits.update));
    apres._version = avant._version + 1;
    moteur.auditer(apres, session, false);
    magasin.remplacer(ref, apres);
    ligne_ = ligne;
    validerOuRefuser(avant, apres);
    if (ligne.errors.length) return;
    const roles = moteur.acces(session, ref, avant).roles.filter((r) => r.droits.update).map((r) => r.role);
    journal.modification(moteur, ref, avant, apres, session, { roles, reprise: { reprise, lot } });
    porterCompteurs(apres);
    ligne.issue = 'updated';
    if (clos) ligne.closedCorrection = true;
    marquer(apres, clos ? 'corrected' : 'updated');
    juge.noter(ref, avant, apres);
  };

  const creer = (ligne, valeurs) => {
    // États admis (etat-non-admis) : un état reçu doit être cité par states.
    for (const sf of etats.keys()) {
      if (valeurs[sf] !== undefined && valeurs[sf] !== null && !(reprise.states?.[sf] ?? []).includes(valeurs[sf])) { ligne.errors.push(erreurSur(sf, 'etat-non-admis')); return; }
    }
    const enr = { id: magasin.nouvelIdentifiant(), _version: 1, _deleted: false };
    const brouillon = { ...valeurs };
    for (const [nom, m] of Object.entries(e.members)) {
      if (m.kind === 'attribute' && m.computed) continue;
      if (m.kind === 'relation' && !moteur.porteLaRelation(ref, nom, m)) continue;
      // Une cellule vide prend la valeur par défaut, évaluée avec la session du système (décision 5) : jamais le
      // rattachement de l'opérateur pour la structure d'une entité cloisonnée.
      const recu = valeurs[nom];
      const d = vide(recu) ? moteur.defaut(ref, nom, m, brouillon, moteur.SYSTEME) : recu;
      enr[nom] = d ?? (m.kind === 'relation' && !A_UN.has(m.relation) ? [] : null);
      brouillon[nom] = enr[nom];
    }
    // Référence séquentielle (section 8) : une valeur reprise est gardée ; vide, elle est attribuée si l'attribut est
    // numéroté à la création, sinon elle reste vide (avertissement reference-absente).
    for (const [nom, m] of Object.entries(e.members)) {
      if (m.kind !== 'attribute' || !m.sequence || !vide(enr[nom])) continue;
      if ((moteur.numerotesALaCreation.get(ref) ?? []).includes(nom)) enr[nom] = numerotation.prochainNumero(moteur, ref, nom);
      else ligne.warnings.push({ path: nom, code: 'reference-absente', message: MESSAGES_DE_LIGNE['reference-absente'] });
    }
    moteur.garderOrganisation(session, ref, 'create', null, enr, createurs);
    moteur.auditer(enr, session, true);
    magasin.inserer(ref, enr);
    ligne_ = ligne;
    validerOuRefuser(null, enr);
    if (ligne.errors.length) return;
    // Cloisonnement : une structure vide est refusée, sauf unscoped: allow (avertissement et réserve au bon).
    if (organisation.cheminDe(modele, ref) && organisation.structureDeLEnregistrement(moteur, ref, enr) === null) {
      if (reprise.unscoped === 'allow') ligne.warnings.push(erreurDeLigne('hors-de-toute-portee'));
      else { ligne.errors.push(erreurDeLigne('hors-de-toute-portee')); return; }
    }
    const roles = moteur.acces(session, ref, enr).roles.filter((r) => r.droits.create).map((r) => r.role);
    if (!roles.length) { ligne.errors.push(erreurDeLigne('forbidden')); return; }
    porterCompteurs(enr);
    historique.creationParReprise(moteur, ref, enr, session, { reprise, lot, roles });
    journal.creation(moteur, ref, enr, session, { roles, reprise: { reprise, lot } });
    if (reprise.openCircuits) {
      const declaredAuthor = moteur.loginDe(enr[reprise.openCircuits.author] ?? null);
      const refus = flux.previsionDesCircuits(moteur, ref, enr, { openedBy: session.login, declaredAuthor });
      if (refus) { ligne.errors.push(erreurDeLigne(refus)); return; }
      flux.ouvrirCircuits(moteur, ref, enr.id, session, { chargement: true, reprise: { declaredAuthor } });
    }
    ligne.issue = 'created';
    ligne.record = enr.id;
    ligne.version = null;
    marquer(magasin.lire(ref, enr.id), 'created');
    juge.noter(ref, null, enr);
  };

  // Compteurs portés au rang des numéros repris qui suivent le format (valeur = max(valeur, n)).
  const porterCompteurs = (enr) => {
    for (const [nom, m] of Object.entries(e.members)) {
      if (m.kind !== 'attribute' || !m.sequence) continue;
      const n = relireNumero(m.sequence.format, enr[nom]);
      if (n) magasin.porterCompteur(cleDeCompteur(ref, nom, n.periode), n.n);
    }
  };

  const marquer = (enr, outcome) => {
    const marque = { id: `${ref}|${enr.id}`, entity: ref, record: enr.id, import: reprise.id, run: lot, outcome, at: moteur.instant(), by: session.login, version: enr._version };
    if (magasin.lire(MARQUES, marque.id)) magasin.remplacer(MARQUES, marque);
    else magasin.inserer(MARQUES, marque);
  };

  // 3 à 8. Lignes jugées dans l'ordre du fichier ; une ligne qui attend une ligne plus loin est rejugée ensuite,
  // tant qu'une passe fait avancer. Celles qui restent se désignent les unes les autres (cycle) ou attendent, sans en
  // être, une ligne d'une telle boucle (reference).
  let enAttente = [];
  for (const ligne of lignes) if (traiter(ligne) === 'attend') enAttente.push(ligne);
  for (let avance = true; enAttente.length && avance;) {
    const suivantes = [];
    for (const ligne of enAttente) {
      delete ligne.attend;
      if (traiter(ligne) === 'attend') suivantes.push(ligne);
    }
    avance = suivantes.length < enAttente.length;
    enAttente = suivantes;
  }
  const dansUneBoucle = (depart) => {
    const vues = new Set();
    for (let l = depart.attend; l && !vues.has(l); l = l.attend) {
      if (l === depart) return true;
      vues.add(l);
    }
    return false;
  };
  const boucles = new Set(enAttente.filter(dansUneBoucle));
  for (const ligne of enAttente) {
    const nom = Object.keys(ligne.valeurs).find((n) => e.members[n].kind === 'relation' && e.members[n].target === ref);
    ligne.errors.push(boucles.has(ligne) ? { ...erreurSur(nom, 'cycle'), message: MESSAGES_DE_LIGNE.cycle } : erreurSur(nom, 'reference'));
  }

  const items = lignes.map((l) => {
    const issue = l.errors.length ? 'rejected' : l.issue;
    return {
      line: l.line,
      outcome: issue,
      // record : l'enregistrement de la ligne, pour y renvoyer depuis le compte rendu ; une ligne refusée ne le porte
      // que s'il existait déjà (une création refusée n'a rien écrit), une ligne créée que dans un lot appliqué.
      ...(l.record && (issue !== 'rejected' || l.existant) ? { record: l.record } : {}),
      ...(l.closedCorrection ? { closedCorrection: true } : {}),
      ...(l.errors.length ? { errors: l.errors } : {}),
      ...(l.warnings.length ? { warnings: l.warnings } : {}),
    };
  });
  const plan = lignes.map((l) => {
    const issue = l.errors.length ? 'rejected' : l.issue;
    const cible = issue === 'updated' || issue === 'unchanged';
    return { line: l.line, outcome: issue, entity: ref, record: cible ? l.record : null, version: cible ? l.version : null };
  });
  const counts = Object.fromEntries(ISSUES.map((x) => [x, items.filter((i) => i.outcome === x).length]));
  counts.warnings = items.filter((i) => i.warnings).length;
  return { items, plan, ignorees: lu.ignorees, counts };
}

// ---------------------------------------------------------------- lots

const personne = (moteur, login) => ({ login, label: moteur.nomDe(login) });

function exemptionsDe(reprise, moteur = null) {
  const e = moteur?.modele.entities[reprise.entity];
  const libelleDe = (nom) => e?.members[nom]?.label ?? nom;
  return [
    ...(reprise.exempt?.notInPast ?? []).map((member) => ({ kind: 'notInPast', member, ...(moteur ? { label: `« ${libelleDe(member)} » peut être dans le passé` } : {}) })),
    ...(reprise.exempt?.rules ?? []).map((rule) => ({ kind: 'rule', rule, ...(moteur ? { label: moteur.modele.rules[rule]?.label ?? rule } : {}) })),
  ];
}

/**
 * Colonnes que le fichier doit porter (GET /api/imports) : texte d'en-tête, membre rempli, son libellé et son type, et
 * la conversion déclarée (format de date, séparateurs, textes du vrai et du faux, table des valeurs). Toutes sont
 * obligatoires dans le fichier (colonne-absente) ; required dit si la cellule peut rester vide.
 */
function colonnesAttendues(moteur, reprise) {
  const e = moteur.modele.entities[reprise.entity];
  return Object.entries(reprise.columns).map(([header, c]) => {
    const m = e.members[c.member];
    const { member, ...conversion } = c;
    return {
      header,
      member,
      label: m?.label ?? member,
      type: m?.kind === 'relation' ? 'relation' : m?.type,
      required: Boolean(m?.required) && m?.default === undefined && m?.sequence === undefined,
      ...conversion,
    };
  });
}

/** Comptes par colonne d'un lot : en-tête → { errors, warnings } (lignes qui en portent au moins un sur la colonne). */
function comptesParColonne(lignes) {
  const comptes = {};
  for (const l of lignes) {
    for (const [nature, liste] of [['errors', l.errors ?? []], ['warnings', l.warnings ?? []]]) {
      for (const colonne of new Set(liste.map((x) => x.column).filter(Boolean))) {
        comptes[colonne] ??= { errors: 0, warnings: 0 };
        comptes[colonne][nature] += 1;
      }
    }
  }
  return comptes;
}

/** Forme servie d'un lot ; avec items, les lignes du compte rendu filtrées par issue et paginées. */
function servirLot(moteur, lot, requete = null) {
  const { _seq, lignes, planLignes, ...reste } = lot;
  const sortie = { ...reste, by: personne(moteur, lot.by), columns: comptesParColonne(lignes) };
  if (!requete) return sortie;
  // Sans outcome : les lignes refusées et celles qui portent un avertissement ; warnings : ces dernières seules.
  const issue = typeof requete.outcome === 'string' && requete.outcome !== '' ? requete.outcome : null;
  if (issue !== null && issue !== 'all' && issue !== 'warnings' && !ISSUES.includes(issue)) mauvaiseRequete(`outcome : ${[...ISSUES, 'warnings', 'all'].join(', ')}`);
  const colonne = typeof requete.column === 'string' && requete.column !== '' ? requete.column : null;
  const surLaColonne = (l) => !colonne || [...(l.errors ?? []), ...(l.warnings ?? [])].some((x) => x.column === colonne);
  const retenue = (l) => issue === 'all' || (issue === null ? l.outcome === 'rejected' || Boolean(l.warnings) : issue === 'warnings' ? Boolean(l.warnings) : l.outcome === issue);
  const choisies = lignes.filter((l) => retenue(l) && surLaColonne(l));
  const size = Math.min(Math.max(entierLu(requete.size) || 200, 1), 1000);
  const page = Math.max(entierLu(requete.page) || 1, 1);
  return { ...sortie, items: choisies.slice((page - 1) * size, page * size), page, size, total: choisies.length };
}

/**
 * Lignes d'un lot qui n'est pas appliqué : une ligne created n'y cite pas son enregistrement, qui n'existe pas (la
 * transaction du contrôle, ou de l'application refusée, est annulée).
 */
const sansCreations = (items) => items.map((i) => {
  if (i.outcome !== 'created' || !i.record) return i;
  const { record, ...reste } = i;
  return reste;
});

function nouvelIdentifiantDeLot(moteur) {
  return identifiantDe(`lot-de-reprise:${moteur.magasin.tous(LOTS).length + 1}`);
}

/** Transaction du jugement : rend le résultat ; garder(resultat) décide si elle est validée (sinon annulée). */
function dansUneTransaction(moteur, fn, garder = () => false) {
  let resultat;
  try {
    moteur.magasin.transaction(() => {
      resultat = fn();
      if (!garder(resultat)) throw ANNULER;
    });
  } catch (x) {
    if (x !== ANNULER) throw x;
  }
  return resultat;
}

// ---------------------------------------------------------------- routes

/** GET /api/imports : fenêtre, et reprises que la session peut lancer, avec leur ordre indicatif et le dernier lot appliqué. */
export function lister(moteur, session) {
  const permises = reprisesPermises(moteur, session);
  const lots = moteur.magasin.tous(LOTS);
  return {
    window: fenetre(moteur),
    items: permises.map((id) => {
      const r = moteur.modele.imports[id];
      const e = moteur.modele.entities[r.entity];
      // after : reprises du même module dont elle cite l'entité par une relation reprise (décision 12).
      const cibles = new Set([...membresRepris(r).keys()].map((n) => e.members[n]).filter((m) => m.kind === 'relation').map((m) => m.target));
      const after = Object.entries(moteur.modele.imports).filter(([autre, x]) => autre !== id && x.module === r.module && cibles.has(x.entity)).map(([autre]) => autre);
      const dernier = lots.filter((l) => l.import === id && l.status === 'applied').at(-1);
      return {
        id,
        label: r.label,
        ...(r.description ? { description: r.description } : {}),
        entity: r.entity,
        source: r.source,
        columns: colonnesAttendues(moteur, r),
        exemptions: exemptionsDe(r, moteur),
        after,
        lastApplied: dernier ? { at: dernier.appliedAt, run: dernier.id, counts: dernier.counts } : null,
      };
    }),
  };
}

/** POST /api/imports/{module}/{nom}/check : contrôle à blanc → 201 et le lot checked (même avec des refus). */
export function controler(moteur, session, module, nom, corps) {
  const reprise = repriseDe(moteur, module, nom);
  exigerRubrique(moteur, session, reprise);
  exigerDroits(moteur, session, reprise);
  exigerFenetre(moteur);
  const octets = octetsDu(corps);
  const id = nouvelIdentifiantDeLot(moteur);
  const resultat = dansUneTransaction(moteur, () => juger(moteur, session, reprise, octets, id));
  // Journal hors de la transaction annulée : le lot contrôlé reste lisible et applicable.
  const lot = {
    id,
    import: reprise.id,
    label: reprise.label,
    entity: reprise.entity,
    status: 'checked',
    by: session.login,
    checkedAt: moteur.instant(),
    appliedAt: null,
    windowUntil: fenetre(moteur).until,
    file: { sha256: sha256(octets), size: octets.length, lines: resultat.items.length },
    model: empreinteDuModele(moteur),
    declaration: empreinteDeLaDeclaration(moteur, reprise.id),
    plan: { sha256: sha256(jsonCanonique(resultat.plan)) },
    counts: resultat.counts,
    ignoredColumns: resultat.ignorees,
    exemptions: exemptionsDe(reprise, moteur),
    lignes: sansCreations(resultat.items),
    planLignes: resultat.plan,
  };
  moteur.magasin.inserer(LOTS, lot);
  return servirLot(moteur, lot, {});
}

/**
 * POST /api/imports/{module}/{nom}/runs/{id}/apply : application tout ou rien du lot contrôlé, sur le même fichier et
 * le plan confirmé (section 0.2). Rend le lot applied ; ou 422 import-rejected (une ligne refusée au rejeu) ; ou 409
 * import-plan-changed (le plan rejugé diffère) : rien n'est écrit, et le lot est journalisé rejected.
 */
export function appliquer(moteur, session, module, nom, idLot, corps) {
  const reprise = repriseDe(moteur, module, nom);
  exigerRubrique(moteur, session, reprise);
  exigerDroits(moteur, session, reprise);
  exigerFenetre(moteur);
  const octets = octetsDu(corps);
  if (typeof corps.plan !== 'string' || corps.plan === '') mauvaiseRequete("le champ plan porte l'empreinte du plan confirmé");
  const lot = moteur.magasin.lire(LOTS, idLot);
  if (!lot || lot.import !== reprise.id) introuvable('lot inconnu');
  if (lot.by !== session.login) interdit("ce lot a été contrôlé par une autre personne : contrôlez le fichier vous-même avant de l'appliquer", 'import-not-yours');
  if (lot.status === 'applied') refuser(409, 'import-applied', 'ce lot est déjà appliqué');
  if (sha256(octets) !== lot.file.sha256) refuser(409, 'import-file-changed', "le fichier n'est pas celui du contrôle : contrôlez-le à nouveau");
  if (lot.status !== 'checked' || lot.model !== empreinteDuModele(moteur) || lot.declaration !== empreinteDeLaDeclaration(moteur, reprise.id)) {
    refuser(409, 'import-stale', "le modèle ou la reprise ont changé depuis le contrôle, ou ce lot a été refusé : contrôlez le fichier à nouveau");
  }
  if (lot.counts.rejected) refuser(409, 'import-has-rejections', 'ce lot a des lignes refusées : corrigez le fichier et contrôlez-le à nouveau');
  if (corps.plan !== lot.plan.sha256) refuser(409, 'import-plan-changed', "le plan confirmé n'est pas celui du contrôle");

  const maintenant = moteur.instant();
  let ecarts = [];
  const resultat = dansUneTransaction(moteur, () => juger(moteur, session, reprise, octets, lot.id), (r) => {
    if (r.counts.rejected) return false;
    ecarts = r.plan.filter((p, i) => jsonCanonique(p) !== jsonCanonique(lot.planLignes[i] ?? null))
      .map((p) => ({ line: p.line, planned: lot.planLignes.find((x) => x.line === p.line)?.outcome ?? null, outcome: p.outcome }));
    if (r.plan.length !== lot.planLignes.length || ecarts.length) return false;
    // Lot appliqué dans la transaction des écritures métier : pas d'écriture sans preuve, ni de preuve sans écriture.
    moteur.magasin.remplacer(LOTS, { ...lot, status: 'applied', appliedAt: maintenant, counts: r.counts, lignes: r.items, planLignes: r.plan });
    return true;
  });
  const apres = moteur.magasin.lire(LOTS, lot.id);
  if (apres.status === 'applied') return servirLot(moteur, apres, {});
  // Refusé au rejeu : journalisé hors de la transaction annulée.
  const refuse = { ...lot, status: 'rejected', rejectedAt: maintenant, counts: resultat.counts, lignes: sansCreations(resultat.items), planLignes: resultat.plan };
  moteur.magasin.remplacer(LOTS, refuse);
  if (resultat.counts.rejected) {
    refuser(422, 'import-rejected', `${resultat.counts.rejected} ligne${resultat.counts.rejected > 1 ? 's' : ''} refusée${resultat.counts.rejected > 1 ? 's' : ''} : rien n'est écrit`, resultat.items.filter((i) => i.outcome === 'rejected'));
  }
  refuser(409, 'import-plan-changed', "les données ont changé depuis le contrôle : rien n'est écrit, contrôlez le fichier à nouveau", ecarts);
}

/** GET /api/imports/{module}/{nom}/runs : journal des lots, le plus récent d'abord, paginé ; lisible fenêtre fermée. */
export function lots(moteur, session, module, nom, requete = {}) {
  const reprise = repriseDe(moteur, module, nom);
  exigerRubrique(moteur, session, reprise);
  const tous = moteur.magasin.tous(LOTS).filter((l) => l.import === reprise.id).reverse().map((l) => servirLot(moteur, l));
  const size = Math.min(Math.max(entierLu(requete.size) || 20, 1), 200);
  const page = Math.max(entierLu(requete.page) || 1, 1);
  return { items: tous.slice((page - 1) * size, page * size), page, size, total: tous.length };
}

function lotDe(moteur, session, module, nom, id) {
  const reprise = repriseDe(moteur, module, nom);
  exigerRubrique(moteur, session, reprise);
  const lot = moteur.magasin.lire(LOTS, id);
  if (!lot || lot.import !== reprise.id) introuvable('lot inconnu');
  return lot;
}

/** GET /api/imports/{module}/{nom}/runs/{id} : le lot et son compte rendu (sans outcome : refusées et avertissements ; rejected, warnings, all, …). */
export function lot(moteur, session, module, nom, id, requete = {}) {
  return servirLot(moteur, lotDe(moteur, session, module, nom, id), requete);
}

/**
 * GET …/runs/{id}/report : compte rendu en CSV (UTF-8 avec marque d'ordre des octets, séparateur « ; ») : une ligne par
 * erreur ou avertissement, une ligne pour une ligne sans remarque. Aucune valeur de cellule.
 */
export function compteRendu(moteur, session, module, nom, id) {
  const lot = lotDe(moteur, session, module, nom, id);
  const champ = (v) => {
    const t = String(v ?? '');
    return /[;"\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  };
  const rangs = [['ligne', 'issue', 'nature', 'colonne', 'chemin', 'code', 'message']];
  for (const l of lot.lignes) {
    const remarques = [...(l.errors ?? []).map((x) => ['erreur', x]), ...(l.warnings ?? []).map((x) => ['avertissement', x])];
    if (!remarques.length) rangs.push([l.line, l.outcome, '', '', '', '', '']);
    for (const [nature, x] of remarques) rangs.push([l.line, l.outcome, nature, x.column ?? '', x.path ?? '', x.code, x.message]);
  }
  const texte = `﻿${rangs.map((r) => r.map(champ).join(';')).join('\r\n')}\r\n`;
  return { status: 200, corps: Buffer.from(texte, 'utf8').toString('base64'), type: 'text/csv; charset=utf-8', nom: `reprise-${lot.id}.csv`, cache: 'no-store' };
}

/**
 * Marque servie avec la fiche d'un enregistrement d'une entité visée par une reprise (section 7) : null, ou le dernier
 * lot qui l'a écrit.
 */
export function marqueServie(moteur, ref, id) {
  const m = moteur.magasin.lire(MARQUES, `${ref}|${id}`);
  if (!m) return null;
  return { import: m.import, label: moteur.modele.imports[m.import]?.label ?? m.import, run: m.run, outcome: m.outcome, at: m.at, by: personne(moteur, m.by) };
}
