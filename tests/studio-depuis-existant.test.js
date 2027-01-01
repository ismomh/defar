// Objet repris d'un tableau ou d'un formulaire PDF (src/studio/depuis-existant.js) : ce qui est lu, ce qui est deviné et
// pourquoi, puis des opérations qui donnent un projet valide, sans qu'aucune valeur lue n'y entre, hors les choix d'une liste.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deposer } from '../src/depots.js';
import { proposer } from '../src/edition.js';
import { ouvrirEspace } from '../src/espace.js';
import { creerGabaritFictif } from '../src/pdf/pont.js';
import { lireDesLignes, contexteDe, devinerColonne, intituleDe, lireLExistant, lireTableau, preparerObjet } from '../src/studio/depuis-existant.js';
import { ecrireXlsx } from '../src/tableur/ecrire-xlsx.js';

const dossier = mkdtempSync(join(tmpdir(), 'defar-existant-'));
cpSync('examples/gestion-salles', dossier, { recursive: true });
after(() => rmSync(dossier, { recursive: true, force: true }));
const espace = ouvrirEspace(dossier, { catalogue: 'examples/catalogue' });
const contexte = contexteDe(espace, 'reservations');
const lire = (demande) => lireLExistant(espace, { module: 'reservations', ...demande }, { dossierProjet: dossier });
const preparer = (demande) => preparerObjet(espace, { module: 'reservations', ...demande }, { catalogue: 'examples/catalogue' });

const LONG = 'Le récepteur s\'éteint après quelques minutes. '.repeat(4).trim();
const TABLEAU = ['N° inventaire\tDésignation\tCatégorie\tSalle\tAcheté le\tValeur (FCFA)\tEn panne\tObs.',
  ...Array.from({ length: 14 }, (_, i) => [`EQ-${1000 + i}`, `Appareil ${i}`, ['Vidéo', 'Son', 'Mobilier'][i % 3], i % 5 ? 'Baobab' : '', `${String(10 + i).padStart(2, '0')}/03/2025`, `${450 + i} 000`, i % 4 ? 'non' : 'oui', i ? '' : LONG].join('\t'))].join('\n');
const sorte = (titre, ...cellules) => { const r = devinerColonne(titre, cellules, contexte); return r.sorte.type ?? Object.keys(r.sorte)[0]; };

test('un tableau collé : chaque colonne reçoit une sorte, avec sa raison', () => {
  const r = lire({ texte: TABLEAU });
  assert.equal(r.lignes, 14);
  assert.deepEqual(r.colonnes.map((c) => [c.label, c.sorte, c.requis, Boolean(c.devine)]), [
    ['Numéro d\'inventaire', { type: 'text' }, true, false],
    ['Désignation', { type: 'text' }, true, false],
    ['Catégorie', { nouvelleListe: true }, true, true],
    ['Salle', { lien: 'Salle' }, false, true],
    ['Acheté le', { type: 'date' }, true, false],
    ['Valeur', { type: 'amount' }, true, false],
    ['En panne', { type: 'boolean' }, true, false],
    ['Observations', { type: 'text', multiline: true }, false, true],
  ]);
  assert.equal(r.colonnes[2].raison, '3 valeurs qui reviennent : Vidéo, Son, Mobilier');
  assert.deepEqual(r.colonnes[2].valeurs, ['Vidéo', 'Son', 'Mobilier']);
  assert.ok(!JSON.stringify(r).includes('EQ-1000') && !JSON.stringify(r).includes('récepteur'), 'aucune autre valeur ne revient');
});

