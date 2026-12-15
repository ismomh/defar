// Ressources d'un projet (docs/conception-documents.md, décision 15 et section 9) : fichiers non JSON, opaques,
// admis à des emplacements fermés et rattachés au modèle par du JSON.
//
//   gabarit                  modules/<m>/templates/<nom>     PDF            5 Mio   cité par documents.json (étape 4)
//   logo                     assets/<nom>                    PNG, JPEG      512 Kio cité par designSystem.logo
//   police                   assets/polices/<nom>            TTF, OTF       2 Mio   cité par designSystem.font
//   fichier d'essai          modules/<m>/data/files/<nom>    PNG, JPEG, PDF 1 Mio   cité par une ligne d'un jeu de données
//   fichier d'import d'essai modules/<m>/imports/<nom>       CSV, xlsx      1 Mio   cité par un scénario (chantier 3),
//                                                                                    2 000 lignes non vides au plus
//
// Le type se reconnaît aux octets de tête, jamais au seul nom ; l'extension doit lui correspondre (le transport
// range une ressource sous ressources/<empreinte>.<extension>). Un SVG est refusé (scripts possibles), comme un PDF
// qui contient du JavaScript ou des actions. Une ressource ne se modifie ni ne se renomme : on la dépose, la
// remplace ou la retire. L'outillage n'en lit jamais que l'extraction (dimensions, famille d'une police, nombre de
// lignes…), jamais les octets.
//
// Tout ce qui vit sous l'une des quatre racines (templates/, assets/, data/files/, imports/) est une ressource, JSON
// compris : un fichier mal placé sous une racine (dans un sous-dossier, ou sous un module que le projet ne déclare
// pas) y est lu pour être signalé (ressource-invalide), jamais écrit par l'outillage. Un nom caché (qui commence par
// un point) est ignoré, comme partout dans le projet : il n'est ni lu, ni cité, ni transporté.
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import * as disque from 'node:fs';
import { join } from 'node:path';
import { compterLignes } from './tableur/lecture.js';
import { OCTETS_NON_DEFINIS_1252 } from './tableur/csv.js';

const KIO = 1024;
const MIO = 1024 * 1024;

/** Formats admis : type de média, extensions admises et extension du transport. */
export const FORMATS_DE_RESSOURCES = {
  pdf: { libelle: 'PDF', mediaType: 'application/pdf', extensions: ['pdf'] },
  png: { libelle: 'PNG', mediaType: 'image/png', extensions: ['png'] },
  jpeg: { libelle: 'JPEG', mediaType: 'image/jpeg', extensions: ['jpg', 'jpeg'] },
  ttf: { libelle: 'TrueType', mediaType: 'font/ttf', extensions: ['ttf'] },
  otf: { libelle: 'OpenType', mediaType: 'font/otf', extensions: ['otf'] },
  csv: { libelle: 'CSV', mediaType: 'text/csv', extensions: ['csv'] },
  xlsx: { libelle: 'classeur xlsx', mediaType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extensions: ['xlsx'] },
};

/** Sortes de ressources : emplacement (chemin relatif au projet), formats, taille maximale. */
export const SORTES_DE_RESSOURCES = {
  gabarit: { libelle: 'gabarit', motif: /^modules\/[^/]+\/templates\/[^/]+$/, dossier: (m) => `modules/${m}/templates`, parModule: true, formats: ['pdf'], tailleMax: 5 * MIO },
  logo: { libelle: 'logo', motif: /^assets\/[^/]+$/, dossier: () => 'assets', parModule: false, formats: ['png', 'jpeg'], tailleMax: 512 * KIO },
  police: { libelle: 'police', motif: /^assets\/polices\/[^/]+$/, dossier: () => 'assets/polices', parModule: false, formats: ['ttf', 'otf'], tailleMax: 2 * MIO },
  'fichier-d-essai': { libelle: 'fichier d\'essai', motif: /^modules\/[^/]+\/data\/files\/[^/]+$/, dossier: (m) => `modules/${m}/data/files`, parModule: true, formats: ['png', 'jpeg', 'pdf'], tailleMax: 1 * MIO },
  'fichier-d-import': { libelle: 'fichier d\'import d\'essai', motif: /^modules\/[^/]+\/imports\/[^/]+$/, dossier: (m) => `modules/${m}/imports`, parModule: true, formats: ['csv', 'xlsx'], tailleMax: 1 * MIO, lignesMax: 2000 },
};

