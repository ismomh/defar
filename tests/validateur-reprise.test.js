// Reprises de données (docs/conception-reprise.md, section 5) : contrôles de src/validateur-reprise.js, des rubriques
// imports des rôles et des étapes import des scénarios, par mutation du projet d'épreuve fictif examples/epreuve-reprise,
// une incohérence par mutation et le code attendu, sans cascade.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const base = await chargerProjet(join(racine, 'examples/epreuve-reprise'), { catalogue: CATALOGUE });
const IMPORTS = 'modules/fournitures/imports.json';
const ROLES = 'modules/fournitures/roles.json';
const SCENARIOS = 'modules/fournitures/features/reprendre/scenarios.json';
const four = (p) => p.modules.get('fournitures');
const rep = (p, nom = 'demandes') => four(p).imports.imports[nom];
const dom = (p) => four(p).domain.entities;
const roles = (p) => four(p).roles.roles;
const scenarios = (p) => four(p).features.get('reprendre').scenarios.document.scenarios;
const ICI = (nom, ...suite) => ['/imports', nom, ...suite].join('/');

function verifier(mutation, projet = base) {
  const p = structuredClone(projet);
  mutation(p);
  return verifierProjet(p);
}

/** L'unique anomalie de la gravité attendue est celle décrite ; rend son message. */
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

  test('capacité import non activée : capacite-non-activee, une fois, sur le premier usage', () => {
    const message = attendre(verifier((p) => { delete p.app.activations.import; }), { code: 'capacite-non-activee', fichier: ROLES, chemin: '/roles/repreneur/imports' });
    assert.match(message, /Reprise de données/);
  });

  describe('entité visée', () => {
    test('entité inconnue : reprise-entite-inconnue', () => {
      // Les clés que lisent les scénarios ne se jugent plus sur une entité reprise : seule celle de la reprise inconnue reste.
      const { anomalies } = verifier((p) => { rep(p, 'categories').entity = 'Fourniture'; });
      const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
      assert.ok(erreurs.some((a) => a.code === 'reprise-entite-inconnue' && a.fichier === IMPORTS && a.chemin === ICI('categories', 'entity')), formaterAnomalies(anomalies));
      assert.deepEqual([...new Set(erreurs.map((a) => a.code))].sort(), ['instance-inconnue', 'reprise-entite-inconnue'], formaterAnomalies(anomalies));
    });

    test('entité d\'une dépendance exportée en lecture seule (rh-socle 1.5.0) : reprise-entite-en-lecture', async () => {
      const ancien = structuredClone(base);
      const socle = ancien.catalogue?.get?.('rh-socle') ?? null;
      const exports = (socle?.module ?? ancien.modules.get('rh-socle')?.module)?.exports;
      assert.ok(exports, 'le module rh-socle est lu avec ses exports');
      exports.entities.Structure = 'read';
      attendre(verifier(() => {}, ancien), { code: 'reprise-entite-en-lecture', chemin: ICI('structures', 'entity') });
    });
  });

  describe('colonnes et constantes', () => {
    test('membre inconnu, membre en double, membre calculé ou valeur fixe en double', () => {
      attendre(verifier((p) => { rep(p, 'categories').columns.Note = { member: 'note' }; }), { code: 'reprise-membre-inconnu', chemin: ICI('categories', 'columns', 'Note', 'member') });
      const calcule = attendre(verifier((p) => {
        dom(p).Demande.attributes.montantTtc = { label: 'Montant TTC', type: 'amount', computed: { expr: { '*': [{ var: 'montant' }, 1.2] } } };
        rep(p).columns['Montant TTC'] = { member: 'montantTtc' };
      }), { code: 'reprise-membre-inconnu', chemin: ICI('demandes', 'columns', 'Montant TTC', 'member') });
      assert.match(calcule, /calculé/);
      const { anomalies } = verifier((p) => {
        dom(p).Demande.attributes.devis = { label: 'Devis', type: 'file' };
        rep(p).columns.Devis = { member: 'devis' };
      });
      // Un attribut fichier demande aussi la capacité files (capacite-non-activee) : seul le code de la reprise compte ici.
      const fichiers = anomalies.filter((a) => a.code === 'reprise-membre-inconnu');
      assert.deepEqual(fichiers.map((a) => a.chemin), [ICI('demandes', 'columns', 'Devis', 'member')], formaterAnomalies(anomalies));
      assert.match(fichiers[0].message, /pièces jointes/);
      const sansCle = attendre(verifier((p) => {
        dom(p).Demande.relations.precedente = { kind: 'manyToOne', target: 'Demande', label: 'Demande précédente' };
        rep(p).columns['Précédente'] = { member: 'precedente' };
      }), { code: 'reprise-membre-inconnu', chemin: ICI('demandes', 'columns', 'Précédente', 'member') });
      assert.match(sansCle, /clé métier/);
      attendre(verifier((p) => { rep(p, 'categories').columns['Code bis'] = { member: 'code' }; }), { code: 'reprise-colonne-en-double', chemin: ICI('categories', 'columns', 'Code bis', 'member') });
      attendre(verifier((p) => { rep(p).constants.objet = 'Objet repris'; }), { code: 'reprise-colonne-en-double', chemin: ICI('demandes', 'constants', 'objet') });
    });

    test('format de lecture sans objet pour le type du membre : reprise-format', () => {
      attendre(verifier((p) => { rep(p).columns.Objet.dateFormat = 'DD/MM/YYYY'; }), { code: 'reprise-format', chemin: ICI('demandes', 'columns', 'Objet') });
    });

    test('obligatoire ni repris, ni fixé, ni doté d\'une valeur par défaut : reprise-obligatoire-absent', () => {
      attendre(verifier((p) => { delete rep(p).columns.Objet; }), { code: 'reprise-obligatoire-absent', chemin: ICI('demandes') });
    });
  });

  describe('identité', () => {
    test('identité qui n\'est ni la clé métier ni un attribut unique, ou que le fichier ne lit pas : reprise-sans-identite', () => {
      attendre(verifier((p) => { rep(p, 'categories').match = ['libelle']; }), { code: 'reprise-sans-identite', chemin: ICI('categories', 'match') });
      attendre(verifier((p) => { delete rep(p, 'categories').columns.Code; rep(p, 'categories').constants = undefined; delete rep(p, 'categories').constants; dom(p).CategorieFourniture.attributes.code.default = 'X'; }), { code: 'reprise-sans-identite', chemin: ICI('categories') });
      attendre(verifier((p) => { delete rep(p).match; delete rep(p).lines; }), { code: 'reprise-sans-identite', chemin: ICI('demandes') });
    });

    test('identité composée : admise quand elle forme exactement une contrainte unique, refusée sinon', () => {
      const compose = (p) => { rep(p).match = ['numeroAncien', 'objet']; delete rep(p).lines; };
      const message = attendre(verifier(compose), { code: 'reprise-sans-identite', chemin: ICI('demandes', 'match') });
      assert.match(message, /contrainte unique/);
      const { anomalies } = verifier((p) => {
        compose(p);
        dom(p).Demande.constraints = [{ rule: 'unique', fields: ['objet', 'numeroAncien'], message: 'Un numéro et un objet ne se répètent pas' }];
      });
      assert.deepEqual(anomalies.filter((a) => a.gravite === 'erreur'), [], formaterAnomalies(anomalies));
    });
  });

  describe('états et circuits', () => {
    test('membre d\'état repris sans états admis, état inconnu, constante hors des états admis : reprise-etats', () => {
      attendre(verifier((p) => { delete rep(p).states; delete rep(p).openCircuits; }), { code: 'reprise-etats', chemin: ICI('demandes', 'columns') });
      attendre(verifier((p) => { rep(p).states.statut.push('ARCHIVEE'); }), { code: 'reprise-etats', chemin: ICI('demandes', 'states', 'statut', 3) });
      attendre(verifier((p) => { rep(p).states.origine = ['SAISIE']; }), { code: 'reprise-etats', chemin: ICI('demandes', 'states', 'origine') });
    });

    test('état d\'attente admis sans openCircuits : reprise-etat-d-attente ; auteur qui n\'est pas une relation vers les utilisateurs : reprise-auteur', () => {
      attendre(verifier((p) => { delete rep(p).openCircuits; }), { code: 'reprise-etat-d-attente', chemin: ICI('demandes', 'states', 'statut') });
      attendre(verifier((p) => { rep(p).openCircuits.author = 'categorie'; }), { code: 'reprise-auteur', chemin: ICI('demandes', 'openCircuits', 'author') });
    });

    test('auteur d\'un circuit ouvert repris par une relation facultative : reprise-auteur', () => {
      const message = attendre(verifier((p) => { dom(p).Demande.relations.demandeur.required = false; }), { code: 'reprise-auteur', chemin: ICI('demandes', 'openCircuits', 'author') });
      assert.match(message, /facultative/);
    });
  });

  describe('exemptions', () => {
    test('notInPast sur un membre qui ne le porte pas, règle inconnue, exemption sur l\'entité d\'une dépendance : reprise-exemption', () => {
      attendre(verifier((p) => { rep(p).exempt.notInPast.push('dateOrigine'); }), { code: 'reprise-exemption', chemin: ICI('demandes', 'exempt', 'notInPast', 1) });
      attendre(verifier((p) => { rep(p).exempt.rules.push('regleInconnue'); }), { code: 'reprise-exemption', chemin: ICI('demandes', 'exempt', 'rules', 1) });
      attendre(verifier((p) => { rep(p, 'agents').exempt = { notInPast: ['matricule'] }; }), { code: 'reprise-exemption', chemin: ICI('agents', 'exempt') });
    });

    test('notInPast d\'un membre qui le porte mais que la reprise ne lit pas : reprise-exemption', () => {
      const message = attendre(verifier((p) => {
        dom(p).Demande.attributes.dateOrigine.notInPast = true;
        delete rep(p).columns['Date de la demande'];
        rep(p).exempt.notInPast.push('dateOrigine');
      }), { code: 'reprise-exemption', chemin: ICI('demandes', 'exempt', 'notInPast', 1) });
      assert.match(message, /n'est repris ni en colonne ni en constante/);
    });
  });

  describe('cloisonnement et droits', () => {
    test('entité cloisonnée dont la reprise ne lit pas le premier segment du chemin : reprise-sans-structure', () => {
      attendre(verifier((p) => {
        delete rep(p).columns['Demandeur (matricule)'];
        dom(p).Demande.relations.demandeur.required = false;
        delete rep(p).openCircuits;
        rep(p).states.statut = ['VALIDEE', 'REFUSEE'];
      }), { code: 'reprise-sans-structure', chemin: ICI('demandes') });
    });

    test('membre repris masqué ou en lecture seule pour le rôle qui écrit : reprise-membre-masque', () => {
      attendre(verifier((p) => { roles(p).repreneur.entities.Demande = { access: 'write', attributes: { objet: 'read' } }; }), { code: 'reprise-membre-masque', chemin: ICI('demandes', 'columns') });
      const masque = attendre(verifier((p) => { roles(p).repreneur.entities.Demande = { access: 'write', attributes: { objet: 'none' } }; }), { code: 'reprise-membre-masque', chemin: ICI('demandes', 'columns') });
      assert.match(masque, /accès none/);
    });

    test('aucun rôle écrivain sans réserve : reprise-sans-droit (avertissement)', () => {
      attendre(verifier((p) => { roles(p).repreneur.entities.CategorieFourniture = 'read'; }), { code: 'reprise-sans-droit', chemin: ICI('categories', 'entity'), gravite: 'avertissement' });
    });

    test('rubrique imports d\'un rôle restreint ou inconnue : reprise-role-restreint, reference-inconnue', () => {
      attendre(verifier((p) => { roles(p).chef.imports = ['categories']; }), { code: 'reprise-role-restreint', fichier: ROLES, chemin: '/roles/chef/imports/0' });
      // Un rôle de reprise par cas : réservé à une structure (for), de portée structure, filtré sur l'entité visée.
      const repreneurDe = (p, plus, droits = 'write') => {
        roles(p).repreneurNord = { label: 'Reprise du site Nord', scope: 'all', features: ['reprendre'], entities: { CategorieFourniture: droits }, imports: ['categories'], ...plus };
      };
      for (const [cas, mutation, motif] of [
        ['for', (p) => repreneurDe(p, { for: { structure: 'SITE-NORD' } }), /réservé à une structure/],
        ['structure', (p) => repreneurDe(p, { scope: 'structure' }), /portée n'est pas all \(structure\)/],
        ['filter', (p) => repreneurDe(p, {}, { access: 'write', filter: { rule: 'expr', expr: { '==': [{ var: 'code' }, 'BUR'] } } }), /filtre sur « CategorieFourniture »/],
      ]) {
        const { anomalies } = verifier(mutation);
        const restreints = anomalies.filter((a) => a.code === 'reprise-role-restreint');
        assert.deepEqual(restreints.map((a) => [a.fichier, a.chemin]), [[ROLES, '/roles/repreneurNord/imports/0']], `${cas} :\n${formaterAnomalies(anomalies)}`);
        assert.match(restreints[0].message, motif, cas);
      }
      attendre(verifier((p) => { roles(p).repreneur.imports.push('inconnue'); }), { code: 'reference-inconnue', fichier: ROLES, chemin: '/roles/repreneur/imports/4' });
    });
  });

  describe('seconde feuille', () => {
    test('relation qui n\'est pas une composition, colonne parent liée : reprise-lignes', () => {
      attendre(verifier((p) => { rep(p).lines.relation = 'categorie'; }), { code: 'reprise-lignes', chemin: ICI('demandes', 'lines') });
      attendre(verifier((p) => { rep(p).lines.columns['N° registre'] = { member: 'article' }; }), { code: 'reprise-lignes', chemin: ICI('demandes', 'lines', 'columns', 'N° registre') });
    });

    test('seconde feuille d\'une source CSV, ou d\'une autre entité que la cible de la composition : reprise-lignes', () => {
      // Le schéma n'interdit pas lines sur une source CSV : le validateur le dit (d'autres codes suivent, le format des
      // fichiers d'essai notamment).
      const { anomalies } = verifier((p) => { rep(p).source = { format: 'csv', separator: ';' }; });
      const lignes = anomalies.filter((a) => a.code === 'reprise-lignes');
      assert.deepEqual(lignes.map((a) => a.chemin), [ICI('demandes', 'lines')], formaterAnomalies(anomalies));
      assert.match(lignes[0].message, /ne vaut que pour une source xlsx/);
      const autre = attendre(verifier((p) => { rep(p).lines.entity = 'CategorieFourniture'; }), { code: 'reprise-lignes', chemin: ICI('demandes', 'lines') });
      assert.match(autre, /l'entité des lignes est « CategorieFourniture »/);
    });

    test('membre inconnu ou en double dans la seconde feuille', () => {
      attendre(verifier((p) => { rep(p).lines.columns.Prix = { member: 'prix' }; }), { code: 'reprise-membre-inconnu', chemin: ICI('demandes', 'lines', 'columns', 'Prix', 'member') });
      attendre(verifier((p) => { rep(p).lines.columns['Article bis'] = { member: 'article' }; }), { code: 'reprise-colonne-en-double', chemin: ICI('demandes', 'lines', 'columns', 'Article bis', 'member') });
    });
  });

  describe('scénarios', () => {
    test('reprise inconnue, fichier d\'un autre format : reference-inconnue, reprise-format', () => {
      attendre(verifier((p) => { scenarios(p)[0].steps[0].import = 'inconnue'; }), { code: 'reference-inconnue', fichier: SCENARIOS, chemin: '/scenarios/0/steps/0/import' });
      attendre(verifier((p) => { scenarios(p)[3].steps[0].file = 'categories.csv'; scenarios(p)[3].steps[0].expect = {}; }), { code: 'reprise-format', fichier: SCENARIOS, chemin: '/scenarios/3/steps/0/file' });
    });

    test('reprise qu\'aucun scénario ne joue : reprise-sans-fichier-d-essai (avertissement)', () => {
      const { anomalies } = verifier((p) => {
        const s = scenarios(p);
        p.modules.get('fournitures').features.get('reprendre').scenarios.document.scenarios = s.filter((x) => !(x.steps ?? []).some((e) => e.import === 'agents'));
      });
      const avertissements = anomalies.filter((a) => a.gravite === 'avertissement');
      assert.ok(avertissements.some((a) => a.code === 'reprise-sans-fichier-d-essai' && a.chemin === ICI('agents')), formaterAnomalies(anomalies));
      assert.ok(avertissements.some((a) => a.code === 'ressource-orpheline'), formaterAnomalies(anomalies));
    });

    test('names d\'une étape import : nom en double ; imported.by d\'un persona inconnu', () => {
      attendre(verifier((p) => { scenarios(p)[4].steps[0].names['6'] = 'r101'; }), { code: 'nom-en-double', fichier: SCENARIOS, chemin: '/scenarios/4/steps/0/names' });
      attendre(verifier((p) => { scenarios(p)[4].steps[1].expect.imported.by.persona = 'yves'; }), { code: 'persona-inconnu', fichier: SCENARIOS, chemin: '/scenarios/4/steps/1/expect/imported/by/persona' });
    });
  });
});
