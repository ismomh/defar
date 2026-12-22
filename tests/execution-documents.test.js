// Documents dans l'exécution de référence (docs/conception-documents.md, décisions 7 à 9 ; docs/execution.md,
// « Documents ») : rendu à la demande et droits, document figé par produce dans la transaction, code de
// vérification, spécimens jamais servis. Sur le projet d'épreuve fictif examples/epreuve-documents.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { fermerLePont, lireValeursJointes, lireChampsRemplis } from '../src/pdf/pont.js';
import { FORMAT_DES_VALEURS } from '../src/execution/documents.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const projetDeBase = await chargerProjet(join(racine, 'examples/epreuve-documents'), { catalogue: join(racine, 'examples/catalogue') });
assert.equal(verifierProjet(projetDeBase).valide, true);
const D = '/api/data/materiel/DemandeSortie';
after(() => fermerLePont());

/** Moteur et API d'essai du projet, après une mutation facultative du projet chargé, puis du modèle résolu. */
function demarrer({ projet: muterProjet = () => {}, modele: muterModele = () => {} } = {}) {
  const projet = structuredClone(projetDeBase);
  muterProjet(projet);
  const { modele, essai, ressources } = resoudreProjet(projet);
  muterModele(modele);
  const moteur = creerMoteur(modele, { implementations: new Map(), essai, ressources });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appel = (persona, methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  const ok = (persona, methode, chemin, corps, requete) => {
    const r = appel(persona, methode, chemin, corps, requete);
    assert.ok(r.status < 400, `${methode} ${chemin} : ${r.status} ${JSON.stringify(r.corps)}`);
    return r.corps;
  };
  return { moteur, api, appel, ok };
}

/** Une demande d'Awa, soumise ou non. */
function demande(ctx, { soumettre = true, reference = 'DS-2027-0101' } = {}) {
  const equipement = ctx.ok('awa', 'GET', '/api/data/materiel/Equipement').items.find((e) => e.code === 'VID-01').id;
  const d = ctx.ok('awa', 'POST', D, { reference, equipement, quantite: 1, urgent: false, priorite: 'HAUTE', dateSortie: '2027-01-15', motif: 'Essai fictif' });
  if (soumettre) ctx.ok('awa', 'POST', `${D}/${d.id}/transitions/soumettre`, {});
  return d.id;
}

describe('document à la demande', () => {
  test('valeurs canoniques et PDF : non définitif, sans code, champs remplis en lecture seule, valeurs jointes identiques', () => {
    const ctx = demarrer();
    const id = demande(ctx);
    const valeurs = ctx.ok('awa', 'GET', `${D}/${id}/_documents/bon-de-sortie`, null, { format: 'values' });
    assert.equal(valeurs.format, FORMAT_DES_VALEURS);
    assert.equal(valeurs.definitive, false);
    assert.equal(valeurs.fields.statut_document, 'Document non définitif');
    assert.equal(valeurs.fields.code, null);
    assert.equal(valeurs.fields.priorite, 'Haute');
    assert.equal(valeurs.fields.visa_chef, null);
    assert.deepEqual(valeurs.fields.signature_demandeur, { image: valeurs.fields.signature_demandeur.image, by: 'A001' });
    assert.match(valeurs.fields.signature_demandeur.image, /^[0-9a-f]{64}$/);
    const pdf = ctx.appel('moussa', 'GET', `${D}/${id}/_documents/bon-de-sortie`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.type, 'application/pdf');
    assert.equal(pdf.cache, 'no-store');
    const octets = Buffer.from(pdf.corps, 'base64');
    const jointes = JSON.parse(lireValeursJointes(octets));
    assert.deepEqual({ ...jointes, producedAt: null }, { ...valeurs, producedAt: null });
    const remplis = lireChampsRemplis(octets);
    assert.equal(remplis.reference.valeur, 'DS-2027-0101');
    assert.equal(remplis.priorite.valeur, 'Haute');
    assert.ok(Object.values(remplis).every((c) => c.lectureSeule), 'tous les champs du rendu sont en lecture seule');
  });

  test('format inconnu : 400 avant tout contrôle de droits ; document inconnu : 404', () => {
    const ctx = demarrer();
    const id = demande(ctx);
    assert.equal(ctx.appel('awa', 'GET', `${D}/${id}/_documents/bon-de-sortie`, null, { format: 'docx' }).status, 400);
    assert.equal(ctx.appel('awa', 'GET', `${D}/${id}/_documents/bon-de-retour`).status, 404);
    // Le format est contrôlé d'abord : 400, et non 404 (enregistrement invisible) ou 403 (rôle qui ne cite pas le document).
    assert.equal(ctx.appel('mariama', 'GET', `${D}/${id}/_documents/bon-de-sortie`, null, { format: 'docx' }).status, 400);
    assert.equal(ctx.appel('ibrahima', 'GET', `${D}/${id}/_documents/bon-de-sortie`, null, { format: 'docx' }).status, 400);
    // Code de vérification mal encodé : 404, comme un code inconnu ou mal formé, et non une erreur inattendue.
    assert.equal(ctx.appel('awa', 'GET', '/api/documents/verification/%E0%A4%A').status, 404);
    assert.equal(ctx.appel('awa', 'GET', '/api/documents/verification/0000').status, 404);
  });

  test('suite d\'un chemin vers une entité cloisonnée : vide à la demande pour qui ne voit pas la cible', () => {
    // Mutation fictive : les équipements sont cloisonnés par structure ; VID-01 relève de la structure LOG ; le chef
    // (Moussa, rattaché à ETU) a la portée de sa structure ; le document n'est qu'à la demande (pas de produce).
    // Le modèle résolu ne sert qu'au moteur : jeu-essai-insuffisant, que le validateur rendrait, est sans effet ici.
    const ctx = demarrer({
      projet: (p) => {
        const mat = p.modules.get('materiel');
        p.app.activations.organization = true;
        mat.domain.entities.Equipement.relations = { structure: { kind: 'manyToOne', target: 'rh-socle:Structure', label: 'Structure' } };
        mat.domain.entities.Equipement.behaviors = { dataScope: 'structure' };
        for (const r of Object.values(mat.roles.roles)) if (r.entities?.Equipement) r.scope = 'all';
        mat.roles.roles.chef.scope = 'structure';
        delete mat.features.get('demander-sortie').elements.get('workflow.json').document.transitions[1].onComplete;
        mat.data.get('equipements').document.rows[0].structure = 'LOG';
      },
    });
    const id = demande(ctx, { soumettre: false });
    // Le lien reste montré dans la fiche, comme le dit la règle 9b ; la suite du chemin est vide pour Moussa.
    assert.equal(ctx.ok('moussa', 'GET', `${D}/${id}`).equipement._display, 'Vidéoprojecteur portable');
    assert.equal(ctx.ok('moussa', 'GET', `${D}/${id}/_documents/bon-de-sortie`, null, { format: 'values' }).fields.equipement, null);
    assert.equal(ctx.ok('awa', 'GET', `${D}/${id}/_documents/bon-de-sortie`, null, { format: 'values' }).fields.equipement, 'Vidéoprojecteur portable');
  });

  test('droits : 404 pour qui ne voit pas l\'enregistrement, 403 pour qui le voit sans rôle qui cite le document', () => {
    const ctx = demarrer();
    const id = demande(ctx);
    assert.equal(ctx.appel('mariama', 'GET', `${D}/${id}/_documents/bon-de-sortie`).status, 404);
    assert.equal(ctx.appel('ibrahima', 'GET', `${D}/${id}/_documents/bon-de-sortie`).status, 403);
    assert.deepEqual(ctx.ok('ibrahima', 'GET', `${D}/${id}`)._allowed.documents, []);
    assert.deepEqual(ctx.ok('awa', 'GET', `${D}/${id}`)._allowed.documents, ['bon-de-sortie']);
  });

  test('rôle qui cite le document mais ne voit pas l\'enregistrement, quand un autre rôle de la personne le voit : 403', () => {
    // Mariama est demandeuse (filtre « ses demandes ») et contrôleuse (lit tout, sans citer le document).
    const ctx = demarrer({ projet: (p) => { p.trial.document.personas.mariama.roles = ['demandeur', 'controleur']; } });
    const id = demande(ctx);
    assert.equal(ctx.ok('mariama', 'GET', `${D}/${id}`).id, id);
    assert.equal(ctx.appel('mariama', 'GET', `${D}/${id}/_documents/bon-de-sortie`).status, 403);
    assert.deepEqual(ctx.ok('mariama', 'GET', `${D}/${id}`)._allowed.documents, []);
  });
});

describe('document figé (produce)', () => {
  test('produit à la dernière décision du circuit, attaché en lecture seule, définitif, code vérifiable', () => {
    const ctx = demarrer();
    const id = demande(ctx);
    ctx.ok('moussa', 'POST', `${D}/${id}/transitions/valider`, {});
    const fin = ctx.ok('fatou', 'POST', `${D}/${id}/transitions/valider`, {});
    assert.equal(fin.statut, 'VALIDEE');
    assert.equal(fin.bonSigne.name, 'bon-de-sortie.pdf');
    const fichier = ctx.appel('ibrahima', 'GET', `/api/files/${fin.bonSigne.id}`);
    assert.equal(fichier.status, 200);
    const valeurs = JSON.parse(lireValeursJointes(Buffer.from(fichier.corps, 'base64')));
    assert.equal(valeurs.definitive, true);
    assert.equal(valeurs.fields.statut_document, 'Document définitif');
    assert.match(valeurs.fields.code, /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    assert.equal(valeurs.fields.issue_magasin, 'Accord');
    assert.equal(valeurs.fields.visa_magasin_signature.image, null, 'Fatou n\'a pas de spécimen : emplacement vide');
    // Le code se vérifie, en minuscules aussi ; l'enregistrement n'est rendu qu'à qui le lit.
    const pourMariama = ctx.ok('mariama', 'GET', `/api/documents/verification/${valeurs.fields.code}`);
    const pourAwa = ctx.ok('awa', 'GET', `/api/documents/verification/${valeurs.fields.code.toLowerCase()}`);
    assert.equal(pourMariama.document, 'materiel:bon-de-sortie');
    assert.equal(pourMariama.record, undefined);
    assert.equal(pourAwa.record?.id, id);
    assert.equal(ctx.appel('awa', 'GET', '/api/documents/verification/0000-0000-0000').status, 404);
  });

  test('un rendu qui échoue fait échouer la transition : rien n\'est écrit, ni fichier, ni historique, ni décision', () => {
    // Une valeur d'export que le gabarit ne propose pas : le remplissage refuse l'option.
    const ctx = demarrer({ modele: (m) => { Object.values(m.documents)[0].fields.priorite.options.HAUTE = 'Inexistante'; } });
    const id = demande(ctx);
    ctx.ok('moussa', 'POST', `${D}/${id}/transitions/valider`, {});
    const fichiers = ctx.moteur.magasin.tous('_files').length;
    const historique = ctx.ok('awa', 'GET', `${D}/${id}/_history`).items.length;
    const r = ctx.appel('fatou', 'POST', `${D}/${id}/transitions/valider`, {});
    assert.equal(r.status, 422);
    assert.equal(r.corps.code, 'validation');
    assert.equal(r.corps.errors[0].code, 'document');
    const apres = ctx.ok('awa', 'GET', `${D}/${id}`);
    assert.equal(apres.statut, 'SOUMISE');
    assert.equal(apres.bonSigne, null);
    assert.equal(ctx.moteur.magasin.tous('_files').length, fichiers);
    assert.equal(ctx.ok('awa', 'GET', `${D}/${id}/_history`).items.length, historique);
    // La décision de Fatou n'est pas consignée : elle peut encore décider.
    assert.ok(ctx.ok('fatou', 'GET', `${D}/${id}`)._allowed.transitions.includes('valider'));
  });
});

describe('spécimens de signature', () => {
  test('jamais servis : 404 sur le fichier, attribut présenté sans identifiant', () => {
    const ctx = demarrer();
    const specimen = ctx.moteur.magasin.tous('materiel:Specimen')[0];
    assert.equal(ctx.appel('ibrahima', 'GET', `/api/files/${specimen.image.id}`).status, 404);
    const lu = ctx.ok('ibrahima', 'GET', `/api/data/materiel/Specimen/${specimen.id}`);
    assert.equal(lu.image.id, undefined);
    assert.equal(lu.image.contentType, 'image/png');
    assert.ok(lu.image.size > 0);
  });

  test('déposant et titulaire : servi entre le dépôt et l\'attache, 404 ensuite, même après remplacement ; jamais la valeur d\'un attribut ordinaire', () => {
    // Mutations fictives : le magasin lit le registre (pour que le titulaire, Fatou, lise l'enregistrement de son
    // spécimen), et un équipement porte une photo, attribut image ordinaire que l'administrateur écrit.
    const ctx = demarrer({
      projet: (p) => {
        const mat = p.modules.get('materiel');
        mat.roles.roles.magasinier.entities.Specimen = 'read';
        mat.domain.entities.Equipement.attributes.photo = { label: 'Photo', type: 'image' };
      },
    });
    const png = ctx.moteur.magasin.tous('_files')[0].content;
    const depot = (nom) => ctx.ok('ibrahima', 'POST', '/api/files', { name: nom, contentType: 'image/png', content: png });
    const premier = depot('s1.png');
    assert.equal(ctx.appel('ibrahima', 'GET', `/api/files/${premier.id}`).status, 200, 'avant l\'attache, le déposant lit son fichier');
    const fatou = ctx.ok('ibrahima', 'GET', '/api/data/rh-socle/Agent').items.find((a) => a.matricule === 'A003');
    const specimen = ctx.ok('ibrahima', 'POST', '/api/data/materiel/Specimen', { titulaire: fatou.id, image: premier.id });
    assert.equal(ctx.appel('ibrahima', 'GET', `/api/files/${premier.id}`).status, 404, 'déposant');
    assert.equal(ctx.ok('fatou', 'GET', `/api/data/materiel/Specimen/${specimen.id}`).image.name, 's1.png', 'le titulaire lit l\'enregistrement');
    assert.equal(ctx.appel('fatou', 'GET', `/api/files/${premier.id}`).status, 404, 'titulaire');
    // Remplacé, l'ancien spécimen reste caché à tous, et le nouveau l'est aussi.
    const second = depot('s2.png');
    ctx.ok('ibrahima', 'PATCH', `/api/data/materiel/Specimen/${specimen.id}`, { image: second.id });
    for (const persona of ['ibrahima', 'fatou']) {
      assert.equal(ctx.appel(persona, 'GET', `/api/files/${premier.id}`).status, 404, `${persona}, ancien spécimen`);
      assert.equal(ctx.appel(persona, 'GET', `/api/files/${second.id}`).status, 404, `${persona}, nouveau spécimen`);
    }
    // Un fichier qui a été un spécimen ne devient pas la valeur d'un attribut ordinaire (servi à ses lecteurs).
    const equipement = ctx.ok('ibrahima', 'GET', '/api/data/materiel/Equipement').items[0];
    const refus = ctx.appel('ibrahima', 'PATCH', `/api/data/materiel/Equipement/${equipement.id}`, { photo: premier.id });
    assert.equal(refus.status, 422);
    assert.deepEqual(refus.corps.errors.map((e) => [e.path, e.code]), [['photo', 'format']]);
    assert.match(refus.corps.errors[0].message, /fichier inconnu/);
    // Un fichier ordinaire, lui, s'y attache et se lit.
    const photo = depot('photo.png');
    ctx.ok('ibrahima', 'PATCH', `/api/data/materiel/Equipement/${equipement.id}`, { photo: photo.id });
    assert.equal(ctx.appel('awa', 'GET', `/api/files/${photo.id}`).status, 200);
  });

  test('seul un fichier que la personne vient de déposer devient un spécimen : un bon figé, le fichier d\'un autre ou celui d\'un autre attribut sont refusés et restent lisibles', () => {
    // Mutation fictive : un équipement porte une photo, attribut image ordinaire que l'administrateur écrit.
    const ctx = demarrer({ projet: (p) => { p.modules.get('materiel').domain.entities.Equipement.attributes.photo = { label: 'Photo', type: 'image' }; } });
    const id = demande(ctx);
    ctx.ok('moussa', 'POST', `${D}/${id}/transitions/valider`, {});
    const bon = ctx.ok('fatou', 'POST', `${D}/${id}/transitions/valider`, {}).bonSigne;
    const specimen = ctx.moteur.magasin.tous('materiel:Specimen')[0];
    const png = ctx.moteur.magasin.tous('_files').find((f) => f.contentType === 'image/png').content;
    const refuse = (fichier, quoi) => {
      const r = ctx.appel('ibrahima', 'PATCH', `/api/data/materiel/Specimen/${specimen.id}`, { image: fichier });
      assert.equal(r.status, 422, `${quoi} : ${JSON.stringify(r.corps)}`);
      assert.deepEqual(r.corps.errors.map((e) => [e.path, e.code]), [['image', 'format']], quoi);
      assert.match(r.corps.errors[0].message, /fichier inconnu/, quoi);
    };
    // Le bon figé (marque produced) : refusé, et il reste téléchargeable.
    refuse(bon.id, 'document figé');
    assert.equal(ctx.appel('awa', 'GET', `/api/files/${bon.id}`).status, 200, 'le bon reste lisible par la demandeuse');
    assert.equal(ctx.moteur.magasin.lire('_files', bon.id).specimen, undefined, 'aucune marque posée');
    // Un fichier déposé par une autre personne : refusé, et toujours servi à son déposant.
    const dAwa = ctx.ok('awa', 'POST', '/api/files', { name: 'awa.png', contentType: 'image/png', content: png });
    refuse(dAwa.id, 'fichier d\'une autre personne');
    assert.equal(ctx.appel('awa', 'GET', `/api/files/${dAwa.id}`).status, 200);
    // Un fichier de la personne, déjà la valeur d'un attribut ordinaire : refusé, et toujours servi à ses lecteurs.
    const photo = ctx.ok('ibrahima', 'POST', '/api/files', { name: 'photo.png', contentType: 'image/png', content: png });
    const equipement = ctx.ok('ibrahima', 'GET', '/api/data/materiel/Equipement').items[0];
    ctx.ok('ibrahima', 'PATCH', `/api/data/materiel/Equipement/${equipement.id}`, { photo: photo.id });
    refuse(photo.id, 'photo d\'un équipement');
    assert.equal(ctx.appel('awa', 'GET', `/api/files/${photo.id}`).status, 200);
    // Le spécimen d'un autre titulaire ne passe pas d'un enregistrement du registre à un autre.
    const autre = ctx.moteur.magasin.tous('materiel:Specimen')[1];
    const r = ctx.appel('ibrahima', 'PATCH', `/api/data/materiel/Specimen/${specimen.id}`, { image: autre.image.id });
    assert.equal(r.status, 422);
    // Un fichier qu'il vient de déposer, lui, devient le spécimen.
    const neuf = ctx.ok('ibrahima', 'POST', '/api/files', { name: 'neuf.png', contentType: 'image/png', content: png });
    ctx.ok('ibrahima', 'PATCH', `/api/data/materiel/Specimen/${specimen.id}`, { image: neuf.id });
    assert.equal(ctx.appel('ibrahima', 'GET', `/api/files/${neuf.id}`).status, 404);
  });

  test('conditions d\'affichage : un brouillon ne pose jamais la marque spécimen', () => {
    // Mutation fictive du modèle résolu : l'écran du registre porte une condition d'affichage.
    const ctx = demarrer({
      modele: (m) => {
        m.rules['materiel:toujours'] = { module: 'materiel', name: 'toujours', usage: 'condition', entity: 'materiel:Specimen', label: 'Toujours', kind: 'expr', expr: { '==': [1, 1] } };
        m.screens['materiel:specimen-list'].content[1].heading.when = 'materiel:toujours';
      },
    });
    const png = ctx.moteur.magasin.tous('_files').find((f) => f.contentType === 'image/png').content;
    const depot = ctx.ok('ibrahima', 'POST', '/api/files', { name: 'brouillon.png', contentType: 'image/png', content: png });
    const r = ctx.ok('ibrahima', 'POST', '/api/screens/materiel/specimen-list/conditions', { image: depot.id });
    assert.deepEqual(r.conditions, { 'materiel:toujours': true });
    assert.equal(ctx.moteur.magasin.lire('_files', depot.id).specimen, undefined);
    assert.equal(ctx.appel('ibrahima', 'GET', `/api/files/${depot.id}`).status, 200);
  });

  test('OpenAPI : le spécimen est décrit sans identifiant (FichierRenduSeul), _allowed.documents dans Permissions', () => {
    const ctx = demarrer();
    const doc = ctx.ok('ibrahima', 'GET', '/api/openapi.json');
    const schemas = doc.components.schemas;
    assert.deepEqual(schemas['materiel.Specimen'].properties.image.anyOf.map((x) => x.$ref ?? x.type), ['#/components/schemas/FichierRenduSeul', 'null']);
    assert.deepEqual(schemas.FichierRenduSeul.required, ['name', 'size', 'contentType']);
    assert.equal(schemas.FichierRenduSeul.properties.id, undefined);
    assert.deepEqual(schemas['materiel.DemandeSortie'].properties.bonSigne.anyOf.map((x) => x.$ref ?? x.type), ['#/components/schemas/Fichier', 'null']);
    assert.deepEqual(schemas.Permissions.properties.documents, { type: 'array', items: { type: 'string' }, description: schemas.Permissions.properties.documents.description });
    // La fiche servie est conforme : image sans id, _allowed.documents présent.
    const lu = ctx.ok('ibrahima', 'GET', `/api/data/materiel/Specimen/${ctx.moteur.magasin.tous('materiel:Specimen')[0].id}`);
    assert.deepEqual(Object.keys(lu.image).sort(), ['contentType', 'name', 'size']);
  });
});

describe('nombre de lignes au plus et lignes répétées (docs/conception-rapports.md, décision R7)', () => {
  const LIGNES = '/api/data/materiel/LigneComplement';
  const lignes = (ctx, n) => {
    const equipement = ctx.ok('awa', 'GET', '/api/data/materiel/Equipement').items.find((e) => e.code === 'VID-01').id;
    return Array.from({ length: n }, (_, i) => ({ equipement, quantite: i + 1 }));
  };
  const BON = '_documents/bon-de-sortie';
  /** La ligne désigne sa demande par un membre visible, et le demandeur écrit les lignes elles-mêmes. */
  const lignesEcritesPourElles = (p) => {
    const m = p.modules.get('materiel');
    m.domain.entities.LigneComplement.relations.demande = { kind: 'manyToOne', target: 'DemandeSortie', label: 'Demande' };
    m.domain.entities.DemandeSortie.relations.complements.inverse = 'demande';
    m.roles.roles.demandeur.entities.LigneComplement = 'write';
  };

  test('une liste plus longue que sa borne est refusée à la création et à la modification, sur le membre de la liste', () => {
    const ctx = demarrer();
    const id = demande(ctx, { soumettre: false });
    ctx.ok('awa', 'PATCH', `${D}/${id}`, { complements: lignes(ctx, 10) });
    const r = ctx.appel('awa', 'PATCH', `${D}/${id}`, { complements: lignes(ctx, 11) });
    assert.equal(r.status, 422);
    assert.deepEqual(r.corps.errors, [{ path: 'complements', code: 'maxItems', message: '« Équipements complémentaires » compte 11 lignes : 10 au plus' }]);
    assert.equal(ctx.ok('awa', 'GET', `${D}/${id}`).complements.length, 10, 'rien n\'est écrit');
  });

  test('une ligne écrite pour elle-même est jugée sur la borne de la liste de son parent ; elle se modifie à la borne', () => {
    const ctx = demarrer({ projet: lignesEcritesPourElles });
    const id = demande(ctx, { soumettre: false });
    ctx.ok('awa', 'PATCH', `${D}/${id}`, { complements: lignes(ctx, 9) });
    const [ligne] = lignes(ctx, 1);
    const dixieme = ctx.ok('awa', 'POST', LIGNES, { ...ligne, demande: id });
    ctx.ok('awa', 'PATCH', `${LIGNES}/${dixieme.id}`, { quantite: 7 });
    const r = ctx.appel('awa', 'POST', LIGNES, { ...ligne, demande: id });
    assert.equal(r.status, 422);
    assert.deepEqual(r.corps.errors, [{ path: 'demande', code: 'maxItems', message: '« Équipements complémentaires » compte 11 lignes : 10 au plus' }]);
  });

  test('plus de lignes que de rangées (écrites avant la borne) : le document est refusé, la fiche se lit et se corrige', () => {
    const ctx = demarrer({ modele: (m) => { m.entities['materiel:DemandeSortie'].members.complements.maxItems = 12; } });
    const id = demande(ctx, { soumettre: false });
    ctx.ok('awa', 'PATCH', `${D}/${id}`, { complements: lignes(ctx, 11) });
    const r = ctx.appel('awa', 'GET', `${D}/${id}/${BON}`, null, { format: 'values' });
    assert.equal(r.status, 422);
    assert.deepEqual(r.corps.errors, [{ path: 'complements', code: 'document', message: '« Bon de sortie de matériel » ne peut pas être produit : « Équipements complémentaires » compte 11 lignes, le gabarit en contient 10 au plus' }]);
    ctx.ok('awa', 'PATCH', `${D}/${id}`, { complements: lignes(ctx, 2) });
    const { fields } = ctx.ok('awa', 'GET', `${D}/${id}/${BON}`, null, { format: 'values' });
    assert.deepEqual([fields['complements.1.quantite'], fields['complements.2.quantite'], fields['complements.3.quantite'], fields['complements.10.fragile']], ['1', '2', null, null]);
  });

  test('un moteur refuse un modèle qui s\'en sert sans la capacité', () => {
    const sans = (c) => () => demarrer({ modele: (m) => { m.capabilities = m.capabilities.filter((x) => x !== c); } });
    assert.throws(sans('maxItems/1'), /nombre de lignes au plus \(maxItems\) sans la capacité maxItems\/1 : materiel:DemandeSortie\.complements/);
    assert.throws(sans('documentRows/1'), /lignes répétées d'un document \(rows\) sans la capacité documentRows\/1 : materiel:bon-de-sortie/);
  });
});
