// Références séquentielles : rejeu des vecteurs tests/vecteurs/numerotation.json par src/numerotation.js (format,
// rendu, relecture, période dans un fuseau, compteurs portés par les lignes chargées), puis le moteur de référence
// (compteur restauré à l'annulation et par une validation à blanc, chargement, attribution à la création).
// docs/conception-documents.md, section 5 ; docs/execution.md, « Références séquentielles ».
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { analyserFormat, periodeDe, rendreNumero, relireNumero, cleDeCompteur } from '../src/numerotation.js';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';
import { Magasin } from '../src/execution/magasin.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';

const vecteurs = JSON.parse(readFileSync(new URL('./vecteurs/numerotation.json', import.meta.url), 'utf8'));

describe('vecteurs numerotation.json', () => {
  test('les noms sont uniques', () => {
    const noms = Object.values(vecteurs).flat().map((v) => v.nom);
    assert.equal(new Set(noms).size, noms.length);
  });

  for (const v of vecteurs.formats) {
    test(v.nom, () => {
      const r = analyserFormat(v.format);
      if (v.invalide) assert.ok(r.probleme, `${v.format} devrait être refusé`);
      else assert.deepEqual({ probleme: r.probleme, periode: r.periode }, { probleme: null, periode: v.periode });
    });
  }
  for (const v of vecteurs.rendus) test(v.nom, () => assert.equal(rendreNumero(v.format, v.periode, v.n), v.attendu));
  for (const v of vecteurs.relectures) test(v.nom, () => assert.deepEqual(relireNumero(v.format, v.valeur), v.attendu));
  for (const v of vecteurs.periodes) test(v.nom, () => assert.equal(periodeDe(v.format, Date.parse(v.instant), v.fuseau), v.attendu));
  for (const v of vecteurs.compteurs) {
    test(v.nom, () => {
      // Rejoué par le magasin du moteur de référence : chaque ligne chargée porte son compteur (porterCompteur, le
      // maximum), puis chaque attribution avance le compteur de sa période dans une transaction (avancerCompteur).
      const magasin = new Magasin();
      const cle = (periode) => cleDeCompteur('vecteurs:Fiche', 'numero', periode);
      for (const valeur of v.charges) {
        const lu = relireNumero(v.format, valeur);
        if (lu) magasin.porterCompteur(cle(lu.periode), lu.n);
      }
      for (const a of v.attributions) {
        const periode = periodeDe(v.format, Date.parse(a.instant), v.fuseau);
        const numero = magasin.transaction(() => rendreNumero(v.format, periode, magasin.avancerCompteur(cle(periode))));
        assert.equal(numero, a.attendu, a.instant);
      }
    });
  }
});

const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const EPREUVE = fileURLToPath(new URL('../examples/epreuve-documents', import.meta.url));
const SORTIES = '/api/data/materiel/DemandeSortie';
const CLE = (periode) => cleDeCompteur('materiel:DemandeSortie', 'numero', periode);

/** Moteur d'epreuve-documents prêt (horloge du jeu d'essai, 2027), et un appel qui rend le corps d'une réussite. */
async function epreuve() {
  const ctx = await demarrer(EPREUVE, { catalogue: CATALOGUE });
  const appel = (persona, methode, chemin, corps = null) => ctx.api.traiter({ methode, chemin, corps, requete: {}, identifiant: persona });
  const ok = (persona, methode, chemin, corps) => {
    const r = appel(persona, methode, chemin, corps);
    assert.ok(r.status < 400, `${methode} ${chemin} : ${r.status} ${JSON.stringify(r.corps)}`);
    return r.corps;
  };
  let rang = 0;
  const equipement = ok('awa', 'GET', '/api/data/materiel/Equipement').items[0].id;
  const demande = (persona = 'awa') => ok(persona, 'POST', SORTIES, { reference: `ESSAI-${++rang}`, equipement, dateSortie: '2027-01-15', motif: 'Essai fictif' });
  const soumettre = (id, persona = 'awa') => ok(persona, 'POST', `${SORTIES}/${id}/transitions/soumettre`, {});
  return { ...ctx, appel, ok, demande, soumettre };
}

