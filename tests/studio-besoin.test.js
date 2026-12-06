// Studio : page « Besoin » (exigences et couverture par les scénarios, hypothèses), décisions de l'analyste
// sur les hypothèses (opérations confirmerHypothese / rejeterHypothese, tracées comme propositions de
// source « analyste »), vues métier d'un changement (fiches d'entité, diagrammes d'états wf-flow).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations, ErreurEdition } from '../src/edition.js';
import { verifierPourAssistant } from '../src/assistant/scenarios.js';
import { texteFlux, vuesMetier } from '../src/studio/vues.js';
import { OPERATIONS } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-besoin-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (exemple, nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

async function ouvrir(exemple, nom) {
  const dossier = copie(exemple, nom);
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(studio.base + chemin, { method: methode, headers: { 'x-defar-jeton': studio.jeton, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  return { dossier, studio, appeler };
}

describe('opérations sur les hypothèses', () => {
  const espace = ouvrirEspace(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
  test('confirmer, rejeter ; refus des cas impossibles ; l\'assistant ne décide pas', () => {
    const { espace: e1 } = appliquerOperations(espace, [{ op: 'confirmerHypothese', identifiant: 'H1' }]);
    assert.equal(e1.fichiers.get('requirements.json').assumptions[0].status, 'confirmed');
    assert.throws(() => appliquerOperations(e1, [{ op: 'confirmerHypothese', identifiant: 'H1' }]), /déjà confirmée/);
    assert.throws(() => appliquerOperations(e1, [{ op: 'rejeterHypothese', identifiant: 'H1' }]), /ne se rejette plus/);
    assert.throws(() => appliquerOperations(espace, [{ op: 'confirmerHypothese', identifiant: 'H99' }]), /n'existe pas/);
    const { espace: e2 } = appliquerOperations(espace, [{ op: 'rejeterHypothese', identifiant: 'H2', motif: 'non' }]);
    assert.ok(!e2.fichiers.get('requirements.json').assumptions.some((h) => h.id === 'H2'));
    assert.throws(() => verifierPourAssistant({ operations: [{ op: 'confirmerHypothese', identifiant: 'H1', pourquoi: 'x' }] }), ErreurEdition);
    const sansBesoin = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
    assert.throws(() => appliquerOperations(sansBesoin, [{ op: 'confirmerHypothese', identifiant: 'H1' }]), /requirements\.json absent/);
  });
});

describe('page « Besoin »', () => {
  test('exigences, couverture par les scénarios joués, décisions sur les hypothèses tracées', async () => {
    const { dossier, studio, appeler } = await ouvrir('conges', 'conges');
    try {
      const avant = (await appeler('GET', '/api/besoin')).corps;
      assert.equal(avant.present, true);
      assert.match(avant.enonce, /demandes de congés/);
      assert.equal(avant.exigences.length, 14);
      assert.equal(avant.joue, null);
      assert.ok(avant.exigences.every((e) => e.verdict === 'non jouée'));
      const e1 = avant.exigences[0];
      assert.equal(e1.elements[0].libelle, 'Entité « Demande de congé »');
      assert.deepEqual(e1.elements.slice(1).map((x) => x.libelle), ['Fonctionnalité « Saisir ses demandes »', 'Écran « Demande de congé »', 'Rôle « Demandeur »'], 'libellés métier, pas de références brutes');
      assert.ok(avant.scenarios.some((s) => s.holdout), 'l\'analyste voit les scénarios tenus à l\'écart');

      const joue = (await appeler('POST', '/api/scenarios/jouer', {})).corps;
      assert.equal(joue.joue.valide, true);
      assert.equal(joue.scenarios.length, 20);
      assert.ok(joue.scenarios.every((s) => s.ok === true), JSON.stringify(joue.scenarios.filter((s) => !s.ok)));
      assert.equal(joue.compteurs.couvertes, 14);
      assert.equal((await appeler('GET', '/api/besoin')).corps.compteurs.couvertes, 14, 'résultats gardés tant que le modèle ne change pas');
      const un = (await appeler('POST', '/api/scenarios/jouer', { scenario: 'demande-nominale' })).corps;
      assert.equal(un.scenarios.find((s) => s.id === 'conges:demande-nominale').ok, true);

      // Confirmer H1, rejeter H2 avec un motif : deux propositions de source « analyste », acceptées aussitôt.
      const c = await appeler('POST', '/api/hypotheses/H1/confirmer', {});
      assert.equal(c.status, 200, JSON.stringify(c.corps));
      const r = await appeler('POST', '/api/hypotheses/H2/rejeter', { motif: 'Le DG n\'est pas le chef des chefs de service' });
      assert.equal(r.status, 200, JSON.stringify(r.corps));
      const besoin = lireJson(join(dossier, 'requirements.json'));
      assert.equal(besoin.assumptions.find((h) => h.id === 'H1').status, 'confirmed');
      assert.ok(!besoin.assumptions.some((h) => h.id === 'H2'));
      const liste = (await appeler('GET', '/api/propositions')).corps;
      assert.deepEqual(liste.map((p) => [p.id, p.source, p.statut]), [['p2', 'analyste', 'acceptée'], ['p1', 'analyste', 'acceptée']]);
      const p2 = (await appeler('GET', '/api/propositions/p2')).corps;
      assert.match(p2.demande, /Rejeter l'hypothèse H2/);
      assert.equal(p2.operations[0].motif, 'Le DG n\'est pas le chef des chefs de service');
      assert.match(p2.lignes[0].changements[0].resume, /Hypothèse H2 retirée du besoin/);
      const apres = (await appeler('GET', '/api/besoin')).corps;
      assert.equal(apres.hypotheses.find((h) => h.id === 'H1').statut, 'confirmée');
      assert.equal(apres.compteurs.couvertes, 14, 'décider d\'une hypothèse ne change pas le comportement : les résultats restent');
      assert.equal((await appeler('POST', '/api/hypotheses/H1/rejeter', {})).status, 400);
      assert.equal((await appeler('GET', '/api/projet')).corps.validation.valide, true);
    } finally { await studio.fermer(); }
  });

  test('un projet sans requirements.json', async () => {
    const { studio, appeler } = await ouvrir('gestion-salles', 'sans-besoin');
    try {
      const b = (await appeler('GET', '/api/besoin')).corps;
      assert.equal(b.present, false);
      assert.ok(b.scenarios.length > 0);
      assert.equal((await appeler('POST', '/api/hypotheses/H1/confirmer', {})).status, 400);
    } finally { await studio.fermer(); }
  });
});

describe('vues métier', () => {
  const espace = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
  test('fiche d\'entité et diagramme d\'états avant et après, marques de wf-flow', () => {
    const ops = [
      ...OPERATIONS.slice(0, 5).map(({ pourquoi, hypothese, ...o }) => o),
      { op: 'supprimerAttribut', module: 'reservations', entite: 'Reservation', attribut: 'duree' },
      { op: 'ajouterEtat', module: 'reservations', fonctionnalite: 'reserver-salle', code: 'EXPIREE', label: 'Expirée', final: true },
      { op: 'ajouterTransition', module: 'reservations', fonctionnalite: 'reserver-salle', transition: { id: 'expirer', label: 'Expirer', from: ['SOUMISE'], to: 'EXPIREE' } },
    ];
    const { espace: apres } = appliquerOperations(espace, ops);
    const v = vuesMetier(espace, apres);
    const reservation = v.entites.find((e) => e.entite === 'Reservation');
    const marque = (n) => [...reservation.attributs, ...reservation.relations].find((a) => a.nom === n).marque;
    assert.equal(marque('motifRejet'), 'ajout');
    assert.equal(marque('commentaire'), 'modification');
    assert.equal(marque('duree'), 'suppression');
    assert.equal(marque('objet'), null);
    assert.match(reservation.attributs.find((a) => a.nom === 'commentaire').details[0], /aide/);
    assert.equal(v.entites.find((e) => e.entite === 'MotifRejet').nature, 'ajout');
    const [w] = v.workflows;
    assert.match(w.apres, /^\*Soumise ~> \+!Expirée : Expirer$/m, 'transition et état ajoutés');
    assert.match(w.apres, /^\*Soumise => \*!Rejetée : Rejeter$/m, 'transition modifiée');
    assert.match(w.avant, /^\*Soumise => \*!Rejetée : Rejeter$/m);
    assert.doesNotMatch(w.avant, /Expirée/);
    assert.deepEqual(w.etatsAjoutes, ['Expirée']);
    assert.deepEqual(w.transitions.filter((t) => t.marque).map((t) => [t.id, t.marque]), [['rejeter', 'modification'], ['expirer', 'ajout']]);
    assert.equal(texteFlux('*A > B : c'), 'A › B ∶ c');
  });
});
