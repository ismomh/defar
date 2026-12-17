#!/usr/bin/env node
// Royaume Keycloak d'essai écrit depuis le modèle résolu d'une application : de quoi éprouver
// l'authentification de production du socle contre un vrai fournisseur OIDC (outils/keycloak-local.sh).
//
//   node cibles/spring-react/outils/royaume-keycloak.mjs <projet> [--catalogue <dossier>] [options]
//   node cibles/spring-react/outils/royaume-keycloak.mjs --resolu <dossier contenant modele.json et essai.json> [options]
//
// Options :
//   --royaume <nom>        nom du royaume (défaut : nom de l'application)
//   --origine <url>        origine où l'application sert le client web (répétable ; défaut : http://127.0.0.1:18210).
//                          Le port compte : Keycloak admettrait en retour http://127.0.0.1 sur tout port (RFC 8252
//                          § 7.3), mais pas l'appel CORS du navigateur au point de jetons.
//   --mot-de-passe <mdp>   mot de passe de chaque persona (défaut : DEFAR_KC_MOT_DE_PASSE, sinon « defar-essai »)
//   --secret <secret>      secret du client confidentiel de l'application (défaut : « <application>-secret »)
//   --essais-securite      ajoute ce que demande outils/parcours-keycloak.mjs : un utilisateur « intrus » dont
//                          les rôles sont absents du modèle, le rôle « administrateur » (hors modèle) au premier
//                          persona qui a des rôles, un client aux jetons de 5 s, un client sans l'audience
//   --sortie <fichier>     fichier écrit (défaut : sortie standard)
//
// Ce que contient le royaume (docs/cibles/spring-react.md, « Keycloak ») :
// - les rôles de l'application (modele.roles) comme rôles du royaume, rendus par Keycloak dans
//   realm_access.roles (ou dans auth.rolesClaim si le modèle la déclare) ;
// - un client confidentiel « <application> » : comptes de service et grant « password » (royaume d'essai
//   seulement), l'audience « <application> » ;
// - un client public « <application>-web » pour le client web : code d'autorisation avec PKCE (S256),
//   retours sur <origine>/oidc/retour, origines web admises, la même audience ;
// - un utilisateur par persona du jeu d'essai : nom d'utilisateur Keycloak = clé du persona (« awa »),
//   attribut « login » = identifiant de connexion du modèle (« A001 »), rôles du persona.
//
// Keycloak range les noms d'utilisateur en minuscules : l'identifiant de connexion ne peut donc pas être le
// nom d'utilisateur (« A001 » deviendrait « a001 »). Il est porté par l'attribut « login » et rendu dans la
// revendication attendue par le socle (auth.user.claim, à défaut preferred_username) par la portée
// « profile » du royaume (voir portees()).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const USAGE = 'Usage : node cibles/spring-react/outils/royaume-keycloak.mjs <projet> [--catalogue <dossier>] | --resolu <dossier> '
  + '[--royaume <nom>] [--origine <url>]… [--mot-de-passe <mdp>] [--secret <secret>] [--essais-securite] [--sortie <fichier>]';

async function charger(values, positionals) {
  if (values.resolu) {
    const lire = (f) => JSON.parse(readFileSync(join(values.resolu, f), 'utf8'));
    return { modele: lire('modele.json'), essai: lire('essai.json') };
  }
  if (positionals.length !== 1) {
    console.error(USAGE);
    process.exit(2);
  }
  const racine = new URL('../../../', import.meta.url);
  const { chargerProjet } = await import(new URL('src/projet.js', racine));
  const { verifierProjet } = await import(new URL('src/validateur.js', racine));
  const { resoudreProjet } = await import(new URL('src/resolution.js', racine));
  const projet = await chargerProjet(positionals[0], { catalogue: values.catalogue });
  if (!verifierProjet(projet).valide) {
    console.error('Le projet est invalide (npm run valider) : pas de royaume.');
    process.exit(1);
  }
  return resoudreProjet(projet);
}

/** « Awa Diop, agent du service des études » → prénom « Awa », nom « Diop ». */
function nomDuPersona(libelle, login) {
  const nom = String(libelle ?? '').split(',')[0].trim();
  const [prenom, ...reste] = nom.split(/\s+/).filter(Boolean);
  return { firstName: prenom || login, lastName: reste.join(' ') || login };
}

function mappeurAudience(audience) {
  return {
    name: `audience ${audience}`,
    protocol: 'openid-connect',
    protocolMapper: 'oidc-audience-mapper',
    consentRequired: false,
    config: { 'included.client.audience': audience, 'access.token.claim': 'true', 'id.token.claim': 'false', 'introspection.token.claim': 'true' },
  };
}

