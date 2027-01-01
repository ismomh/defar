// Cloisonnement des données dans le moteur de référence (dataScope et scope, docs/conception-cloisonnement.md,
// décisions 1, 2, 6, 7 et 9, sections 6, 7 et 14 ; docs/execution.md, « Cloisonnement par structure ») : le projet
// d'épreuve fictif examples/epreuve-cloisonnement. Organigramme : DG → SITE-NORD (ANT-SEC-N, ANT-LOG-N), SITE-SUD
// (ANT-SEC-S), SITE-EST. Équipements cloisonnés par leur structure (relation directe), demandes de matériel par la
// structure du demandeur (chemin), lignes d'une demande cloisonnées d'office. yann (ANT-SEC-N) et zoe (SITE-SUD)
// gèrent les moyens de leur site ({ level: SITE }) ; ines (SITE-NORD) et marc (ANT-LOG-N) sont responsables
// (descendants) ; theo (SITE-NORD) correspond (structure) ; nora contrôle (all) ; rita cumule all et descendants.
import { test, describe, after } from 'node:test';
import { rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur, controlerModele } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { capacitesRequises } from '../src/primitives.js';
import { catalogueSansOrganisation } from './projets/catalogue-sans-organisation.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const projet = await chargerProjet(join(racine, 'examples/epreuve-cloisonnement'), { catalogue: CATALOGUE });
const resolu = resoudreProjet(projet);
const { implementations } = await chargerImplementations(projet, resolu.modele);
const D = '/api/data/acces/DemandeMateriel';
const E = '/api/data/acces/Equipement';

/** Moteur neuf sur le modèle (éventuellement retouché) ; appels de l'API au nom d'un persona. */
function preparer(retoucher = () => {}) {
  const modele = structuredClone(resolu.modele);
  retoucher(modele);
  const moteur = creerMoteur(modele, { implementations, essai: resolu.essai });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appeler = (identifiant, methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant });
  const trouver = (entite, cle, valeur) => moteur.magasin.tous(entite).find((x) => x[cle] === valeur && !x._deleted);
  const demande = (objet) => trouver('acces:DemandeMateriel', 'objet', objet);
  const equipement = (libelle) => trouver('acces:Equipement', 'libelle', libelle);
  const agent = (matricule) => trouver('rh-socle:Agent', 'matricule', matricule);
  const structure = (code) => trouver('rh-socle:Structure', 'code', code);
  const objets = (persona, requete = {}) => {
    const r = appeler(persona, 'GET', D, null, { size: 200, ...requete });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    return r.corps.items.map((x) => x.objet).sort();
  };
  return { moteur, api, appeler, demande, equipement, agent, structure, objets, modele };
}

const NORD = ['Cartouches d\'encre', 'Gants de manutention', 'Lecteur de badges', 'Tableau blanc'];
const SUD = ['Câbles réseau', 'Lampes torches'];

