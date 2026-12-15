// Lecteurs CSV et xlsx faits maison et conversions de la reprise de données (docs/conception-reprise.md, étape 1 :
// décisions 2, 10, 11 et 18, sections 6 et 12) : rejeu des vecteurs tests/vecteurs/import.json sur les fichiers
// fictifs de tests/vecteurs/fichiers/ (produits par scripts/fichiers-d-import-d-essai.mjs), puis robustesse (fichiers
// malformés, archives piégées, marques d'ordre des octets, guillemets, fins de ligne, chaînes partagées, dates des
// systèmes 1900 et 1904), volumes et contrôle des fichiers d'import d'essai parmi les ressources.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lireLot, compterLignes, LIGNES_MAX_DU_LOT } from '../src/tableur/lecture.js';
import { decoderCsv, analyserCsv, OCTETS_NON_DEFINIS_1252 } from '../src/tableur/csv.js';
import { ouvrirClasseur, numeroDeColonne, lettresDeColonne } from '../src/tableur/xlsx.js';
import { ouvrirArchive, crc32, crc32Table, DECOMPRESSION_MAX } from '../src/tableur/zip.js';
import { convertirCellule, jourDuNumeroDeSerie, nombreEnTexte, problemesDeFormats, FORMATS_DE_DATE } from '../src/tableur/conversions.js';
import { ErreurDeLot, CODES_D_ERREUR_DE_LOT } from '../src/tableur/erreurs.js';
import { controlerRessource, detecterFormat, extraireRessource, decrireExtraction, SORTES_DE_RESSOURCES } from '../src/ressources.js';
import { ecrireArchive, ecrireClasseur, partiesDuClasseur, encoder1252, FICHIERS_DES_VECTEURS } from '../scripts/fichiers-d-import-d-essai.mjs';

/** Classeur d'une feuille « F » : en-tête « Code » (A1), puis les rangées données en XML ; deflate rapide (niveau 1). */
function classeurBrut(rangeesXml) {
  const parties = partiesDuClasseur([{ nom: 'F', rangees: [{ cellules: ['Code'] }] }]);
  const feuille = parties.find((p) => p.nom === 'xl/worksheets/sheet1.xml');
  feuille.octets = Buffer.from(feuille.octets.toString('utf8').replace('</sheetData>', `${rangeesXml}</sheetData>`));
  feuille.niveau = 1;
  return ecrireArchive(parties);
}

const racine = fileURLToPath(new URL('..', import.meta.url));
const vecteurs = JSON.parse(readFileSync(new URL('./vecteurs/import.json', import.meta.url), 'utf8'));
const fichier = (nom) => readFileSync(new URL(`./vecteurs/fichiers/${nom}`, import.meta.url));
const sansMessages = (r) => ({ ignoredColumns: r.ignoredColumns, rows: r.rows.map((x) => (x.errors ? { line: x.line, errors: x.errors.map(({ message, ...e }) => e) } : x)) });

/** Code de l'ErreurDeLot levée par f, ou null. */
function codeDErreur(f) {
  try { f(); } catch (e) {
    if (e instanceof ErreurDeLot) return e.code;
    throw e;
  }
  return null;
}
/** Erreur levée par f (ou null). */
function captureMessage(f) {
  try { f(); } catch (e) { return e.message; }
  return null;
}
const MIO = 1024 * 1024;
const CSV = { format: 'csv', encoding: 'utf-8', separator: ';', headerRow: 1 };
const texte = (member) => ({ member, type: 'text' });
const lireCsv = (contenu, colonnes = { Code: texte('code'), 'Libellé': texte('libelle') }, source = {}, options = {}) => lireLot(Buffer.isBuffer(contenu) ? contenu : Buffer.from(contenu, 'utf8'), { ...CSV, ...source }, colonnes, options);
const xlsx = (feuilles, options) => ecrireClasseur(feuilles, options);
const XLSX = (sheet = 'Feuil1') => ({ format: 'xlsx', sheet, headerRow: 1 });

