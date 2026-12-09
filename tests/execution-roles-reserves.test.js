// Rôles réservés à une structure dans le moteur de référence (docs/conception-cloisonnement.md, décisions 5 et 8,
// section 14 ; docs/execution.md, « Rôles réservés à une structure » et « Écriture de l'organisation ») : le
// projet d'essai tests/projets/roles-reserves.js, où le gestionnaire des salles est réservé au service
// logistique (LOG), tenu par fatou (A003, LOG) ; ibrahima (A004, DG) administre l'organisation. Chaque usage
// des rôles de la session est essayé avant et après un changement de rattachement, d'une requête à l'autre.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { rolesSansStructure } from '../src/execution/organisation.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { avecParametres } from './projets/parametres.js';
import { avecRolesReserves } from './projets/roles-reserves.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const GESTIONNAIRE = 'reservations:gestionnaire';
const SONDE = 'reservations:rules.sondeDesRoles';

/** Projet résolu ; options : celles d'avecRolesReserves. */
async function resoudre(options) {
  const projet = avecRolesReserves(avecParametres(salles), options);
  const { anomalies } = verifierProjet(projet);
  assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
  const { modele, essai } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  return { modele, essai, implementations };
}
const resolus = new Map();
async function preparer(options = {}) {
  const cle = JSON.stringify(options);
  if (!resolus.has(cle)) resolus.set(cle, await resoudre(options));
  const { modele, essai, implementations } = resolus.get(cle);
  // Une partie à implémenter témoin : elle rend les rôles qu'elle reçoit.
  const moteur = creerMoteur(modele, { implementations: new Map([...implementations, [SONDE, ({ roles }) => roles]]), essai });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appeler = (identifiant, methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant });
  const ids = (entite, cle, valeur) => moteur.magasin.tous(entite).find((x) => x[cle] === valeur).id;
  const agent = (matricule) => ids('rh-socle:Agent', 'matricule', matricule);
  const structure = (code) => ids('rh-socle:Structure', 'code', code);
  /** ibrahima rattache un agent à une structure (requête de l'administrateur). */
  const rattacher = (matricule, code) => {
    const r = appeler('ibrahima', 'PATCH', `/api/data/rh-socle/Agent/${agent(matricule)}`, { structure: structure(code) });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
  };
  return { moteur, api, appeler, agent, structure, rattacher, modele, essai };
}

/** Ce que fatou obtient de chaque usage de ses rôles, une requête (ou un appel du moteur) par usage. */
function usagesDeFatou({ moteur, appeler }) {
  const meta = appeler('fatou', 'GET', '/api/meta/app').corps;
  const detail = meta.screens['reservations:reservation-detail'];
  const session = moteur.session('fatou');
  const reservation = moteur.magasin.tous('reservations:Reservation').find((x) => x.statut === 'SOUMISE');
  const lue = reservation ? appeler('fatou', 'GET', `/api/data/reservations/Reservation/${reservation.id}`).corps : null;
  return {
    moduleRoles: appeler('fatou', 'GET', '/api/meta/session').corps.moduleRoles.includes(GESTIONNAIRE),
    fonctionnalite: Object.hasOwn(meta.features ?? {}, 'reservations:gerer-salles') || JSON.stringify(meta.menu).includes('reservations:salles'),
    api: appeler('fatou', 'GET', '/api/external/v1/reservations/reservations-validees').status,
    openapi: Object.keys(appeler('fatou', 'GET', '/api/openapi.json').corps.paths).some((c) => c.includes('reservations-validees')),
    hasRole: moteur.evaluer({ hasRole: GESTIONNAIRE }, {}, session),
    ecran: JSON.stringify(detail?.content ?? []).includes('Réservé au gestionnaire'),
    partie: moteur.ilot(SONDE, 'computation', {}, session).includes(GESTIONNAIRE),
    salles: appeler('fatou', 'POST', '/api/data/reservations/Salle', { nom: `Salle ${moteur.magasin.tous('reservations:Salle').length}`, capacite: 4, type: moteur.magasin.tous('reservations:TypeSalle')[0].id }).status,
    // Sans le gestionnaire, la réservation d'awa ne lui est même plus visible (demandeur : ses réservations).
    transition: lue?._allowed ? lue._allowed.transitions.includes('rejeter') : false,
    parametre: appeler('fatou', 'PUT', '/api/settings/reservations/seuilGrandeReunion', { value: 60 }).status,
    membres: moteur.membresDuRole(GESTIONNAIRE),
    roleMembers: moteur.appelerRegle('roleMembers', { role: GESTIONNAIRE }, {}).map((x) => x.matricule ?? x),
  };
}