/** Racines des ressources : tout fichier qui vit dessous est une ressource (jamais une métadonnée JSON). */
const RACINES = [/^assets(\/|$)/, /^modules\/[^/]+\/templates(\/|$)/, /^modules\/[^/]+\/data\/files(\/|$)/, /^modules\/[^/]+\/imports(\/|$)/];

/** Vrai si un chemin relatif (fichier ou dossier) est sous une racine de ressources. */
export const sousRacineDeRessources = (rel) => typeof rel === 'string' && RACINES.some((r) => r.test(rel));

/** Sorte d'une ressource d'après son emplacement exact, ou null. */
export function sorteDeRessource(rel) {
  if (typeof rel !== 'string') return null;
  // assets/polices/x est une police, pas un logo (le motif du logo ne prend qu'un segment sous assets/).
  for (const [nom, s] of Object.entries(SORTES_DE_RESSOURCES)) if (s.motif.test(rel)) return nom;
  return null;
}

/**
 * Vrai si un chemin relatif désigne un emplacement de ressource admis : une sorte connue, segments non vides, ni
 * « . » ni « .. » ni caché, pas de barre oblique inverse ni de deux-points, un nom de fichier sans espace de tête ni
 * caractère de contrôle. C'est la garde de toute écriture d'une ressource (distincte de cheminDeProjetValide, réservé
 * aux métadonnées JSON et aux opérations génériques).
 */
export function cheminDeRessourceValide(rel) {
  if (typeof rel !== 'string' || /[\\:\0\u0001-\u001f\u007f]/.test(rel)) return false;
  if (!rel.split('/').every((s) => s !== '' && !s.startsWith('.') && s.trim() === s)) return false;
  return sorteDeRessource(rel) !== null;
}

/** Chemin d'une ressource d'une sorte : nom du fichier, et module pour une sorte rangée par module. */
export function cheminDeLaSorte(sorte, nom, module = null) {
  const s = SORTES_DE_RESSOURCES[sorte];
  if (!s) return null;
  if (s.parModule && (typeof module !== 'string' || !/^[a-z][a-z0-9-]*$/.test(module))) return null;
  const rel = `${s.dossier(module)}/${nom}`;
  return cheminDeRessourceValide(rel) ? rel : null;
}

/** Empreinte SHA-256 (hexadécimal) d'octets. */
export const empreinteOctets = (octets) => createHash('sha256').update(octets).digest('hex');

const commencePar = (o, ...octets) => o.length >= octets.length && octets.every((x, i) => o[i] === x);

