#!/usr/bin/env node
// Gabarits et images fictifs des documents (docs/conception-documents.md, section 14) : produits par la bibliothèque PDF
// du dépôt (src/pdf/pont.js, creerGabaritFictif), déterministes, versés dans le projet d'épreuve et les vecteurs. Rien de
// réel n'y entre : ni formulaire, ni nom, ni signature, ni logo (le logo du projet d'épreuve est un disque percé d'un
// carré). La police du projet d'épreuve (assets/polices/texte.ttf) n'est pas produite ici : c'est DejaVu Serif, de la
// même famille et sous la même licence que la police par défaut (src/pdf/polices/LICENCE-DejaVu.txt). Les deux polices
// des vecteurs de rendu (tests/vecteurs/documents.json, « rendus ») sont la police par défaut réduite à l'ASCII et à
// « é » (scripts/polices-d-essai.mjs), l'une telle quelle, l'autre dont la licence inscrite interdit l'embarquement.
//
//   node scripts/gabarits-d-essai.mjs [--verifier]
//
// --verifier : ne réécrit rien, échoue si un fichier versé diffère de ce que le script produit.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { creerGabaritFictif, fermerLePont } from '../src/pdf/pont.js';
import { octetsDeLaPoliceParDefaut } from '../src/pdf/pdf.js';
import { policeAvecFsType, policeReduite } from './polices-d-essai.mjs';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Bon de sortie de matériel (projet d'épreuve examples/epreuve-documents). */
export const BON_DE_SORTIE = {
  titre: 'Bon de sortie de matériel (gabarit fictif)',
  pages: [{
    lignes: [
      { libelle: 'Référence', champ: { name: 'reference', type: 'text', maxLength: 20 } },
      { libelle: 'Demandeur', champ: { name: 'demandeur', type: 'text' } },
      { libelle: 'Service', champ: { name: 'service', type: 'text' } },
      { libelle: 'Équipement', champ: { name: 'equipement', type: 'text' } },
      { libelle: 'Quantité', champ: { name: 'quantite', type: 'text', largeur: 60 } },
      { libelle: 'Urgent', champ: { name: 'urgent', type: 'checkbox' } },
      { libelle: 'Priorité', champ: { name: 'priorite', type: 'radio', options: ['Haute', 'Normale', 'Basse'] } },
      { libelle: 'Date de sortie', champ: { name: 'date_sortie', type: 'text', largeur: 120 } },
      { libelle: 'Motif', champ: { name: 'motif', type: 'text', multiline: true } },
      { libelle: 'Signature du demandeur', champ: { name: 'signature_demandeur', type: 'button', largeur: 150 } },
      { libelle: 'Soumise le', champ: { name: 'date_soumission', type: 'text', largeur: 160 } },
      { libelle: 'Visa du chef de service', champ: { name: 'visa_chef', type: 'text' } },
      { libelle: 'Visé le', champ: { name: 'visa_chef_date', type: 'text', largeur: 160 } },
      { libelle: 'Signature du chef', champ: { name: 'visa_chef_signature', type: 'button', largeur: 150 } },
      { libelle: 'Visa du magasin', champ: { name: 'visa_magasin', type: 'text' } },
      { libelle: 'Décision du magasin', champ: { name: 'issue_magasin', type: 'text', largeur: 160 } },
    ],
  }, {
    lignes: [
      { libelle: 'Signature du magasin', champ: { name: 'visa_magasin_signature', type: 'button', largeur: 150 } },
      { libelle: 'Cadre réservé au magasin', champ: { name: 'cadre_reserve_magasin', type: 'text', multiline: true } },
      { libelle: 'Visa du chef, à la place de', champ: { name: 'visa_chef_pour', type: 'text' } },
      { libelle: 'Visa du magasin, à la place de', champ: { name: 'visa_magasin_pour', type: 'text' } },
      { libelle: 'Statut du document', champ: { name: 'statut_document', type: 'text' } },
      { libelle: 'Code de vérification', champ: { name: 'code', type: 'text', largeur: 160 } },
      // Lignes répétées (docs/conception-rapports.md, décision R7) : dix rangées numérotées, trois colonnes.
      ...Array.from({ length: 10 }, (_, i) => ({
        libelle: `Équipement complémentaire ${i + 1}`,
        champs: [
          { name: `complements.${i + 1}.equipement`, type: 'text', largeur: 220 },
          { name: `complements.${i + 1}.quantite`, type: 'text', x: 440, largeur: 50 },
          { name: `complements.${i + 1}.fragile`, type: 'checkbox', x: 500 },
        ],
      })),
    ],
  }],
};

/** Gabarit des vecteurs (tests/vecteurs/gabarits.json) : chaque sorte de champ, et un nom hors WinAnsi. */
export const GABARIT_DES_VECTEURS = {
  titre: 'Gabarit fictif des vecteurs',
  pages: [{
    lignes: [
      { libelle: 'Texte', champ: { name: 'texte', type: 'text', maxLength: 12 } },
      { libelle: 'Multiligne', champ: { name: 'multiligne', type: 'text', multiline: true } },
      { libelle: 'Case', champ: { name: 'case', type: 'checkbox' } },
      { libelle: 'Radio', champ: { name: 'radio', type: 'radio', options: ['Un', 'Deux'] } },
      { libelle: 'Déroulante', champ: { name: 'deroulante', type: 'dropdown', options: ['Alpha', 'Bêta'] } },
      { libelle: 'Liste', champ: { name: 'liste', type: 'list', options: ['Nord', 'Sud'] } },
      { libelle: 'Image', champ: { name: 'image', type: 'button', largeur: 120 } },
      // Nom hors WinAnsi (ŋ, U+014B) : écrit et relu en UTF-16 par toutes les bibliothèques.
      { libelle: 'Hors WinAnsi', champ: { name: 'nom_ŋ', type: 'text' } },
    ],
  }],
};

// ---- images fictives (PNG en niveaux de gris : un trait ondulé, différent par graine)
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (octets) => {
  let c = 0xffffffff;
  for (const o of octets) c = crcTable[(c ^ o) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const morceau = (type, donnees) => {
  const longueur = Buffer.alloc(4);
  longueur.writeUInt32BE(donnees.length);
  const corps = Buffer.concat([Buffer.from(type, 'latin1'), donnees]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corps));
  return Buffer.concat([longueur, corps, crc]);
};

/** Trait fictif (aucune signature réelle) : une sinusoïde de période et d'amplitude tirées de la graine. */
export function traitFictif(graine, largeur = 120, hauteur = 40) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largeur, 0);
  ihdr.writeUInt32BE(hauteur, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  const lignes = Buffer.alloc((largeur + 1) * hauteur, 255);
  for (let y = 0; y < hauteur; y += 1) lignes[y * (largeur + 1)] = 0;
  for (let x = 0; x < largeur; x += 1) {
    const y = Math.round(hauteur / 2 + (hauteur / 3) * Math.sin((x / (8 + graine)) + graine));
    for (const dy of [-1, 0, 1]) {
      const yy = Math.min(hauteur - 1, Math.max(0, y + dy));
      lignes[yy * (largeur + 1) + 1 + x] = 20;
    }
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), morceau('IHDR', ihdr), morceau('IDAT', deflateSync(lignes, { level: 9 })), morceau('IEND', Buffer.alloc(0))]);
}

