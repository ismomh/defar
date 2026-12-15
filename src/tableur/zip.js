// Lecture d'une archive ZIP (le contenant d'un classeur xlsx), faite maison sur node:zlib (docs/conception-reprise.md,
// décision 10 et section 18 ; docs/conception-documents.md, décision 16). On ne lit que ce qui est demandé, en mémoire,
// sous une borne de décompression commune à toute l'archive : 100 Mio pour un classeur.
//
// Refusés (ErreurDeLot « fichier-illisible ») : ce qui n'est pas une archive ZIP, une archive ZIP64, chiffrée, multi-
// volume, une méthode de compression autre que « stockée » (0) ou « deflate » (8), deux entrées de même nom, un en-tête
// local qui ne répond pas au répertoire central, une somme de contrôle (CRC-32) fausse, une taille décompressée plus
// petite que celle annoncée. Refusés (« decompression ») : une archive dont les tailles annoncées dépassent la borne, une
// entrée qui se décompresse au-delà de sa taille annoncée (archive piégée qui ment) ou au-delà de ce qui reste de la
// borne.
import * as zlib from 'node:zlib';
import { ErreurDeLot } from './erreurs.js';

const MIO = 1024 * 1024;
/** Borne de la décompression d'un classeur : 100 Mio pour toute l'archive (décision 10). */
export const DECOMPRESSION_MAX = 100 * MIO;

const SIGNATURE_FIN = 0x06054b50;
const SIGNATURE_CENTRALE = 0x02014b50;
const SIGNATURE_LOCALE = 0x04034b50;

const illisible = (detail) => new ErreurDeLot('fichier-illisible', `le classeur est illisible : ${detail}`);
const piege = (detail) => new ErreurDeLot('decompression', `le classeur décompressé dépasse ${DECOMPRESSION_MAX / MIO} Mio (${detail}) : fichier refusé`);

let TABLE_CRC = null;
/** CRC-32 (polynôme 0xEDB88320, celui de ZIP) d'octets : celui de node:zlib quand il existe (Node 22), sinon crc32Table. */
export const crc32 = (octets) => (typeof zlib.crc32 === 'function' ? zlib.crc32(octets) >>> 0 : crc32Table(octets));

