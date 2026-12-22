// Documents d'un enregistrement (docs/conception-documents.md, décisions 6 à 9, section 6) : contrôles de
// src/validateur-documents.js et du constat document (src/validateur-execution.js) par mutation du projet d'épreuve
// fictif examples/epreuve-documents, une incohérence par mutation et le code attendu, sans cascade.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const base = await chargerProjet(join(racine, 'examples/epreuve-documents'), { catalogue: join(racine, 'examples/catalogue') });
const DOCUMENTS = 'modules/materiel/documents.json';
const DOMAINE = 'modules/materiel/domain.json';
const ROLES = 'modules/materiel/roles.json';
const WORKFLOW = 'modules/materiel/features/demander-sortie/workflow.json';
const mat = (p) => p.modules.get('materiel');
const doc = (p) => mat(p).documents.documents['bon-de-sortie'];
const dom = (p) => mat(p).domain.entities;
const roles = (p) => mat(p).roles.roles;
const production = (p) => mat(p).features.get('demander-sortie').elements.get('workflow.json').document.transitions[1].onComplete[0].produce;
const scenarios = (p, f) => mat(p).features.get(f).scenarios.document.scenarios;
const CHAMP = (nom, ...suite) => ['/documents/bon-de-sortie/fields', nom, ...suite].join('/');
const RANGEES = '/documents/bon-de-sortie/rows/complements';
const COLONNE = (nom, ...suite) => [RANGEES, 'fields', nom, ...suite].join('/');
const M = 'modules/materiel';
/** Fichier ajouté au projet en mémoire : il entre aussi dans projet.lus, que lit l'index « où est utilisé ». */
const ajouter = (p, fichier, document) => { p.lus.set(fichier, document); return { fichier, document }; };
const relationVersSpecimen = (p) => { dom(p).DemandeSortie.relations.specimen = { kind: 'manyToOne', target: 'Specimen', label: 'Spécimen' }; };
const workflow = (p) => mat(p).features.get('demander-sortie').elements.get('workflow.json').document;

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

/** Les anomalies attendues, dans l'ordre du fichier : le champ simple, puis la colonne des lignes répétées. */
function attendreAussiDansLesRangees({ anomalies }, { code, gravite = 'erreur' }) {
  const retenues = anomalies.filter((a) => a.gravite === gravite);
  assert.deepEqual(retenues.map((a) => [a.code, a.chemin]).sort(), [[code, CHAMP('equipement', 'value')], [code, COLONNE('equipement', 'value')]].sort(), formaterAnomalies(anomalies));
  return retenues[0].message;
}