/**
 * Logo fictif (aucune marque réelle) : un disque de la couleur donnée, percé d'un carré blanc, sur fond transparent ;
 * PNG RGBA de `cote` pixels de côté.
 */
export function logoFictif([r, v, b], cote = 64) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(cote, 0);
  ihdr.writeUInt32BE(cote, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  const ligne = cote * 4 + 1;
  const pixels = Buffer.alloc(ligne * cote, 0);
  const centre = (cote - 1) / 2;
  for (let y = 0; y < cote; y += 1) {
    for (let x = 0; x < cote; x += 1) {
      const o = y * ligne + 1 + x * 4;
      if (Math.hypot(x - centre, y - centre) > cote / 2 - 1) continue; // transparent
      const carre = Math.abs(x - centre) < cote / 6 && Math.abs(y - centre) < cote / 6;
      pixels.set(carre ? [255, 255, 255, 255] : [r, v, b, 255], o);
    }
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), morceau('IHDR', ihdr), morceau('IDAT', deflateSync(pixels, { level: 9 })), morceau('IEND', Buffer.alloc(0))]);
}

/** Caractères de la police réduite des vecteurs de rendu : l'ASCII imprimable et « é » (ni « ç », ni « ê », ni « ’ »). */
export const CARACTERES_DE_LA_POLICE_REDUITE = `${Array.from({ length: 95 }, (_, i) => String.fromCharCode(0x20 + i)).join('')}é`;

const FICHIERS = () => ({
  'examples/epreuve-documents/assets/logo.png': logoFictif([0x7a, 0x3e, 0x12]),
  'examples/epreuve-documents/modules/materiel/templates/bon-de-sortie.pdf': creerGabaritFictif(BON_DE_SORTIE),
  'examples/epreuve-documents/modules/materiel/data/files/specimen-a001.png': traitFictif(1),
  'examples/epreuve-documents/modules/materiel/data/files/specimen-a002.png': traitFictif(2),
  'tests/vecteurs/fichiers/gabarit-fictif.pdf': creerGabaritFictif(GABARIT_DES_VECTEURS),
  'tests/vecteurs/fichiers/image-fictive.png': traitFictif(3, 60, 20),
  'tests/vecteurs/fichiers/police-reduite.ttf': policeReduite(octetsDeLaPoliceParDefaut(), CARACTERES_DE_LA_POLICE_REDUITE),
  'tests/vecteurs/fichiers/police-restreinte.ttf': policeAvecFsType(policeReduite(octetsDeLaPoliceParDefaut(), CARACTERES_DE_LA_POLICE_REDUITE), 0x0002),
});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const verifier = process.argv.includes('--verifier');
  const ecarts = [];
  for (const [rel, octets] of Object.entries(FICHIERS())) {
    const chemin = join(racine, rel);
    if (verifier) {
      if (!existsSync(chemin) || !readFileSync(chemin).equals(Buffer.from(octets))) ecarts.push(rel);
      continue;
    }
    mkdirSync(dirname(chemin), { recursive: true });
    writeFileSync(chemin, octets);
    console.log(`${rel} (${octets.length} octets)`);
  }
  fermerLePont();
  if (ecarts.length) {
    console.error(`fichiers différents de ce que produit le script : ${ecarts.join(', ')}`);
    process.exit(1);
  }
}
