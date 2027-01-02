// Cible spring-react (docs/fabrication.md, « Cibles ») : une application fabriquée est un petit projet
// Maven qui dépend du socle Java (cibles/spring-react/socle) et contient le modèle résolu, ses migrations
// Flyway, les îlots Java des parties à implémenter et l'interface web construite. Rien n'y est engendré
// par entité ni par écran : le socle exécute le modèle.
//
//   assembler({ dossierProjet, catalogue, sortie, essai, packaging, migrations, renommages }) → { dossier, migration }
//   construire({ dossier, image }) → { artefact, image? }   image : archive OCI produite par Jib (sans démon Docker)
//   demarrer({ dossier, port, essai, environnement }) → { url, arreter() }
//   verifierIlot({ fichier }) → { ok, sortie }   compile un îlot Java seul contre le socle (atelier)
//
// Le gabarit du projet est dans gabarit/ ; les migrations sont écrites par le socle lui-même
// (defar.socle.migrations.OutilMigrations), pour que le schéma n'ait qu'une définition.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { chargerProjet } from '../../src/projet.js';
import { verifierProjet } from '../../src/validateur.js';
import { resoudreProjet } from '../../src/resolution.js';
import { traceDesRenommages } from '../../src/fabrication/renommages.js';
import { controlerIlot } from '../../src/ilots-admis.js';
import { FORMAT_DECISIONS } from '../../src/mise-a-jour/decisions.js';
import { livraisonArchivee } from '../../src/mise-a-jour/versions.js';
import { ecrireRessourcesDuTransport } from '../../src/ressources.js';
import { royaume } from './outils/royaume-keycloak.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const DEPOT = resolve(ICI, '../..');
const SOCLE = join(ICI, 'socle');
const GABARIT = join(ICI, 'gabarit');
const CLIENT_WEB = join(DEPOT, 'clients', 'web', 'dist');
/** Fichier qui décrit, dans le projet assemblé, ce que la fabrication y a mis : construire et démarrer le relisent. */
const FICHE = 'fabrication.json';
const DOSSIER_ILOTS = 'spring-react';
/** Ce qu'une nouvelle fabrication ne touche pas dans la sortie : l'historique, la construction, et ce qui appartient à l'exploitant. */
const GARDES_A_LA_REFABRICATION = ['migrations', 'target', '.env', 'local'];
/** Fichiers de déploiement rendus depuis le gabarit, tels quels dans la sortie ; ceux de SCRIPTS sont exécutables. */
export const FICHIERS_DE_DEPLOIEMENT = ['Dockerfile', 'compose.yaml', 'integration.env', 'production.env.exemple', 'README.md', 'mandataire/Caddyfile',
  'exploitation/commun.sh', 'exploitation/sauvegarder.sh', 'exploitation/restaurer.sh', 'exploitation/repeter.sh', 'exploitation/etat.sh',
  'exploitation/installer-version.sh', 'exploitation/admettre-autorite.sh', 'exploitation/rejouer.sh'];
/** Ce qu'un serveur reçoit d'une livraison (livraison.js), hors image : ni sources, ni construction, ni essai d'intégration. */
export const FICHIERS_D_INSTALLATION = [...FICHIERS_DE_DEPLOIEMENT.filter((f) => !['Dockerfile', 'integration.env'].includes(f)), 'base/initdb/10-compte-application.sh'];
const SCRIPTS = FICHIERS_DE_DEPLOIEMENT.filter((f) => /^exploitation\/(?!commun)/.test(f));
const OUTIL_MIGRATIONS = 'defar.socle.migrations.OutilMigrations';
const DELAI_DE_DEMARRAGE = 180_000;
const DELAI_D_ARRET = 40_000;
/** Jib (com.google.cloud.tools:jib-maven-plugin) : image OCI écrite en archive, sans démon Docker. */
const VERSION_JIB = '3.5.2';
/** Image de base par défaut de l'image OCI (Docker Hub) ; réglable à la fabrication (imageBase, --image-base). */
export const IMAGE_BASE_PAR_DEFAUT = 'eclipse-temurin:21-jre';
/** Keycloak de l'essai d'intégration du compose.yaml (image officielle, aussi publiée sur quay.io). */
const IMAGE_KEYCLOAK = 'docker.io/keycloak/keycloak:26.8.2';
/** Ports de l'essai d'intégration : application et Keycloak publiés sur l'hôte (compose.yaml, integration.env). */
const PORT_INTEGRATION = 8080;
const PORT_KEYCLOAK_INTEGRATION = 8180;

const pomParent = readFileSync(join(ICI, 'pom.xml'), 'utf8');
const VERSION_SOCLE = /<artifactId>defar-spring-react<\/artifactId>\s*<version>([^<]+)<\/version>/.exec(pomParent)[1];
const VERSION_SPRING_BOOT = /<artifactId>spring-boot-starter-parent<\/artifactId>\s*<version>([^<]+)<\/version>/.exec(pomParent)[1];

const CONTRAT_JAVA = {
  commun: `Une classe Java publique du paquetage defar.ilots.<module> (sous-paquetage libre), annotée
@defar.socle.ilots.Ilot("<référence de l'élément>") — par exemple @Ilot("reservations:rules.pasDeChevauchement") — et qui
implémente l'interface du socle de son usage ; la classe porte le nom du fichier demandé. Le contexte reçu donne : donnees (lire(entité, id), chercher(entité, filtre
JSON Logic écrit en Map/List Java, tri, limite), compter(entité, filtre) ; les entités du module se désignent par leur nom,
celles d'un autre module par « module:Entite »), maintenant (instant ISO), aujourdhui (date AAAA-MM-JJ dans le fuseau de
l'application), utilisateur (enregistrement de l'utilisateur connecté, ou null) et roles (ses rôles de module). Un
enregistrement est une Map dont les clés sont les attributs et les relations du modèle (une relation vers un enregistrement
donne cet enregistrement) ; les nombres sont des BigDecimal, les dates et instants des textes ISO. La classe est sans état et
sans effet de bord : pas de réseau, de disque ni d'horloge du système ; aucune dépendance autre que le socle, ni hasard, ni réflexion,
ni écriture au journal : un fichier qui en emploie est refusé (docs/code-specifique.md). Elle reprend
exactement le comportement de l'implémentation de référence (implementations/reference/*.js) quand elle existe.`,
  validation: 'Implémente IlotValidation : boolean valider(ContexteIlot contexte) — contexte.enregistrement(), contexte.params(). Vrai si l\'enregistrement respecte la règle.',
  condition: 'Implémente IlotCondition : boolean estVraie(ContexteIlot contexte).',
  computation: 'Implémente IlotCalcul : Object calculer(ContexteIlot contexte) — la valeur du type de l\'attribut (BigDecimal pour un nombre), ou null.',
  approver: 'Implémente IlotApprobateur : Object designer(ContexteIlot contexte) — un enregistrement de l\'entité des utilisateurs (ou son identifiant), un identifiant de connexion, une liste de ces valeurs, ou null.',
  filter: 'Implémente IlotFiltre : Object filtrer(ContexteIlot contexte) — une expression JSON Logic (Map/List) du sous-ensemble traduisible en requête (docs/expressions.md), ou false pour ne rien montrer.',
  reaction: 'Implémente IlotReaction : void reagir(ContexteReaction contexte) — contexte.charge(), contexte.evenement(), et contexte.donnees() qui écrit aussi : creer, modifier, supprimer, transition. Une exception annule la réaction seule.',
  api: 'Implémente IlotApi : Object executer(ContexteApi contexte) — contexte.entree() est le corps de l\'appel ; écrit comme une réaction ; rend la réponse (Map JSON).',
};

