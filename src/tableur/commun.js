// Règles communes des lecteurs de fichiers à reprendre (docs/conception-reprise.md, sections 6 et décision 18).
//
// Une cellule lue est l'une des valeurs suivantes, la même dans les deux lecteurs et dans tests/vecteurs/import.json :
//   null                  cellule vide (ou texte réduit à des blancs)
//   "texte"               texte, en forme NFC, blancs de début et de fin retirés
//   12.5                  nombre (xlsx seulement), lu brut
//   true / false          booléen (xlsx seulement)
//   { "erreur": "#N/A" }  cellule en erreur (xlsx seulement)
//   { "formule": "sans-valeur" }  formule sans valeur en cache (xlsx seulement), refusée à la conversion

/** Erreur de lot : aucune ligne n'est jugée. code ∈ fichier-illisible, encodage, feuille-absente, colonne-absente,
 * colonne-en-double, lot-trop-grand, decompression. */
export class ErreurDeLot extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Nombre de lignes de données au plus dans un lot (décision 10). */
export const LIGNES_MAX = 10000;

/** Texte d'une cellule : NFC, blancs de début et de fin retirés ; vide → null. */
export function texteDeCellule(texte) {
  if (texte === null || texte === undefined) return null;
  const t = String(texte).normalize('NFC').trim();
  return t === '' ? null : t;
}

/**
 * En-têtes d'une ligne d'en-tête (liste de cellules par position) : rend [{ nom, position }] des en-têtes non vides ;
 * deux en-têtes identiques → colonne-en-double.
 */
export function entetesDe(cellules, ecrireNombre) {
  const entetes = [];
  const vus = new Set();
  cellules.forEach((c, position) => {
    let nom = c;
    if (typeof c === 'number') nom = ecrireNombre(c);
    else if (typeof c === 'boolean') nom = c ? 'TRUE' : 'FALSE';
    else if (c && typeof c === 'object') nom = c.erreur ?? null;
    nom = texteDeCellule(nom);
    if (nom === null) return;
    if (vus.has(nom)) throw new ErreurDeLot('colonne-en-double', `la colonne « ${nom} » figure deux fois dans l'en-tête`);
    vus.add(nom);
    entetes.push({ nom, position });
  });
  return entetes;
}

/**
 * Colonnes déclarées face aux en-têtes lus : une colonne déclarée absente rend le fichier illisible
 * (colonne-absente) ; rend la liste des en-têtes non déclarés, dans l'ordre du fichier (ignorés, nommés au compte rendu).
 */
export function confronterColonnes(entetes, declarees) {
  const lus = new Set(entetes.map((e) => e.nom));
  const absentes = declarees.filter((d) => !lus.has(d));
  if (absentes.length) {
    throw new ErreurDeLot('colonne-absente', `colonne${absentes.length > 1 ? 's' : ''} absente${absentes.length > 1 ? 's' : ''} de l'en-tête : ${absentes.map((a) => `« ${a} »`).join(', ')}`);
  }
  const declareesSet = new Set(declarees);
  return entetes.map((e) => e.nom).filter((n) => !declareesSet.has(n));
}

/**
 * Nombre écrit en texte, sans exposant ni séparateur de milliers, point décimal : 1e21 → « 1000000000000000000000 »,
 * 1.5e-7 → « 0.00000015 ». C'est l'écriture la plus courte qui relit le même nombre (celle de JavaScript et de Java),
 * développée.
 */
export function nombreEnTexte(n) {
  if (!Number.isFinite(n)) return String(n);
  if (Object.is(n, -0)) return '0';
  const brut = String(n);
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(brut);
  if (!m) return brut;
  const [, signe, tete, queue = '', exposant] = m;
  const chiffres = tete + queue;
  const e = Number(exposant);
  const virgule = 1 + e; // position de la virgule dans « chiffres »
  if (virgule <= 0) return `${signe}0.${'0'.repeat(-virgule)}${chiffres}`;
  if (virgule >= chiffres.length) return `${signe}${chiffres}${'0'.repeat(virgule - chiffres.length)}`;
  return `${signe}${chiffres.slice(0, virgule)}.${chiffres.slice(virgule)}`;
}