/** Format reconnu aux octets de tête : une clé de FORMATS_DE_RESSOURCES, 'svg', ou null. */
export function detecterFormat(octets) {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  if (commencePar(o, 0x25, 0x50, 0x44, 0x46, 0x2d)) return 'pdf'; // %PDF-
  if (commencePar(o, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (commencePar(o, 0xff, 0xd8, 0xff)) return 'jpeg';
  if (commencePar(o, 0x00, 0x01, 0x00, 0x00) || commencePar(o, 0x74, 0x72, 0x75, 0x65)) return 'ttf'; // 1.0 ou « true »
  if (commencePar(o, 0x4f, 0x54, 0x54, 0x4f)) return 'otf'; // OTTO
  if (commencePar(o, 0x50, 0x4b, 0x03, 0x04)) return 'xlsx'; // archive ZIP (le classeur est lu par le contrôle d'un fichier d'import)
  const tete = o.subarray(0, 512).toString('utf8').replace(/^﻿/, '').trimStart().toLowerCase();
  if (tete.startsWith('<svg') || (tete.startsWith('<?xml') && tete.includes('<svg'))) return 'svg';
  if (texteUtf8(o) !== null || texte1252(o)) return 'csv';
  return null;
}

/**
 * Vrai si des octets peuvent être un texte en Windows-1252 (CSV d'un tableur francophone) : aucun des cinq octets que ce
 * jeu ne définit pas, aucun caractère de contrôle hors tabulation et fins de ligne (un fichier binaire en est plein).
 */
function texte1252(o) {
  for (const x of o) {
    if ((x < 0x20 && x !== 0x09 && x !== 0x0a && x !== 0x0d) || x === 0x7f || OCTETS_NON_DEFINIS_1252.includes(x)) return false;
  }
  return true;
}

/** Texte UTF-8 d'octets, ou null s'ils n'en sont pas (ou contiennent un caractère nul). */
function texteUtf8(o) {
  if (o.includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(o); } catch { return null; }
}

const extensionDe = (rel) => (/\.([A-Za-z0-9]+)$/.exec(rel)?.[1] ?? '').toLowerCase();

// ---- PDF : actions, JavaScript, chiffrement, XFA (lecture des octets, sans bibliothèque)
//
// Le fichier est parcouru en jetons (chaînes, chaînes hexadécimales, commentaires, noms, dictionnaires), ce qui
// situe les flux sans se laisser tromper par un « stream » écrit dans une chaîne ou un nom. Tout ce qui est hors du
// contenu des flux est lu, chaînes et commentaires compris, et les noms y sont décodés de leurs échappements #xx
// (norme PDF depuis la version 1.2). Le contenu d'un flux n'est pas lu (des octets d'image pris pour une clé
// donneraient de faux refus), sauf celui d'un flux d'objets (/Type /ObjStm), décompressé ; mais un flux qui contient
// un en-tête d'objet (« 12 0 obj »), qu'un lecteur pourrait atteindre par la table des renvois, est refusé.

/** Noms de clés d'un PDF qui portent du JavaScript ou une action : refusés dans toute ressource. */
export const CLES_ACTIONS = ['JavaScript', 'JS', 'OpenAction', 'AA', 'Launch', 'SubmitForm', 'ImportData', 'GoToR', 'GoToE', 'RichMedia'];
/** Types d'action (/S d'un dictionnaire d'action, PDF 2.0, table 201) : tous refusés, liens compris. */
export const TYPES_D_ACTION = [
  'GoTo', 'GoToR', 'GoToE', 'GoToDp', 'Launch', 'Thread', 'URI', 'Sound', 'Movie', 'Hide', 'Named', 'SubmitForm', 'ResetForm',
  'ImportData', 'SetOCGState', 'Rendition', 'Trans', 'GoTo3DView', 'JavaScript', 'RichMediaExecute',
];
const FIN_DE_NOM = '(?=[\\s/<>\\[\\]()%{}]|$)';
const motifCle = (noms) => new RegExp(`/(${noms.join('|')})${FIN_DE_NOM}`, 'g');
const MOTIF_TYPE_D_ACTION = new RegExp(`/S\\s*/(${TYPES_D_ACTION.join('|')})${FIN_DE_NOM}`, 'g');
const EN_TETE_D_OBJET = /(^|[^0-9])\d+[\s\0]+\d+[\s\0]+obj(?=[\s/<>[\]()%{}]|$)/;
const DECOMPRESSION_MAX = 64 * MIO;
const BLANCS = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIMITEURS = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);

/** Décode les échappements #xx des noms d'un texte PDF (« /J#61vaScript » → « /JavaScript »). */
export const decoderNomsPdf = (texte) => texte.replace(/\/[^\s/<>[\]()%{}]*/g, (n) => n.replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));

/**
 * Parcours d'un PDF en jetons : rend les plages des contenus de flux { debut, fin, dictionnaire } (dictionnaire : texte
 * du dictionnaire de premier niveau qui précède le mot-clé stream). Un « stream » ne commence un flux que s'il suit
 * la fermeture d'un dictionnaire de premier niveau ; la longueur directe (/Length n) délimite le flux quand
 * « endstream » la suit, sinon le premier « endstream ».
 */