describe('vecteurs import.json', () => {
  test('les noms sont uniques, chaque fichier d\'import des vecteurs sert au moins une fois', () => {
    const noms = vecteurs.cas.map((v) => v.nom);
    assert.equal(new Set(noms).size, noms.length);
    const cites = new Set(vecteurs.cas.map((v) => v.fichier));
    const fichiers = readdirSync(new URL('./vecteurs/fichiers/', import.meta.url)).filter((n) => n.startsWith('import-'));
    assert.deepEqual(fichiers.filter((n) => !cites.has(n)), []);
    assert.deepEqual(Object.keys(FICHIERS_DES_VECTEURS).sort(), fichiers.sort());
  });

  test('chaque cas attend des lignes ou une erreur de lot de la liste fermée', () => {
    for (const v of vecteurs.cas) {
      assert.ok((v.attendu === undefined) !== (v.erreur === undefined), v.nom);
      if (v.erreur) assert.ok(CODES_D_ERREUR_DE_LOT.includes(v.erreur), v.nom);
    }
    // Les sept codes de lot de la section 6 sont exercés, plus les lignes refusées par conversion et par nombre de cellules.
    const codes = new Set(vecteurs.cas.map((v) => v.erreur).filter(Boolean));
    assert.deepEqual([...codes].sort(), [...CODES_D_ERREUR_DE_LOT].sort());
    const codesDeLigne = new Set(vecteurs.cas.flatMap((v) => v.attendu?.rows ?? []).flatMap((r) => r.errors ?? []).map((e) => e.code));
    assert.deepEqual([...codesDeLigne].sort(), ['colonnes', 'conversion']);
  });

  for (const v of vecteurs.cas) {
    test(v.nom, () => {
      const lire = () => lireLot(fichier(v.fichier), v.source, v.colonnes, { fuseau: v.fuseau ?? 'UTC' });
      if (v.erreur) assert.equal(codeDErreur(lire), v.erreur);
      else assert.deepEqual(sansMessages(lire()), v.attendu);
    });
  }

  test('les fichiers versés sont ceux que produit le script (--verifier)', () => {
    const r = spawnSync(process.execPath, ['scripts/fichiers-d-import-d-essai.mjs', '--verifier'], { cwd: racine, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  });
});

describe('CSV : encodages', () => {
  test('les cinq octets non définis en Windows-1252 rendent le fichier illisible, les autres octets hauts passent', () => {
    for (const octet of OCTETS_NON_DEFINIS_1252) {
      const o = Buffer.concat([Buffer.from('Code;Libellé\nA;x', 'latin1'), Buffer.from([octet]), Buffer.from('\n')]);
      assert.equal(codeDErreur(() => decoderCsv(o, 'windows-1252')), 'encodage', `0x${octet.toString(16)}`);
    }
    const tous = Buffer.from([...Array(256).keys()].filter((x) => x >= 0x20 && !OCTETS_NON_DEFINIS_1252.includes(x)));
    const lu = decoderCsv(tous, 'windows-1252');
    assert.ok(lu.includes('€') && lu.includes('œ') && lu.includes('Ÿ') && lu.includes('ÿ'));
    assert.equal(decoderCsv(encoder1252('é€œ'), 'windows-1252'), 'é€œ');
  });

  test('marque d\'ordre des octets UTF-8 retirée du premier en-tête', () => {
    const r = lireCsv(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('Code;Libellé\nA;Un\n')]));
    assert.deepEqual(r.rows, [{ line: 2, values: { code: 'A', libelle: 'Un' } }]);
    // Une seconde marque n'est pas retirée : elle reste un caractère (U+FEFF, retiré comme blanc en tête de cellule).
    const deux = lireCsv(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf]), Buffer.from('Code;Libellé\nA;Un\n')]));
    assert.equal(deux.rows.length, 1);
  });

  test('caractère nul, UTF-16 dans les deux sens, séquences UTF-8 invalides (surrogat, trop longue, tronquée)', () => {
    for (const o of [
      Buffer.from('Code\0;Libellé\n'),
      Buffer.from([0xfe, 0xff, 0x00, 0x43]),
      Buffer.from('Code;Libellé\n', 'utf16le'),
      Buffer.from([0x43, 0xed, 0xa0, 0x80, 0x0a]),
      Buffer.from([0x43, 0xc0, 0xaf, 0x0a]),
      Buffer.from([0x43, 0xe2, 0x82]),
    ]) {
      assert.equal(codeDErreur(() => decoderCsv(o, 'utf-8')), 'encodage', o.toString('hex'));
    }
    assert.equal(codeDErreur(() => decoderCsv(Buffer.from('Code;Libellé\n', 'utf16le'), 'windows-1252')), 'encodage');
  });
});

describe('CSV : analyse', () => {
  test('guillemets : doublés, champ vide entre guillemets, séparateur et fin de ligne dans un champ, guillemet au milieu d\'un champ', () => {
    const r = lireCsv('Code;Libellé\n"A;1";"Il dit ""oui"""\n"";"x"\nB;ab"c\n"C";"L1\r\nL2"\n');
    assert.deepEqual(r.rows, [
      { line: 2, values: { code: 'A;1', libelle: 'Il dit "oui"' } },
      { line: 3, values: { code: null, libelle: 'x' } },
      { line: 4, values: { code: 'B', libelle: 'ab"c' } },
      { line: 5, values: { code: 'C', libelle: 'L1\r\nL2' } },
    ]);
  });

  test('fins de ligne mêlées, dernière ligne sans fin de ligne, numéros des lignes physiques', () => {
    const r = lireCsv('Code;Libellé\r\nA;Un\nB;"Deux\rlignes"\rC;Trois');
    assert.deepEqual(r.rows.map((x) => [x.line, x.values.code]), [[2, 'A'], [3, 'B'], [5, 'C']]);
    assert.deepEqual(analyserCsv('', ';'), []);
    assert.deepEqual(analyserCsv('a;b\n', ';'), [{ ligne: 1, cellules: ['a', 'b'] }]);
    assert.deepEqual(analyserCsv('a;\n;\n', ';'), [{ ligne: 1, cellules: ['a', ''] }, { ligne: 2, cellules: ['', ''] }]);
  });

  test('fichier vide ou sans ligne de données ; séparateur final en trop', () => {
    assert.equal(codeDErreur(() => lireCsv('')), 'colonne-absente');
    assert.deepEqual(lireCsv('Code;Libellé\n'), { ignoredColumns: [], rows: [] });
    assert.deepEqual(lireCsv('Code;Libellé\nA;Un;\n').rows[0].errors.map((e) => e.code), ['colonnes']);
    // Une ligne de séparateurs seuls est vide, même avec un nombre de cellules différent.
    assert.deepEqual(lireCsv('Code;Libellé\n;;;;\nA;Un\n').rows, [{ line: 3, values: { code: 'A', libelle: 'Un' } }]);
  });

  test('textes : NFC (en-têtes et cellules), blancs retirés (espace insécable, espace fine, tabulation), cellule de blancs vide', () => {
    const decompose = 'Libellé';
    const r = lireCsv(`Code;${decompose}\n A ;\tCafé \n   ;x\n`, { Code: texte('code'), 'Libellé': texte('libelle') });
    assert.deepEqual(r.rows, [{ line: 2, values: { code: 'A', libelle: 'Café' } }, { line: 3, values: { code: null, libelle: 'x' } }]);
  });

  test('colonnes désignées par l\'en-tête, dans n\'importe quel ordre ; ignorées nommées dans l\'ordre du fichier ; en-tête vide ignoré', () => {
    const r = lireCsv('Note;Libellé;;Code;Autre\nn;L;z;C;a\n');
    assert.deepEqual(r, { ignoredColumns: ['Note', 'Autre'], rows: [{ line: 2, values: { libelle: 'L', code: 'C' } }] });
    assert.equal(codeDErreur(() => lireCsv('code;Libellé\nA;B\n')), 'colonne-absente', 'la casse compte');
  });

  test('lot : 10 000 lignes de données admises, 10 001 refusées ; les lignes vides ne comptent pas', () => {
    const lignes = (n) => `N\n${Array.from({ length: n }, (_, i) => `${i}\n\n`).join('')}`;
    assert.equal(lireCsv(lignes(LIGNES_MAX_DU_LOT), { N: { member: 'n', type: 'integer' } }).rows.length, 10000);
    assert.equal(codeDErreur(() => lireCsv(lignes(LIGNES_MAX_DU_LOT + 1), { N: { member: 'n', type: 'integer' } })), 'lot-trop-grand');
    assert.equal(codeDErreur(() => lireLot(Buffer.from(lignes(3)), CSV, { N: { member: 'n', type: 'integer' } }, { lignesMax: 2 })), 'lot-trop-grand');
  });
});