/** Portée cliente d'OpenID Connect ; ses mappeurs écrivent dans le jeton d'accès, le jeton d'identité et userinfo. */
function portee(nom, mappeurs, { dansLaPortee = true } = {}) {
  return {
    name: nom,
    protocol: 'openid-connect',
    attributes: { 'include.in.token.scope': String(dansLaPortee), 'display.on.consent.screen': 'false' },
    protocolMappers: mappeurs,
  };
}

function mappeur(nom, type, config) {
  return { name: nom, protocol: 'openid-connect', protocolMapper: type, consentRequired: false, config };
}

const PARTOUT = { 'access.token.claim': 'true', 'id.token.claim': 'true', 'userinfo.token.claim': 'true', 'introspection.token.claim': 'true' };
const ACCES = { 'access.token.claim': 'true', 'introspection.token.claim': 'true' };
const attribut = (attr, revendication, type = 'String') => ({ ...PARTOUT, 'user.attribute': attr, 'claim.name': revendication, 'jsonType.label': type });

/**
 * Portées clientes du royaume, écrites en entier : Keycloak ne crée ses portées par défaut que si le royaume
 * n'en déclare aucune. Ce sont celles de Keycloak 26 (basic, profile, email, roles, web-origins, acr,
 * offline_access), à une différence près : dans « profile », preferred_username (ou auth.user.claim) vient
 * de l'attribut « login » et non du nom d'utilisateur Keycloak, rangé en minuscules. Un mappeur porté par
 * le client ne suffit pas : à priorité égale, celui de la portée « profile » passe après et l'emporte ; et
 * retirer « profile » des portées du client fait refuser « scope=openid profile » (invalid_scope).
 */
function portees(revendicationLogin, revendicationRoles) {
  const profil = [
    mappeur('identifiant de connexion', 'oidc-usermodel-attribute-mapper', attribut('login', revendicationLogin)),
    mappeur('full name', 'oidc-full-name-mapper', { ...PARTOUT }),
    mappeur('given name', 'oidc-usermodel-attribute-mapper', attribut('firstName', 'given_name')),
    mappeur('family name', 'oidc-usermodel-attribute-mapper', attribut('lastName', 'family_name')),
    mappeur('locale', 'oidc-usermodel-attribute-mapper', attribut('locale', 'locale')),
  ];
  if (revendicationLogin !== 'preferred_username') {
    profil.push(mappeur('username', 'oidc-usermodel-attribute-mapper', attribut('username', 'preferred_username')));
  }
  const roles = [
    mappeur('realm roles', 'oidc-usermodel-realm-role-mapper', { ...ACCES, 'claim.name': 'realm_access.roles', 'jsonType.label': 'String', multivalued: 'true' }),
    mappeur('client roles', 'oidc-usermodel-client-role-mapper', { ...ACCES, 'claim.name': 'resource_access.${client_id}.roles', 'jsonType.label': 'String', multivalued: 'true' }),
    mappeur('audience resolve', 'oidc-audience-resolve-mapper', { ...ACCES }),
  ];
  if (revendicationRoles && revendicationRoles !== 'realm_access.roles') {
    roles.push(mappeur(`rôles dans ${revendicationRoles}`, 'oidc-usermodel-realm-role-mapper', { ...ACCES, 'claim.name': revendicationRoles, 'jsonType.label': 'String', multivalued: 'true' }));
  }
  return [
    portee('basic', [
      mappeur('sub', 'oidc-sub-mapper', { ...ACCES }),
      mappeur('auth_time', 'oidc-usersessionmodel-note-mapper', { ...PARTOUT, 'userinfo.token.claim': 'false', 'user.session.note': 'AUTH_TIME', 'claim.name': 'auth_time', 'jsonType.label': 'long' }),
    ], { dansLaPortee: false }),
    portee('profile', profil),
    portee('email', [
      mappeur('email', 'oidc-usermodel-attribute-mapper', attribut('email', 'email')),
      mappeur('email verified', 'oidc-usermodel-property-mapper', attribut('emailVerified', 'email_verified', 'boolean')),
    ]),
    portee('roles', roles, { dansLaPortee: false }),
    portee('web-origins', [mappeur('allowed web origins', 'oidc-allowed-origins-mapper', { ...ACCES })], { dansLaPortee: false }),
    portee('acr', [mappeur('acr loa level', 'oidc-acr-mapper', { ...PARTOUT, 'userinfo.token.claim': 'false' })], { dansLaPortee: false }),
    portee('offline_access', []),
  ];
}

