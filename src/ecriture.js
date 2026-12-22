// Écriture commune du projet et de son brouillon (docs/conception-edition-directe.md, décision 15, section 11).
//
// Tous les écrivains de l'outillage (studio, serveur MCP lancé à part, import de wf, atelier des parties à
// implémenter) écrivent sous un verrou exclusif entre processus, <projet>/.defar/ecriture.verrou, et par un
// journal d'intention, <projet>/.defar/ecriture.intention :
//
// - Verrou. Pris d'un seul geste avec son contenu (un temporaire propre lié par link, qui échoue si le verrou
//   existe) : on ne lit jamais un verrou vide. Il porte un jeton aléatoire, le numéro du processus, la machine, la
//   date et l'écrivain. Le détenteur en rafraîchit la date chaque seconde (battement de cœur). Un verrou n'est
//   réputé abandonné que si son processus n'existe plus sur la même machine, ou si son battement s'est tu depuis
//   10 minutes (ou s'il porte le numéro de ce processus avec un jeton qu'il ne détient pas : vie antérieure du même
//   numéro). Les repreneurs passent un à un sous `ecriture.reprise` (pris par link) : le verrou y est relu, renommé
//   vers un nom propre seulement s'il est encore celui jugé abandonné, et jamais supprimé s'il ne l'est pas ; les
//   restes des processus disparus (attentes, verrous renommés) sont retirés au passage. Le repreneur prend ensuite le
//   verrou par la voie ordinaire et termine l'écriture laissée en plan. Un écrivain qui attend réessaie toutes les
//   20 ms et renonce au bout de 5 s.
// - Transaction. Sous le verrou, chaque fichier nouveau est écrit en temporaire caché à côté de sa destination
//   (« .<nom>.defar-tmp-<jeton> », que l'espace et la copie du brouillon ignorent), puis l'intention liste les
//   renommages, les remplacements de dossiers et les suppressions, avec l'empreinte attendue de chaque fichier ;
//   l'écrivain vérifie avant chaque pas qu'il détient encore le verrou, fait les pas dans l'ordre et retire
//   l'intention si elle porte encore son jeton. Chaque pas se rejoue sans dommage : l'écrivain qui trouve une
//   intention la renomme d'abord vers un nom propre (un détenteur figé qui se réveille ne la trouve plus) et la
//   termine ; une suppression n'est faite que si la cible est encore celle repérée en posant l'intention. L'état
//   final est complet ou inchangé.
//
// Réentrance : un écrivain qui détient déjà le verrou (dans le même contexte asynchrone) le reprend sans attendre,
// et une écriture faite dans une transaction ouverte s'y ajoute (lectures comprises : lireTexte et existe voient
// ce que la transaction a déjà préparé). Les lecteurs ne prennent pas le verrou.
import * as fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomBytes } from 'node:crypto';
import { hostname } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

/** Refus de l'écriture commune : verrou occupé (code verrou-occupe) ou perdu (verrou-perdu). */
export class ErreurEcriture extends Error {
  constructor(message, { code } = {}) {
    super(message);
    this.name = 'ErreurEcriture';
    if (code) this.code = code;
  }
}

const entier = (v, defaut) => (Number.isFinite(Number(v)) && v !== undefined && v !== '' ? Number(v) : defaut);
/**
 * Réglages du verrou (millisecondes) : attente entre deux essais, délai avant de renoncer, battement de cœur, et
 * silence au-delà duquel un verrou dont le processus existe encore est réputé abandonné. Les tests les abrègent
 * (reglerVerrou, ou les variables DEFAR_VERROU_DELAI_MS et DEFAR_VERROU_SILENCE_MS pour un processus lancé à part).
 */
export const REGLAGES_VERROU = {
  attente: 20,
  delai: entier(process.env.DEFAR_VERROU_DELAI_MS, 5000),
  battement: 1000,
  silence: entier(process.env.DEFAR_VERROU_SILENCE_MS, 10 * 60 * 1000),
};
export function reglerVerrou(reglages) { Object.assign(REGLAGES_VERROU, reglages); }

export const FICHIER_VERROU = 'ecriture.verrou';
/** Reprise d'un verrou abandonné : un second fichier, pris par link, qui sérialise les repreneurs. */
export const FICHIER_REPRISE = 'ecriture.reprise';
export const FICHIER_INTENTION = 'ecriture.intention';
export const FORMAT_INTENTION = 'defar-intention/1';
const MARQUE_TEMPORAIRE = '.defar-tmp-';

/** Chemins de l'écriture commune d'un projet. */
export function cheminsEcriture(racine) {
  const dossier = join(resolve(racine), '.defar');
  return { dossier, verrou: join(dossier, FICHIER_VERROU), intention: join(dossier, FICHIER_INTENTION) };
}

/**
 * Projet dont le verrou garde un dossier : le projet lui-même, ou celui dont le dossier est la copie de travail du
 * brouillon (<projet>/.defar/brouillon/projet) : le verrou est celui du projet, même quand l'écriture vise la copie.
 */
export function racineDuVerrou(dossier) {
  const absolu = resolve(dossier);
  const m = /^(.*)[\\/]\.defar[\\/]brouillon(?:[\\/].*)?$/.exec(absolu);
  return m ? m[1] : absolu;
}