describe('moteur de référence', () => {
  test('création : le numéro attendu par assign reste vide ; il est attribué par la transition, n puis n + 1', async () => {
    const s = await epreuve();
    const a = s.demande();
    assert.equal(a.numero ?? null, null);
    assert.equal(s.soumettre(a.id).numero, 'DS-2027-0001');
    const b = s.demande('mariama');
    assert.equal(s.soumettre(b.id, 'mariama').numero, 'DS-2027-0002');
    assert.equal(s.moteur.magasin.compteurs.get(CLE('2027')), 2);
  });

  test('validation à blanc de la transition : aucun numéro consommé', async () => {
    const s = await epreuve();
    const a = s.demande();
    const r = s.appel('awa', 'POST', `${SORTIES}/${a.id}/transitions/soumettre/validate`, {});
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal(s.moteur.magasin.compteurs.get(CLE('2027')) ?? 0, 0);
    assert.equal(s.soumettre(a.id).numero, 'DS-2027-0001');
  });

  test('transaction annulée : le compteur est restauré', async () => {
    const s = await epreuve();
    s.soumettre(s.demande().id);
    assert.throws(() => s.moteur.magasin.transaction(() => {
      assert.equal(s.moteur.magasin.avancerCompteur(CLE('2027')), 2);
      assert.equal(s.moteur.magasin.avancerCompteur(CLE('2028')), 1);
      throw new Error('annulée');
    }), /annulée/);
    assert.equal(s.moteur.magasin.compteurs.get(CLE('2027')), 1);
    assert.equal(s.moteur.magasin.compteurs.has(CLE('2028')), false);
  });

  test('un refus suivi d\'une nouvelle soumission garde le numéro (assign ne remplit qu\'un attribut vide)', async () => {
    const s = await epreuve();
    const a = s.demande();
    s.soumettre(a.id);
    s.ok('moussa', 'POST', `${SORTIES}/${a.id}/transitions/refuser`, { values: { motifRefus: 'Pièce fictive manquante' } });
    s.ok('awa', 'POST', `${SORTIES}/${a.id}/transitions/reprendre`, {});
    assert.equal(s.soumettre(a.id).numero, 'DS-2027-0001');
    assert.equal(s.moteur.magasin.compteurs.get(CLE('2027')), 1);
  });

  test('chargement : le compteur est porté au plus grand rang lu, période par période ; une valeur hors format n\'avance rien', async () => {
    const s = await epreuve();
    const ligne = (reference, numero) => ({ reference, numero, statut: 'SOUMISE', equipement: 'VID-01', demandeur: 'A001', dateSortie: '2027-01-15', motif: 'Chargée' });
    // Deux lignes de la même période, la plus haute d'abord : le compteur garde le maximum, pas la dernière lue.
    s.moteur.charger([{ entity: 'materiel:DemandeSortie', rows: [ligne('C-1', 'DS-2027-0041'), ligne('C-4', 'DS-2027-0003'), ligne('C-2', 'DS-2026-0007'), ligne('C-3', 'LIBRE-99')] }]);
    assert.equal(s.moteur.magasin.compteurs.get(CLE('2027')), 41);
    assert.equal(s.moteur.magasin.compteurs.get(CLE('2026')), 7);
    assert.equal(s.soumettre(s.demande().id).numero, 'DS-2027-0042');
  });

  test('le numéro est en lecture seule : une écriture par l\'API est refusée', async () => {
    const s = await epreuve();
    const equipement = s.ok('awa', 'GET', '/api/data/materiel/Equipement').items[0].id;
    const corps = { reference: 'ESSAI-X', equipement, dateSortie: '2027-01-15', motif: 'Essai', numero: 'DS-2027-0999' };
    for (const chemin of [`${SORTIES}/validate`, SORTIES]) {
      const r = s.appel('awa', 'POST', chemin, corps);
      assert.equal(r.status, 403, JSON.stringify(r.corps));
      assert.equal(r.corps.code, 'attribute-not-writable');
      assert.equal(r.corps.detail, '« Numéro de sortie » ne se saisit pas');
    }
  });
});

describe('moteur de référence : période dans le fuseau de l\'application', () => {
  test('le 31 décembre à 23 h 30 UTC, il est 0 h 30 le 1er janvier à Paris : le numéro est de 2028', async () => {
    const s = await epreuve();
    const a = s.demande();
    s.moteur.horlogeFigee = Date.parse('2027-12-31T23:30:00Z');
    assert.equal(s.soumettre(a.id).numero, 'DS-2028-0001');
    assert.equal(s.moteur.magasin.compteurs.has(CLE('2027')), false);
  });
});