test('règles de devinette', () => {
  assert.equal(sorte('Contact', 'a@b.fr', 'c.d@e.org'), 'email');
  assert.equal(sorte('Site', 'https://exemple.org'), 'url');
  assert.equal(sorte('Tél.', '77 000 00 00', '33 800 00 00'), 'phone');
  assert.equal(sorte('Code postal', '01230', '75001'), 'text', 'un zéro de tête ne se perd pas');
  assert.equal(sorte('Matricule', '1201', '1202'), 'text');
  assert.equal(sorte('Âge', '12', '40'), 'integer');
  assert.equal(sorte('Taille', '1,75', '2'), 'decimal');
  assert.equal(sorte('Coût', '1.250.000', '30.000.000'), 'amount');
  assert.equal(sorte('Ouverture', '08:30', '9h15'), 'time');
  assert.equal(sorte('Passage', '12/03/2025 08:30'), 'datetime');
  assert.equal(sorte('Naissance', '2025-03-12', '2024-12-01'), 'date');
  assert.equal(sorte('Naissance', '45/45/2025'), 'text');
  assert.equal(sorte('Date de sortie', 45000, 45001), 'date', 'un classeur garde une date comme un nombre');
  assert.equal(sorte('Quantité', 45000, 45001), 'integer');
  assert.equal(sorte('Demandeur', 'Une personne'), 'lien');
  assert.equal(devinerColonne('Demandeur', [], contexte).sorte.lien, 'rh-socle:Agent');
  assert.equal(sorte('Date du besoin'), 'date');
  assert.equal(sorte('Remarque'), 'text');
  const ambigu = devinerColonne('Acheté', ['01/02/2025', '03/04/2025'], contexte);
  assert.deepEqual([ambigu.sorte.type, ambigu.devine, ambigu.raison], ['date', true, '2 dates, lues jour en premier']);
  const croix = devinerColonne('Urgent', ['x', null, 'x'], contexte);
  assert.deepEqual([croix.sorte.type, croix.requis], ['boolean', false]);
  // Une liste du module qui a déjà ces valeurs est reprise.
  const l = contexte.listes[0];
  const connue = devinerColonne('Peu importe', [...l.valeurs, ...l.valeurs, ...l.valeurs], contexte);
  assert.equal(connue.sorte.enum, l.nom);
});

test('un titre devient un nom à l\'écran', () => {
  assert.deepEqual(['ref_demande', 'date_besoin', 'nomDemandeur', 'Qté', 'N° de série', 'Prix (€)', 'NOM', 'type_travaux', 'Montant *'].map(intituleDe),
    ['Référence de demande', 'Date de besoin', 'Nom demandeur', 'Quantité', 'Numéro de série', 'Prix', 'NOM', 'Type de travaux', 'Montant']);
});

test('CSV et Excel : séparateur, encodage, feuilles, ligne de présentation, titres en double', () => {
  const b64 = (o) => Buffer.from(o).toString('base64');
  const csv = lireTableau({ fichier: { nom: 'a.csv', contenu: b64(Buffer.from('Inventaire;;\nNom;Prix;Prix\n"Table; ronde";12,5;3\n', 'latin1')) } }, contexte);
  assert.deepEqual(csv.colonnes.map((c) => [c.titre, c.label, c.sorte.type]), [['Nom', 'Nom', 'text'], ['Prix', 'Prix', 'amount'], ['Prix (2)', 'Prix (2)', 'amount']].map((x, i) => (i === 2 ? [x[0], csv.colonnes[2].label, x[2]] : x)));
  assert.equal(new Set(csv.colonnes.map((c) => c.label)).size, 3);
  const classeur = ecrireXlsx({ columns: [{ key: 'n', label: 'Nom', type: 'text' }, { key: 'd', label: 'Date de sortie', type: 'date' }], rows: [['Perceuse', '2025-03-12']] }, [['Écran', 'Essai']]);
  const x = lireTableau({ fichier: { nom: 'a.xlsx', contenu: b64(classeur) } }, contexte);
  assert.deepEqual([x.feuille, x.feuilles, x.colonnes.map((c) => c.sorte.type)], ['Données', ['Données', 'À propos'], ['text', 'date']]);
  const autre = lireTableau({ fichier: { nom: 'a.xlsx', contenu: b64(classeur) }, feuille: 'À propos', titres: false }, contexte);
  assert.deepEqual(autre.colonnes.map((c) => c.titre), ['Colonne 1', 'Colonne 2']);
  assert.throws(() => lire({ texte: '  ' }), /collez les cellules/);
  assert.throws(() => lire({ fichier: { nom: 'a.xls', contenu: b64(Buffer.from('d0cf11e0a1b11ae1', 'hex')) } }), /\.xlsx/);
  assert.throws(() => lire({ fichier: { nom: 'a.xlsx', contenu: b64(Buffer.from('PK\u0003\u0004rien')) } }), (e) => e.status === 422);
});

/** Ce que la page ferait de la lecture, sans rien changer : noms techniques et codes. */
const choixDe = (colonnes) => colonnes.filter((c) => c.pris).map((c, i) => ({ ...c, nom: `membre${i}`, ...(c.sorte.nouvelleListe ? { liste: `Liste${i}`, choixDuChamp: c.valeurs, valeurs: c.valeurs.map((v, k) => ({ code: `V${k}`, label: v })) } : {}) }));