const contexte = new AsyncLocalStorage();
const empreinteTexte = (contenu) => createHash('sha256').update(contenu).digest('hex');
const nouveauJeton = () => randomBytes(12).toString('hex');
const pauseSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

/** Écrit un fichier et le synchronise sur le disque. */
function ecrireSynchronise(chemin, contenu) {
  const fd = fs.openSync(chemin, 'w');
  try {
    fs.writeSync(fd, typeof contenu === 'string' ? contenu : Buffer.from(contenu));
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
}

function lireTexteBrut(chemin) {
  try { return fs.readFileSync(chemin, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}
function lireOctetsBruts(chemin) {
  try { return fs.readFileSync(chemin); } catch (e) { if (e.code === 'ENOENT' || e.code === 'EISDIR') return null; throw e; }
}
function lireVerrou(chemin) {
  const texte = lireTexteBrut(chemin);
  if (texte === null) return null;
  try { return { texte, ...JSON.parse(texte) }; } catch { return { texte, illisible: true }; }
}

/**
 * Jetons de ce processus : prises en cours, verrous et reprises détenus. Un verrou au numéro de ce processus et de
 * cette machine dont le jeton n'y est pas vient d'une vie antérieure du même numéro (studio relancé dans un conteneur,
 * où les numéros se répètent) : il est abandonné.
 */
const jetonsDuProcessus = new Set();

/** Vrai si un processus de cette machine existe (process.kill(pid, 0) ; ESRCH : il n'existe plus). */
function processusExiste(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
}

/**
 * Le verrou est-il abandonné ? Seulement si son processus n'existe plus sur la même machine, ou si son battement
 * s'est tu depuis le silence réglé (doute sur un numéro de processus réutilisé, autre machine, contenu illisible).
 */
function abandonne(contenu, stat) {
  if (contenu && !contenu.illisible && contenu.machine === hostname()) {
    if (contenu.pid === process.pid) return !jetonsDuProcessus.has(contenu.jeton);
    if (!processusExiste(contenu.pid)) return true;
  }
  return Date.now() - stat.mtimeMs > REGLAGES_VERROU.silence;
}

const libelleEcrivain = (contenu) => (contenu?.ecrivain ? ` (${contenu.ecrivain})` : '');
const refusOccupe = (contenu) => new ErreurEcriture(`une autre écriture est en cours${libelleEcrivain(contenu)} : réessayez`, { code: 'verrou-occupe' });

/** Prépare la prise : le contenu du verrou dans un temporaire propre, lié ensuite par link. */
function preparerPrise(racine, ecrivain) {
  const { dossier } = cheminsEcriture(racine);
  fs.mkdirSync(dossier, { recursive: true });
  const jeton = nouveauJeton();
  jetonsDuProcessus.add(jeton);
  const contenu = { jeton, pid: process.pid, machine: hostname(), date: new Date().toISOString(), ecrivain: ecrivain ?? 'outillage' };
  const attente = join(dossier, `${FICHIER_VERROU}.${jeton}.attente`);
  ecrireSynchronise(attente, `${JSON.stringify(contenu)}\n`);
  return { racine, jeton, contenu, attente, reprises: [] };
}
/** Fin d'une prise : l'attente est retirée ; un jeton qui n'a pas donné de verrou n'est plus de ce processus. */
function finirPrise(prise, pris) {
  fs.rmSync(prise.attente, { force: true });
  if (!pris) jetonsDuProcessus.delete(prise.jeton);
}

/**
 * Un essai de prise : { pris } ; { encore } (à réessayer aussitôt : verrou disparu, ou abandonné et retiré) ;
 * { occupe: contenu } (à réessayer plus tard).
 */
function tenter(prise) {
  const { verrou } = cheminsEcriture(prise.racine);
  try {
    fs.linkSync(prise.attente, verrou);
    fs.rmSync(prise.attente, { force: true });
    return { pris: true };
  } catch (e) { if (e.code !== 'EEXIST') throw e; }
  let stat;
  let contenu;
  try {
    stat = fs.statSync(verrou);
    contenu = lireVerrou(verrou);
  } catch (e) { if (e.code === 'ENOENT') return { encore: true }; throw e; }
  if (!contenu) return { encore: true };
  if (!abandonne(contenu, stat)) return { occupe: contenu };
  const r = reprendreVerrou(prise.racine, prise.jeton, contenu);
  if (r === true) prise.reprises.push(contenu);
  // Une autre reprise est en cours : on réessaie un peu plus tard, comme pour un verrou occupé.
  if (r === 'occupee') return { occupe: contenu };
  return { encore: true };
}

// ---- Reprise d'un verrou abandonné, sérialisée ------------------------------------------------------------------
// Le renommage du verrou jugé abandonné laisse un instant la place vide : un repreneur en retard qui renommerait un
// verrou neuf ne pourrait pas toujours le remettre (un troisième écrivain prend la place). Les repreneurs passent donc
// un à un, sous `ecriture.reprise` (pris par link, comme le verrou) : sous elle, le verrou est relu et n'est renommé
// que s'il est encore celui qui a été jugé abandonné. Une reprise est abandonnée selon la même règle que le verrou.

/** Prend la reprise du projet sans attendre : rend { chemin, jeton }, ou null si une autre reprise est en cours. */
function prendreReprise(racine, jeton) {
  const { dossier } = cheminsEcriture(racine);
  const chemin = join(dossier, FICHIER_REPRISE);
  const attente = join(dossier, `${FICHIER_REPRISE}.${jeton}.attente`);
  ecrireSynchronise(attente, `${JSON.stringify({ jeton, pid: process.pid, machine: hostname(), date: new Date().toISOString() })}\n`);
  try {
    for (let essai = 0; essai < 3; essai += 1) {
      try { fs.linkSync(attente, chemin); return { chemin, jeton }; } catch (e) { if (e.code !== 'EEXIST') throw e; }
      let stat;
      let contenu;
      try {
        stat = fs.statSync(chemin);
        contenu = lireVerrou(chemin);
      } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      if (!contenu) continue;
      if (!abandonne(contenu, stat)) return null;
      // Reprise laissée par un repreneur disparu : renommée vers un nom propre, relue ; ce n'est qu'elle qu'on retire.
      const retiree = join(dossier, `${FICHIER_REPRISE}.retiree.${jeton}`);
      try { fs.renameSync(chemin, retiree); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      if (lireTexteBrut(retiree) === contenu.texte) { fs.rmSync(retiree, { force: true }); continue; }
      try { fs.linkSync(retiree, chemin); fs.rmSync(retiree, { force: true }); } catch (e) { if (e.code !== 'EEXIST' && e.code !== 'ENOENT') throw e; }
      return null;
    }
    return null;
  } finally { fs.rmSync(attente, { force: true }); }
}
function rendreReprise(reprise) {
  if (lireVerrou(reprise.chemin)?.jeton === reprise.jeton) fs.rmSync(reprise.chemin, { force: true });
}

/**
 * Restes de l'écriture commune laissés par un processus disparu (tué entre l'écriture de son attente et son retrait,
 * repreneur tué en pleine reprise) : attentes de verrou et de reprise, verrous renommés et reprises retirées, retirés
 * s'ils sont au nom d'un processus abandonné. Appelé sous la reprise. Rend leur nombre.
 */
function retirerRestes(racine) {
  const { dossier } = cheminsEcriture(racine);
  let noms;
  try { noms = fs.readdirSync(dossier); } catch { return 0; }
  let n = 0;
  for (const nom of noms) {
    if (!/^ecriture\.(?:verrou|reprise)\.(?:.+\.attente|repris\..+|retiree\..+)$/.test(nom)) continue;
    const chemin = join(dossier, nom);
    let stat;
    try { stat = fs.statSync(chemin); } catch { continue; }
    const contenu = lireVerrou(chemin);
    if (contenu && abandonne(contenu, stat)) { fs.rmSync(chemin, { force: true }); n += 1; }
  }
  return n;
}
/** Restes à examiner dans .defar (sans rien lire d'autre que les noms) ? */
const aDesRestes = (racine) => {
  try { return fs.readdirSync(cheminsEcriture(racine).dossier).some((nom) => /^ecriture\.(?:verrou|reprise)\.(?:.+\.attente|repris\..+|retiree\..+)$/.test(nom)); } catch { return false; }
};

/**
 * Retire un verrou jugé abandonné (contenu `juge`, tel qu'il a été lu), sous la reprise du projet : le verrou est
 * relu et, s'il est encore celui qui a été jugé, renommé vers un nom propre au repreneur (atomique), puis relu de
 * nouveau. Si ce n'est pas le verrou jugé (un verrou neuf, posé dans l'intervalle par un détenteur figé puis repris),
 * il est remis en place par link ; si la place est déjà prise, il est gardé sous son nouveau nom et jamais supprimé :
 * son détenteur s'arrête à sa prochaine vérification. Rend true si le verrou jugé a été retiré, false sinon, et
 * « occupee » si une autre reprise est en cours. Les restes des processus disparus sont retirés au passage. Le
 * repreneur prend ensuite le verrou par la voie ordinaire.
 */
export function reprendreVerrou(racine, jeton, juge) {
  const { dossier, verrou } = cheminsEcriture(racine);
  const reprise = prendreReprise(racine, jeton);
  if (!reprise) return 'occupee';
  try {
    if (lireTexteBrut(verrou) !== juge.texte) return false;
    const repris = join(dossier, `${FICHIER_VERROU}.repris.${jeton}`);
    try { fs.renameSync(verrou, repris); } catch (e) { if (e.code === 'ENOENT') return false; throw e; }
    if (lireTexteBrut(repris) !== juge.texte) {
      try {
        fs.linkSync(repris, verrou);
        fs.rmSync(repris, { force: true });
      } catch (e) { if (e.code !== 'EEXIST') throw e; }
      return false;
    }
    fs.rmSync(repris, { force: true });
    retirerRestes(racine);
    return true;
  } finally { rendreReprise(reprise); }
}

/** Le verrou porte-t-il encore ce jeton ? */
function detient(racine, jeton) {
  return lireVerrou(cheminsEcriture(racine).verrou)?.jeton === jeton;
}

/** Verrou pris : battement de cœur, puis reprise d'une écriture laissée en plan (intention, temporaires orphelins). */
function installer(prise) {
  const { verrou } = cheminsEcriture(prise.racine);
  const detention = { racine: prise.racine, jeton: prise.jeton, contenu: prise.contenu, actif: true, transaction: null, reprise: null };
  detention.battement = setInterval(() => {
    try {
      if (!detient(prise.racine, prise.jeton)) { clearInterval(detention.battement); return; }
      const maintenant = new Date();
      fs.utimesSync(verrou, maintenant, maintenant);
    } catch { /* le prochain battement réessaiera */ }
  }, REGLAGES_VERROU.battement);
  detention.battement.unref?.();
  try {
    // Restes laissés par un processus disparu sans que son verrou soit à reprendre (tué avant de lier son attente) :
    // retirés sous la reprise, s'il y en a et qu'aucune reprise n'est en cours.
    if (!prise.reprises.length && aDesRestes(prise.racine)) {
      const reprise = prendreReprise(prise.racine, prise.jeton);
      if (reprise) { try { retirerRestes(prise.racine); } finally { rendreReprise(reprise); } }
    }
    const laissee = intentionsLaissees(prise.racine).length ? terminerIntention(prise.racine, prise.jeton) : null;
    if (laissee || prise.reprises.length) {
      // Sous le verrou, sans intention en cours, tout temporaire d'écriture est orphelin : rien n'avait commencé,
      // ou tout a été rejoué.
      nettoyerTemporaires(prise.racine);
    }
    detention.reprise = laissee || prise.reprises.length ? { intention: laissee, verrous: prise.reprises.map(({ texte, ...c }) => c) } : null;
  } catch (e) {
    rendre(detention);
    throw e;
  }
  return detention;
}

function rendre(detention) {
  clearInterval(detention.battement);
  detention.actif = false;
  const { verrou } = cheminsEcriture(detention.racine);
  if (detient(detention.racine, detention.jeton)) fs.rmSync(verrou, { force: true });
  jetonsDuProcessus.delete(detention.jeton);
}

function prendreSync(racine, { ecrivain, delai = REGLAGES_VERROU.delai } = {}) {
  const prise = preparerPrise(racine, ecrivain);
  const fin = Date.now() + delai;
  let pris = false;
  try {
    for (;;) {
      const r = tenter(prise);
      if (r.pris) { const d = installer(prise); pris = true; return d; }
      if (r.occupe) {
        // Le détenteur est ce processus, hors de ce contexte : une attente bloquante l'empêcherait de finir.
        if (r.occupe.pid === process.pid && r.occupe.machine === hostname() && jetonsDuProcessus.has(r.occupe.jeton)) throw refusOccupe(r.occupe);
        if (Date.now() >= fin) throw refusOccupe(r.occupe);
        pauseSync(REGLAGES_VERROU.attente);
      } else if (Date.now() >= fin + REGLAGES_VERROU.attente * 10) throw refusOccupe(null);
    }
  } finally { finirPrise(prise, pris); }
}

async function prendre(racine, { ecrivain, delai = REGLAGES_VERROU.delai } = {}) {
  const prise = preparerPrise(racine, ecrivain);
  const fin = Date.now() + delai;
  let pris = false;
  try {
    for (;;) {
      const r = tenter(prise);
      if (r.pris) { const d = installer(prise); pris = true; return d; }
      if (r.occupe) {
        if (Date.now() >= fin) throw refusOccupe(r.occupe);
        await pause(REGLAGES_VERROU.attente);
      } else if (Date.now() >= fin + REGLAGES_VERROU.attente * 10) throw refusOccupe(null);
    }
  } finally { finirPrise(prise, pris); }
}

const detentionDe = (racine) => {
  const d = contexte.getStore()?.get(racine);
  return d?.actif ? d : null;
};
const avecDetention = (detention, f) => contexte.run(new Map([...(contexte.getStore() ?? []), [detention.racine, detention]]), f);

/**
 * Section sous le verrou du projet : f(detention) est appelée verrou pris (ou déjà détenu dans ce contexte), et le
 * verrou est rendu à la fin. `ecrivain` est nommé à qui attend (« une autre écriture est en cours (…) »).
 */
export async function sousVerrou(racine, options, f) {
  const r = racineDuVerrou(racine);
  const deja = detentionDe(r);
  if (deja) return f(deja);
  const detention = await prendre(r, options);
  try { return await avecDetention(detention, () => f(detention)); } finally { rendre(detention); }
}

/** Section synchrone sous le verrou (attente bloquante) : pour un écrivain sans boucle d'événements à garder. */
export function sousVerrouSync(racine, options, f) {
  const r = racineDuVerrou(racine);
  const deja = detentionDe(r);
  if (deja) return f(deja);
  const detention = prendreSync(r, options);
  try { return avecDetention(detention, () => f(detention)); } finally { rendre(detention); }
}

/** Le verrou de ce projet est-il détenu dans ce contexte ? Rend la détention, ou null. */
export const verrouDetenu = (racine) => detentionDe(racineDuVerrou(racine));

// ---- Transactions ---------------------------------------------------------------------------------------

const temporaireDe = (destination, jeton) => join(dirname(destination), `.${basename(destination)}${MARQUE_TEMPORAIRE}${jeton}`);
const dansDossier = (chemin, dossier) => chemin === dossier || chemin.startsWith(dossier + sep);

/** Copie récursive d'un dossier sans les noms cachés (dont les temporaires), ni node_modules, ni les noms de `sauf` à sa racine. */
export function copierSansCaches(source, cible, { sauf = [] } = {}) {
  fs.mkdirSync(cible, { recursive: true });
  for (const e of fs.readdirSync(source, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules' || sauf.includes(e.name)) continue;
    if (e.isDirectory()) copierSansCaches(join(source, e.name), join(cible, e.name));
    else if (e.isFile()) fs.copyFileSync(join(source, e.name), join(cible, e.name));
  }
}

function nouvelleTransaction(detention) {
  const jeton = `${detention.jeton}-${nouveauJeton().slice(0, 6)}`;
  const pas = []; // { genre: 'fichier' | 'dossier' | 'supprimer', destination, temporaire?, empreinte?, contenu? }
  const dernier = (destination) => pas.findLast((p) => p.destination === destination) ?? null;
  // Pas qui touche ce chemin, ou un dossier qui le contient (remplacé ou supprimé) : le dernier gagne.
  const englobant = (chemin) => pas.findLast((p) => p.destination === chemin || (p.genre !== 'fichier' && dansDossier(chemin, p.destination))) ?? null;
  const retirer = (destination) => {
    for (let i = pas.length - 1; i >= 0; i -= 1) {
      if (pas[i].destination !== destination) continue;
      if (pas[i].temporaire) fs.rmSync(pas[i].temporaire, { recursive: true, force: true });
      pas.splice(i, 1);
    }
  };
  const tx = {
    detention,
    jeton,
    pas,
    /** Prépare l'écriture d'un fichier (texte ou Buffer) : temporaire caché synchronisé, renommé à la validation. */
    ecrire(chemin, contenu) {
      const destination = resolve(chemin);
      retirer(destination);
      fs.mkdirSync(dirname(destination), { recursive: true });
      const temporaire = temporaireDe(destination, jeton);
      ecrireSynchronise(temporaire, contenu);
      pas.push({ genre: 'fichier', destination, temporaire, empreinte: empreinteTexte(contenu), contenu });
    },
    ecrireJson(chemin, valeur) { tx.ecrire(chemin, `${JSON.stringify(valeur, null, 2)}\n`); },
    /** Prépare la suppression d'un fichier ou d'un dossier (sans effet s'il n'existe pas). */
    supprimer(chemin) {
      const destination = resolve(chemin);
      retirer(destination);
      pas.push({ genre: 'supprimer', destination });
    },
    /**
     * Prépare un dossier qui remplacera `chemin` à la validation : `remplir(dossier)` le garnit (dossier temporaire
     * caché, à côté de sa destination). Rend le dossier temporaire.
     */
    placerDossier(chemin, remplir) {
      const destination = resolve(chemin);
      retirer(destination);
      fs.mkdirSync(dirname(destination), { recursive: true });
      const temporaire = temporaireDe(destination, jeton);
      fs.rmSync(temporaire, { recursive: true, force: true });
      fs.mkdirSync(temporaire, { recursive: true });
      pas.push({ genre: 'dossier', destination, temporaire });
      remplir(temporaire);
      return temporaire;
    },
    /**
     * Prépare la copie du dossier `source` (sans les noms cachés) vers `cible`, telle qu'elle sera une fois la
     * transaction validée : les fichiers déjà préparés sous `source` y sont repris. Rend le dossier temporaire.
     */
    copierDossier(source, cible) {
      const depart = resolve(source);
      const enAttente = pas.filter((p) => p.genre !== 'dossier' && dansDossier(p.destination, depart) && p.destination !== depart);
      return tx.placerDossier(cible, (temporaire) => {
        copierSansCaches(depart, temporaire);
        for (const p of enAttente) {
          const dans = join(temporaire, relative(depart, p.destination));
          if (p.genre === 'fichier') { fs.mkdirSync(dirname(dans), { recursive: true }); fs.writeFileSync(dans, p.contenu); } else fs.rmSync(dans, { recursive: true, force: true });
        }
      });
    },
    /** Contenu d'un fichier tel qu'il sera après la transaction : le préparé, sinon le disque (null s'il n'existe pas). */
    lire(chemin) {
      const absolu = resolve(chemin);
      const p = englobant(absolu);
      if (!p) return lireTexteBrut(absolu);
      if (p.genre === 'supprimer') return null;
      if (p.genre === 'fichier') return typeof p.contenu === 'string' ? p.contenu : Buffer.from(p.contenu).toString('utf8');
      return lireTexteBrut(join(p.temporaire, relative(p.destination, absolu)));
    },
    /**
     * Octets d'un fichier tels qu'ils seront après la transaction (Buffer, null s'il n'existe pas) : lire() relit tout
     * en UTF-8 et corromprait un binaire (une ressource : docs/conception-documents.md, section 2).
     */
    lireOctets(chemin) {
      const absolu = resolve(chemin);
      const p = englobant(absolu);
      if (!p) return lireOctetsBruts(absolu);
      if (p.genre === 'supprimer') return null;
      if (p.genre === 'fichier') return Buffer.from(p.contenu);
      return lireOctetsBruts(join(p.temporaire, relative(p.destination, absolu)));
    },
    existe(chemin) {
      const absolu = resolve(chemin);
      const p = englobant(absolu);
      if (!p) return fs.existsSync(absolu);
      if (p.genre === 'supprimer') return false;
      if (p.genre === 'fichier') return p.destination === absolu;
      return fs.existsSync(join(p.temporaire, relative(p.destination, absolu)));
    },
    /** Noms des fichiers préparés directement dans un dossier. */
    nouveaux(dossier) {
      const d = resolve(dossier);
      return pas.filter((p) => p.genre === 'fichier' && dirname(p.destination) === d && dernier(p.destination) === p).map((p) => basename(p.destination));
    },
    /** Abandonne la transaction : les temporaires sont retirés, rien n'est écrit. */
    abandonner() {
      for (const p of pas) if (p.temporaire) fs.rmSync(p.temporaire, { recursive: true, force: true });
      pas.length = 0;
    },
  };
  return tx;
}

/**
 * Repère d'une cible de suppression, relu sur le disque au moment de poser l'intention : l'empreinte d'un fichier,
 * l'identité d'un dossier (numéro d'inœud et date de naissance), ou son absence. Le pas « supprimer » n'est fait que
 * si la cible est encore celle-là : un écrivain figé qui se réveille après qu'un repreneur a terminé son intention ne
 * supprime jamais ce qu'un écrivain suivant a créé au même chemin (un nouveau brouillon, par exemple).
 */
function repereDeCible(destination) {
  let stat;
  try { stat = fs.lstatSync(destination); } catch (e) { if (e.code === 'ENOENT') return { absent: true }; throw e; }
  if (stat.isDirectory()) return { inoeud: String(stat.ino), naissance: stat.birthtimeMs };
  return { empreinte: empreinteTexte(fs.readFileSync(destination)) };
}
const memeCible = (repere, stat, destination) => {
  if (!repere) return true;
  if (repere.absent) return false;
  if (stat.isDirectory()) return repere.inoeud === String(stat.ino) && repere.naissance === stat.birthtimeMs;
  return repere.empreinte !== undefined && repere.empreinte === empreinteTexte(fs.readFileSync(destination));
};

/**
 * Retire l'intention de cette écriture seulement si elle porte encore son jeton : elle est d'abord renommée vers un nom
 * propre (atomique), relue, et remise en place par link si ce n'est pas la sienne (jamais supprimée alors).
 */
function retirerIntention(racine, jeton) {
  const { dossier, intention } = cheminsEcriture(racine);
  const propre = join(dossier, `${FICHIER_INTENTION}.fini.${jeton}`);
  try { fs.renameSync(intention, propre); } catch (e) { if (e.code === 'ENOENT') return false; throw e; }
  let document = null;
  try { document = JSON.parse(lireTexteBrut(propre) ?? 'null'); } catch { document = null; }
  if (document?.jeton === jeton) { fs.rmSync(propre, { force: true }); return true; }
  try {
    fs.linkSync(propre, intention);
    fs.rmSync(propre, { force: true });
  } catch (e) { if (e.code !== 'EEXIST') throw e; }
  return false;
}

const refusPerdu = (fait) => new ErreurEcriture(fait
  ? 'le verrou d\'écriture a été repris par un autre écrivain pendant l\'écriture : cet écrivain s\'est arrêté, celui qui a repris le verrou termine l\'écriture'
  : 'le verrou d\'écriture a été repris par un autre écrivain avant les renommages : cet écrivain n\'a rien renommé, celui qui a repris le verrou termine l\'écriture', { code: 'verrou-perdu' });

/**
 * Valide une transaction : intention écrite (temporaire puis renommage), détention vérifiée avant chaque pas, pas
 * faits dans l'ordre, intention retirée si elle est encore la sienne. Rend le nombre de pas.
 */
function validerTransaction(tx) {
  const { racine } = tx.detention;
  if (!tx.pas.length) return 0;
  if (!detient(racine, tx.detention.jeton)) {
    tx.abandonner();
    throw new ErreurEcriture('le verrou d\'écriture a été repris par un autre écrivain : l\'écriture n\'a pas été faite, réessayez', { code: 'verrou-perdu' });
  }
  const { intention } = cheminsEcriture(racine);
  const rel = (c) => relative(racine, c).split(sep).join('/');
  // Une cible de suppression est repérée sur le disque, sauf si un pas antérieur de la même transaction la remplace
  // (ou remplace un dossier qui la contient) : le disque n'est alors pas l'état que le pas trouvera.
  const repere = (p, i) => (tx.pas.slice(0, i).some((q) => q.genre !== 'supprimer' && (q.destination === p.destination || (q.genre === 'dossier' && dansDossier(p.destination, q.destination))))
    ? {} : { cible: repereDeCible(p.destination) });
  const document = {
    format: FORMAT_INTENTION, jeton: tx.jeton, ecrivain: tx.detention.contenu.ecrivain, date: new Date().toISOString(),
    pas: tx.pas.map((p, i) => (p.genre === 'fichier' ? { fichier: rel(p.destination), temporaire: rel(p.temporaire), empreinte: p.empreinte }
      : p.genre === 'dossier' ? { dossier: rel(p.destination), temporaire: rel(p.temporaire) } : { supprimer: rel(p.destination), ...repere(p, i) })),
  };
  const temporaire = temporaireDe(intention, tx.jeton);
  ecrireSynchronise(temporaire, `${JSON.stringify(document, null, 2)}\n`);
  fs.renameSync(temporaire, intention);
  // Détention vérifiée avant chaque pas : sinon l'écrivain s'arrête. L'intention, complète, reste pour l'écrivain
  // qui a repris le verrou : c'est lui qui la termine (il la renomme d'abord vers un nom propre, terminerIntention).
  document.pas.forEach((p, i) => {
    if (!detient(racine, tx.detention.jeton)) throw refusPerdu(i > 0);
    executerPas(racine, p, tx.jeton);
  });
  // Le verrou perdu après le dernier pas : l'intention (faite) est laissée au repreneur, qui la rejoue sans effet.
  if (detient(racine, tx.detention.jeton)) retirerIntention(racine, tx.jeton);
  const n = tx.pas.length;
  tx.pas.length = 0;
  return n;
}

/**
 * Un pas de l'intention, rejouable : un temporaire présent est mis en place ; absent, le pas est déjà fait. Une
 * suppression n'est faite que si la cible est encore celle repérée en posant l'intention (repereDeCible).
 */
function executerPas(racine, pas, jeton, ecarts = null) {
  const absolu = (r) => join(racine, ...r.split('/'));
  if (pas.fichier) {
    const temporaire = absolu(pas.temporaire);
    const destination = absolu(pas.fichier);
    if (fs.existsSync(temporaire)) fs.renameSync(temporaire, destination);
    else if (ecarts && (!fs.existsSync(destination) || empreinteTexte(fs.readFileSync(destination)) !== pas.empreinte)) ecarts.push(pas.fichier);
  } else if (pas.dossier) {
    const temporaire = absolu(pas.temporaire);
    const destination = absolu(pas.dossier);
    const ancien = `${temporaire}-ancien`;
    if (fs.existsSync(temporaire)) {
      if (fs.existsSync(destination)) {
        fs.rmSync(ancien, { recursive: true, force: true });
        fs.renameSync(destination, ancien);
      }
      fs.renameSync(temporaire, destination);
    } else if (ecarts && !fs.existsSync(destination)) ecarts.push(pas.dossier);
    fs.rmSync(ancien, { recursive: true, force: true });
  } else if (pas.supprimer) {
    const destination = absolu(pas.supprimer);
    const corbeille = join(dirname(destination), `.${basename(destination)}${MARQUE_TEMPORAIRE}${jeton}-supprime`);
    let stat = null;
    try { stat = fs.lstatSync(destination); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (stat && !memeCible(pas.cible, stat, destination)) {
      // La cible n'est plus celle de l'intention (recréée depuis par un autre écrivain) : elle est gardée.
      if (ecarts) ecarts.push(pas.supprimer);
      stat = null;
    }
    if (stat?.isDirectory()) {
      // Renommé d'abord : un lecteur ne voit jamais un dossier à moitié vidé.
      fs.rmSync(corbeille, { recursive: true, force: true });
      fs.renameSync(destination, corbeille);
    } else if (stat) fs.rmSync(destination, { force: true });
    fs.rmSync(corbeille, { recursive: true, force: true });
  }
}

/** Intentions laissées : celle d'un écrivain arrêté, et celles qu'un repreneur arrêté avait déjà renommées. */
function intentionsLaissees(racine) {
  const { dossier, intention } = cheminsEcriture(racine);
  const trouvees = fs.existsSync(intention) ? [intention] : [];
  try {
    for (const nom of fs.readdirSync(dossier)) if (nom.startsWith(`${FICHIER_INTENTION}.reprise.`) || nom.startsWith(`${FICHIER_INTENTION}.fini.`)) trouvees.push(join(dossier, nom));
  } catch { /* pas de .defar */ }
  return trouvees;
}

/**
 * Termine l'intention laissée par un écrivain arrêté en cours de route (appelée verrou pris, avec le jeton du
 * repreneur). L'intention est d'abord renommée vers un nom propre au repreneur (`ecriture.intention.reprise.<jeton>`) :
 * l'écrivain figé qui se réveillerait ne la trouve plus, et s'arrête à sa vérification de détention. Les pas sont
 * faits avec la même vérification. Rend { ecrivain, date, pas, ecarts } (la dernière intention terminée) : `ecarts`,
 * les destinations dont le temporaire manquait et qui n'avaient pas l'empreinte attendue (une écriture hors outillage
 * depuis l'arrêt), et les suppressions sautées parce que la cible n'était plus celle de l'intention.
 */
export function terminerIntention(racine, jeton = null) {
  const { dossier } = cheminsEcriture(racine);
  let bilan = null;
  let k = 0;
  for (const laissee of intentionsLaissees(racine)) {
    k += 1;
    const propre = join(dossier, `${FICHIER_INTENTION}.reprise.${jeton ?? nouveauJeton()}-${k}`);
    try { fs.renameSync(laissee, propre); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    const texte = lireTexteBrut(propre);
    let document;
    try { document = JSON.parse(texte); } catch {
      // L'intention s'écrit par temporaire puis renommage : illisible, elle n'est pas de l'outillage. Remise en place.
      try { fs.renameSync(propre, laissee); } catch { /* gardée sous son nom de reprise */ }
      throw new ErreurEcriture(`le journal d'intention « .defar/${FICHIER_INTENTION} » est illisible : l'écriture laissée en plan ne peut pas être terminée`, { code: 'intention-illisible' });
    }
    const ecarts = [];
    for (const p of document.pas ?? []) {
      if (jeton && !detient(racine, jeton)) throw refusPerdu(true);
      executerPas(resolve(racine), p, document.jeton, ecarts);
    }
    fs.rmSync(propre, { force: true });
    bilan = { ecrivain: document.ecrivain ?? null, date: document.date ?? null, pas: (document.pas ?? []).length, ecarts };
  }
  return bilan;
}

/** Retire les temporaires d'écriture (orphelins) du projet et de .defar ; rend leur nombre. */
export function nettoyerTemporaires(racine) {
  let n = 0;
  const parcourir = (dossier) => {
    let entrees;
    try { entrees = fs.readdirSync(dossier, { withFileTypes: true }); } catch { return; }
    for (const e of entrees) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      const chemin = join(dossier, e.name);
      if (e.name.includes(MARQUE_TEMPORAIRE)) { fs.rmSync(chemin, { recursive: true, force: true }); n += 1; } else if (e.isDirectory()) parcourir(chemin);
    }
  };
  parcourir(resolve(racine));
  return n;
}

const transactionDe = (racine) => detentionDe(racine)?.transaction ?? null;
/** Transaction ouverte dans ce contexte sur le projet qui contient ce chemin, ou null. */
function transactionPour(chemin) {
  const absolu = resolve(chemin);
  let trouvee = null;
  for (const [r, d] of contexte.getStore() ?? []) {
    if (d.actif && d.transaction && dansDossier(absolu, r) && (!trouvee || r.length > trouvee.racine.length)) trouvee = { racine: r, tx: d.transaction };
  }
  return trouvee?.tx ?? null;
}

/** Exécute f(tx) dans une transaction de cette détention, validée à la fin (ou abandonnée sur une exception). */
function dansTransaction(detention, f) {
  if (detention.transaction) return f(detention.transaction);
  const tx = nouvelleTransaction(detention);
  detention.transaction = tx;
  let r;
  try {
    r = f(tx);
  } catch (e) {
    detention.transaction = null;
    tx.abandonner();
    throw e;
  }
  detention.transaction = null;
  validerTransaction(tx);
  return r;
}
async function dansTransactionAsync(detention, f) {
  if (detention.transaction) return f(detention.transaction);
  const tx = nouvelleTransaction(detention);
  detention.transaction = tx;
  let r;
  try {
    r = await f(tx);
  } catch (e) {
    detention.transaction = null;
    tx.abandonner();
    throw e;
  }
  detention.transaction = null;
  validerTransaction(tx);
  return r;
}

/**
 * Écriture dans une transaction du projet : f(tx) prépare (tx.ecrire, ecrireJson, supprimer, placerDossier,
 * copierDossier), tout est validé ensemble à la fin. Dans une transaction déjà ouverte, f s'y ajoute ; verrou
 * détenu sans transaction, une transaction s'ouvre ; sinon le verrou est pris (attente bloquante).
 */
export function transaction(racine, f, options = {}) {
  const r = racineDuVerrou(racine);
  const tx = transactionDe(r);
  if (tx) return f(tx);
  return sousVerrouSync(r, options, (detention) => dansTransaction(detention, f));
}

/** Comme transaction, pour une préparation asynchrone (validation, comparaison) ; le verrou s'attend sans bloquer. */
export async function transactionAsync(racine, f, options = {}) {
  const r = racineDuVerrou(racine);
  const tx = transactionDe(r);
  if (tx) return f(tx);
  return sousVerrou(r, options, (detention) => dansTransactionAsync(detention, f));
}

/** Contenu texte d'un fichier tel que le voit la transaction ouverte (null s'il n'existe pas). */
export function lireTexte(chemin) {
  const tx = transactionPour(chemin);
  return tx ? tx.lire(chemin) : lireTexteBrut(resolve(chemin));
}
/** Octets d'un fichier tels que les voit la transaction ouverte (Buffer, null s'il n'existe pas). */
export function lireOctets(chemin) {
  const tx = transactionPour(chemin);
  return tx ? tx.lireOctets(chemin) : lireOctetsBruts(resolve(chemin));
}
export function existe(chemin) {
  const tx = transactionPour(chemin);
  return tx ? tx.existe(chemin) : fs.existsSync(chemin);
}
/** Noms des fichiers préparés par la transaction ouverte directement dans ce dossier ([] sans transaction). */
export function nouveauxFichiers(dossier) {
  return transactionPour(dossier)?.nouveaux(dossier) ?? [];
}
