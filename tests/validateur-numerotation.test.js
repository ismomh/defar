// Références séquentielles au validateur (docs/conception-documents.md, section 5 ; src/validateur-numerotation.js) :
// par mutation du projet d'épreuve fictif examples/epreuve-documents (DemandeSortie.numero, format DS-{year}-{n:4},
// attribué par l'action assign de la transition soumettre), une incohérence par mutation et le code attendu.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const base = await chargerProjet(join(racine, 'examples/epreuve-documents'), { catalogue: join(racine, 'examples/catalogue') });
const suivi = await chargerProjet(join(racine, 'examples/suivi-achats'), { catalogue: join(racine, 'examples/catalogue') });
const DOMAINE = 'modules/materiel/domain.json';
const ROLES = 'modules/materiel/roles.json';
const WORKFLOW = 'modules/materiel/features/demander-sortie/workflow.json';
const mat = (p) => p.modules.get('materiel');
const demande = (p) => mat(p).domain.entities.DemandeSortie;
const numero = (p) => demande(p).attributes.numero;
const transitions = (p) => mat(p).features.get('demander-sortie').elements.get('workflow.json').document.transitions;
const SEQUENCE = '/entities/DemandeSortie/attributes/numero/sequence';

function verifier(mutation) {
  const p = structuredClone(base);
  mutation(p);
  return verifierProjet(p);
}

