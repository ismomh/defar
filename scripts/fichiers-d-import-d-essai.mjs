#!/usr/bin/env node
// Fichiers d'import fictifs (docs/conception-reprise.md, sections 12 et 17) : CSV et classeurs xlsx des vecteurs de
// lecture (tests/vecteurs/import.json), produits ici de façon déterministe et versés dans tests/vecteurs/fichiers/, et
// fichiers d'import d'essai du projet d'épreuve, versés dans examples/epreuve-reprise/modules/fournitures/imports/.
// Rien de réel n'y entre : codes, libellés, matricules et montants sont inventés.
//
// L'écrivain xlsx est minimal et sert l'outillage de test seulement (l'export Excel du chantier 2 aura le sien) : il
// écrit les parties d'un classeur à la main (chaînes partagées, chaînes en ligne, résultats de formules, booléens,
// erreurs, fusions, feuilles et rangées masquées, système de dates 1904) et les range dans une archive ZIP, stockée ou
// compressée par deflate, dont il peut fausser la taille annoncée (archives piégées des tests de robustesse).
//
//   node scripts/fichiers-d-import-d-essai.mjs [--verifier]
//   node scripts/fichiers-d-import-d-essai.mjs --banc <dossier temporaire> [nombre de demandes]
//
// --verifier : ne réécrit rien, échoue si un fichier versé diffère de ce que le script produit.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { crc32 } from '../src/tableur/zip.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---- Archive ZIP

/**
 * Archive ZIP d'entrées [{ nom, octets, methode? (8 par défaut, 0 : stockée), niveau? (de deflate, 9 par défaut),
 * tailleAnnoncee?, crc? }] : tailleAnnoncee et crc faussent ce que l'archive annonce (tests de robustesse). Date fixe :
 * le résultat est déterministe.
 */
export function ecrireArchive(entrees) {
  const locaux = [];
  const centraux = [];
  let decalage = 0;
  for (const e of entrees) {
    const nom = Buffer.from(e.nom, 'utf8');
    const methode = e.methode ?? 8;
    const donnees = methode === 8 ? deflateRawSync(e.octets, { level: e.niveau ?? 9 }) : e.octets;
    const crc = e.crc ?? crc32(e.octets);
    const taille = e.tailleAnnoncee ?? e.octets.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6); // noms en UTF-8
    local.writeUInt16LE(methode, 8);
    local.writeUInt16LE(0, 10); // heure 00:00
    local.writeUInt16LE(0x5a21, 12); // 1er janvier 2025
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(donnees.length, 18);
    local.writeUInt32LE(taille, 22);
    local.writeUInt16LE(nom.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(methode, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x5a21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(donnees.length, 20);
    central.writeUInt32LE(taille, 24);
    central.writeUInt16LE(nom.length, 28);
    central.writeUInt32LE(decalage, 42);
    locaux.push(local, nom, donnees);
    centraux.push(central, nom);
    decalage += local.length + nom.length + donnees.length;
  }
  const repertoire = Buffer.concat(centraux);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entrees.length, 8);
  fin.writeUInt16LE(entrees.length, 10);
  fin.writeUInt32LE(repertoire.length, 12);
  fin.writeUInt32LE(decalage, 16);
  return Buffer.concat([...locaux, repertoire, fin]);
}

// ---- Classeur xlsx

const echapperXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lettres = (n) => {
  let s = '';
  for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
  return s;
};
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const texteXml = (s) => {
  const t = echapperXml(s);
  return /^\s|\s$|\n/.test(s) ? `<t xml:space="preserve">${t}</t>` : `<t>${t}</t>`;
};

/**
 * Parties d'un classeur. `feuilles` : [{ nom, masquee?, rangees: [{ ligne?, masquee?, cellules: [cellule|null] }],
 * fusions?: ['A2:A3'] }]. Une cellule :
 *   'texte'                            chaîne partagée (t="s")
 *   { enLigne: 'texte' }               chaîne en ligne (t="inlineStr")
 *   12.5                               nombre
 *   { nombre, date: true }             nombre au format de date (style 1, jj/mm/aaaa)
 *   { nombre, f }                      formule et sa valeur en cache
 *   { texte, f }                       formule à résultat texte (t="str") et sa valeur en cache
 *   true, false                        booléen (t="b")
 *   { erreur: '#N/A' }                 erreur (t="e")
 *   { f }                              formule sans valeur en cache
 *   { xml: '<c …/>' }                  cellule écrite telle quelle (la référence r est à la charge de l'appelant)
 * Options : date1904, partagees (false : toutes les chaînes en ligne), xmlFeuille (fonction qui retouche le XML d'une
 * feuille, pour les fichiers malformés). Rend [{ nom, octets }] à passer à ecrireArchive.
 */
