// Projet d'épreuve du chantier 14 (examples/guichet-epreuve, analyse-pilote-formulaires.md, section 6) :
// modèle fictif à l'échelle d'une vraie application, valide sans anomalie, résolu, aux tailles visées,
// et dont tous les scénarios passent sur le moteur de référence.
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/guichet-epreuve');
const CATALOGUE = join(racine, 'examples/catalogue');
const LOCAUX = ['guichet', 'personnel', 'sante', 'finances', 'acces', 'moyens', 'monetique'];

const local = (nom) => LOCAUX.includes(nom.split(':')[0]);
// Membres communs à tous les formulaires (option A), et membres partagés par plusieurs d'entre eux.
const COMMUNS = ['statut', 'dateSoumission', 'motif', 'piece', 'motifRefus', 'observations', 'dateTraitement', 'intitule', 'demandeur', 'agentTraitant'];
const PARTAGES = ['fiche', 'siteVisite'];
// Énumérations recopiées dans plusieurs modules (un stateField de business-lifecycle ne lit que les
// énumérations de son module) : les copies doivent rester identiques.
const COPIES = { StatutDemande: ['personnel', 'sante', 'finances', 'acces', 'moyens', 'monetique'], Site: ['guichet', 'sante', 'acces', 'moyens'] };

/** Déclaration résolue d'un membre, comparable d'un module à l'autre (énumération sans son module). */
const declaration = (m, { sansCalcul = false } = {}) => {
  const { computed, description, ...reste } = m;
  if (reste.enum) reste.enum = reste.enum.split(':').pop();
  return sansCalcul ? reste : { ...reste, computed };
};

describe('projet d\'épreuve du chantier 14 (guichet de formulaires, fictif)', () => {
  let projet;
  let resolu;
  before(async () => {
    projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    resolu = resoudreProjet(projet);
  });

  test('projet valide, sans erreur ni avertissement', () => {
    const { anomalies } = verifierProjet(projet);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
  });

  test('résolu en defar-modele/2 pour le seul suivi de rh-socle, aux tailles d\'une vraie application', () => {
    const { modele } = resolu;
    assert.deepEqual([modele.format, modele.capabilities], ['defar-modele/2', ['changes/1']]);
    assert.deepEqual(Object.keys(modele.modules).filter(local).sort(), [...LOCAUX].sort());
    const entites = Object.keys(modele.entities).filter(local);
    assert.ok(entites.length >= 40, `${entites.length} entités`);
    assert.ok(modele.workflows.length >= 30, `${modele.workflows.length} workflows`);
    const ecrans = Object.keys(modele.screens).filter(local);
    assert.ok(ecrans.length >= 60, `${ecrans.length} écrans`);
    assert.ok(Object.keys(modele.roles).length >= 10, `${Object.keys(modele.roles).length} rôles applicatifs`);
    assert.ok(Object.keys(modele.moduleRoles).filter(local).length >= 30);
    // Option A : une entité et un workflow par formulaire, mêmes membres communs partout.
    const formulaires = modele.workflows.map((w) => w.entity);
    assert.equal(new Set(formulaires).size, 30);
    for (const nom of formulaires) {
      const membres = modele.entities[nom].members;
      for (const commun of COMMUNS) assert.ok(membres[commun], `${nom}.${commun}`);
    }
    // Aucune notion non exécutée : ni capacité hors le journal de rh-socle, ni partie à implémenter propre au projet.
    assert.deepEqual(modele.capabilities, ['changes/1']);
    assert.deepEqual(modele.toImplement.filter((t) => local(t.element)), []);
  });

  test('option A : membres communs et partagés déclarés à l\'identique, énumérations recopiées identiques', () => {
    const { modele } = resolu;
    const formulaires = modele.workflows.map((w) => w.entity);
    for (const commun of [...COMMUNS, ...PARTAGES]) {
      const porteurs = formulaires.filter((nom) => modele.entities[nom].members[commun]);
      // L'intitulé est calculé à partir du nom du formulaire : seule son expression change.
      const decl = (nom) => declaration(modele.entities[nom].members[commun], { sansCalcul: commun === 'intitule' });
      for (const nom of porteurs) assert.deepEqual(decl(nom), decl(porteurs[0]), `${nom}.${commun} diffère de ${porteurs[0]}.${commun}`);
    }
    for (const [nom, modules] of Object.entries(COPIES)) {
      const valeurs = (mod) => modele.enums[`${mod}:${nom}`].values.map(({ code, label }) => ({ code, label }));
      for (const mod of modules) assert.deepEqual(valeurs(mod), valeurs(modules[0]), `${mod}:${nom} diffère de ${modules[0]}:${nom}`);
    }
  });

  test('chaque transition de chaque workflow est jouée par au moins un scénario de son formulaire', () => {
    const { modele, essai } = resolu;
    const joues = new Set(essai.scenarios.flatMap((s) => s.steps.filter((e) => e.transition).map((e) => `${s.feature} ${e.transition}`)));
    const absentes = modele.workflows.filter((w) => local(w.entity))
      .flatMap((w) => w.transitions.map((t) => `${w.feature} ${t.id}`)).filter((t) => !joues.has(t));
    assert.deepEqual(absentes, []);
  });

  test('chaque rôle applicatif est porté par au moins un persona', () => {
    const { modele, essai } = resolu;
    const portes = new Set(Object.values(essai.personas).flatMap((p) => p.roles));
    assert.deepEqual(Object.keys(modele.roles).filter((r) => !portes.has(r)), []);
  });

  test('tous les scénarios passent sur la référence, au moins un par module, deux tenus à l\'écart', async () => {
    const { modele, essai } = resolu;
    const { implementations } = await chargerImplementations(projet, modele);
    const moteur = creerMoteur(modele, { implementations, essai });
    moteur.reinitialiser();
    const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(creerApi(moteur)) });
    const echecs = bilan.resultats.filter((r) => !r.ok).map((r) => `${r.id} : ${r.erreur ?? r.etapes.find((e) => !e.ok)?.erreurs.join(' ; ')}`);
    assert.deepEqual(echecs, []);
    assert.ok(bilan.total >= 120, `${bilan.total} scénarios`);
    const modules = new Set(bilan.resultats.map((r) => r.id.split(':')[0]));
    assert.deepEqual([...modules].sort(), [...LOCAUX].sort());
    assert.ok(bilan.resultats.some((r) => r.id === 'acces:niveau-acces-reserve-site-nord'));
    assert.deepEqual(bilan.resultats.filter((r) => r.holdout).map((r) => r.id).sort(), ['finances:sous-le-seuil', 'moyens:etape-hors-periode']);
  });
});