test('le tableau devient un objet, ses écrans et ses hypothèses, sans rien de cassé ni aucun droit', async () => {
  const { colonnes } = lire({ texte: TABLEAU });
  const r = await preparer({ objet: { nom: 'Equipement', label: 'Équipement', pluriel: 'Équipements' }, lignes: choixDe(colonnes), ecrans: true });
  assert.deepEqual([r.refus, r.remarques], [null, []]);
  const p = await proposer(espace, r.operations);
  assert.deepEqual(p.introduites.filter((a) => a.gravite === 'erreur'), []);
  const e = p.espace.fichiers.get('modules/reservations/domain.json').entities.Equipement;
  assert.equal(e.display, 'membre1', 'une fiche se nomme par sa désignation, pas par son numéro');
  assert.deepEqual(e.relations, { membre3: { kind: 'manyToOne', target: 'Salle', label: 'Salle' } });
  assert.equal([...p.espace.fichiers.keys()].filter((f) => f.includes('/equipements/screens/')).length, 2);
  assert.deepEqual(p.espace.fichiers.get('modules/reservations/roles.json'), espace.fichiers.get('modules/reservations/roles.json'));
  const hypotheses = r.operations.filter((o) => o.op === 'ajouterHypothese');
  assert.equal(hypotheses.length, 3);
  assert.match(hypotheses[1].texte, /« Salle » de « Équipement » est un lien vers « Salle » \(deviné : même nom/);
  assert.ok(!JSON.stringify(r.operations).includes('EQ-1000'));
});

test('un choix qui ne tient pas est un refus, sur sa ligne', async () => {
  const objet = { nom: 'Equipement', label: 'Équipement', pluriel: 'Équipements' };
  const ligne = { titre: 'A', nom: 'a', label: 'A', sorte: { type: 'text' } };
  assert.match((await preparer({ objet, lignes: [] })).refus.message, /au moins un renseignement/);
  assert.equal((await preparer({ objet, lignes: [{ ...ligne, label: ' ' }] })).refus.champ, 'A');
  assert.match((await preparer({ objet, lignes: [{ ...ligne, sorte: { lien: 'Salle' } }] })).refus.message, /qui ne soit pas un lien/);
  assert.match((await preparer({ objet: { ...objet, nom: 'Salle' }, lignes: [ligne] })).refus.message, /existe déjà/);
  await assert.rejects(preparer({ objet, lignes: [{ ...ligne, nom: '../x' }] }), /lignes/);
  await assert.rejects(preparer({ module: 'absent', objet, lignes: [ligne] }), (e) => e.status === 404);
});

test('un formulaire PDF : ses champs, ses visas, puis le document lié', async () => {
  const pdf = creerGabaritFictif({ titre: 'Demande de travaux', pages: [{ lignes: [
    { libelle: 'Référence', champ: { name: 'ref_demande', type: 'text' } },
    { libelle: 'Demandeur', champ: { name: 'nom_demandeur', type: 'text' } },
    { libelle: 'Date', champ: { name: 'date_besoin', type: 'text' } },
    { libelle: 'Travaux', champ: { name: 'type_travaux', type: 'dropdown', options: ['Électricité', 'Peinture'] } },
    { libelle: 'Motif', champ: { name: 'motif', type: 'text', multiline: true } },
    { libelle: 'Urgent', champ: { name: 'urgent', type: 'checkbox' } },
    { libelle: 'Article', champs: [{ name: 'article_1', type: 'text', largeur: 100 }, { name: 'article_2', type: 'text', largeur: 100, x: 300 }] },
    { libelle: 'Visa', champ: { name: 'visa_chef', type: 'button' } },
  ] }] });
  const { depot } = deposer(dossier, pdf, { sorte: 'gabarit', nom: 'demande-de-travaux.pdf', module: 'reservations' });
  const { colonnes, pages } = lire({ depot });
  assert.deepEqual(colonnes.map((c) => [c.label, c.sorte, c.pris]), [
    ['Référence de demande', { type: 'text' }, true], ['Demandeur', { lien: 'rh-socle:Agent' }, true], ['Date de besoin', { type: 'date' }, true],
    ['Type de travaux', { nouvelleListe: true }, true], ['Motif', { type: 'text', multiline: true }, true], ['Urgent', { type: 'boolean' }, true],
    ['Article 1', { type: 'text' }, false], ['Article 2', { type: 'text' }, false], ['Visa chef', { visa: true }, true],
  ]);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].champs.length, colonnes.length);
  assert.ok(pages[0].cadre[2] > 500);
  const r = await preparer({ objet: { nom: 'DemandeTravaux', label: 'Demande de travaux', pluriel: 'Demandes de travaux' }, lignes: choixDe(colonnes), vides: ['article_1', 'article_2'], ecrans: true, document: { depot, fichier: 'Demande de travaux.pdf' } });
  assert.deepEqual([r.refus, r.remarques], [null, []]);
  const p = await proposer(espace, r.operations);
  assert.deepEqual(p.introduites.map((a) => a.code), ['fonctionnalite-sans-role'], 'aucun droit : c\'est à l\'analyste de le donner');
  const d = p.espace.fichiers.get('modules/reservations/documents.json').documents['demande-de-travaux'];
  assert.deepEqual([Object.keys(d.fields).length, d.blank], [6, ['visa_chef', 'article_1', 'article_2']]);
  assert.deepEqual(d.fields.type_travaux, { value: 'membre3', options: { V0: 'Électricité', V1: 'Peinture' } });
  assert.ok(r.operations.some((o) => o.op === 'ajouterHypothese' && /étape de validation/.test(o.texte)));
  // Un PDF sans champ se dit, sans erreur.
  const nu = deposer(dossier, creerGabaritFictif({ titre: 'Rien', pages: [{ lignes: [] }] }), { sorte: 'gabarit', nom: 'rien.pdf', module: 'reservations' });
  assert.deepEqual(lire({ depot: nu.depot }).colonnes, []);
});

