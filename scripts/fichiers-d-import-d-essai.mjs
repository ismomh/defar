#!/usr/bin/env node
// Classeurs xlsx fictifs des vecteurs de la reprise (tests/vecteurs/import.json ; docs/conception-reprise.md,
// décision 18 et section 15, étape 1). Écrits ici octet par octet (XML à la main, archive ZIP en « deflate »), pour
// exercer chaque règle du lecteur : chaîne partagée (avec texte enrichi et lecture phonétique), chaîne en ligne,
// formule texte (t="str"), formule sans valeur en cache, nombre brut, booléen, erreur, cellules fusionnées, rangée et
// feuille masquées, échappement _x000D_, système de dates 1904, archive piégée, archive qui n'est pas un classeur,
// classeur à macros, partie XML qui déclare une entité.
// Rien de réel n'y entre. Déterministes : dates de l'archive fixées.
//
//   node scripts/fichiers-d-import-d-essai.mjs [--verifier]
//
// --verifier : ne réécrit rien, échoue si un fichier versé diffère de ce que le script produit.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const dossier = join(racine, 'tests', 'vecteurs', 'fichiers');

// ---- Archive ZIP minimale (entrées compressées en « deflate », date fixe)

const TABLE_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (o) => {
  let c = 0xffffffff;
  for (const x of o) c = TABLE_CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** Archive ZIP de { nom: texte | Buffer } (ordre des clés gardé). */
export function archive(entrees, { niveau = 9 } = {}) {
  const locaux = [];
  const central = [];
  let position = 0;
  for (const [nom, contenu] of Object.entries(entrees)) {
    const donnees = Buffer.isBuffer(contenu) ? contenu : Buffer.from(contenu, 'utf8');
    const compresse = deflateRawSync(donnees, { level: niveau });
    const nomOctets = Buffer.from(nom, 'utf8');
    const crc = crc32(donnees);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10); // heure
    local.writeUInt16LE(0x5a21, 12); // 1er janvier 2025
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compresse.length, 18);
    local.writeUInt32LE(donnees.length, 22);
    local.writeUInt16LE(nomOctets.length, 26);
    local.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt16LE(0, 12);
    c.writeUInt16LE(0x5a21, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(compresse.length, 20);
    c.writeUInt32LE(donnees.length, 24);
    c.writeUInt16LE(nomOctets.length, 28);
    c.writeUInt32LE(position, 42);
    locaux.push(local, nomOctets, compresse);
    central.push(c, nomOctets);
    position += 30 + nomOctets.length + compresse.length;
  }
  const repertoire = Buffer.concat(central);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(Object.keys(entrees).length, 8);
  fin.writeUInt16LE(Object.keys(entrees).length, 10);
  fin.writeUInt32LE(repertoire.length, 12);
  fin.writeUInt32LE(position, 16);
  return Buffer.concat([...locaux, repertoire, fin]);
}

// ---- Classeur xlsx

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/**
 * Classeur de feuilles { nom, xml (contenu de <sheetData>), masquee?, extra? (après sheetData) }, chaînes partagées
 * (XML de chaque <si>), système 1904.
 */