/** CRC-32 calculé par une table, octet par octet (Node 20, qui n'a pas zlib.crc32). */
export function crc32Table(octets) {
  if (!TABLE_CRC) {
    TABLE_CRC = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      TABLE_CRC[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < octets.length; i += 1) c = TABLE_CRC[(c ^ octets[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Position de l'enregistrement de fin du répertoire central, cherché depuis la fin (commentaire de 64 Kio au plus). */
function finDuRepertoire(o) {
  const plusTot = Math.max(0, o.length - 22 - 0xffff);
  for (let i = o.length - 22; i >= plusTot; i -= 1) {
    if (o.readUInt32LE(i) === SIGNATURE_FIN && i + 22 + o.readUInt16LE(i + 20) === o.length) return i;
  }
  return -1;
}

/**
 * Ouvre une archive ZIP : rend { noms, lire(nom) } ; lire décompresse une entrée (Buffer), ou rend null si elle
 * n'existe pas. Toutes les lectures d'une même archive partagent la borne `decompressionMax`.
 */
export function ouvrirArchive(octets, { decompressionMax = DECOMPRESSION_MAX } = {}) {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  if (o.length < 22 || o.readUInt32LE(0) !== SIGNATURE_LOCALE) throw illisible('ce n\'est pas une archive ZIP');
  const fin = finDuRepertoire(o);
  if (fin < 0) throw illisible('fin du répertoire central introuvable');
  const [disque, disqueDuRepertoire, entreesDuDisque, entrees] = [4, 6, 8, 10].map((d) => o.readUInt16LE(fin + d));
  const tailleRepertoire = o.readUInt32LE(fin + 12);
  const debutRepertoire = o.readUInt32LE(fin + 16);
  if (disque !== 0 || disqueDuRepertoire !== 0 || entreesDuDisque !== entrees) throw illisible('archive en plusieurs volumes');
  if (entrees === 0xffff || tailleRepertoire === 0xffffffff || debutRepertoire === 0xffffffff) throw illisible('archive ZIP64, non prise en charge');
  if (debutRepertoire + tailleRepertoire > fin) throw illisible('répertoire central hors de l\'archive');
  const table = new Map();
  let annonce = 0;
  let p = debutRepertoire;
  for (let k = 0; k < entrees; k += 1) {
    if (p + 46 > fin || o.readUInt32LE(p) !== SIGNATURE_CENTRALE) throw illisible('répertoire central abîmé');
    const drapeaux = o.readUInt16LE(p + 8);
    const methode = o.readUInt16LE(p + 10);
    const crc = o.readUInt32LE(p + 16);
    const tailleCompressee = o.readUInt32LE(p + 20);
    const taille = o.readUInt32LE(p + 24);
    const [longueurNom, longueurExtra, longueurCommentaire] = [28, 30, 32].map((d) => o.readUInt16LE(p + d));
    const decalageLocal = o.readUInt32LE(p + 42);
    if (p + 46 + longueurNom > fin) throw illisible('répertoire central abîmé');
    // Bit 11 : nom en UTF-8 ; sinon CP437, dont l'ASCII suffit aux parties d'un classeur.
    const nom = o.toString(drapeaux & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + longueurNom);
    p += 46 + longueurNom + longueurExtra + longueurCommentaire;
    if (drapeaux & 0x1 || drapeaux & 0x40) throw illisible(`l'entrée « ${nom} » est chiffrée`);
    if (tailleCompressee === 0xffffffff || taille === 0xffffffff || decalageLocal === 0xffffffff) throw illisible('archive ZIP64, non prise en charge');
    if (methode !== 0 && methode !== 8) throw illisible(`l'entrée « ${nom} » est compressée par une méthode non prise en charge (${methode})`);
    if (methode === 0 && tailleCompressee !== taille) throw illisible(`l'entrée stockée « ${nom} » a deux tailles`);
    if (table.has(nom)) throw illisible(`l'entrée « ${nom} » figure deux fois`);
    annonce += taille;
    if (annonce > decompressionMax) throw piege('tailles annoncées par l\'archive');
    table.set(nom, { methode, crc, tailleCompressee, taille, decalageLocal });
  }
  let consomme = 0;
  const lire = (nom) => {
    const e = table.get(nom);
    if (!e) return null;
    const l = e.decalageLocal;
    if (l + 30 > o.length || o.readUInt32LE(l) !== SIGNATURE_LOCALE) throw illisible(`en-tête local de « ${nom} » introuvable`);
    const debut = l + 30 + o.readUInt16LE(l + 26) + o.readUInt16LE(l + 28);
    if (debut + e.tailleCompressee > o.length) throw illisible(`l'entrée « ${nom} » déborde de l'archive`);
    const brut = o.subarray(debut, debut + e.tailleCompressee);
    let donnees;
    if (e.methode === 0) donnees = brut;
    else {
      const reste = decompressionMax - consomme;
      if (e.taille > reste) throw piege(`entrée « ${nom} »`);
      try {
        // Un octet de plus que la taille annoncée : un dépassement dit que l'archive ment sur sa taille.
        donnees = zlib.inflateRawSync(brut, { maxOutputLength: Math.max(1, Math.min(reste, e.taille + 1)) });
      } catch (erreur) {
        if (erreur?.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength|buffer/i.test(String(erreur?.message))) throw piege(`entrée « ${nom} », plus grande que sa taille annoncée`);
        throw illisible(`l'entrée « ${nom} » ne se décompresse pas`);
      }
      if (donnees.length > e.taille) throw piege(`entrée « ${nom} », plus grande que sa taille annoncée`);
    }
    if (donnees.length !== e.taille) throw illisible(`l'entrée « ${nom} » n'a pas la taille annoncée`);
    if (crc32(donnees) !== e.crc) throw illisible(`la somme de contrôle de « ${nom} » est fausse`);
    consomme += donnees.length;
    return donnees;
  };
  return { noms: [...table.keys()], lire };
}
