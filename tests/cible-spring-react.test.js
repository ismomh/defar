// Contrat de la cible spring-react vu de l'atelier : nom du fichier d'un îlot Java ; conditionnement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import cible, { classeDeLIlot, FICHIERS_DE_DEPLOIEMENT, rendre, royaumeDIntegration, valeursDuGabarit } from '../cibles/spring-react/cible.js';

test("le fichier d'un îlot Java porte le nom de sa classe publique", () => {
  const attendus = {
    'reservations:rules.pasDeChevauchement': 'PasDeChevauchement',
    'reservations:subscriptions.liberer-salles-agent-parti': 'LibererSallesAgentParti',
    'achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin': 'JoursOuvresAvantBesoin',
    'achats:api.solder-demande': 'SolderDemande',
    'budget:subscriptions.engager-budget': 'EngagerBudget',
    'rh-socle:rules.managerOf': 'ManagerOf',
    'conges:entities.SoldeConge.attributes.joursPris': 'JoursPris',
  };
  for (const [element, classe] of Object.entries(attendus)) {
    assert.equal(classeDeLIlot(element), classe, element);
    assert.equal(cible.fichierIlot({ element, usage: 'computation' }), `${classe}.java`);
  }
  assert.match(classeDeLIlot('m:rules.2fois'), /^[A-Za-z]/, 'un nom de classe ne commence pas par un chiffre');
});

test('une partie fournie par le socle de la cible n\'est pas à écrire : ni l\'atelier ni le bon ne la réclament', async () => {
  const { fichiersDeLIlot } = await import('../src/fabrication/cibles.js');
  const { chargerProjet } = await import('../src/projet.js');
  const projet = await chargerProjet(new URL('../examples/conges', import.meta.url).pathname, { catalogue: new URL('../examples/catalogue', import.meta.url).pathname });
  assert.deepEqual(fichiersDeLIlot(projet, 'business-lifecycle:rules.awaitingDecision', cible), { integree: true, fichiers: [] });
  assert.equal(fichiersDeLIlot(projet, 'conges:rules.soldeSuffisant', cible).integree, false);
});

// Conditionnement (docs/cibles/spring-react.md, « Déployer ») : gabarits de l'image OCI (Jib) et du compose,
// rendus sans Maven ni Java, et vérification d'une archive d'image par outils/inspecter-image.mjs.
const GABARIT = new URL('../cibles/spring-react/gabarit/', import.meta.url);
const lireGabarit = (chemin) => readFileSync(new URL(chemin, GABARIT), 'utf8');

async function resoudreGestionSalles() {
  const { chargerProjet } = await import('../src/projet.js');
  const { resoudreProjet } = await import('../src/resolution.js');
  const projet = await chargerProjet(new URL('../examples/gestion-salles', import.meta.url).pathname, { catalogue: new URL('../examples/catalogue', import.meta.url).pathname });
  return resoudreProjet(projet);
}

test('le pom d\'un jar porte Jib (image OCI sans démon Docker) ; celui d\'un war ne le porte pas', async () => {
  const resolu = await resoudreGestionSalles();
  const jar = rendre(lireGabarit('pom.xml'), valeursDuGabarit(resolu));
  assert.match(jar, /<artifactId>jib-maven-plugin<\/artifactId>\s*<version>\d+\.\d+\.\d+<\/version>/);
  assert.match(jar, /<mainClass>org\.exemple\.salles\.Application<\/mainClass>/, 'classe de lancement du paquetage de l\'application');
  assert.match(jar, /<user>10001:0<\/user>/);
  assert.match(jar, /<defar\.image\.base>eclipse-temurin:21-jre<\/defar\.image\.base>/);
  assert.match(jar, /<defar\.image\.nom>localhost\/gestion-salles:0\.1\.0<\/defar\.image\.nom>/);
  assert.match(jar, /<tar>\$\{project\.build\.directory\}\/gestion-salles-image\.tar<\/tar>/);
  assert.doesNotMatch(jar, /<!--(?:(?!-->)[\s\S])*--(?!>)(?:(?!-->)[\s\S])*-->/, 'pas de « -- » dans un commentaire XML');
  const war = rendre(lireGabarit('pom.xml'), valeursDuGabarit(resolu, { packaging: 'war' }));
  assert.doesNotMatch(war, /jib/);
});