export function classeur({ feuilles, chaines = [], date1904 = false }) {
  const entrees = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="${NS}" xmlns:r="${NS_R}"><workbookPr${date1904 ? ' date1904="1"' : ''}/><sheets>${feuilles.map((f, i) => `<sheet name="${f.nom}" sheetId="${i + 1}"${f.masquee ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${feuilles.length + 1}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/sharedStrings.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="${NS}" count="${chaines.length}" uniqueCount="${chaines.length}">${chaines.map((c) => `<si>${c}</si>`).join('')}</sst>`,
  };
  feuilles.forEach((f, i) => {
    entrees[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="${NS}" xmlns:r="${NS_R}"><sheetData>${f.xml}</sheetData>${f.extra ?? ''}</worksheet>`;
  });
  return archive(entrees);
}

// Chaînes partagées : 0 N° registre, 1 Libellé, 2 Montant, 3 Date, 4 Urgent, 5 Stylo bleu, 6 texte enrichi (« Café
// noir », en deux morceaux, avec une lecture phonétique ignorée), 7 « Ligne 1_x000D_Ligne 2 », 8 « Fusionnée »,
// 9 « Masquée », 10 Article, 11 Quantité, 12 « » (vide), 13 « Registre (fictif) », 14 Heure, 15 « Oui », 16 « A-1 ».
const CHAINES = [
  '<t>N° registre</t>', '<t>Libellé</t>', '<t>Montant</t>', '<t>Date</t>', '<t>Urgent</t>', '<t xml:space="preserve">  Stylo bleu  </t>',
  '<r><t>Caf</t></r><r><rPr><b/></rPr><t>é noir</t></r><rPh sb="0" eb="1"><t>カフェ</t></rPh>',
  '<t>Ligne 1_x000D_Ligne 2</t>', '<t>Fusionnée</t>', '<t>Masquée</t>', '<t>Article</t>', '<t>Quantité</t>', '<t></t>',
  '<t>Registre (fictif)</t>', '<t>Heure</t>', '<t>Oui</t>', '<t>A-1</t>',
];

const s = (ref, k) => `<c r="${ref}" t="s"><v>${k}</v></c>`;
const n = (ref, v) => `<c r="${ref}"><v>${v}</v></c>`;

/** Classeur des types : titre en rangée 1, en-tête en rangée 2 (headerRow 2). */
function classeurDesTypes() {
  const demandes = [
    `<row r="1">${s('A1', 13)}</row>`,
    `<row r="2">${s('A2', 0)}${s('B2', 1)}${s('C2', 2)}${s('D2', 3)}${s('E2', 4)}${s('F2', 14)}<c r="G2" t="inlineStr"><is><t>Note</t></is></c></row>`,
    // Rangée 3 : chaîne partagée à blancs, nombre brut, date en numéro de série, booléen, fraction de jour, chaîne en ligne.
    `<row r="3">${n('A3', 1)}${s('B3', 5)}${n('C3', '0.30000000000000004')}${n('D3', 46055)}<c r="E3" t="b"><v>1</v></c>${n('F3', '0.60416666666666663')}<c r="G3" t="inlineStr"><is><t xml:space="preserve"> en ligne </t></is></c></row>`,
    // Rangée 4 : texte enrichi, formule texte en cache, formule nombre en cache, formule sans cache, erreur, texte « Oui ».
    `<row r="4">${n('A4', 2)}${s('B4', 6)}<c r="C4"><f>1/4</f><v>0.25</v></c><c r="D4" t="str"><f>TEXT(46055,"jj/mm/aaaa")</f><v>03/02/2026</v></c>${s('E4', 15)}<c r="F4"><f>NOW()</f></c><c r="G4" t="e"><f>NA()</f><v>#N/A</v></c></row>`,
    // Rangée 5 : vide (cellules sans valeur) : ignorée.
    '<row r="5"><c r="A5"/><c r="B5" s="1"/>' + `${s('C5', 12)}</row>`,
    // Rangée 6 : échappement _x000D_, grand nombre, faux.
    `<row r="6">${n('A6', 3)}${s('B6', 7)}${n('C6', '1E+21')}${n('D6', '46055.5')}<c r="E6" t="b"><v>0</v></c></row>`,
    // Rangées 7 et 8 : B7:B8 fusionnées (valeur en B7 seule) ; rangée 8 masquée.
    `<row r="7">${n('A7', 4)}${s('B7', 8)}${n('C7', -12.5)}</row>`,
    `<row r="8" hidden="1">${n('A8', 5)}${n('C8', 7)}</row>`,
    // Rangée 10 (la 9 manque) : clé texte qui ressemble à un nombre.
    `<row r="10">${s('A10', 16)}${s('B10', 9)}</row>`,
  ].join('');
  const lignes = [
    `<row r="1">${s('A1', 0)}${s('B1', 10)}${s('C1', 11)}</row>`,
    `<row r="2">${n('A2', 1)}<c r="B2" t="inlineStr"><is><t>Ramette</t></is></c>${n('C2', 3)}</row>`,
    `<row r="3">${n('A3', 1)}<c r="B3" t="inlineStr"><is><t>Agrafes</t></is></c>${n('C3', 10)}</row>`,
  ].join('');
  return classeur({
    chaines: CHAINES,
    feuilles: [
      { nom: 'Demandes', xml: demandes, extra: '<mergeCells count="1"><mergeCell ref="B7:B8"/></mergeCells>' },
      { nom: 'Lignes', xml: lignes },
      { nom: 'Cachée', masquee: true, xml: `<row r="1">${s('A1', 3)}</row><row r="2">${n('A2', 0)}</row>` },
    ],
  });
}

/** Classeur en système de dates 1904 (numéro 0 : 1er janvier 1904). */
const classeur1904 = () => classeur({
  date1904: true,
  chaines: ['<t>Date</t>', '<t>Instant</t>'],
  feuilles: [{ nom: 'Feuil1', xml: `<row r="1">${s('A1', 0)}${s('B1', 1)}</row><row r="2">${n('A2', 0)}${n('B2', '44593.75')}</row><row r="3">${n('A3', 1)}${n('B3', 1)}</row>` }],
});

/** Archive piégée : une feuille qui se décompresse en plus de 100 Mio (des blancs). */
function classeurPiege() {
  const enTete = '<row r="1"><c r="A1" t="inlineStr"><is><t>A</t></is></c></row>';
  const blancs = Buffer.alloc(101 * 1024 * 1024, 0x20);
  return archive({
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${NS}" xmlns:r="${NS_R}"><sheets><sheet name="Feuil1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': Buffer.concat([Buffer.from(`<worksheet xmlns="${NS}"><sheetData>${enTete}`), blancs, Buffer.from('</sheetData></worksheet>')]),
  });
}

/** Classeur à macros : un projet VBA glissé dans l'archive (fictif, quelques octets). */
function classeurAMacros() {
  return archive({
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${NS}" xmlns:r="${NS_R}"><sheets><sheet name="Feuil1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>A</t></is></c></row></sheetData></worksheet>`,
    'xl/vbaProject.bin': Buffer.from('projet VBA fictif, jamais lu'),
  });
}

/** Classeur dont une feuille déclare une entité (<!DOCTYPE>) : refusé, l'entité n'est jamais développée. */
const classeurADoctype = () => archive({
  '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${NS}" xmlns:r="${NS_R}"><sheets><sheet name="Feuil1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE worksheet [<!ENTITY e "entité">]><worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&e;</t></is></c></row></sheetData></worksheet>`,
});

/** Archive ZIP qui n'est pas un classeur. */
const pasUnClasseur = () => archive({ 'lisez-moi.txt': 'Archive fictive, sans classeur.\n' });

export const FICHIERS = {
  'import-types.xlsx': classeurDesTypes,
  'import-1904.xlsx': classeur1904,
  'import-piege.xlsx': classeurPiege,
  'import-pas-un-classeur.xlsx': pasUnClasseur,
  'import-macros.xlsx': classeurAMacros,
  'import-doctype.xlsx': classeurADoctype,
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const verifier = process.argv.includes('--verifier');
  let ecarts = 0;
  for (const [nom, produire] of Object.entries(FICHIERS)) {
    const octets = produire();
    const chemin = join(dossier, nom);
    if (verifier) {
      if (!existsSync(chemin) || !readFileSync(chemin).equals(octets)) { console.error(`✗ ${nom} diffère de ce que produit le script`); ecarts += 1; }
    } else {
      writeFileSync(chemin, octets);
      console.log(`${nom} : ${octets.length} octets`);
    }
  }
  if (ecarts) process.exit(1);
}
