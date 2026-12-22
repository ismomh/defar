// Écriture d'un tableau exporté (docs/conception-rapports.md, décisions R4 et R5) : classeur xlsx à deux feuilles,
// « Données » et « À propos », ou CSV de la seule feuille « Données ». L'entrée est le tableau canonique
// defar-tableau/1 (src/execution/exports.js, docs/execution.md « Export d'un tableau »), déjà réduit à ce que la
// personne voit. Aucune formule, aucun lien, aucune macro : un texte de l'application reste un texte.
//
// tests/vecteurs/tableau.json fixe les cellules attendues, que spring-react produit aussi (defar.socle.tableur.Classeur).
import { ecrireZip } from './ecrire-zip.js';
import { nombreEnTexte } from './commun.js';
import { lireDate } from '../operateurs.js';

/** Longueur maximale d'un texte de cellule, comptée comme un tableur la compte (unités UTF-16). */
export const TEXTE_MAX = 32767;
const COUPE = '… [coupé]';
const CHIFFRES_MAX = 15;
/** Un tableur compte les jours depuis le 30 décembre 1899, et se trompe avant le 1er mars 1900 : ces dates restent du texte. */
const EPOQUE = lireDate('1899-12-30');
const PREMIER_JOUR_SUR = lireDate('1900-03-01');
const GROUPE_VIDE = 'Non renseigné';
const NOMBRES = new Set(['integer', 'decimal', 'amount']);

const dateEnClair = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Nombre écrit sans séparateur de milliers, avec une virgule décimale. */
export const nombreEnClair = (n) => nombreEnTexte(n).replace('.', ',');

/** Texte au plus long qu'une cellule accepte ; coupé, il le dit. Une paire de substitution n'est jamais séparée. */
export function couper(texte) {
  if (texte.length <= TEXTE_MAX) return texte;
  let fin = TEXTE_MAX - COUPE.length;
  const c = texte.charCodeAt(fin - 1);
  if (c >= 0xd800 && c <= 0xdbff) fin -= 1;
  return texte.slice(0, fin) + COUPE;
}

/**
 * Au-delà de quinze chiffres significatifs, un tableur arrondirait le nombre en silence : il s'écrit en texte. Seuls
 * comptent les chiffres que la colonne montre : les décimales de trop d'un quotient calculé (un taux) ne disent rien.
 */
function tropPrecis(colonne, n) {
  const [entiere, decimales = ''] = nombreEnTexte(n).replace('-', '').split('.');
  return `${entiere}${decimales.slice(0, colonne.scale ?? 0)}`.replace(/^0+|0+$/g, '').length > CHIFFRES_MAX;
}

/** Titre d'une colonne, avec sa devise : « Montant (XOF) ». */
export const titreDeColonne = (c) => (c.currency ? `${c.label} (${c.currency})` : c.label);

const jourSerie = (date) => {
  const jour = lireDate(date);
  return jour === null || jour < PREMIER_JOUR_SUR ? null : jour - EPOQUE;
};
const minutes = (heure) => Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5));

/**
 * Cellule d'une valeur canonique : null (vide), { texte, coupe? } ou { nombre, style }. style : integer, scale:<n>,
 * general, date, datetime, time.
 */
export function celluleDe(colonne, valeur) {
  if (valeur === null || valeur === undefined) return colonne.kind === 'group' ? { texte: GROUPE_VIDE } : null;
  if (NOMBRES.has(colonne.type)) {
    if (tropPrecis(colonne, valeur)) return { texte: nombreEnClair(valeur) };
    return { nombre: valeur, style: colonne.type === 'integer' ? 'integer' : colonne.scale === undefined ? 'general' : `scale:${colonne.scale}` };
  }
  if (colonne.type === 'boolean') return { texte: valeur ? 'Oui' : 'Non' };
  if (colonne.type === 'date') {
    const jour = jourSerie(valeur);
    return jour === null ? { texte: dateEnClair(valeur) } : { nombre: jour, style: 'date' };
  }
  if (colonne.type === 'datetime') {
    const jour = jourSerie(valeur.slice(0, 10));
    const heure = valeur.slice(11, 16);
    return jour === null ? { texte: `${dateEnClair(valeur)} ${heure}` } : { nombre: jour + minutes(heure) / 1440, style: 'datetime' };
  }
  if (colonne.type === 'time') return { nombre: minutes(valeur) / 1440, style: 'time' };
  const texte = couper(valeur);
  return texte === valeur ? { texte } : { texte, coupe: true };
}

