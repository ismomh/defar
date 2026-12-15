// Registre des propositions d'un projet : chaque proposition (de l'assistant par le serveur MCP, ou
// saisie dans le studio) est enregistrée dans <projet>/.defar/propositions/<id>.json, pour que l'analyste
// la retrouve dans le studio et y décide. Le dossier .defar/ n'est pas une métadonnée du projet : l'espace
// de travail l'ignore, et il ne se versionne pas.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { existe, lireTexte, nouveauxFichiers, transaction } from '../ecriture.js';
import { empreintesFichiers, fichiersChanges } from '../empreintes.js';
import { join } from 'node:path';

export const FORMAT_PROPOSITION = 'defar-proposition/1';
/**
 * Statuts d'une proposition. « acceptée » et « refusée » sont écrits par la décision ; « périmée » est toujours
 * calculé, jamais écrit au registre (docs/conception-edition-directe.md, décision 8 et section 12). Un « périmée »
 * écrit par une version d'avant se lit « en attente » (statutEnregistre), puis se recalcule.
 */
export const STATUTS = ['en attente', 'acceptée', 'refusée', 'périmée'];

/** Statut écrit au registre, lu dans le format d'aujourd'hui : un « périmée » d'avant l'étape 3 vaut « en attente ». */
export const statutEnregistre = (p) => (p?.statut === 'périmée' ? 'en attente' : p?.statut);

/**
 * Empreintes des fichiers qu'écrit une proposition, prises dans l'état où elle est préparée : { chemin: empreinte }
 * (null pour un fichier qu'elle crée). Ce sont les fichiers ajoutés, changés ou retirés entre l'état de départ et
 * l'état d'après (fichiersChanges). Une proposition est périmée dès que l'un d'eux n'a plus cette empreinte.
 */
export function empreintesEcrites(avant, apres) {
  const a = empreintesFichiers(avant);
  return Object.fromEntries(fichiersChanges(a, empreintesFichiers(apres)).map((f) => [f, a.get(f) ?? null]));
}

/** Fichiers écrits par la proposition dont l'empreinte a changé depuis sa préparation (`courantes` : Map chemin → empreinte). */
export const fichiersPerimes = (ecrites, courantes) => Object.entries(ecrites ?? {}).filter(([f, h]) => (courantes.get(f) ?? null) !== h).map(([f]) => f).sort();

/** Résumés d'une ligne de proposition (ce que l'analyste a relu). */
const resumes = (l) => (l?.changements ?? []).map((c) => c.resume);

// ---- Effet d'une ligne (relecture de l'étape 3 du chantier 13) ---------------------------------------------------
// Deux préparations aux mêmes résumés peuvent écrire autre chose : un composant inséré à la même position d'un écran
// auquel un autre écrivain a ajouté un nœud avant lui ne tombe plus sous le même voisin. L'effet d'une ligne est
// l'empreinte de ses différences structurelles (état avant la ligne → état après), où les éléments d'un tableau sont
// désignés par leur identité (nom, id, code, clé ; nœud d'écran par sa sorte et son rang parmi ses semblables) et non
// par leur indice, et où une insertion dans un tableau d'objets garde son voisin (début, fin, ou l'élément qui la
// précède). Un changement fait ailleurs dans le même fichier ne change donc pas l'effet ; une insertion qui ne tombe
// plus au même endroit, ou une valeur modifiée qui n'était plus la même avant, le change.
const estObjetSimple = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const texte = (x) => JSON.stringify(x) ?? 'undefined';
const court = (x) => createHash('sha256').update(texte(x)).digest('hex').slice(0, 16);

/** Identités des éléments d'un tableau, uniques dans le tableau. */
function identites(tableau) {
  const rangs = new Map();
  const vues = new Map();
  return tableau.map((x) => {
    let id = null;
    if (estObjetSimple(x)) {
      for (const k of ['name', 'id', 'code', 'key']) if (typeof x[k] === 'string') { id = `${k}=${x[k]}`; break; }
      const cles = Object.keys(x);
      if (!id && cles.length === 1 && x[cles[0]] !== null && typeof x[cles[0]] === 'object') {
        const r = rangs.get(cles[0]) ?? 0;
        rangs.set(cles[0], r + 1);
        id = `${cles[0]}#${r}`;
      }
    }
    id ??= `=${court(x)}`;
    const n = vues.get(id) ?? 0;
    vues.set(id, n + 1);
    return n ? `${id}@${n}` : id;
  });
}

