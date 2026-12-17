// Vecteurs de la reprise de données (tests/vecteurs/import.json) rejoués par la référence : lecteurs CSV et xlsx,
// colonnes déclarées, conversions (docs/conception-reprise.md, section 6 et décision 18 ; étape 1 de la section 15).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lireFichier, convertir, ErreurDeLot } from '../src/tableur/index.js';
import { FICHIERS } from '../scripts/fichiers-d-import-d-essai.mjs';
import { ouvrirZip } from '../src/tableur/zip.js';

const dossier = join(dirname(fileURLToPath(import.meta.url)), 'vecteurs');
const vecteurs = JSON.parse(readFileSync(join(dossier, 'import.json'), 'utf8'));

const octetsDe = (v) => {
  if (v.texte !== undefined) return Buffer.from(v.texte, 'utf8');
  if (v.base64 !== undefined) return Buffer.from(v.base64, 'base64');
  return readFileSync(join(dossier, v.fichier));
};

/** Lecture rendue sous la forme des vecteurs : { erreur } ou { date1904?, entetes, ignorees, lignes }. */
function lire(v) {
  try {
    const lu = lireFichier(octetsDe(v), v.source, { colonnes: v.colonnes ?? null });
    const sortie = { entetes: lu.entetes, ignorees: lu.ignorees, lignes: lu.lignes.map((l) => (l.erreur ? { numero: l.numero, erreur: l.erreur } : l)) };
    return v.source.format === 'xlsx' ? { date1904: lu.date1904, ...sortie } : sortie;
  } catch (e) {
    if (e instanceof ErreurDeLot) return { erreur: e.code };
    throw e;
  }
}

for (const v of [...vecteurs.csv, ...vecteurs.xlsx]) {
  test(v.nom, () => assert.deepEqual(lire(v), v.attendu));
}

test('csv : lot de 10 000 lignes admis, de 10 001 refusé (lot-trop-grand)', () => {
  const { admis, refuse, source } = vecteurs.lotTropGrand;
  const fichier = (n) => Buffer.from(`N\n${Array.from({ length: n }, (_, i) => i + 1).join('\n')}\n`);
  assert.equal(lireFichier(fichier(admis), source).lignes.length, admis);
  assert.throws(() => lireFichier(fichier(refuse), source), (e) => e instanceof ErreurDeLot && e.code === 'lot-trop-grand');
});

for (const v of vecteurs.conversions) {
  test(`conversion : ${v.nom}`, () => {
    const r = convertir(v.cellule, v.membre, v.options ?? {}, v.contexte ?? {});
    if (v.attendu.erreur) {
      assert.equal(r.erreur?.code, v.attendu.erreur, `valeur rendue : ${JSON.stringify(r.valeur)}`);
      // Confidentialité : le message ne reprend pas la valeur de la cellule (décisions 11 et 17).
      if (typeof v.cellule === 'string' && v.cellule.length > 2) assert.ok(!r.erreur.message.includes(v.cellule), r.erreur.message);
    }
    else assert.deepEqual(r, { valeur: v.attendu.valeur });
  });
}

test('les vecteurs couvrent chaque type de membre et chaque code de lot', () => {
  const types = new Set(vecteurs.conversions.map((v) => v.membre.type));
  for (const t of ['text', 'email', 'phone', 'integer', 'decimal', 'amount', 'date', 'datetime', 'time', 'boolean', 'enum', 'relation']) assert.ok(types.has(t), t);
  const codes = new Set([...vecteurs.csv, ...vecteurs.xlsx].map((v) => v.attendu.erreur).filter(Boolean));
  for (const c of ['fichier-illisible', 'encodage', 'feuille-absente', 'colonne-absente', 'colonne-en-double', 'decompression']) assert.ok(codes.has(c), c);
  assert.ok(vecteurs.lotTropGrand);
});

test('les classeurs d\'essai versés ont le contenu que produit scripts/fichiers-d-import-d-essai.mjs', () => {
  // Contenu des entrées comparé, pas les octets compressés, qui peuvent changer d'une version de zlib à l'autre.
  const contenu = (octets) => {
    const zip = ouvrirZip(octets, { decompressionMax: 200 * 1024 * 1024 });
    return zip.noms.map((n) => [n, createHash('sha256').update(zip.lire(n)).digest('hex')]);
  };
  for (const [nom, produire] of Object.entries(FICHIERS)) {
    assert.deepEqual(contenu(readFileSync(join(dossier, 'fichiers', nom))), contenu(produire()), `${nom} : relancer node scripts/fichiers-d-import-d-essai.mjs`);
  }
});