describe('validation des documents', () => {
  test('le projet d\'épreuve est valide, sans avertissement', () => {
    const { anomalies, valide } = verifierProjet(base);
    assert.deepEqual(anomalies.filter((a) => a.gravite !== 'information'), [], formaterAnomalies(anomalies));
    assert.equal(valide, true);
  });

  test('capacité documents non activée : capacite-non-activee, une fois, sur le premier usage', () => {
    const message = attendre(verifier((p) => { delete p.app.activations.documents; }),
      { code: 'capacite-non-activee', fichier: DOMAINE, chemin: '/entities/Specimen/attributes/image' });
    assert.match(message, /« Documents » \(documents\) n'est pas activée/);
    assert.match(message, /documents\.json/);
  });

  describe('correspondance avec le gabarit (inventaire)', () => {
    test('champ lié absent du gabarit : champ-de-gabarit-inconnu, qui liste les champs du gabarit', () => {
      const message = attendre(verifier((p) => { doc(p).fields.inexistant = { value: 'motif' }; }),
        { code: 'champ-de-gabarit-inconnu', fichier: DOCUMENTS, chemin: CHAMP('inexistant') });
      assert.match(message, /le gabarit n'a pas de champ « inexistant » \(reference, demandeur/);
    });

    test('champ laissé vide absent du gabarit, ou à la fois lié et vide', () => {
      attendre(verifier((p) => { doc(p).blank.push('absent'); }), { code: 'champ-de-gabarit-inconnu', fichier: DOCUMENTS, chemin: '/documents/bon-de-sortie/blank/1' });
      attendre(verifier((p) => { doc(p).blank.push('motif'); }), { code: 'champ-de-gabarit-double', fichier: DOCUMENTS, chemin: '/documents/bon-de-sortie/blank/1' });
    });

    test('champ du gabarit ni lié ni déclaré vide : avertissement champ-de-gabarit-libre ; un constat qui le cite devient une référence inconnue', () => {
      const r = verifier((p) => { doc(p).blank = []; scenarios(p, 'demander-sortie')[0].steps[0].expect.document.fields = { reference: 'DS-2027-0001' }; delete scenarios(p, 'viser-sorties')[1].steps[2].expect.document.fields.cadre_reserve_magasin; });
      const message = attendre(r, { code: 'champ-de-gabarit-libre', fichier: DOCUMENTS, chemin: '/documents/bon-de-sortie', gravite: 'avertissement' });
      assert.match(message, /« cadre_reserve_magasin »/);
      assert.equal(r.valide, true);
    });

    test('gabarit absent : ressource-introuvable, sans ressource orpheline en cascade', () => {
      attendre(verifier((p) => { doc(p).template = 'templates/absent.pdf'; }), { code: 'ressource-introuvable', fichier: DOCUMENTS, chemin: '/documents/bon-de-sortie/template' });
      const r = verifier((p) => { doc(p).template = 'templates/absent.pdf'; });
      assert.deepEqual(r.anomalies.filter((a) => a.gravite === 'avertissement').map((a) => a.code), ['ressource-orpheline'], 'le gabarit réel, que plus rien ne cite, est orphelin');
    });

    test('entité inconnue : reference-inconnue seule, ni dans le workflow ni dans les scénarios, gabarit toujours cité', () => {
      const r = verifier((p) => { doc(p).entity = 'Sortie'; });
      attendre(r, { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: '/documents/bon-de-sortie/entity' });
      assert.deepEqual(r.anomalies.filter((a) => a.gravite === 'avertissement'), []);
    });
  });

  describe('sources des champs', () => {
    test('valeur : chemin inconnu, à la racine comme à travers une relation', () => {
      attendre(verifier((p) => { doc(p).fields.motif = { value: 'motivation' }; }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: CHAMP('motif', 'value') });
      const message = attendre(verifier((p) => { doc(p).fields.motif = { value: 'equipement.inconnu' }; }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: CHAMP('motif', 'value') });
      assert.match(message, /« inconnu » n'est ni un attribut ni une relation de « Equipement »/);
    });

    test('options : hors énumération, code inconnu, valeur d\'export absente du gabarit', () => {
      attendre(verifier((p) => { doc(p).fields.motif = { value: 'motif', options: { A: 'a' } }; }), { code: 'source-incompatible', fichier: DOCUMENTS, chemin: CHAMP('motif', 'options') });
      attendre(verifier((p) => { doc(p).fields.priorite.options.URGENTISSIME = 'X'; }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: CHAMP('priorite', 'options', 'URGENTISSIME') });
      const message = attendre(verifier((p) => { doc(p).fields.priorite.options.HAUTE = 'Très haute'; }), { code: 'source-incompatible', fichier: DOCUMENTS, chemin: CHAMP('priorite') });
      assert.match(message, /n'a pas d'option « Très haute » \(options du gabarit : Haute, Normale, Basse\)/);
    });

    test('étape : circuit inconnu, étape inconnue (les étapes nommées sont citées)', () => {
      attendre(verifier((p) => { doc(p).fields.visa_chef = { step: 'signatures.chef', show: 'by' }; }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: CHAMP('visa_chef', 'step') });
      const message = attendre(verifier((p) => { doc(p).fields.visa_chef = { step: 'visas.directeur', show: 'by' }; }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: CHAMP('visa_chef', 'step') });
      assert.match(message, /n'a pas d'étape nommée « directeur » \(chef, magasin\)/);
    });

    test('transition inconnue de l\'entité', () => {
      attendre(verifier((p) => { doc(p).fields.date_soumission = { transition: 'deposer', show: 'at' }; }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: CHAMP('date_soumission', 'transition') });
    });

    test('sorte du champ : signature dans un texte, texte dans un bouton, texte dans une case à cocher', () => {
      assert.match(attendre(verifier((p) => { doc(p).fields.motif = { step: 'visas.chef', show: 'signature' }; }), { code: 'source-incompatible', fichier: DOCUMENTS, chemin: CHAMP('motif') }), /de sorte « texte »/);
      assert.match(attendre(verifier((p) => { doc(p).fields.visa_chef_signature = { value: 'motif' }; }), { code: 'source-incompatible', fichier: DOCUMENTS, chemin: CHAMP('visa_chef_signature') }), /de sorte « bouton \(image\) »/);
      assert.match(attendre(verifier((p) => { doc(p).fields.urgent = { value: 'motif' }; }), { code: 'source-incompatible', fichier: DOCUMENTS, chemin: CHAMP('urgent') }), /de sorte « case à cocher »/);
    });
  });

  describe('spécimens de signature (renderOnly)', () => {
    test('signature sans registre : registre-de-specimens-invalide sur chaque emplacement', () => {
      const { anomalies } = verifier((p) => { delete doc(p).specimens; });
      assert.deepEqual(anomalies.map((a) => [a.code, a.chemin]), [
        ['registre-de-specimens-invalide', CHAMP('signature_demandeur', 'show')],
        ['registre-de-specimens-invalide', CHAMP('visa_chef_signature', 'show')],
        ['registre-de-specimens-invalide', CHAMP('visa_magasin_signature', 'show')],
      ]);
    });

    test('registre qui n\'est pas un spécimen, entité de registre inconnue', () => {
      attendre(verifier((p) => { delete dom(p).Specimen.attributes.image.renderOnly; }), { code: 'registre-de-specimens-invalide', fichier: DOCUMENTS, chemin: '/documents/bon-de-sortie/specimens' });
      attendre(verifier((p) => { doc(p).specimens = 'Paraphe.image'; }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: '/documents/bon-de-sortie/specimens' });
    });

    test('titulaire : relation inconnue, manyToOne sans contrainte unique sur le titulaire seul', () => {
      attendre(verifier((p) => { dom(p).Specimen.attributes.image.renderOnly.holder = 'agent'; }), { code: 'registre-de-specimens-invalide', fichier: DOMAINE, chemin: '/entities/Specimen/attributes/image/renderOnly/holder' });
      attendre(verifier((p) => { dom(p).Specimen.relations.titulaire.kind = 'manyToOne'; }), { code: 'registre-de-specimens-invalide', fichier: DOMAINE, chemin: '/entities/Specimen/attributes/image/renderOnly/holder' });
      // Une contrainte unique sur deux champs ne garantit pas un spécimen par titulaire.
      attendre(verifier((p) => {
        dom(p).Specimen.relations.titulaire.kind = 'manyToOne';
        dom(p).Specimen.attributes.code = { type: 'string', label: 'Code' };
        dom(p).Specimen.constraints = [{ type: 'unique', fields: ['titulaire', 'code'] }];
      }), { code: 'registre-de-specimens-invalide', fichier: DOMAINE, chemin: '/entities/Specimen/attributes/image/renderOnly/holder' });
    });

    // Un cas par canal (section 14), chacun avec l'unique specimen-lu-hors-rendu attendu. Un default ne lit pas les
    // membres de l'enregistrement (reference-inconnue, « aucune valeur connue à la création ») : ce canal est fermé.
    for (const [canal, mutation, fichier, chemin] of [
      ['set d\'une transition', (p) => { relationVersSpecimen(p); workflow(p).transitions[0].onComplete = [{ set: { field: 'motif', value: { var: 'specimen.image' } } }]; },
        WORKFLOW, '/transitions/0/onComplete/0/set/value'],
      ['garde when d\'une transition', (p) => { relationVersSpecimen(p); workflow(p).transitions[0].when = { '!!': [{ var: 'specimen.image' }] }; }, WORKFLOW, '/transitions/0/when'],
      ['attribut calculé', (p) => { dom(p).Specimen.attributes.forme = { label: 'Forme', type: 'text', computed: { description: 'Forme du spécimen', expr: { var: 'image' } } }; },
        DOMAINE, '/entities/Specimen/attributes/forme/computed/expr'],
      ['attribut calculé à travers une relation', (p) => {
        relationVersSpecimen(p);
        dom(p).DemandeSortie.attributes.forme = { label: 'Forme', type: 'text', computed: { description: 'Forme du spécimen', expr: { var: 'specimen.image' } } };
      }, DOMAINE, '/entities/DemandeSortie/attributes/forme/computed/expr'],
      ['contrainte', (p) => { dom(p).Specimen.constraints = [{ rule: 'expr', expr: { '!!': [{ var: 'image' }] }, message: 'Spécimen requis' }]; }, DOMAINE, '/entities/Specimen/constraints/0/expr'],
      ['règle nommée', (p) => {
        mat(p).features.get('demander-sortie').rules.document.rules.specimenPresent = { label: 'Spécimen présent', usage: 'validation', entity: 'Specimen', expr: { '!!': [{ var: 'image' }] }, message: 'Spécimen requis' };
      }, `${M}/features/demander-sortie/rules.json`, '/rules/specimenPresent/expr'],
      ['filtre de droits', (p) => { roles(p).administrateur.entities.Specimen = { access: 'write', filter: { rule: 'expr', expr: { '!!': [{ var: 'image' }] } } }; },
        ROLES, '/roles/administrateur/entities/Specimen/filter/expr'],
      ['charge utile d\'un événement (émis par emit ou par le cycle de vie)', (p) => {
        mat(p).events = ajouter(p, `${M}/events.json`, { events: { SpecimenDepose: { label: 'Spécimen déposé', version: 1, entity: 'Specimen', payload: { image: { type: 'text', from: 'image' } } } } }).document;
        mat(p).evenementsPresents = true;
      }, `${M}/events.json`, '/events/SpecimenDepose/payload/image/from'],
      ['modèle de notification', (p) => {
        mat(p).notifications = ajouter(p, `${M}/notifications.json`, { notifications: { 'specimen-depose': { label: 'Spécimen déposé', entity: 'Specimen', channels: ['inApp'], subject: 'Spécimen {{image}}', body: 'Déposé.' } } }).document;
        mat(p).notificationsPresentes = true;
      }, `${M}/notifications.json`, '/notifications/specimen-depose/subject'],
      ['réaction d\'abonnement', (p) => {
        mat(p).events = ajouter(p, `${M}/events.json`, { events: { EquipementCree: { label: 'Équipement créé', version: 1, entity: 'Equipement', lifecycle: { on: ['created'] }, payload: { code: { type: 'text', from: 'code' } } } } }).document;
        mat(p).evenementsPresents = true;
        mat(p).features.get('gerer-specimens').subscriptions = ajouter(p, `${M}/features/gerer-specimens/subscriptions.json`,
          { subscriptions: [{ event: 'EquipementCree', reaction: { create: { entity: 'Specimen', set: { image: { var: 'code' } } } } }] });
      }, `${M}/features/gerer-specimens/subscriptions.json`, '/subscriptions/0/reaction/create/set/image'],
      ['when d\'un composant d\'écran (par sa règle de condition)', (p) => {
        mat(p).features.get('gerer-specimens').rules = ajouter(p, `${M}/features/gerer-specimens/rules.json`,
          { rules: { aUnSpecimen: { label: 'A un spécimen', usage: 'condition', entity: 'Specimen', expr: { '!!': [{ var: 'image' }] } } } });
        mat(p).features.get('gerer-specimens').screens.get('specimen-list').document.content[1].heading.when = 'aUnSpecimen';
      }, `${M}/features/gerer-specimens/rules.json`, '/rules/aUnSpecimen/expr'],
      // Décision 8 amendée (étape 7) : le field direct d'un écran form du registre est admis (dépôt seul) ; tout le reste
      // reste refusé, dont un field dans un autre modèle d'écran, un écran d'une autre entité ou un chemin.
      ['champ d\'un écran qui n\'est pas un formulaire (dashboard du registre)', (p) => {
        const ecran = mat(p).features.get('gerer-specimens').screens.get('specimen-detail').document;
        ecran.template = 'dashboard';
      }, `${M}/features/gerer-specimens/screens/specimen-detail.json`, '/content/3/row/content/1/field/bind'],
      ['champ d\'un formulaire d\'une autre entité, par un chemin', (p) => {
        relationVersSpecimen(p);
        mat(p).features.get('demander-sortie').screens.get('sortie-detail').document.content.push({ field: { bind: 'specimen.image' } });
      }, `${M}/features/demander-sortie/screens/sortie-detail.json`, `/content/${base.modules.get('materiel').features.get('demander-sortie').screens.get('sortie-detail').document.content.length}/field/bind`],
      ['composant autre qu\'un champ dans le formulaire du registre', (p) => {
        mat(p).features.get('gerer-specimens').screens.get('specimen-detail').document.content.push({ table: { bind: ['image'] } });
      }, `${M}/features/gerer-specimens/screens/specimen-detail.json`, '/content/5/table/bind'],
    ]) {
      test(`spécimen lu hors du rendu : ${canal}`, () => {
        assert.match(attendre(verifier(mutation), { code: 'specimen-lu-hors-rendu', fichier, chemin }), /« Specimen\.image » est un spécimen de signature/);
      });
    }

    test('décision 8 amendée : le champ direct du formulaire du registre est admis en dépôt seul', () => {
      const ecran = base.modules.get('materiel').features.get('gerer-specimens').screens.get('specimen-detail').document;
      assert.equal(ecran.template, 'form');
      assert.deepEqual(ecran.content[3].row.content[1], { field: { bind: 'image' } });
      assert.deepEqual(verifierProjet(base).anomalies.filter((a) => a.code === 'specimen-lu-hors-rendu'), []);
    });

    test('spécimen lu hors du rendu : valeur d\'un document, colonne d\'écran, étape de scénario', () => {
      attendre(verifier((p) => {
        dom(p).DemandeSortie.relations.specimen = { kind: 'manyToOne', target: 'Specimen', label: 'Spécimen' };
        doc(p).fields.motif = { value: 'specimen.image' };
      }), { code: 'specimen-lu-hors-rendu', fichier: DOCUMENTS, chemin: CHAMP('motif', 'value') });
      attendre(verifier((p) => { mat(p).features.get('gerer-specimens').screens.get('specimen-list').document.content[2].table.bind.push('image'); }),
        { code: 'specimen-lu-hors-rendu', fichier: 'modules/materiel/features/gerer-specimens/screens/specimen-list.json', chemin: '/content/2/table/bind' });
      attendre(verifier((p) => { scenarios(p, 'gerer-specimens')[2].steps.unshift({ as: 'ibrahima', create: 'Specimen', with: { titulaire: 'A005', image: 'specimen-a001.png' } }); }),
        { code: 'specimen-lu-hors-rendu', fichier: 'modules/materiel/features/gerer-specimens/scenarios.json', chemin: '/scenarios/2/steps/0/with/image' });
    });
  });

  describe('droits et production', () => {
    test('rubrique documents d\'un rôle : document inconnu', () => {
      attendre(verifier((p) => { roles(p).chef.documents = ['bon-de-retour']; }), { code: 'reference-inconnue', fichier: ROLES, chemin: '/roles/chef/documents/0' });
    });

    test('produce : document inconnu ; attachTo inconnu, d\'un autre type, ou modifiable', () => {
      attendre(verifier((p) => { production(p).document = 'bon-de-retour'; }), { code: 'reference-inconnue', fichier: WORKFLOW, chemin: '/transitions/1/onComplete/0/produce/document' });
      for (const mutation of [(p) => { production(p).attachTo = 'bon'; }, (p) => { production(p).attachTo = 'motif'; }, (p) => { delete dom(p).DemandeSortie.attributes.bonSigne.readOnly; }]) {
        assert.match(attendre(verifier(mutation), { code: 'document-attache-invalide', fichier: WORKFLOW, chemin: '/transitions/1/onComplete/0/produce/attachTo' }), /type file en lecture seule/);
      }
    });

    test('étape d\'un circuit à remplaçant montrée sans la personne remplacée : avertissement remplacement-non-mentionne, un par étape', () => {
      const POUR = ['visa_chef_pour', 'visa_magasin_pour'];
      const deleguer = (p) => { for (const c of POUR) { delete doc(p).fields[c]; doc(p).blank.push(c); } };
      const tus = (r) => r.anomalies.filter((a) => a.code === 'remplacement-non-mentionne').map((a) => [a.gravite, a.fichier, a.chemin]);
      const r = verifier(deleguer);
      assert.deepEqual(tus(r), [['avertissement', DOCUMENTS, CHAMP('visa_chef')], ['avertissement', DOCUMENTS, CHAMP('visa_magasin')]], formaterAnomalies(r.anomalies));
      const dit = verifier((p) => { deleguer(p); doc(p).fields.issue_magasin = { step: 'visas.magasin', show: 'onBehalfOf' }; });
      assert.deepEqual(tus(dit), [['avertissement', DOCUMENTS, CHAMP('visa_chef')]]);
      const sansNom = verifier((p) => { deleguer(p); for (const c of ['visa_chef', 'visa_chef_signature', 'visa_magasin', 'visa_magasin_signature']) doc(p).fields[c] = { value: 'motif' }; });
      assert.deepEqual(tus(sansNom), [], 'une date ou une issue seule ne nomme personne');
      const sansRemplacant = verifier((p) => { deleguer(p); delete workflow(p).approvals.visas.delegation; });
      assert.deepEqual(tus(sansRemplacant), []);
      const transition = verifier((p) => { deleguer(p); const w = workflow(p); doc(p).fields.visa_chef_date = { transition: w.transitions.find((t) => t.approval === 'visas').id, show: 'by' }; });
      assert.equal(tus(transition).some(([, , c]) => c === CHAMP('visa_chef_date')), true);
    });
    test('membre caché à un rôle qui obtient le document : avertissement document-revele-membre', () => {
      const r = verifier((p) => { roles(p).chef.entities.DemandeSortie = { access: 'read', attributes: { motif: 'none' } }; });
      assert.match(attendre(r, { code: 'document-revele-membre', fichier: DOCUMENTS, chemin: CHAMP('motif', 'value'), gravite: 'avertissement' }), /le rôle « chef » peut obtenir le document « bon-de-sortie », qui affiche « motif »/);
      assert.equal(r.valide, true);
    });

    test('document-revele-membre : membre atteint par un chemin, à none', () => {
      const r = verifier((p) => { roles(p).chef.entities.Equipement = { access: 'read', attributes: { libelle: 'none' } }; });
      assert.match(attendreAussiDansLesRangees(r, { code: 'document-revele-membre', gravite: 'avertissement' }), /« Equipement\.libelle »/);
      assert.equal(r.valide, true);
    });

    test('document-revele-membre : rôle sans droit sur l\'entité atteinte (seuls une relation et l\'attribut d\'affichage s\'y lisent)', () => {
      // Sans droit sur Equipement, la fiche du chef omet equipement.code ; equipement.libelle (affichage) reste lu.
      const r = verifier((p) => {
        delete roles(p).chef.entities.Equipement;
        doc(p).fields.motif = { value: 'equipement.code' };
      });
      assert.match(attendre(r, { code: 'document-revele-membre', fichier: DOCUMENTS, chemin: CHAMP('motif', 'value'), gravite: 'avertissement' }),
        /le rôle « chef » peut obtenir le document « bon-de-sortie », qui affiche « equipement\.code », alors qu'il ne lit pas « Equipement\.code »/);
      assert.equal(r.valide, true);
    });

    test('document-revele-membre : entité d\'un autre module, jugée par les rôles de ce module tenus avec le rôle', () => {
      // Aucun rôle applicatif qui obtient le bon (rubrique documents, ou lecture du bon produit pour le contrôleur)
      // n'inclut un rôle de rh-socle : la fiche ne leur montre pas demandeur.matricule.
      const r = verifier((p) => { doc(p).fields.motif = { value: 'demandeur.matricule' }; });
      const avertissements = r.anomalies.filter((a) => a.gravite === 'avertissement');
      assert.deepEqual(avertissements.map((a) => [a.code, a.chemin]), ['demandeur', 'chef', 'magasinier', 'controleur'].map(() => ['document-revele-membre', CHAMP('motif', 'value')]), formaterAnomalies(r.anomalies));
      assert.deepEqual(avertissements.map((a) => /le rôle « ([a-z]+) »/.exec(a.message)[1]), ['demandeur', 'chef', 'magasinier', 'controleur']);
      assert.ok(avertissements.every((a) => /« Agent\.matricule »/.test(a.message)));
      // Un rôle applicatif qui inclut un rôle de rh-socle lecteur des agents lève l'avertissement pour ce rôle.
      const lu = verifier((p) => {
        doc(p).fields.motif = { value: 'demandeur.matricule' };
        p.app.roles['chef-service'].includes.push('rh-socle:administrateur');
      });
      assert.deepEqual(lu.anomalies.filter((a) => a.gravite === 'avertissement').map((a) => /le rôle « ([a-z]+) »/.exec(a.message)[1]), ['demandeur', 'magasinier', 'controleur']);
    });

    test('chemin qui finit sur une relation vers plusieurs : reference-inconnue', () => {
      const message = attendre(verifier((p) => {
        dom(p).DemandeSortie.relations.accessoires = { kind: 'manyToMany', target: 'Equipement', label: 'Accessoires' };
        doc(p).fields.motif = { value: 'accessoires' };
      }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: CHAMP('motif', 'value') });
      assert.match(message, /« accessoires » mène à plusieurs enregistrements/);
    });

    test('produce : attachTo qui n\'admet pas le PDF, ou qui borne sa taille : document-attache-invalide', () => {
      const chemin = '/transitions/1/onComplete/0/produce/attachTo';
      assert.match(attendre(verifier((p) => { dom(p).DemandeSortie.attributes.bonSigne.accept = ['image/png']; }), { code: 'document-attache-invalide', fichier: WORKFLOW, chemin }),
        /n'admet pas le PDF \(accept : image\/png\)/);
      assert.match(attendre(verifier((p) => { dom(p).DemandeSortie.attributes.bonSigne.maxSize = '1KB'; }), { code: 'document-attache-invalide', fichier: WORKFLOW, chemin }),
        /borne la taille de ses fichiers \(maxSize 1KB\)/);
    });

    test('étape citée d\'un circuit que deux cycles de vie déclarent : l\'unique etape-ambigue est sur le cycle de vie', () => {
      const fichier = `${M}/features/demander-sortie/second.json`;
      const r = verifier((p) => {
        mat(p).features.get('demander-sortie').elements.set('second.json', ajouter(p, fichier, {
          type: 'workflow', label: 'Second cycle', entity: 'DemandeSortie', stateField: 'statut', initial: 'BROUILLON', final: ['VALIDEE'], editableStates: ['BROUILLON'],
          transitions: [{ id: 'controler', label: 'Contrôler', from: 'SOUMISE', to: 'VALIDEE', approval: 'visas' }],
          approvals: { visas: { label: 'Autres visas', mode: 'sequential', steps: [{ name: 'chef', label: 'Contrôle', approver: { role: 'chef' } }] } },
        }));
      });
      const ambigues = r.anomalies.filter((a) => a.code === 'etape-ambigue');
      assert.equal(ambigues.length, 1, formaterAnomalies(r.anomalies));
      assert.match(ambigues[0].fichier, /features\/demander-sortie\/(workflow|second)\.json$/);
      assert.equal(ambigues[0].chemin, '/approvals/visas');
      assert.equal(r.anomalies.filter((a) => a.fichier === DOCUMENTS).length, 0, formaterAnomalies(r.anomalies));
    });

    test('lignes répétées : liste sans borne ou plus longue que le gabarit : composition-non-bornee', () => {
      const chemin = `${RANGEES}/count`;
      assert.match(attendre(verifier((p) => { delete dom(p).DemandeSortie.relations.complements.maxItems; }), { code: 'composition-non-bornee', fichier: DOCUMENTS, chemin }), /n'a pas de nombre de lignes au plus/);
      assert.match(attendre(verifier((p) => { dom(p).DemandeSortie.relations.complements.maxItems = 11; }), { code: 'composition-non-bornee', fichier: DOCUMENTS, chemin }), /admet 11 lignes \(maxItems\), le gabarit n'a que 10 rangée/);
      assert.equal(verifier((p) => { dom(p).DemandeSortie.relations.complements.maxItems = 10; }).valide, true);
    });

    test('lignes répétées : relation inconnue, relation qui n\'est pas une composition, chemin inconnu depuis la ligne', () => {
      attendre(verifier((p) => { doc(p).rows.complements.relation = 'absente'; }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: `${RANGEES}/relation` });
      assert.match(attendre(verifier((p) => { doc(p).rows.complements.relation = 'equipement'; }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: `${RANGEES}/relation` }), /n'est pas une composition/);
      attendre(verifier((p) => { doc(p).rows.complements.fields.quantite.value = 'motif'; }), { code: 'reference-inconnue', fichier: DOCUMENTS, chemin: COLONNE('quantite', 'value') });
    });

    test('lignes répétées : colonne absente du gabarit, sorte incompatible, champ rempli deux fois : une anomalie par colonne', () => {
      assert.match(attendre(verifier((p) => { doc(p).rows.complements.fields.poids = { value: 'quantite' }; }), { code: 'champ-de-gabarit-inconnu', fichier: DOCUMENTS, chemin: COLONNE('poids') }), /et 7 autre\(s\)/);
      attendre(verifier((p) => { doc(p).rows.complements.fields.fragile.value = 'quantite'; }), { code: 'source-incompatible', fichier: DOCUMENTS, chemin: COLONNE('fragile') });
      attendre(verifier((p) => { doc(p).fields['complements.2.quantite'] = { value: 'quantite' }; }), { code: 'champ-de-gabarit-double', fichier: DOCUMENTS, chemin: COLONNE('quantite') });
    });

    test('lignes répétées retirées : les champs numérotés redeviennent libres (avertissement)', () => {
      const r = verifier((p) => { delete doc(p).rows; for (const f of ['demander-sortie', 'viser-sorties']) for (const s of scenarios(p, f)) for (const e of s.steps) if (e.expect?.document?.fields) for (const c of Object.keys(e.expect.document.fields)) if (c.startsWith('complements.')) delete e.expect.document.fields[c]; });
      const vus = r.anomalies.filter((a) => a.gravite !== 'information');
      assert.deepEqual([vus.length, [...new Set(vus.map((a) => a.code))]], [30, ['champ-de-gabarit-libre']], formaterAnomalies(r.anomalies));
      assert.equal(r.valide, true);
    });

    test('document figé dont un chemin traverse une entité cloisonnée : document-chemin-cloisonne', () => {
      const message = attendreAussiDansLesRangees(verifier((p) => {
        p.app.activations.organization = true;
        dom(p).Equipement.relations = { ...(dom(p).Equipement.relations ?? {}), structure: { kind: 'manyToOne', target: 'rh-socle:Structure', label: 'Structure' } };
        dom(p).Equipement.behaviors = { ...(dom(p).Equipement.behaviors ?? {}), dataScope: 'structure' };
        for (const r of Object.values(roles(p))) if (r.entities?.Equipement) r.scope = 'all';
      }), { code: 'document-chemin-cloisonne' });
      assert.match(message, /recopiez la valeur sur l'enregistrement par un set de la transition/);
    });
  });

  describe('constat document des scénarios', () => {
    const CONSTAT = '/scenarios/0/steps/0/expect/document';
    const SC = 'modules/materiel/features/demander-sortie/scenarios.json';
    const constat = (p) => scenarios(p, 'demander-sortie')[0].steps[0].expect.document;
    test('document inconnu, champ inconnu, persona inconnu, resolves hors du code de vérification', () => {
      attendre(verifier((p) => { constat(p).name = 'bon-de-retour'; }), { code: 'reference-inconnue', fichier: SC, chemin: `${CONSTAT}/name` });
      attendre(verifier((p) => { constat(p).fields.inconnu = 'x'; }), { code: 'reference-inconnue', fichier: SC, chemin: `${CONSTAT}/fields/inconnu` });
      attendre(verifier((p) => { constat(p).fields.visa_chef = { persona: 'personne' }; }), { code: 'persona-inconnu', fichier: SC, chemin: `${CONSTAT}/fields/visa_chef` });
      attendre(verifier((p) => { constat(p).fields.motif = { resolves: true }; }), { code: 'valeur-invalide', fichier: SC, chemin: `${CONSTAT}/fields/motif` });
    });
  });
  describe('approbations des documents (signoffs.json, décision 9)', () => {
    const A = 'materiel:bon-de-sortie';
    const approbation = (p) => p.signoffs.document.documents[A];
    const lieu = (...suite) => ['/documents', A, ...suite].join('/');
    test('document inconnu, scénario inconnu ou tenu à l\'écart, enregistrement absent ou d\'une autre entité, persona inconnu', () => {
      attendre(verifier((p) => { p.signoffs.document.documents['materiel:bon-de-retour'] = approbation(p); delete p.signoffs.document.documents[A]; }),
        { code: 'reference-inconnue', fichier: 'signoffs.json', chemin: '/documents/materiel:bon-de-retour' });
      attendre(verifier((p) => { approbation(p).scenario = 'materiel:inconnu'; }), { code: 'scenario-inconnu', fichier: 'signoffs.json', chemin: lieu('scenario') });
      const tenu = scenarios(base, 'viser-sorties').find((x) => x.holdout).id;
      const message = attendre(verifier((p) => { approbation(p).scenario = `materiel:${tenu}`; }), { code: 'scenario-tenu-a-l-ecart', fichier: 'signoffs.json', chemin: lieu('scenario') });
      assert.match(message, /choisissez un scénario ordinaire/);
      attendre(verifier((p) => { approbation(p).record = 'autre'; }), { code: 'reference-inconnue', fichier: 'signoffs.json', chemin: lieu('record') });
      attendre(verifier((p) => {
        const sc = scenarios(p, 'viser-sorties').find((x) => `materiel:${x.id}` === approbation(p).scenario);
        sc.steps.unshift({ as: 'ibrahima', create: 'Equipement', name: 'materiel', with: { code: 'EQ-X', libelle: 'Équipement fictif' } });
        approbation(p).record = 'materiel';
      }), { code: 'reference-inconnue', fichier: 'signoffs.json', chemin: lieu('record') });
      attendre(verifier((p) => { approbation(p).persona = 'personne'; }), { code: 'persona-inconnu', fichier: 'signoffs.json', chemin: lieu('persona') });
    });
  });
});