test('compose.yaml, integration.env et le royaume d\'intégration se répondent', async () => {
  const resolu = await resoudreGestionSalles();
  const valeurs = valeursDuGabarit(resolu);
  const compose = rendre(lireGabarit('compose.yaml'), valeurs);
  assert.doesNotMatch(compose, /\{\{|\t/, 'gabarit entièrement rendu, sans tabulation (YAML)');
  for (const service of ['base', 'application', 'keycloak']) assert.match(compose, new RegExp(`^  ${service}:$`, 'm'));
  assert.match(compose, /image: \$\{DEFAR_IMAGE:-localhost\/gestion-salles:0\.1\.0\}/);
  assert.match(compose, /profiles: \[integration\]/);
  assert.match(compose, /--hostname=http:\/\/localhost:\$\{DEFAR_KEYCLOAK_PORT:-8180\}/);
  assert.match(compose, /\/actuator\/health\/readiness/);
  assert.doesNotMatch(compose.replaceAll('${', ''), /\$(?!\$)/, 'aucun « $ » isolé : compose l\'interpréterait');
  // Audience toujours exigée (par défaut le nom de l'application) ; la base n'est pas servie par un superutilisateur.
  assert.match(compose, /DEFAR_OIDC_AUDIENCES: \$\{DEFAR_OIDC_AUDIENCES:-gestion-salles\}/);
  assert.doesNotMatch(compose, /POSTGRES_USER/, 'le compte de l\'application n\'est pas le superutilisateur créé par l\'image');
  assert.match(compose, /POSTGRES_PASSWORD: \$\{DEFAR_BASE_MOT_DE_PASSE_ADMIN:\?/);
  assert.match(compose, /- \.\/base\/initdb:\/docker-entrypoint-initdb\.d:ro/);
  const script = lireGabarit('base/initdb/10-compte-application.sh');
  assert.match(script, /NOSUPERUSER NOCREATEDB NOCREATEROLE/);
  assert.match(script, /ALTER SCHEMA public OWNER TO :"compte"/);

  const env = Object.fromEntries(rendre(lireGabarit('integration.env'), valeurs).split('\n')
    .filter((l) => l && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  assert.equal(env.DEFAR_OIDC_ISSUER, `http://localhost:${env.DEFAR_KEYCLOAK_PORT}/realms/gestion-salles`);
  assert.equal(env.DEFAR_OIDC_JWK_SET_URI, 'http://keycloak:8080/realms/gestion-salles/protocol/openid-connect/certs');
  assert.ok(env.DEFAR_BASE_MOT_DE_PASSE_ADMIN && env.DEFAR_BASE_MOT_DE_PASSE_ADMIN !== env.DEFAR_BASE_MOT_DE_PASSE);
  const royaume = royaumeDIntegration(resolu);
  assert.equal(royaume.realm, 'gestion-salles');
  const web = royaume.clients.find((c) => c.clientId === env.DEFAR_OIDC_CLIENT_ID);
  assert.ok(web?.publicClient, 'client public de l\'interface web');
  assert.deepEqual(web.redirectUris, [`http://localhost:${env.DEFAR_PORT_PUBLIC}/oidc/retour`]);
  assert.deepEqual(web.webOrigins, [`http://localhost:${env.DEFAR_PORT_PUBLIC}`]);
  assert.ok(royaume.users.length > 0, 'un utilisateur par persona');
  // Le nom (revendication « name ») sert de libellé aux autres utilisateurs : modifiable par l'administrateur seulement.
  const profil = JSON.parse(royaume.components['org.keycloak.userprofile.UserProfileProvider'][0].config['kc.user.profile.config'][0]);
  for (const nom of ['firstName', 'lastName']) {
    assert.deepEqual(profil.attributes.find((a) => a.name === nom).permissions.edit, ['admin'], nom);
  }
});

test('installation : gabarits d\'exploitation rendus, scripts lisibles par bash, variables de production.env.exemple connues du compose', async () => {
  const valeurs = valeursDuGabarit(await resoudreGestionSalles());
  const rendus = Object.fromEntries(FICHIERS_DE_DEPLOIEMENT.map((f) => [f, rendre(lireGabarit(f), valeurs)]));
  for (const [fichier, texte] of Object.entries(rendus)) {
    assert.doesNotMatch(texte.replace(/--format '[^']*'/g, ''), /\{\{/, `${fichier} : gabarit entièrement rendu`);
    if (fichier.endsWith('.sh')) execFileSync('bash', ['-n'], { input: texte });
  }
  assert.match(rendus['exploitation/sauvegarder.sh'], /--format '\{\{\.Config\.Image\}\}'/, 'format de docker inspect rendu tel quel');
  // Ce qui tourne se compare au bon de livraison : même calcul de l'empreinte du modèle (src/fabrication/chaine.js).
  const proprietes = rendre(lireGabarit('src/main/resources/application.properties'), valeurs);
  assert.match(proprietes, new RegExp(`^info\\.modele\\.empreinte=${createHash('sha256').update(JSON.stringify((await resoudreGestionSalles()).modele)).digest('hex')}$`, 'm'));
  const compose = rendus['compose.yaml'];
  const exemple = rendus['production.env.exemple'];
  for (const [, variable] of exemple.matchAll(/^#?(DEFAR_\w+)=/gm)) assert.ok(compose.includes(`\${${variable}`), `${variable} : lue par compose.yaml`);
  // Toute variable que compose exige est demandée par l'exemple.
  for (const [, variable] of compose.matchAll(/\$\{(DEFAR_\w+):\?/g)) assert.match(exemple, new RegExp(`^${variable}=$`, 'm'));
  assert.match(exemple, /^COMPOSE_PROFILES=https$/m);
  // L'application croit les en-têtes du mandataire : elle n'est publiée que sur l'hôte lui-même.
  assert.match(compose, /"\$\{DEFAR_ADRESSE_ECOUTE:-127\.0\.0\.1\}:\$\{DEFAR_PORT_PUBLIC:-8080\}:8080"/);
  assert.doesNotMatch(compose, /^ {4}build:/m, 'une image absente est une erreur, jamais une construction');
});

/** Archive tar minimale (ustar) : [{ nom, donnees?, dossier?, mode?, uid?, gid? }]. */
function tar(entrees) {
  const blocs = [];
  for (const { nom, donnees = Buffer.alloc(0), dossier = false, mode = dossier ? 0o755 : 0o644, uid = 0, gid = 0 } of entrees) {
    const entete = Buffer.alloc(512);
    entete.write(nom, 0, 100);
    entete.write(`${mode.toString(8).padStart(7, '0')}\0`, 100);
    entete.write(`${uid.toString(8).padStart(7, '0')}\0`, 108);
    entete.write(`${gid.toString(8).padStart(7, '0')}\0`, 116);
    entete.write(`${donnees.length.toString(8).padStart(11, '0')}\0`, 124);
    entete.write('00000000000\0', 136);
    entete.write(dossier ? '5' : '0', 156);
    entete.write('ustar\x0000', 257);
    entete.fill(' ', 148, 156);
    let somme = 0;
    for (const octet of entete) somme += octet;
    entete.write(`${somme.toString(8).padStart(6, '0')}\0 `, 148);
    blocs.push(entete, donnees, Buffer.alloc((512 - (donnees.length % 512)) % 512));
  }
  return Buffer.concat([...blocs, Buffer.alloc(1024)]);
}

function imageOci({ utilisateur = '10001:0', fichiers = true } = {}) {
  const blob = (contenu) => ({ digest: `sha256:${createHash('sha256').update(contenu).digest('hex')}`, contenu });
  const couche = blob(gzipSync(tar([
    { nom: 'app/', dossier: true },
    { nom: 'app/jib-classpath-file', donnees: Buffer.from('/app/resources:/app/classes:/app/libs/defar-socle.jar\n') },
    { nom: 'app/resources/defar/modele.json', donnees: Buffer.from('{}') },
    { nom: 'app/resources/db/migration/V1__initiale.sql', donnees: Buffer.from('') },
    { nom: 'app/classes/org/exemple/Application.class', donnees: Buffer.from('') },
    { nom: 'app/libs/defar-socle.jar', donnees: Buffer.from('') },
    ...(fichiers ? [{ nom: 'fichiers/', dossier: true, mode: 0o770 }] : []),
  ])));
  const config = blob(Buffer.from(JSON.stringify({
    os: 'linux', architecture: 'amd64', created: '1970-01-01T00:00:00Z',
    config: {
      User: utilisateur, WorkingDir: '/app',
      Entrypoint: ['java', '-XX:MaxRAMPercentage=75', '-cp', '@/app/jib-classpath-file', 'org.exemple.Application'],
      ExposedPorts: { '8080/tcp': {}, '8081/tcp': {} }, Volumes: { '/fichiers': {} },
      Env: ['DEFAR_PORT=8080', 'DEFAR_GESTION_PORT=8081', 'DEFAR_FICHIERS_DOSSIER=/fichiers'],
    },
  })));
  const manifeste = blob(Buffer.from(JSON.stringify({
    schemaVersion: 2, mediaType: 'application/vnd.oci.image.manifest.v1+json',
    config: { mediaType: 'application/vnd.oci.image.config.v1+json', digest: config.digest, size: config.contenu.length },
    layers: [{ mediaType: 'application/vnd.oci.image.layer.v1.tar+gzip', digest: couche.digest, size: couche.contenu.length }],
  })));
  const index = { schemaVersion: 2, manifests: [{ mediaType: 'application/vnd.oci.image.manifest.v1+json', digest: manifeste.digest, size: manifeste.contenu.length, annotations: { 'org.opencontainers.image.ref.name': 'essai:1' } }] };
  const fichier = join(mkdtempSync(join(tmpdir(), 'defar-image-')), 'image.tar');
  writeFileSync(fichier, tar([
    ...[couche, config, manifeste].map((b) => ({ nom: `blobs/${b.digest.replace(':', '/')}`, donnees: b.contenu })),
    { nom: 'oci-layout', donnees: Buffer.from('{"imageLayoutVersion":"1.0.0"}') },
    { nom: 'index.json', donnees: Buffer.from(JSON.stringify(index)) },
  ]));
  return fichier;
}

test('inspecter-image : une image conforme passe, un utilisateur root ou un /fichiers absent est signalé', async () => {
  const { lireImage, verifierImage } = await import('../cibles/spring-react/outils/inspecter-image.mjs');
  const conforme = lireImage(imageOci());
  assert.equal(conforme.nom, 'essai:1');
  assert.deepEqual(verifierImage(conforme), []);
  assert.deepEqual(verifierImage(lireImage(imageOci({ utilisateur: '0:0' }))), ['utilisateur : root (uid 0)']);
  assert.deepEqual(verifierImage(lireImage(imageOci({ utilisateur: '10001:10001' }))), ['/fichiers (0:0, 770) non inscriptible par 10001:10001']);
  assert.deepEqual(verifierImage(lireImage(imageOci({ fichiers: false }))), ['dossier /fichiers absent de l\'image (un volume serait créé root, non inscriptible)']);
});

test('livraison : version publiée du socle, refus de livrer en production, identité d\'une image', async () => {
  const { versionPubliee, refusDeLivrer, identiteDeLImage } = await import('../cibles/spring-react/livraison.js');
  const source = { commit: 'a1b2c3d4e5f6a7b8c9d0', modifie: false };
  assert.equal(versionPubliee('0.1.0-SNAPSHOT', source), '0.1.0-a1b2c3d4e5f6');
  assert.equal(versionPubliee('0.1.0', { ...source, modifie: true }), '0.1.0-a1b2c3d4e5f6-modifie');
  const bon = { verdict: 'conforme avec réserves', cible: { nom: 'spring-react' }, modele: { empreinte: 'e' } };
  const livrable = { source, bon, empreinteModele: 'e', aDecider: [], interfaceWeb: true };
  assert.deepEqual(refusDeLivrer(livrable), []);
  const cas = [
    [{ source: { commit: null, modifie: true } }, /Git/], [{ source: { ...source, modifie: true } }, /modifiés/], [{ interfaceWeb: false }, /interface web/],
    [{ aDecider: ['x'] }, /À DÉCIDER/], [{ bon: null }, /pas de bon/], [{ bon: { ...bon, verdict: 'non conforme' } }, /non conforme/],
    [{ bon: { ...bon, verdict: 'incomplet' } }, /incomplet/], [{ bon: { ...bon, cible: { nom: 'reference' } } }, /cible/], [{ empreinteModele: 'autre' }, /autre modèle/],
  ];
  for (const [ecart, attendu] of cas) {
    const refus = refusDeLivrer({ ...livrable, ...ecart });
    assert.equal(refus.length, 1, String(attendu));
    assert.match(refus[0], attendu);
  }
  // Tout ce que l'interface web embarque est listé, React compris.
  const { composantsDuVerrou } = await import('../cibles/spring-react/cible.js');
  const client = new URL('../clients/web/', import.meta.url);
  const listes = composantsDuVerrou(JSON.parse(readFileSync(new URL('package-lock.json', client), 'utf8'))).components.map((c) => (c.group ? `${c.group}/${c.name}` : c.name));
  const { dependencies, devDependencies } = JSON.parse(readFileSync(new URL('package.json', client), 'utf8'));
  assert.deepEqual(Object.keys(dependencies).filter((d) => !listes.includes(d)), []);
  assert.deepEqual(Object.keys(devDependencies).filter((d) => listes.includes(d)), []);
  const identite = identiteDeLImage(imageOci());
  assert.match(identite.digest, /^sha256:[0-9a-f]{64}$/);
  assert.notEqual(identite.digest, identite.configuration);
});