/** Différences structurelles de `a` à `b`, ajoutées à `sortie` (`textes` : textes déjà calculés de a et b, ou null). */
function differences(a, b, chemin, sortie, textes = null) {
  if ((textes ? textes[0] === textes[1] : texte(a) === texte(b))) return;
  if (Array.isArray(a) && Array.isArray(b)) {
    const ia = identites(a);
    const ib = identites(b);
    const posA = new Map(ia.map((k, i) => [k, i]));
    const posB = new Map(ib.map((k, i) => [k, i]));
    // Le voisin ne compte que dans un tableau d'objets (nœuds d'écran, étapes…) : une liste de noms est un ensemble.
    const ordonne = b.some((x) => x !== null && typeof x === 'object');
    for (const [i, k] of ia.entries()) if (!posB.has(k)) sortie.push([...chemin, k, 'retire', court(a[i])]);
    for (const [i, k] of ib.entries()) {
      if (posA.has(k)) { differences(a[posA.get(k)], b[i], [...chemin, k], sortie); continue; }
      const voisin = !ordonne ? null : i === ib.length - 1 ? '$' : i === 0 ? '^' : ib[i - 1];
      sortie.push([...chemin, k, 'ajoute', court(b[i]), voisin]);
    }
    const communsA = ia.filter((k) => posB.has(k));
    const communsB = ib.filter((k) => posA.has(k));
    if (texte(communsA) !== texte(communsB)) sortie.push([...chemin, 'ordre', court(communsB)]);
    return;
  }
  if (estObjetSimple(a) && estObjetSimple(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[k], b[k], [...chemin, k], sortie);
    return;
  }
  sortie.push([...chemin, 'valeur', court(a), court(b)]);
}

/**
 * Effet de chaque ligne d'une préparation (`etapes` : [{ avant, apres }], les espaces avant et après chaque ligne) :
 * une empreinte courte par ligne, enregistrée au registre avec la proposition (`effets`), jamais rendue à la page ni à
 * l'assistant. Le texte de chaque fichier est calculé une fois par espace.
 */
export function effetsDesLignes(etapes) {
  const textes = new WeakMap();
  const texteDe = (espace, f) => {
    let t = textes.get(espace);
    if (!t) textes.set(espace, (t = new Map()));
    if (!t.has(f)) t.set(f, texte(espace.fichiers.get(f)));
    return t.get(f);
  };
  return etapes.map(({ avant, apres }) => {
    const sortie = [];
    for (const f of [...new Set([...avant.fichiers.keys(), ...apres.fichiers.keys()])].sort()) {
      differences(avant.fichiers.get(f), apres.fichiers.get(f), [f], sortie, [texteDe(avant, f), texteDe(apres, f)]);
    }
    return court(sortie);
  });
}

/**
 * Lignes qui diffèrent entre deux préparations des mêmes opérations : [{ indice, avant, apres, effet? }], où avant et
 * apres sont les listes de résumés. Une ligne aux mêmes résumés diffère aussi quand son effet n'est plus le même
 * (`effet: true` ; effets connus des deux préparations seulement : une proposition d'avant n'en a pas). Vide : le rejeu
 * donne les mêmes changements, ligne à ligne.
 */
export function lignesChangees(anciennes = [], nouvelles = [], { effetsAvant = null, effetsApres = null } = {}) {
  const n = Math.max(anciennes.length, nouvelles.length);
  const changees = [];
  for (let i = 0; i < n; i += 1) {
    const avant = resumes(anciennes[i]);
    const apres = resumes(nouvelles[i]);
    if (JSON.stringify(avant) !== JSON.stringify(apres)) changees.push({ indice: i, avant, apres });
    else if (effetsAvant?.[i] && effetsApres?.[i] && effetsAvant[i] !== effetsApres[i]) changees.push({ indice: i, avant, apres, effet: true });
  }
  return changees;
}

/** Clé d'une anomalie, pour dire celles qu'un rejeu fait apparaître. */
const cleAnomalie = (a) => JSON.stringify([a.code ?? null, a.message ?? null, a.fichier ?? null, a.chemin ?? null]);

/**
 * Ce qu'un rejeu aux mêmes résumés change pourtant dans la revue : lignes dont les signalements diffèrent, anomalies
 * introduites ou corrigées nouvelles (indices dans la nouvelle préparation), validité. Rien : null.
 */
