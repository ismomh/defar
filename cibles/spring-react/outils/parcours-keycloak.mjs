#!/usr/bin/env node
// Parcours de l'authentification de production contre un vrai Keycloak : fabrique une application en
// production (sans jeu d'essai) contre une base neuve et un royaume écrit depuis son modèle, obtient de vrais
// jetons, et vérifie les refus et les droits. Sort en erreur au premier écart.
//
//   node cibles/spring-react/outils/parcours-keycloak.mjs [<projet>] [--catalogue <dossier>] [--sortie <dossier>]
//        [--port <n>] [--sans-construire] [--garder]
//
// <projet> : examples/gestion-salles par défaut (les contrôles de droits sont écrits pour lui ; pour un autre
// projet, seuls les contrôles génériques sont joués). --sortie : dossier de fabrication (défaut :
// build/keycloak/<application>) ; --port : port de l'application (défaut : 18210, l'origine du client web
// déclarée dans le royaume) ; --garder : laisse l'application tourner à la fin (Ctrl-C pour l'arrêter).
// L'annuaire persistant est éprouvé avec une seconde instance sur la même base (port suivant + 1, soit
// 18212 par défaut, gestion sur 18213), le redémarrage de la première et des rôles changés dans Keycloak.
//
// Demande la grappe PostgreSQL locale (outils/postgres-local.sh demarrer) ; démarre Keycloak au besoin
// (outils/keycloak-local.sh, distribution téléchargée depuis Maven Central la première fois).
import { request as httpRequest } from 'node:http';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import cible from '../cible.js';
import { royaume } from './royaume-keycloak.mjs';

const OUTILS = dirname(fileURLToPath(import.meta.url));
const RACINE = resolve(OUTILS, '../../..');

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', short: 'c', default: join(RACINE, 'examples/catalogue') },
    sortie: { type: 'string', short: 'o' },
    port: { type: 'string', default: '18210' },
    'sans-construire': { type: 'boolean', default: false },
    garder: { type: 'boolean', default: false },
  },
});

const dossierProjet = positionals[0] ?? join(RACINE, 'examples/gestion-salles');
const PORT_KC = process.env.DEFAR_KC_PORT ?? '18280';
const KEYCLOAK = `http://127.0.0.1:${PORT_KC}`;
const MOT_DE_PASSE = 'defar-essai';
const TOLERANCE_S = 2;

// --- Outils -----------------------------------------------------------------------------------------

let controles = 0;
class Ecart extends Error {}
function verifier(condition, message, detail) {
  if (!condition) throw new Ecart(`${message}${detail === undefined ? '' : ` — obtenu : ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
  controles += 1;
}
const etape = (texte) => console.log(`▸ ${texte}`);
const ok = (texte) => console.log(`  ✔ ${texte}`);

/** GET avec un en-tête Host imposé (fetch ne le permet pas) : { json }. */
function jsonAvecHote(url, hote) {
  const adresse = new URL(url);
  return new Promise((resoudre, rejeter) => {
    const requete = httpRequest({ hostname: adresse.hostname, port: adresse.port, path: adresse.pathname, headers: { Host: hote } }, (reponse) => {
      let texte = '';
      reponse.setEncoding('utf8');
      reponse.on('data', (morceau) => { texte += morceau; });
      reponse.on('end', () => {
        try { resoudre({ json: JSON.parse(texte) }); } catch { resoudre({ json: null, texte }); }
      });
    });
    requete.on('error', rejeter);
    requete.end();
  });
}

async function appel(url, { jeton, methode = 'GET', corps } = {}) {
  const entetes = {};
  if (jeton) entetes.Authorization = `Bearer ${jeton}`;
  if (corps !== undefined) entetes['Content-Type'] = 'application/json';
  const reponse = await fetch(url, { method: methode, headers: entetes, body: corps === undefined ? undefined : JSON.stringify(corps) });
  const texte = await reponse.text();
  let json = null;
  try { json = texte ? JSON.parse(texte) : null; } catch { /* page HTML */ }
  return { statut: reponse.status, entetes: reponse.headers, json, texte };
}

async function jeton({ realm, client, secret, utilisateur, hote = '127.0.0.1', grant = 'password' }) {
  const parametres = new URLSearchParams({ grant_type: grant, client_id: client, scope: 'openid' });
  if (secret) parametres.set('client_secret', secret);
  if (grant === 'password') {
    parametres.set('username', utilisateur.nom);
    parametres.set('password', utilisateur.motDePasse);
  }
  const reponse = await fetch(`http://${hote}:${PORT_KC}/realms/${realm}/protocol/openid-connect/token`, { method: 'POST', body: parametres });
  const json = await reponse.json();
  if (!json.access_token) throw new Ecart(`Keycloak refuse le jeton (${realm}, ${client}, ${utilisateur?.nom ?? grant}) : ${JSON.stringify(json)}`);
  return json.access_token;
}

const contenu = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function sh(commande, args, options = {}) {
  return execFileSync(commande, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...options });
}