describe('xlsx : archive', () => {
  const feuilleSimple = [{ nom: 'Feuil1', rangees: [{ cellules: ['Code'] }, { cellules: ['A'] }] }];

  test('classeur stocké sans compression, ou compressé', () => {
    const stocke = ecrireArchive(partiesDuClasseur(feuilleSimple).map((p) => ({ ...p, methode: 0 })));
    assert.deepEqual(lireLot(stocke, XLSX(), { Code: texte('code') }).rows, [{ line: 2, values: { code: 'A' } }]);
    assert.deepEqual(lireLot(xlsx(feuilleSimple), XLSX(), { Code: texte('code') }).rows, [{ line: 2, values: { code: 'A' } }]);
  });

  test('archive piégée : taille annoncée fausse (petite), entrées dont la somme dépasse la borne, borne passée en option', () => {
    const parties = partiesDuClasseur(feuilleSimple);
    const feuille = parties.find((p) => p.nom.endsWith('sheet1.xml'));
    const xml = feuille.octets.toString('utf8');
    const avant = xml.indexOf('<sheetData>');
    const grosse = Buffer.concat([Buffer.from(xml.slice(0, avant)), Buffer.alloc(2 * MIO, 0x20), Buffer.from(xml.slice(avant))]);
    const ment = ecrireArchive(parties.map((p) => (p === feuille ? { ...p, octets: grosse, tailleAnnoncee: 1000 } : p)));
    assert.equal(codeDErreur(() => ouvrirClasseur(ment).lireFeuille('Feuil1')), 'decompression');
    // Deux entrées de 60 Mio : chacune sous la borne, leur somme au-delà.
    const deux = ecrireArchive([...parties, { nom: 'xl/media/a.bin', octets: Buffer.alloc(60 * MIO) }, { nom: 'xl/media/b.bin', octets: Buffer.alloc(60 * MIO) }]);
    assert.ok(deux.length < MIO);
    assert.equal(codeDErreur(() => ouvrirClasseur(deux)), 'decompression');
    // Borne en option : la feuille de 2 Mio passe sous 100 Mio, pas sous 1 Mio.
    const honnete = ecrireArchive(parties.map((p) => (p === feuille ? { ...p, octets: grosse } : p)));
    assert.equal(codeDErreur(() => ouvrirClasseur(honnete).lireFeuille('Feuil1')), null);
    assert.equal(codeDErreur(() => ouvrirClasseur(honnete, { decompressionMax: MIO }).lireFeuille('Feuil1')), 'decompression');
    assert.equal(DECOMPRESSION_MAX, 100 * MIO);
  });

  test('archive abîmée : tronquée, somme de contrôle fausse, taille plus petite qu\'annoncée, méthode inconnue, chiffrée, entrée en double, ZIP64', () => {
    const bon = xlsx(feuilleSimple);
    const parties = partiesDuClasseur(feuilleSimple);
    const cas = {
      tronquee: bon.subarray(0, bon.length - 30),
      'pas une archive': Buffer.from('PK\u0003\u0004 bonjour'),
      'somme fausse': ecrireArchive(parties.map((p) => (p.nom === 'xl/workbook.xml' ? { ...p, crc: 1234 } : p))),
      'plus petite': ecrireArchive(parties.map((p) => (p.nom === 'xl/workbook.xml' ? { ...p, tailleAnnoncee: p.octets.length + 10 } : p))),
      'entrée en double': ecrireArchive([...parties, parties[2]]),
    };
    const methode = Buffer.from(bon);
    // Méthode 12 (bzip2) dans le répertoire central de la première entrée.
    const central = methode.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    methode.writeUInt16LE(12, central + 10);
    cas['méthode bzip2'] = methode;
    const chiffree = Buffer.from(bon);
    chiffree.writeUInt16LE(0x801, central + 8);
    cas.chiffrée = chiffree;
    const zip64 = Buffer.from(bon);
    zip64.writeUInt32LE(0xffffffff, central + 24);
    cas.ZIP64 = zip64;
    for (const [nom, o] of Object.entries(cas)) {
      assert.equal(codeDErreur(() => ouvrirClasseur(o).lireFeuille('Feuil1')), 'fichier-illisible', nom);
    }
  });

  test('CRC-32 de référence', () => {
    assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
    assert.equal(crc32Table(Buffer.from('123456789')), 0xcbf43926, 'table de Node 20');
    const octets = Buffer.from([...Array(1000).keys()].map((i) => (i * 37) % 256));
    assert.equal(crc32Table(octets), crc32(octets));
    const a = ouvrirArchive(ecrireArchive([{ nom: 'é.txt', octets: Buffer.from('x') }]));
    assert.deepEqual(a.noms, ['é.txt']);
    assert.equal(a.lire('absent'), null);
  });
});