export function marquesDuRejeu(ancienne, nouvelle) {
  const signalements = (nouvelle.lignes ?? []).filter((l, i) => JSON.stringify(l.signalements ?? []) !== JSON.stringify(ancienne.lignes?.[i]?.signalements ?? [])).map((l) => l.indice);
  const nouvelles = (liste, avant) => {
    const connues = new Set((avant ?? []).map(cleAnomalie));
    return (liste ?? []).map((a, i) => (connues.has(cleAnomalie(a)) ? null : i)).filter((i) => i !== null);
  };
  const marques = {
    signalements,
    introduites: nouvelles(nouvelle.introduites, ancienne.introduites),
    corrigees: nouvelles(nouvelle.corrigees, ancienne.corrigees),
    ...(Boolean(ancienne.valide) !== Boolean(nouvelle.valide) ? { valide: { avant: Boolean(ancienne.valide), apres: Boolean(nouvelle.valide) } } : {}),
  };
  return marques.signalements.length || marques.introduites.length || marques.corrigees.length || marques.valide ? marques : null;
}

/** Empreinte du contenu des métadonnées d'un espace : deux espaces de même contenu ont la même. */
export function empreinteEspace(espace, textes = null) {
  const h = createHash('sha256');
  // `textes` : le JSON de chaque fichier, déjà calculé (même valeur que JSON.stringify), pour ne le faire qu'une fois.
  for (const cle of [...espace.fichiers.keys()].sort()) h.update(cle).update('\0').update(textes?.get(cle) ?? JSON.stringify(espace.fichiers.get(cle))).update('\0');
  // Fichiers illisibles (espace ouvert avec `tolerant`, studio) : leur texte compte aussi, pour qu'une réparation
  // ou une nouvelle écriture change l'empreinte.
  for (const cle of [...(espace.illisibles?.keys() ?? [])].sort()) h.update('illisible\0').update(cle).update('\0').update(espace.illisibles.get(cle).texte).update('\0');
  // Ressources (fichiers non JSON) : l'empreinte de leur contenu (docs/conception-documents.md, section 9). Un espace
  // sans ressource garde l'empreinte d'avant leur introduction.
  for (const cle of [...(espace.ressources?.keys() ?? [])].sort()) h.update('ressource\0').update(cle).update('\0').update(espace.ressources.get(cle).empreinte).update('\0');
  return h.digest('hex');
}

const numero = (id) => Number(/^p(\d+)$/.exec(id)?.[1] ?? 0);

/**
 * Registre sur le disque : lecture, création (identifiant p1, p2… sans collision) et mise à jour. Les écritures
 * passent par la transaction commune du projet (src/ecriture.js), sous son verrou : dans une transaction ouverte
 * (acceptation, publication…), elles en font partie. Une proposition illisible (fichier abîmé) est ignorée de la
 * liste au lieu de la faire échouer.
 */
export function ouvrirRegistre(dossierProjet, { ecrivain } = {}) {
  const dossier = join(dossierProjet, '.defar', 'propositions');
  const chemin = (id) => {
    if (!/^p\d+$/.test(id ?? '')) return null;
    return join(dossier, `${id}.json`);
  };
  const surDisque = () => (existsSync(dossier) ? readdirSync(dossier).filter((f) => /^p\d+\.json$/.test(f)) : []);
  const ids = () => [...new Set([...surDisque(), ...nouveauxFichiers(dossier).filter((f) => /^p\d+\.json$/.test(f))])].filter((f) => existe(join(dossier, f))).map((f) => f.slice(0, -5));
  const lire = (id) => {
    const c = chemin(id);
    const texte = c ? lireTexte(c) : null;
    return texte === null ? null : JSON.parse(texte);
  };
  const lisible = (id) => { try { return lire(id); } catch { return null; } };
  const ecrire = (p) => transaction(dossierProjet, (tx) => tx.ecrireJson(chemin(p.id), p), { ecrivain });
  return {
    dossier,
    lire,
    /** Toutes les propositions lisibles, la plus récente d'abord. */
    lister: () => ids().sort((a, b) => numero(b) - numero(a)).map(lisible).filter(Boolean),
    /** Enregistre une nouvelle proposition sous le premier identifiant libre (sous le verrou) ; rend l'identifiant. */
    creer(contenu) {
      return transaction(dossierProjet, (tx) => {
        const id = `p${Math.max(0, ...ids().map(numero)) + 1}`;
        tx.ecrireJson(chemin(id), { format: FORMAT_PROPOSITION, id, ...contenu });
        return id;
      }, { ecrivain });
    },
    mettreAJour(id, changements) {
      return transaction(dossierProjet, () => {
        const p = lire(id);
        if (!p) return null;
        // « périmée » ne s'écrit plus (section 12) : celui d'une version d'avant devient « en attente » à la réécriture.
        const nouvelle = { ...p, ...changements };
        nouvelle.statut = statutEnregistre(nouvelle);
        ecrire(nouvelle);
        return nouvelle;
      }, { ecrivain });
    },
  };
}
