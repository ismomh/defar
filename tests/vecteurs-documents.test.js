// Vecteurs de conformité des documents (tests/vecteurs/documents.json et gabarits.json ; docs/conception-documents.md,
// section 12, étape 4) : valeurs canoniques calculées par le moteur de référence depuis un modèle, un enregistrement
// et un journal, et inventaire du gabarit fictif. Toute cible les rejoue (spring-react depuis l'étape 5 : VecteursDocumentsTest, en base).
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerMoteur } from '../src/execution/moteur.js';
import { valeursCanoniques, FORMAT_DES_VALEURS } from '../src/execution/documents.js';
import { inventaireDe } from '../src/documents.js';
import { fermerLePont } from '../src/pdf/pont.js';
import { chargerLeVecteur, fichiersDesVecteurs, modeleDuVecteur } from './vecteurs/modele-documents.js';

const dossier = fileURLToPath(new URL('./vecteurs/', import.meta.url));
const documents = JSON.parse(readFileSync(join(dossier, 'documents.json'), 'utf8'));
const gabarits = JSON.parse(readFileSync(join(dossier, 'gabarits.json'), 'utf8'));
after(() => fermerLePont());

describe('vecteurs des documents : valeurs canoniques', () => {
  const fichiers = fichiersDesVecteurs(documents, dossier);
  test('noms uniques', () => {
    const noms = documents.vecteurs.map((v) => v.nom);
    assert.equal(new Set(noms).size, noms.length);
  });
  test('l\'inventaire écrit dans le modèle des vecteurs est celui du gabarit fictif', () => {
    assert.deepEqual(documents.document.inventaire.fields, gabarits.vecteurs[0].attendu.champs);
  });
  for (const v of documents.vecteurs) {
    test(v.nom, () => {
      const modele = modeleDuVecteur(documents, v, fichiers);
      const moteur = creerMoteur(modele, { implementations: new Map(), essai: null, ressources: new Map() });
      chargerLeVecteur(moteur.magasin, documents, v, fichiers);
      const ref = `vecteurs:${documents.document.entity}`;
      const enr = moteur.magasin.lire(ref, v.enregistrement);
      const { valeurs } = valeursCanoniques(moteur, 'vecteurs:fiche', ref, enr, { definitif: v.options.definitive, code: v.options.code, producedAt: v.options.producedAt });
      assert.equal(valeurs.format, FORMAT_DES_VALEURS);
      assert.equal(valeurs.definitive, v.options.definitive);
      assert.equal(valeurs.producedAt, v.options.producedAt);
      assert.equal(valeurs.template, fichiers[documents.document.gabarit].empreinte);
      const vus = Object.fromEntries(Object.keys(v.attendu).map((k) => [k, valeurs.fields[k]]));
      assert.deepEqual(vus, v.attendu);
      assert.deepEqual(Object.keys(valeurs.fields).sort(), [...new Set([...Object.keys(v.fields), ...(v.blank ?? [])])].sort(), 'un champ par champ lié ou laissé vide');
    });
  }
});

describe('vecteurs des gabarits : inventaire', () => {
  for (const v of gabarits.vecteurs) {
    test(v.nom, () => {
      const octets = readFileSync(join(dossier, v.gabarit));
      assert.equal(createHash('sha256').update(octets).digest('hex'), v.empreinte);
      assert.deepEqual(inventaireDe(octets, v.empreinte), v.attendu);
    });
  }
});
