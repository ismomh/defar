// Export d'un tableau (docs/conception-rapports.md, étape 1 ; docs/execution.md, « Export d'un tableau ») :
// 1. les vecteurs de conformité (tests/vecteurs/tableau.json), que toute cible rejoue ;
// 2. le classeur relu par le lecteur du dépôt ;
// 3. la route GET /api/screens/{module}/{écran}/export : mêmes lignes et mêmes colonnes que l'écran, bornes, refus.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { canonique, nomDuFichier, verifierLignes } from '../src/execution/exports.js';
import { celluleDe, ecrireCsv, ecrireXlsx, lettres, texteXml } from '../src/tableur/ecrire-xlsx.js';
import { feuillesDuClasseur, lireXlsx } from '../src/tableur/xlsx.js';
import { ouvrirZip } from '../src/tableur/zip.js';
import { decoderCsv, enregistrementsCsv } from '../src/tableur/csv.js';

const V = JSON.parse(readFileSync(new URL('./vecteurs/tableau.json', import.meta.url), 'utf8'));
const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const projet = (nom) => demarrer(fileURLToPath(new URL(`../examples/${nom}`, import.meta.url)), { catalogue: CATALOGUE });

/** Texte long d'un vecteur : { debut, repete, fois, suite }. */
const deplier = (v) => (v !== null && typeof v === 'object' && v.repete !== undefined ? (v.debut ?? '') + v.repete.repeat(v.fois) + (v.suite ?? '') : v);

describe('vecteurs de conformité d\'un tableau exporté', () => {
  for (const v of V.valeurs) {
    test(`valeur : ${v.nom}`, () => assert.deepEqual(canonique({ fuseau: v.fuseau, modele: { enums: V.enums } }, v.membre, v.valeur), v.canonique));
  }
  for (const v of V.cellules) {
    test(`cellule : ${v.nom}`, () => {
      const attendue = v.cellule === null ? null : { ...v.cellule, ...(v.cellule.texte === undefined ? {} : { texte: deplier(v.cellule.texte) }) };
      assert.deepEqual(celluleDe({ label: 'C', ...v.colonne }, deplier(v.valeur)), attendue);
    });
  }
  for (const v of V.textes) test(`XML : ${v.nom}`, () => assert.equal(texteXml(v.texte), v.xml));
  for (const v of V.csv) test(`CSV : ${v.nom}`, () => assert.equal(ecrireCsv(v.tableau).toString('utf8'), v.texte));
  for (const v of V.noms) test(`nom du fichier : ${v.titre}`, () => assert.equal(nomDuFichier(v.titre, v.jour, v.extension), v.nom));
});

describe('classeur', () => {
  test('noms de colonnes d\'un tableur', () => assert.deepEqual([0, 25, 26, 51, 52, 701, 702].map(lettres), ['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']));

  test('relu par le lecteur du dépôt : textes hostiles intacts, types gardés, aucune formule', () => {
    const textes = V.textes.map((t) => t.texte).filter((t) => !t.includes('\ud83d'));
    const colonnes = [{ key: 'a', label: 'Texte', type: 'text' }, { key: 'b', label: 'Montant', type: 'amount', scale: 2, currency: 'XOF' }, { key: 'c', label: 'Quand', type: 'datetime' }];
    const lignes = ['=1+1', '+1', '-1', '@x', ...textes].map((t, i) => [t, i + 0.25, '2027-02-03T12:00']);
    const octets = ecrireXlsx({ columns: colonnes, rows: lignes }, [['Écran', 'Essai']]);
    assert.deepEqual(feuillesDuClasseur(octets).map((f) => f.nom), ['Données', 'À propos']);
    const lu = lireXlsx(octets, { sheet: 'Données' });
    assert.deepEqual(lu.entetes.map((e) => e.nom), ['Texte', 'Montant (XOF)', 'Quand']);
    assert.equal(lu.lignes.length, lignes.length);
    lu.lignes.forEach((l, i) => assert.deepEqual(l.cellules, [lignes[i][0].normalize('NFC').trim(), lignes[i][1], 46421.5]));
    const zip = ouvrirZip(octets);
    for (const nom of zip.noms) assert.doesNotMatch(zip.lire(nom).toString('utf8'), /<f>|<f |hyperlink|vbaProject|externalLink/, nom);
    const feuille = zip.lire('xl/worksheets/sheet1.xml').toString('utf8');
    assert.match(feuille, /state="frozen"/);
    assert.match(feuille, new RegExp(`<autoFilter ref="A1:C${lignes.length + 1}"/>`));
    assert.deepEqual(ecrireXlsx({ columns: colonnes, rows: lignes }, [['Écran', 'Essai']]), octets, 'le même tableau donne les mêmes octets');
  });

  test('un texte coupé est compté dans « À propos »', () => {
    let vues = null;
    ecrireXlsx({ columns: [{ key: 'a', label: 'A', type: 'text' }], rows: [['x'.repeat(40000)], ['y']] }, (n) => { vues = n; return []; });
    assert.equal(vues, 1);
  });

  test('sans ligne, le classeur garde son en-tête', () => {
    const lu = lireXlsx(ecrireXlsx({ columns: [{ key: 'a', label: 'A', type: 'text' }], rows: [] }, []), { sheet: 'Données' });
    assert.deepEqual([lu.entetes.map((e) => e.nom), lu.lignes.length], [['A'], 0]);
  });
});

