// Journal des modifications dans le moteur de référence (docs/conception-journal-probant.md, J1 à J6 et J9 ;
// docs/execution.md, « Journal des modifications ») : ce que les scénarios et la famille de contrôles « journal » ne
// jouent pas, sur gestion-salles, epreuve-cloisonnement et epreuve-reprise dont on suit d'autres objets.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { TABLE } from '../src/execution/journal.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const charger = (nom) => chargerProjet(join(racine, 'examples', nom), { catalogue: join(racine, 'examples/catalogue') });
const bases = { salles: await charger('gestion-salles'), acces: await charger('epreuve-cloisonnement'), reprise: await charger('epreuve-reprise') };

/** Moteur de référence sur un projet muté puis validé et résolu. */
function demarrer(base, muter = () => {}, essaiDe = {}) {
  const projet = structuredClone(bases[base]);
  muter(projet);
  const { anomalies } = verifierProjet(projet);
  assert.deepEqual(anomalies.filter((a) => a.gravite === 'erreur'), [], formaterAnomalies(anomalies));
  const { modele, essai, ressources } = resoudreProjet(projet);
  const moteur = creerMoteur(modele, { essai, ressources });
  moteur.reinitialiser(essaiDe);
  const api = creerApi(moteur);
  const appel = (persona, methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  const reussi = (...args) => { const r = appel(...args); assert.ok(r.status < 300, `${args[1]} ${args[2]} : ${r.status} ${JSON.stringify(r.corps)}`); return r.corps; };
  return { modele, essai, moteur, appel, reussi, journal: () => moteur.magasin.tous(TABLE) };
}

const reservations = (p) => p.modules.get('reservations');
/** Suit Salle et Reservation de gestion-salles, lues par le gestionnaire (fatou). */
const suivreLesSalles = (plus = () => {}) => (p) => {
  const { entities } = reservations(p).domain;
  for (const nom of ['Salle', 'Reservation']) entities[nom].behaviors = { ...entities[nom].behaviors, history: true };
  const { gestionnaire } = reservations(p).roles.roles;
  gestionnaire.entities.Salle = { access: 'write', history: true };
  gestionnaire.entities.Reservation = { access: 'write', history: true };
  plus(p);
};
const SALLES = '/api/data/reservations/Salle';
const RESERVATIONS = '/api/data/reservations/Reservation';
const MATERIEL = '/api/data/acces/DemandeMateriel';
const salle = (env) => env.reussi('fatou', 'GET', SALLES, null, { size: '1' }).items[0];

describe('journal des modifications : écriture', () => {
  test('rien au chargement du jeu d\'essai ; rien pour une modification sans changement, refusée ou validée à blanc', () => {
    const env = demarrer('salles', suivreLesSalles());
    assert.equal(env.journal().length, 0);
    const x = salle(env);
    env.reussi('fatou', 'PATCH', `${SALLES}/${x.id}`, { _version: x._version, capacite: x.capacite });
    assert.equal(env.appel('fatou', 'PATCH', `${SALLES}/${x.id}`, { capacite: 0 }).status, 422);
    assert.equal(env.appel('awa', 'PATCH', `${SALLES}/${x.id}`, { capacite: 3 }).status, 403);
    assert.equal(env.journal().length, 0);
  });

  test('une entité que rien ne suit n\'écrit rien et n\'a pas de route', () => {
    const env = demarrer('salles', suivreLesSalles());
    env.reussi('fatou', 'POST', '/api/data/reservations/TypeSalle', { code: 'STUDIO', libelle: 'Studio' });
    assert.equal(env.journal().length, 0);
    assert.equal(env.appel('fatou', 'GET', '/api/data/reservations/TypeSalle/_changes', null, { kind: 'deleted' }).status, 404);
  });

  test('un lien garde son libellé du moment ; un fichier, son nom et son empreinte, jamais son contenu', () => {
    const env = demarrer('salles', suivreLesSalles());
    const x = salle(env);
    const type = env.reussi('fatou', 'POST', '/api/data/reservations/TypeSalle', { code: 'STUDIO', libelle: 'Studio' });
    const octets = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const photo = env.reussi('fatou', 'POST', '/api/files', { name: 'salle.png', contentType: 'image/png', content: octets.toString('base64') });
    env.reussi('fatou', 'PATCH', `${SALLES}/${x.id}`, { type: type.id, photo: photo.id });
    env.reussi('fatou', 'PATCH', `/api/data/reservations/TypeSalle/${type.id}`, { libelle: 'Studio son' });
    const [entree] = env.reussi('fatou', 'GET', `${SALLES}/${x.id}/_changes`).items;
    const valeur = (nom) => entree.values.find((v) => v.name === nom);
    assert.deepEqual(valeur('type').after, { id: type.id, label: 'Studio' }, 'le libellé d\'alors, même changé depuis');
    assert.deepEqual(valeur('photo'), { name: 'photo', label: valeur('photo').label, before: null, after: { name: 'salle.png', sha256: createHash('sha256').update(octets).digest('hex') } });
    assert.equal(JSON.stringify(env.journal()).includes(octets.toString('base64')), false);
  });

  test('une suppression garde les dernières valeurs quand l\'enregistrement disparaît, et ne les répète pas quand il reste', () => {
    const effacee = (logique) => {
      const env = demarrer('salles', suivreLesSalles((p) => { reservations(p).domain.entities.Salle.behaviors.softDelete = logique; }));
      const type = env.reussi('fatou', 'GET', '/api/data/reservations/TypeSalle').items[0];
      const x = env.reussi('fatou', 'POST', SALLES, { nom: 'Éphémère', type: type.id, capacite: 4 });
      env.reussi('fatou', 'DELETE', `${SALLES}/${x.id}`);
      return env.reussi('fatou', 'GET', `${SALLES}/_changes`, null, { kind: 'deleted' }).items;
    };
    const [restee] = effacee(true);
    assert.deepEqual([restee.record.key, restee.record.label, restee.values], ['Éphémère', 'Éphémère', undefined]);
    const [disparue] = effacee(false);
    assert.deepEqual(disparue.values.map((v) => [v.name, v.name === 'type' ? v.before.label !== null : v.before, 'after' in v]),
      [['nom', 'Éphémère', false], ['type', true, false], ['capacite', 4, false], ['active', true, false]]);
  });

  test('une transition : ses valeurs, sans l\'état, avec la personne qu\'elle nomme ; un accord garde ce que l\'approbateur a saisi', () => {
    const env = demarrer('salles', suivreLesSalles());
    const x = env.reussi('fatou', 'GET', RESERVATIONS, null, { filter: JSON.stringify({ '==': [{ var: 'statut' }, 'SOUMISE'] }) }).items[0];
    const tache = env.moteur.magasin.tous('_approvals').find((a) => a.record === x.id && a.status === 'open').steps.find((s) => s.status === 'pending').approvers[0];
    const refus = env.appel(tache, 'POST', `${RESERVATIONS}/${x.id}/transitions/rejeter`, { values: { commentaire: 'Salle en travaux' } });
    assert.equal(refus.status, 200, JSON.stringify(refus.corps));
    const entrees = env.reussi('fatou', 'GET', `${RESERVATIONS}/${x.id}/_changes`).items;
    assert.equal(entrees.length, 1);
    assert.deepEqual([entrees[0].transition, entrees[0].by.login, entrees[0].values.map((v) => [v.name, v.after])], ['rejeter', tache, [['commentaire', 'Salle en travaux']]]);
  });

  test('ce qu\'écrit une réaction est au nom du système et cite l\'abonnement', () => {
    const env = demarrer('salles', suivreLesSalles((p) => {
      reservations(p).domain.entities.TypeSalle.behaviors = { history: true };
      reservations(p).features.get('gerer-salles').subscriptions.document.subscriptions.push({
        id: 'ouvrir-type', label: 'Ouvrir un type', event: 'ReservationValidee', reaction: { create: { entity: 'TypeSalle', set: { code: 'AUTO', libelle: { var: 'objet' } } } },
      });
    }));
    const charge = { objet: 'Point', salle: 'Baobab', debut: '2027-01-12T09:00', fin: '2027-01-12T10:00', participants: 5 };
    env.reussi(null, 'POST', '/api/essai/evenement', { event: 'reservations:ReservationValidee', payload: charge });
    const [entree] = env.journal();
    assert.deepEqual([entree.kind, entree.by, entree.source, entree.subscription, entree.roles], ['created', { login: null, label: 'Système' }, 'reaction', env.modele.subscriptions.find((s) => s.id.endsWith('ouvrir-type')).id, undefined]);
  });

  test('une reprise : une entrée par ligne écrite, qui cite la reprise et le lot ; aucune au contrôle à blanc', () => {
    const env = demarrer('reprise', (p) => {
      const m = p.modules.get('fournitures');
      m.domain.entities.CategorieFourniture.behaviors = { ...m.domain.entities.CategorieFourniture.behaviors, history: true };
    });
    const route = '/api/imports/fournitures/categories';
    const corps = { content: Buffer.from('Code;Libellé\r\nJARDIN;Jardinage\r\n', 'latin1').toString('base64') };
    const persona = ['mariama', 'fatou', 'awa', 'moussa', 'ibrahima'].find((x) => env.appel(x, 'POST', `${route}/check`, corps).status === 201);
    assert.ok(persona, 'un persona lance la reprise des catégories');
    assert.equal(env.journal().length, 0);
    const lot = env.reussi(persona, 'POST', `${route}/check`, corps);
    env.reussi(persona, 'POST', `${route}/runs/${lot.id}/apply`, { ...corps, plan: lot.plan.sha256 });
    const [entree, ...autres] = env.journal();
    assert.equal(autres.length, 0);
    assert.deepEqual([entree.kind, entree.source, entree.import, entree.importLabel, entree.run, entree.key], ['created', 'import', 'fournitures:categories', 'Catégories de l\'ancien registre', lot.id, 'JARDIN']);
  });

  test('une ligne d\'une demande : après l\'entrée de sa demande, au nom de qui l\'écrit, rattachée à elle', () => {
    const env = demarrer('acces');
    const x = env.reussi('lea', 'POST', MATERIEL, { objet: 'Siège adapté', quantite: 1, lignes: [{ designation: 'Siège', quantite: 1 }] });
    const lire = () => env.reussi('nora', 'GET', `${MATERIEL}/${x.id}/_changes`).items;
    assert.deepEqual(lire().map((n) => [n.kind, n.entity, n.by.login === lire()[0].by.login, n.parent?.id ?? null]),
      [['created', 'acces:DemandeMateriel', true, null], ['created', 'acces:LigneMateriel', true, x.id]]);
    // L'objet se tait : il ne sort ni par sa valeur, ni par le libellé de la demande, ni par celui du parent.
    env.reussi('lea', 'PATCH', `${MATERIEL}/${x.id}`, { objet: 'Siège médical' });
    assert.deepEqual(lire().at(-1).values, [{ name: 'objet', label: 'Objet', concealed: true }]);
    assert.equal(/Siège (adapté|médical)/.test(JSON.stringify(env.journal())), false);
  });
});

describe('journal des modifications : lecture', () => {
  test('droit history, ordre, pagination et paramètres refusés avant tout accès', () => {
    const env = demarrer('salles', suivreLesSalles());
    const x = salle(env);
    for (const capacite of [21, 22, 23]) env.reussi('fatou', 'PATCH', `${SALLES}/${x.id}`, { capacite });
    const route = `${SALLES}/${x.id}/_changes`;
    const apres = (requete) => env.reussi('fatou', 'GET', route, null, requete).items.map((n) => n.values[0].after);
    assert.deepEqual(apres({}), [21, 22, 23]);
    assert.deepEqual(apres({ order: 'desc', size: '2' }), [23, 22]);
    assert.deepEqual(apres({ order: 'desc', size: '2', page: '2' }), [21]);
    assert.equal(env.reussi('fatou', 'GET', route, null, { size: '2' }).total, 3);
    assert.equal(env.reussi('fatou', 'GET', route, null, { kind: 'created,deleted' }).total, 0);
    assert.equal(env.appel('awa', 'GET', route).status, 403, 'awa voit la salle sans lire son journal');
    assert.equal(env.appel('awa', 'GET', route, null, { order: 'hasard' }).status, 400);
    assert.equal(env.appel('fatou', 'GET', route, null, { kind: 'exported' }).status, 400);
    assert.equal(env.appel('fatou', 'GET', `${SALLES}/${'0'.repeat(8)}/_changes`).status, 404);
    assert.equal(env.appel('fatou', 'GET', `${SALLES}/_changes`).status, 400, 'kind est obligatoire');
  });

  test('un filtre de rôle ferme les suppressions et les exports de l\'entité, dont on ne sait plus qui les verrait', () => {
    const env = demarrer('salles', suivreLesSalles((p) => {
      const { demandeur } = reservations(p).roles.roles;
      demandeur.entities.Reservation = { ...demandeur.entities.Reservation, history: true };
    }));
    assert.equal(env.appel('awa', 'GET', `${RESERVATIONS}/_changes`, null, { kind: 'deleted' }).status, 403);
    assert.equal(env.appel('fatou', 'GET', `${RESERVATIONS}/_changes`, null, { kind: 'deleted' }).status, 200);
    const sienne = env.reussi('awa', 'GET', RESERVATIONS, null, { size: '1' }).items[0];
    assert.equal(env.appel('awa', 'GET', `${RESERVATIONS}/${sienne.id}/_changes`).status, 200);
  });

  test('un attribut que le lecteur ne lit pas n\'est pas cité', () => {
    const env = demarrer('salles', suivreLesSalles((p) => {
      reservations(p).roles.roles.demandeur.entities.Salle = { access: 'read', attributes: { capacite: 'none' } };
      reservations(p).roles.roles.directeur.entities.Salle = { access: 'read', history: true, attributes: { capacite: 'none' } };
    }));
    const x = salle(env);
    env.reussi('fatou', 'PATCH', `${SALLES}/${x.id}`, { capacite: 40, localisation: 'Aile B' });
    const directeur = Object.keys(env.essai.personas).find((id) => {
      const r = env.appel(id, 'GET', `${SALLES}/${x.id}/_changes`);
      return r.status === 200 && r.corps.items[0].values.length === 1;
    });
    assert.ok(directeur, 'un persona directeur lit le journal sans la capacité');
    assert.deepEqual(env.reussi(directeur, 'GET', `${SALLES}/${x.id}/_changes`).items[0].values.map((v) => v.name), ['localisation']);
  });

  test('un export s\'inscrit avec l\'écran, le nombre de lignes et les attributs filtrés, jamais ce qu\'on y cherchait', () => {
    const env = demarrer('acces');
    const ecran = Object.entries(env.modele.screens).find(([, s]) => s.entity === 'acces:Equipement' && JSON.stringify(s.content).includes('"table"'))[0];
    const r = env.reussi('nora', 'GET', `/api/screens/${ecran.replace(':', '/')}/export`, null, { format: 'values', q: 'Perceuse', filter: JSON.stringify({ '==': [{ var: 'statut' }, 'EN_SERVICE'] }) });
    const [entree] = env.reussi('nora', 'GET', '/api/data/acces/Equipement/_changes', null, { kind: 'exported' }).items;
    assert.deepEqual([entree.screen, entree.format, entree.lines, entree.filters.map((f) => f.name), entree.search, 'record' in entree], [ecran, 'values', r.rows.length, ['statut'], true, false]);
    assert.equal(/Perceuse|EN_SERVICE/.test(JSON.stringify(entree)), false);
  });

  test('métadonnées et OpenAPI : servis à qui lit, absents pour les autres ; un modèle suivi sans changes/1 est refusé', () => {
    const env = demarrer('salles', suivreLesSalles());
    const meta = (persona) => env.reussi(persona, 'GET', '/api/meta/app').entities['reservations:Salle'].changes;
    assert.deepEqual([meta('fatou'), meta('awa')], [true, undefined]);
    const cloisonnee = demarrer('acces');
    const entiere = (persona) => { const e = cloisonnee.reussi(persona, 'GET', '/api/meta/app').entities['acces:Equipement']; return [e.changes, e.entityChanges]; };
    assert.deepEqual([entiere('nora'), entiere('yann')], [[true, true], [true, undefined]]);
    const chemins = (persona) => Object.keys(env.reussi(persona, 'GET', '/api/openapi.json').paths).filter((c) => c.endsWith('/_changes'));
    assert.deepEqual(chemins('fatou').sort(), [`${RESERVATIONS}/_changes`, `${RESERVATIONS}/{id}/_changes`, `${SALLES}/_changes`, `${SALLES}/{id}/_changes`]);
    assert.deepEqual(chemins('awa'), []);
    const modele = structuredClone(env.modele);
    modele.capabilities = modele.capabilities.filter((c) => c !== 'changes/1');
    assert.throws(() => creerMoteur(modele, {}), /journal des modifications \(behaviors\.history\) sans la capacité changes\/1 : entité reservations:Salle, entité reservations:Reservation/);
  });
});
