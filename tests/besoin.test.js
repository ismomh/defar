// Besoin et traçabilité (requirements.json) : validation des liens exigence → éléments → scénarios,
// et renommage d'un élément jusque dans le besoin. Chaque cas part de examples/conges et y introduit
// une seule incohérence.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { ouvrirEspace, validerEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { sorteDeFichier } from '../src/references.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/conges');
const CATALOGUE = join(racine, 'examples/catalogue');
const FICHIER = 'requirements.json';

const reference = await chargerProjet(PROJET, { catalogue: CATALOGUE });
const besoin = (p) => p.requirements.document;

function verifier(mutation) {
  const projet = structuredClone(reference);
  mutation(projet);
  return verifierProjet(projet);
}

function attendre({ anomalies }, { code, chemin, gravite = 'erreur' }) {
  const retenues = anomalies.filter((a) => a.gravite === gravite);
  assert.equal(retenues.length, 1, `une seule anomalie « ${gravite} » attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  assert.deepEqual({ code: retenues[0].code, fichier: retenues[0].fichier, chemin: retenues[0].chemin }, { code, fichier: FICHIER, chemin }, formaterAnomalies(anomalies));
}

describe('requirements.json de conges', () => {
  test('est chargé, valide, et chaque exigence est reliée à des éléments et à des scénarios', () => {
    assert.ok(besoin(reference), 'requirements.json chargé');
    const r = verifierProjet(reference);
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
    for (const e of besoin(reference).requirements) {
      assert.ok(e.realizedBy?.length, `${e.id} sans élément`);
      assert.ok(e.verifiedBy?.length, `${e.id} sans scénario`);
    }
    assert.ok(besoin(reference).assumptions.some((h) => /refuser une demande à toute étape/.test(h.text)));
    assert.ok(besoin(reference).assumptions.some((h) => /étape sans valideur est passée/.test(h.text)));
  });

  test('un projet sans requirements.json n\'en dit rien', async () => {
    const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
    assert.equal(salles.requirements, null);
    assert.deepEqual(verifierProjet(salles).anomalies, []);
  });
});

describe('anomalies du besoin', () => {
  const cas = [
    ['règle inconnue', (p) => { besoin(p).requirements[4].realizedBy[0] = 'conges:rules.soldePositif'; },
      'reference-inconnue', '/requirements/4/realizedBy/0'],
    ['attribut inconnu', (p) => { besoin(p).requirements[3].realizedBy[0] = 'conges:entities.DemandeConge.attributes.nbJours'; },
      'reference-inconnue', '/requirements/3/realizedBy/0'],
    ['énumération inconnue', (p) => { besoin(p).requirements[1].realizedBy[0] = 'conges:enums.NatureConge'; },
      'reference-inconnue', '/requirements/1/realizedBy/0'],
    ['écran inconnu', (p) => { besoin(p).requirements[0].realizedBy[2] = 'conges:screens.demande-saisie'; },
      'reference-inconnue', '/requirements/0/realizedBy/2'],
    ['module inconnu', (p) => { besoin(p).requirements[0].realizedBy[0] = 'paie:entities.Bulletin'; },
      'reference-inconnue', '/requirements/0/realizedBy/0'],
    ['élément du catalogue inconnu', (p) => { besoin(p).requirements[10].realizedBy[2] = 'rh-socle:rules.memeService'; },
      'reference-inconnue', '/requirements/10/realizedBy/2'],
    ['paramètre applicatif inconnu', (p) => { besoin(p).requirements[18].realizedBy[0] = 'conges:settings.seuilDrh'; },
      'reference-inconnue', '/requirements/18/realizedBy/0'],
    ['élément mort dans une hypothèse', (p) => { besoin(p).assumptions[4].realizedBy[0] = 'conges:rules.plusDeDixJours'; },
      'reference-inconnue', '/assumptions/4/realizedBy/0'],
    ['scénario cité inexistant', (p) => { besoin(p).requirements[6].verifiedBy[1] = 'conges:refus-sans-motif'; },
      'scenario-inconnu', '/requirements/6/verifiedBy/1'],
    ['scénario d\'un autre module', (p) => { besoin(p).assumptions[0].verifiedBy[0] = 'rh-socle:drh-propre-demande'; },
      'scenario-inconnu', '/assumptions/0/verifiedBy/0'],
    ['numéro en double', (p) => { besoin(p).assumptions[0].id = 'E3'; },
      'id-en-double', '/assumptions/0/id'],
    ['hypothèse qui cite une exigence inconnue', (p) => { besoin(p).assumptions[1].requirements[0] = 'E99'; },
      'exigence-inconnue', '/assumptions/1/requirements/0'],
  ];
  for (const [libelle, mutation, code, chemin] of cas) {
    test(libelle, () => attendre(verifier(mutation), { code, chemin }));
  }

  test('une exigence sans scénario est signalée (avertissement)', () => {
    attendre(verifier((p) => { delete besoin(p).requirements[11].verifiedBy; }), { code: 'exigence-sans-scenario', chemin: '/requirements/11', gravite: 'avertissement' });
  });

  test('une hypothèse rejetée encore reliée au modèle est signalée (avertissement)', () => {
    attendre(verifier((p) => { Object.assign(besoin(p).assumptions[4], { status: 'rejected', rejectionReason: 'non' }); }), { code: 'hypothese-rejetee-en-oeuvre', chemin: '/assumptions/4', gravite: 'avertissement' });
  });

  test('une exigence reliée à aucun élément est signalée (avertissement)', () => {
    attendre(verifier((p) => { besoin(p).requirements[11].realizedBy = []; }), { code: 'exigence-non-realisee', chemin: '/requirements/11', gravite: 'avertissement' });
  });
});

describe('renommage jusque dans le besoin', () => {
  const base = ouvrirEspace(PROJET, { catalogue: CATALOGUE });

  test('requirements.json est un fichier du noyau, sans module', () => {
    assert.deepEqual(sorteDeFichier(FICHIER), { sorte: 'requirements', module: null });
  });

  const cas = [
    [{ genre: 'regle', ancien: 'soldeSuffisant', nouveau: 'soldeRespecte' }, '/requirements/4/realizedBy/0', 'conges:rules.soldeRespecte'],
    [{ genre: 'membre', entite: 'DemandeConge', ancien: 'joursOuvres', nouveau: 'nbJoursOuvres' }, '/requirements/3/realizedBy/0', 'conges:entities.DemandeConge.attributes.nbJoursOuvres'],
    [{ genre: 'entite', ancien: 'SoldeConge', nouveau: 'Solde' }, '/requirements/4/realizedBy/1', 'conges:entities.Solde'],
    [{ genre: 'role', ancien: 'drh', nouveau: 'rh' }, '/requirements/7/realizedBy/1', 'conges:roles.rh'],
    [{ genre: 'regle', ancien: 'annulable', nouveau: 'annulationPossible' }, '/assumptions/9/realizedBy/0', 'conges:rules.annulationPossible'],
  ];
  for (const [operation, pointeur, attendu] of cas) {
    test(`${operation.genre} ${operation.ancien} → ${operation.nouveau}`, async () => {
      const { espace, journal } = appliquerOperations(base, [{ op: 'renommer', module: 'conges', ...operation }]);
      assert.ok(journal[0].modifications.some((m) => m.fichier === FICHIER), 'requirements.json est mis à jour');
      const valeur = pointeur.split('/').slice(1).reduce((n, k) => n[k], espace.fichiers.get(FICHIER));
      assert.equal(valeur, attendu);
      const r = await validerEspace(espace);
      assert.deepEqual(r.anomalies.filter((a) => a.fichier === FICHIER), [], formaterAnomalies(r.anomalies));
    });
  }
});
