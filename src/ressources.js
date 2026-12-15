// Ressources d'un projet (docs/conception-documents.md, décision 15 et section 9) : fichiers non JSON, opaques,
// admis à des emplacements fermés et rattachés au modèle par du JSON.
//
//   gabarit                  modules/<m>/templates/<nom>     PDF            5 Mio   cité par documents.json (étape 4)
//   logo                     assets/<nom>                    PNG, JPEG      512 Kio cité par designSystem.logo (étape 6)
//   police                   assets/polices/<nom>            TTF, OTF       2 Mio   cité par designSystem.font (étape 6)
//   fichier d'essai          modules/<m>/data/files/<nom>    PNG, JPEG, PDF 1 Mio   cité par une ligne d'un jeu de données
//   fichier d'import d'essai modules/<m>/imports/<nom>       CSV, xlsx      5 Mio   chantier 3
//
// Le type se reconnaît aux octets de tête, jamais au seul nom ; l'extension doit lui correspondre (le transport
// range une ressource sous ressources/<empreinte>.<extension>). Un SVG est refusé (scripts possibles), comme un PDF
// qui contient du JavaScript ou des actions. Une ressource ne se modifie ni ne se renomme : on la dépose, la
// remplace ou la retire. L'outillage n'en lit jamais que l'extraction (dimensions, famille d'une police, nombre de
// lignes…), jamais les octets.
//
// Tout ce qui vit sous l'une des quatre racines (templates/, assets/, data/files/, imports/) est une ressource, JSON
// compris : un fichier mal placé sous une racine (sous-dossier, nom caché) y est lu pour être signalé
// (ressource-invalide), jamais écrit par l'outillage.
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import * as disque from 'node:fs';
import { join } from 'node:path';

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
  'fichier-d-import': { libelle: 'fichier d\'import d\'essai', motif: /^modules\/[^/]+\/imports\/[^/]+$/, dossier: (m) => `modules/${m}/imports`, parModule: true, formats: ['csv', 'xlsx'], tailleMax: 5 * MIO },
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
  if (commencePar(o, 0x50, 0x4b, 0x03, 0x04)) return 'xlsx'; // archive ZIP (le contenu est lu au chantier 3)
  const tete = o.subarray(0, 512).toString('utf8').replace(/^﻿/, '').trimStart().toLowerCase();
  if (tete.startsWith('<svg') || (tete.startsWith('<?xml') && tete.includes('<svg'))) return 'svg';
  if (texteUtf8(o) !== null) return 'csv';
  return null;
}

/** Texte UTF-8 d'octets, ou null s'ils n'en sont pas (ou contiennent un caractère nul). */
function texteUtf8(o) {
  if (o.includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(o); } catch { return null; }
}

const extensionDe = (rel) => (/\.([A-Za-z0-9]+)$/.exec(rel)?.[1] ?? '').toLowerCase();

// ---- PDF : actions, JavaScript, chiffrement, XFA (lecture des octets, sans bibliothèque)

/** Noms de clés d'un PDF qui portent du JavaScript ou une action : refusés dans toute ressource. */
const CLES_ACTIONS = ['JavaScript', 'JS', 'OpenAction', 'AA', 'Launch', 'SubmitForm', 'ImportData', 'GoToR', 'GoToE', 'RichMedia'];
const motifCle = (noms) => new RegExp(`/(${noms.join('|')})(?=[\\s/<>\\[\\]()%]|$)`, 'g');
const DECOMPRESSION_MAX = 64 * MIO;

/**
 * Dictionnaires d'un PDF : le texte hors des flux (stream … endstream), plus le contenu décompressé de ses flux
 * d'objets (/Type /ObjStm), où des dictionnaires peuvent se cacher. Les autres flux (images, pages) ne sont pas lus :
 * des octets d'image pris pour une clé donneraient de faux refus. Rend { texte, erreur? }.
 */