function fluxDuPdf(o) {
  const flux = [];
  const n = o.length;
  let i = 0;
  let profondeur = 0;
  let debutDictionnaire = -1;
  let dernierDictionnaire = null; // texte du dictionnaire de premier niveau qui vient de se fermer
  const motCle = (debut) => {
    let j = debut;
    while (j < n && !BLANCS.has(o[j]) && !DELIMITEURS.has(o[j])) j += 1;
    return j;
  };
  while (i < n) {
    const c = o[i];
    if (BLANCS.has(c)) { i += 1; continue; }
    if (c === 0x25) { // % commentaire
      while (i < n && o[i] !== 0x0a && o[i] !== 0x0d) i += 1;
      continue;
    }
    if (c === 0x28) { // ( chaîne littérale, parenthèses imbriquées, échappements
      let niveau = 1;
      i += 1;
      while (i < n && niveau > 0) {
        if (o[i] === 0x5c) i += 2;
        else {
          if (o[i] === 0x28) niveau += 1;
          else if (o[i] === 0x29) niveau -= 1;
          i += 1;
        }
      }
      dernierDictionnaire = null;
      continue;
    }
    if (c === 0x3c && o[i + 1] === 0x3c) {
      if (profondeur === 0) debutDictionnaire = i;
      profondeur += 1;
      i += 2;
      continue;
    }
    if (c === 0x3e && o[i + 1] === 0x3e) {
      profondeur = Math.max(0, profondeur - 1);
      i += 2;
      dernierDictionnaire = profondeur === 0 && debutDictionnaire >= 0 ? o.toString('latin1', debutDictionnaire, i) : null;
      continue;
    }
    if (c === 0x3c) { // < chaîne hexadécimale
      while (i < n && o[i] !== 0x3e) i += 1;
      i += 1;
      dernierDictionnaire = null;
      continue;
    }
    if (c === 0x2f) { // nom
      i = motCle(i + 1);
      if (profondeur === 0) dernierDictionnaire = null;
      continue;
    }
    if (DELIMITEURS.has(c)) { i += 1; if (profondeur === 0) dernierDictionnaire = null; continue; }
    const fin = motCle(i);
    const mot = o.toString('latin1', i, fin);
    i = fin;
    if (mot !== 'stream' || dernierDictionnaire === null || profondeur !== 0) {
      if (profondeur === 0) dernierDictionnaire = null;
      continue;
    }
    // Début des données : après la fin de ligne qui suit le mot-clé.
    if (o[i] === 0x0d && o[i + 1] === 0x0a) i += 2;
    else if (o[i] === 0x0a || o[i] === 0x0d) i += 1;
    const debut = i;
    const dictionnaire = decoderNomsPdf(dernierDictionnaire);
    dernierDictionnaire = null;
    let finFlux = -1;
    const longueur = /\/Length\s+(\d+)(?=[\s/>\]])(?!\s+\d+\s+R)/.exec(dictionnaire);
    if (longueur) {
      const apres = debut + Number(longueur[1]);
      if (apres <= n && /^[\s\0]*endstream/.test(o.toString('latin1', apres, Math.min(n, apres + 64)))) finFlux = apres;
    }
    if (finFlux < 0) {
      const k = o.indexOf('endstream', debut, 'latin1');
      finFlux = k < 0 ? n : k;
    }
    flux.push({ debut, fin: finFlux, dictionnaire });
    i = finFlux < n ? o.indexOf('endstream', finFlux, 'latin1') + 'endstream'.length : n;
  }
  return flux;
}

/**
 * Texte d'un PDF à examiner : tout le fichier hors du contenu des flux, plus le contenu décompressé de ses flux
 * d'objets, noms décodés. Rend { texte, erreur? } : un flux d'objets codé autrement que par /FlateDecode seul, un
 * flux qui porte un en-tête d'objet ou une décompression qui dépasse 64 Mio rendent le PDF illisible.
 */
function dictionnairesPdf(o) {
  const flux = fluxDuPdf(o);
  const parties = [];
  let precedent = 0;
  let total = 0;
  for (const f of flux) {
    parties.push(o.toString('latin1', precedent, f.debut));
    precedent = f.fin;
    const contenu = o.subarray(f.debut, f.fin);
    if (EN_TETE_D_OBJET.test(contenu.toString('latin1'))) return { texte: '', erreur: 'un flux contient un en-tête d\'objet (des objets cachés dans un flux)' };
    if (!/\/Type\s*\/ObjStm(?=[\s/<>[\]()%{}]|$)/.test(f.dictionnaire)) continue;
    const filtre = /\/Filter\s*(?:\/(\w+)|\[\s*\/(\w+)\s*\])/.exec(f.dictionnaire);
    if (!filtre || (filtre[1] ?? filtre[2]) !== 'FlateDecode' || /\/Filter\s*\[[^\]]*\/[^\]]*\/[^\]]*\]/.test(f.dictionnaire) || /\/DecodeParms/.test(f.dictionnaire)) {
      return { texte: '', erreur: 'un flux d\'objets est codé autrement que par /FlateDecode seul' };
    }
    try {
      const d = inflateSync(contenu, { maxOutputLength: DECOMPRESSION_MAX - total });
      total += d.length;
      parties.push(d.toString('latin1'));
    } catch (e) {
      if (e?.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength|buffer/i.test(String(e?.message))) return { texte: '', erreur: 'ses flux d\'objets décompressés dépassent 64 Mio' };
      return { texte: '', erreur: 'un flux d\'objets compressé est illisible' };
    }
  }
  parties.push(o.toString('latin1', precedent));
  return { texte: decoderNomsPdf(parties.join('\n')) };
}