/** Copie temporaire d'un projet d'exemple, retouchée, puis démarrée ; la copie est retirée à la fin du test. */
async function copieDemarree(t, exemple, retoucher) {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-test-numerotation-'));
  t.after(() => rmSync(dossier, { recursive: true, force: true }));
  cpSync(fileURLToPath(new URL(`../examples/${exemple}`, import.meta.url)), dossier, { recursive: true });
  retoucher(dossier);
  const ctx = await demarrer(dossier, { catalogue: CATALOGUE });
  const appel = (persona, methode, chemin, corps = null) => ctx.api.traiter({ methode, chemin, corps, requete: {}, identifiant: persona });
  return { ...ctx, appel };
}

describe('moteur de référence : numérotation à la création (aucune action assign ne cite l\'attribut)', () => {
  /** epreuve-documents sans l'action assign de « soumettre » (retirerAttributionDeReference) : numero l'est à la création. */
  let equipement = null;
  const sansAssign = async (t) => {
    const s = await copieDemarree(t, 'epreuve-documents', (dossier) => {
      const espace = ouvrirEspace(dossier, { catalogue: CATALOGUE });
      const op = { op: 'retirerAttributionDeReference', module: 'materiel', fonctionnalite: 'demander-sortie', transition: 'soumettre', attribut: 'numero' };
      const { espace: apres } = appliquerOperations(espace, [op]);
      const fichier = 'modules/materiel/features/demander-sortie/workflow.json';
      writeFileSync(join(dossier, fichier), `${JSON.stringify(apres.fichiers.get(fichier), null, 2)}\n`);
    });
    equipement = s.appel('awa', 'GET', '/api/data/materiel/Equipement').corps.items[0].id;
    return s;
  };
  const corps = (reference, extra = {}) => ({ reference, equipement, dateSortie: '2027-01-15', motif: 'Essai fictif', ...extra });

  test('deux créations rendent DS-2027-0001 puis DS-2027-0002', async (t) => {
    const s = await sansAssign(t);
    const a = s.appel('awa', 'POST', SORTIES, corps('CR-1'));
    assert.equal(a.status, 201, JSON.stringify(a.corps));
    assert.equal(a.corps.numero, 'DS-2027-0001');
    assert.equal(s.appel('mariama', 'POST', SORTIES, corps('CR-2')).corps.numero, 'DS-2027-0002');
    assert.equal(s.moteur.magasin.compteurs.get(CLE('2027')), 2);
  });

  test('une validation à blanc de la création ne consomme rien', async (t) => {
    const s = await sansAssign(t);
    const r = s.appel('awa', 'POST', `${SORTIES}/validate`, corps('CR-1'));
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal(s.moteur.magasin.compteurs.has(CLE('2027')), false);
    assert.equal(s.appel('awa', 'POST', SORTIES, corps('CR-1')).corps.numero, 'DS-2027-0001');
  });

  test('une création refusée (422) restaure le compteur', async (t) => {
    const s = await sansAssign(t);
    assert.equal(s.appel('awa', 'POST', SORTIES, corps('CR-1')).corps.numero, 'DS-2027-0001');
    const refus = s.appel('awa', 'POST', SORTIES, corps('CR-2', { motif: null }));
    assert.equal(refus.status, 422, JSON.stringify(refus.corps));
    assert.equal(s.moteur.magasin.compteurs.get(CLE('2027')), 1);
    assert.equal(s.appel('awa', 'POST', SORTIES, corps('CR-3')).corps.numero, 'DS-2027-0002');
  });

  test('un numéro envoyé à la création est refusé (403), le compteur n\'avance pas', async (t) => {
    const s = await sansAssign(t);
    const r = s.appel('awa', 'POST', SORTIES, corps('CR-1', { numero: 'DS-2027-0001' }));
    assert.equal(r.status, 403, JSON.stringify(r.corps));
    assert.equal(r.corps.code, 'attribute-not-writable');
    assert.equal(s.moteur.magasin.compteurs.has(CLE('2027')), false);
  });
});