const PG_BIN = process.env.DEFAR_PG_BIN ?? '/usr/lib/postgresql/16/bin';
const PG_PORT = process.env.DEFAR_PG_PORT ?? '55432';
const PG_UTILISATEUR = process.env.DEFAR_PG_UTILISATEUR ?? 'defar';
const PG_CONNEXION = ['-h', '127.0.0.1', '-p', PG_PORT, '-U', PG_UTILISATEUR];

/**
 * Base neuve servie comme par le compose de référence : le script d'initialisation assemblé
 * (base/initdb/10-compte-application.sh) y crée le compte de l'application, sans SUPERUSER ni CREATEDB ni
 * CREATEROLE, propriétaire du schéma public ; l'application s'y connecte avec ce compte restreint.
 */
function baseNeuve(nom, sortie) {
  const compte = `${nom}_app`;
  const motDePasse = `${compte}-secret`;
  sh(join(PG_BIN, 'dropdb'), [...PG_CONNEXION, '--if-exists', nom], { stdio: ['ignore', 'pipe', 'pipe'] });
  sh(join(PG_BIN, 'psql'), [...PG_CONNEXION, '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-c', `DROP ROLE IF EXISTS "${compte}"`]);
  sh(join(PG_BIN, 'createdb'), [...PG_CONNEXION, '-E', 'UTF8', '--locale=C.UTF-8', '-T', 'template0', nom]);
  sh('bash', [join(sortie, 'base', 'initdb', '10-compte-application.sh')], {
    env: { ...process.env, PATH: `${PG_BIN}:${process.env.PATH}`, PGHOST: '127.0.0.1', PGPORT: PG_PORT, POSTGRES_USER: PG_UTILISATEUR, POSTGRES_DB: nom, DEFAR_BASE_UTILISATEUR: compte, DEFAR_BASE_MOT_DE_PASSE: motDePasse },
  });
  const [role] = lignesSql(nom, `SELECT json_build_object('superutilisateur', rolsuper, 'creerBase', rolcreatedb, 'creerRole', rolcreaterole) FROM pg_roles WHERE rolname = '${compte}'`);
  verifier(role && !role.superutilisateur && !role.creerBase && !role.creerRole, `le compte « ${compte} » de l'application n'est ni superutilisateur, ni CREATEDB, ni CREATEROLE`, role);
  return `jdbc:postgresql://127.0.0.1:${PG_PORT}/${nom}?user=${compte}&password=${motDePasse}`;
}