/** Problèmes propres à un PDF : actions et JavaScript (toute sorte), chiffrement et XFA (gabarit). */
function problemesPdf(o, sorte) {
  const { texte, erreur } = dictionnairesPdf(o);
  if (erreur) return [`PDF illisible : ${erreur}`];
  const problemes = [];
  const actions = [...new Set([
    ...[...texte.matchAll(motifCle(CLES_ACTIONS))].map((x) => `/${x[1]}`),
    ...[...texte.matchAll(MOTIF_TYPE_D_ACTION)].map((x) => `/S /${x[1]}`),
  ])];
  if (actions.length) problemes.push(`le PDF contient du JavaScript ou des actions (${actions.join(', ')}) : refusé`);
  if (sorte === 'gabarit') {
    if (new RegExp(`/Encrypt${FIN_DE_NOM}`).test(texte)) problemes.push('le gabarit est chiffré : déposez-le sans mot de passe ni restriction');
    if (new RegExp(`/XFA${FIN_DE_NOM}`).test(texte)) problemes.push('le gabarit est un formulaire XFA : seul un PDF à champs (AcroForm) est admis');
  }
  return problemes;
}

/**
 * Contrôle d'une ressource à son emplacement : emplacement admis, taille, format reconnu aux octets de tête,
 * extension conforme, et, pour un PDF, ni JavaScript ni actions (ni chiffrement ni XFA pour un gabarit). Rend la liste
 * des problèmes, en français (vide si la ressource est admise). Les contrôles propres aux champs d'un gabarit
 * (noms vides ou en double) viennent avec les documents (étape 4).
 */
export function controlerRessource(rel, octets) {
  const sorte = sorteDeRessource(rel);
  if (!sorte || !cheminDeRessourceValide(rel)) {
    return ['emplacement non admis : une ressource se range directement dans modules/<module>/templates/, assets/, assets/polices/, modules/<module>/data/files/ ou modules/<module>/imports/, sous un nom visible'];
  }
  return controlerPourSorte(sorte, rel.split('/').at(-1), octets);
}

/** Contrôle d'octets destinés à une sorte, sous un nom de fichier (dépôt). */
export function controlerPourSorte(sorte, nom, octets) {
  const s = SORTES_DE_RESSOURCES[sorte];
  if (!s) return [`sorte de ressource inconnue : « ${sorte} » (${Object.keys(SORTES_DE_RESSOURCES).join(', ')})`];
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  const admis = s.formats.map((f) => FORMATS_DE_RESSOURCES[f].libelle).join(', ');
  if (!o.length) return ['fichier vide'];
  if (o.length > s.tailleMax) return [`fichier trop grand : ${tailleLisible(o.length)}, au plus ${tailleLisible(s.tailleMax)} pour un ${s.libelle}`];
  const format = detecterFormat(o);
  if (format === 'svg') return ['image SVG refusée (elle peut porter des scripts) : déposez un PNG ou un JPEG'];
  if (!format || !s.formats.includes(format)) return [`format non admis pour un ${s.libelle} : ${admis} attendu (reconnu aux premiers octets du fichier)`];
  const extension = extensionDe(nom);
  if (!FORMATS_DE_RESSOURCES[format].extensions.includes(extension)) {
    return [`l'extension « .${extension || '(aucune)'} » ne correspond pas au contenu (${FORMATS_DE_RESSOURCES[format].libelle}) : .${FORMATS_DE_RESSOURCES[format].extensions.join(' ou .')} attendu`];
  }
  if (format === 'pdf') return problemesPdf(o, sorte);
  if (s.lignesMax !== undefined) {
    const lu = lignesDuFichier(o);
    if (lu.erreur) return [lu.erreur];
    if (lu.lignes > s.lignesMax) return [`fichier trop long : ${lu.complet ? '' : 'au moins '}${lu.lignes} lignes non vides, au plus ${s.lignesMax} pour un ${s.libelle} (il exerce la correspondance par des cas choisis, pas un volume)`];
  }
  return [];
}