describe('xlsx : parties et cellules', () => {
  const avecFeuille = (xmlFeuille, options = {}) => xlsx([{ nom: 'Feuil1', rangees: [{ cellules: ['Code'] }] }], { ...options, xmlFeuille: () => xmlFeuille });
  const ws = (donnees, extra = '') => `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${donnees}</sheetData>${extra}</worksheet>`;
  const rangees = (o) => ouvrirClasseur(o).lireFeuille('Feuil1').map((r) => [r.ligne, Object.fromEntries(r.cellules)]);

  test('éléments préfixés, entités, CDATA, références sans r, booléen « true », chaîne en ligne en plusieurs runs, prononciation ignorée', () => {
    const o = avecFeuille(`<?xml version="1.0"?><x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>
      <x:row><x:c t="inlineStr"><x:is><x:t>Caf&#233; &amp; th&#xE9;</x:t></x:is></x:c><x:c t="b"><x:v>true</x:v></x:c></x:row>
      <x:row r="3"><x:c r="B3" t="inlineStr"><x:is><x:r><x:t>Ra</x:t></x:r><x:r><x:t xml:space="preserve">mette </x:t></x:r><x:rPh sb="0" eb="1"><x:t>ラ</x:t></x:rPh></x:is></x:c><x:c t="str"><x:f>A1</x:f><x:v><![CDATA[<brut>]]></x:v></x:c></x:row>
      </x:sheetData></x:worksheet>`);
    assert.deepEqual(rangees(o), [
      [1, { 1: { sorte: 'texte', valeur: 'Café & thé' }, 2: { sorte: 'booleen', valeur: true } }],
      [3, { 2: { sorte: 'texte', valeur: 'Ramette ' }, 3: { sorte: 'texte', valeur: '<brut>' } }],
    ]);
  });

  test('chaînes partagées en runs, avec prononciation, échappement _x000D_ et _x005F_', () => {
    const parties = partiesDuClasseur([{ nom: 'Feuil1', rangees: [{ cellules: ['a', 'b', 'c'] }] }]);
    const sst = parties.find((p) => p.nom === 'xl/sharedStrings.xml');
    sst.octets = Buffer.from('<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><r><t>Pa</t></r><r><rPr><b/></rPr><t>pier</t></r></si><si><t>Ligne_x000D_suite</t><rPh><t>x</t></rPh></si><si><t>_x005F_x0041_</t></si></sst>');
    const valeurs = rangees(ecrireArchive(parties))[0][1];
    assert.deepEqual(Object.values(valeurs).map((c) => c.valeur), ['Papier', 'Ligne\rsuite', '_x0041_']);
  });

  test('refusés : DOCTYPE, entité inconnue, encodage déclaré UTF-16, balise mal fermée, rangée hors d\'ordre, référence de cellule fausse, chaîne partagée inconnue, nombre illisible, type inconnu, deux feuilles de même nom', () => {
    const cas = {
      doctype: '<!DOCTYPE x SYSTEM "file:///etc/passwd"><worksheet><sheetData/></worksheet>',
      entité: ws('<row r="1"><c r="A1" t="inlineStr"><is><t>&nbsp;</t></is></c></row>'),
      encodage: '<?xml version="1.0" encoding="UTF-16"?><worksheet><sheetData/></worksheet>',
      'mal fermée': ws('<row r="1"><c r="A1"><v>1</c></row>'),
      'hors d\'ordre': ws('<row r="2"><c r="A2"><v>1</v></c></row><row r="1"><c r="A1"><v>1</v></c></row>'),
      'référence fausse': ws('<row r="2"><c r="A3"><v>1</v></c></row>'),
      'colonne en double': ws('<row r="2"><c r="B2"><v>1</v></c><c r="A2"><v>1</v></c></row>'),
      'chaîne inconnue': ws('<row r="2"><c r="A2" t="s"><v>99</v></c></row>'),
      'nombre illisible': ws('<row r="2"><c r="A2"><v>1,5</v></c></row>'),
      'type inconnu': ws('<row r="2"><c r="A2" t="z"><v>1</v></c></row>'),
      'balises croisées': ws('<row r="2"><c r="A2"><v>1</c></v></row>'),
      'deux racines': `${ws('')}<worksheet><sheetData/></worksheet>`,
      'caractère nul': ws('<row r="2"><c r="A2" t="inlineStr"><is><t>a&#0;b</t></is></c></row>'),
      'caractère hors Unicode': ws('<row r="2"><c r="A2" t="inlineStr"><is><t>&#x110000;</t></is></c></row>'),
      'demi-codet': ws('<row r="2"><c r="A2" t="inlineStr"><is><t>&#xD800;</t></is></c></row>'),
      'texte hors racine': `${ws('')}texte`,
    };
    for (const [nom, xml] of Object.entries(cas)) assert.equal(codeDErreur(() => rangees(avecFeuille(xml))), 'fichier-illisible', nom);
    assert.equal(codeDErreur(() => ouvrirClasseur(xlsx([{ nom: 'A', rangees: [] }, { nom: 'A', rangees: [] }]))), 'fichier-illisible');
  });

  test('erreurs, formule sans valeur en cache, cellule stylée vide, valeur vide d\'une formule texte', () => {
    const o = avecFeuille(ws('<row r="1"><c r="A1" t="e"><v>#DIV/0!</v></c><c r="B1"><f>1/0</f></c><c r="C1" s="1"/><c r="D1" t="str"><f>""</f><v></v></c><c r="E1" t="s"/></row>'));
    assert.deepEqual(rangees(o), [[1, {
      1: { sorte: 'erreur', valeur: '#DIV/0!' },
      2: { sorte: 'erreur', valeur: 'formule sans valeur en cache' },
      4: { sorte: 'texte', valeur: '' },
    }]]);
  });

  test('fusions : seule la première cellule garde sa valeur ; rangée et feuille masquées lues', () => {
    const o = xlsx([
      { nom: 'Cachée', masquee: true, rangees: [{ cellules: ['x'] }] },
      { nom: 'Feuil1', rangees: [{ cellules: ['a', 'b', 'c'] }, { masquee: true, cellules: ['d', 'e', 'f'] }], fusions: ['A1:B2'] },
    ]);
    const c = ouvrirClasseur(o);
    assert.deepEqual(c.feuilles, [{ nom: 'Cachée', masquee: true, calcul: true }, { nom: 'Feuil1', masquee: false, calcul: true }]);
    assert.deepEqual(c.lireFeuille('Feuil1').map((r) => [r.ligne, [...r.cellules.keys()]]), [[1, [1, 3]], [2, [3]]]);
    assert.equal(c.lireFeuille('Cachée').length, 1);
    assert.equal(codeDErreur(() => c.lireFeuille('Feuil2')), 'feuille-absente');
  });

  test('système 1904 : date1904="1" ou "true"', () => {
    for (const valeur of ['1', 'true']) {
      const parties = partiesDuClasseur([{ nom: 'Feuil1', rangees: [{ cellules: ['Date'] }, { cellules: [0] }] }]);
      const wb = parties.find((p) => p.nom === 'xl/workbook.xml');
      wb.octets = Buffer.from(wb.octets.toString().replace('<workbookPr/>', `<workbookPr date1904="${valeur}"/>`));
      assert.deepEqual(lireLot(ecrireArchive(parties), XLSX(), { Date: { member: 'd', type: 'date' } }).rows, [{ line: 2, values: { d: '1904-01-01' } }]);
    }
  });

  test('lettres et numéros de colonnes', () => {
    assert.deepEqual(['A', 'Z', 'AA', 'AZ', 'XFD'].map(numeroDeColonne), [1, 26, 27, 52, 16384]);
    assert.equal(numeroDeColonne('XFE'), null);
    assert.equal(lettresDeColonne(16384), 'XFD');
  });
});