const AVEC = {
  moduleRoles: true, fonctionnalite: true, api: 200, openapi: true, hasRole: true, ecran: true, partie: true, salles: 201, transition: true, parametre: 200,
  membres: ['A003'], roleMembers: ['A003'],
};
const SANS = {
  moduleRoles: false, fonctionnalite: false, api: 403, openapi: false, hasRole: false, ecran: false, partie: false, salles: 403, transition: false, parametre: 403,
  membres: [], roleMembers: [],
};

/** Une réservation d'awa soumise et approuvée par son chef de service : c'est au tour du gestionnaire. */
function soumettre({ appeler }) {
  const cree = appeler('awa', 'POST', '/api/data/reservations/Reservation', { objet: 'Réunion', salle: appeler('awa', 'GET', '/api/data/reservations/Salle').corps.items[0].id, debut: '2027-01-11T09:00', fin: '2027-01-11T10:00', participants: 4 });
  assert.equal(cree.status, 201, JSON.stringify(cree.corps));
  assert.equal(appeler('awa', 'POST', `/api/data/reservations/Reservation/${cree.corps.id}/transitions/soumettre`, {}).status, 200);
  assert.equal(appeler('moussa', 'POST', `/api/data/reservations/Reservation/${cree.corps.id}/transitions/valider`, {}).status, 200);
  return cree.corps.id;
}