/**
 * Profil d'utilisateur déclaré (Keycloak 24 et suivants) : l'attribut « login » est géré, lisible et
 * modifiable par l'administrateur seulement. Prénom et nom forment la revendication « name », que l'application
 * sert aux autres utilisateurs comme nom d'un utilisateur sans fiche (_audit, approbateurs, destinataires) :
 * l'utilisateur les voit sans pouvoir les modifier depuis la console de son compte. Courriel comme par défaut.
 */
function profilUtilisateur() {
  const admin = { view: ['admin'], edit: ['admin'] };
  const lui = { view: ['admin', 'user'], edit: ['admin', 'user'] };
  const nomFixe = { view: ['admin', 'user'], edit: ['admin'] };
  return {
    attributes: [
      { name: 'username', displayName: '${username}', validations: { length: { min: 1, max: 255 }, 'username-prohibited-characters': {}, 'up-username-not-idn-homograph': {} }, permissions: lui, multivalued: false },
      { name: 'email', displayName: '${email}', validations: { email: {}, length: { max: 255 } }, required: { roles: ['user'] }, permissions: lui, multivalued: false },
      { name: 'firstName', displayName: '${firstName}', validations: { length: { max: 255 }, 'person-name-prohibited-characters': {} }, required: { roles: ['admin'] }, permissions: nomFixe, multivalued: false },
      { name: 'lastName', displayName: '${lastName}', validations: { length: { max: 255 }, 'person-name-prohibited-characters': {} }, required: { roles: ['admin'] }, permissions: nomFixe, multivalued: false },
      { name: 'login', displayName: 'Identifiant de connexion de l\'application', validations: { length: { min: 1, max: 255 } }, permissions: admin, multivalued: false },
    ],
    groups: [{ name: 'user-metadata', displayHeader: 'User metadata', displayDescription: 'Attributes, which refer to user metadata' }],
  };
}

export const ORIGINE_PAR_DEFAUT = 'http://127.0.0.1:18210';