describe('conversions', () => {
  const conv = (valeur, colonne, contexte) => convertirCellule(valeur === null ? null : typeof valeur === 'object' ? valeur : typeof valeur === 'number' ? { sorte: 'nombre', valeur } : { sorte: 'texte', valeur }, colonne, contexte);

  test('numéros de série : système 1900 (le 60 n\'existe pas), système 1904, bornes', () => {
    const iso = (j) => (j === null ? null : new Date(j * 86400000).toISOString().slice(0, 10));
    assert.deepEqual([1, 59, 60, 61, 0, -1, 2958465, 2958466, 1.5].map((s) => iso(jourDuNumeroDeSerie(s))), ['1900-01-01', '1900-02-28', null, '1900-03-01', null, null, '9999-12-31', null, null]);
    assert.deepEqual([0, 1, -1].map((s) => iso(jourDuNumeroDeSerie(s, true))), ['1904-01-01', '1904-01-02', null]);
  });

  test('date et heure d\'un numéro de série : arrondi à la milliseconde, report au lendemain, fuseau', () => {
    assert.deepEqual(conv(46419.9999999999, { type: 'datetime' }), { valeur: '2027-02-02T00:00:00Z' });
    assert.deepEqual(conv(46419.375, { type: 'datetime' }, { fuseau: 'America/New_York' }), { valeur: '2027-02-01T14:00:00Z' });
    // Heure qui existe deux fois (recul d'automne) : le premier décalage, celui de l'heure d'été.
    assert.deepEqual(conv('31/10/2027 02:30', { type: 'datetime', dateFormat: 'DD/MM/YYYY' }, { fuseau: 'Europe/Paris' }), { valeur: '2027-10-31T00:30:00Z' });
    assert.deepEqual(conv('2027-11-07 01:30', { type: 'datetime' }, { fuseau: 'America/New_York' }), { valeur: '2027-11-07T05:30:00Z' });
    assert.ok(conv(0.25, { type: 'datetime' }).erreur, 'le numéro 0 du système 1900 n\'est pas une date');
    assert.deepEqual(conv(0.5, { type: 'time' }), { valeur: '12:00:00' });
    assert.ok(conv(1, { type: 'time' }).erreur);
    assert.ok(conv(-0.1, { type: 'time' }).erreur);
  });

  test('nombres écrits en texte : sans exposant ni séparateur, au plus court', () => {
    assert.deepEqual([1e21, 1.5e-7, -0, 123.456, -1e-10, 5e-324, 0.30000000000000004, 2 ** 53].map(nombreEnTexte),
      ['1000000000000000000000', '0.00000015', '0', '123.456', '-0.0000000001', `0.${'0'.repeat(323)}5`, '0.30000000000000004', '9007199254740992']);
    assert.deepEqual(conv(46419, { type: 'text' }), { valeur: '46419' });
    assert.deepEqual(conv(1e21, { type: 'text' }), { valeur: '1000000000000000000000' }, 'jamais « 1e+21 »');
  });

  test('entiers et décimaux : signes, milliers groupés par trois seulement, sans exposant, entier hors de la plage sûre', () => {
    const d = { type: 'decimal', decimal: ',', thousands: ' ' };
    assert.deepEqual(['+1 234,5', '-0,5', '1234', '12 34,5', '1,', ',5', '1e3', '1 234 567'].map((x) => conv(x, d).valeur ?? null), [1234.5, -0.5, 1234, null, null, null, null, 1234567]);
    assert.ok(conv('9007199254740993', { type: 'integer' }).erreur);
    assert.ok(conv('9007199254740992', { type: 'integer' }).erreur, '2^53 refusé');
    assert.deepEqual(conv('9007199254740991', { type: 'integer' }), { valeur: 2 ** 53 - 1 });
    assert.ok(conv(2 ** 53, { type: 'integer' }).erreur, '2^53 refusé (classeur)');
    assert.deepEqual(conv(-(2 ** 53 - 1), { type: 'integer' }), { valeur: -(2 ** 53 - 1) });
    assert.ok(conv(2.5, { type: 'integer' }).erreur);
    assert.deepEqual(conv(-3, { type: 'integer' }), { valeur: -3 });
  });

  test('énumérations : table déclarée seule juge ; sinon code d\'abord, puis libellé exact et non ambigu', () => {
    const valeurs = [{ code: 'A', label: 'B' }, { code: 'B', label: 'Bé' }, { code: 'C', label: 'Double' }, { code: 'D', label: 'Double' }];
    assert.deepEqual(conv('B', { type: 'enum', enum: valeurs }), { valeur: 'B' });
    assert.deepEqual(conv('Bé', { type: 'enum', enum: valeurs }), { valeur: 'B' });
    assert.match(conv('Double', { type: 'enum', enum: valeurs }).erreur, /plusieurs valeurs/);
    assert.deepEqual(conv('Validée', { type: 'state', values: { 'Validée ': 'VALIDEE' } }), { valeur: 'VALIDEE' });
    assert.ok(conv('VALIDEE', { type: 'state', values: { 'Validée': 'VALIDEE' }, enum: [{ code: 'VALIDEE' }] }).erreur);
    assert.deepEqual(conv(3, { type: 'enum', enum: [{ code: '3' }] }), { valeur: '3' });
  });

  test('booléens : textes déclarés après normalisation, classeur : booléen ou texte, jamais un nombre', () => {
    assert.deepEqual(conv('Oui', { type: 'boolean', true: [' Oui '], false: ['Non'] }), { valeur: true });
    assert.deepEqual(conv('true', { type: 'boolean' }), { valeur: true });
    assert.ok(conv('TRUE', { type: 'boolean' }).erreur);
    assert.ok(conv(1, { type: 'boolean' }).erreur);
    assert.ok(conv({ sorte: 'booleen', valeur: true }, { type: 'text' }).erreur);
  });

  test('relations : clés canoniques, liste de clés sans doublon ni morceau vide', () => {
    assert.deepEqual(conv('007', { type: 'relation', key: 'integer' }), { valeur: '7' });
    assert.deepEqual(conv(7, { type: 'relation', key: 'integer' }), { valeur: '7' });
    assert.deepEqual(conv('03/02/2027', { type: 'relation', key: 'date', dateFormat: 'DD/MM/YYYY' }), { valeur: '2027-02-03' });
    assert.deepEqual(conv('a|b||a| c', { type: 'relations', split: '|' }), { valeur: ['a', 'b', 'c'] });
    assert.deepEqual(conv(' | ', { type: 'relations', split: '|' }), { valeur: null });
    assert.deepEqual(conv('a,b', { type: 'relations' }), { valeur: ['a,b'] });
    // Clé date lue d'un classeur : numéro de série, comme un membre date (systèmes 1900 et 1904), jamais « 46447 » en texte.
    assert.deepEqual(conv(46447, { type: 'relation', key: 'date' }), { valeur: '2027-03-01' });
    assert.deepEqual(conv(46447, { type: 'relations', key: 'date', split: '|' }), { valeur: ['2027-03-01'] });
    assert.deepEqual(conv(0, { type: 'relation', key: 'date' }, { date1904: true }), { valeur: '1904-01-01' });
    for (const n of [60, 0, 46447.5, -1]) assert.ok(conv(n, { type: 'relation', key: 'date' }).erreur, String(n));
    assert.deepEqual(conv(46447, { type: 'relation' }), { valeur: '46447' }, 'clé texte : le nombre écrit en texte');
  });

  test('cellule vide et cellule en erreur, pour tous les types', () => {
    for (const type of ['text', 'integer', 'decimal', 'date', 'datetime', 'time', 'boolean', 'enum', 'relation', 'relations']) {
      assert.deepEqual(conv(null, { type }), { valeur: null }, type);
      assert.deepEqual(conv('  ', { type }), { valeur: null }, type);
      assert.ok(conv({ sorte: 'erreur', valeur: '#REF!' }, { type }).erreur, type);
    }
  });

  test('formats déclarés : liste fermée et séparateurs cohérents', () => {
    assert.deepEqual(problemesDeFormats({ type: 'date', dateFormat: 'DD/MM/YYYY' }), []);
    assert.equal(FORMATS_DE_DATE.length, 5);
    assert.equal(problemesDeFormats({ type: 'date', dateFormat: 'D/M/YY' }).length, 1);
    assert.equal(problemesDeFormats({ type: 'decimal', decimal: ',', thousands: ',' }).length, 1);
    assert.equal(problemesDeFormats({ type: 'decimal', decimal: ',' }, ',').length, 1);
    assert.equal(problemesDeFormats({ type: 'boolean', true: ['O'], false: ['O'] }).length, 1);
    assert.equal(problemesDeFormats({ type: 'file' }).length, 1);
    assert.equal(problemesDeFormats({ type: 'relations', split: '' }).length, 1, 'séparateur des clés vide');
    assert.equal(problemesDeFormats({ type: 'decimal', decimal: ';' }).length, 1, 'séparateur décimal hors liste');
    assert.equal(problemesDeFormats({ type: 'integer', thousands: '_' }).length, 1, 'séparateur de milliers hors liste');
    assert.deepEqual(problemesDeFormats({ type: 'amount', decimal: ',', thousands: '\u202f' }), []);
  });
});

