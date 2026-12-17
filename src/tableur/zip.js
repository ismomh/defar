// Lecture d'une archive ZIP en mémoire, sans dépendance (docs/conception-reprise.md, décisions 10 et 18) : ce qu'il
// faut pour lire un classeur xlsx, et rien de plus. Les entrées sont lues par le répertoire central (jamais par les
// en-têtes locaux seuls), stockées ou compressées par « deflate » ; toute autre méthode, un chiffrement, une archive
// sur plusieurs volumes ou au format ZIP64 rendent l'archive illisible. La taille décompressée de l'ensemble des
// entrées lues est bornée (100 Mio par défaut) : au-delà, erreur « decompression » (archive piégée).
import { inflateRawSync } from 'node:zlib';

const MIO = 1024 * 1024;
export const DECOMPRESSION_MAX_XLSX = 100 * MIO;

/** Erreur de lecture d'une archive : { code: 'fichier-illisible' | 'decompression', message }. */
export class ErreurZip extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const illisible = (message) => new ErreurZip('fichier-illisible', `archive illisible : ${message}`);

/** Position de l'enregistrement de fin du répertoire central (signature 0x06054b50), cherché depuis la fin. */
function finDuRepertoire(o) {
  const min = Math.max(0, o.length - 22 - 0xffff);
  for (let i = o.length - 22; i >= min; i -= 1) {
    if (o.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

/**
 * Ouvre une archive : rend { noms, lire(nom) → Buffer | null }. `lire` décompresse une entrée et compte sa taille
 * dans la borne commune ; une entrée absente rend null.
 */
export function ouvrirZip(octets, { decompressionMax = DECOMPRESSION_MAX_XLSX } = {}) {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  if (o.length < 22) throw illisible('trop courte');
  const fin = finDuRepertoire(o);
  if (fin < 0) throw illisible('pas de répertoire central');
  const disque = o.readUInt16LE(fin + 4);
  const disqueDuRepertoire = o.readUInt16LE(fin + 6);
  const nombre = o.readUInt16LE(fin + 10);
  const taille = o.readUInt32LE(fin + 12);
  const debut = o.readUInt32LE(fin + 16);
  if (disque !== 0 || disqueDuRepertoire !== 0) throw illisible('archive sur plusieurs volumes');
  if (nombre === 0xffff || debut === 0xffffffff || taille === 0xffffffff) throw illisible('format ZIP64 non pris en charge');
  if (debut + taille > fin) throw illisible('répertoire central hors de l\'archive');
  const entrees = new Map();
  let i = debut;
  for (let k = 0; k < nombre; k += 1) {
    if (i + 46 > o.length || o.readUInt32LE(i) !== 0x02014b50) throw illisible('répertoire central abîmé');
    const drapeaux = o.readUInt16LE(i + 8);
    const methode = o.readUInt16LE(i + 10);
    const compresse = o.readUInt32LE(i + 20);
    const decompresse = o.readUInt32LE(i + 24);
    const longueurNom = o.readUInt16LE(i + 28);
    const longueurExtra = o.readUInt16LE(i + 30);
    const longueurCommentaire = o.readUInt16LE(i + 32);
    const local = o.readUInt32LE(i + 42);
    const nom = o.toString(drapeaux & 0x0800 ? 'utf8' : 'latin1', i + 46, i + 46 + longueurNom);
    if (entrees.has(nom)) throw illisible(`entrée en double (${nom})`);
    entrees.set(nom, { drapeaux, methode, compresse, decompresse, local });
    i += 46 + longueurNom + longueurExtra + longueurCommentaire;
  }
  let total = 0;
  const lire = (nom) => {
    const e = entrees.get(nom);
    if (!e) return null;
    if (e.drapeaux & 0x0001) throw illisible(`entrée chiffrée (${nom})`);
    if (e.local + 30 > o.length || o.readUInt32LE(e.local) !== 0x04034b50) throw illisible(`en-tête local abîmé (${nom})`);
    const donnees = e.local + 30 + o.readUInt16LE(e.local + 26) + o.readUInt16LE(e.local + 28);
    if (donnees + e.compresse > o.length) throw illisible(`entrée tronquée (${nom})`);
    const brut = o.subarray(donnees, donnees + e.compresse);
    const reste = decompressionMax - total;
    let sortie;
    if (e.methode === 0) {
      sortie = brut;
    } else if (e.methode === 8) {
      try {
        sortie = inflateRawSync(brut, { maxOutputLength: Math.max(1, reste + 1) });
      } catch (err) {
        if (err?.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength|buffer/i.test(String(err?.message))) {
          throw new ErreurZip('decompression', `le classeur décompressé dépasse ${Math.round(decompressionMax / MIO)} Mio`);
        }
        throw illisible(`entrée compressée illisible (${nom})`);
      }
    } else {
      throw illisible(`méthode de compression non prise en charge (${nom})`);
    }
    total += sortie.length;
    if (total > decompressionMax) throw new ErreurZip('decompression', `le classeur décompressé dépasse ${Math.round(decompressionMax / MIO)} Mio`);
    if (sortie.length !== e.decompresse) throw illisible(`taille d'une entrée incohérente (${nom})`);
    return sortie;
  };
  return { noms: [...entrees.keys()], lire };
}