describe('cloisonnement : portées et composition avec le filtre', () => {
  test('chaque forme de portée, à l\'intérieur de chaque rôle ; le filtre du rôle se compose par un « et »', () => {
    const { objets } = preparer();
    assert.deepEqual(objets('yann'), NORD); // { level: SITE } depuis une antenne : le site entier
    assert.deepEqual(objets('zoe'), SUD);
    assert.deepEqual(objets('ines'), NORD); // descendants du site même
    assert.deepEqual(objets('marc'), ['Cartouches d\'encre', 'Gants de manutention']); // descendants de son antenne
    assert.deepEqual(objets('theo'), ['Tableau blanc']); // structure : sans les antennes
    assert.deepEqual(objets('lea'), ['Gants de manutention']); // filtre du rôle (ses demandes) et portée
    assert.deepEqual(objets('nora'), [...NORD, ...SUD].sort()); // all
  });

  test('cumul d\'un rôle transverse (all) et d\'un rôle restreint : le transverse n\'est pas annulé', () => {
    const { objets, moteur } = preparer();
    assert.deepEqual(objets('rita'), [...NORD, ...SUD].sort());
    // Le rôle restreint seul ne voit que le site Sud : la portée joue bien rôle par rôle.
    moteur.inscrire({ id: 'rita-seule', login: 'S203', label: 'Rita, responsable seulement', appRoles: ['responsable-site'] });
    assert.deepEqual(objets('rita-seule'), SUD);
  });

  test('personne sans fiche : aucun enregistrement cloisonné, et rien ne se crée en son nom hors de toute portée', () => {
    const { moteur, appeler, objets, structure } = preparer();
    moteur.inscrire({ id: 'fantome', login: 'X999', label: 'Sans fiche', appRoles: ['gestionnaire-moyens'] });
    assert.deepEqual(objets('fantome'), []);
    assert.equal(appeler('fantome', 'GET', E, null, { size: 200 }).corps.total, 0);
    const r = appeler('fantome', 'POST', E, { libelle: 'Perforateur', structure: structure('SITE-NORD').id });
    assert.equal(r.status, 403, JSON.stringify(r.corps));
  });

  test('enregistrement sans structure (maillon vide du chemin) : seul un rôle all le voit', () => {
    const { moteur, objets, agent } = preparer();
    const lea = agent('N101');
    moteur.magasin.remplacer('rh-socle:Agent', { ...lea, structure: null });
    assert.ok(!objets('yann').includes('Gants de manutention'));
    assert.ok(!objets('ines').includes('Gants de manutention'));
    assert.ok(objets('nora').includes('Gants de manutention'));
  });

  test('un rôle sans scope sur une entité cloisonnée ne voit rien (fermeture par défaut ; le validateur l\'exige)', () => {
    const { objets } = preparer((m) => { delete m.moduleRoles['acces:controleur-materiel'].scope; });
    assert.deepEqual(objets('nora'), []);
  });

  test('l\'enfant d\'une composition est cloisonné d\'office, accès direct compris', () => {
    // Un droit direct sur l'enfant (décision 6) : il suit la portée du parent.
    const { appeler, demande, modele } = preparer((m) => {
      m.moduleRoles['acces:gestionnaire-materiel'].entities['acces:LigneMateriel'] = { access: 'read', create: false, update: false, delete: false, attributes: {}, filter: null };
    });
    assert.deepEqual(modele.entities['acces:LigneMateriel'].behaviors.dataScope, ['demande', 'demandeur', 'structure']);
    const r = appeler('lea', 'PATCH', `${D}/${demande('Gants de manutention').id}`, { lignes: [{ designation: 'Gants', quantite: 4 }] });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const id = r.corps.lignes[0].id;
    assert.equal(appeler('yann', 'GET', `/api/data/acces/LigneMateriel/${id}`).status, 200);
    assert.equal(appeler('yann', 'GET', '/api/data/acces/LigneMateriel', null, { size: 200 }).corps.total, 1);
    assert.equal(appeler('zoe', 'GET', `/api/data/acces/LigneMateriel/${id}`).status, 404);
    assert.equal(appeler('zoe', 'GET', '/api/data/acces/LigneMateriel', null, { size: 200 }).corps.total, 0);
  });

  test('relation directe : à la création, la structure de l\'utilisateur par défaut', () => {
    const { appeler, moteur } = preparer();
    const r = appeler('yann', 'POST', E, { libelle: 'Défibrillateur' });
    assert.equal(r.status, 201, JSON.stringify(r.corps));
    assert.equal(moteur.magasin.lire('acces:Equipement', r.corps.id).structure, moteur.magasin.tous('rh-socle:Structure').find((s) => s.code === 'ANT-SEC-N').id);
    const defauts = appeler('yann', 'GET', `${E}/defaults`).corps;
    assert.equal(defauts.structure?.id ?? defauts.structure, moteur.magasin.tous('rh-socle:Structure').find((s) => s.code === 'ANT-SEC-N').id, JSON.stringify(defauts));
  });
});