describe('for : chaque usage des rôles de la session (décision 8)', () => {
  test('rattachée à LOG, fatou tient le gestionnaire partout ; rattachée ailleurs, nulle part ; d\'une requête à l\'autre', async () => {
    const c = await preparer();
    soumettre(c);
    assert.deepEqual(usagesDeFatou(c), AVEC);
    c.rattacher('A003', 'ETU');
    assert.deepEqual(usagesDeFatou(c), SANS);
    c.rattacher('A003', 'LOG');
    assert.deepEqual(usagesDeFatou(c), AVEC);
    // Ses autres rôles ne bougent pas : le demandeur et le lecteur RH (sans for).
    c.rattacher('A003', 'ETU');
    assert.deepEqual(c.moteur.session('fatou').roles, ['reservations:demandeur', 'rh-socle:lecteur']);
    // Les rôles applicatifs servis ne changent pas : for porte sur les rôles de module.
    assert.deepEqual(c.appeler('fatou', 'GET', '/api/meta/session').corps.roles, ['agent', 'gestionnaire-salles']);
  });

  test('includeDescendants : une structure fille compte avec, pas sans ; le rôle suit le déplacement d\'une structure', async () => {
    const sans = await preparer();
    sans.rattacher('A003', 'MAG');
    assert.deepEqual(sans.moteur.membresDuRole(GESTIONNAIRE), []);
    const avec = await preparer({ includeDescendants: true });
    avec.rattacher('A003', 'MAG');
    assert.deepEqual(avec.moteur.membresDuRole(GESTIONNAIRE), ['A003']);
    assert.ok(avec.moteur.session('fatou').roles.includes(GESTIONNAIRE));
    // ibrahima déplace le magasin sous la DG : il quitte LOG, et fatou le rôle, dès la requête suivante.
    const r = avec.appeler('ibrahima', 'PATCH', `/api/data/rh-socle/Structure/${avec.structure('MAG')}`, { parent: avec.structure('DG') });
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    assert.ok(!avec.moteur.session('fatou').roles.includes(GESTIONNAIRE));
    assert.deepEqual(avec.moteur.membresDuRole(GESTIONNAIRE), []);
  });

  test('désignations : l\'étape du gestionnaire attend fatou, puis, faute de porteur, applique onNoApprover (skip)', async () => {
    const c = await preparer();
    const id = soumettre(c);
    assert.equal(c.appeler('fatou', 'GET', '/api/tasks/count').corps.count, 1);
    const lue = c.appeler('awa', 'GET', `/api/data/reservations/Reservation/${id}`).corps;
    const etape = lue._approval.steps.find((e) => e.label === 'Gestionnaire des salles');
    assert.deepEqual([etape.status, etape.approvers.map((a) => a.login)], ['pending', ['A003']]);

    const d = await preparer();
    d.rattacher('A003', 'ETU');
    const autre = soumettre(d);
    // Personne ne tient le gestionnaire : l'étape est passée, et la réservation (4 participants) est validée.
    const validee = d.appeler('awa', 'GET', `/api/data/reservations/Reservation/${autre}`).corps;
    assert.equal(validee.statut, 'VALIDEE');
    assert.equal(d.appeler('fatou', 'GET', '/api/tasks/count').corps.count, 0);
  });

  test('approbatrice mutée après l\'ouverture de l\'étape : la tâche lui est retirée, canDecide faux, la décision refusée (403)', async () => {
    const c = await preparer();
    const id = soumettre(c);
    assert.equal(c.appeler('fatou', 'GET', '/api/tasks/count').corps.count, 1);
    c.rattacher('A003', 'ETU');
    assert.equal(c.appeler('fatou', 'GET', '/api/tasks/count').corps.count, 0);
    const lue = c.appeler('fatou', 'GET', `/api/data/reservations/Reservation/${id}`);
    assert.equal(lue.status, 200, 'approbatrice désignée : elle lit toujours la réservation');
    assert.equal(lue.corps._approval.canDecide, false);
    assert.ok(!lue.corps._allowed.transitions.includes('valider'));
    assert.equal(c.appeler('fatou', 'POST', `/api/data/reservations/Reservation/${id}/transitions/valider`, {}).status, 403);
    // Ramenée à LOG, elle décide de nouveau : la liste figée des approbateurs n'a pas changé.
    c.rattacher('A003', 'LOG');
    assert.equal(c.appeler('fatou', 'POST', `/api/data/reservations/Reservation/${id}/transitions/valider`, {}).status, 200);
  });

  test('les 22 scénarios de gestion-salles passent avec le gestionnaire réservé à LOG, où fatou est rattachée', async () => {
    const c = await preparer();
    const bilan = await jouerScenarios({ modele: c.modele, essai: c.essai, transport: transportLocal(c.api) });
    assert.equal(bilan.resultats.length, 22);
    const echecs = bilan.resultats.filter((r) => !r.ok).map((r) => `${r.id} : ${r.erreur ?? r.etapes.find((e) => !e.ok)?.erreurs.join(' | ')}`);
    assert.deepEqual(echecs, []);
  });

  test('un rôle réservé à une structure absente des données ne vaut pour personne', async () => {
    const c = await preparer();
    const modele = structuredClone(c.modele);
    modele.moduleRoles[GESTIONNAIRE].for = { structure: 'SITE-NORD', includeDescendants: true };
    const m = creerMoteur(modele, { essai: c.essai });
    m.reinitialiser();
    assert.deepEqual(m.membresDuRole(GESTIONNAIRE), []);
    assert.ok(!m.session('fatou').roles.includes(GESTIONNAIRE));
    // Constat du démarrage (avertissement « le rôle ne vaut pour personne »), absent quand la clé existe.
    assert.deepEqual(rolesSansStructure(m), [{ role: GESTIONNAIRE, structure: 'SITE-NORD' }]);
    assert.deepEqual(rolesSansStructure(c.moteur), []);
  });

  test('une personne sans fiche : aucun rôle réservé ; ses rôles sans for restent', async () => {
    const c = await preparer();
    c.moteur.inscrire({ id: 'invite', login: 'Z999', label: 'Invité', appRoles: ['gestionnaire-salles'] });
    assert.deepEqual(c.moteur.session('Z999').roles, ['rh-socle:lecteur']);
    assert.deepEqual(c.moteur.membresDuRole(GESTIONNAIRE), ['A003']);
  });
});

