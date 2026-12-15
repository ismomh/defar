// Lecteur CSV fait maison (docs/conception-reprise.md, décision 2 et section 18 ; docs/conception-documents.md,
// décision 16). Encodage et séparateur sont déclarés, jamais devinés.
//
// Décodage strict : en UTF-8, une séquence invalide rend le fichier illisible (« encodage ») ; en Windows-1252, les
// cinq octets que ce jeu ne définit pas (0x81, 0x8D, 0x8F, 0x90, 0x9D) aussi, cherchés avant de décoder (le décodeur
// de Node leur associe un caractère de contrôle sans erreur, quand celui de Java les refuse). Un caractère nul rend le
// fichier illisible (un export en UTF-16, « texte Unicode » d'un tableur, en est plein), comme une marque d'ordre des
// octets UTF-16. La marque d'ordre des octets UTF-8 est retirée en UTF-8 ; dans un fichier déclaré en Windows-1252, elle
// dit que le fichier est en UTF-8 : « encodage ».
//
// Analyse (RFC 4180) : champs séparés par le séparateur déclaré, champ entre guillemets avec guillemets doublés, fin
// de ligne (CRLF, LF ou CR seul) dans un champ entre guillemets admise. Un guillemet au milieu d'un champ non entouré
// de guillemets est un caractère comme un autre ; du texte entre le guillemet fermant et le séparateur, ou un
// guillemet jamais fermé, rendent le fichier illisible. Chaque enregistrement porte le numéro de la ligne physique où
// il commence.
import { ErreurDeLot } from './erreurs.js';

/** Encodages admis d'un CSV. */
export const ENCODAGES_CSV = Object.freeze(['utf-8', 'windows-1252']);
/** Séparateurs admis d'un CSV. */
export const SEPARATEURS_CSV = Object.freeze([';', ',', '\t']);
/** Octets que Windows-1252 ne définit pas. */
export const OCTETS_NON_DEFINIS_1252 = Object.freeze([0x81, 0x8d, 0x8f, 0x90, 0x9d]);

const encodage = (detail) => new ErreurDeLot('encodage', `le fichier n'est pas lisible dans l'encodage déclaré : ${detail}`);

/** Texte d'un CSV selon son encodage déclaré, ou ErreurDeLot « encodage » / « fichier-illisible ». */
export function decoderCsv(octets, encodageDeclare = 'utf-8') {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  if (!ENCODAGES_CSV.includes(encodageDeclare)) throw new TypeError(`encodage non admis : ${encodageDeclare}`);
  if (o.length >= 4 && o[0] === 0x50 && o[1] === 0x4b && o[2] === 0x03 && o[3] === 0x04) {
    throw new ErreurDeLot('fichier-illisible', 'le fichier est une archive (un classeur xlsx ?), pas un CSV');
  }
  if ((o[0] === 0xff && o[1] === 0xfe) || (o[0] === 0xfe && o[1] === 0xff)) throw encodage('le fichier est en UTF-16 ; enregistrez-le en CSV UTF-8 ou Windows-1252');
  const nul = o.indexOf(0);
  if (nul >= 0) throw encodage(`caractère nul à l'octet ${nul + 1} (un export en UTF-16 ?)`);
  const bomUtf8 = o[0] === 0xef && o[1] === 0xbb && o[2] === 0xbf;
  if (encodageDeclare === 'utf-8') {
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bomUtf8 ? o.subarray(3) : o);
    } catch {
      throw encodage('séquence UTF-8 invalide');
    }
  }
  if (bomUtf8) throw encodage('le fichier commence par la marque d\'ordre des octets UTF-8 : il est en UTF-8, pas en Windows-1252');
  for (let i = 0; i < o.length; i += 1) {
    if (OCTETS_NON_DEFINIS_1252.includes(o[i])) throw encodage(`octet 0x${o[i].toString(16).toUpperCase()} non défini en Windows-1252, à l'octet ${i + 1}`);
  }
  return new TextDecoder('windows-1252').decode(o);
}

/**
 * Enregistrements d'un texte CSV : [{ ligne, cellules }] (cellules brutes, ni normalisées ni retaillées), y compris
 * les lignes vides (une cellule vide). `ligne` : numéro de la ligne physique où l'enregistrement commence. Avec
 * `surEnregistrement`, chaque enregistrement lui est passé au fil de l'analyse, sans être gardé (rend alors []) : il
 * peut lever une erreur pour arrêter l'analyse (lot-trop-grand).
 */
export function analyserCsv(texte, separateur = ';', surEnregistrement = null) {
  if (!SEPARATEURS_CSV.includes(separateur)) throw new TypeError(`séparateur non admis : ${JSON.stringify(separateur)}`);
  const enregistrements = [];
  const n = texte.length;
  let i = 0;
  let ligne = 1;
  if (n === 0) return enregistrements;
  while (i <= n) {
    const debutLigne = ligne;
    const cellules = [];
    let finEnregistrement = false;
    while (!finEnregistrement) {
      let valeur = '';
      if (texte[i] === '"') {
        i += 1;
        for (;;) {
          if (i >= n) throw new ErreurDeLot('fichier-illisible', `guillemet ouvert à la ligne ${debutLigne} et jamais fermé`);
          const c = texte[i];
          if (c === '"') {
            if (texte[i + 1] === '"') { valeur += '"'; i += 2; continue; }
            i += 1;
            break;
          }
          if (c === '\r') { ligne += 1; if (texte[i + 1] === '\n') { valeur += '\r\n'; i += 2; continue; } } else if (c === '\n') ligne += 1;
          valeur += c;
          i += 1;
        }
        const c = texte[i];
        if (i < n && c !== separateur && c !== '\r' && c !== '\n') {
          throw new ErreurDeLot('fichier-illisible', `ligne ${ligne} : texte après le guillemet fermant d'un champ (guillemet non doublé ?)`);
        }
      } else {
        let j = i;
        while (j < n && texte[j] !== separateur && texte[j] !== '\r' && texte[j] !== '\n') j += 1;
        valeur = texte.slice(i, j);
        i = j;
      }
      cellules.push(valeur);
      if (i >= n) { finEnregistrement = true; i = n + 1; } else if (texte[i] === separateur) i += 1;
      else {
        i += texte[i] === '\r' && texte[i + 1] === '\n' ? 2 : 1;
        ligne += 1;
        finEnregistrement = true;
      }
    }
    // Le texte se termine par une fin de ligne : pas d'enregistrement vide après elle.
    if (surEnregistrement) surEnregistrement({ ligne: debutLigne, cellules });
    else enregistrements.push({ ligne: debutLigne, cellules });
    if (i === n) break;
  }
  return enregistrements;
}