describe('cloisonnement : écritures', () => {
  test('création hors portée : 403, rien n\'est écrit', () => {
    const { appeler, structure, moteur } = preparer();
    const avant = moteur.magasin.tous('acces:Equipement').length;
    const r = appeler('yann', 'POST', E, { libelle: 'Extincteur', structure: structure('SITE-SUD').id });
    assert.equal(r.status, 403, JSON.stringify(r.corps));
    assert.equal(r.corps.code, 'forbidden');
    assert.equal(moteur.magasin.tous('acces:Equipement').length, avant);
    // Modification qui sort l'enregistrement de la portée : 403 aussi.
    assert.equal(appeler('yann', 'PATCH', `${E}/${moteur.magasin.tous('acces:Equipement').find((x) => x.libelle === 'Perceuse').id}`, { structure: structure('SITE-SUD').id }).status, 403);
  });

  test('transition dont le set sort l\'enregistrement de la portée : 403, état et structure inchangés', () => {
    const { appeler, equipement, structure } = preparer();
    const projecteur = equipement('Vidéoprojecteur');
    const ok = appeler('yann', 'POST', `${E}/${projecteur.id}/transitions/expedier`, {});
    assert.equal(ok.status, 200, JSON.stringify(ok.corps));
    assert.equal(equipement('Vidéoprojecteur').structure, structure('SITE-NORD').id);
    const escabeau = equipement('Escabeau');
    const r = appeler('yann', 'POST', `${E}/${escabeau.id}/transitions/expedier`, {});
    assert.equal(r.status, 403, JSON.stringify(r.corps));
    assert.match(r.corps.detail ?? r.corps.title ?? JSON.stringify(r.corps), /périmètre/);
    assert.equal(equipement('Escabeau').statut, 'EN_SERVICE');
    assert.equal(equipement('Escabeau').structure, structure('SITE-NORD').id);
    // Le système (réaction, minuteur) n'est pas restreint.
    assert.doesNotThrow(() => franchirParLeSysteme(preparer(), 'Escabeau'));
  });
});

/** Le système franchit la transition sans contrôle de portée. */
function franchirParLeSysteme({ moteur, equipement }, libelle) {
  moteur.transition(moteur.SYSTEME, 'acces:Equipement', equipement(libelle).id, 'expedier', {});
}

