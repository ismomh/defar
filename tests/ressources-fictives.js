// Ressources fictives produites à la demande pour les tests (aucun fichier réel) : une image PNG ou JPEG aux
// dimensions voulues, un PDF minimal (avec, au choix, une action, du JavaScript, un chiffrement ou un formulaire XFA),
// une police TrueType réduite à son en-tête et à sa table « name », un CSV.
import { deflateSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(octets) {
  let c = 0xffffffff;
  for (const o of octets) c = crcTable[(c ^ o) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function morceau(type, donnees) {
  const longueur = Buffer.alloc(4);
  longueur.writeUInt32BE(donnees.length);
  const corps = Buffer.concat([Buffer.from(type, 'latin1'), donnees]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corps));
  return Buffer.concat([longueur, corps, crc]);
}

/** Image PNG unie (niveaux de gris) de largeur × hauteur ; `teinte` change son contenu (et donc son empreinte). */
export function png(largeur = 4, hauteur = 2, teinte = 128) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largeur, 0);
  ihdr.writeUInt32BE(hauteur, 4);
  ihdr[8] = 8; // profondeur
  ihdr[9] = 0; // niveaux de gris
  const lignes = Buffer.alloc((largeur + 1) * hauteur, teinte);
  for (let y = 0; y < hauteur; y += 1) lignes[y * (largeur + 1)] = 0; // filtre « aucun »
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), morceau('IHDR', ihdr), morceau('IDAT', deflateSync(lignes)), morceau('IEND', Buffer.alloc(0))]);
}

/** En-tête JPEG (SOI, SOF0 aux dimensions données, EOI) : assez pour le reconnaître et lire ses dimensions. */
export function jpeg(largeur = 6, hauteur = 3) {
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, hauteur >> 8, hauteur & 0xff, largeur >> 8, largeur & 0xff, 0x01, 0x01, 0x11, 0x00]);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46]), sof, Buffer.from([0xff, 0xd9])]);
}

/** PDF minimal ; `ajout` : texte glissé dans le catalogue (« /OpenAction 3 0 R », « /Encrypt 4 0 R », « /AcroForm << /XFA 5 0 R >> »…). */
export function pdf(ajout = '', texte = 'Formulaire fictif') {
  return Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${ajout} >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n% ${texte}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`, 'latin1');
}

/** Police TrueType réduite : en-tête sfnt et une table « name » qui donne la famille (identifiant 1, Windows). */
export function ttf(famille = 'Police Fictive') {
  const nom = Buffer.from(famille, 'utf16le').swap16();
  const name = Buffer.alloc(6 + 12);
  name.writeUInt16BE(0, 0); // format
  name.writeUInt16BE(1, 2); // un enregistrement
  name.writeUInt16BE(18, 4); // début des chaînes
  [3, 1, 0x409, 1, nom.length, 0].forEach((v, i) => name.writeUInt16BE(v, 6 + 2 * i));
  const table = Buffer.concat([name, nom]);
  const entete = Buffer.alloc(12 + 16);
  entete.writeUInt32BE(0x00010000, 0);
  entete.writeUInt16BE(1, 4); // une table
  entete.write('name', 12, 'latin1');
  entete.writeUInt32BE(0, 16); // somme
  entete.writeUInt32BE(28, 20); // décalage
  entete.writeUInt32BE(table.length, 24);
  return Buffer.concat([entete, table]);
}

/** CSV fictif. */
export const csv = (lignes = ['matricule;nom', 'A001;Zoé Exemple (fictif)']) => Buffer.from(`${lignes.join('\n')}\n`, 'utf8');