export function royaume({ modele, essai }, options = {}) {
  const app = modele.app;
  const nomApplication = app.name;
  const nomRoyaume = options.royaume ?? nomApplication;
  const motDePasse = options.motDePasse ?? 'defar-essai';
  const secret = options.secret ?? `${nomApplication}-secret`;
  const origines = options.origines?.length ? options.origines : [ORIGINE_PAR_DEFAUT];
  const revendicationLogin = app.auth?.user?.claim ?? 'preferred_username';
  const revendicationRoles = app.auth?.rolesClaim ?? null;
  const rolesDuModele = Object.values(modele.roles ?? {});

  const mappeurs = [mappeurAudience(nomApplication)];

  const clients = [
    {
      clientId: nomApplication,
      name: `${app.label ?? nomApplication} (serveur)`,
      description: 'Application fabriquée par defar : comptes de service ; grant « password » réservé au royaume d\'essai.',
      enabled: true,
      publicClient: false,
      clientAuthenticatorType: 'client-secret',
      secret,
      standardFlowEnabled: false,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: true,
      serviceAccountsEnabled: true,
      protocol: 'openid-connect',
      fullScopeAllowed: false,
      protocolMappers: mappeurs.map((m) => ({ ...m })),
    },
    {
      clientId: `${nomApplication}-web`,
      name: `${app.label ?? nomApplication} (client web)`,
      description: 'Client web générique defar : code d\'autorisation avec PKCE.',
      enabled: true,
      publicClient: true,
      standardFlowEnabled: true,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: false,
      redirectUris: origines.map((o) => `${o}/oidc/retour`),
      // Origines admises par CORS au point de jetons (échange du code, renouvellement).
      webOrigins: origines,
      attributes: {
        'pkce.code.challenge.method': 'S256',
        'post.logout.redirect.uris': origines.map((o) => `${o}/*`).join('##'),
      },
      protocol: 'openid-connect',
      fullScopeAllowed: false,
      protocolMappers: mappeurs.map((m) => ({ ...m })),
    },
  ];

  const utilisateurs = Object.entries(essai.personas ?? {}).map(([cle, persona]) => ({
    username: cle,
    enabled: true,
    emailVerified: true,
    email: `${cle}@essai.invalid`,
    ...nomDuPersona(persona.label, persona.login),
    attributes: { login: [persona.login] },
    credentials: [{ type: 'password', value: motDePasse, temporary: false }],
    realmRoles: [...(persona.roles ?? [])],
  }));

  const rolesDuRoyaume = rolesDuModele.map((r) => ({ name: r.name, description: r.label ?? r.name }));

  if (options.essaisSecurite) {
    // Rôles qu'un fournisseur d'identité réel porte aussi, absents du modèle : le socle doit les ignorer.
    // Un rôle de module (« reservations:gestionnaire ») n'est pas un rôle de l'application : il ne donne rien.
    const roleDeModule = Object.keys(modele.moduleRoles ?? {}).find((r) => !rolesDuModele.some((a) => a.name === r));
    const horsModele = ['administrateur', ...(roleDeModule ? [roleDeModule] : [])];
    for (const nom of horsModele) {
      if (!rolesDuRoyaume.some((r) => r.name === nom)) rolesDuRoyaume.push({ name: nom, description: 'Rôle absent du modèle (essais de sécurité)' });
    }
    utilisateurs.push({
      username: 'intrus',
      enabled: true,
      emailVerified: true,
      email: 'intrus@essai.invalid',
      firstName: 'Intrus',
      lastName: 'Essai',
      attributes: { login: ['X999'] },
      credentials: [{ type: 'password', value: motDePasse, temporary: false }],
      realmRoles: horsModele,
    });
    // Le premier persona qui a un rôle porte aussi « administrateur » : ses rôles du modèle restent seuls retenus.
    const personaMixte = utilisateurs.find((u) => u.realmRoles.length > 0);
    if (personaMixte) personaMixte.realmRoles.push('administrateur');
    clients.push({
      clientId: `${nomApplication}-sans-audience`,
      name: 'Jetons sans l\'audience de l\'application (essais de sécurité)',
      enabled: true,
      publicClient: true,
      standardFlowEnabled: false,
      directAccessGrantsEnabled: true,
      protocol: 'openid-connect',
      fullScopeAllowed: false,
    });
    clients.push({
      clientId: `${nomApplication}-court`,
      name: 'Jetons de 5 s (essais de sécurité)',
      enabled: true,
      publicClient: true,
      standardFlowEnabled: false,
      directAccessGrantsEnabled: true,
      protocol: 'openid-connect',
      fullScopeAllowed: false,
      attributes: { 'access.token.lifespan': '5' },
      protocolMappers: mappeurs.map((m) => ({ ...m })),
    });
  }

  // Sans « full scope allowed » (déprécié par Keycloak 26) : chaque client ne voit dans ses jetons que les
  // rôles du royaume qui lui sont ouverts ici, c'est-à-dire tous ceux du royaume d'essai.
  const ouvertures = clients.map((c) => ({ client: c.clientId, roles: rolesDuRoyaume.map((r) => r.name) }));

  return {
    realm: nomRoyaume,
    displayName: app.label ?? nomApplication,
    enabled: true,
    // HTTP admis depuis les adresses locales seulement (valeur par défaut de Keycloak, rappelée ici).
    sslRequired: 'external',
    registrationAllowed: false,
    loginWithEmailAllowed: false,
    duplicateEmailsAllowed: false,
    resetPasswordAllowed: false,
    bruteForceProtected: true,
    accessTokenLifespan: 300,
    internationalizationEnabled: true,
    supportedLocales: ['fr', 'en'],
    defaultLocale: app.locale?.language === 'en' ? 'en' : 'fr',
    roles: { realm: rolesDuRoyaume },
    clientScopes: portees(revendicationLogin, revendicationRoles),
    defaultDefaultClientScopes: ['basic', 'profile', 'email', 'roles', 'web-origins', 'acr'],
    defaultOptionalClientScopes: ['offline_access'],
    clients,
    scopeMappings: ouvertures,
    users: utilisateurs,
    components: {
      'org.keycloak.userprofile.UserProfileProvider': [{
        providerId: 'declarative-user-profile',
        subComponents: {},
        config: { 'kc.user.profile.config': [JSON.stringify(profilUtilisateur())] },
      }],
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      catalogue: { type: 'string', short: 'c' },
      resolu: { type: 'string' },
      royaume: { type: 'string' },
      origine: { type: 'string', multiple: true },
      'mot-de-passe': { type: 'string' },
      secret: { type: 'string' },
      'essais-securite': { type: 'boolean', default: false },
      sortie: { type: 'string', short: 'o' },
    },
  });

  const resolu = await charger(values, positionals);
  const document = royaume(resolu, {
    royaume: values.royaume,
    origines: values.origine,
    motDePasse: values['mot-de-passe'] ?? process.env.DEFAR_KC_MOT_DE_PASSE,
    secret: values.secret,
    essaisSecurite: values['essais-securite'],
  });
  const texte = `${JSON.stringify(document, null, 2)}\n`;
  if (values.sortie) {
    writeFileSync(values.sortie, texte);
    console.error(`Royaume « ${document.realm} » écrit dans ${values.sortie} : ${document.roles.realm.length} rôle(s), `
      + `${document.clients.length} client(s), ${document.users.length} utilisateur(s).`);
  } else {
    process.stdout.write(texte);
  }
}