/** Rend un gabarit : {{cle}} est remplacé, {{#cle}}…{{/cle}} gardé si la valeur est vraie, {{^cle}}…{{/cle}} si elle est fausse. */
export function rendre(texte, valeurs) {
  const sections = texte.replace(/\{\{([#^])(\w+)\}\}\n?([\s\S]*?)\{\{\/\2\}\}\n?/g,
    (_, signe, cle, corps) => ((signe === '#') === Boolean(valeurs[cle]) ? corps : ''));
  return sections.replace(/\{\{(\w+)\}\}/g, (_, cle) => {
    if (!(cle in valeurs)) throw new Error(`gabarit : valeur manquante « ${cle} »`);
    return String(valeurs[cle]);
  });
}

/**
 * Lance Maven ; sa sortie n'est montrée qu'en cas d'échec. DEFAR_MAVEN_HORS_LIGNE=oui : rien n'est téléchargé, le dépôt
 * local et l'image de base de Jib ont été remplis d'avance (deploiement/studio-web/Dockerfile.fabrique). « enLigne » : le greffon refuse l'option « -o » même
 * quand il trouve tout dans le dépôt local.
 */
function maven(demandes, { enLigne = false } = {}) {
  const args = process.env.DEFAR_MAVEN_HORS_LIGNE === 'oui' && !enLigne && !demandes.includes('-o') ? ['-o', ...demandes] : demandes;
  try {
    execFileSync('mvn', args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    const sortie = `${e.stdout ?? ''}${e.stderr ?? ''}`.split('\n').filter((l) => !/^Picked up /.test(l)).slice(-40).join('\n');
    throw new Error(`mvn ${args.join(' ')} a échoué :\n${sortie}`);
  }
}

/** Date de la dernière modification d'un fichier ou de l'un des fichiers d'un dossier. */
function derniereModification(chemin) {
  const etat = statSync(chemin);
  if (!etat.isDirectory()) return etat.mtimeMs;
  return readdirSync(chemin, { withFileTypes: true })
    .reduce((plus, entree) => Math.max(plus, derniereModification(join(chemin, entree.name))), etat.mtimeMs);
}

/**
 * Le socle doit être dans le dépôt Maven local pour qu'un projet assemblé se construise : il y est installé
 * (avec le pom parent) s'il a changé depuis. Rend le chemin de classes de l'outil des migrations.
 */
export function preparerSocle() {
  const depotMaven = process.env.DEFAR_MAVEN_DEPOT ?? join(homedir(), '.m2', 'repository');
  const jar = join(depotMaven, 'defar', 'defar-socle', VERSION_SOCLE, `defar-socle-${VERSION_SOCLE}.jar`);
  const sources = Math.max(derniereModification(join(ICI, 'pom.xml')), derniereModification(join(SOCLE, 'pom.xml')), derniereModification(join(SOCLE, 'src', 'main')));
  if (!existsSync(jar) || statSync(jar).mtimeMs < sources) {
    maven(['-q', '-f', join(ICI, 'pom.xml'), '-pl', 'socle', '-am', 'install', '-DskipTests']);
  }
  const fichierDuChemin = join(SOCLE, 'target', 'chemin-des-classes.txt');
  if (!existsSync(fichierDuChemin) || statSync(fichierDuChemin).mtimeMs < derniereModification(join(SOCLE, 'pom.xml'))) {
    maven(['-q', '-f', join(SOCLE, 'pom.xml'), 'dependency:build-classpath', '-Dmdep.includeScope=runtime', `-Dmdep.outputFile=${fichierDuChemin}`]);
  }
  return `${jar}${delimiter}${readFileSync(fichierDuChemin, 'utf8').trim()}`;
}

/**
 * Installe le socle dans le dépôt Maven local sous une version publiée, qui ne change plus (livraison.js : version et commit),
 * au lieu de la version de développement « -SNAPSHOT », dont le contenu change d'une construction à l'autre.
 */
export function publierSocle(version) {
  if (/-SNAPSHOT$/.test(version)) throw new Error(`${version} n'est pas une version publiée`);
  const depotMaven = process.env.DEFAR_MAVEN_DEPOT ?? join(homedir(), '.m2', 'repository');
  // « -modifie » : des fichiers non enregistrés dans Git, donc un contenu qui peut changer sous la même version (profil essai).
  if (!version.endsWith('-modifie') && existsSync(join(depotMaven, 'defar', 'defar-socle', version, `defar-socle-${version}.jar`))) return;
  const copie = mkdtempSync(join(tmpdir(), 'defar-socle-'));
  try {
    // Même disposition que le dépôt : le socle y prend la police des documents par un chemin relatif.
    const racine = join(copie, 'cibles', 'spring-react');
    cpSync(join(DEPOT, 'src', 'pdf', 'polices'), join(copie, 'src', 'pdf', 'polices'), { recursive: true });
    cpSync(join(SOCLE, 'src', 'main'), join(racine, 'socle', 'src', 'main'), { recursive: true });
    for (const pom of ['pom.xml', 'socle/pom.xml']) {
      const texte = readFileSync(join(ICI, pom), 'utf8').replace(`<version>${VERSION_SOCLE}</version>`, `<version>${version}</version>`)
        .replace(/\s*<module>applications\/[^<]+<\/module>/g, '');
      writeFileSync(join(racine, pom), texte);
    }
    maven(['-q', '-f', join(racine, 'pom.xml'), 'install', '-DskipTests']);
  } finally {
    rmSync(copie, { recursive: true, force: true });
  }
}

/**
 * Listes des composants tiers d'une application assemblée, au format CycloneDX : bibliothèques Java de l'image, et
 * bibliothèques de l'interface web. L'image de base (système, JRE) n'y est pas : elle a la sienne.
 * @returns {Record<string, string>} nom de fichier → contenu
 */
export function listerComposants({ dossier, client }) {
  const sortie = join(dossier, 'target', 'composants');
  maven(['-q', '-f', join(dossier, 'pom.xml'), 'org.cyclonedx:cyclonedx-maven-plugin:makeBom', '-DoutputFormat=json', `-DoutputDirectory=${sortie}`, '-DoutputName=serveur'], { enLigne: true });
  return {
    'composants-serveur.cdx.json': readFileSync(join(sortie, 'serveur.json'), 'utf8'),
    'composants-client.cdx.json': `${JSON.stringify(composantsDuVerrou(JSON.parse(readFileSync(join(client, 'package-lock.json'), 'utf8'))), null, 2)}\n`,
  };
}

/** Composants CycloneDX d'un package-lock.json, outils de développement exclus. « npm sbom --omit=dev » n'est pas employé : il oublie React. */
export function composantsDuVerrou({ name: nom, version, packages }) {
  const components = Object.entries(packages).filter(([chemin, p]) => chemin && !p.dev && !p.devOptional && !p.link).map(([chemin, p]) => {
    const complet = chemin.slice(chemin.lastIndexOf('node_modules/') + 'node_modules/'.length);
    const [, espace, court] = /^(?:(@[^/]+)\/)?(.+)$/.exec(complet);
    const purl = `pkg:npm/${espace ? `${encodeURIComponent(espace)}/` : ''}${court}@${p.version}`;
    const [algorithme, base64] = (p.integrity ?? '').split(' ')[0].split('-');
    return {
      type: 'library', 'bom-ref': `${purl}#${chemin}`, ...(espace ? { group: espace } : {}), name: court, version: p.version, purl,
      ...(algorithme === 'sha512' ? { hashes: [{ alg: 'SHA-512', content: Buffer.from(base64, 'base64').toString('hex') }] } : {}),
      ...(p.license ? { licenses: [/ (?:OR|AND|WITH) /.test(p.license) ? { expression: p.license } : { license: { name: p.license } }] } : {}),
    };
  });
  return { bomFormat: 'CycloneDX', specVersion: '1.5', version: 1, metadata: { component: { type: 'application', name: nom, version } }, components };
}

function outilMigrations(chemin, args) {
  const sortie = execFileSync('java', ['-cp', chemin, OUTIL_MIGRATIONS, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(sortie.trim().split('\n').at(-1));
}

/**
 * Version des tables du système qu'une migration a menées dans la base : l'en-tête « Tables du système :
 * version n. » qu'écrit le socle ; 1 sans en-tête (migration écrite avant l'annuaire persistant).
 */
export function versionSystemeDe(sql) {
  const lue = /^-- Tables du système : version (\d+)\.$/m.exec(sql);
  return lue ? Number(lue[1]) : 1;
}

/**
 * Décisions « À DÉCIDER » encore en attente dans tout l'historique (une ligne « <fichier> : <raison> » chacune) :
 * une migration d'une fabrication précédente, non tranchée, reste à trancher même si celle-ci n'en écrit pas.
 * La marque est reconnue quelle que soit la forme Unicode et avec tous les blancs de \s (espace insécable avant le deux-points) :
 * même expression que le callback Flyway du socle (DecisionsEnAttente), qui refuse d'appliquer ce que ceci signale.
 */
export function decisionsEnAttente(historique) {
  if (!existsSync(historique)) return [];
  return readdirSync(historique).filter((f) => /^V\d+__.*\.sql$/.test(f))
    .sort((a, b) => Number(/^V(\d+)/.exec(a)[1]) - Number(/^V(\d+)/.exec(b)[1]))
    .flatMap((f) => [...readFileSync(join(historique, f), 'utf8').normalize('NFC').matchAll(/^\s*--\s*À\s+DÉCIDER\s*:(.*)$/gm)]
      .map((m) => `${f} : ${m[1].trim().replace(/\.$/, '')}`));
}

/** Ce que renomme une ligne de trace. Un même renommage peut revenir (le nom a été repris) : les lignes se comptent. */
const cleDeRenommage = (r) => JSON.stringify([r.genre, r.module, r.entite ?? r.enumeration ?? null, r.circuit ?? null, r.ancien, r.nouveau]);

/**
 * Lignes de la trace des renommages que l'historique n'a pas encore consommées. Chaque migration écrite garde la
 * trace connue à ce moment (V<n>.renommages.json) : son modèle (V<n>.modele.json) porte déjà ces renommages, qui ne
 * doivent plus jamais être rejoués sur lui, même quand un nom revient plusieurs versions plus tard.
 * @returns {{ format: string, renommages: object[] }}
 */
export function renommagesNonConsommes(historique, trace) {
  // Chaque trace gardée est entière : la plus fournie dit combien de fois chaque renommage a été consommé.
  const consommees = new Map();
  if (existsSync(historique)) {
    for (const f of readdirSync(historique).filter((n) => /^V\d+\.renommages\.json$/.test(n))) {
      const comptes = new Map();
      for (const r of JSON.parse(readFileSync(join(historique, f), 'utf8')).renommages ?? []) comptes.set(cleDeRenommage(r), (comptes.get(cleDeRenommage(r)) ?? 0) + 1);
      for (const [cle, n] of comptes) consommees.set(cle, Math.max(n, consommees.get(cle) ?? 0));
    }
  }
  return {
    ...trace,
    renommages: (trace?.renommages ?? []).filter((r) => {
      const reste = consommees.get(cleDeRenommage(r)) ?? 0;
      if (reste > 0) consommees.set(cleDeRenommage(r), reste - 1);
      return reste === 0;
    }),
  };
}

const empreinte = (octets) => createHash('sha256').update(octets).digest('hex');

/**
 * Retire de l'historique la migration de la version préparée quand le modèle ou les décisions ont changé depuis : elle est
 * réécrite, au lieu d'être suivie d'une autre qui partirait d'un état que personne n'a servi. Une migration complétée à
 * la main n'est jamais effacée. V<n>.livraison.json garde de quoi le savoir : l'empreinte du SQL écrit et les décisions.
 */
function retirerLaMigrationAReprendre({ historique, livraison, modele, numeros, sqlDe }) {
  const [precedente, derniere] = numeros.slice(-2);
  const temoin = join(historique, `V${derniere}.livraison.json`);
  if (livraison?.statut !== 'prepared' || derniere === undefined || !existsSync(temoin)) return;
  const servi = (n) => JSON.parse(readFileSync(join(historique, `V${n}.modele.json`), 'utf8'));
  const ecrite = servi(derniere);
  if (ecrite.app.version !== modele.app.version || servi(precedente).app.version !== livraison.depuis) return;
  const garde = JSON.parse(readFileSync(temoin, 'utf8'));
  if (isDeepStrictEqual(ecrite, modele) && isDeepStrictEqual(garde.decisions, livraison.decisions)) return;
  const sql = join(historique, sqlDe(derniere));
  if (empreinte(readFileSync(sql)) !== garde.sql) {
    throw new Error(`${sql} a été complétée à la main, et le modèle ou les décisions de la version ${modele.app.version} ont changé depuis : `
      + 'mettez ce fichier de côté, refabriquez, puis reportez-y ce qui reste nécessaire');
  }
  for (const f of readdirSync(historique).filter((n) => n.startsWith(`V${derniere}.`) || n.startsWith(`V${derniere}__`))) rmSync(join(historique, f));
  numeros.pop();
}

/**
 * Historique des migrations (V<n>__….sql et V<n>.modele.json, le modèle résolu que chacune sert) : la
 * migration initiale, puis une nouvelle à chaque modèle qui change le schéma, ou quand le socle a ajouté
 * des tables du système depuis la dernière migration (version lue dans son en-tête). La trace des
 * renommages du projet (src/fabrication/renommages.js) est passée au socle, sans les lignes déjà consommées par
 * une migration précédente : une entité ou un attribut renommé dans le studio devient un ALTER … RENAME. Chaque
 * migration écrite garde la trace entière connue à ce moment (V<n>.renommages.json), désormais consommée.
 * Les décisions de la mise à jour préparée (releases/<version>/update.json) y sont traduites, si c'est elle qu'on livre
 * depuis la version que sert l'historique ; tant qu'elle n'est pas en service, sa migration se refait comme elle.
 * @returns {{ fichier: string|null, automatiques: number, aDecider: string[], renommages: string[], aSavoir: string[], versions: string[] }}
 */
function ecrireMigrations({ livraison, historique, modeleResolu, chemin, trace }) {
  mkdirSync(historique, { recursive: true });
  const numeros = readdirSync(historique).map((f) => /^V(\d+)\.modele\.json$/.exec(f)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b);
  const modele = JSON.parse(readFileSync(modeleResolu, 'utf8'));
  const { version } = modele.app;
  const versionsSql = () => readdirSync(historique).filter((f) => /^V\d+__.*\.sql$/.test(f)).sort((a, b) => Number(/^V(\d+)/.exec(a)[1]) - Number(/^V(\d+)/.exec(b)[1]));
  const sqlDe = (n) => versionsSql().find((f) => f.startsWith(`V${n}__`));
  retirerLaMigrationAReprendre({ historique, livraison, modele, numeros, sqlDe });
  const derniere = numeros.at(-1);
  const numero = (derniere ?? 0) + 1;
  const fichier = join(historique, derniere === undefined ? `V1__initiale.sql` : `V${numero}__version_${version.replace(/[^A-Za-z0-9]+/g, '_')}.sql`);
  let bilan;
  let suitLaLivraison = false;
  const aRejouer = renommagesNonConsommes(historique, trace);
  if (derniere === undefined) {
    bilan = outilMigrations(chemin, ['initiale', modeleResolu, fichier]);
  } else {
    const derniereSql = sqlDe(derniere);
    const systeme = derniereSql ? versionSystemeDe(readFileSync(join(historique, derniereSql), 'utf8')) : 1;
    const args = ['suivante', join(historique, `V${derniere}.modele.json`), modeleResolu, fichier, String(systeme)];
    suitLaLivraison = livraison?.depuis === JSON.parse(readFileSync(args[1], 'utf8')).app.version;
    const echanges = mkdtempSync(join(tmpdir(), 'defar-migration-'));
    try {
      if (aRejouer.renommages.length) {
        writeFileSync(join(echanges, 'renommages.json'), `${JSON.stringify(aRejouer, null, 2)}\n`);
        args.push('--renommages', join(echanges, 'renommages.json'));
      }
      const reponses = suitLaLivraison ? [...livraison.decisions, ...livraison.enAttente] : [];
      if (reponses.length) {
        writeFileSync(join(echanges, 'update.json'), `${JSON.stringify({ format: FORMAT_DECISIONS, decisions: reponses }, null, 2)}\n`);
        args.push('--decisions', join(echanges, 'update.json'));
      }
      bilan = outilMigrations(chemin, args);
    } finally {
      rmSync(echanges, { recursive: true, force: true });
    }
  }
  if (bilan.ecrite) {
    copyFileSync(modeleResolu, join(historique, `V${numero}.modele.json`));
    // Trace connue quand cette migration est écrite : son modèle porte ces renommages, ils sont consommés.
    if (trace?.renommages?.length) writeFileSync(join(historique, `V${numero}.renommages.json`), `${JSON.stringify(trace, null, 2)}\n`);
    if (suitLaLivraison) writeFileSync(join(historique, `V${numero}.livraison.json`), `${JSON.stringify({ sql: empreinte(readFileSync(fichier)), decisions: livraison.decisions }, null, 2)}\n`);
  }
  return {
    fichier: bilan.ecrite ? fichier : null, automatiques: bilan.automatiques, aDecider: decisionsEnAttente(historique),
    renommages: bilan.renommages ?? [], aSavoir: bilan.aSavoir ?? [], versions: versionsSql(),
  };
}

/** Îlots Java d'un module : chaque fichier est rangé selon son paquetage. */
function ilotsDuModule(dossierModule) {
  const dossier = join(dossierModule, 'implementations', DOSSIER_ILOTS);
  if (!existsSync(dossier)) return [];
  return readdirSync(dossier, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.java'))
    .map((f) => {
      const source = join(f.parentPath ?? f.path, f.name);
      const paquetage = /^\s*package\s+([\w.]+)\s*;/m.exec(readFileSync(source, 'utf8'))?.[1];
      if (!paquetage?.startsWith('defar.ilots')) throw new Error(`${source} : un îlot vit dans le paquetage defar.ilots (ou un sous-paquetage)`);
      controlerIlot(source, readFileSync(source, 'utf8'));
      return { source, cible: join(...paquetage.split('.'), f.name) };
    });
}

/**
 * Nom de la classe d'un îlot : le dernier segment du chemin de l'élément, en casse « Pascal »
 * (rules.pasDeChevauchement → PasDeChevauchement, subscriptions.liberer-salles-agent-parti →
 * LibererSallesAgentParti). Java exige qu'une classe publique porte le nom de son fichier.
 */
export function classeDeLIlot(element) {
  const dernier = element.split(':').at(-1).split('.').at(-1);
  const mots = dernier.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const nom = mots.map((m) => m[0].toUpperCase() + m.slice(1)).join('');
  return /^[0-9]/.test(nom) ? `Ilot${nom}` : nom;
}

function nomJava(texte) {
  return texte.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/**
 * Valeurs des gabarits (gabarit/) pour un modèle résolu : noms Maven, paquetage, base, image OCI, essai
 * d'intégration du compose.yaml. Sans effet de bord (ni Maven ni Java) : les tests la rendent directement.
 * @param {{ modele: object }} resolu
 * @param {{ essai?: boolean, packaging?: 'jar'|'war' }} [options]
 */
export function valeursDuGabarit(resolu, { essai = false, packaging, versionSocle = VERSION_SOCLE } = {}) {
  const app = resolu.modele.app;
  const options = app.target?.options ?? {};
  const conditionnement = packaging ?? options.packaging ?? 'jar';
  if (!['jar', 'war'].includes(conditionnement)) throw new Error(`conditionnement inconnu : ${conditionnement} (jar ou war)`);
  const paquetage = options.basePackage ?? `defar.applications.${nomJava(app.name)}`;
  const nomBase = app.name.replace(/[^a-z0-9]+/g, '_');
  const auth = app.auth ?? {};
  return {
    nom: app.name,
    libelle: app.label ?? app.name,
    version: app.version ?? '0.0.0',
    groupId: options.groupId ?? paquetage,
    artifactId: app.name,
    packaging: conditionnement,
    war: conditionnement === 'war',
    essai,
    paquetage,
    cheminPaquetage: paquetage.replaceAll('.', '/'),
    versionSocle,
    // Même calcul que le bon de livraison (modele.empreinte, src/fabrication/chaine.js) : l'application en service dit quel
    // bon la décrit.
    empreinteModele: createHash('sha256').update(JSON.stringify(resolu.modele)).digest('hex'),
    versionSpringBoot: VERSION_SPRING_BOOT,
    nomBase,
    baseEssai: `defar_${nomBase}`,
    revendicationLogin: `\`${auth.user?.claim ?? 'preferred_username'}\``,
    revendicationRoles: auth.rolesClaim ? `\`${auth.rolesClaim}\`` : '`roles` (à défaut `realm_access.roles`, Keycloak)',
    rolesApplicatifs: Object.keys(resolu.modele.roles ?? {}).map((r) => `\`${r}\``).join(', ') || 'aucun',
    versionJib: VERSION_JIB,
    imageBase: IMAGE_BASE_PAR_DEFAUT,
    // Préfixe « localhost/ » : un nom sans registre n'est pas retrouvé après « docker load » d'une archive OCI dans le magasin
    // containerd (celui de Docker 29), et serait cherché sur Docker Hub.
    imageNom: `localhost/${app.name}:${app.version ?? '0.0.0'}`,
    imageKeycloak: IMAGE_KEYCLOAK,
    // Accolades doubles d'un format Go (docker inspect), que le moteur de gabarits prendrait pour les siennes.
    ouvre: '{{',
    ferme: '}}',
    portIntegration: PORT_INTEGRATION,
    portKeycloakIntegration: PORT_KEYCLOAK_INTEGRATION,
    issuerIntegration: `http://localhost:${PORT_KEYCLOAK_INTEGRATION}/realms/${app.name}`,
  };
}

/**
 * Royaume Keycloak de l'essai d'intégration du compose.yaml (keycloak/<application>.json, importé au démarrage
 * de Keycloak) : celui de outils/royaume-keycloak.mjs, l'interface web servie sur http://localhost:<port>.
 */
export function royaumeDIntegration(resolu) {
  return royaume({ modele: resolu.modele, essai: resolu.essai ?? {} }, { origines: [`http://localhost:${PORT_INTEGRATION}`] });
}

const cible = {
  nom: 'spring-react',
  versionSocle: VERSION_SOCLE,
  description: 'Spring Boot 4.2, Java 21, PostgreSQL 16 : le socle defar exécute le modèle résolu ; interface web générique',
  ilots: { dossier: DOSSIER_ILOTS, extensions: ['java'] },
  contratIlot: (usage) => `${CONTRAT_JAVA.commun}\n\n${CONTRAT_JAVA[usage] ?? ''}`.trim(),
  /** Parties que le socle fournit lui-même (MoteurDeProcessus.EN_ATTENTE_DE_DECISION) : rien à écrire. */
  ilotsIntegres: ['business-lifecycle:rules.awaitingDecision'],
  /**
   * Capacités du modèle résolu defar-modele/2 que le socle exécute (docs/conception-primitives.md, étape 6) :
   * minuteurs (Minuteurs), appels sortants (Appels, Expediteur), transitions système. La configuration des services
   * se lit dans l'environnement (DEFAR_SERVICE__…) ; en mode essai, une adresse y fait refuser le démarrage.
   * Paramètres applicatifs (docs/conception-parametres.md, étape 3) : valeurs en base (defar_parametre), lues
   * une fois par transaction, routes /api/settings.
   * Organisation (docs/conception-cloisonnement.md, étape 3) : rôles réservés à une structure filtrés à chaque
   * requête (descendants en base par WITH RECURSIVE), écriture de l'organisation gardée.
   * Cloisonnement des données (étape 5) : portée de chaque rôle en condition SQL (WITH RECURSIVE) pour les listes et
   * les agrégats, ensemble calculé une fois par requête pour un enregistrement, canaux de la décision 9.
   * Documents d'un enregistrement (docs/conception-documents.md, étape 5) : gabarits PDF à champs remplis par PDFBox
   * dans la police par défaut embarquée (DejaVu Sans), à la demande (GET …/{id}/_documents/{nom}) ou figés par
   * l'action produce (defar_fichier, tables du système version 7), code de vérification, spécimens rendus seulement.
   * Reprise de données (docs/conception-reprise.md, étape 3) : CSV seul en V1 (commons-csv, section 0.8 ; ni xlsx
   * ni Apache POI), contrôle à blanc puis application tout ou rien du plan confirmé sous verrou consultatif
   * (import-busy), lots journalisés (defar_reprise, defar_reprise_ligne, auteur déclaré des circuits dans
   * defar_approbation, tables du système version 9), fenêtre fixée par DEFAR_REPRISE_DE_DONNEES_JUSQUA et son motif
   * par DEFAR_REPRISE_DE_DONNEES_MOTIF.
   * Personnes écartées des approbateurs d'un circuit (docs/conception-exclusion-approbateurs.md) : à l'ouverture, à
   * l'escalade et à chaque décision.
   * Remplacement d'un approbateur absent (docs/conception-remplacements.md) : defar_remplacement, tables du système
   * version 14.
   * Journal des modifications (docs/conception-journal-probant.md) : defar_modification, tables du système version 15.
   * Actions en phrases (docs/conception-actions-metier.md, étape 2) : avec l'acte ou après coup, acte rejoué sur
   * conflit, échecs rejouables (exploitation/rejouer.sh), tables du système version 16.
   */
  capacites: ['actions/1', 'changes/1', 'dataScope/1', 'delegation/1', 'documentRows/1', 'documents/1', 'excludedApprovers/1', 'exports/1', 'expressions/2', 'formerCircuits/1', 'import/1', 'maxItems/1', 'organization/1', 'sequences/1', 'services/1', 'settings/1', 'stepDurations/1', 'systemTransitions/1', 'timers/1'],
  /**
   * Historique des actes du cycle de vie (docs/conception-documents.md, étape 2 du chantier 18) : defar_historique
   * (tables du système version 6) écrite dans la transaction de l'acte, GET …/{id}/_history et history de
   * POST /api/essai/observer ; les constats history des scénarios sont rejoués au rang 3.
   */
  historique: true,
  /**
   * Les notifications au canal email partent aussi par courriel (docs/conception-courriels.md) : file defar_courriel,
   * SMTP réglé par DEFAR_COURRIEL_…, GET /api/essai/courriels à l'essai ; les constats emailed sont rejoués au rang 3.
   */
  courriels: true,
  voiesDeConfiguration: ['environnement'],
  /** Le fichier d'un îlot porte le nom de sa classe publique. */
  fichierIlot: ({ element }) => `${classeDeLIlot(element)}.java`,

  /**
   * Compile un îlot Java seul contre le socle (javac, en quelques secondes) : c'est le premier contrôle
   * de l'atelier, et la commande donnée à l'agent (npm run scenarios -- … --cible spring-react --ilot <fichier>),
   * avant l'assemblage, la construction Maven et le démarrage de l'application.
   * @param {{ fichier: string }} options
   * @returns {Promise<{ ok: boolean, sortie: string }>}
   */
  async verifierIlot({ fichier }) {
    if (!existsSync(fichier)) return { ok: false, sortie: `${fichier} n'existe pas` };
    const source = readFileSync(fichier, 'utf8');
    if (!/^\s*package\s+defar\.ilots(\.[\w.]+)?\s*;/m.test(source)) return { ok: false, sortie: `${fichier} : un îlot vit dans le paquetage defar.ilots (ou un sous-paquetage)` };
    try {
      controlerIlot(fichier, source);
    } catch (e) {
      return { ok: false, sortie: e.message };
    }
    const chemin = preparerSocle();
    const classes = mkdtempSync(join(tmpdir(), 'defar-ilot-'));
    try {
      execFileSync('javac', ['-proc:none', '-encoding', 'UTF-8', '--release', '21', '-cp', chemin, '-d', classes, fichier], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
      return { ok: true, sortie: '' };
    } catch (e) {
      return { ok: false, sortie: `${e.stdout ?? ''}${e.stderr ?? ''}`.split('\n').filter((l) => !/^Picked up /.test(l)).join('\n').trim() || e.message };
    } finally {
      rmSync(classes, { recursive: true, force: true });
    }
  },

  /**
   * Écrit le projet Maven de l'application dans `sortie` : tout y est réécrit sauf `migrations/`
   * (l'historique), `target/`, et ce qui appartient à l'exploitant (`.env`, `local/`).
   * @param {{ dossierProjet: string, catalogue?: string, sortie: string, essai?: boolean, packaging?: 'jar'|'war', migrations?: string, renommages?: string, versionSocle?: string }} options
   *   migrations : dossier de l'historique des migrations (par défaut `<sortie>/migrations`) ;
   *   versionSocle : version publiée du socle (publierSocle), pour une livraison ; par défaut, celle de développement ;
   *   renommages : fichier de trace des renommages (defar-renommages/1) à ajouter à celle du projet (propositions acceptées)
   *   resolu : { modele, essai, ressources } à livrer à la place du projet, une version archivée (essaiDeMiseAJour) ; les
   *   parties à implémenter restent celles du projet
   */
  async assembler({ dossierProjet, catalogue, sortie, essai = false, packaging, migrations, renommages, versionSocle, resolu: donne = null }) {
    if (!sortie) throw new Error('la cible spring-react assemble dans un dossier de sortie');
    const projet = await chargerProjet(dossierProjet, { catalogue });
    const { valide } = verifierProjet(projet);
    if (!valide) throw new Error('le projet est invalide : rien à assembler (npm run valider)');
    const resolu = donne ?? resoudreProjet(projet);
    const valeurs = valeursDuGabarit(resolu, { essai, packaging, versionSocle });
    const { paquetage, packaging: conditionnement } = valeurs;
    const app = resolu.modele.app;

    mkdirSync(sortie, { recursive: true });
    for (const entree of readdirSync(sortie)) {
      if (!GARDES_A_LA_REFABRICATION.includes(entree)) rmSync(join(sortie, entree), { recursive: true, force: true });
    }
    const ecrire = (chemin, contenu) => {
      mkdirSync(dirname(join(sortie, chemin)), { recursive: true });
      writeFileSync(join(sortie, chemin), contenu);
    };
    const gabarit = (chemin) => readFileSync(join(GABARIT, chemin), 'utf8');
    ecrire('pom.xml', rendre(gabarit('pom.xml'), valeurs));
    ecrire(join('src', 'main', 'java', ...paquetage.split('.'), 'Application.java'), rendre(gabarit('src/main/java/Application.java'), valeurs));
    ecrire('src/main/resources/application.properties', rendre(gabarit('src/main/resources/application.properties'), valeurs));
    if (essai) ecrire('src/main/resources/application-essai.properties', rendre(gabarit('src/main/resources/application-essai.properties'), valeurs));
    for (const fichier of FICHIERS_DE_DEPLOIEMENT) ecrire(fichier, rendre(gabarit(fichier), valeurs));
    for (const script of SCRIPTS) chmodSync(join(sortie, script), 0o755);
    // Ce que l'exploitant y range (certificats, sites du mandataire, sauvegardes) : jamais réécrit.
    for (const dossier of ['certificats', 'sites']) mkdirSync(join(sortie, 'local', dossier), { recursive: true });
    // Compte de l'application dans la base du compose (ni superutilisateur ni créateur de rôles), créé à l'initialisation.
    const compteBase = join('base', 'initdb', '10-compte-application.sh');
    ecrire(compteBase, gabarit(compteBase));
    chmodSync(join(sortie, compteBase), 0o755);
    ecrire('.gitignore', gabarit('gitignore'));
    ecrire('.dockerignore', gabarit('dockerignore'));
    // Dossier des fichiers déposés, créé vide dans l'image OCI (Jib, extraDirectories) pour qu'un volume y
    // hérite de droits d'écriture pour l'utilisateur non privilégié.
    if (conditionnement === 'jar') mkdirSync(join(sortie, 'src', 'main', 'jib', 'fichiers'), { recursive: true });
    // Royaume Keycloak de l'essai d'intégration du compose.yaml (profil « integration ») : rôles, clients et
    // un utilisateur par persona du jeu d'essai, l'application servie sur http://localhost:<port>.
    ecrire(join('keycloak', `${app.name}.json`), `${JSON.stringify(royaumeDIntegration(resolu), null, 2)}\n`);

    // Modèle résolu et jeu d'essai (seulement si demandé). Le document OpenAPI n'est pas joint : le socle
    // le produit depuis le modèle, pour chaque utilisateur (GET /api/openapi.json).
    // Livré par une mise à jour préparée, le modèle porte aussi les circuits que ses demandes en cours suivent encore.
    const livraison = donne ? null : livraisonArchivee(dossierProjet, resolu.modele);
    const modeleResolu = join(sortie, 'src', 'main', 'resources', 'defar', 'modele.json');
    ecrire(relative(sortie, modeleResolu), `${JSON.stringify(livraison?.modele ?? resolu.modele, null, 2)}\n`);
    // Ce que la répétition de cette mise à jour doit compter (exploitation/repeter.sh) ; absent d'une première version.
    const feuille = join('src', 'main', 'resources', 'defar', 'repetition.json');
    if (livraison) ecrire(feuille, `${JSON.stringify(livraison.feuille, null, 2)}\n`);
    else rmSync(join(sortie, feuille), { force: true });
    if (essai) ecrire('src/main/resources/defar/essai.json', `${JSON.stringify(resolu.essai, null, 2)}\n`);
    // Ressources du modèle (gabarits, logos, polices ; fichiers d'essai seulement avec le jeu d'essai), sous
    // <empreinte>.<extension> : le socle les vérifie au démarrage (docs/modele-resolu.md, « Ressources »).
    const ressources = ecrireRessourcesDuTransport(join(sortie, 'src', 'main', 'resources', 'defar', 'ressources'), resolu.ressources ?? new Map(), { avecEssai: essai });

    // Îlots Java de chaque module (projet et catalogue), rangés selon leur paquetage.
    const ilots = [];
    for (const module of projet.modules.values()) {
      if (!module.dossier) continue;
      for (const { source, cible: chemin } of ilotsDuModule(module.dossier)) {
        const destination = join(sortie, 'src', 'main', 'java', chemin);
        if (existsSync(destination)) throw new Error(`deux îlots donnent le même fichier : ${chemin}`);
        mkdirSync(dirname(destination), { recursive: true });
        copyFileSync(source, destination);
        ilots.push(relative(DEPOT, source));
      }
    }

    // Interface web construite, servie à la racine.
    const interfaceWeb = existsSync(join(CLIENT_WEB, 'index.html'));
    if (interfaceWeb) cpSync(CLIENT_WEB, join(sortie, 'src', 'main', 'resources', 'static'), { recursive: true });

    // Migrations : historique, puis copie dans les ressources.
    const chemin = preparerSocle();
    const historique = resolve(migrations ?? join(sortie, 'migrations'));
    const migration = ecrireMigrations({ livraison, historique, modeleResolu, chemin, trace: donne ? { renommages: [] } : traceDesRenommages(dossierProjet, renommages, { catalogue, modele: resolu.modele }) });
    for (const fichier of migration.versions) {
      ecrire(join('src', 'main', 'resources', 'db', 'migration', fichier), readFileSync(join(historique, fichier)));
    }

    const fiche = {
      cible: cible.nom, application: app.name, version: valeurs.version, artifactId: valeurs.artifactId, packaging: conditionnement,
      socle: valeurs.versionSocle, springBoot: VERSION_SPRING_BOOT, essai, baseEssai: valeurs.baseEssai, ilots, interfaceWeb, ressources: ressources.length,
      image: conditionnement === 'jar' ? { nom: valeurs.imageNom, base: valeurs.imageBase } : null,
      migrations: migration.versions, aDecider: migration.aDecider, renommages: migration.renommages, aSavoir: migration.aSavoir,
    };
    ecrire(FICHE, `${JSON.stringify(fiche, null, 2)}\n`);
    return { dossier: sortie, migration, ilots, interfaceWeb };
  },

  /**
   * Construit l'artefact (jar exécutable, ou WAR) par Maven ; avec `image`, aussi l'image OCI de
   * l'application en archive (`target/<application>-image.tar`, Jib `buildTar` : ni démon Docker ni
   * registre de destination, mais l'image de base est lue dans son registre, ou dans une archive `tar://…`).
   * @param {{ dossier: string, image?: boolean | { base?: string, nom?: string } }} options
   * @returns {Promise<{ artefact: string, image?: string, imageNom?: string, imageBase?: string }>}
   */
  async construire({ dossier: dossierDonne, image = false, horsLigne = false }) {
    const dossier = dossierDonne && resolve(dossierDonne);
    if (!dossier || !existsSync(join(dossier, FICHE))) throw new Error('rien à construire : assemblez d\'abord l\'application dans un dossier de sortie');
    const fiche = JSON.parse(readFileSync(join(dossier, FICHE), 'utf8'));
    if (image && fiche.packaging !== 'jar') {
      throw new Error('image OCI : conditionnement jar seulement (un war se dépose dans un Tomcat existant ; son Dockerfile reste fourni)');
    }
    preparerSocle();
    const buts = ['package'];
    const reglages = [];
    if (image) {
      // Nom complet : le préfixe « jib » ferait chercher le plugin dans tous les groupes, et cacherait un téléchargement échoué.
      buts.push('com.google.cloud.tools:jib-maven-plugin:buildTar');
      if (image.base) reglages.push(`-Ddefar.image.base=${image.base}`);
      if (image.nom) reglages.push(`-Ddefar.image.nom=${image.nom}`);
    }
    maven(['-q', ...(horsLigne ? ['-o'] : []), '-f', join(dossier, 'pom.xml'), ...buts, '-DskipTests', ...reglages]);
    const artefact = join(dossier, 'target', `${fiche.artifactId}.${fiche.packaging}`);
    if (!image) return { artefact };
    const archive = join(dossier, 'target', `${fiche.artifactId}-image.tar`);
    if (!existsSync(archive)) throw new Error(`Jib n'a pas écrit ${archive}`);
    return { artefact, image: archive, imageNom: image.nom ?? fiche.image.nom, imageBase: image.base ?? fiche.image.base };
  },

  /**
   * Version en service et nouvelle version, en mode essai sur une même base (scénarios de mise à jour, contrat dans
   * src/fabrication/cibles.js). La base passe de l'une à l'autre par les migrations de la nouvelle version, telles
   * qu'elles seront livrées.
   */
  async essaiDeMiseAJour({ dossierProjet, catalogue, sortie, depart }) {
    const [ancien, nouveau] = ['depart', 'arrivee'].map((nom) => resolve(sortie, nom));
    for (const dossier of [ancien, nouveau]) rmSync(dossier, { recursive: true, force: true });
    const avant = await cible.assembler({ dossierProjet, catalogue, sortie: ancien, essai: true, resolu: depart });
    // Traces déjà consommées par la version en service : seuls les renommages faits depuis sont à rejouer.
    writeFileSync(join(ancien, 'migrations', 'V1.renommages.json'), `${JSON.stringify({ renommages: depart.renommages })}\n`);
    cpSync(join(ancien, 'migrations'), join(nouveau, 'migrations'), { recursive: true });
    const { migration } = await cible.assembler({ dossierProjet, catalogue, sortie: nouveau, essai: true });
    if (migration.aDecider.length) throw new Error(`la migration attend encore une décision : ${migration.aDecider.join(' ; ')}`);
    for (const dossier of [ancien, nouveau]) await cible.construire({ dossier });
    const { baseEssai } = JSON.parse(readFileSync(join(nouveau, FICHE), 'utf8'));
    const base = `${baseEssai}_mise_a_jour`;
    const adresse = baseEssaiLocale(base);
    const aJouer = migration.versions.filter((f) => !avant.migration.versions.includes(f)).map((f) => join(nouveau, 'migrations', f));
    const lancer = (dossier, environnement) => cible.demarrer({ dossier, essai: true, environnement: { ...environnement, DEFAR_ESSAI_JDBC_URL: adresse } });
    return {
      avant: () => {
        psqlLocal(base, ['-c', 'DROP SCHEMA public CASCADE; CREATE SCHEMA public']);
        return lancer(ancien, {});
      },
      apres: (instant) => {
        for (const fichier of aJouer) psqlLocal(base, ['-1', '-f', fichier]);
        return lancer(nouveau, { DEFAR_ESSAI_REPRENDRE: instant });
      },
    };
  },

  /**
   * Démarre l'application construite et attend qu'elle réponde. À l'essai, la base est celle de
   * DEFAR_ESSAI_JDBC_URL, à défaut une base de la grappe locale (créée si besoin, voir outils/postgres-local.sh).
   * @param {{ dossier: string, port?: number, essai?: boolean, environnement?: Record<string, string>, configuration?: { environnement?: Record<string, string> } }} options
   *   port 0 : un port libre ; environnement : variables ajoutées (production : DEFAR_BASE_URL, DEFAR_OIDC_ISSUER…) ;
   *   configuration : contrat des cibles (src/fabrication/cibles.js), la voie « environnement » s'ajoute aux variables
   */
  async demarrer({ dossier: dossierDonne, port = 0, essai = true, environnement = {}, configuration = {} }) {
    const dossier = resolve(dossierDonne);
    const fiche = JSON.parse(readFileSync(join(dossier, FICHE), 'utf8'));
    if (essai && !fiche.essai) throw new Error('cette application a été assemblée sans jeu d\'essai : assemblez-la avec essai: true');
    const artefact = join(dossier, 'target', `${fiche.artifactId}.${fiche.packaging}`);
    if (!existsSync(artefact)) throw new Error(`${artefact} n'existe pas : construisez d'abord l'application`);
    const ecoute = port || await portLibre();
    const env = { ...process.env, ...environnement, ...(configuration.environnement ?? {}) };
    if (essai && !env.DEFAR_ESSAI_JDBC_URL) env.DEFAR_ESSAI_JDBC_URL = baseEssaiLocale(fiche.baseEssai);
    const args = ['-jar', artefact, `--server.port=${ecoute}`, ...(essai ? ['--spring.profiles.active=essai'] : [])];
    mkdirSync(join(dossier, 'target'), { recursive: true });
    const journal = join(dossier, 'target', 'application.log');
    const processus = spawn('java', args, { cwd: dossier, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const fichierJournal = createWriteStream(journal);
    const recentes = [];
    for (const flux of [processus.stdout, processus.stderr]) {
      flux.pipe(fichierJournal);
      flux.on('data', (morceau) => {
        recentes.push(...morceau.toString().split('\n').filter((l) => l && !/^Picked up /.test(l)));
        recentes.splice(0, Math.max(0, recentes.length - 30));
      });
    }
    const url = `http://127.0.0.1:${ecoute}`;
    let fini = false;
    const fin = new Promise((terminer) => processus.on('exit', (code, signal) => { fini = true; terminer({ code, signal }); }));
    const debut = Date.now();
    while (!(await repond(`${url}/api/meta/public`))) {
      if (fini) throw new Error(`l'application s'est arrêtée au démarrage (journal : ${journal}) :\n${recentes.join('\n')}`);
      if (Date.now() - debut > DELAI_DE_DEMARRAGE) {
        processus.kill('SIGKILL');
        throw new Error(`l'application ne répond pas après ${DELAI_DE_DEMARRAGE / 1000} s (journal : ${journal})`);
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return {
      url,
      journal,
      arreter: async () => {
        if (fini) return;
        processus.kill('SIGTERM');
        const minuteur = setTimeout(() => processus.kill('SIGKILL'), DELAI_D_ARRET);
        await fin;
        clearTimeout(minuteur);
      },
    };
  },
};

async function repond(adresse) {
  try {
    const reponse = await fetch(adresse, { signal: AbortSignal.timeout(2000) });
    return reponse.ok;
  } catch {
    return false;
  }
}

function portLibre() {
  return new Promise((rendre, refuser) => {
    const serveur = createServer();
    serveur.unref();
    serveur.on('error', refuser);
    serveur.listen(0, '127.0.0.1', () => {
      const { port } = serveur.address();
      serveur.close(() => rendre(port));
    });
  });
}

function grappeLocale() {
  const portPg = process.env.DEFAR_PG_PORT ?? '55432';
  const utilisateur = process.env.DEFAR_PG_UTILISATEUR ?? 'defar';
  return { bin: process.env.DEFAR_PG_BIN ?? '/usr/lib/postgresql/16/bin', portPg, utilisateur, connexion: ['-h', '127.0.0.1', '-p', portPg, '-U', utilisateur] };
}

/** Commande psql sur une base de la grappe locale ; la première erreur l'arrête. */
function psqlLocal(base, args) {
  const { bin, connexion } = grappeLocale();
  try {
    execFileSync(join(bin, 'psql'), [...connexion, '-d', base, '-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args], { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' });
  } catch (e) {
    throw new Error(`la base d'essai n'a pas pu être mise à jour : ${String(e.stderr ?? e.message).trim()}`, { cause: e });
  }
}

/** Base d'essai sur la grappe locale (outils/postgres-local.sh), créée si elle n'existe pas. */
function baseEssaiLocale(base) {
  const { bin, portPg, utilisateur, connexion } = grappeLocale();
  const existe = execFileSync(join(bin, 'psql'), [...connexion, '-d', 'postgres', '-tAc', `SELECT 1 FROM pg_database WHERE datname = '${base}'`], { encoding: 'utf8' }).trim();
  if (existe !== '1') execFileSync(join(bin, 'createdb'), [...connexion, '-E', 'UTF8', '--locale=C.UTF-8', '-T', 'template0', base]);
  return `jdbc:postgresql://127.0.0.1:${portPg}/${base}?user=${utilisateur}`;
}

export default cible;