describe('volumes', () => {
  test('10 000 lignes d\'un classeur et d\'un CSV se lisent et se convertissent en quelques secondes', () => {
    const colonnes = { 'N°': { member: 'n', type: 'integer' }, 'Libellé': texte('l'), Montant: { member: 'm', type: 'amount' }, Date: { member: 'd', type: 'date' }, 'Catégorie': { member: 'c', type: 'enum', enum: [{ code: 'PAP', label: 'Papeterie' }] } };
    const rangees = [{ cellules: Object.keys(colonnes) }, ...Array.from({ length: 10000 }, (_, i) => ({ cellules: [i + 1, `Demande fictive ${i % 97}`, (i * 7.25) % 1000, { nombre: 46000 + (i % 365), date: true }, 'Papeterie'] }))];
    const o = xlsx([{ nom: 'Demandes', rangees }]);
    let debut = performance.now();
    const r = lireLot(o, XLSX('Demandes'), colonnes);
    const tempsXlsx = performance.now() - debut;
    assert.equal(r.rows.length, 10000);
    assert.ok(r.rows.every((x) => x.values));
    const csv = `N°;Libellé;Montant;Date;Catégorie\n${Array.from({ length: 10000 }, (_, i) => `${i + 1};Demande fictive ${i};${(i * 7.25) % 1000};2027-01-01;PAP`).join('\n')}\n`;
    debut = performance.now();
    assert.equal(lireCsv(csv, colonnes).rows.length, 10000);
    const tempsCsv = performance.now() - debut;
    // La cible d'un lot entier est de 10 s dans la référence (décision 10) : la lecture n'en prend qu'une part.
    assert.ok(tempsXlsx < 5000 && tempsCsv < 5000, `xlsx ${Math.round(tempsXlsx)} ms, CSV ${Math.round(tempsCsv)} ms`);
  });
});