describe('moteur de référence : enfant de composition numéroté (écrit au nom du système, jamais par le client)', () => {
  const DEMANDES = '/api/data/acces/DemandeMateriel';
  const CLE_LIGNE = cleDeCompteur('acces:LigneMateriel', 'code', '');
  /** epreuve-cloisonnement dont LigneMateriel (composition de DemandeMateriel) porte un code numéroté « L-{n:3} ». */
  const lignesNumerotees = (t) => copieDemarree(t, 'epreuve-cloisonnement', (dossier) => {
    const chemin = join(dossier, 'modules/acces/domain.json');
    const domaine = JSON.parse(readFileSync(chemin, 'utf8'));
    domaine.entities.LigneMateriel.attributes.code = { label: 'Code de ligne', type: 'text', sequence: { format: 'L-{n:3}' } };
    writeFileSync(chemin, JSON.stringify(domaine, null, 2));
  });
  const demande = (lignes) => ({ objet: 'Essai fictif', quantite: 1, lignes });

  test('un code envoyé dans une ligne à la création est refusé (403) : le compteur n\'est ni pris ni bloqué', async (t) => {
    const s = await lignesNumerotees(t);
    const r = s.appel('lea', 'POST', DEMANDES, demande([{ designation: 'A', quantite: 1, code: 'L-001' }]));
    assert.equal(r.status, 403, JSON.stringify(r.corps));
    assert.equal(r.corps.code, 'attribute-not-writable');
    assert.equal(r.corps.detail, '« Code de ligne » ne se saisit pas');
    const suivante = s.appel('lea', 'POST', DEMANDES, demande([{ designation: 'B', quantite: 1 }, { designation: 'C', quantite: 2 }]));
    assert.equal(suivante.status, 201, JSON.stringify(suivante.corps));
    assert.deepEqual(suivante.corps.lignes.map((l) => l.code), ['L-001', 'L-002']);
  });

  test('un PATCH qui renvoie les lignes avec un autre code est refusé (403) et garde le numéro ; renvoyé tel quel, il passe', async (t) => {
    const s = await lignesNumerotees(t);
    const cree = s.appel('lea', 'POST', DEMANDES, demande([{ designation: 'A', quantite: 1 }])).corps;
    const [ligne] = cree.lignes;
    assert.equal(ligne.code, 'L-001');
    const change = s.appel('lea', 'PATCH', `${DEMANDES}/${cree.id}`, { lignes: [{ id: ligne.id, designation: 'A', quantite: 1, code: 'CHANGE' }] });
    assert.equal(change.status, 403, JSON.stringify(change.corps));
    assert.equal(change.corps.detail, '« Code de ligne » ne se modifie pas');
    assert.equal(s.moteur.magasin.lire('acces:LigneMateriel', ligne.id).code, 'L-001');
    const tel = s.appel('lea', 'PATCH', `${DEMANDES}/${cree.id}`, { lignes: [{ id: ligne.id, designation: 'A modifiée', quantite: 1, code: 'L-001' }] });
    assert.equal(tel.status, 200, JSON.stringify(tel.corps));
    assert.equal(tel.corps.lignes[0].code, 'L-001');
    assert.equal(s.moteur.magasin.compteurs.get(CLE_LIGNE), 1);
  });

  test('une écriture interne (réaction, partie à implémenter) ne pose ni ne change un numéro', async (t) => {
    const s = await lignesNumerotees(t);
    const cree = s.appel('lea', 'POST', DEMANDES, demande([{ designation: 'A', quantite: 1 }])).corps;
    const ligne = cree.lignes[0];
    assert.throws(() => s.moteur.creer(s.moteur.SYSTEME, 'acces:LigneMateriel', { designation: 'X', quantite: 1, demande: cree.id, code: 'L-009' }, { interne: true }),
      (e) => e.status === 403 && e.code === 'attribute-not-writable');
    assert.throws(() => s.moteur.modifier(s.moteur.SYSTEME, 'acces:LigneMateriel', ligne.id, { code: 'L-009' }, { interne: true }),
      (e) => e.status === 403 && e.code === 'attribute-not-writable');
    assert.equal(s.moteur.magasin.lire('acces:LigneMateriel', ligne.id).code, 'L-001');
  });
});