test('refus au-delà de la borne : le nombre de lignes et ce qu\'il faut faire', () => {
  verifierLignes(20000, 20000);
  assert.throws(() => verifierLignes(48312, 20000), (e) => e.status === 422 && e.code === 'export-too-large'
    && e.message === '48\u00a0312 lignes à exporter, 20\u00a0000 au plus : ajoutez un filtre, par exemple une période');
});

describe('route export', async () => {
  const conges = await projet('conges');
  const appelDe = ({ api }) => (persona, ecran, requete = {}) => api.traiter({ methode: 'GET', chemin: `/api/screens/${ecran}/export`, requete, identifiant: persona });
  const appel = appelDe(conges);
  const valeurs = (persona, ecran, requete = {}) => { const r = appel(persona, ecran, { format: 'values', ...requete }); assert.equal(r.status, 200, JSON.stringify(r.corps)); return r.corps; };
  const refus = (...args) => { const r = appel(...args); return [r.status, r.corps?.code]; };

  test('le format d\'abord, puis l\'écran, puis le tableau', () => {
    assert.deepEqual(refus('awa', 'conges/inconnu', { format: 'pdf' }), [400, 'bad-request']);
    assert.deepEqual(refus('awa', 'conges/inconnu'), [404, 'not-found']);
    assert.deepEqual(refus('awa', 'conges/demande-service-list'), [403, 'forbidden']);
    assert.deepEqual(refus('awa', 'conges/demande-list', { table: 'inconnu' }), [404, 'not-found']);
    assert.deepEqual(refus(null, 'conges/demande-list'), [401, 'unauthenticated']);
  });

  test('mêmes lignes, même ordre que la liste de l\'écran, avec les titres du modèle', () => {
    const liste = conges.api.traiter({ methode: 'GET', chemin: '/api/data/conges/DemandeConge', requete: { screen: 'conges:demande-list', size: 200, fields: 'dateDebut' }, identifiant: 'awa' }).corps;
    const t = valeurs('awa', 'conges/demande-list');
    assert.equal(t.format, 'defar-tableau/1');
    assert.deepEqual(t.columns.map((c) => c.label), ['Type de congé', 'Date de début', 'Date de fin', 'Jours ouvrés', 'Statut']);
    assert.ok(liste.total > 0);
    assert.deepEqual([t.total, t.rows.map((r) => r[1])], [liste.total, liste.items.map((x) => x.dateDebut)]);
    assert.deepEqual(t.filters, ["Filtre de l'écran : « Mes demandes »"]);
  });

  test('filtre, recherche et tri de la personne ; le filtre se lit dans « À propos »', () => {
    const filter = JSON.stringify({ and: [{ '==': [{ var: 'statut' }, 'REFUSEE'] }, { '>=': [{ var: 'dateDebut' }, '2027-01-01'] }] });
    const t = valeurs('awa', 'conges/demande-list', { filter });
    assert.ok(t.total >= 1 && t.rows.every((r) => r[4] === 'Refusée'));
    assert.deepEqual(t.filters.slice(1), ['Statut = Refusée', 'Date de début ≥ 01/01/2027']);
    const dates = valeurs('awa', 'conges/demande-list', { sort: 'dateDebut' }).rows.map((r) => r[1]);
    assert.deepEqual(dates, [...dates].sort());
    assert.deepEqual(refus('awa', 'conges/demande-list', { filter: '{"==":[{"var":"inconnu"},1]}' }), [400, 'bad-request']);
    assert.deepEqual(refus('awa', 'conges/demande-list', { filter: '{' }), [400, 'bad-request']);
  });

  test('un enregistrement que la personne ne voit pas n\'est pas nommé par les filtres', () => {
    const agent = [...conges.moteur.magasin.tous('rh-socle:Structure')][0];
    const t = valeurs('awa', 'conges/demande-list', { filter: JSON.stringify({ '==': [{ var: 'agent.structure' }, agent.id] }) });
    assert.match(t.filters[1], /= un enregistrement que vous ne voyez pas$/);
    const illisible = valeurs('awa', 'conges/demande-list', { filter: JSON.stringify({ '!': [{ var: 'statut' }] }) });
    assert.equal(illisible.filters[1], 'filtre avancé');
  });

  test('synthèse : tous les groupes que voit la personne, mois en toutes lettres', () => {
    const { modele } = conges;
    let faites = 0;
    for (const u of conges.moteur.annuaire.keys()) {
      const persona = conges.moteur.annuaire.get(u).id;
      const meta = conges.api.traiter({ methode: 'GET', chemin: '/api/meta/app', identifiant: persona }).corps;
      for (const [ref, ecran] of Object.entries(meta.screens)) {
        for (const c of JSON.stringify(ecran.content).matchAll(/"table":\{"id":"([^"]+)"/g)) {
          const t = valeurs(persona, ref.replace(':', '/'), { table: c[1] });
          assert.equal(t.table, c[1]);
          assert.equal(t.rows.length, t.total);
          if (t.columns.some((x) => x.kind === 'group')) faites += 1;
        }
      }
    }
    assert.ok(faites > 0, 'aucune synthèse exportée');
    assert.ok(modele);
  });

  test('fichier : type, nom, contenu et feuille « À propos »', () => {
    const r = appel('awa', 'conges/demande-list');
    assert.equal(r.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.match(r.nom, /^Mes .* \d{4}-\d{2}-\d{2}\.xlsx$/);
    assert.equal(r.cache, 'no-store');
    const octets = Buffer.from(r.corps, 'base64');
    const t = valeurs('awa', 'conges/demande-list');
    assert.equal(lireXlsx(octets, { sheet: 'Données' }).lignes.length, t.total);
    const apropos = ouvrirZip(octets).lire('xl/worksheets/sheet2.xml').toString('utf8');
    for (const texte of ['Awa Diop', 'Ce fichier contient ce que cette personne pouvait voir à cet instant.', "Filtre de l'écran : « Mes demandes »"]) assert.ok(apropos.includes(texte), texte);
    const csv = appel('awa', 'conges/demande-list', { format: 'csv' });
    assert.equal(csv.type, 'text/csv;charset=utf-8');
    assert.equal(enregistrementsCsv(decoderCsv(Buffer.from(csv.corps, 'base64')), ';').length, t.total + 1);
  });

  test('bornes : refus en 422, jamais un fichier coupé', () => {
    try {
      conges.moteur.bornesDExport = { lignes: 1, colonnes: 100 };
      const r = appel('awa', 'conges/demande-list');
      assert.deepEqual([r.status, r.corps.code, r.corps.title], [422, 'export-too-large', 'Export trop volumineux']);
      conges.moteur.bornesDExport = { lignes: 100, colonnes: 2 };
      assert.deepEqual(refus('awa', 'conges/demande-list'), [422, 'export-too-large']);
    } finally {
      conges.moteur.bornesDExport = undefined;
    }
  });

  test('/api/meta/app annonce les formats écrits par le serveur', () => {
    assert.deepEqual(conges.api.traiter({ methode: 'GET', chemin: '/api/meta/app', identifiant: 'awa' }).corps.exports, ['xlsx', 'csv']);
  });

  test('cloisonnement : chacun n\'exporte que sa portée', async () => {
    const ref = await projet('epreuve-cloisonnement');
    const exporter = appelDe(ref);
    let comparees = 0;
    for (const u of ref.moteur.annuaire.values()) {
      const r = exporter(u.id, 'acces/equipement-list', { format: 'values' });
      const l = ref.api.traiter({ methode: 'GET', chemin: '/api/data/acces/Equipement', requete: { screen: 'acces:equipement-list', size: 200 }, identifiant: u.id });
      assert.equal(r.status, l.status, u.id);
      if (r.status !== 200) continue;
      assert.equal(r.corps.total, l.corps.total, u.id);
      comparees += 1;
    }
    assert.ok(comparees > 1);
  });

  test('bouton qui désigne son tableau : refusé sans la capacité exports/1', () => {
    const modele = structuredClone(conges.modele);
    assert.ok(modele.capabilities.includes('exports/1'), 'le tableau de bord de conges désigne sa synthèse');
    modele.capabilities = modele.capabilities.filter((c) => c !== 'exports/1');
    assert.throws(() => creerMoteur(modele), /sans la capacité exports\/1 : écran conges:tableau-absences/);
    modele.capabilities = [...modele.capabilities, 'exports/1'].sort();
    creerMoteur(modele);
  });
});