/** Lignes d'une requête SQL (une ligne JSON par enregistrement : la requête rend une seule colonne json). */
function lignesSql(nom, sql) {
  return sh(join(PG_BIN, 'psql'), [...PG_CONNEXION, '-d', nom, '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql]).split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

/** Appel de l'API d'administration de Keycloak (royaume « master », administrateur du mode dev). */
async function administrer(chemin, { methode = 'GET', corps } = {}) {
  const admin = await jeton({ realm: 'master', client: 'admin-cli', utilisateur: { nom: process.env.DEFAR_KC_ADMIN ?? 'admin', motDePasse: process.env.DEFAR_KC_ADMIN_MOT_DE_PASSE ?? 'admin' } });
  const reponse = await appel(`${KEYCLOAK}/admin/realms/${chemin}`, { jeton: admin, methode, corps });
  if (reponse.statut >= 300) throw new Ecart(`administration de Keycloak : ${methode} ${chemin} → ${reponse.statut} ${reponse.texte}`);
  return reponse.json;
}

// --- Préparation ------------------------------------------------------------------------------------

const { chargerProjet } = await import(join(RACINE, 'src/projet.js'));
const { verifierProjet } = await import(join(RACINE, 'src/validateur.js'));
const { resoudreProjet } = await import(join(RACINE, 'src/resolution.js'));
const projet = await chargerProjet(dossierProjet, { catalogue: values.catalogue });
if (!verifierProjet(projet).valide) {
  console.error('✘ projet invalide (npm run valider)');
  process.exit(1);
}
const resolu = resoudreProjet(projet);
const nomApp = resolu.modele.app.name;
const sortie = resolve(values.sortie ?? join(RACINE, 'build', 'keycloak', nomApp));
const port = Number(values.port);
const origine = `http://127.0.0.1:${port}`;
const emetteur = `${KEYCLOAK}/realms/${nomApp}`;
const secret = `${nomApp}-secret`;
const debutParcours = performance.now();

etape(`Keycloak (${KEYCLOAK})`);
sh(join(OUTILS, 'keycloak-local.sh'), ['demarrer'], { stdio: 'inherit' });
const document = royaume(resolu, { origines: [origine], motDePasse: MOT_DE_PASSE, secret, essaisSecurite: true });
mkdirSync(sortie, { recursive: true });
const fichierRoyaume = join(sortie, `royaume-${nomApp}.json`);
writeFileSync(fichierRoyaume, `${JSON.stringify(document, null, 2)}\n`);
sh(join(OUTILS, 'keycloak-local.sh'), ['importer', fichierRoyaume], { stdio: 'inherit' });

etape(`Fabrication en production dans ${sortie}`);
let debut = performance.now();
if (!values['sans-construire']) {
  const { migration } = await cible.assembler({ dossierProjet, catalogue: values.catalogue, sortie, essai: false });
  verifier(migration.aDecider.length === 0, 'la migration initiale ne doit rien laisser « À DÉCIDER »', migration.aDecider);
  await cible.construire({ dossier: sortie });
  ok(`assemblée et construite en ${((performance.now() - debut) / 1000).toFixed(1)} s`);
}
const occupe = await fetch(`${origine}/`, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);
verifier(!occupe, `le port ${port} doit être libre (outils/arreter-port.sh ${port})`);
const nomBase = `defar_${nomApp.replace(/[^a-z0-9]+/g, '_')}_keycloak`;
const base = baseNeuve(nomBase, sortie);
/** Une instance de l'application sur la base du parcours (le port suivant est celui de la gestion). */
const demarrerInstance = (portInstance) => cible.demarrer({
  dossier: sortie, port: portInstance, essai: false,
  environnement: {
    DEFAR_BASE_URL: base,
    DEFAR_OIDC_ISSUER: emetteur,
    DEFAR_OIDC_CLIENT_ID: `${nomApp}-web`,
    // DEFAR_OIDC_AUDIENCES non renseignée, comme le compose de référence : l'audience exigée par défaut est le nom de
    // l'application (celle que pose le royaume), éprouvée plus bas par le client sans l'audience.
    DEFAR_ADRESSE_PUBLIQUE: origine,
    DEFAR_OIDC_TOLERANCE: `${TOLERANCE_S}s`,
    DEFAR_GESTION_PORT: String(portInstance + 1),
    DEFAR_REPRISE: 'PT1H',
  },
});
debut = performance.now();
let application = await demarrerInstance(port);
let seconde = null;
ok(`démarrée sur ${application.url} en ${((performance.now() - debut) / 1000).toFixed(1)} s (base neuve, journal ${application.journal})`);
const API = `${application.url}/api`;

const personas = Object.entries(resolu.essai.personas ?? {});
const utilisateur = (cle) => ({ nom: cle, motDePasse: MOT_DE_PASSE });
const jetonDe = (cle, client = nomApp) => jeton({ realm: nomApp, client, secret: client === nomApp ? secret : undefined, utilisateur: utilisateur(cle) });

// --- Contrôles --------------------------------------------------------------------------------------

async function parcours() {
  etape('Ce que le serveur publie pour le client web');
  const publique = await appel(`${API}/meta/public`);
  verifier(publique.statut === 200, '/api/meta/public répond 200 sans jeton', publique.statut);
  verifier(publique.json.auth?.mode === 'oidc' && publique.json.auth.issuer === emetteur && publique.json.auth.clientId === `${nomApp}-web`,
    'auth publie le mode oidc, l\'émetteur et le client web', publique.json.auth);
  verifier(publique.json.trial === false, 'trial vaut false', publique.json.trial);
  const accueil = await appel(`${application.url}/`);
  const csp = accueil.entetes.get('content-security-policy') ?? '';
  verifier(accueil.statut === 200 && /<div id="root"|<script/.test(accueil.texte), 'l\'interface web est servie à la racine', accueil.statut);
  verifier(csp.includes(`connect-src 'self' ${KEYCLOAK};`) && csp.includes(`frame-src 'self' ${KEYCLOAK};`) && csp.includes("frame-ancestors 'none'"),
    'CSP : l\'émetteur admis en connexion et en cadre, cadres interdits', csp);
  verifier(accueil.entetes.get('x-frame-options') === 'DENY', 'X-Frame-Options DENY à la racine', accueil.entetes.get('x-frame-options'));
  const retour = await appel(`${application.url}/oidc/retour?code=x&state=y`);
  verifier((retour.entetes.get('content-security-policy') ?? '').includes("frame-ancestors 'self'") && retour.entetes.get('x-frame-options') === 'SAMEORIGIN',
    '/oidc/retour encadrable par l\'application seule (renouvellement silencieux)', retour.entetes.get('content-security-policy'));
  const metadonnees = await appel(`${application.url}/.well-known/oauth-protected-resource`);
  verifier(metadonnees.json?.authorization_servers?.[0] === emetteur, 'métadonnées de la ressource protégée (RFC 9728) : l\'émetteur', metadonnees.json);
  const metadonneesHote = await jsonAvecHote(`${application.url}/.well-known/oauth-protected-resource`, 'attaquant.exemple');
  verifier(metadonneesHote.json?.resource === origine && metadonneesHote.json?.tls_client_certificate_bound_access_tokens === false,
    'métadonnées : la ressource est l\'adresse publique réglée (pas l\'en-tête Host), aucun jeton lié à un certificat annoncé', metadonneesHote.json);
  const decouverte = await appel(`${emetteur}/.well-known/openid-configuration`);
  verifier(decouverte.json?.code_challenge_methods_supported?.includes('S256'), 'Keycloak annonce PKCE S256', decouverte.json?.code_challenge_methods_supported);
  ok('publication, CSP, en-têtes de cadres, métadonnées de la ressource');

  etape('Refus d\'authentification (401)');
  const sans = await appel(`${API}/meta/session`);
  verifier(sans.statut === 401 && sans.json?.code === 'unauthenticated' && sans.json.detail === 'authentification requise'
    && /^Bearer/.test(sans.entetes.get('www-authenticate') ?? ''), 'sans jeton : 401 authentification requise', sans);
  const illisible = await appel(`${API}/meta/session`, { jeton: 'pas-un-jeton' });
  verifier(illisible.statut === 401 && illisible.json.detail === 'jeton refusé : jeton illisible', 'jeton illisible : 401', illisible.json);
  const vrai = await jetonDe(personas[0][0]);
  const [h, p, s] = vrai.split('.');
  const falsifie = [h, Buffer.from(JSON.stringify({ ...contenu(vrai), realm_access: { roles: Object.keys(resolu.modele.roles) } })).toString('base64url'), s].join('.');
  const refusFalsifie = await appel(`${API}/meta/session`, { jeton: falsifie });
  verifier(refusFalsifie.statut === 401 && refusFalsifie.json.detail === 'jeton refusé : signature invalide ou clé inconnue de l\'émetteur',
    'jeton aux rôles ajoutés après signature : 401', refusFalsifie.json);
  const parLocalhost = await jeton({ realm: nomApp, client: nomApp, secret, utilisateur: utilisateur(personas[0][0]), hote: 'localhost' });
  verifier(contenu(parLocalhost).iss !== emetteur, 'Keycloak délivre un jeton d\'un autre émetteur par « localhost »', contenu(parLocalhost).iss);
  const autreEmetteur = await appel(`${API}/meta/session`, { jeton: parLocalhost });
  verifier(autreEmetteur.statut === 401 && autreEmetteur.json.detail === 'jeton refusé : émetteur inattendu',
    'même clé, autre émetteur (http://localhost…) : 401 émetteur inattendu', autreEmetteur.json);
  const maitre = await jeton({ realm: 'master', client: 'admin-cli', utilisateur: { nom: process.env.DEFAR_KC_ADMIN ?? 'admin', motDePasse: process.env.DEFAR_KC_ADMIN_MOT_DE_PASSE ?? 'admin' } });
  const autreRoyaume = await appel(`${API}/meta/session`, { jeton: maitre });
  verifier(autreRoyaume.statut === 401 && autreRoyaume.json.detail === 'jeton refusé : signature invalide ou clé inconnue de l\'émetteur',
    'jeton d\'un autre royaume (master) : 401', autreRoyaume.json);
  const sansAudience = await appel(`${API}/meta/session`, { jeton: await jetonDe(personas[0][0], `${nomApp}-sans-audience`) });
  verifier(sansAudience.statut === 401 && sansAudience.json.detail === 'jeton refusé : audience inattendue',
    'jeton sans l\'audience de l\'application : 401 (DEFAR_OIDC_AUDIENCES non renseignée, audience par défaut)', sansAudience.json);
  const service = await jeton({ realm: nomApp, client: nomApp, secret, grant: 'client_credentials' });
  const refusService = await appel(`${API}/meta/session`, { jeton: service });
  verifier(refusService.statut === 401 && /identifiant de connexion/.test(refusService.json.detail),
    'compte de service sans identifiant de connexion : 401', refusService.json);
  const court = await jetonDe(personas[0][0], `${nomApp}-court`);
  const accepteAvant = await appel(`${API}/meta/session`, { jeton: court });
  verifier(accepteAvant.statut === 200, 'jeton de 5 s accepté tant qu\'il est valable', accepteAvant.json);
  ok('sans jeton, illisible, falsifié, autre émetteur, autre royaume, sans audience, compte de service');

  etape('Identité et rôles lus dans le jeton');
  const rolesDuModele = new Set(Object.keys(resolu.modele.roles ?? {}));
  for (const [cle, persona] of personas) {
    const jwt = await jetonDe(cle);
    verifier(contenu(jwt).preferred_username === persona.login, `${cle} : preferred_username = ${persona.login}`, contenu(jwt).preferred_username);
    const session = await appel(`${API}/meta/session`, { jeton: jwt });
    const attendus = (persona.roles ?? []).filter((r) => rolesDuModele.has(r));
    verifier(session.statut === 200 && session.json.login === persona.login && JSON.stringify(session.json.roles) === JSON.stringify(attendus),
      `${cle} (${persona.login}) : session et rôles ${JSON.stringify(attendus)}`, session.json);
  }
  const jetonIntrus = await jetonDe('intrus');
  const intrus = await appel(`${API}/meta/session`, { jeton: jetonIntrus });
  verifier(intrus.statut === 200 && intrus.json.login === 'X999' && intrus.json.roles.length === 0 && intrus.json.moduleRoles.length === 0,
    'intrus (rôles absents du modèle) : authentifié, aucun rôle retenu', intrus.json);
  const horsModele = document.users.find((u) => u.username === 'intrus').realmRoles.map((r) => `« ${r} »`).join(', ');
  ok(`${personas.length} personas et l'intrus ; rôles hors modèle du jeton (${horsModele}) ignorés`);

  etape('Mode essai absent');
  const essai = await appel(`${API}/essai/personas`, { jeton: vrai });
  verifier(essai.statut === 404, '/api/essai/personas avec un jeton valide : 404', essai.statut);
  const horloge = await appel(`${API}/essai/horloge`, { jeton: vrai, methode: 'POST', corps: { instant: '2030-01-01T00:00:00Z' } });
  verifier(horloge.statut === 404, 'POST /api/essai/horloge : 404', horloge.statut);
  ok('routes /api/essai/** absentes');

  if (nomApp === 'gestion-salles') {
    etape('Droits du modèle (gestion-salles)');
    const fatou = await jetonDe('fatou');
    const moussa = await jetonDe('moussa');
    const cree = await appel(`${API}/data/reservations/TypeSalle`, { jeton: fatou, methode: 'POST', corps: { code: 'CONF', libelle: 'Salle de conférence' } });
    verifier(cree.statut === 201 && cree.json._audit?.createdBy?.login === 'A003', 'Fatou (gestionnaire) crée un type de salle : 201, créé par A003', cree.json);
    const lu = await appel(`${API}/data/reservations/TypeSalle/${cree.json.id}`, { jeton: moussa });
    verifier(lu.statut === 200 && lu.json.libelle === 'Salle de conférence' && lu.json._allowed?.update === false, 'Moussa (agent) le lit sans pouvoir le modifier', lu.json);
    const refusCreation = await appel(`${API}/data/reservations/TypeSalle`, { jeton: moussa, methode: 'POST', corps: { code: 'X', libelle: 'X' } });
    verifier(refusCreation.statut === 403 && refusCreation.json.code === 'forbidden', 'Moussa ne peut pas en créer : 403', refusCreation.json);
    const agentsFatou = await appel(`${API}/data/rh-socle/Agent`, { jeton: fatou });
    verifier(agentsFatou.statut === 200, 'Fatou lit rh-socle:Agent (rh-socle:lecteur)', agentsFatou.statut);
    const agentsMoussa = await appel(`${API}/data/rh-socle/Agent`, { jeton: moussa });
    verifier(agentsMoussa.statut === 403, 'Moussa ne lit pas rh-socle:Agent : 403', agentsMoussa.statut);
    const intrusCree = await appel(`${API}/data/reservations/TypeSalle`, { jeton: jetonIntrus, methode: 'POST', corps: { code: 'Y', libelle: 'Y' } });
    verifier(intrusCree.statut === 403, 'l\'intrus (un rôle de module dans son jeton) ne crée rien : 403', intrusCree.json);
    const intrusLit = await appel(`${API}/data/reservations/TypeSalle`, { jeton: jetonIntrus });
    verifier(intrusLit.statut === 403, 'l\'intrus ne lit pas les types de salle : 403', intrusLit.statut);
    const meta = await appel(`${API}/meta/app`, { jeton: jetonIntrus });
    verifier(meta.statut === 200 && (meta.json.menu ?? []).every((g) => (g.items ?? []).length === 0), 'l\'intrus n\'a aucune entrée de menu', meta.json.menu);
    ok('création, lecture et refus selon les rôles');
  }

  etape('Annuaire persistant : base partagée, redémarrage, rôles du dernier jeton');
  const annuaire = () => new Map(lignesSql(nomBase, 'SELECT json_build_object(\'login\', login, \'libelle\', libelle, \'roles\', roles, '
    + '\'premiere\', premiere_connexion, \'derniere\', derniere_connexion) FROM defar_utilisateur ORDER BY login').map((l) => [l.login, l]));
  const inscrits = annuaire();
  for (const [cle, persona] of personas) {
    const ligne = inscrits.get(persona.login);
    const attendus = (persona.roles ?? []).filter((r) => rolesDuModele.has(r));
    verifier(ligne && JSON.stringify(ligne.roles) === JSON.stringify(attendus) && ligne.libelle && ligne.premiere && ligne.derniere,
      `${cle} (${persona.login}) inscrit dans defar_utilisateur avec ses rôles ${JSON.stringify(attendus)} et son nom`, ligne);
  }
  verifier(!inscrits.has('X999'), 'l\'intrus (aucun rôle de l\'application) n\'est pas inscrit', inscrits.get('X999'));
  ok(`${inscrits.size} personnes dans defar_utilisateur (les personas ; pas l'intrus), rôles retenus par le modèle`);

  debut = performance.now();
  seconde = await demarrerInstance(port + 2);
  const API2 = `${seconde.url}/api`;
  ok(`seconde instance sur la même base : ${seconde.url} (${((performance.now() - debut) / 1000).toFixed(1)} s)`);
  if (nomApp === 'gestion-salles') {
    // Fatou n'a jamais appelé la seconde instance : le libellé de l'auteur (sans fiche rh-socle:Agent) vient de l'annuaire partagé.
    const moussa = await jetonDe('moussa');
    const conf = await appel(`${API2}/data/reservations/TypeSalle?filter=${encodeURIComponent(JSON.stringify({ '==': [{ var: 'code' }, 'CONF'] }))}`, { jeton: moussa });
    const nomFatou = inscrits.get('A003')?.libelle;
    verifier(conf.statut === 200 && conf.json.total === 1 && conf.json.items[0]._audit?.createdBy?.login === 'A003'
      && conf.json.items[0]._audit.createdBy.label === nomFatou && nomFatou !== 'A003',
      `seconde instance : l'auteur du type de salle est « ${nomFatou} » (annuaire), pas son seul identifiant`, conf.json);
  }
  // Redémarrage de la première instance : l'annuaire est resté dans la base.
  await application.arreter();
  application = await demarrerInstance(port);
  verifier(annuaire().size === inscrits.size, 'après redémarrage, l\'annuaire est intact', annuaire().size);
  if (nomApp === 'gestion-salles') {
    const lu = await appel(`${API}/data/reservations/TypeSalle?filter=${encodeURIComponent(JSON.stringify({ '==': [{ var: 'code' }, 'CONF'] }))}`, { jeton: await jetonDe('moussa') });
    verifier(lu.json?.items?.[0]?._audit?.createdBy?.label === inscrits.get('A003')?.libelle, 'après redémarrage, le libellé de l\'auteur vient toujours de l\'annuaire', lu.json);
  }
  ok('libellé servi par l\'autre instance et après redémarrage');

  // Rôles changés dans Keycloak : le jeton suivant les porte, l'annuaire suit (sur l'autre instance que la première connexion).
  const [cleChange, personaChange] = personas[0];
  const anciens = (personaChange.roles ?? []).filter((r) => rolesDuModele.has(r));
  const nouveaux = [...rolesDuModele].filter((r) => !anciens.includes(r)).slice(0, 1);
  const [idUtilisateur] = (await administrer(`${nomApp}/users?username=${cleChange}&exact=true`)).map((u) => u.id);
  const representations = async (roles) => Promise.all(roles.map((r) => administrer(`${nomApp}/roles/${encodeURIComponent(r)}`)));
  if (anciens.length) await administrer(`${nomApp}/users/${idUtilisateur}/role-mappings/realm`, { methode: 'DELETE', corps: await representations(anciens) });
  if (nouveaux.length) await administrer(`${nomApp}/users/${idUtilisateur}/role-mappings/realm`, { methode: 'POST', corps: await representations(nouveaux) });
  const sessionChangee = await appel(`${API2}/meta/session`, { jeton: await jetonDe(cleChange) });
  verifier(sessionChangee.statut === 200 && JSON.stringify(sessionChangee.json.roles) === JSON.stringify(nouveaux),
    `${cleChange} : rôles changés dans Keycloak (${JSON.stringify(anciens)} → ${JSON.stringify(nouveaux)}), la session les porte`, sessionChangee.json);
  const apres = annuaire().get(personaChange.login);
  verifier(JSON.stringify(apres?.roles) === JSON.stringify(nouveaux) && new Date(apres.derniere) >= new Date(inscrits.get(personaChange.login).derniere),
    `${cleChange} : defar_utilisateur porte les rôles du dernier jeton`, apres);
  ok(`rôles de ${cleChange} suivis d'un jeton à l'autre`);

  etape(`Jeton expiré (5 s de vie, tolérance ${TOLERANCE_S} s)`);
  const attente = contenu(court).exp * 1000 + (TOLERANCE_S + 1) * 1000 - Date.now();
  if (attente > 0) await pause(attente);
  const expire = await appel(`${API}/meta/session`, { jeton: court });
  verifier(expire.statut === 401 && expire.json.detail === 'jeton refusé : jeton expiré', 'jeton expiré : 401 jeton expiré', expire.json);
  ok('refusé après expiration et tolérance');
}

let code = 0;
try {
  await parcours();
  console.log(`\n✔ Parcours Keycloak réussi : ${controles} contrôles en ${((performance.now() - debutParcours) / 1000).toFixed(1)} s.`);
} catch (erreur) {
  code = 1;
  console.error(`\n✘ ${erreur instanceof Ecart ? 'Écart' : 'Erreur'} : ${erreur.message}`);
  if (!(erreur instanceof Ecart)) console.error(erreur.stack);
  console.error(`  (${controles} contrôle(s) passé(s) avant ; journal de l'application : ${application.journal})`);
}
if (values.garder && code === 0) {
  console.log(`Application laissée en marche sur ${application.url} (client web : se connecter avec ${personas.map(([c]) => c).join(', ')} / ${MOT_DE_PASSE}). Ctrl-C pour l'arrêter.`);
  const arreter = async () => { await application.arreter(); if (seconde) await seconde.arreter(); process.exit(0); };
  process.on('SIGINT', arreter);
  process.on('SIGTERM', arreter);
} else {
  await application.arreter();
  if (seconde) await seconde.arreter();
  process.exit(code);
}