function dictionnairesPdf(o) {
  const brut = o.toString('latin1');
  const parties = [];
  const flux = [];
  const re = /stream\r?\n/g;
  let debut = 0;
  let m;
  while ((m = re.exec(brut))) {
    // « endstream » contient « stream » : seul un début de flux précédé d'un dictionnaire compte.
    if (brut.slice(Math.max(0, m.index - 3), m.index) === 'end') continue;
    const fin = brut.indexOf('endstream', re.lastIndex);
    if (fin < 0) break;
    const dictionnaire = brut.slice(debut, m.index);
    parties.push(dictionnaire);
    flux.push({ dictionnaire: dictionnaire.slice(dictionnaire.lastIndexOf('obj')), contenu: o.subarray(re.lastIndex, fin) });
    debut = fin + 'endstream'.length;
    re.lastIndex = debut;
  }
  parties.push(brut.slice(debut));
  let total = 0;
  for (const f of flux) {
    if (!/\/Type\s*\/ObjStm/.test(f.dictionnaire)) continue;
    if (!/\/FlateDecode/.test(f.dictionnaire)) { parties.push(f.contenu.toString('latin1')); continue; }
    try {
      const d = inflateSync(f.contenu, { maxOutputLength: DECOMPRESSION_MAX - total });
      total += d.length;
      parties.push(d.toString('latin1'));
    } catch (e) {
      if (e?.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength|buffer/i.test(String(e?.message))) return { texte: '', erreur: 'ses flux d\'objets décompressés dépassent 64 Mio' };
      return { texte: '', erreur: 'un flux d\'objets compressé est illisible' };
    }
  }
  return { texte: parties.join('\n') };
}

/** Problèmes propres à un PDF : actions et JavaScript (toute sorte), chiffrement et XFA (gabarit). */
function problemesPdf(o, sorte) {
  const { texte, erreur } = dictionnairesPdf(o);
  if (erreur) return [`PDF illisible : ${erreur}`];
  const problemes = [];
  const actions = [...new Set([...texte.matchAll(motifCle(CLES_ACTIONS))].map((x) => x[1]))];
  if (actions.length) problemes.push(`le PDF contient du JavaScript ou des actions (${actions.map((a) => `/${a}`).join(', ')}) : refusé`);
  if (sorte === 'gabarit') {
    if (/\/Encrypt(?=[\s/<>[\]()%]|$)/.test(texte)) problemes.push('le gabarit est chiffré : déposez-le sans mot de passe ni restriction');
    if (/\/XFA(?=[\s/<>[\]()%]|$)/.test(texte)) problemes.push('le gabarit est un formulaire XFA : seul un PDF à champs (AcroForm) est admis');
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
  return [];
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
 * Extraction d'une ressource : { format, mediaType, taille, empreinte } plus, selon le format, les dimensions d'une
 * image, la famille d'une police, la version d'un PDF, le nombre de lignes d'un CSV. L'inventaire des champs d'un
 * gabarit s'y ajoute avec les documents (étape 4) ; les colonnes d'un fichier d'import avec la reprise (chantier 3).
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
  } else if (format === 'csv') {
    const texte = texteUtf8(o) ?? '';
    sortie.lignes = texte.split(/\r\n|\n|\r/).filter((l) => l.trim() !== '').length;
  }
  return sortie;
}

/** Phrase courte d'une extraction : « PNG, 120 × 40, 3 Kio ». */
export function decrireExtraction(x) {
  if (!x) return '';
  const morceaux = [FORMATS_DE_RESSOURCES[x.format]?.libelle ?? 'format inconnu'];
  if (x.largeur && x.hauteur) morceaux.push(`${x.largeur} × ${x.hauteur}`);
  if (x.famille) morceaux.push(`police « ${x.famille} »`);
  if (x.lignes !== undefined) morceaux.push(`${x.lignes} ligne${x.lignes > 1 ? 's' : ''}`);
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