// ---------------------------------------------------------------- CSV

/** Une cellule qu'un tableur prendrait pour une formule est préfixée d'une apostrophe ; un nombre signé reste tel quel. */
function neutraliser(t) {
  if (!/^[=+\-@\t\r]/.test(t)) return t;
  if (/^[+-]\d[\d\s.,]*$/.test(t)) return t;
  return `'${t}`;
}

function texteDeCsv(colonne, valeur) {
  if (valeur === null || valeur === undefined) return colonne.kind === 'group' ? GROUPE_VIDE : '';
  if (NOMBRES.has(colonne.type)) return nombreEnClair(valeur);
  if (colonne.type === 'boolean') return valeur ? 'Oui' : 'Non';
  if (colonne.type === 'date') return dateEnClair(valeur);
  if (colonne.type === 'datetime') return `${dateEnClair(valeur)} ${valeur.slice(11, 16)}`;
  return neutraliser(couper(valeur));
}

/** CSV d'un tableau pour un tableur français : point-virgule, marque d'ordre des octets, formules neutralisées. */
export function ecrireCsv(tableau) {
  const cellule = (t) => (/[";\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t);
  const lignes = [
    tableau.columns.map((c) => neutraliser(couper(titreDeColonne(c)))),
    ...tableau.rows.map((r) => tableau.columns.map((c, i) => texteDeCsv(c, r[i]))),
  ];
  return Buffer.from(`\ufeff${lignes.map((l) => l.map(cellule).join(';')).join('\r\n')}\r\n`, 'utf8');
}

// ---------------------------------------------------------------- xlsx

const INTERDITS = '[\\u0000-\\u0008\\u000b-\\u001f\\ufffe\\uffff]';
const LITTERAL = new RegExp(`_(?=x[0-9A-Fa-f]{4}(?:_|${INTERDITS}))`, 'g');
const CARACTERES_INTERDITS = new RegExp(INTERDITS, 'g');
const SUBSTITUT_SEUL = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/**
 * Texte écrit dans le XML d'un classeur : un caractère que XML refuse (et le retour chariot, que XML change) s'écrit
 * _xHHHH_, et un texte qui contient déjà cette écriture garde son souligné sous la forme _x005F_.
 */
export function texteXml(texte) {
  return texte
    .replace(SUBSTITUT_SEUL, '\ufffd')
    .replace(LITTERAL, '_x005F_')
    .replace(CARACTERES_INTERDITS, (c) => `_x${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Nom de colonne d'un tableur : 0 → A, 26 → AA. */
export function lettres(i) {
  let nom = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) nom = String.fromCharCode(65 + ((n - 1) % 26)) + nom;
  return nom;
}

const ENTETE_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PAQUET = 'http://schemas.openxmlformats.org/package/2006';

/** Code de format d'un style de cellule (écrit comme Excel l'attend, quelle que soit la langue du poste). */
function formatDe(style) {
  if (style === 'date') return 'dd/mm/yyyy';
  if (style === 'datetime') return 'dd/mm/yyyy hh:mm';
  if (style === 'time') return 'hh:mm';
  if (style === 'integer') return '0'; // sans séparateur : une année reste lisible
  const decimales = Number(style.slice('scale:'.length));
  return decimales ? `#,##0.${'0'.repeat(decimales)}` : '#,##0';
}

/** Styles du classeur : 0 ordinaire, 1 en-tête (gras), puis un par format de nombre rencontré. */
class Styles {
  formats = new Map();

  indice(style) {
    if (style === 'general') return 0;
    if (!this.formats.has(style)) this.formats.set(style, this.formats.size + 2);
    return this.formats.get(style);
  }

  xml() {
    const styles = [...this.formats.keys()];
    const numFmts = styles.map((s, i) => `<numFmt numFmtId="${164 + i}" formatCode="${formatDe(s)}"/>`).join('');
    const xfs = styles.map((_, i) => `<xf numFmtId="${164 + i}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('');
    return `${ENTETE_XML}<styleSheet xmlns="${MAIN}">`
      + (styles.length ? `<numFmts count="${styles.length}">${numFmts}</numFmts>` : '')
      + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>'
      + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
      + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + `<cellXfs count="${styles.length + 2}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>${xfs}</cellXfs>`
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }
}

const celluleTexte = (ref, texte, style = 0) => `<c r="${ref}"${style ? ` s="${style}"` : ''} t="inlineStr"><is><t xml:space="preserve">${texteXml(texte)}</t></is></c>`;

/** Largeur d'une colonne d'après son type et son titre (le contenu n'est pas mesuré). */
function largeur(colonne) {
  const parType = { date: 12, datetime: 17, time: 9, boolean: 9, integer: 12, decimal: 14, amount: 16 }[colonne.type] ?? 28;
  return Math.min(Math.max(parType, titreDeColonne(colonne).length + 4), 60);
}

/**
 * Classeur xlsx d'un tableau. apropos : lignes [libellé, texte] de la feuille « À propos », ou fonction du nombre de
 * cellules coupées qui les rend.
 */
export function ecrireXlsx(tableau, apropos) {
  const { columns, rows } = tableau;
  const styles = new Styles();
  const noms = columns.map((_, i) => lettres(i));
  let coupees = 0;
  const lignes = rows.map((r, k) => {
    const cellules = columns.map((c, i) => {
      const cellule = celluleDe(c, r[i]);
      if (cellule === null) return '';
      const ref = `${noms[i]}${k + 2}`;
      if (cellule.coupe) coupees += 1;
      if (cellule.texte !== undefined) return celluleTexte(ref, cellule.texte);
      const s = styles.indice(cellule.style);
      return `<c r="${ref}"${s ? ` s="${s}"` : ''}><v>${nombreEnTexte(cellule.nombre)}</v></c>`;
    }).join('');
    return `<row r="${k + 2}">${cellules}</row>`;
  });
  const derniere = noms[noms.length - 1];
  const zone = `A1:${derniere}${rows.length + 1}`;
  const donnees = `${ENTETE_XML}<worksheet xmlns="${MAIN}"><dimension ref="${zone}"/>`
    + '<sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>'
    + `<cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${largeur(c)}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData><row r="1">${columns.map((c, i) => celluleTexte(`${noms[i]}1`, couper(titreDeColonne(c)), 1)).join('')}</row>${lignes.join('')}</sheetData>`
    + `<autoFilter ref="${zone}"/></worksheet>`;
  const details = typeof apropos === 'function' ? apropos(coupees) : apropos;
  const aPropos = `${ENTETE_XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"/></sheetViews>`
    + '<cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="2" width="90" customWidth="1"/></cols>'
    + `<sheetData>${details.map(([libelle, texte], k) => `<row r="${k + 1}">${celluleTexte(`A${k + 1}`, libelle, 1)}${celluleTexte(`B${k + 1}`, couper(texte))}</row>`).join('')}</sheetData></worksheet>`;
  return ecrireZip([
    ['[Content_Types].xml', `${ENTETE_XML}<Types xmlns="${PAQUET}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + [1, 2].map((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', `${ENTETE_XML}<Relationships xmlns="${PAQUET}/relationships"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${ENTETE_XML}<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><sheets><sheet name="Données" sheetId="1" r:id="rId1"/><sheet name="À propos" sheetId="2" r:id="rId2"/></sheets>`
      + `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Données'!$A$1:$${derniere}$${rows.length + 1}</definedName></definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${ENTETE_XML}<Relationships xmlns="${PAQUET}/relationships">${[1, 2].map((n) => `<Relationship Id="rId${n}" Type="${RELS}/worksheet" Target="worksheets/sheet${n}.xml"/>`).join('')}<Relationship Id="rId3" Type="${RELS}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styles.xml()],
    ['xl/worksheets/sheet1.xml', donnees],
    ['xl/worksheets/sheet2.xml', aPropos],
  ]);
}