export function partiesDuClasseur(feuilles, { date1904 = false, partagees = true, xmlFeuille = (x) => x } = {}) {
  const chaines = [];
  const indice = new Map();
  const partagee = (s) => {
    if (!indice.has(s)) { indice.set(s, chaines.length); chaines.push(s); }
    return indice.get(s);
  };
  const xmlCellule = (c, ref) => {
    if (c === null || c === undefined) return '';
    if (typeof c === 'string') return partagees ? `<c r="${ref}" t="s"><v>${partagee(c)}</v></c>` : `<c r="${ref}" t="inlineStr"><is>${texteXml(c)}</is></c>`;
    if (typeof c === 'number') return `<c r="${ref}"><v>${c}</v></c>`;
    if (typeof c === 'boolean') return `<c r="${ref}" t="b"><v>${c ? 1 : 0}</v></c>`;
    if (c.xml !== undefined) return c.xml;
    if (c.enLigne !== undefined) return `<c r="${ref}" t="inlineStr"><is>${texteXml(c.enLigne)}</is></c>`;
    if (c.erreur !== undefined) return `<c r="${ref}" t="e"><v>${echapperXml(c.erreur)}</v></c>`;
    if (c.texte !== undefined) return `<c r="${ref}" t="str"><f>${echapperXml(c.f)}</f><v>${echapperXml(c.texte)}</v></c>`;
    if (c.nombre !== undefined) return `<c r="${ref}"${c.date ? ' s="1"' : ''}>${c.f ? `<f>${echapperXml(c.f)}</f>` : ''}<v>${c.nombre}</v></c>`;
    if (c.f !== undefined) return `<c r="${ref}"><f>${echapperXml(c.f)}</f></c>`;
    throw new TypeError(`cellule inconnue : ${JSON.stringify(c)}`);
  };
  const parties = [];
  feuilles.forEach((f, k) => {
    let precedente = 0;
    const rangees = f.rangees.map((r) => {
      const ligne = r.ligne ?? precedente + 1;
      precedente = ligne;
      const cellules = r.cellules.map((c, i) => xmlCellule(c, `${lettres(i + 1)}${ligne}`)).join('');
      return `<row r="${ligne}"${r.masquee ? ' hidden="1"' : ''}>${cellules}</row>`;
    }).join('');
    const fusions = f.fusions?.length ? `<mergeCells count="${f.fusions.length}">${f.fusions.map((x) => `<mergeCell ref="${x}"/>`).join('')}</mergeCells>` : '';
    const xml = `${XML}<worksheet xmlns="${NS}" xmlns:r="${NS_R}"><sheetData>${rangees}</sheetData>${fusions}</worksheet>`;
    parties.push({ nom: `xl/worksheets/sheet${k + 1}.xml`, octets: Buffer.from(xmlFeuille(xml, f.nom), 'utf8') });
  });
  const sst = `${XML}<sst xmlns="${NS}" count="${chaines.length}" uniqueCount="${chaines.length}">${chaines.map((s) => `<si>${texteXml(s)}</si>`).join('')}</sst>`;
  const classeur = `${XML}<workbook xmlns="${NS}" xmlns:r="${NS_R}"><workbookPr${date1904 ? ' date1904="1"' : ''}/><sheets>${
    feuilles.map((f, k) => `<sheet name="${echapperXml(f.nom)}" sheetId="${k + 1}"${f.masquee ? ' state="hidden"' : ''} r:id="rId${k + 1}"/>`).join('')}</sheets></workbook>`;
  const relsClasseur = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${
    feuilles.map((_, k) => `<Relationship Id="rId${k + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${k + 1}.xml"/>`).join('')
  }<Relationship Id="rId${feuilles.length + 1}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId${feuilles.length + 2}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`;
  const styles = `${XML}<styleSheet xmlns="${NS}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>`;
  const types = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${
    feuilles.map((_, k) => `<Override PartName="/xl/worksheets/sheet${k + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
  }<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  const relsRacine = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  return [
    { nom: '[Content_Types].xml', octets: Buffer.from(types, 'utf8') },
    { nom: '_rels/.rels', octets: Buffer.from(relsRacine, 'utf8') },
    { nom: 'xl/workbook.xml', octets: Buffer.from(classeur, 'utf8') },
    { nom: 'xl/_rels/workbook.xml.rels', octets: Buffer.from(relsClasseur, 'utf8') },
    { nom: 'xl/sharedStrings.xml', octets: Buffer.from(sst, 'utf8') },
    { nom: 'xl/styles.xml', octets: Buffer.from(styles, 'utf8') },
    ...parties,
  ];
}

/** Classeur xlsx (octets) : partiesDuClasseur puis ecrireArchive. */
export const ecrireClasseur = (feuilles, options = {}) => ecrireArchive(partiesDuClasseur(feuilles, options));

// ---- Fichiers des vecteurs (tous fictifs)

const utf8 = (lignes, fin = '\n') => Buffer.from(lignes.join(fin) + fin, 'utf8');

/** Contenu des fichiers de tests/vecteurs/fichiers/, par nom. */
export const FICHIERS_DES_VECTEURS = {
  // UTF-8 sans marque, « ; », LF ; un caractère hors Latin-1 (Ğ), une colonne non déclarée.
  'import-utf8.csv': () => utf8([
    'Code;Libellé;Montant;Date du besoin;Urgent;Statut;Observations',
    'FOU-01;Ramette de papier œuvre;1 250,50;03/02/2027;Oui;Validée;rien',
    'FOU-02;Stylos « bille » Ğ;12,00;28/02/2027;Non;En attente;',
    '  FOU-03 ;  Agrafes  ;0,30000000000000004;29/02/2028;Oui;Refusée;à revoir',
  ]),
  // Marque d'ordre des octets UTF-8, « , », CRLF, guillemets doublés, retour à la ligne dans un champ.
  'import-utf8-bom.csv': () => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), utf8([
    'Code,Libellé,Note',
    'CAT-A,"Papeterie, fournitures","Dite ""courante"""',
    'CAT-B,"Mobilier',
    'de bureau",Sur deux lignes',
    'CAT-C,Informatique,',
  ], '\r\n')]),
  // Windows-1252, tabulation : « é », « € », « œ » codés sur un octet.
  'import-windows-1252.csv': () => encoder1252([
    'Code\tLibellé\tPrix',
    'CAT-E\tÉcritoire légère\t3,50 €',
    'CAT-O\tŒillets et agrafes\t1,20 €',
  ].join('\r\n') + '\r\n'),
  // Séquence UTF-8 invalide (0xE9 seul : un « é » en Windows-1252 dans un fichier déclaré UTF-8).
  'import-utf8-invalide.csv': () => Buffer.concat([Buffer.from('Code;Libellé\nCAT-1;Caf', 'utf8'), Buffer.from([0xe9]), Buffer.from('\n', 'utf8')]),
  // Octet 0x81, non défini en Windows-1252.
  'import-1252-octet-non-defini.csv': () => Buffer.concat([encoder1252('Code;Libellé\nCAT-1;Caf'), Buffer.from([0x81]), encoder1252('\n')]),
  // UTF-16LE avec sa marque : « texte Unicode » d'un tableur.
  'import-utf16.csv': () => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Code;Libellé\r\nCAT-1;Café\r\n', 'utf16le')]),
  // Ligne vide, ligne de séparateurs seuls, ligne de blancs, nombre de cellules différent, conversions refusées.
  'import-lignes.csv': () => utf8([
    'Code;Quantité;Date;Catégorie',
    'L-01;3;2027-01-15;PAP',
    '',
    ';;;',
    '   ;  ; ;',
    'L-02;4;2027-01-16',
    'L-03;quatre;2027-02-30;INCONNUE',
    'L-04;1 000;2027-01-17;Papeterie',
    'L-05;-2;2027-01-18;PAP;en trop',
  ]),
  // En-tête à la ligne 3 (deux lignes de titre), champ sur deux lignes : les numéros sont ceux des lignes physiques.
  'import-en-tete-decale.csv': () => utf8([
    'Export de l\'ancien registre (fictif)',
    'Édité le 02/01/2027',
    'Code;Libellé',
    'R-01;"Première ligne',
    'suite du libellé"',
    'R-02;Seconde',
  ]),
  'import-colonne-en-double.csv': () => utf8(['Code;Libellé; Code ', 'X-1;Un;X-1']),
  'import-guillemet-ouvert.csv': () => utf8(['Code;Libellé', 'X-1;"jamais fermé', 'X-2;Deux']),
  'import-texte-apres-guillemet.csv': () => utf8(['Code;Libellé', 'X-1;"fermé" puis du texte']),
  // Fins de ligne par CR seul (ancien format) : admises, comme commons-csv.
  'import-cr.csv': () => Buffer.from('Code;Libellé\rCR-1;Un\rCR-2;Deux\r', 'utf8'),
  // Formats : dates, date et heure dans le fuseau de l'application, heures, entiers et décimaux, booléens, énumération
  // par code et par libellé, clés canoniques.
  'import-formats.csv': () => utf8([
    'Iso;Jour;Tirets;Points;Américain;Instant;Heure;Entier;Décimal;Booléen;Catégorie;Responsable;Jour clé;Articles',
    '2027-03-01;01/03/2027;01-03-2027;01.03.2027;03/01/2027;01/03/2027 09:30;08:05;1.234.567;1.234,5;O;PAP;007;01/03/2027;A-1, A-2 ,A-1',
    '2027-12-31;31/12/2027;31-12-2027;31.12.2027;12/31/2027;28/03/2027 02:30:15;23:59:59;-12;-0,25;N;Mobilier de bureau;42;31/12/2027;',
    '2027-1-31;1/3/2027;01/03/2027;01-03-2027;13/01/2027;01/03/2027T09:30;24:00;12,5;1e3;oui;Mobilier;4.2;2027-12-31;A-3',
  ]),
  // Lot de 10 001 lignes de données : une de trop.
  'import-trop-de-lignes.csv': () => utf8(['N', ...Array.from({ length: 10001 }, (_, i) => String(i + 1))]),
  // Classeur : chaînes partagées et en ligne, résultat texte d'une formule (échappements _x000D_ et _x005F_ décodés),
  // formule et valeur en cache, flottant non arrondi, booléen, erreur, formule sans valeur en cache, dates (système
  // 1900), date et heure, heure, cellule fusionnée, rangée masquée, nombres lus en texte (exposant compris), clé date
  // d'une relation lue d'un numéro de série, échappement _x000D_, feuille masquée.
  'import-types.xlsx': () => ecrireClasseur([
    {
      nom: 'Demandes',
      rangees: [
        { cellules: ['N° registre', 'Libellé', 'Montant', 'Date du besoin', 'Créée le', 'Heure', 'Urgent', 'Catégorie', 'Matricule', 'Observations', 'Jour clé', 'Formule'] },
        { cellules: [{ nombre: 1001 }, 'Ramette œuvre', { nombre: 0.30000000000000004, f: '0.1+0.2' }, { nombre: 46419, date: true }, 46419.375, 0.5, true, 'PAP', 'A001', 'interne', { nombre: 46447, date: true }, { texte: 'a_x000D_b', f: '"a"&CHAR(13)&"b"' }] },
        { cellules: [{ nombre: 1002 }, { enLigne: 'Stylos _x000D_ bille' }, 1250.5, { nombre: 61, date: true }, { nombre: 46419.99999999, date: true }, '08:15', 'Oui', { texte: 'MOB', f: '"MO"&"B"' }, 1e21, null, '2027-03-01', { texte: '_x005F_x0041_', f: '"_x0041_"' }] },
        { masquee: true, cellules: [{ nombre: 1003 }, 'Agrafes', { erreur: '#N/A' }, { nombre: 60, date: true }, -1, 1.5, 1, 'Inconnue', true, null, { nombre: 60, date: true }, null] },
        { cellules: [{ nombre: 1004 }, '  Classeurs  ', { f: 'C2*2' }, { nombre: 46419.5, date: true }, 'pas une date', 0.999999, 'Peut-être', 'Papeterie', 12.5, null, 46447.5, null] },
        { cellules: [{ nombre: 1005 }, 'Fusionnée', 10, 'Valeur cachée', null, 0, false, 'Papeterie', 1.5e-7, null, null, 1e21] },
        { cellules: [{ nombre: 1006 }, 'Sous la fusion', 20, null, null, null, null, null, null, null, null, null] },
      ],
      fusions: ['C6:D6', 'B6:B7'],
    },
    { nom: 'Lignes', masquee: true, rangees: [{ cellules: ['N° registre', 'Article', 'Quantité'] }, { cellules: [1001, 'Ramette', 5] }, { cellules: [1001, 'Agrafes', 2] }, { cellules: [1002, 'Stylo', 10] }] },
  ]),
  // Textes et bornes : en-tête en forme décomposée (« e » et U+0301), blancs Unicode retirés en début et en fin de
  // cellule (U+00A0, U+202F, U+FEFF, tabulation) mais gardés au milieu, ligne faite d'espaces insécables seules
  // (ignorée), milliers U+202F et U+00A0 (une espace ASCII n'en tient pas lieu), bornes des entiers sûrs (2^53 − 1
  // admis, 2^53 refusé), heure qui existe deux fois au recul d'automne (premier décalage, celui de l'heure d'été).
  'import-textes.csv': () => utf8([
    'Code;Libelle\u0301;Montant;Quantité;Entier;Instant',
    '\u00a0T-1\u00a0;\u202fCafe\u0301 au\u00a0lait\ufeff;1\u202f250,50;1\u00a0000;9007199254740991;31/10/2027 02:30',
    '\ufeffT-2\t;\tZ\ufeffwj\t;\u00a00,5\u00a0;\u202f12\u202f;-9007199254740991;31/10/2027 03:30',
    '\u00a0;\u00a0;\u00a0;\u00a0;\u00a0;\u00a0',
    'T-3;x;1 250,50;1000;9007199254740992;31/10/2027 02:30',
  ]),
  // Les mêmes textes et bornes dans un classeur : chaînes partagées et en ligne, nombres bruts (2^53 − 1 et 2^53),
  // numéro de série de l'heure qui existe deux fois.
  'import-textes.xlsx': () => ecrireClasseur([
    {
      nom: 'Textes',
      rangees: [
        { cellules: ['Code', 'Libelle\u0301', 'Montant', 'Quantité', 'Entier', 'Instant'] },
        { cellules: ['\u00a0T-1\u00a0', { enLigne: '\u202fCafe\u0301 au\u00a0lait\ufeff' }, '1\u202f250,50', '1\u00a0000', 9007199254740991, { nombre: 46691 + 2.5 / 24, date: true }] },
        { cellules: ['\ufeffT-2\t', { enLigne: '\tZ\ufeffwj\t' }, 0.5, 12, -9007199254740991, { nombre: 46691 + 3.5 / 24, date: true }] },
        { cellules: ['\u00a0', '\u00a0', '\u00a0', '\u00a0', '\u00a0', '\u00a0'] },
        { cellules: ['T-3', 'x', '1 250,50', 1000, 9007199254740992, '31/10/2027 02:30'] },
      ],
    },
  ]),
  // Classeur en système de dates 1904 (ancien tableur) : le numéro 0 est le 1er janvier 1904.
  'import-1904.xlsx': () => ecrireClasseur([
    { nom: 'Feuil1', rangees: [{ cellules: ['Date', 'Instant'] }, { cellules: [{ nombre: 0, date: true }, 0.25] }, { cellules: [{ nombre: 44957, date: true }, 44957.75] }] },
  ], { date1904: true }),
  // Classeur aux chaînes toutes en ligne, en-tête en ligne 2, rangées sans numéro explicite.
  'import-en-ligne.xlsx': () => ecrireClasseur([
    { nom: 'Export', rangees: [{ cellules: ['Titre de l\'export'] }, { cellules: ['Code', 'Libellé', null, 'Note'] }, { cellules: ['E-1', 'Un', 'sous un en-tête vide', 'ignorée'] }, { cellules: [null, '   '] }, { ligne: 6, cellules: ['E-2', { enLigne: '  Deux  ' }] }] },
  ], { partagees: false }),
  // Caractère nul écrit « _x0000_ » (échappement OOXML, décodé en U+0000) : aucune base ne le range dans un texte ;
  // la cellule est refusée (conversion), en chaîne partagée comme en ligne, seule ou entourée, dans un texte comme dans
  // une énumération ; un en-tête qui en contient rend le fichier illisible (encodage), feuille « En-tête ».
  'import-caractere-nul.xlsx': () => ecrireClasseur([
    {
      nom: 'Valeurs',
      rangees: [
        { cellules: ['Code', 'Libellé', 'Catégorie'] },
        { cellules: ['N-1', '_x0000_', 'PAP'] },
        { cellules: ['N-2', { enLigne: 'a_x0000_b' }, 'PAP'] },
        { cellules: ['N-3', 'Sans nul', '_x0000_PAP'] },
        { cellules: ['N-4', 'Sans nul', 'MOB'] },
      ],
    },
    { nom: 'En-tête', rangees: [{ cellules: ['Code', 'Note_x0000_'] }, { cellules: ['N-1', 'x'] }] },
  ]),
  // Archive piégée : une feuille qui se décompresse en plus de 100 Mio (taille annoncée exacte).
  'import-bombe.xlsx': () => {
    const parties = partiesDuClasseur([{ nom: 'Feuil1', rangees: [{ cellules: ['Code'] }] }]);
    const feuille = parties.find((p) => p.nom === 'xl/worksheets/sheet1.xml');
    const texte = feuille.octets.toString('utf8');
    const ouverture = texte.indexOf('<sheetData>');
    feuille.octets = Buffer.concat([Buffer.from(texte.slice(0, ouverture), 'utf8'), Buffer.alloc(101 * 1024 * 1024, 0x20), Buffer.from(texte.slice(ouverture), 'utf8')]);
    return ecrireArchive(parties);
  },
  // Déclaration de type de document dans une feuille : refusée (entités en chaîne, entités externes).
  'import-doctype.xlsx': () => ecrireClasseur([{ nom: 'Feuil1', rangees: [{ cellules: ['Code'] }, { cellules: ['A'] }] }], {
    xmlFeuille: (xml) => xml.replace('<worksheet', '<!DOCTYPE worksheet [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><worksheet'),
  }),
  // Archive ZIP qui n'est pas un classeur.
  'import-pas-un-classeur.xlsx': () => ecrireArchive([{ nom: 'lisez-moi.txt', octets: Buffer.from('Ceci n\'est pas un classeur (fictif).\n', 'utf8') }]),
};

// ---- Fichiers d'import d'essai du projet d'épreuve examples/epreuve-reprise (tous fictifs)

export const EN_TETE_DEMANDES = ['N° registre', 'Référence', 'Objet', 'Date de la demande', 'Date du besoin', 'Demandeur (matricule)', 'Catégorie', 'Montant estimé', 'Urgent', 'Statut', 'Motif du refus', 'Observations'];
export const EN_TETE_LIGNES = ['N° registre', 'Article', 'Quantité'];
export const demandesDeBase = () => [
  ['R-101', 'DF-2026-0041', 'Cartouches d\'encre', '12/03/2026', '30/03/2026', 'N003', 'BUR', 1250.5, 'Non', 'Validée', null, 'livrée en partie'],
  ['R-102', 'DF-2026-0042', 'Écran 24 pouces', '15/04/2026', '30/05/2026', 'S002', 'INF', 189.9, 'Oui', 'Refusée', 'Budget épuisé', null],
  ['R-103', null, 'Classeurs à levier', '20/12/2026', '15/02/2027', 'N003', 'BUR', 45, 'Non', 'En attente', null, null],
  ['R-104', 'DF-2027-0007', 'Clavier sans fil', '02/01/2027', '20/01/2027', 'S002', 'INF', 35, 'Non', 'Validée', null, null],
];
export const lignesDeBase = () => [['R-101', 'Cartouche noire', 4], ['R-101', 'Cartouche couleur', 2], ['R-102', 'Écran 24 pouces', 1], ['R-103', 'Classeur A4', 20]];
export const classeurDesDemandes = (demandes, lignes) => ecrireClasseur([
  { nom: 'Demandes', rangees: [{ cellules: EN_TETE_DEMANDES }, ...demandes.map((d) => ({ cellules: d }))] },
  { nom: 'Lignes', rangees: [{ cellules: EN_TETE_LIGNES }, ...lignes.map((l) => ({ cellules: l }))] },
]);

/** Contenu des fichiers de examples/epreuve-reprise/modules/fournitures/imports/, par nom. */
export const FICHIERS_DE_L_EPREUVE = {
  // Windows-1252, « ; », CRLF : une catégorie déjà au jeu d'essai (inchangée), deux nouvelles, une colonne ignorée.
  'categories.csv': () => encoder1252([
    'Code;Libellé;Ancienne note',
    'BUR;Bureautique;reprise telle quelle',
    'MOB;Mobilier;',
    'PAP;Papeterie et écriture;œuvre courante',
  ].join('\r\n') + '\r\n'),
  // Une antenne rattachée à un site décrit plus bas dans le fichier.
  'structures.xlsx': () => ecrireClasseur([{ nom: 'Structures', rangees: [
    { cellules: ['Code', 'Libellé', 'Niveau', 'Rattachée à'] },
    { cellules: ['ANT-O1', 'Antenne du site Ouest', 'Antenne', 'SITE-OUEST'] },
    { cellules: ['SITE-OUEST', 'Site Ouest', 'Site', 'DG'] },
    { cellules: ['ANT-N1', 'Antenne du site Nord', 'Antenne', 'SITE-NORD'] },
  ] }]),
  // Deux agents rattachés aux structures du fichier précédent.
  'agents.xlsx': () => ecrireClasseur([{ nom: 'Agents', rangees: [
    { cellules: ['Matricule', 'Nom', 'Courriel', 'Structure'] },
    { cellules: ['O001', 'Olivier Exemple', 'olivier.exemple@exemple.org', 'ANT-O1'] },
    { cellules: ['N010', 'Nadia Exemple', 'nadia.exemple@exemple.org', 'ANT-N1'] },
  ] }]),
  // Quatre demandes de l'ancien registre et leurs lignes.
  'demandes-essai.xlsx': () => classeurDesDemandes(demandesDeBase(), lignesDeBase()),
  // Le même registre corrigé : R-102 et R-104 modifiées, R-105 ajoutée.
  'demandes-corrige.xlsx': () => {
    const demandes = demandesDeBase();
    demandes[1][2] = 'Écran 27 pouces';
    demandes[3][7] = 40;
    demandes.push(['R-105', null, 'Agrafeuse', '03/01/2027', '29/01/2027', 'N003', 'BUR', 12, 'Non', 'Refusée', 'Déjà en stock', null]);
    return classeurDesDemandes(demandes, [...lignesDeBase(), ['R-105', 'Agrafeuse', 1]]);
  },
  // Un refus de chaque sorte.
  'demandes-erreurs.xlsx': () => classeurDesDemandes([
    ['R-201', null, 'Catégorie inconnue', '10/12/2026', '10/02/2027', 'N003', 'XYZ', 10, 'Non', 'Validée', null, null],
    ['R-202', null, 'Doublon (premier)', '10/12/2026', '10/02/2027', 'N003', 'BUR', 10, 'Non', 'Validée', null, null],
    ['R-202', null, 'Doublon (second)', '11/12/2026', '10/02/2027', 'N003', 'BUR', 10, 'Non', 'Validée', null, null],
    ['R-203', null, 'Date impossible', '10/12/2026', '31/02/2027', 'N003', 'BUR', 10, 'Non', 'Validée', null, null],
    ['R-204', null, 'Demande déjà livrée', '10/12/2026', '10/02/2027', 'N003', 'BUR', 10, 'Non', 'Livrée', null, null],
    ['R-205', null, 'Demande de la cheffe en attente', '10/12/2026', '10/02/2027', 'S001', 'BUR', 10, 'Non', 'En attente', null, null],
    ['R-206', null, 'Demande correcte', '10/12/2026', '10/02/2027', 'S002', 'INF', 10, 'Non', 'Validée', null, null],
  ], [['R-206', 'Souris', 2], ['R-299', 'Ligne sans demande', 1]]),
};

/** Octets Windows-1252 d'un texte (caractères de la page de code seulement). */
export function encoder1252(texte) {
  const speciaux = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f };
  return Buffer.from([...texte].map((c) => {
    if (speciaux[c] !== undefined) return speciaux[c];
    const code = c.codePointAt(0);
    if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) return code;
    throw new RangeError(`caractère hors de Windows-1252 : ${c}`);
  }));
}

// ---- Lots du banc (docs/conception-reprise.md, section 10)

/**
 * Lot fictif de `n` demandes pour le banc de la reprise sur examples/epreuve-reprise : identités R-000001…, une
 * demande sur trois en attente (circuit ouvert), les autres validées ou refusées avec une référence de 2026, et une
 * ligne par demande (chaque feuille d'un lot compte au plus 10 000 lignes de données). Écrit dans un dossier
 * temporaire, jamais dans le projet. Avec corrige, le même lot dont l'objet de chaque demande a changé (toutes mises
 * à jour par une reprise onExisting: update).
 */
export function lotDuBanc(n, { corrige = false } = {}) {
  const statuts = ['Validée', 'Refusée', 'En attente'];
  const demandeurs = ['N003', 'S002'];
  const demandes = [];
  const lignes = [];
  for (let i = 1; i <= n; i += 1) {
    const numero = `R-${String(i).padStart(6, '0')}`;
    const statut = statuts[i % 3];
    const reference = statut === 'En attente' ? null : `DF-2026-${String(i).padStart(4, '0')}`;
    demandes.push([numero, reference, `Demande ${corrige ? 'corrigée' : 'fictive'} n° ${i}`, '10/12/2026', '15/02/2027', demandeurs[i % 2], i % 2 ? 'BUR' : 'INF', (i % 500) + 0.5, i % 7 ? 'Non' : 'Oui', statut, statut === 'Refusée' ? 'Budget épuisé' : null, null]);
    lignes.push([numero, `Article A${i}`, (i % 9) + 1]);
  }
  return classeurDesDemandes(demandes, lignes);
}

// ---- Écriture

function principal() {
  const banc = process.argv.indexOf('--banc');
  if (banc !== -1) {
    const dossier = process.argv[banc + 1];
    if (!dossier) { console.error('Usage : node scripts/fichiers-d-import-d-essai.mjs --banc <dossier temporaire> [nombre de demandes]'); process.exit(2); }
    const n = Number(process.argv[banc + 2] ?? 10000);
    mkdirSync(dossier, { recursive: true });
    const chemin = join(dossier, `demandes-${n}.xlsx`);
    writeFileSync(chemin, lotDuBanc(n));
    // Le même lot corrigé (objet changé partout), troisième passage du banc (spring-react : BancDeLaRepriseTest).
    writeFileSync(join(dossier, `demandes-${n}-corrige.xlsx`), lotDuBanc(n, { corrige: true }));
    console.log(`Lots du banc écrits : ${chemin} et sa version corrigée`);
    return;
  }
  const verifier = process.argv.includes('--verifier');
  const ecarts = [];
  let ecrits = 0;
  for (const [relatif, fichiers] of [['tests/vecteurs/fichiers', FICHIERS_DES_VECTEURS], ['examples/epreuve-reprise/modules/fournitures/imports', FICHIERS_DE_L_EPREUVE]]) {
    const dossier = join(racine, relatif);
    if (!verifier) mkdirSync(dossier, { recursive: true });
    for (const [nom, produire] of Object.entries(fichiers)) {
      const octets = produire();
      const chemin = join(dossier, nom);
      if (verifier) {
        if (!existsSync(chemin) || !readFileSync(chemin).equals(octets)) ecarts.push(`${relatif}/${nom}`);
      } else { writeFileSync(chemin, octets); ecrits += 1; }
    }
  }
  if (ecarts.length) {
    console.error(`Fichiers d'import d'essai différents de ce que produit le script : ${ecarts.join(', ')}`);
    process.exit(1);
  }
  console.log(verifier ? 'Fichiers d\'import d\'essai à jour.' : `${ecrits} fichiers d'import d'essai écrits dans tests/vecteurs/fichiers/ et examples/epreuve-reprise/.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) principal();