// Lignes d'un fichier d'import d'essai, gardées par tampon (une ressource se contrôle plusieurs fois par validation).
const LIGNES_PAR_TAMPON = new WeakMap();

/**
 * { lignes, feuilles?, complet } d'un fichier d'import (CSV ou classeur), ou { erreur } pour un classeur illisible ou
 * piégé. Le compte s'arrête une ligne au-delà de la borne de la sorte (complet faux) : un classeur d'un million de
 * rangées n'est pas lu jusqu'au bout pour être refusé.
 */
function lignesDuFichier(o) {
  if (LIGNES_PAR_TAMPON.has(o)) return LIGNES_PAR_TAMPON.get(o);
  let lu;
  try {
    lu = compterLignes(o, { lignesMax: SORTES_DE_RESSOURCES['fichier-d-import'].lignesMax });
  } catch (e) {
    if (!e?.code) throw e;
    lu = { erreur: e.message };
  }
  LIGNES_PAR_TAMPON.set(o, lu);
  return lu;
}

/** Taille lisible : « 812 o », « 14 Kio », « 1,2 Mio ». */
export function tailleLisible(n) {
  if (n < KIO) return `${n} o`;
  if (n < MIO) return `${Math.round(n / KIO)} Kio`;
  return `${(n / MIO).toFixed(1).replace('.', ',').replace(/,0$/, '')} Mio`;
}

// ---- Extraction : ce que l'outillage montre d'une ressource (jamais ses octets)

function dimensionsPng(o) {
  if (o.length < 24) return null;
  return { largeur: o.readUInt32BE(16), hauteur: o.readUInt32BE(20) };
}

function dimensionsJpeg(o) {
  let i = 2;
  while (i + 9 < o.length) {
    if (o[i] !== 0xff) { i += 1; continue; }
    const marqueur = o[i + 1];
    if (marqueur === 0xd8 || marqueur === 0x01 || (marqueur >= 0xd0 && marqueur <= 0xd7)) { i += 2; continue; }
    const longueur = o.readUInt16BE(i + 2);
    if (marqueur >= 0xc0 && marqueur <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marqueur)) return { hauteur: o.readUInt16BE(i + 5), largeur: o.readUInt16BE(i + 7) };
    i += 2 + longueur;
  }
  return null;
}

/** Famille d'une police (table « name », identifiant 1), ou null. */
function familleDePolice(o) {
  try {
    const tables = o.readUInt16BE(4);
    for (let t = 0; t < tables; t += 1) {
      const e = 12 + 16 * t;
      if (o.toString('latin1', e, e + 4) !== 'name') continue;
      const base = o.readUInt32BE(e + 8);
      const nombre = o.readUInt16BE(base + 2);
      const chaines = base + o.readUInt16BE(base + 4);
      let repli = null;
      for (let k = 0; k < nombre; k += 1) {
        const r = base + 6 + 12 * k;
        const [plateforme, , , id, longueur, decalage] = [0, 2, 4, 6, 8, 10].map((d) => o.readUInt16BE(r + d));
        if (id !== 1) continue;
        const brut = o.subarray(chaines + decalage, chaines + decalage + longueur);
        if (plateforme === 3 || plateforme === 0) {
          const lu = Buffer.from(brut).swap16().toString('utf16le');
          if (lu) return lu;
        } else if (plateforme === 1 && !repli) repli = brut.toString('latin1');
      }
      return repli;
    }
  } catch { /* table illisible : pas de famille */ }
  return null;
}

/**
 * Droits d'embarquement d'une police : le champ fsType de sa table OS/2 (décalage 8), ou null si elle n'a pas de table
 * OS/2 lisible. Bits lus par le validateur (police-non-embarquable) et le rendu : 0x0002 « Restricted License
 * embedding », 0x0100 « No subsetting », 0x0200 « Bitmap embedding only ».
 */
export function fsTypeDePolice(octets) {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  try {
    const tables = o.readUInt16BE(4);
    for (let t = 0; t < tables; t += 1) {
      const e = 12 + 16 * t;
      if (o.toString('latin1', e, e + 4) !== 'OS/2') continue;
      const debut = o.readUInt32BE(e + 8);
      return o.readUInt32BE(e + 12) >= 10 ? o.readUInt16BE(debut + 8) : null;
    }
  } catch { /* répertoire illisible : rien à lire */ }
  return null;
}