/** L'unique anomalie de la gravité attendue est celle décrite ; rend son message. */
function attendre({ anomalies }, { code, fichier, chemin, gravite = 'erreur' }) {
  const retenues = anomalies.filter((a) => a.gravite === gravite);
  assert.equal(retenues.length, 1, `une seule anomalie « ${gravite} » attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  assert.deepEqual({ code: retenues[0].code, fichier: retenues[0].fichier, chemin: retenues[0].chemin }, { code, fichier, chemin }, formaterAnomalies(anomalies));
  return retenues[0].message;
}

describe('validation des références séquentielles', () => {
  test('le projet d\'épreuve numérote ses demandes et reste valide ; la capacité est relevée avec ses trois usages (numéro de sortie, numéro d\'inventaire, action assign)', () => {
    const { anomalies, valide, releve } = verifierProjet(base);
    assert.deepEqual(anomalies.filter((a) => a.gravite !== 'information'), [], formaterAnomalies(anomalies));
    assert.equal(valide, true);
    const c = releve.capacites.find((x) => x.capacite === 'sequences');
    assert.equal(c.origine, 'noyau');
    assert.equal(c.usages.length, 3);
  });

  describe('format', () => {
    for (const [format, motif] of [
      ['DS-{year}', /le compteur \{n\} \(ou \{n:k\}\) manque/],
      ['{n}-{n}', /figure plusieurs fois/],
      ['DS-{month}-{n}', /\{month\} demande \{year\}/],
      ['{year}{year}-{n}', /\{year\} figure plusieurs fois/],
    ]) {
      test(`« ${format} » : format-de-sequence-invalide`, () => {
        const message = attendre(verifier((p) => { numero(p).sequence.format = format; }),
          { code: 'format-de-sequence-invalide', fichier: DOMAINE, chemin: `${SEQUENCE}/format` });
        assert.match(message, motif);
      });
    }

    test('jeton inconnu ou largeur hors bornes : refusés par le schéma', () => {
      for (const format of ['DS-{jour}-{n}', 'DS-{n:13}', 'DS-{n:0}']) {
        const r = verifier((p) => { numero(p).sequence.format = format; });
        assert.equal(r.valide, false, format);
        assert.ok(r.anomalies.some((a) => a.code === 'schema' || a.code === 'schéma' || a.chemin === `${SEQUENCE}/format`), `${format}\n${formaterAnomalies(r.anomalies)}`);
      }
    });
  });

  describe('incompatibilités (seul le moteur écrit un numéro)', () => {
    test('attribut obligatoire : sequence-incompatible', () => {
      const message = attendre(verifier((p) => { numero(p).required = true; }), { code: 'sequence-incompatible', fichier: DOMAINE, chemin: SEQUENCE });
      assert.match(message, /obligatoire \(required\)/);
    });

    test('valeur par défaut : sequence-incompatible', () => {
      const message = attendre(verifier((p) => { numero(p).default = 'DS-0'; }), { code: 'sequence-incompatible', fichier: DOMAINE, chemin: SEQUENCE });
      assert.match(message, /valeur par défaut/);
    });

    test('clé métier : sequence-incompatible', () => {
      const message = attendre(verifier((p) => {
        // La clé reste obligatoire (le validateur du domaine l'exige) : une seule raison, la clé métier (sa longueur
        // maximale, refusée aussi, est retirée).
        demande(p).attributes.reference.sequence = { format: 'R-{n}' };
        delete demande(p).attributes.reference.maxLength;
      }), { code: 'sequence-incompatible', fichier: DOMAINE, chemin: '/entities/DemandeSortie/attributes/reference/sequence' });
      assert.match(message, /la clé métier/);
    });

    test('droit d\'écriture explicite d\'un rôle sur l\'attribut : sequence-incompatible sur roles.json', () => {
      const message = attendre(verifier((p) => { mat(p).roles.roles.demandeur.entities.DemandeSortie.attributes = { numero: 'write' }; }),
        { code: 'sequence-incompatible', fichier: ROLES, chemin: '/roles/demandeur/entities/DemandeSortie/attributes/numero' });
      assert.match(message, /accordez read/);
    });

    test('un droit de lecture explicite reste permis', () => {
      const r = verifier((p) => { mat(p).roles.roles.demandeur.entities.DemandeSortie.attributes = { numero: 'read' }; });
      assert.deepEqual(r.anomalies.filter((a) => a.gravite === 'erreur'), [], formaterAnomalies(r.anomalies));
    });

    test('attribut exigé par une transition (requires) : sequence-incompatible', () => {
      attendre(verifier((p) => { transitions(p)[0].requires = ['numero']; }),
        { code: 'sequence-incompatible', fichier: WORKFLOW, chemin: '/transitions/0/requires/0' });
    });

    test('attribut calculé : sequence-incompatible', () => {
      const message = attendre(verifier((p) => { numero(p).computed = { cat: ['DS-', { var: 'reference' }] }; }), { code: 'sequence-incompatible', fichier: DOMAINE, chemin: SEQUENCE });
      assert.match(message, /calculé \(computed\)/);
    });

    test('motif (pattern) : sequence-incompatible, le moteur seul écrit la valeur', () => {
      const message = attendre(verifier((p) => { numero(p).pattern = '^[A-Z]+$'; }), { code: 'sequence-incompatible', fichier: DOMAINE, chemin: SEQUENCE });
      assert.match(message, /motif \(pattern\)/);
    });

    test('longueur maximale (maxLength) : sequence-incompatible, même assez grande au départ (le compteur n\'est jamais tronqué)', () => {
      const message = attendre(verifier((p) => { numero(p).maxLength = 40; }), { code: 'sequence-incompatible', fichier: DOMAINE, chemin: SEQUENCE });
      assert.match(message, /maxLength/);
    });

    test('action set sur l\'attribut : sequence-incompatible', () => {
      attendre(verifier((p) => { transitions(p)[3].onComplete = [{ set: { field: 'numero', value: null } }]; }),
        { code: 'sequence-incompatible', fichier: WORKFLOW, chemin: '/transitions/3/onComplete/0/set/field' });
    });
  });

  describe('réaction d\'abonnement (suivi-achats, alerte budgétaire numérotée)', () => {
    const SUIVI = 'modules/budget/features/suivre-budget/subscriptions.json';
    const abonnements = (p) => p.modules.get('budget').features.get('suivre-budget').subscriptions.document.subscriptions;
    const rang = abonnements(suivi).findIndex((a) => a.id === 'alerter-gros-engagement');
    function verifierSuivi(mutation) {
      const p = structuredClone(suivi);
      p.modules.get('budget').domain.entities.AlerteBudgetaire.attributes.numero = { label: 'Numéro d\'alerte', type: 'text', sequence: { format: 'AB-{year}-{n:3}' } };
      mutation(p);
      return verifierProjet(p);
    }

    test('l\'attribut numéroté que la réaction ne cite pas : valide', () => {
      const r = verifierSuivi(() => {});
      assert.deepEqual(r.anomalies.filter((a) => a.gravite === 'erreur'), [], formaterAnomalies(r.anomalies));
    });

    test('create.set pose l\'attribut numéroté : sequence-incompatible', () => {
      const message = attendre(verifierSuivi((p) => { abonnements(p)[rang].reaction.create.set.numero = { var: 'objet' }; }),
        { code: 'sequence-incompatible', fichier: SUIVI, chemin: `/subscriptions/${rang}/reaction/create/set/numero` });
      assert.match(message, /« AlerteBudgetaire\.numero » porte une référence séquentielle : une réaction ne l'écrit pas/);
    });
  });

  describe('action assign (business-lifecycle 2.5.0)', () => {
    test('assign d\'un attribut sans référence séquentielle : attribution-invalide', () => {
      const message = attendre(verifier((p) => { transitions(p)[0].onComplete = [{ assign: 'motif' }]; }),
        { code: 'attribution-invalide', fichier: WORKFLOW, chemin: '/transitions/0/onComplete/0/assign' });
      assert.match(message, /DemandeSortie\.motif/);
    });

    test('assign d\'un membre inconnu : reference-inconnue', () => {
      attendre(verifier((p) => { transitions(p)[0].onComplete = [{ assign: 'inconnu' }]; }),
        { code: 'reference-inconnue', fichier: WORKFLOW, chemin: '/transitions/0/onComplete/0/assign' });
    });

    test('assign d\'une relation : attribution-invalide', () => {
      attendre(verifier((p) => { transitions(p)[0].onComplete = [{ assign: 'equipement' }]; }),
        { code: 'attribution-invalide', fichier: WORKFLOW, chemin: '/transitions/0/onComplete/0/assign' });
    });

    test('assign après une production figée dont le document lit l\'attribut : avertissement attribution-apres-production', () => {
      const message = attendre(verifier((p) => {
        mat(p).documents.documents['bon-de-sortie'].fields.reference = { value: 'numero' };
        const valider = transitions(p).find((t) => t.id === 'valider');
        valider.onComplete = [...valider.onComplete, { assign: 'numero' }];
      }), { code: 'attribution-apres-production', fichier: WORKFLOW, chemin: `/transitions/${transitions(base).findIndex((t) => t.id === 'valider')}/onComplete/1/assign`, gravite: 'avertissement' });
      assert.match(message, /attribue « numero » après avoir produit « bon-de-sortie », qui le lit/);
    });

    test('assign avant la production, ou après une production qui ne lit pas l\'attribut : sans avertissement', () => {
      const lit = (p) => { mat(p).documents.documents['bon-de-sortie'].fields.reference = { value: 'numero' }; };
      for (const mutation of [
        (p) => { lit(p); const v = transitions(p).find((t) => t.id === 'valider'); v.onComplete = [{ assign: 'numero' }, ...v.onComplete]; },
        (p) => { const v = transitions(p).find((t) => t.id === 'valider'); v.onComplete = [...v.onComplete, { assign: 'numero' }]; },
      ]) {
        const r = verifier(mutation);
        assert.deepEqual(r.anomalies.filter((a) => a.code === 'attribution-apres-production'), [], formaterAnomalies(r.anomalies));
      }
    });

    test('contrainte ~2.4.0 de business-lifecycle : le catalogue n\'offre que 2.5.0, la dépendance est refusée (version-incompatible)', () => {
      const r = verifier((p) => { for (const d of [p.app.modules.catalog, mat(p).module.dependencies]) for (const c of d ?? []) if (c.name === 'business-lifecycle') c.version = '~2.4.0'; });
      assert.equal(r.valide, false, formaterAnomalies(r.anomalies));
      assert.ok(r.anomalies.some((x) => x.code === 'version-incompatible'), formaterAnomalies(r.anomalies));
    });
  });

  test('capacité sequences désactivée : capacite-non-activee, une fois, sur le premier usage', () => {
    const message = attendre(verifier((p) => { p.app.activations.sequences = false; }),
      { code: 'capacite-non-activee', fichier: DOMAINE, chemin: '/entities/Equipement/attributes/inventaire' });
    assert.match(message, /« Références séquentielles » \(sequences\)/);
  });

  test('sans numérotation, la capacité par défaut reste activée et sans usage : relevé, pas d\'anomalie', () => {
    const r = verifier((p) => { delete numero(p).sequence; delete mat(p).domain.entities.Equipement.attributes.inventaire.sequence; transitions(p)[0].onComplete = undefined; delete transitions(p)[0].onComplete; });
    assert.deepEqual(r.anomalies.filter((a) => a.gravite === 'erreur' && a.code !== 'constat-impossible'), [], formaterAnomalies(r.anomalies));
    assert.equal(r.releve.capacites.find((x) => x.capacite === 'sequences')?.usages.length ?? 0, 0);
  });
});