describe('écriture de l\'organisation (décision 5)', () => {
  test('personne ne modifie son propre rattachement : 403, même l\'administrateur', async () => {
    const c = await preparer();
    const r = c.appeler('ibrahima', 'PATCH', `/api/data/rh-socle/Agent/${c.agent('A004')}`, { structure: c.structure('ETU') });
    assert.equal(r.status, 403);
    assert.equal(r.corps.code, 'forbidden');
    assert.match(r.corps.detail, /personne ne modifie son propre rattachement/);
    // Ni par la suppression de sa fiche.
    assert.equal(c.appeler('ibrahima', 'DELETE', `/api/data/rh-socle/Agent/${c.agent('A004')}`).status, 403);
    // Modifier le reste de sa fiche reste permis.
    assert.equal(c.appeler('ibrahima', 'PATCH', `/api/data/rh-socle/Agent/${c.agent('A004')}`, { email: 'dg@exemple.org' }).status, 200);
  });

  test('une boucle dans parent est refusée : 422, code cycle sur parent, y compris à blanc ; une structure parente d\'elle-même aussi', async () => {
    const c = await preparer();
    // LOG, que la structure d'ibrahima (DG) ne dépend pas : la garde de son propre rattachement ne s'en mêle pas.
    for (const parent of ['MAG', 'LOG']) {
      const r = c.appeler('ibrahima', 'PATCH', `/api/data/rh-socle/Structure/${c.structure('LOG')}`, { parent: c.structure(parent) });
      assert.equal(r.status, 422, parent);
      assert.deepEqual(r.corps.errors.map((e) => [e.path, e.code]), [['parent', 'cycle']]);
    }
    const blanc = c.appeler('ibrahima', 'POST', '/api/data/rh-socle/Structure/validate', { code: 'X', libelle: 'X', parent: c.structure('LOG') });
    assert.equal(blanc.status, 200, JSON.stringify(blanc.corps));
    // Déplacer une structure sans boucle reste permis.
    assert.equal(c.appeler('ibrahima', 'PATCH', `/api/data/rh-socle/Structure/${c.structure('MAG')}`, { parent: c.structure('ETU') }).status, 200);
  });

  test('l\'identifiant de connexion d\'une fiche rattachée est un rattachement : ni changer le sien, ni prendre celui d\'un autre', async () => {
    const c = await preparer();
    let r = c.appeler('ibrahima', 'PATCH', `/api/data/rh-socle/Agent/${c.agent('A004')}`, { matricule: 'A004-ANCIEN' });
    assert.equal(r.status, 403, JSON.stringify(r.corps));
    assert.match(r.corps.detail, /personne ne modifie son propre rattachement/);
    r = c.appeler('ibrahima', 'PATCH', `/api/data/rh-socle/Agent/${c.agent('A003')}`, { matricule: 'A004' });
    assert.equal(r.status, 403, JSON.stringify(r.corps));
    assert.ok(c.moteur.session('ibrahima').roles.includes('rh-socle:administrateur'));
    // Le matricule d'une autre fiche, sans le sien, s'écrit par un rôle transverse qui l'écrit.
    assert.equal(c.appeler('ibrahima', 'PATCH', `/api/data/rh-socle/Agent/${c.agent('A001')}`, { matricule: 'A001-B' }).status, 200);
  });

  test('personne ne déplace, ne renomme ni ne change de niveau une structure dont dépend son rattachement, ou que désigne un for qu\'il porte', async () => {
    const c = await preparer();
    // ibrahima (DG) administre l'organisation et porte aussi le gestionnaire, réservé à LOG, sans qu'il vaille pour lui.
    const essai = structuredClone(c.essai);
    essai.personas.ibrahima.roles = [...essai.personas.ibrahima.roles, 'gestionnaire-salles'];
    const m = creerMoteur(c.modele, { essai });
    m.reinitialiser();
    const api = creerApi(m);
    const appeler = (methode, chemin, corps) => api.traiter({ methode, chemin, corps, identifiant: 'ibrahima' });
    const id = (code) => m.magasin.tous('rh-socle:Structure').find((x) => x.code === code).id;
    assert.ok(!m.session('ibrahima').roles.includes(GESTIONNAIRE));
    const refus = [
      ['DG', { code: 'DG-ANCIENNE' }], // structure de son rattachement
      ['DG', { niveau: 'DIRECTION' }],
      ['LOG', { parent: id('ETU') }], // déplacée, ibrahima y gagnerait le gestionnaire s'il y était rattaché
      ['LOG', { code: 'LOG-ANCIEN' }], // désignée par le for qu'il porte
      ['ETU', { code: 'LOG' }], // renommée en la clé du for qu'il porte
    ];
    for (const [code, corps] of refus) {
      const r = appeler('PATCH', `/api/data/rh-socle/Structure/${id(code)}`, corps);
      assert.equal(r.status, 403, `${code} ${JSON.stringify(corps)} : ${JSON.stringify(r.corps)}`);
      assert.match(r.corps.detail, /personne ne déplace, ne renomme ni ne change de niveau une structure dont dépend son propre rattachement/);
    }
    // Le libellé d'une de ces structures, et le parent d'une autre, s'écrivent toujours.
    assert.equal(appeler('PATCH', `/api/data/rh-socle/Structure/${id('LOG')}`, { libelle: 'Logistique' }).status, 200);
    assert.equal(appeler('PATCH', `/api/data/rh-socle/Structure/${id('MAG')}`, { parent: id('ETU') }).status, 200);
  });

  test('un rôle réservé à une structure n\'écrit pas l\'organisation, même si le modèle le lui accorde (garde du moteur)', async () => {
    const c = await preparer();
    // Modèle que le validateur refuse (organisation-ecrite-par-role-restreint) : l'administrateur réservé à la DG.
    const modele = structuredClone(c.modele);
    modele.moduleRoles['rh-socle:administrateur'].for = { structure: 'DG', includeDescendants: false };
    const m = creerMoteur(modele, { essai: c.essai });
    m.reinitialiser();
    const api = creerApi(m);
    const appeler = (methode, chemin, corps) => api.traiter({ methode, chemin, corps, identifiant: 'ibrahima' });
    const id = (entite, cle, v) => m.magasin.tous(entite).find((x) => x[cle] === v).id;
    assert.ok(m.session('ibrahima').roles.includes('rh-socle:administrateur'));
    let r = appeler('POST', '/api/data/rh-socle/Structure', { code: 'NEUVE', libelle: 'Neuve' });
    assert.equal(r.status, 403);
    assert.match(r.corps.detail, /l'organisation ne s'écrit que par un rôle transverse/);
    assert.equal(appeler('PATCH', `/api/data/rh-socle/Structure/${id('rh-socle:Structure', 'code', 'ETU')}`, { libelle: 'Études' }).status, 403);
    r = appeler('PATCH', `/api/data/rh-socle/Agent/${id('rh-socle:Agent', 'matricule', 'A001')}`, { structure: id('rh-socle:Structure', 'code', 'LOG') });
    assert.equal(r.status, 403);
    assert.match(r.corps.detail, /le rattachement d'une personne à une structure ne s'écrit que par un rôle transverse/);
    // Le reste d'une fiche, hors rattachement, s'écrit.
    assert.equal(appeler('PATCH', `/api/data/rh-socle/Agent/${id('rh-socle:Agent', 'matricule', 'A001')}`, { email: 'awa@exemple.org' }).status, 200);
  });

  test('sans la rubrique organization, rien ne change : gestion-salles garde ses boucles possibles et son administrateur', async () => {
    const { modele, essai } = resoudreProjet(salles);
    assert.equal(modele.organization, undefined);
    const m = creerMoteur(modele, { essai });
    m.reinitialiser();
    assert.equal(m.rolesReserves.size, 0);
  });
});