/**
 * Pourquoi la licence inscrite dans une police (fsType) en interdit l'embarquement dans un document, ou null : les
 * bits que refuse aussi PDFBox (spring-react). Le bit « No subsetting » (0x0100) n'interdit pas l'embarquement : la
 * police est alors embarquée entière (sousEnsembleInterdit).
 */
export function interditDEmbarquer(octets) {
  const fsType = fsTypeDePolice(octets) ?? 0;
  if (fsType & 0x0002) return 'sa licence, inscrite dans la police (fsType de la table OS/2), en interdit l\'embarquement (« Restricted License embedding »)';
  if (fsType & 0x0200) return 'sa licence, inscrite dans la police (fsType de la table OS/2), n\'en permet que l\'embarquement en image (« Bitmap embedding only »)';
  return null;
}

/** Vrai si la licence inscrite dans une police (fsType, bit 0x0100) interdit de l'embarquer en sous-ensemble. */
export const sousEnsembleInterdit = (octets) => Boolean((fsTypeDePolice(octets) ?? 0) & 0x0100);

/**
 * Extraction d'une ressource : { format, mediaType, taille, empreinte } plus, selon le format, les dimensions d'une
 * image, la famille d'une police, la version d'un PDF, le nombre de lignes non vides d'un CSV ou d'un classeur et les
 * noms des feuilles d'un classeur. L'inventaire des colonnes d'un fichier d'import (en-têtes, type deviné, vides,
 * valeurs distinctes) vient avec l'outillage de la reprise (docs/conception-reprise.md, étape 5).
 */
export function extraireRessource(octets) {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  const format = detecterFormat(o);
  const sortie = { format, mediaType: FORMATS_DE_RESSOURCES[format]?.mediaType ?? null, taille: o.length, empreinte: empreinteOctets(o) };
  if (format === 'png') Object.assign(sortie, dimensionsPng(o) ?? {});
  else if (format === 'jpeg') Object.assign(sortie, dimensionsJpeg(o) ?? {});
  else if (format === 'ttf' || format === 'otf') {
    const famille = familleDePolice(o);
    if (famille) sortie.famille = famille;
  } else if (format === 'pdf') {
    const version = /^%PDF-(\d\.\d)/.exec(o.subarray(0, 16).toString('latin1'))?.[1];
    if (version) sortie.version = version;
  } else if (format === 'csv' || format === 'xlsx') {
    // Lignes non vides (un CSV par lignes physiques, un classeur toutes feuilles confondues) et noms des feuilles.
    const lu = lignesDuFichier(o);
    if (lu.lignes !== undefined) sortie.lignes = lu.lignes;
    if (lu.complet === false) sortie.lignesAuMoins = true;
    if (lu.feuilles) sortie.feuilles = lu.feuilles;
  }
  return sortie;
}

/** Phrase courte d'une extraction : « PNG, 120 × 40, 3 Kio ». */
export function decrireExtraction(x) {
  if (!x) return '';
  const morceaux = [FORMATS_DE_RESSOURCES[x.format]?.libelle ?? 'format inconnu'];
  if (x.largeur && x.hauteur) morceaux.push(`${x.largeur} × ${x.hauteur}`);
  if (x.famille) morceaux.push(`police « ${x.famille} »`);
  if (x.feuilles) morceaux.push(`${x.feuilles.length} feuille${x.feuilles.length > 1 ? 's' : ''}`);
  if (x.lignes !== undefined) morceaux.push(`${x.lignesAuMoins ? 'au moins ' : ''}${x.lignes} ligne${x.lignes > 1 ? 's' : ''}`);
  morceaux.push(tailleLisible(x.taille));
  return morceaux.join(', ');
}

/** Entrée de la table des ressources d'un espace ou d'un projet : { octets, empreinte, type, format, taille }. */
export function entreeDeRessource(octets) {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets);
  const format = detecterFormat(o);
  return Object.freeze({ octets: o, empreinte: empreinteOctets(o), type: FORMATS_DE_RESSOURCES[format]?.mediaType ?? null, format, taille: o.length });
}

/**
 * Ressources d'un dossier de projet : tout fichier sous une racine de ressources (noms cachés exclus), lu en octets.
 * `fs` : système de fichiers (disque par défaut, ou celui de l'espace en mémoire). Les liens symboliques sont
 * ignorés. Rend Map chemin relatif → entrée.
 */
