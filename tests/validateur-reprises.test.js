// Reprises de données au validateur (docs/conception-reprise.md, sections 0 et 5) : contrôles de
// src/validateur-reprises.js par mutation du projet d'épreuve fictif examples/epreuve-reprise, une incohérence par
// mutation et le code attendu, sans cascade.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { valider as validerSchema, ajvPartage } from '../src/schemas.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const base = await chargerProjet(join(racine, 'examples/epreuve-reprise'), { catalogue: join(racine, 'examples/catalogue') });
const IMPORTS = 'modules/fournitures/imports.json';
const ROLES = 'modules/fournitures/roles.json';
const four = (p) => p.modules.get('fournitures');
const reprise = (p, nom = 'demandes') => four(p).imports.imports[nom];
const roles = (p) => four(p).roles.roles;
const dom = (p) => four(p).domain.entities;
const D = '/imports/demandes';

function verifier(mutation) {
  const p = structuredClone(base);
  mutation(p);
  return verifierProjet(p);
}

function attendre({ anomalies }, { code, fichier = IMPORTS, chemin, gravite = 'erreur' }) {
  const retenues = anomalies.filter((a) => a.gravite === gravite);
  assert.equal(retenues.length, 1, `une seule anomalie « ${gravite} » attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  assert.deepEqual({ code: retenues[0].code, fichier: retenues[0].fichier, chemin: retenues[0].chemin }, { code, fichier, chemin }, formaterAnomalies(anomalies));
  return retenues[0].message;
}

describe('validation des reprises de données', () => {
  test('le projet d\'épreuve est valide, sans avertissement', () => {
    const { anomalies, valide } = verifierProjet(base);
    assert.deepEqual(anomalies.filter((a) => a.gravite !== 'information'), [], formaterAnomalies(anomalies));
    assert.equal(valide, true);
  });

  test('capacité import non activée : capacite-non-activee', () => {
    const { anomalies } = verifier((p) => { delete p.app.activations.import; });
    const a = anomalies.filter((x) => x.gravite === 'erreur');
    assert.ok(a.length >= 1 && a.every((x) => x.code === 'capacite-non-activee'), formaterAnomalies(anomalies));
    assert.match(a[0].message, /Reprise de données/);
  });

  describe('schéma', () => {
    const valide = (doc) => validerSchema(ajvPartage(), 'imports', doc);
    test('xlsx refusé en première version, avec un message qui dit d\'enregistrer en CSV', () => {
      const doc = structuredClone(four(base).imports);
      doc.imports.demandes.source.format = 'xlsx';
      const r = valide(doc);
      assert.equal(r.valide, false);
      assert.match(r.erreurs.map((e) => e.message).join('\n'), /enregistre l'export de l'ancien outil en CSV/);
    });
    test('lines (compositions) refusé en première version', () => {
      const doc = structuredClone(four(base).imports);
      doc.imports.demandes.lines = { relation: 'lignes' };
      assert.equal(valide(doc).valide, false);
    });
    test('correctClosed sans motif refusé', () => {
      const doc = structuredClone(four(base).imports);
      doc.imports.demandes.correctClosed = { reason: ' ' };
      assert.equal(valide(doc).valide, false);
    });
  });

  describe('entité visée', () => {
    test('entité inconnue : reprise-entite-inconnue', () => {
      attendre(verifier((p) => { reprise(p).entity = 'Commande'; }), { code: 'reprise-entite-inconnue', chemin: `${D}/entity` });
    });
    test('entité d\'une dépendance exportée en lecture : reprise-entite-en-lecture', () => {
      const message = attendre(verifier((p) => {
        four(p).module.dependsOn[0].uses.push('entities.Structure');
        reprise(p, 'categories').entity = 'rh-socle:Structure';
        reprise(p, 'categories').columns = { Code: { member: 'code' }, Libellé: { member: 'libelle' } };
      }), { code: 'reprise-entite-en-lecture', chemin: '/imports/categories/entity' });
      assert.match(message, /lecture seule/);
    });
    // Règle confirmée le 18 décembre 2026 (section 0.9) : l'export en write est le consentement du module fournisseur ;
    // il ouvre la reprise, sans exemption possible ni droit pour qui que ce soit.
    const versStructure = (p) => {
      p.modules.get('rh-socle').module.exports.entities.Structure = 'write';
      four(p).module.dependsOn[0].uses.push('entities.Structure');
      reprise(p, 'categories').entity = 'rh-socle:Structure';
      reprise(p, 'categories').columns = { Code: { member: 'code' }, Libellé: { member: 'libelle' } };
    };
    test('entité d\'une dépendance exportée en write : admise, le droit restant celui des rôles du fournisseur', () => {
      const { anomalies } = verifier(versStructure);
      assert.deepEqual(anomalies.filter((a) => a.gravite === 'erreur' && a.code.startsWith('reprise-')), [], formaterAnomalies(anomalies));
    });
    test('exemption sur l\'entité d\'une dépendance exportée en write : reprise-exemption', () => {
      const { anomalies } = verifier((p) => { versStructure(p); reprise(p, 'categories').exempt = { rules: ['inconnue'] }; });
      const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
      assert.deepEqual(erreurs.map((a) => [a.code, a.chemin]), [['reprise-exemption', '/imports/categories/exempt']], formaterAnomalies(anomalies));
      assert.match(erreurs[0].message, /aucune règle du module fournisseur ne s'exempte/);
    });
  });

  describe('identité et membres', () => {
    test('match qui n\'est pas un attribut unique : reprise-sans-identite', () => {
      attendre(verifier((p) => { reprise(p).match = ['objet']; }), { code: 'reprise-sans-identite', chemin: `${D}/match` });
    });
    test('entité sans clé ni match : reprise-sans-identite', () => {
      attendre(verifier((p) => { delete reprise(p).match; }), { code: 'reprise-sans-identite', chemin: D });
    });
    test('membre inconnu : reprise-membre-inconnu', () => {
      attendre(verifier((p) => { reprise(p).columns['Motif du refus'].member = 'motif'; }), { code: 'reprise-membre-inconnu', chemin: `${D}/columns/Motif du refus/member` });
    });
    test('deux colonnes vers le même membre : reprise-colonne-en-double', () => {
      attendre(verifier((p) => { reprise(p).columns['Intitulé'] = { member: 'objet' }; }), { code: 'reprise-colonne-en-double', chemin: `${D}/columns/Intitulé/member` });
    });
    test('colonne et constante vers le même membre : reprise-colonne-en-double', () => {
      attendre(verifier((p) => { reprise(p).constants.urgent = false; }), { code: 'reprise-colonne-en-double', chemin: `${D}/constants/urgent` });
    });
    test('membre obligatoire ni repris ni constant : reprise-obligatoire-absent', () => {
      attendre(verifier((p) => { delete reprise(p).columns.Objet; }), { code: 'reprise-obligatoire-absent', chemin: `${D}/columns` });
    });
    test('membre en lecture pour un rôle qui écrit l\'entité : reprise-membre-masque', () => {
      attendre(verifier((p) => { roles(p).demandeur.entities.Demande = { access: 'write', attributes: { motifRefus: 'read' } }; }),
        { code: 'reprise-membre-masque', chemin: `${D}/columns/Motif du refus/member` });
    });
  });

  describe('conversions', () => {
    test('dateFormat sur un texte : reprise-format', () => {
      attendre(verifier((p) => { reprise(p).columns.Objet.dateFormat = 'DD/MM/YYYY'; }), { code: 'reprise-format', chemin: `${D}/columns/Objet/dateFormat` });
    });
    test('séparateur décimal égal au séparateur du fichier : reprise-format', () => {
      attendre(verifier((p) => { reprise(p).columns['Montant estimé'].decimal = ';'; }), { code: 'reprise-format', chemin: `${D}/columns/Montant estimé/decimal` });
    });
    test('valeur d\'énumération inconnue : reprise-format', () => {
      attendre(verifier((p) => { reprise(p).columns.Statut.values['Close'] = 'CLOSE'; }), { code: 'reprise-format', chemin: `${D}/columns/Statut/values/Close` });
    });
  });

  describe('états et circuits', () => {
    test('état repris sans states : reprise-etats', () => {
      attendre(verifier((p) => { delete reprise(p).states; delete reprise(p).openCircuits; }), { code: 'reprise-etats', chemin: `${D}/columns/Statut/member` });
    });
    test('état inconnu : reprise-etats', () => {
      attendre(verifier((p) => { reprise(p).states.statut.push('ARCHIVEE'); }), { code: 'reprise-etats', chemin: `${D}/states/statut/3` });
    });
    test('état d\'attente sans openCircuits : reprise-etat-d-attente', () => {
      attendre(verifier((p) => { delete reprise(p).openCircuits; }), { code: 'reprise-etat-d-attente', chemin: `${D}/states/statut/2` });
    });
    test('auteur qui n\'est pas une relation vers les utilisateurs : reprise-auteur', () => {
      attendre(verifier((p) => { reprise(p).openCircuits.author = 'categorie'; }), { code: 'reprise-auteur', chemin: `${D}/openCircuits/author` });
    });
  });

  describe('exemptions, cloisonnement, options', () => {
    test('exemption d\'un membre sans notInPast : reprise-exemption', () => {
      attendre(verifier((p) => { reprise(p).exempt.notInPast = ['dateOrigine']; }), { code: 'reprise-exemption', chemin: `${D}/exempt/notInPast/0` });
    });
    test('exemption d\'une règle qui n\'est pas une validation de l\'entité : reprise-exemption', () => {
      attendre(verifier((p) => { reprise(p).exempt.rules = ['inconnue']; }), { code: 'reprise-exemption', chemin: `${D}/exempt/rules/0` });
    });
    test('entité cloisonnée sans le premier membre du chemin : reprise-sans-structure', () => {
      attendre(verifier((p) => {
        delete reprise(p).columns['Demandeur (matricule)'];
        delete reprise(p).openCircuits;
        reprise(p).states.statut = ['VALIDEE', 'REFUSEE'];
        dom(p).Demande.relations.demandeur.required = false;
      }), { code: 'reprise-sans-structure', chemin: D });
    });
    test('unscoped sur une entité non cloisonnée : reprise-option-sans-effet (avertissement)', () => {
      attendre(verifier((p) => { reprise(p, 'categories').unscoped = 'allow'; }), { code: 'reprise-option-sans-effet', chemin: '/imports/categories/unscoped', gravite: 'avertissement' });
    });
    test('correctClosed sans onExisting update : reprise-correction', () => {
      attendre(verifier((p) => { reprise(p).correctClosed = { reason: 'Erreurs de saisie' }; delete reprise(p).onExisting; }), { code: 'reprise-correction', chemin: `${D}/correctClosed` });
    });
  });

  describe('droits', () => {
    test('rubrique imports sur un rôle réservé à une structure : reprise-role-restreint', () => {
      attendre(verifier((p) => { roles(p).repreneur.for = { structure: 'LOG' }; }), { code: 'reprise-role-restreint', fichier: ROLES, chemin: '/roles/repreneur/imports' });
    });
    test('rubrique imports sur un rôle de portée structure : reprise-role-restreint', () => {
      attendre(verifier((p) => { roles(p).repreneur.scope = 'structure'; }), { code: 'reprise-role-restreint', fichier: ROLES, chemin: '/roles/repreneur/imports' });
    });
    test('rubrique imports sur un rôle qui filtre l\'entité : reprise-role-restreint', () => {
      attendre(verifier((p) => { roles(p).repreneur.entities.Demande = { access: 'write', filter: { rule: 'currentUser', field: 'demandeur' } }; }),
        { code: 'reprise-role-restreint', fichier: ROLES, chemin: '/roles/repreneur/imports/1' });
    });
    test('reprise inconnue citée par un rôle : reprise-inconnue', () => {
      attendre(verifier((p) => { roles(p).repreneur.imports.push('agents'); }), { code: 'reprise-inconnue', fichier: ROLES, chemin: '/roles/repreneur/imports/2' });
    });
    test('aucun rôle transverse n\'écrit l\'entité : reprise-sans-droit (avertissement)', () => {
      attendre(verifier((p) => { roles(p).administrateur.entities.CategorieFourniture = 'read'; roles(p).repreneur.entities.CategorieFourniture = 'read'; }),
        { code: 'reprise-sans-droit', chemin: '/imports/categories', gravite: 'avertissement' });
    });
  });

  describe('étapes import des scénarios', () => {
    const SC = 'modules/fournitures/features/demander/scenarios.json';
    const etape = (p) => four(p).features.get('demander').scenarios.document.scenarios[1].steps[0];
    test('reprise inconnue : reprise-inconnue', () => {
      attendre(verifier((p) => { etape(p).import = 'fournisseurs'; }), { code: 'reprise-inconnue', fichier: SC, chemin: '/scenarios/1/steps/0/import' });
    });
    test('fichier absent du dossier imports/ : ressource-introuvable', () => {
      attendre(verifier((p) => { etape(p).file = 'absent.csv'; }), { code: 'ressource-introuvable', fichier: SC, chemin: '/scenarios/1/steps/0/file' });
    });
    test('fichier d\'import d\'essai qu\'aucun scénario ne cite : ressource-orpheline', () => {
      const message = attendre(verifier((p) => { p.ressources.set('modules/fournitures/imports/oublie.csv', p.ressources.get('modules/fournitures/imports/demandes-essai.csv')); }),
        { code: 'ressource-orpheline', fichier: 'modules/fournitures/imports/oublie.csv', chemin: '', gravite: 'avertissement' });
      assert.match(message, /aucun scénario ne le cite/);
    });
  });
});