describe('cloisonnement : canal 9a, cible d\'une relation écrite', () => {
  test('une cible hors portée donne la même réponse, octet pour octet, qu\'un identifiant inexistant : écriture et trois validations à blanc', () => {
    const { appeler, equipement, demande } = preparer((m) => {
      // Une transition qui exige l'équipement, pour sa validation à blanc.
      const w = Object.values(m.workflows).find((x) => x.entity === 'acces:DemandeMateriel');
      w.transitions.find((t) => t.id === 'soumettre').requires = ['equipement'];
    });
    const groupe = equipement('Groupe électrogène').id; // site Sud : hors de la portée de Léa
    const inexistant = '00000000-0000-4000-8000-000000000000';
    const gants = demande('Gants de manutention').id;
    const corps = (id) => ({ objet: 'Groupe de secours', quantite: 1, equipement: id });
    const paires = [
      ['POST', D, corps, {}],
      ['POST', `${D}/validate`, corps, {}],
      ['POST', '/api/screens/acces/materiel-assistant/validate', corps, { step: '1' }],
      ['POST', `${D}/${gants}/transitions/soumettre/validate`, (id) => ({ values: { equipement: id } }), {}],
      ['POST', `${D}/${gants}/transitions/soumettre`, (id) => ({ values: { equipement: id } }), {}],
      ['PATCH', `${D}/${gants}`, (id) => ({ equipement: id }), {}],
      ['PATCH', `${D}/${gants}`, (id) => ({ equipementsConcernes: [id] }), {}],
    ];
    for (const [methode, chemin, f, requete] of paires) {
      const hors = appeler('lea', methode, chemin, f(groupe), requete);
      const absent = appeler('lea', methode, chemin, f(inexistant), requete);
      assert.ok(hors.status === 422 || (hors.status === 200 && JSON.stringify(hors.corps).includes('reference')), `${methode} ${chemin} : ${hors.status} ${JSON.stringify(hors.corps)}`);
      assert.equal(hors.status, absent.status, `${methode} ${chemin}`);
      assert.equal(JSON.stringify(hors.corps), JSON.stringify(absent.corps), `${methode} ${chemin}`);
    }
    // Une cible du même site (antenne cousine) est admise.
    assert.equal(appeler('lea', 'POST', D, corps(equipement('Vidéoprojecteur').id)).status, 201);
  });

  test('un calcul sur la saisie en cours ne dit rien d\'une cible hors portée, ligne comprise', () => {
    const calcule = (label) => ({ kind: 'attribute', type: 'text', label, required: false, computed: { description: label, expr: { var: 'equipement.libelle' } } });
    const { appeler, equipement } = preparer((m) => {
      m.entities['acces:DemandeMateriel'].members.nomDeLEquipement = calcule('Nom de l\'équipement');
      m.screens['acces:materiel-detail'].content.push({ field: { bind: 'nomDeLEquipement' } });
    });
    const evaluer = (corps) => appeler('lea', 'POST', '/api/screens/acces/materiel-detail/conditions', corps).corps;
    assert.deepEqual(evaluer({ equipement: equipement('Vidéoprojecteur').id }).computed, { nomDeLEquipement: 'Vidéoprojecteur' });
    for (const id of [equipement('Groupe électrogène').id]) {
      assert.equal(evaluer({ equipement: id }).computed, undefined, 'site Sud : hors de la portée de Léa');
      assert.equal(evaluer({ equipementsConcernes: [id] }).computed, undefined);
    }
  });

  test('validation à blanc avec un id : un enregistrement caché et un identifiant inexistant reçoivent la même réponse (404), transition comprise', () => {
    const { appeler, demande } = preparer();
    const lampes = demande('Lampes torches').id; // site Sud : caché à Léa
    const inexistant = '00000000-0000-4000-8000-000000000000';
    const paires = [
      [`${D}/validate`, {}],
      [`${D}/validate`, { transition: 'soumettre' }],
      ['/api/screens/acces/materiel-assistant/validate', { step: '1' }],
    ];
    for (const [chemin, requete] of paires) {
      const cache = appeler('lea', 'POST', chemin, { id: lampes, objet: 'Lampes', quantite: 1 }, requete);
      const absent = appeler('lea', 'POST', chemin, { id: inexistant, objet: 'Lampes', quantite: 1 }, requete);
      assert.equal(cache.status, 404, `${chemin} ${JSON.stringify(requete)} : ${JSON.stringify(cache.corps)}`);
      assert.equal(absent.status, cache.status, `${chemin} ${JSON.stringify(requete)} : ${JSON.stringify(absent.corps)}`);
      assert.equal(JSON.stringify(absent.corps), JSON.stringify(cache.corps), `${chemin} ${JSON.stringify(requete)}`);
    }
    // Un enregistrement visible : une modification à blanc (200) ; avec une transition, refusé (400).
    const gants = demande('Gants de manutention').id;
    assert.equal(appeler('lea', 'POST', `${D}/validate`, { id: gants, objet: 'Gants' }).status, 200);
    assert.equal(appeler('lea', 'POST', `${D}/validate`, { id: gants, objet: 'Gants' }, { transition: 'soumettre' }).status, 400);
    // Sans id : une création à blanc.
    assert.equal(appeler('lea', 'POST', `${D}/validate`, { objet: 'Gants', quantite: 1 }).status, 200);
  });

  test('une cible déjà liée reste liée ; seule une cible nouvelle est jugée', () => {
    const { appeler, moteur, equipement, demande, agent, structure } = preparer();
    const gants = demande('Gants de manutention');
    assert.equal(appeler('lea', 'PATCH', `${D}/${gants.id}`, { equipement: equipement('Perceuse').id }).status, 200);
    // Léa est mutée au site Sud : la perceuse du site Nord n'est plus visible d'elle, mais reste liée.
    moteur.magasin.remplacer('rh-socle:Agent', { ...agent('N101'), structure: structure('ANT-SEC-S').id });
    const r = appeler('lea', 'PATCH', `${D}/${gants.id}`, { objet: 'Gants renforcés' });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
  });
});

