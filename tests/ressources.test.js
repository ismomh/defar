// Ressources d'un projet (fichiers non JSON, docs/conception-documents.md, décision 15, sections 9 et 12, étape 3) :
// contrôles et extraction (src/ressources.js), espace et empreintes, lecture d'octets dans une transaction, dépôts
// (src/depots.js, route du studio, commande), publication du brouillon, comparateur, codes ressource-* du validateur,
// fichiers d'essai cités par les jeux de données, résolution et transport, chargement par la référence.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cheminDeRessourceValide, controlerRessource, detecterFormat, extraireRessource, lireRessourcesDuTransport, sorteDeRessource,
} from '../src/ressources.js';
import { ErreurDepot, deposer, dossierDepots, lireDepot, placerDepot, retirerDepotsNonCites } from '../src/depots.js';
import { clonerEspace, cheminDeProjetValide, ecrireEspace, fichiersRetires, ouvrirEspace, validerEspace } from '../src/espace.js';
import { empreinteEspace } from '../src/assistant/propositions.js';
import { empreintesFichiers, fichiersChanges } from '../src/empreintes.js';
import { lireOctets, transaction } from '../src/ecriture.js';
import { comparer } from '../src/comparaison.js';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { identifiantDe } from '../src/execution/magasin.js';
import { brouillonOuvert, dossierBrouillon, ouvrirBrouillon, publierBrouillon } from '../src/assistant/brouillon.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { cibleDeReference } from '../src/fabrication/cibles.js';
import { deflateSync } from 'node:zlib';
import * as PdfLib from '@pdfme/pdf-lib';
import { inventaireDe } from '../src/documents.js';
import { csv, jpeg, pdf, png, ttf } from './ressources-fictives.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const sha = (o) => createHash('sha256').update(o).digest('hex');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-ressources-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = () => {
  n += 1;
  const d = join(temporaire, `p${n}`);
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const ecrireFichier = (dossier, rel, octets) => {
  mkdirSync(join(dossier, rel, '..'), { recursive: true });
  writeFileSync(join(dossier, rel), octets);
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const ecrireJson = (f, v) => writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
const SALLES = 'modules/reservations/data/salles.json';
/** Cite un fichier d'essai pour la photo de la première salle (Baobab). */
const citerPhoto = (dossier, valeur = { resource: 'data/files/baobab.png' }) => {
  const f = join(dossier, SALLES);
  const jeu = lireJson(f);
  jeu.rows[0].photo = valeur;
  ecrireJson(f, jeu);
};
const anomalies = async (dossier) => verifierProjet(await chargerProjet(dossier, { catalogue: CATALOGUE })).anomalies;
const codes = (liste) => liste.map((a) => a.code);

describe('contrôles et extraction', () => {
  test('emplacements admis, sortes', () => {
    assert.equal(sorteDeRessource('modules/m/templates/bon.pdf'), 'gabarit');
    assert.equal(sorteDeRessource('assets/logo.png'), 'logo');
    assert.equal(sorteDeRessource('assets/polices/texte.ttf'), 'police');
    assert.equal(sorteDeRessource('modules/m/data/files/a.png'), 'fichier-d-essai');
    assert.equal(sorteDeRessource('modules/m/imports/agents.csv'), 'fichier-d-import');
    for (const rel of ['assets/sous/logo.png', 'modules/m/templates/sous/a.pdf', 'assets/.cache.png', 'modules/m/data/files/../x.png', 'assets/a\\b.png', 'modules/m/domain.json']) {
      assert.equal(cheminDeRessourceValide(rel), false, rel);
    }
    // Les métadonnées JSON ne s'écrivent jamais sous une racine de ressources.
    assert.equal(cheminDeProjetValide('assets/x.json'), false);
    assert.equal(cheminDeProjetValide('modules/m/data/files/x.json'), false);
    assert.equal(cheminDeProjetValide('modules/m/data/salles.json'), true);
  });

  test('format reconnu aux octets de tête, jamais au nom', () => {
    assert.equal(detecterFormat(png()), 'png');
    assert.equal(detecterFormat(jpeg()), 'jpeg');
    assert.equal(detecterFormat(pdf()), 'pdf');
    assert.equal(detecterFormat(ttf()), 'ttf');
    assert.equal(detecterFormat(Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>')), 'svg');
    assert.equal(detecterFormat(Buffer.from([0, 1, 2, 3, 0xff, 0xfe, 0])), null);
  });

  test('ressource-invalide : SVG, octets de tête, extension, taille, JavaScript, actions, chiffrement, XFA', () => {
    assert.deepEqual(controlerRessource('assets/logo.png', png()), []);
    assert.deepEqual(controlerRessource('modules/m/templates/bon.pdf', pdf()), []);
    assert.match(controlerRessource('assets/logo.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))[0], /SVG refusée/);
    assert.match(controlerRessource('assets/logo.png', pdf())[0], /format non admis pour un logo/);
    assert.match(controlerRessource('assets/logo.jpg', png())[0], /extension « \.jpg » ne correspond pas/);
    assert.match(controlerRessource('assets/logo.png', Buffer.concat([png(), Buffer.alloc(600 * 1024)]))[0], /trop grand.*512 Kio/);
    assert.match(controlerRessource('modules/m/templates/bon.pdf', pdf('/Names << /JavaScript 6 0 R >>'))[0], /JavaScript ou des actions \(\/JavaScript\)/);
    assert.match(controlerRessource('modules/m/data/files/a.pdf', pdf('/OpenAction 3 0 R'))[0], /\/OpenAction/);
    assert.match(controlerRessource('modules/m/templates/bon.pdf', pdf('/Encrypt 4 0 R'))[0], /chiffré/);
    assert.match(controlerRessource('modules/m/templates/bon.pdf', pdf('/AcroForm << /XFA 5 0 R >>'))[0], /XFA/);
    // Une clé dans le texte d'un flux de page ne compte pas : seuls les dictionnaires sont lus.
    const flux = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Length 20 >>\nstream\n/JavaScript ignoré\nendstream\nendobj\n%%EOF\n', 'latin1');
    assert.deepEqual(controlerRessource('modules/m/templates/bon.pdf', flux), []);
    assert.match(controlerRessource('modules/m/imports/x.csv', Buffer.alloc(0))[0], /vide/);
  });

  // Fichiers d'import d'essai (docs/conception-reprise.md, décisions 10, 11 et 18 ; étape 1 de la reprise).
  test('fichier d\'import d\'essai : 1 Mio, 2 000 lignes, windows-1252, classeur lisible', () => {
    const vecteur = (nom) => readFileSync(fileURLToPath(new URL(`./vecteurs/fichiers/${nom}`, import.meta.url)));
    const csv1252 = Buffer.from([...Buffer.from('Libell'), 0xe9, ...Buffer.from(';Prix\r\n'), 0x8c, ...Buffer.from('uvre;12 '), 0x80, 0x0d, 0x0a]);
    assert.equal(detecterFormat(csv1252), 'csv');
    assert.deepEqual(controlerRessource('modules/m/imports/a.csv', csv1252), []);
    assert.equal(extraireRessource(csv1252).lignes, 2);
    // Un octet que windows-1252 ne définit pas, ou un caractère de contrôle : ce n'est plus un texte.
    assert.equal(detecterFormat(Buffer.from([0x41, 0x81, 0x0a])), null);
    assert.equal(detecterFormat(Buffer.from([0x41, 0xe9, 0x01, 0x0a])), null);
    assert.deepEqual(controlerRessource('modules/m/imports/a.csv', Buffer.from(`N\n${'x\n'.repeat(1999)}`)), []);
    assert.match(controlerRessource('modules/m/imports/a.csv', Buffer.from(`N\n${'x\n'.repeat(2000)}`))[0], /2001 lignes, au plus 2000/);
    assert.match(controlerRessource('modules/m/imports/a.csv', Buffer.from(`N\n${'x'.repeat(1024 * 1024)}`))[0], /trop grand.*1 Mio/);
    assert.deepEqual(controlerRessource('modules/m/imports/a.xlsx', vecteur('import-types.xlsx')), []);
    const x = extraireRessource(vecteur('import-types.xlsx'));
    assert.deepEqual(x.feuilles, [{ nom: 'Demandes', lignes: 8 }, { nom: 'Lignes', lignes: 3 }, { nom: 'Cachée', lignes: 2 }]);
    assert.equal(x.lignes, 13);
    assert.match(controlerRessource('modules/m/imports/a.xlsx', vecteur('import-pas-un-classeur.xlsx'))[0], /^classeur xlsx illisible : pas de classeur/);
    // L'archive piégée pèse 100 Kio : c'est la borne de décompression qui la refuse, pas la taille.
    assert.match(controlerRessource('modules/m/imports/a.xlsx', vecteur('import-piege.xlsx'))[0], /^classeur xlsx illisible : le classeur décompressé dépasse 100 Mio/);
  });

  // Contournements relevés à la relecture de l'étape 3 : chacun rendait [] avant la lecture en jetons.
  const latin1 = (t) => Buffer.from(t, 'latin1');
  const fluxDObjets = (contenu, filtre = '/FlateDecode') => {
    const donnees = filtre === '/FlateDecode' ? deflateSync(Buffer.from(contenu, 'latin1')) : latin1(`${Buffer.from(contenu, 'latin1').toString('hex')}>`);
    return Buffer.concat([latin1(`%PDF-1.7\n1 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter ${filtre} /Length ${donnees.length} >>\nstream\n`), donnees, latin1('\nendstream\nendobj\n%%EOF\n')]);
  };
  for (const [cas, octets, motif] of [
    ['nom échappé (#xx) : action', pdf('/Open#41ction << /S /J#61vaScript /J#53 (app.alert(1)) >>'), /JavaScript ou des actions \(\/OpenAction, \/JavaScript, \/JS, \/S \/JavaScript\)/],
    ['nom échappé (#xx) : chiffrement', pdf('/Encr#79pt 4 0 R'), /chiffré/],
    ['nom échappé (#xx) : XFA', pdf('/AcroForm << /X#46A 5 0 R >>'), /XFA/],
    ['faux début de flux dans une chaîne', pdf('/Titre (xstream\n) /AA << /O << /S /JavaScript /JS (app.alert(1)) >> >> /Fin (endstream)'), /\/AA/],
    ['faux début de flux après un faux dictionnaire', pdf('/Titre (>> stream\n) /AA 7 0 R /Fin (endstream)'), /\/AA/],
    ['mot-clé stream à l\'intérieur d\'un dictionnaire', pdf('stream\n /AA 7 0 R endstream'), /\/AA/],
    ['flux d\'objets codé en ASCIIHex', fluxDObjets('3 0 << /AA 1 >>', '/ASCIIHexDecode'), /illisible : un flux d'objets est codé autrement que par \/FlateDecode seul/],
    ['flux d\'objets compressé qui porte /OpenAction', fluxDObjets('3 0 << /OpenAction 4 0 R >>'), /\/OpenAction/],
    ['action URI', pdf('/Annots [<< /Subtype /Link /A << /S /URI /URI (http://exemple.invalid/) >> >>]'), /\/S \/URI/],
    ['action Named', pdf('/X << /S /Named /N /NextPage >>'), /\/S \/Named/],
    ['objet caché dans un flux trop long', latin1(`%PDF-1.7\n1 0 obj\n<< /Length 200 >>\nstream\nabc\n5 0 obj << /OpenAct#69on 6 0 R >> endobj\n${' '.repeat(150)}\nendstream\nendobj\n%%EOF\n`), /un flux contient un en-tête d'objet/],
  ]) {
    test(`ressource-invalide, PDF par contournement : ${cas}`, () => {
      const problemes = controlerRessource('modules/m/templates/g.pdf', octets);
      assert.equal(problemes.length, 1, JSON.stringify(problemes));
      assert.match(problemes[0], motif);
    });
  }

  test('PDF sain : flux d\'objets compressé sans action, longueur indirecte', () => {
    assert.deepEqual(controlerRessource('modules/m/templates/g.pdf', fluxDObjets('3 0 << /Type /Font /Subtype /Type1 >>')), []);
    assert.deepEqual(controlerRessource('modules/m/templates/g.pdf', latin1('%PDF-1.7\n1 0 obj\n<< /Length 12 0 R >>\nstream\nBT /F1 12 Tf ET\nendstream\nendobj\n%%EOF\n')), []);
    // Un fichier d'essai PDF suit les mêmes refus d'action (le chiffrement et le XFA ne regardent que les gabarits).
    assert.match(controlerRessource('modules/m/data/files/a.pdf', pdf('/A << /S /URI /URI (http://exemple.invalid/) >>'))[0], /\/S \/URI/);
  });

  test('extraction : dimensions, famille, version, lignes ; jamais les octets', () => {
    const x = extraireRessource(png(120, 40));
    assert.equal(x.largeur, 120);
    assert.equal(x.hauteur, 40);
    assert.equal(x.octets, undefined);
    assert.deepEqual([extraireRessource(jpeg(30, 20)).largeur, extraireRessource(jpeg(30, 20)).hauteur], [30, 20]);
    assert.equal(extraireRessource(ttf('Police Fictive')).famille, 'Police Fictive');
    assert.equal(extraireRessource(pdf()).version, '1.7');
    assert.equal(extraireRessource(csv()).lignes, 2);
  });
});

describe('espace, empreintes et transaction', () => {
  test('ouvrirEspace lit les ressources en octets ; l\'empreinte suit leur contenu ; la copie partage les tampons', () => {
    const d = copie();
    const avant = ouvrirEspace(d);
    assert.equal(avant.ressources.size, 0);
    ecrireFichier(d, 'modules/reservations/data/files/baobab.png', png(4, 2, 10));
    const e1 = ouvrirEspace(d);
    assert.deepEqual([...e1.ressources.keys()], ['modules/reservations/data/files/baobab.png']);
    assert.equal(e1.ressources.get('modules/reservations/data/files/baobab.png').empreinte, sha(png(4, 2, 10)));
    assert.equal(e1.fichiers.has('modules/reservations/data/files/baobab.png'), false);
    assert.notEqual(empreinteEspace(e1), empreinteEspace(avant), 'une ressource ajoutée change l\'empreinte');
    assert.equal(empreinteEspace(avant), empreinteEspace({ ...avant, ressources: new Map() }), 'sans ressource, l\'empreinte d\'avant leur introduction');
    ecrireFichier(d, 'modules/reservations/data/files/baobab.png', png(4, 2, 20));
    const e2 = ouvrirEspace(d);
    assert.notEqual(empreinteEspace(e2), empreinteEspace(e1), 'une ressource remplacée change l\'empreinte');
    assert.deepEqual(fichiersChanges(empreintesFichiers(e1), empreintesFichiers(e2)), ['modules/reservations/data/files/baobab.png'], 'péremption par fichiers');
    const c = clonerEspace(e2);
    assert.equal(c.ressources.get('modules/reservations/data/files/baobab.png').octets, e2.ressources.get('modules/reservations/data/files/baobab.png').octets);
    c.ressources.delete('modules/reservations/data/files/baobab.png');
    assert.equal(e2.ressources.size, 1, 'la copie a sa propre table');
    assert.deepEqual(fichiersRetires(e2, c), ['modules/reservations/data/files/baobab.png']);
  });

  test('ecrireEspace écrit, remplace et ne supprime que ce qu\'on lui nomme ; emplacement non admis refusé', () => {
    const d = copie();
    const e = ouvrirEspace(d);
    const rel = 'assets/logo.png';
    e.ressources.set(rel, { octets: png(8, 8), empreinte: sha(png(8, 8)) });
    let r = ecrireEspace(e);
    assert.deepEqual(r.ecrits, [rel]);
    assert.ok(readFileSync(join(d, rel)).equals(png(8, 8)));
    r = ecrireEspace(ouvrirEspace(d));
    assert.deepEqual(r.ecrits, [], 'rien à réécrire');
    const sans = ouvrirEspace(d);
    sans.ressources.delete(rel);
    assert.deepEqual(ecrireEspace(sans).supprimes, [], 'non nommée : jamais supprimée');
    assert.deepEqual(ecrireEspace(sans, { supprimer: [rel] }).supprimes, [rel]);
    assert.equal(existsSync(join(d, rel)), false);
    const mal = ouvrirEspace(d);
    mal.ressources.set('assets/sous/logo.png', { octets: png(), empreinte: sha(png()) });
    assert.throws(() => ecrireEspace(mal), /emplacement de ressource non admis/);
  });

  test('tx.lireOctets relit un binaire écrit dans la transaction sans le corrompre', () => {
    const d = copie();
    const binaire = Buffer.from([0x89, 0xff, 0x00, 0xc3, 0x28, 0xa0]); // pas de l'UTF-8
    const rel = join(d, 'assets', 'logo.png');
    transaction(d, (tx) => {
      tx.ecrire(rel, binaire);
      assert.ok(tx.lireOctets(rel).equals(binaire), 'vu dans la transaction');
      assert.ok(lireOctets(rel).equals(binaire), 'vu par lireOctets du module');
      assert.notEqual(Buffer.from(tx.lire(rel), 'utf8').length, binaire.length, 'lire() le relit en UTF-8, ce qui le corrompt');
    });
    assert.ok(readFileSync(rel).equals(binaire));
    transaction(d, (tx) => {
      tx.supprimer(rel);
      assert.equal(tx.lireOctets(rel), null);
    });
  });
});

describe('dépôts', () => {
  test('déposer : contrôlé, gardé sous .defar/depots/<empreinte> sous le verrou, placé à l\'emplacement de sa sorte', () => {
    const d = copie();
    const r = deposer(d, png(16, 16), { sorte: 'fichier-d-essai', nom: 'baobab.png', module: 'reservations' });
    assert.equal(r.depot, sha(png(16, 16)));
    assert.equal(r.chemin, 'modules/reservations/data/files/baobab.png');
    assert.equal(r.extraction.largeur, 16);
    assert.ok(readFileSync(join(dossierDepots(d), r.depot)).equals(png(16, 16)));
    assert.ok(lireDepot(d, r.depot).equals(png(16, 16)));
    assert.equal(existsSync(join(d, '.defar', 'ecriture.verrou')), false, 'verrou rendu');
    assert.throws(() => deposer(d, Buffer.from('<svg/>'), { sorte: 'logo', nom: 'logo.svg' }), (e) => e instanceof ErreurDepot && e.code === 'depot-refuse');
    assert.throws(() => deposer(d, png(), { sorte: 'gabarit', nom: 'a.png', module: 'reservations' }), /format non admis pour un gabarit/);
    assert.throws(() => deposer(d, png(), { sorte: 'fichier-d-essai', nom: '../x.png', module: 'reservations' }), (e) => e.code === 'emplacement-non-admis');
    assert.throws(() => deposer(d, png(), { sorte: 'inconnue', nom: 'x.png' }), /sorte de ressource inconnue/);
    const e = ouvrirEspace(d);
    assert.throws(() => placerDepot(e, { depot: r.depot, chemin: r.chemin }), (x) => x instanceof ErreurDepot && /dossier du projet \(dossierProjet\)/.test(x.message), 'la racine du projet est obligatoire');
    placerDepot(e, { depot: r.depot, chemin: r.chemin, dossierProjet: d });
    assert.equal(e.ressources.get(r.chemin).empreinte, r.depot);
    assert.throws(() => placerDepot(e, { depot: sha(Buffer.from('rien')), chemin: r.chemin, dossierProjet: d }), (x) => x.code === 'depot-introuvable');
    assert.throws(() => placerDepot(e, { depot: r.depot, chemin: 'assets/polices/x.ttf', dossierProjet: d }), /ressource refusée \(police\)/);
    // Un dépôt altéré sur le disque ne se lit plus.
    writeFileSync(join(dossierDepots(d), r.depot), png(16, 16, 1));
    assert.equal(lireDepot(d, r.depot), null);
  });

  test('dépôts non cités retirés ; ceux d\'une proposition en attente gardés', () => {
    const d = copie();
    const a = deposer(d, png(2, 2), { sorte: 'logo', nom: 'logo.png' }).depot;
    const b = deposer(d, png(3, 3), { sorte: 'logo', nom: 'logo.png' }).depot;
    const retires = transaction(d, (tx) => retirerDepotsNonCites(tx, d, [{ statut: 'en attente', operations: [{ op: 'deposerLogo', depot: b }] }, { statut: 'acceptée', operations: [{ depot: a }] }]));
    assert.deepEqual(retires, [a]);
    assert.deepEqual(readdirSync(dossierDepots(d)), [b]);
  });

  test('commande npm run deposer', () => {
    const d = copie();
    const f = join(temporaire, 'logo-fictif.png');
    writeFileSync(f, png(20, 10));
    const sortie = execFileSync(process.execPath, [join(racine, 'bin/deposer.js'), d, f, '--comme', 'logo', 'logo.png'], { encoding: 'utf8' });
    assert.match(sortie, new RegExp(`Dépôt ${sha(png(20, 10))} : logo « assets/logo.png » \\(PNG, 20 × 10`));
    assert.ok(existsSync(join(dossierDepots(d), sha(png(20, 10)))));
    const refus = spawnSync(process.execPath, [join(racine, 'bin/deposer.js'), d, f, '--comme', 'gabarit', 'bon.pdf', '--module', 'reservations'], { encoding: 'utf8' });
    assert.equal(refus.status, 1);
    assert.match(refus.stderr, /dépôt refusé : format non admis pour un gabarit/);
    const sansModule = spawnSync(process.execPath, [join(racine, 'bin/deposer.js'), d, f, '--comme', 'fichier-d-essai'], { encoding: 'utf8' });
    assert.equal(sansModule.status, 2);
  });

  test('route POST /api/ressources du studio (multipart), sans octets dans la réponse', async () => {
    const d = copie();
    const studio = await demarrerStudio(d, { catalogue: CATALOGUE });
    try {
      const envoyer = async (champs, entetes = {}) => {
        const corps = new FormData();
        for (const [k, v] of Object.entries(champs)) corps.append(k, v);
        return fetch(`${studio.base}/api/ressources`, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, ...entetes }, body: corps });
      };
      let r = await envoyer({ sorte: 'fichier-d-essai', module: 'reservations', fichier: new Blob([png(5, 5)]), nom: 'baobab.png' });
      assert.equal(r.status, 200);
      const corps = await r.json();
      assert.equal(corps.depot, sha(png(5, 5)));
      assert.equal(corps.chemin, 'modules/reservations/data/files/baobab.png');
      assert.deepEqual(Object.keys(corps.extraction).sort(), ['empreinte', 'format', 'hauteur', 'largeur', 'mediaType', 'taille']);
      assert.ok(existsSync(join(dossierDepots(d), corps.depot)));
      r = await envoyer({ sorte: 'fichier-d-essai', module: 'inconnu', fichier: new Blob([png()]), nom: 'a.png' });
      assert.equal(r.status, 422);
      assert.equal((await r.json()).code, 'module-inconnu');
      r = await envoyer({ sorte: 'logo', fichier: new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>']), nom: 'logo.svg' });
      assert.equal(r.status, 422);
      assert.match((await r.json()).erreur, /SVG refusée/);
      // La taille propre à la sorte se contrôle après la lecture du corps (422) ; le corps est borné à 5 Mio plus 64 Kio (413).
      r = await envoyer({ sorte: 'logo', fichier: new Blob([Buffer.concat([png(), Buffer.alloc(600 * 1024)])]), nom: 'logo.png' });
      assert.equal(r.status, 422);
      assert.match((await r.json()).erreur, /trop grand.*512 Kio/);
      r = await envoyer({ sorte: 'gabarit', module: 'reservations', fichier: new Blob([Buffer.concat([pdf(), Buffer.alloc(5 * 1024 * 1024 + 64 * 1024)])]), nom: 'bon.pdf' });
      assert.equal(r.status, 413);
      r = await fetch(`${studio.base}/api/ressources`, { method: 'POST', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: '{}' });
      assert.equal(r.status, 415);
      r = await fetch(`${studio.base}/api/ressources`, { method: 'POST', body: new FormData() });
      assert.equal(r.status, 401, 'jeton exigé');
    } finally {
      await studio.fermer();
    }
  });
});

describe('publication du brouillon', () => {
  test('une ressource ajoutée, une remplacée et une retirée sont publiées ; les dépôts non cités sont retirés', async () => {
    const d = copie();
    ecrireFichier(d, 'assets/logo.png', png(4, 4, 1));
    ecrireFichier(d, 'modules/reservations/templates/ancien.pdf', pdf());
    const depot = deposer(d, png(4, 2, 99), { sorte: 'fichier-d-essai', nom: 'baobab.png', module: 'reservations' });
    ouvrirBrouillon(d, { catalogue: CATALOGUE });
    const copieDeTravail = dossierBrouillon(d);
    assert.ok(readFileSync(join(copieDeTravail, 'assets/logo.png')).equals(png(4, 4, 1)), 'la copie de travail porte les ressources');
    const e = ouvrirEspace(copieDeTravail, { catalogue: CATALOGUE });
    // L'espace est ouvert sur la copie de travail : le dépôt se cherche à la racine du projet, pas dans la copie.
    assert.throws(() => placerDepot(e, { depot: depot.depot, chemin: depot.chemin, dossierProjet: copieDeTravail }), (x) => x.code === 'depot-introuvable');
    placerDepot(e, { depot: depot.depot, chemin: depot.chemin, dossierProjet: d });
    e.ressources.set('assets/logo.png', { octets: png(4, 4, 2), empreinte: sha(png(4, 4, 2)) });
    e.ressources.delete('modules/reservations/templates/ancien.pdf');
    ecrireEspace(e, { supprimer: ['modules/reservations/templates/ancien.pdf'] });
    citerPhoto(copieDeTravail);
    const r = await publierBrouillon(d, { catalogue: CATALOGUE });
    assert.deepEqual(r.ecrits.filter((f) => !f.endsWith('.json')).sort(), ['assets/logo.png', 'modules/reservations/data/files/baobab.png']);
    assert.deepEqual(r.supprimes, ['modules/reservations/templates/ancien.pdf']);
    assert.ok(readFileSync(join(d, 'assets/logo.png')).equals(png(4, 4, 2)));
    assert.ok(readFileSync(join(d, depot.chemin)).equals(png(4, 2, 99)));
    assert.equal(existsSync(join(d, 'modules/reservations/templates/ancien.pdf')), false);
    assert.equal(brouillonOuvert(d), null);
    assert.ok(r.fiche.changements.some((c) => /^Dépôt du fichier d'essai « baobab\.png » du module « reservations » \(PNG, 4 × 2/.test(c)), r.fiche.changements.join('\n'));
    assert.ok(r.fiche.changements.some((c) => /^Remplacement du logo « logo\.png » : PNG, 4 × 4, \d+ o, contenu différent\.$/.test(c)));
    assert.ok(r.fiche.changements.some((c) => /^Retrait du gabarit « ancien\.pdf » du module « reservations »/.test(c)));
    assert.deepEqual(existsSync(dossierDepots(d)) ? readdirSync(dossierDepots(d)) : [], [], 'dépôt mis en place puis retiré');
  });
});

describe('comparateur', () => {
  test('parle depuis l\'extraction ; empreintes avant et après dans le détail', () => {
    const avant = { fichiers: new Map(), ressources: new Map([['assets/polices/texte.ttf', { octets: ttf('Ancienne'), empreinte: sha(ttf('Ancienne')) }]]) };
    const apres = { fichiers: new Map(), ressources: new Map([['assets/polices/texte.ttf', { octets: ttf('Nouvelle'), empreinte: sha(ttf('Nouvelle')) }]]) };
    const [c] = comparer(avant, apres);
    assert.equal(c.nature, 'modification');
    assert.equal(c.bloc, 'ressources');
    assert.match(c.resume, /^Remplacement de la police « texte\.ttf » : TrueType, police « Ancienne », \d+ o → TrueType, police « Nouvelle », \d+ o\.$/);
    assert.deepEqual(c.details, [`empreinte avant : ${sha(ttf('Ancienne'))}`, `empreinte après : ${sha(ttf('Nouvelle'))}`]);
    assert.deepEqual(comparer(avant, avant), []);
  });
});

describe('validateur : codes ressource-* et fichiers d\'essai', () => {
  test('fichier d\'essai cité par une ligne de data/ : valide, sans avertissement', async () => {
    const d = copie();
    ecrireFichier(d, 'modules/reservations/data/files/baobab.png', png(10, 10));
    citerPhoto(d);
    assert.deepEqual(await anomalies(d), []);
    // Même résultat sur l'espace en mémoire (studio).
    const { anomalies: enMemoire } = await validerEspace(ouvrirEspace(d, { catalogue: CATALOGUE }));
    assert.deepEqual(enMemoire, []);
  });

  test('ressource-introuvable', async () => {
    const d = copie();
    citerPhoto(d);
    const a = await anomalies(d);
    assert.deepEqual(codes(a), ['ressource-introuvable']);
    assert.equal(a[0].fichier, 'modules/reservations/data/salles.json');
    assert.equal(a[0].chemin, '/rows/0/photo/resource');
  });

  test('ressource-orpheline : une ressource que rien ne cite (avertissement)', async () => {
    const d = copie();
    ecrireFichier(d, 'modules/reservations/templates/bon.pdf', pdf());
    const a = await anomalies(d);
    assert.deepEqual(a.map((x) => [x.gravite, x.code, x.fichier]), [['avertissement', 'ressource-orpheline', 'modules/reservations/templates/bon.pdf']]);
    assert.match(a[0].message, /gabarit « modules\/reservations\/templates\/bon\.pdf » sans usage : aucun document ne le cite/);
  });

  for (const [cas, rel, octets, motif] of [
    ['SVG', 'assets/logo.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'), /SVG refusée/],
    ['octets de tête', 'assets/logo.png', Buffer.from('pas une image'), /format non admis pour un logo/],
    ['taille', 'modules/reservations/data/files/grand.png', Buffer.concat([png(), Buffer.alloc(1024 * 1024 + 1)]), /trop grand/],
    ['XFA', 'modules/reservations/templates/bon.pdf', pdf('/AcroForm << /XFA 5 0 R >>'), /XFA/],
    ['chiffré', 'modules/reservations/templates/bon.pdf', pdf('/Encrypt 4 0 R'), /chiffré/],
    ['JavaScript', 'modules/reservations/templates/bon.pdf', pdf('/AA << /O 7 0 R >>'), /\/AA/],
    ['emplacement', 'assets/images/logo.png', png(), /emplacement non admis/],
    ['JSON sous une racine', 'modules/reservations/templates/bon.json', Buffer.from('{}'), /format non admis pour un gabarit/],
  ]) {
    test(`ressource-invalide : ${cas}`, async () => {
      const d = copie();
      ecrireFichier(d, rel, octets);
      const a = await anomalies(d);
      assert.deepEqual(codes(a), ['ressource-invalide']);
      assert.equal(a[0].fichier, rel);
      assert.match(a[0].message, motif);
    });
  }

  for (const [cas, valeur, preparer, motif] of [
    ['valeur qui n\'est pas une citation', 'baobab.png', null, /renseigne par un fichier d'essai, \{ "resource": "data\/files\/<nom>" \}/],
    ['chemin hors de data/files', { resource: 'templates/bon.pdf' }, (d) => ecrireFichier(d, 'modules/reservations/templates/bon.pdf', pdf()), /data\/files\/ du module/],
    ['PDF pour une image', { resource: 'data/files/plan.pdf' }, (d) => ecrireFichier(d, 'modules/reservations/data/files/plan.pdf', pdf()), /une image PNG ou JPEG est attendue/],
  ]) {
    test(`fichier d'essai : ${cas}`, async () => {
      const d = copie();
      preparer?.(d);
      citerPhoto(d, valeur);
      const a = (await anomalies(d)).filter((x) => x.gravite === 'erreur');
      assert.deepEqual(codes(a), ['valeur-invalide']);
      assert.match(a[0].message, motif);
    });
  }

  test('fichier d\'essai : accept et maxSize de l\'attribut', async () => {
    const d = copie();
    const domaine = join(d, 'modules/reservations/domain.json');
    const dom = lireJson(domaine);
    dom.entities.Salle.attributes.photo = { type: 'image', accept: ['image/png'], maxSize: '1KB' };
    ecrireJson(domaine, dom);
    ecrireFichier(d, 'modules/reservations/data/files/teranga.jpg', jpeg());
    citerPhoto(d, { resource: 'data/files/teranga.jpg' });
    let a = (await anomalies(d)).filter((x) => x.gravite === 'erreur');
    assert.deepEqual(codes(a), ['valeur-invalide']);
    assert.match(a[0].message, /« photo » n'admet que image\/png : « modules\/reservations\/data\/files\/teranga\.jpg » est de type image\/jpeg/);
    const grande = Buffer.concat([png(), Buffer.alloc(2048 - png().length)]);
    ecrireFichier(d, 'modules/reservations/data/files/baobab.png', grande);
    citerPhoto(d);
    a = (await anomalies(d)).filter((x) => x.gravite === 'erreur');
    assert.deepEqual(codes(a), ['valeur-invalide']);
    assert.match(a[0].message, /« photo » admet au plus 1KB : « modules\/reservations\/data\/files\/baobab\.png » fait 2 Kio/);
  });

  // Inventaire d'un gabarit par la bibliothèque PDF (src/pdf/pdf.js, inventaire ; docs/conception-documents.md,
  // sections 14 et 16) : des octets que la lecture aux octets admet, mais que l'inventaire refuse.
  /** Gabarit fictif à deux champs texte « a » et « b », retouché par muter avant l'enregistrement. */
  const gabaritRetouche = async (muter = () => {}) => {
    const doc = await PdfLib.PDFDocument.create();
    const page = doc.addPage([300, 300]);
    const form = doc.getForm();
    const a = form.createTextField('a');
    a.addToPage(page, { x: 10, y: 10, width: 100, height: 20 });
    const b = form.createTextField('b');
    b.addToPage(page, { x: 10, y: 50, width: 100, height: 20 });
    muter({ doc, b });
    return Buffer.from(await doc.save({ useObjectStreams: false }));
  };
  for (const [cas, muter, motif] of [
    ['champ sans nom', ({ b }) => b.acroField.dict.set(PdfLib.PDFName.of('T'), PdfLib.PDFString.of('')), /un champ du gabarit n'a pas de nom/],
    ['deux champs du même nom', ({ b }) => b.acroField.dict.set(PdfLib.PDFName.of('T'), PdfLib.PDFString.of('a')), /deux champs du gabarit s'appellent « a »/],
  ]) {
    test(`ressource-invalide : inventaire du gabarit, ${cas}`, async () => {
      const d = copie();
      const octets = await gabaritRetouche(muter);
      assert.deepEqual(controlerRessource('modules/reservations/templates/bon.pdf', octets), [], 'la lecture aux octets l\'admet');
      ecrireFichier(d, 'modules/reservations/templates/bon.pdf', octets);
      const a = await anomalies(d);
      assert.deepEqual(codes(a), ['ressource-invalide']);
      assert.match(a[0].message, motif);
    });
  }

  test('ressource-invalide : actions vues par la seule bibliothèque PDF (énumération des objets)', async () => {
    // Aucun gabarit connu ne cache d'action à la lecture des octets : l'inventaire du gabarit déposé est remplacé,
    // dans le cache des inventaires (par empreinte), par celui d'un PDF qui porte une action JavaScript.
    const d = copie();
    const sain = await gabaritRetouche();
    const avecAction = await gabaritRetouche(({ doc }) => {
      doc.catalog.set(PdfLib.PDFName.of('OpenAction'), doc.context.obj({ S: 'JavaScript', JS: PdfLib.PDFString.of('app.alert(1)') }));
    });
    assert.deepEqual(inventaireDe(avecAction, sha(sain)).actions, ['/JS', '/OpenAction', '/S /JavaScript']);
    ecrireFichier(d, 'modules/reservations/templates/bon.pdf', sain);
    const a = await anomalies(d);
    assert.deepEqual(codes(a), ['ressource-invalide']);
    assert.match(a[0].message, /le gabarit contient du JavaScript ou des actions \(\/JS, \/OpenAction, \/S \/JavaScript\)/);
  });

  test('fichier d\'essai : la situation de départ d\'un scénario (given) n\'en cite pas', async () => {
    const d = copie();
    ecrireFichier(d, 'modules/reservations/data/files/baobab.png', png());
    citerPhoto(d);
    const f = join(d, 'modules/reservations/features/gerer-salles/scenarios.json');
    const doc = lireJson(f);
    doc.scenarios[0].given = [{ entity: 'Salle', rows: [{ nom: 'Kapokier', type: 'REUNION', capacite: 4, photo: { resource: 'data/files/baobab.png' } }] }];
    ecrireJson(f, doc);
    const a = (await anomalies(d)).filter((x) => x.gravite === 'erreur');
    assert.deepEqual(codes(a), ['valeur-invalide']);
    assert.match(a[0].message, /situation de départ d'un scénario \(given\) ne cite pas de fichier d'essai/);
  });

  test('fichier d\'essai : les données d\'un module du catalogue n\'en citent pas', async () => {
    const d = copie();
    const catalogue = join(temporaire, `catalogue-${n}`);
    cpSync(CATALOGUE, catalogue, { recursive: true });
    const domaine = join(catalogue, 'rh-socle/domain.json');
    const dom = lireJson(domaine);
    dom.entities.Agent.attributes.photo = { type: 'image' };
    ecrireJson(domaine, dom);
    const agents = join(catalogue, 'rh-socle/data/agents.json');
    const jeu = lireJson(agents);
    jeu.rows[0].photo = { resource: 'data/files/portrait.png' };
    ecrireJson(agents, jeu);
    const a = verifierProjet(await chargerProjet(d, { catalogue })).anomalies.filter((x) => x.gravite === 'erreur');
    assert.deepEqual(codes(a), ['valeur-invalide']);
    assert.match(a[0].message, /les jeux de données d'un module du catalogue ne citent pas de fichier d'essai/);
  });

  test('nom caché : jamais lu comme ressource, et refusé dans une citation', async () => {
    const d = copie();
    ecrireFichier(d, 'modules/reservations/data/files/.cache.png', png());
    ecrireFichier(d, 'assets/.cache.png', png());
    assert.deepEqual(await anomalies(d), [], 'ignoré, comme les fichiers JSON cachés');
    assert.equal((await chargerProjet(d, { catalogue: CATALOGUE })).ressources.size, 0);
    citerPhoto(d, { resource: 'data/files/.cache.png' });
    const a = await anomalies(d);
    assert.deepEqual(codes(a), ['valeur-invalide']);
    assert.match(a[0].message, /un fichier d'essai porte un nom visible/);
  });

  test('ressource rangée sous un module que le projet ne déclare pas', async () => {
    const d = copie();
    ecrireFichier(d, 'modules/fantome/data/files/x.png', png());
    ecrireFichier(d, 'modules/fantome/templates/g.pdf', pdf());
    // module-non-declare (avertissement de app.json) signale aussi le dossier ; la ressource, elle, est refusée.
    const sansDossier = async () => (await anomalies(d)).filter((x) => x.code !== 'module-non-declare');
    let a = await sansDossier();
    assert.deepEqual(a.map((x) => [x.code, x.fichier]), [['ressource-invalide', 'modules/fantome/data/files/x.png'], ['ressource-invalide', 'modules/fantome/templates/g.pdf']]);
    assert.match(a[0].message, /rangée sous le module « fantome », que le projet ne déclare pas/);
    // trial.json ne peut pas le citer.
    const essai = lireJson(join(d, 'trial.json'));
    essai.data = [...(essai.data ?? []), { entity: 'reservations:Salle', rows: [{ nom: 'Fictive', type: 'REUNION', capacite: 4, photo: { resource: 'modules/fantome/data/files/x.png' } }] }];
    ecrireJson(join(d, 'trial.json'), essai);
    a = await sansDossier();
    assert.deepEqual(codes(a).sort(), ['ressource-invalide', 'ressource-invalide', 'valeur-invalide']);
    assert.match(a.find((x) => x.code === 'valeur-invalide').message, /« fantome » n'est pas un module local du projet \(reservations\)/);
  });

  test('fichier d\'essai : une donnée de référence (seed) n\'en cite pas', async () => {
    const d = copie();
    ecrireFichier(d, 'modules/reservations/data/files/baobab.png', png());
    const f = join(d, SALLES);
    const jeu = lireJson(f);
    jeu.kind = 'seed';
    jeu.rows[0].photo = { resource: 'data/files/baobab.png' };
    ecrireJson(f, jeu);
    const a = (await anomalies(d)).filter((x) => x.code === 'valeur-invalide');
    assert.equal(a.length, 1);
    assert.match(a[0].message, /donnée de référence \(seed\) entre dans l'application livrée/);
  });

  test('fichier d\'essai cité par trial.json : chemin depuis la racine du projet', async () => {
    const d = copie();
    ecrireFichier(d, 'modules/reservations/data/files/teranga.jpg', jpeg(8, 4));
    const essai = lireJson(join(d, 'trial.json'));
    essai.data = [...(essai.data ?? []), { entity: 'reservations:Salle', rows: [{ nom: 'Fictive', type: 'REUNION', capacite: 4, photo: { resource: 'modules/reservations/data/files/teranga.jpg' } }] }];
    ecrireJson(join(d, 'trial.json'), essai);
    assert.deepEqual(await anomalies(d), []);
  });
});

describe('résolution, transport et chargement par la référence', () => {
  test('la citation devient { resource: <empreinte>, name, mediaType } ; la référence charge le fichier dans _files', async () => {
    const d = copie();
    ecrireFichier(d, 'modules/reservations/data/files/baobab.png', png(10, 10, 77));
    citerPhoto(d);
    const projet = await chargerProjet(d, { catalogue: CATALOGUE });
    const { modele, essai, ressources } = resoudreProjet(projet);
    const empreinte = sha(png(10, 10, 77));
    const ligne = essai.data.find((j) => j.entity === 'reservations:Salle').rows[0];
    assert.deepEqual(ligne.photo, { resource: empreinte, name: 'baobab.png', mediaType: 'image/png' });
    assert.deepEqual([...ressources.keys()], [empreinte]);
    assert.equal(ressources.get(empreinte).essaiSeulement, true);
    assert.equal(JSON.stringify(modele).includes(empreinte), false, 'le modèle livré ne cite pas les fichiers d\'essai');
    const moteur = creerMoteur(modele, { essai, ressources });
    moteur.reinitialiser();
    const salle = moteur.magasin.tous('reservations:Salle').find((s) => s.nom === 'Baobab');
    assert.equal(salle.photo.name, 'baobab.png');
    assert.equal(salle.photo.contentType, 'image/png');
    assert.equal(salle.photo.size, png(10, 10, 77).length);
    const fichier = moteur.magasin.lire('_files', salle.photo.id);
    assert.ok(Buffer.from(fichier.content, 'base64').equals(png(10, 10, 77)));
    // Identifiant déduit de l'empreinte et du nom, comme sur spring-react (FichiersDEssaiTest, Identifiants.deTexte).
    assert.equal(salle.photo.id, identifiantDe(`fichier-d-essai:${empreinte}:baobab.png`));
    const autre = creerMoteur(modele, { essai, ressources });
    autre.reinitialiser();
    assert.equal(autre.magasin.tous('reservations:Salle').find((s) => s.nom === 'Baobab').photo.id, salle.photo.id, 'même identifiant d\'un chargement à l\'autre');
    // Sans les ressources (ou altérées), le chargement est refusé.
    assert.throws(() => creerMoteur(modele, { essai }).reinitialiser(), /manque aux ressources reçues avec le modèle/);
    assert.throws(() => creerMoteur(modele, { essai, ressources: new Map([[empreinte, { octets: png() }]]) }).reinitialiser(), /altéré/);
  });

  test('même fichier cité deux fois sous le même nom : un seul dépôt dans _files, le même identifiant', async () => {
    const d = copie();
    ecrireFichier(d, 'modules/reservations/data/files/baobab.png', png(3, 3, 5));
    const f = join(d, SALLES);
    const jeu = lireJson(f);
    jeu.rows[0].photo = { resource: 'data/files/baobab.png' };
    jeu.rows[1].photo = { resource: 'data/files/baobab.png' };
    ecrireJson(f, jeu);
    const { modele, essai, ressources } = resoudreProjet(await chargerProjet(d, { catalogue: CATALOGUE }));
    const moteur = creerMoteur(modele, { essai, ressources });
    moteur.reinitialiser();
    const [baobab, fromager] = ['Baobab', 'Fromager'].map((nom) => moteur.magasin.tous('reservations:Salle').find((s) => s.nom === nom));
    assert.equal(baobab.photo.id, fromager.photo.id);
    assert.equal(moteur.magasin.tous('_files').length, 1);
  });

  test('fichier d\'essai dans une ligne de composition : résolu et chargé dans _files', async () => {
    n += 1;
    const d = join(temporaire, `p${n}`);
    cpSync(join(racine, 'examples/suivi-achats'), d, { recursive: true, filter: (x) => !/[\\/]\.defar($|[\\/])/.test(x) });
    const domaine = join(d, 'modules/achats/domain.json');
    const dom = lireJson(domaine);
    dom.entities.LigneDemande.attributes.devis = { type: 'file', label: 'Devis' };
    ecrireJson(domaine, dom);
    ecrireFichier(d, 'modules/achats/data/files/devis.pdf', pdf('', 'Devis fictif'));
    const fichierDemandes = join(d, 'modules/achats/data/demandes.json');
    const demandes = lireJson(fichierDemandes);
    const avecLignes = demandes.rows.findIndex((l) => Array.isArray(l.lignes) && l.lignes.length);
    demandes.rows[avecLignes].lignes[0].devis = { resource: 'data/files/devis.pdf' };
    ecrireJson(fichierDemandes, demandes);
    const projet = await chargerProjet(d, { catalogue: CATALOGUE });
    assert.deepEqual(verifierProjet(projet).anomalies, []);
    const { modele, essai, ressources } = resoudreProjet(projet);
    const empreinte = sha(pdf('', 'Devis fictif'));
    const ligne = essai.data.find((j) => j.entity === 'achats:DemandeAchat').rows[avecLignes].lignes[0];
    assert.deepEqual(ligne.devis, { resource: empreinte, name: 'devis.pdf', mediaType: 'application/pdf' });
    const moteur = creerMoteur(modele, { essai, ressources });
    moteur.reinitialiser();
    const fichier = moteur.magasin.lire('_files', identifiantDe(`fichier-d-essai:${empreinte}:devis.pdf`));
    assert.ok(Buffer.from(fichier.content, 'base64').equals(pdf('', 'Devis fictif')));
    assert.ok(moteur.magasin.tous('achats:LigneDemande').some((l) => l.devis?.id === fichier.id || l.devis === fichier.id));
  });

  test('npm run resoudre -- --sortie et cible de référence : ressources/<empreinte>.<extension>, relues et vérifiées', async () => {
    const d = copie();
    ecrireFichier(d, 'modules/reservations/data/files/baobab.png', png(6, 6));
    citerPhoto(d);
    const sortie = join(temporaire, `resolu-${n}`);
    const texte = execFileSync(process.execPath, [join(racine, 'bin/resoudre.js'), d, '--catalogue', CATALOGUE, '--sortie', sortie], { encoding: 'utf8' });
    assert.match(texte, /1 ressource\(s\)/);
    const empreinte = sha(png(6, 6));
    assert.deepEqual(readdirSync(join(sortie, 'ressources')), [`${empreinte}.png`]);
    assert.ok(lireRessourcesDuTransport(join(sortie, 'ressources')).get(empreinte).octets.equals(png(6, 6)));
    execFileSync(process.execPath, [join(racine, 'bin/resoudre.js'), d, '--catalogue', CATALOGUE, '--sortie', sortie, '--sans-essai'], { encoding: 'utf8' });
    assert.equal(existsSync(join(sortie, 'ressources')), false, 'sans jeu d\'essai, rien à transporter');
    const assemble = join(temporaire, `reference-${n}`);
    await cibleDeReference.assembler({ dossierProjet: d, catalogue: CATALOGUE, sortie: assemble });
    assert.deepEqual(readdirSync(join(assemble, 'ressources')), [`${empreinte}.png`]);
    writeFileSync(join(assemble, 'ressources', `${empreinte}.png`), png(6, 6, 1));
    assert.throws(() => lireRessourcesDuTransport(join(assemble, 'ressources')), /altérée/);
  });
});