test('les lignes du tableau peuvent devenir des enregistrements d\'essai, si on le demande', async () => {
  const texte = 'Nom\tZone\tTaux\tOuvert le\nSénégal\tUEMOA\t45 000\t03/01/2027\nFrance\tEurope\tbeaucoup\t04/01/2027\nGhana\tCEDEAO\t60 000\t32/01/2027';
  const { colonnes } = lire({ texte });
  // Une colonne que l'analyste change en liste rend ses valeurs, et elle seule.
  assert.equal(colonnes[1].valeurs, undefined);
  assert.deepEqual(lire({ texte, valeursDe: 'Zone' }), { valeurs: ['UEMOA', 'Europe', 'CEDEAO'] });
  const lignes = choixDe(colonnes).map((c) => (c.titre === 'Zone' ? { ...c, sorte: { nouvelleListe: true }, liste: 'Zone', valeurs: ['UEMOA', 'Europe', 'CEDEAO'].map((label) => ({ code: label.toUpperCase(), label })) } : c.titre === 'Taux' ? { ...c, sorte: { type: 'amount' }, requis: true } : c.titre === 'Ouvert le' ? { ...c, sorte: { type: 'date' }, requis: false } : c));
  const demande = { module: 'reservations', objet: { nom: 'Pays', label: 'Pays', pluriel: 'Pays' }, lignes, ecrans: false };
  const sans = await preparerObjet(espace, demande, { catalogue: 'examples/catalogue' });
  assert.ok(!JSON.stringify(sans.operations).includes('Sénégal'));
  const r = await preparerObjet(espace, { ...demande, essai: { texte } }, { catalogue: 'examples/catalogue' });
  assert.equal(r.refus, null);
  const ajouts = r.operations.filter((o) => o.op === 'ajouterEnregistrement').map((o) => o.valeurs);
  const nomDe = (titre) => lignes.find((l) => l.titre === titre).nom;
  assert.deepEqual(ajouts[0], { _ref: 'senegal', [nomDe('Nom')]: 'Sénégal', [nomDe('Zone')]: 'UEMOA', [nomDe('Taux')]: 45000, [nomDe('Ouvert le')]: '2027-01-03' });
  assert.equal(ajouts.length, 2);
  assert.match(r.remarques[0], /^Lignes laissées de côté \(1\) : ligne 2, Taux : « beaucoup » n'est pas un nombre/);
  assert.match(r.remarques[1], /^Cases laissées vides \(1\) : ligne 3, Ouvert le : « 32\/01\/2027 » n'est pas une date/);
});

test('des lignes collées sur un objet cherchent le champ de leur titre, et disent ce qu\'elles laissent', () => {
  const r = lireDesLignes(espace, { module: 'reservations', entite: 'Salle', texte: 'nom;Type;Capacité;Inconnu\nNguer;réunion;12;x\nCaïlcédrat;réunion;;y' });
  assert.deepEqual(r.colonnes.map((c) => c.champ), ['nom', 'type', 'capacite', null]);
  assert.deepEqual([r.operations.length, r.operations[0].op, r.operations[0].valeurs.capacite], [1, 'ajouterEnregistrement', 12]);
  assert.match(r.ecartees[0].raison, /manque$/);
  assert.throws(() => lireDesLignes(espace, { module: 'reservations', entite: 'Absent', texte: 'a' }), /n'existe pas/);
});
