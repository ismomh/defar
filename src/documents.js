// Documents d'un enregistrement (docs/conception-documents.md, section 6) : ce que partagent le validateur, la
// résolution et le moteur de référence. Gabarit d'un document (ressource du module), inventaire de ses champs
// (lu par la bibliothèque PDF au travers du pont synchrone, mis en cache par empreinte), libellés des issues
// d'étape, code de vérification.
import { createHash } from 'node:crypto';
import { inventaireGabarit } from './pdf/pont.js';

/** Chemin du gabarit dans le projet : « modules/<module>/templates/<nom>.pdf ». */
export const cheminDuGabarit = (module, template) => `modules/${module}/${template}`;

/**
 * Lignes répétées d'un document déclaré (rows ; docs/conception-rapports.md, décision R7) : un champ du gabarit par
 * rangée et par colonne, « <préfixe>.<rang>.<colonne> », dans l'ordre des rangées. Rend
 * [{ nom, prefixe, rang, colonne, relation, source }].
 */
export function champsDesRangees(document) {
  return Object.entries(document?.rows ?? {}).flatMap(([prefixe, r]) => Array.from({ length: r.count }, (_, i) => i + 1)
    .flatMap((rang) => Object.entries(r.fields ?? {}).map(([colonne, source]) => ({ nom: `${prefixe}.${rang}.${colonne}`, prefixe, rang, colonne, relation: r.relation, source }))));
}

/** Mentions de la source status (décision 7). */
export const MENTION_DEFINITIF = 'Document définitif';
export const MENTION_NON_DEFINITIF = 'Document non définitif';

/**
 * Caractères du français qu'une police des documents doit dessiner (décision 10, « accents compris ») : ASCII
 * imprimable, lettres accentuées minuscules et majuscules, ç, œ, æ, apostrophe typographique, guillemets, euro, espace
 * insécable et espace fine insécable (séparateur des milliers des nombres mis en forme). Le validateur essaie la
 * police du projet sur ce jeu fermé (police-non-embarquable) ; la mention « Document non définitif » y est comprise.
 */
export const CARACTERES_DU_FRANCAIS = `${Array.from({ length: 95 }, (_, i) => String.fromCharCode(0x20 + i)).join('')}`
  + 'àâäéèêëîïôöùûüÿÀÂÄÉÈÊËÎÏÔÖÙÛÜŸçÇœŒæÆ’«»€  ';

/** Issue d'une étape, telle que l'écrit une source step montrée en outcome. */
export const ISSUES = { approved: 'Accord', rejected: 'Refus', skipped: 'Étape passée' };

/** Sortes de champ de gabarit qu'accepte chaque source (section 6, table des sources). */
export const SORTES_TEXTE = new Set(['text']);
export const SORTES_LISTE = new Set(['radio', 'dropdown', 'list']);

const inventaires = new Map();
const MAX_EN_CACHE = 64;

/**
 * Inventaire d'un gabarit (src/pdf/pdf.js, inventaire), par l'empreinte de son contenu : { pages, champs,
 * problemes, actions }. Mis en cache : la validation, la résolution et le moteur le lisent plusieurs fois.
 */
export function inventaireDe(octets, empreinte) {
  const cle = empreinte ?? createHash('sha256').update(octets).digest('hex');
  if (inventaires.has(cle)) return inventaires.get(cle);
  const lu = inventaireGabarit(octets);
  if (inventaires.size >= MAX_EN_CACHE) inventaires.delete(inventaires.keys().next().value);
  inventaires.set(cle, lu);
  return lu;
}

/** Inventaire tel que le modèle résolu l'inscrit : { pages, fields: [{ name, type, page, rect, maxLength?, multiline?, options? }] }. */
export const inventaireResolu = (inventaire) => ({ pages: inventaire.pages, fields: inventaire.champs.map((c) => ({ ...c })) });

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * Code de vérification d'un document figé (section 6) : douze caractères de la base 32 de Crockford, groupés par
 * quatre (« 7KQ2-M9XD-4TRE »), tirés de l'empreinte sha256 de l'identifiant du fichier produit et de l'empreinte
 * de ses valeurs canoniques (le code ne peut pas dépendre des octets du PDF, qui le portent).
 */
export function codeDeVerification(idFichier, empreinteDesValeurs) {
  const h = createHash('sha256').update(`${idFichier}:${empreinteDesValeurs}`).digest();
  let bits = 0n;
  for (let i = 0; i < 8; i += 1) bits = (bits << 8n) | BigInt(h[i]);
  bits >>= 4n; // 60 bits
  let code = '';
  for (let i = 11; i >= 0; i -= 1) code += CROCKFORD[Number((bits >> BigInt(i * 5)) & 31n)];
  return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
}

/** Forme normalisée d'un code saisi (casse, tirets, O → 0, I et L → 1), ou null s'il n'a pas douze caractères. */
export function codeNormalise(saisi) {
  if (typeof saisi !== 'string') return null;
  const brut = saisi.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!/^[0-9A-HJKMNP-TV-Z]{12}$/.test(brut)) return null;
  return `${brut.slice(0, 4)}-${brut.slice(4, 8)}-${brut.slice(8)}`;
}

/** Texte JSON canonique (clés triées) : empreinte des valeurs d'un document. */
export function jsonCanonique(valeur) {
  if (Array.isArray(valeur)) return `[${valeur.map(jsonCanonique).join(',')}]`;
  if (valeur && typeof valeur === 'object') return `{${Object.keys(valeur).sort().map((k) => `${JSON.stringify(k)}:${jsonCanonique(valeur[k])}`).join(',')}}`;
  return JSON.stringify(valeur ?? null);
}