export function lireRessources(dossier, fs = disque) {
  // Espace en mémoire (systemeDeFichiers de src/espace.js) : ses ressources sont déjà lues et hachées.
  if (fs.ressourcesDeLEspace) return new Map([...fs.ressourcesDeLEspace].filter(([rel]) => sousRacineDeRessources(rel)));
  const ressources = new Map();
  const lstat = fs.lstatSync ?? fs.statSync;
  const parcourir = (rel) => {
    let noms;
    try { noms = fs.readdirSync(join(dossier, rel)); } catch { return; }
    for (const nom of [...noms].sort()) {
      if (nom.startsWith('.')) continue;
      const enfant = rel ? `${rel}/${nom}` : nom;
      const chemin = join(dossier, enfant);
      let info;
      try { info = lstat(chemin); } catch { continue; }
      if (info.isSymbolicLink?.()) continue;
      if (info.isDirectory()) {
        // On ne descend que vers une racine de ressources, puis dessous.
        if (sousRacineDeRessources(enfant) || /^modules(\/[^/]+(\/data)?)?$/.test(enfant)) parcourir(enfant);
      } else if (sousRacineDeRessources(enfant)) {
        try { ressources.set(enfant, entreeDeRessource(fs.readFileSync(chemin))); } catch { /* illisible : ignoré */ }
      }
    }
  };
  parcourir('');
  return ressources;
}

/** Extension du transport d'une ressource (ressources/<empreinte>.<extension>) d'après son type de média. */
export function extensionDuTransport(mediaType) {
  const f = Object.values(FORMATS_DE_RESSOURCES).find((x) => x.mediaType === mediaType);
  return f ? f.extensions[0] : null;
}

/** Nom d'une ressource transportée à côté du modèle résolu : <empreinte>.<extension>. */
export const nomDuTransport = (empreinte, r) => `${empreinte}.${r.extension ?? extensionDuTransport(r.mediaType) ?? 'bin'}`;

/**
 * Écrit les ressources d'un modèle résolu (Map empreinte → { octets, mediaType, extension, essaiSeulement }) dans
 * `dossier` (le dossier ressources/ à côté de modele.json : docs/modele-resolu.md, « Ressources »), sous
 * <empreinte>.<extension>. `avecEssai` faux : celles que seul le jeu d'essai cite sont laissées de côté. Le dossier
 * est vidé, puis créé seulement s'il y a au moins une ressource. Rend les noms écrits, triés.
 */
export function ecrireRessourcesDuTransport(dossier, ressources, { avecEssai = true } = {}) {
  // Le dossier est réécrit en entier : une ressource d'une résolution précédente qui n'est plus citée n'y reste pas.
  disque.rmSync(dossier, { recursive: true, force: true });
  const noms = [];
  for (const [empreinte, r] of [...(ressources ?? new Map())].sort(([a], [b]) => a.localeCompare(b))) {
    if (!avecEssai && r.essaiSeulement) continue;
    if (!noms.length) disque.mkdirSync(dossier, { recursive: true });
    const nom = nomDuTransport(empreinte, r);
    disque.writeFileSync(join(dossier, nom), r.octets);
    noms.push(nom);
  }
  return noms;
}

/**
 * Relit les ressources transportées d'un dossier (ressources/ à côté de modele.json) : Map empreinte → { octets,
 * mediaType, extension }. Chaque fichier doit s'appeler <empreinte>.<extension> et son contenu avoir cette empreinte :
 * sinon, une erreur (une ressource altérée ne se charge pas). Un dossier absent donne une table vide.
 */
export function lireRessourcesDuTransport(dossier) {
  const sortie = new Map();
  if (!disque.existsSync(dossier)) return sortie;
  for (const nom of disque.readdirSync(dossier).sort()) {
    const lu = /^([0-9a-f]{64})\.([a-z0-9]+)$/.exec(nom);
    if (!lu) throw new Error(`ressource transportée mal nommée : ${nom} (attendu : <empreinte sha256>.<extension>)`);
    const octets = disque.readFileSync(join(dossier, nom));
    if (empreinteOctets(octets) !== lu[1]) throw new Error(`ressource transportée altérée : ${nom} (son contenu n'a plus l'empreinte de son nom)`);
    const format = Object.values(FORMATS_DE_RESSOURCES).find((f) => f.extensions[0] === lu[2]);
    sortie.set(lu[1], { octets, mediaType: format?.mediaType ?? 'application/octet-stream', extension: lu[2] });
  }
  return sortie;
}
