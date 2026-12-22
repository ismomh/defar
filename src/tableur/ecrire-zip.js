// Écriture d'une archive ZIP en mémoire, sans dépendance (docs/conception-rapports.md, décision R5) : le pendant de
// zip.js. Entrées compressées par « deflate », date fixe (le même contenu donne les mêmes octets), pas de ZIP64.
import { deflateRawSync } from 'node:zlib';

const TABLE_CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(octets) {
  let c = 0xffffffff;
  for (let i = 0; i < octets.length; i += 1) c = TABLE_CRC[(c ^ octets[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 1er janvier 1980, première date qu'une archive sait écrire. */
const DATE_FIXE = 0x0021;

/** Archive ZIP des entrées [[nom, texte ou octets]], dans l'ordre reçu. */
export function ecrireZip(entrees) {
  const morceaux = [];
  const repertoire = [];
  let position = 0;
  for (const [nom, contenu] of entrees) {
    const octets = Buffer.isBuffer(contenu) ? contenu : Buffer.from(contenu, 'utf8');
    const compresse = deflateRawSync(octets);
    const nomEnOctets = Buffer.from(nom, 'utf8');
    // Champs communs à l'en-tête local et au répertoire central : de la version requise à la longueur du champ extra.
    const communs = Buffer.alloc(26);
    communs.writeUInt16LE(20, 0);
    communs.writeUInt16LE(0x0800, 2); // noms en UTF-8
    communs.writeUInt16LE(8, 4);
    communs.writeUInt16LE(0, 6);
    communs.writeUInt16LE(DATE_FIXE, 8);
    communs.writeUInt32LE(crc32(octets), 10);
    communs.writeUInt32LE(compresse.length, 14);
    communs.writeUInt32LE(octets.length, 18);
    communs.writeUInt16LE(nomEnOctets.length, 22);
    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), communs, nomEnOctets]);
    const suite = Buffer.alloc(14); // commentaire, volume, attributs, puis position de l'en-tête local
    suite.writeUInt32LE(position, 10);
    repertoire.push(Buffer.from([0x50, 0x4b, 0x01, 0x02, 20, 0]), communs, suite, nomEnOctets);
    morceaux.push(local, compresse);
    position += local.length + compresse.length;
  }
  const central = Buffer.concat(repertoire);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entrees.length, 8);
  fin.writeUInt16LE(entrees.length, 10);
  fin.writeUInt32LE(central.length, 12);
  fin.writeUInt32LE(position, 16);
  return Buffer.concat([...morceaux, central, fin]);
}