describe('cloisonnement : canal 9b, chemins à travers une entité cloisonnée', () => {
  test('fields : la suite est omise', () => {
    const { appeler, demande, equipement } = preparer();
    assert.equal(appeler('lea', 'PATCH', `${D}/${demande('Gants de manutention').id}`, { equipement: equipement('Perceuse').id }).status, 200);
    const r = appeler('lea', 'GET', D, null, { fields: 'objet,equipement,equipement.libelle' });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    const ligne = r.corps.items[0];
    assert.ok(ligne.equipement, 'le lien lui-même est servi');
    assert.equal(ligne.equipement.libelle, undefined);
  });

  test('filtre, tri et colonne d\'agrégat : 403 ; règle d\'un filtre du client : 400', () => {
    const { appeler } = preparer((m) => {
      m.rules['acces:equipementsDuSiteNord'] = {
        module: 'acces', name: 'equipementsDuSiteNord', feature: 'acces:demander-materiel', usage: 'filter', entity: 'acces:DemandeMateriel',
        label: 'Équipements du site Nord', kind: 'expr', expr: { '==': [{ var: 'equipement.libelle' }, 'Perceuse'] },
      };
    });
    assert.equal(appeler('nora', 'GET', D, null, { filter: JSON.stringify({ '==': [{ var: 'equipement.libelle' }, 'Perceuse'] }) }).status, 403);
    assert.equal(appeler('nora', 'GET', D, null, { sort: 'equipement.libelle' }).status, 403);
    assert.equal(appeler('nora', 'GET', `${D}/aggregate`, null, { group: 'equipement.libelle', measure: 'count' }).status, 403);
    assert.equal(appeler('nora', 'GET', `${D}/aggregate`, null, { group: 'demandeur.nomComplet', measure: 'count' }).status, 200);
    const r = appeler('nora', 'GET', D, null, { filter: JSON.stringify({ rule: 'acces:equipementsDuSiteNord' }) });
    assert.equal(r.status, 400, JSON.stringify(r.corps));
    assert.match(JSON.stringify(r.corps), /au-delà d'une relation vers une entité cloisonnée/);
    // Un chemin vers une entité non cloisonnée reste permis.
    assert.equal(appeler('nora', 'GET', D, null, { sort: 'demandeur.nomComplet' }).status, 200);
  });
});

describe('cloisonnement : canal 9c, désignations réduites', () => {
  test('approbateurs par rôle : le gestionnaire du site du demandeur seulement ; sur un site sans gestionnaire, onNoApprover', () => {
    const { appeler, demande, moteur, agent, structure } = preparer();
    const gants = demande('Gants de manutention');
    assert.equal(appeler('lea', 'POST', `${D}/${gants.id}/transitions/soumettre`, {}).status, 200);
    assert.deepEqual(moteur.membresDuRole('acces:gestionnaire-materiel', { ref: 'acces:DemandeMateriel', enr: moteur.magasin.lire('acces:DemandeMateriel', gants.id) }), ['N105']);
    assert.deepEqual(moteur.membresDuRole('acces:gestionnaire-materiel'), ['N105', 'S204']); // sans enregistrement de référence : for seul
    // roleMembers, sur la vue de la demande : les responsables dont la portée la couvre.
    const vue = moteur.vue('acces:DemandeMateriel', moteur.magasin.lire('acces:DemandeMateriel', gants.id));
    const designes = moteur.evaluer({ rule: 'acces:responsablesDesMoyens' }, vue).map((a) => a.matricule ?? a).sort();
    assert.deepEqual(designes, ['N103', 'N104']);
    // Site Est : personne ; block laisse l'étape en attente sans approbateur.
    moteur.magasin.remplacer('rh-socle:Agent', { ...agent('N101'), structure: structure('SITE-EST').id });
    const r = appeler('lea', 'POST', D, { objet: 'Diable', quantite: 1 }, { transition: 'soumettre' });
    assert.equal(r.status, 201, JSON.stringify(r.corps));
    assert.deepEqual(r.corps._approval?.awaiting ?? [], []);
  });

  test('abonnement notify par une règle roleMembers : réduit à la portée sur l\'enregistrement de l\'événement, comme { role }', () => {
    const avecAbonnement = (to) => (m) => {
      m.events ??= {};
      m.events['acces:DemandeMaterielCreee'] = { module: 'acces', name: 'DemandeMaterielCreee', label: 'Demande de matériel créée', version: 1, entity: 'acces:DemandeMateriel',
        payload: { objet: { type: 'text', from: 'objet' } }, lifecycle: { on: 'created' }, exported: false, external: false, delivery: { orderedByEntity: true, retries: 5, deadLetter: true } };
      m.subscriptions ??= [];
      m.subscriptions.push({ id: 'acces:prevenir', module: 'acces', feature: 'acces:demander-materiel', label: 'Prévenir', event: 'acces:DemandeMaterielCreee', reaction: { notify: { to, template: 'acces:materiel-refuse' } } });
    };
    const destinataires = (to) => {
      const { appeler } = preparer(avecAbonnement(to));
      assert.equal(appeler('paul', 'POST', D, { objet: 'Demande de paul (Sud)', quantite: 1 }).status, 201);
      const n = appeler(null, 'GET', '/api/essai/notifications');
      return [...new Set((n.corps.items ?? []).map((x) => x.to))].sort();
    };
    assert.deepEqual(destinataires({ role: 'acces:responsable-materiel' }), ['S203']);
    assert.deepEqual(destinataires({ rule: 'acces:responsablesDesMoyens' }), ['S203']);
  });

  test('onNoApprover: skip passe l\'étape quand la portée ne retient personne', () => {
    const { appeler, agent, structure, moteur } = preparer((m) => {
      const w = Object.values(m.workflows).find((x) => x.entity === 'acces:DemandeMateriel');
      w.approvals.accord.onNoApprover = 'skip';
    });
    moteur.magasin.remplacer('rh-socle:Agent', { ...agent('N101'), structure: structure('SITE-EST').id });
    const r = appeler('lea', 'POST', D, { objet: 'Diable', quantite: 1 }, { transition: 'soumettre' });
    assert.equal(r.status, 201, JSON.stringify(r.corps));
    assert.equal(moteur.magasin.lire('acces:DemandeMateriel', r.corps.id).statut, 'ACCORDEE');
  });

  test('une tâche porte la structure de son enregistrement, avec les droits de la personne', () => {
    const taches = ({ appeler, demande }, persona) => {
      assert.equal(appeler('lea', 'POST', `${D}/${demande('Gants de manutention').id}/transitions/soumettre`, {}).status, 200);
      const r = appeler(persona, 'GET', '/api/tasks');
      assert.equal(r.corps.items.length, 1, JSON.stringify(r.corps));
      return r.corps.items[0];
    };
    const intact = preparer();
    const { id } = intact.structure('ANT-LOG-N');
    assert.deepEqual(taches(intact, 'yann').structure, { id, _display: 'Antenne logistique du site Nord' });

    // Un membre du chemin que la personne ne lit pas : la clé est absente, comme fields=demandeur.structure sur la fiche.
    const illisible = preparer((m) => { m.moduleRoles['acces:gestionnaire-materiel'].entities['rh-socle:Agent'] = { access: 'read', create: false, update: false, delete: false, attributes: { structure: 'none' } }; });
    assert.equal('structure' in taches(illisible, 'yann'), false);
    const fiche = illisible.appeler('yann', 'GET', D, null, { fields: 'demandeur.structure' }).corps.items[0];
    assert.equal('structure' in fiche.demandeur, false);

    // Un enregistrement sans structure, que décide un rôle à portée « all » : null.
    const vide = preparer((m) => { m.workflows.find((w) => w.entity === 'acces:DemandeMateriel').approvals.accord.steps[0].approver = { role: 'acces:controleur-materiel' }; });
    assert.equal(taches(vide, 'nora').structure.id, vide.structure('ANT-LOG-N').id);
    vide.agent('N101').structure = null;
    assert.equal(vide.appeler('nora', 'GET', '/api/tasks').corps.items[0].structure, null);
  });

  test('une tâche d\'une entité non cloisonnée n\'a pas de structure', () => {
    const { appeler } = preparer();
    const r = appeler('lea', 'POST', '/api/data/acces/DemandeAcces', { objet: 'Archives', zone: 'ENTREPOT', dateAcces: '2027-01-15' }, { transition: 'soumettre' });
    assert.equal(r.status, 201, JSON.stringify(r.corps));
    const [tache] = appeler('hugo', 'GET', '/api/tasks').corps.items;
    assert.equal(tache.record.id, r.corps.id);
    assert.equal('structure' in tache, false);
  });

  test('un approbateur désigné ne décide plus si sa portée ne couvre plus l\'enregistrement', () => {
    const { appeler, demande, moteur, agent, structure } = preparer();
    const gants = demande('Gants de manutention');
    appeler('lea', 'POST', `${D}/${gants.id}/transitions/soumettre`, {});
    moteur.magasin.remplacer('rh-socle:Agent', { ...agent('N105'), structure: structure('SITE-SUD').id });
    const r = appeler('yann', 'POST', `${D}/${gants.id}/transitions/accorder`, {});
    assert.ok(r.status === 403 || r.status === 404, `${r.status} ${JSON.stringify(r.corps)}`);
  });
});

describe('cloisonnement : canal 9d, plusieurs-plusieurs', () => {
  test('seules les cibles visibles sont servies ; les cibles cachées restent liées à l\'écriture', () => {
    const { appeler, demande, equipement, moteur, agent, structure } = preparer();
    const gants = demande('Gants de manutention');
    const ids = [equipement('Perceuse').id, equipement('Escabeau').id];
    assert.equal(appeler('lea', 'PATCH', `${D}/${gants.id}`, { equipementsConcernes: ids }).status, 200);
    // Léa est mutée au site Sud : sa demande la suit ; la gestionnaire du site Sud la voit, sans les équipements du Nord.
    moteur.magasin.remplacer('rh-socle:Agent', { ...agent('N101'), structure: structure('ANT-SEC-S').id });
    const lue = appeler('zoe', 'GET', `${D}/${gants.id}`);
    assert.equal(lue.status, 200, JSON.stringify(lue.corps));
    assert.deepEqual(lue.corps.equipementsConcernes, []);
    assert.equal(appeler('nora', 'GET', `${D}/${gants.id}`).corps.equipementsConcernes.length, 2);
    // Léa ajoute la radio de son nouveau site : les deux du Nord restent liées.
    const r = appeler('lea', 'PATCH', `${D}/${gants.id}`, { equipementsConcernes: [equipement('Radio portative').id] });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.equal(moteur.magasin.lire('acces:DemandeMateriel', gants.id).equipementsConcernes.length, 3);
  });

  test('un filtre ou un tri du client qui traverse une relation vers plusieurs est refusé (400), liste et agrégat : il ne lit pas les cibles cachées', () => {
    const { appeler, demande, equipement } = preparer();
    const cartouches = demande('Cartouches d\'encre');
    // marc (descendants depuis ANT-LOG-N) voit la perceuse liée, pas le groupe électrogène du site Sud.
    assert.deepEqual(appeler('marc', 'GET', `${D}/${cartouches.id}`).corps.equipementsConcernes.map((x) => x._display), ['Perceuse']);
    const message = '« equipementsConcernes » désigne plusieurs enregistrements : un filtre ne suit que les relations vers un enregistrement';
    const filtres = [
      { in: [equipement('Groupe électrogène').id, { var: 'equipementsConcernes' }] },
      { '==': [{ var: 'equipementsConcernes.1.libelle' }, 'Groupe électrogène'] },
      { '==': [{ var: 'equipementsConcernes.1.structure.code' }, 'SITE-SUD'] },
      // Désignée par le paramètre de la règle currentUser, la relation n'est pas plus suivie.
      { rule: ['currentUser', { field: 'equipementsConcernes' }] },
    ];
    for (const filtre of filtres) {
      const liste = appeler('marc', 'GET', D, null, { filter: JSON.stringify(filtre) });
      assert.equal(liste.status, 400, JSON.stringify(liste.corps));
      assert.equal(liste.corps.detail, `filtre : ${message}`);
      const agregat = appeler('marc', 'GET', `${D}/aggregate`, null, { measure: 'count', filter: JSON.stringify(filtre) });
      assert.equal(agregat.status, 400, JSON.stringify(agregat.corps));
      assert.equal(agregat.corps.detail, `filtre : ${message}`);
    }
    const tri = appeler('marc', 'GET', D, null, { sort: 'equipementsConcernes.1.libelle' });
    assert.equal(tri.status, 400, JSON.stringify(tri.corps));
    assert.equal(tri.corps.detail, `tri : ${message}`);
    // Une composition aussi : liste des lignes d'une demande, filtre sur la demande par ses lignes.
    const parLignes = appeler('nora', 'GET', D, null, { filter: JSON.stringify({ '==': [{ var: 'lignes.0.designation' }, 'x'] }) });
    assert.equal(parLignes.status, 400, JSON.stringify(parLignes.corps));
    // Une relation vers un enregistrement se suit toujours.
    assert.equal(appeler('marc', 'GET', D, null, { filter: JSON.stringify({ '!=': [{ var: 'demandeur.structure' }, null] }) }).status, 200);
  });
});

describe('cloisonnement : résolution et chargeur', () => {
  test('/2 avec les deux capacités ; dataScope en segments ; scope dans moduleRoles', () => {
    const { modele } = resolu;
    assert.equal(modele.format, 'defar-modele/2');
    assert.deepEqual(modele.capabilities, ['changes/1', 'dataScope/1', 'delegation/1', 'organization/1', 'settings/1']);
    assert.deepEqual(capacitesRequises(modele).filter((c) => /organization|dataScope/.test(c)), ['dataScope/1', 'organization/1']);
  });

  test('organization/1 seule quand aucun rôle ne porte de portée ni aucune entité de dataScope', async () => {
    const p = structuredClone(projet);
    const acces = p.modules.get('acces');
    for (const e of Object.values(acces.domain.entities)) delete e.behaviors;
    for (const r of Object.values(acces.roles.roles)) delete r.scope;
    const { modele } = resoudreProjet(p);
    assert.deepEqual(modele.capabilities, ['changes/1', 'delegation/1', 'organization/1', 'settings/1']);
    assert.ok(Object.values(modele.moduleRoles).every((r) => r.scope === undefined));
  });

  test('le chargeur du moteur de référence refuse dataScope ou scope sans dataScope/1, et dataScope/1 sans organization/1', () => {
    const sans = (m) => { m.capabilities = m.capabilities.filter((c) => c !== 'dataScope/1'); return m; };
    assert.throws(() => controlerModele(sans(structuredClone(resolu.modele))), /entités cloisonnées \(dataScope\) sans la capacité dataScope\/1 : acces:Equipement, acces:DemandeMateriel, acces:LigneMateriel/);
    const roles = sans(structuredClone(resolu.modele));
    for (const e of Object.values(roles.entities)) delete e.behaviors.dataScope;
    assert.throws(() => controlerModele(roles), /rôles avec une portée \(scope\) sans la capacité dataScope\/1/);
    const seule = structuredClone(resolu.modele);
    seule.capabilities = seule.capabilities.filter((c) => c !== 'organization/1');
    assert.throws(() => controlerModele(seule), /organization/);
    // Un modèle /1 qui porterait dataScope est refusé, au lieu d'être exécuté sans cloisonnement.
    const un = { ...structuredClone(resolu.modele), format: 'defar-modele/1' };
    for (const rubrique of ['capabilities', 'organization', 'timers', 'services', 'settings']) delete un[rubrique];
    for (const r of Object.values(un.moduleRoles)) { delete r.for; delete r.scope; }
    assert.throws(() => controlerModele(un), /dataScope\/1/);
  });

  test('un projet sans organisation garde son modèle (rh-socle 1.4.2 : ni rubrique, ni capacité)', async () => {
    const dossier = catalogueSansOrganisation();
    after(() => rmSync(dossier, { recursive: true, force: true }));
    const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: dossier });
    const { modele } = resoudreProjet(salles);
    assert.equal(modele.format, 'defar-modele/1');
    assert.equal(modele.organization, undefined);
    assert.ok(Object.values(modele.entities).every((e) => e.behaviors.dataScope === undefined));
    assert.ok(Object.values(modele.moduleRoles).every((r) => r.scope === undefined && r.for === undefined));
  });
});