describe('lecture bornée (décision 10) : au fil du texte, cellules des seules colonnes lues, arrêt à la borne', () => {
  const CODE = { Code: texte('code') };

  test('un classeur d\'un million de rangées est refusé tôt (lot et fichier d\'essai), sans lire la suite', () => {
    // 1 040 000 rangées sans numéro (26 Mio décompressés, 156 Kio compressés), puis une rangée illisible jamais atteinte.
    const o = classeurBrut(`${'<row><c><v>1</v></c></row>'.repeat(1040000)}<row><c t="z"><v>1</v></c></row>`);
    let debut = performance.now();
    assert.equal(codeDErreur(() => lireLot(o, XLSX('F'), CODE)), 'lot-trop-grand');
    const tempsLot = performance.now() - debut;
    debut = performance.now();
    assert.match(controlerRessource('modules/m/imports/a.xlsx', o)[0], /au moins 2001 lignes non vides, au plus 2000/);
    const tempsRessource = performance.now() - debut;
    assert.deepEqual(compterLignes(o, { lignesMax: 5 }), { lignes: 6, feuilles: ['F'], complet: false });
    assert.equal(decrireExtraction(extraireRessource(o)).includes('au moins 2001 lignes'), true);
    assert.ok(tempsLot < 1500 && tempsRessource < 1500, `lot ${Math.round(tempsLot)} ms, ressource ${Math.round(tempsRessource)} ms`);
  });

  test('ordre de lecture : la borne est vue avant une rangée illisible qui la suit, l\'en-tête avant tout le reste', () => {
    const o = classeurBrut('<row><c><v>1</v></c></row><row><c><v>2</v></c></row><row><c><v>3</v></c></row><row><c t="z"><v>1</v></c></row>');
    assert.equal(codeDErreur(() => lireLot(o, XLSX('F'), CODE, { lignesMax: 2 })), 'lot-trop-grand');
    assert.equal(codeDErreur(() => lireLot(o, XLSX('F'), CODE, { lignesMax: 3 })), 'fichier-illisible');
    assert.equal(codeDErreur(() => lireLot(o, XLSX('F'), { Autre: texte('a') })), 'colonne-absente');
    // CSV : l'analyse aussi va au fil du texte ; le décodage, lui, porte sur tout le fichier.
    assert.equal(codeDErreur(() => lireCsv('Code\nA\nB\nC\n"jamais fermé\n', CODE, {}, { lignesMax: 2 })), 'lot-trop-grand');
    assert.equal(codeDErreur(() => lireCsv('Code\nA\n"jamais fermé\n', { Autre: texte('a') })), 'colonne-absente');
    assert.equal(codeDErreur(() => lireCsv(Buffer.concat([Buffer.from('Autre\nA\n'), Buffer.from([0xe9])]), CODE)), 'encodage');
  });

  test('seules les cellules demandées sont gardées ; toutes sont pourtant contrôlées', () => {
    const o = classeurBrut('<row r="2"><c r="A2"><v>1</v></c><c r="B2"><v>2</v></c><c r="C2" t="inlineStr"><is><t>x</t></is></c></row><row r="3"><c r="B3"><v>4</v></c></row>');
    const c = ouvrirClasseur(o);
    const lues = c.lireFeuille('F', { garder: (ligne) => (ligne === 1 ? true : new Set([1, 3])) });
    assert.deepEqual(lues.map((r) => [r.ligne, [...r.cellules.keys()]]), [[1, [1]], [2, [1, 3]], [3, []]]);
    assert.deepEqual(c.lireFeuille('F', { garder: () => false }).map((r) => r.ligne), [1, 2, 3], 'une rangée non vide est rendue, même sans cellule gardée');
    const vues = [];
    assert.deepEqual(c.lireFeuille('F', { rendre: false, surRangee: (r) => vues.push(r.ligne) }), []);
    assert.deepEqual(vues, [1, 2, 3]);
    const fausse = classeurBrut('<row r="2"><c r="A2"><v>1</v></c><c r="B2"><v>1,5</v></c></row>');
    assert.equal(codeDErreur(() => lireLot(fausse, XLSX('F'), CODE)), 'fichier-illisible', 'une cellule non lue reste contrôlée');
  });

  test('ligne vide jugée sur les cellules telles que le fichier les porte, avant l\'effet des fusions', () => {
    // A3 (« caché ») est sous la fusion A2:A3 : la rangée 3 n'est pas vide, elle est une ligne de données sans valeur.
    const parties = partiesDuClasseur([{ nom: 'F', rangees: [{ cellules: ['Code', 'Note'] }, { cellules: ['A', 'x'] }, { cellules: ['caché'] }, { cellules: [null, '   '] }], fusions: ['A2:A3'] }]);
    const r = lireLot(ecrireArchive(parties), XLSX('F'), { Code: texte('code'), Note: texte('note') });
    assert.deepEqual(r.rows, [{ line: 2, values: { code: 'A', note: 'x' } }, { line: 3, values: { code: null, note: null } }]);
  });

  test('en-tête numérique d\'un classeur écrit en texte, comme un nombre d\'une cellule texte', () => {
    const o = xlsx([{ nom: 'F', rangees: [{ cellules: [2027, 1.5, true] }, { cellules: ['a', 'b', 'c'] }] }]);
    assert.deepEqual(lireLot(o, XLSX('F'), { 2027: texte('annee'), '1.5': texte('demi'), true: texte('vrai') }).rows, [{ line: 2, values: { annee: 'a', demi: 'b', vrai: 'c' } }]);
  });

  test('feuille de graphique : ni lue ni comptée, mais refusée comme source', () => {
    const parties = partiesDuClasseur([{ nom: 'Données', rangees: [{ cellules: ['Code'] }, { cellules: ['A'] }] }]);
    const wb = parties.find((p) => p.nom === 'xl/workbook.xml');
    wb.octets = Buffer.from(wb.octets.toString().replace('</sheets>', '<sheet name="Graphique" sheetId="9" r:id="rIdG"/></sheets>'));
    const rels = parties.find((p) => p.nom === 'xl/_rels/workbook.xml.rels');
    rels.octets = Buffer.from(rels.octets.toString().replace('</Relationships>', '<Relationship Id="rIdG" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chartsheet" Target="chartsheets/sheet1.xml"/></Relationships>'));
    parties.push({ nom: 'xl/chartsheets/sheet1.xml', octets: Buffer.from('<?xml version="1.0"?><chartsheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>') });
    const o = ecrireArchive(parties);
    const c = ouvrirClasseur(o);
    assert.deepEqual(c.feuilles, [{ nom: 'Données', masquee: false, calcul: true }, { nom: 'Graphique', masquee: false, calcul: false }]);
    assert.match(String(captureMessage(() => c.lireFeuille('Graphique'))), /n'est pas une feuille de calcul/);
    assert.equal(codeDErreur(() => lireLot(o, XLSX('Graphique'), CODE)), 'fichier-illisible');
    assert.deepEqual(lireLot(o, XLSX('Données'), CODE).rows, [{ line: 2, values: { code: 'A' } }]);
    assert.deepEqual(compterLignes(o), { lignes: 2, feuilles: ['Données'], complet: true });
    assert.deepEqual(controlerRessource('modules/m/imports/g.xlsx', o), []);
    // Une feuille sans relation n'est pas écartée comme un graphique : le classeur est abîmé.
    const sansRelation = ecrireArchive(parties.map((p) => (p.nom === 'xl/_rels/workbook.xml.rels' ? { ...p, octets: Buffer.from(p.octets.toString().replace(/<Relationship Id="rIdG"[^>]*\/>/, '')) } : p)));
    assert.equal(codeDErreur(() => compterLignes(sansRelation)), 'fichier-illisible');
    assert.match(controlerRessource('modules/m/imports/g.xlsx', sansRelation)[0], /relation de la feuille « Graphique » est absente/);
  });

  test('classeur dense (380 rangées de 16 000 cellules sans référence, 87 Mio) et classeur large (10 000 × 641) : temps et mémoire bornés', () => {
    const dense = classeurBrut(`<row>${'<c><v>1</v></c>'.repeat(16000)}</row>`.repeat(380));
    const ligne = '<c><v>1</v></c>'.repeat(640);
    const large = classeurBrut(Array.from({ length: 10000 }, (_, i) => `<row r="${i + 2}"><c r="A${i + 2}" t="s"><v>0</v></c>${ligne}</row>`).join(''));
    assert.ok(dense.length < MIO && large.length < MIO);
    let debut = performance.now();
    assert.equal(lireLot(dense, XLSX('F'), CODE).rows.length, 380);
    const tempsDense = performance.now() - debut;
    debut = performance.now();
    assert.equal(lireLot(large, XLSX('F'), CODE).rows.length, 10000);
    const tempsLarge = performance.now() - debut;
    // Mesuré à 1,7 s et 1,9 s (contre 4,3 s et 5,4 s avant la lecture bornée) ; la borne laisse de la marge à la CI.
    assert.ok(tempsDense < 6000 && tempsLarge < 6000, `dense ${Math.round(tempsDense)} ms, large ${Math.round(tempsLarge)} ms`);
    // Mémoire : la lecture tient dans un tas de 160 Mio (le texte de la feuille y compte pour 87 Mio) ; l'ancienne
    // lecture, qui gardait un objet par cellule, y échouait faute de mémoire.
    const dossier = mkdtempSync(join(tmpdir(), 'defar-tableur-'));
    try {
      writeFileSync(join(dossier, 'dense.xlsx'), dense);
      const script = `import { readFileSync } from 'node:fs'; import { lireLot } from ${JSON.stringify(new URL('../src/tableur/lecture.js', import.meta.url).href)};
        const r = lireLot(readFileSync(${JSON.stringify(join(dossier, 'dense.xlsx'))}), { format: 'xlsx', sheet: 'F' }, { Code: { member: 'code', type: 'text' } });
        process.stdout.write(String(r.rows.length));`;
      const r = spawnSync(process.execPath, ['--max-old-space-size=160', '--input-type=module', '-e', script], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr.slice(-500));
      assert.equal(r.stdout, '380');
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});

describe('ressources : fichiers d\'import d\'essai', () => {
  const REL = (nom) => `modules/m/imports/${nom}`;

  test('1 Mio et 2 000 lignes non vides au plus', () => {
    assert.equal(SORTES_DE_RESSOURCES['fichier-d-import'].tailleMax, MIO);
    assert.equal(SORTES_DE_RESSOURCES['fichier-d-import'].lignesMax, 2000);
    const lignes = (n) => Buffer.from(`Code\n${Array.from({ length: n - 1 }, (_, i) => `C${i}\n\n`).join('')}`);
    assert.deepEqual(controlerRessource(REL('a.csv'), lignes(2000)), []);
    assert.match(controlerRessource(REL('a.csv'), lignes(2001))[0], /2001 lignes non vides, au plus 2000/);
    assert.match(controlerRessource(REL('a.csv'), Buffer.concat([lignes(2), Buffer.alloc(MIO, 0x41)]))[0], /trop grand.*1 Mio/);
    const classeur = (n) => xlsx([{ nom: 'A', rangees: [{ cellules: ['Code'] }] }, { nom: 'B', rangees: Array.from({ length: n - 1 }, (_, i) => ({ cellules: [`C${i}`] })) }]);
    assert.deepEqual(controlerRessource(REL('a.xlsx'), classeur(2000)), []);
    assert.match(controlerRessource(REL('a.xlsx'), classeur(2001))[0], /au moins 2001 lignes non vides, au plus 2000/);
  });

  test('CSV en Windows-1252 admis (reconnu comme texte), binaire refusé, classeur illisible ou piégé refusé', () => {
    assert.equal(detecterFormat(fichier('import-windows-1252.csv')), 'csv');
    assert.deepEqual(controlerRessource(REL('categories.csv'), fichier('import-windows-1252.csv')), []);
    assert.equal(detecterFormat(fichier('import-1252-octet-non-defini.csv')), null);
    assert.equal(detecterFormat(Buffer.from([0x41, 0x01, 0xff])), null, 'ni UTF-8, ni texte Windows-1252 (caractère de contrôle)');
    assert.equal(detecterFormat(Buffer.from([0x41, 0x7f, 0xe9])), null, 'DEL (0x7F) : un caractère de contrôle');
    assert.equal(detecterFormat(Buffer.from([0x41, 0x09, 0xe9, 0x0d, 0x0a])), 'csv', 'tabulation et fins de ligne admises');
    assert.match(controlerRessource(REL('b.xlsx'), fichier('import-bombe.xlsx'))[0], /dépasse 100 Mio/);
    assert.match(controlerRessource(REL('d.xlsx'), fichier('import-doctype.xlsx'))[0], /illisible.*DOCTYPE/);
    assert.match(controlerRessource(REL('p.xlsx'), fichier('import-pas-un-classeur.xlsx'))[0], /illisible/);
    assert.deepEqual(controlerRessource(REL('t.xlsx'), fichier('import-types.xlsx')), []);
  });

  test('extraction : lignes non vides et feuilles, jamais les octets', () => {
    const x = extraireRessource(fichier('import-types.xlsx'));
    assert.deepEqual([x.format, x.lignes, x.feuilles, x.octets], ['xlsx', 11, ['Demandes', 'Lignes'], undefined]);
    assert.equal(decrireExtraction(x), 'classeur xlsx, 2 feuilles, 11 lignes, 3 Kio');
    assert.equal(extraireRessource(fichier('import-windows-1252.csv')).lignes, 3);
    assert.equal(compterLignes(fichier('import-lignes.csv')).lignes, 8);
  });
});
