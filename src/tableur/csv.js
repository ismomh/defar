// Lecteur CSV fait maison (docs/conception-reprise.md, décisions 2 et 18 ; docs/conception-documents.md, décision 16).
//
// Encodage déclaré, jamais deviné : « utf-8 » (marque d'ordre des octets retirée si présente) ou « windows-1252 ».
// Décodage strict : une séquence UTF-8 invalide, ou en windows-1252 l'un des cinq octets que ce jeu ne définit pas
// (0x81, 0x8D, 0x8F, 0x90, 0x9D), rendent le fichier illisible (encodage). Séparateur déclaré (« ; », « , » ou
// tabulation). Guillemets doublés ; un champ entre guillemets peut contenir séparateurs et fins de ligne ; un
// guillemet au milieu d'un champ sans guillemets est un caractère ordinaire (comme commons-csv) ; un caractère
// autre que le séparateur ou une fin de ligne après le guillemet fermant, ou un guillemet jamais fermé, rendent le
// fichier illisible. Fins de ligne CRLF, LF ou CR seul. Une ligne entièrement vide (rien, des blancs, ou des
// séparateurs seuls) est ignorée, comme une rangée vide d'une feuille.
//
// Numéro d'une ligne : celui de la ligne physique du fichier où elle commence (1 pour la première ligne du fichier),
// comme le numéro de rangée d'une feuille. La ligne d'en-tête est la ligne physique `headerRow` ; les lignes qui la
// précèdent sont ignorées. Une ligne de données dont le nombre de cellules diffère de celui de l'en-tête est refusée
// (code de ligne « colonnes »), sans arrêter la lecture.
import { ErreurDeLot, LIGNES_MAX, texteDeCellule, entetesDe, nombreEnTexte } from './commun.js';

export const ENCODAGES_CSV = ['utf-8', 'windows-1252'];
export const SEPARATEURS_CSV = [';', ',', '\t'];
/** Octets que windows-1252 ne définit pas. */
export const OCTETS_NON_DEFINIS_1252 = [0x81, 0x8d, 0x8f, 0x90, 0x9d];

/** Texte décodé d'octets selon l'encodage déclaré ; ErreurDeLot('encodage') sinon. */
export function decoderCsv(octets, encodage = 'utf-8') {
  const o = Buffer.isBuffer(octets) ? octets : Buffer.from(octets ?? []);
  if (encodage === 'windows-1252') {
    const i = o.findIndex((x) => OCTETS_NON_DEFINIS_1252.includes(x));
    if (i >= 0) throw new ErreurDeLot('encodage', `octet 0x${o[i].toString(16).toUpperCase()} non défini en windows-1252 (position ${i + 1}) : le fichier n'est pas dans l'encodage déclaré`);
    return new TextDecoder('windows-1252').decode(o);
  }
  if (encodage !== 'utf-8') throw new ErreurDeLot('fichier-illisible', `encodage non pris en charge : « ${encodage} » (utf-8 ou windows-1252)`);
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(o);
  } catch {
    throw new ErreurDeLot('encodage', 'séquence UTF-8 invalide : le fichier n\'est pas dans l\'encodage déclaré (utf-8)');
  }
}

/** Enregistrements d'un texte CSV : [{ ligne, champs: [texte brut] }], lignes entièrement vides comprises (champs ['']). */
export function enregistrementsCsv(texte, separateur) {
  const enregistrements = [];
  const n = texte.length;
  let i = 0;
  let ligne = 1;
  while (i < n) {
    const debut = ligne;
    const champs = [];
    let champ = '';
    let fini = false;
    while (!fini) {
      if (i < n && texte[i] === '"' && champ === '') {
        // Champ entre guillemets.
        i += 1;
        let ferme = false;
        while (i < n) {
          const c = texte[i];
          if (c === '"') {
            if (texte[i + 1] === '"') { champ += '"'; i += 2; continue; }
            i += 1; ferme = true; break;
          }
          if (c === '\r') { ligne += 1; if (texte[i + 1] === '\n') { champ += '\r\n'; i += 2; continue; } }
          else if (c === '\n') ligne += 1;
          champ += c; i += 1;
        }
        if (!ferme) throw new ErreurDeLot('fichier-illisible', `guillemet ouvert ligne ${debut} jamais fermé`);
        if (i < n && texte[i] !== separateur && texte[i] !== '\r' && texte[i] !== '\n') {
          throw new ErreurDeLot('fichier-illisible', `caractère inattendu après un guillemet fermant, ligne ${ligne}`);
        }
      } else {
        while (i < n && texte[i] !== separateur && texte[i] !== '\r' && texte[i] !== '\n') { champ += texte[i]; i += 1; }
      }
      champs.push(champ);
      champ = '';
      if (i >= n) { fini = true; break; }
      const c = texte[i];
      if (c === separateur) { i += 1; if (i >= n) { champs.push(''); fini = true; } continue; }
      // Fin de ligne.
      if (c === '\r' && texte[i + 1] === '\n') i += 2; else i += 1;
      ligne += 1;
      fini = true;
    }
    enregistrements.push({ ligne: debut, champs });
  }
  return enregistrements;
}

const vide = (e) => e.champs.every((c) => c.trim() === '');

/**
 * Lit un CSV. source : { encoding, separator, headerRow }. Rend { entetes: [{ nom, position }], lignes: [{ numero,
 * cellules: [cellule par position] } | { numero, erreur: 'colonnes', message }] }.
 */
export function lireCsv(octets, { encoding = 'utf-8', separator = ',', headerRow = 1 } = {}, { lignesMax = LIGNES_MAX } = {}) {
  if (!SEPARATEURS_CSV.includes(separator)) throw new ErreurDeLot('fichier-illisible', `séparateur non pris en charge : « ${separator} »`);
  let texte = decoderCsv(octets, encoding);
  if (encoding === 'utf-8' && texte.charCodeAt(0) === 0xfeff) texte = texte.slice(1);
  const enregistrements = enregistrementsCsv(texte, separator);
  const iEntete = enregistrements.findIndex((e) => e.ligne === headerRow);
  if (iEntete < 0 || vide(enregistrements[iEntete])) throw new ErreurDeLot('fichier-illisible', `ligne d'en-tête ${headerRow} introuvable ou vide`);
  const cellulesEntete = enregistrements[iEntete].champs.map(texteDeCellule);
  const entetes = entetesDe(cellulesEntete, nombreEnTexte);
  const largeur = cellulesEntete.length;
  const lignes = [];
  for (const e of enregistrements.slice(iEntete + 1)) {
    if (vide(e)) continue;
    if (lignes.length >= lignesMax) throw new ErreurDeLot('lot-trop-grand', `plus de ${lignesMax} lignes de données : découpez le fichier`);
    if (e.champs.length !== largeur) {
      lignes.push({ numero: e.ligne, erreur: 'colonnes', message: `${e.champs.length} cellule${e.champs.length > 1 ? 's' : ''} au lieu de ${largeur}` });
      continue;
    }
    lignes.push({ numero: e.ligne, cellules: e.champs.map(texteDeCellule) });
  }
  return { entetes, lignes };
}
