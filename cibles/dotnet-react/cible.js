// Cible dotnet-react (docs/fabrication.md, « Cibles » ; plan dans docs/cibles/seconde-cible.md) : socle .NET 10
// (ASP.NET Core, Npgsql, NodaTime) qui exécute le modèle résolu et sert le contrat d'API au client web générique.
// Une application fabriquée est un petit projet .NET qui dépend du paquet NuGet Defar.Socle (joint dans paquets/)
// et contient le modèle résolu, ses migrations, les îlots C# des parties à implémenter et l'interface web construite.
// Rien n'y est engendré par entité ni par écran : le socle exécute le modèle.
//
//   assembler({ dossierProjet, catalogue, sortie, essai, migrations }) → { dossier, migration, ilots, interfaceWeb }
//   construire({ dossier }) → { artefact }
//   demarrer({ dossier, port, essai, environnement }) → { url, journal, arreter() }
//   verifierIlot({ fichier }) → { ok, sortie }   compile un îlot C# seul contre le socle (atelier)
//
// Le gabarit du projet est dans gabarit/ ; les migrations sont écrites par le socle lui-même (outil
// outils/migrations, qui appelle Defar.Socle.Migrations), pour que le schéma n'ait qu'une définition.
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../../src/projet.js';
import { verifierProjet } from '../../src/validateur.js';
import { resoudreProjet } from '../../src/resolution.js';

const ICI = dirname(fileURLToPath(import.meta.url));
const DEPOT = resolve(ICI, '../..');
const DOSSIER_SOCLE = join(ICI, 'socle', 'Defar.Socle');
const PROJET_SOCLE = join(DOSSIER_SOCLE, 'Defar.Socle.csproj');
const GABARIT = join(ICI, 'gabarit');
const PAQUETS = process.env.DEFAR_DOTNET_PAQUETS ?? join(ICI, 'paquets');
const OUTIL_MIGRATIONS = join(ICI, 'outils', 'migrations');
const VERIFICATION_ILOT = join(ICI, 'outils', 'verification-ilot', 'Defar.Outils.VerificationIlot.csproj');
const CLIENT_WEB = join(DEPOT, 'clients', 'web', 'dist');
const GRAPPE = join(DEPOT, 'cibles', 'spring-react', 'outils', 'postgres-local.sh');
/** Fichier qui décrit, dans le projet assemblé, ce que la fabrication y a mis : construire et démarrer le relisent. */
const FICHE = 'fabrication.json';
const DOSSIER_ILOTS = 'dotnet-react';
/** Ce que l'assemblage ne réécrit pas : sorties de la construction, et l'historique des migrations. */
const GARDES = ['bin', 'obj', 'publication', 'migrations'];
const DELAI_DE_DEMARRAGE = 180_000;
const DELAI_D_ARRET = 20_000;
const ENV_DOTNET = { DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1', DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1' };

const csprojSocle = readFileSync(PROJET_SOCLE, 'utf8');
const VERSION_BASE_SOCLE = /<Version>([^<]+)<\/Version>/.exec(csprojSocle)[1];
/** Paquets dont dépend le socle, avec leur version (consignés dans fabrication.json). */
const DEPENDANCES_SOCLE = Object.fromEntries([...csprojSocle.matchAll(/<PackageReference Include="([^"]+)" Version="([^"]+)"/g)].map((m) => [m[1], m[2]]));

/** Casse Pascal d'un nom à tirets ou à points (`gestion-salles` → `GestionSalles`). */
function pascal(texte) {
  const nom = texte.split(/[^A-Za-z0-9]+/).filter(Boolean).map((m) => m[0].toUpperCase() + m.slice(1)).join('');
  return /^[0-9]/.test(nom) ? `Ilot${nom}` : nom;
}

/** Classe d'un îlot : dernier segment de l'élément, en casse Pascal (`reservations:rules.pasDeChevauchement` → `PasDeChevauchement`). */
export function classeDeLIlot(element) {
  return pascal(element.split(':').at(-1).split('.').at(-1));
}

const CONTRAT_CS = {
  commun: `Une classe C# publique scellée de l'espace de noms Defar.Ilots.<Module> (casse Pascal du module), annotée
[Defar.Socle.Ilots.Ilot("<référence de l'élément>")] — par exemple [Ilot("reservations:rules.pasDeChevauchement")] — avec un
constructeur sans paramètre, et qui implémente l'interface de son usage (espace de noms Defar.Socle.Ilots) ; la classe porte
le nom du fichier demandé. Le contexte (ContexteIlot) donne : Enregistrement (IReadOnlyDictionary<string, object?> : attributs
et relations du modèle ; une relation vers un enregistrement donne ce dictionnaire), Parametres, Donnees (Lire(entité, id),
Chercher(entité, filtre JsonNode, tri, limite), Compter(entité, filtre) ; filtre JSON Logic du sous-ensemble traduisible,
docs/expressions.md ; une entité du module se désigne par son nom, celle d'un autre module par « module:Entite »), Maintenant
(instant ISO), Aujourdhui (date AAAA-MM-JJ dans le fuseau de l'application), Utilisateur et Roles. Les nombres sont des
decimal, les dates et instants des textes ISO. La classe est sans état et sans effet de bord : ni réseau, ni disque, ni
horloge du système ; aucune dépendance autre que le socle. Une classe d'aide sans [Ilot] peut vivre dans un autre fichier du
même dossier. Elle reprend exactement le comportement de l'implémentation de référence (implementations/reference/*.js)
quand elle existe.`,
  validation: 'Implémente IIlotValidation : bool Valider(ContexteIlot contexte). Vrai si l\'enregistrement respecte la règle.',
  condition: 'Implémente IIlotCondition : bool Evaluer(ContexteIlot contexte).',
  computation: 'Implémente IIlotCalcul : object? Calculer(ContexteIlot contexte) — la valeur du type de l\'attribut (decimal pour un nombre), ou null.',
  filter: 'Implémente IIlotFiltre : JsonNode? Filtre(ContexteIlot contexte) — une expression JSON Logic du sous-ensemble traduisible, ou false (ou null) pour ne rien montrer.',
  approver: `Implémente IIlotApprobateur : object? Approbateurs(ContexteIlot contexte) — un ou plusieurs utilisateurs : enregistrement
de l'entité des utilisateurs (le dictionnaire reçu), identifiant de connexion, ou liste de ceux-ci ; null : personne.`,
  reaction: `Implémente IIlotReaction : void Reagir(ContexteIlot contexte). Charge (IReadOnlyDictionary : la charge utile de
l'événement) et Evenement ({ name, version, at, record }). Donnees écrit aussi : Creer(entité, valeurs), Modifier(entité, id,
valeurs), Supprimer(entité, id), Transition(entité, id, transition, valeurs?), au nom du système, validés comme toute écriture,
dans la transaction de la réaction. Une exception fait échouer la réaction : ses écritures sont annulées et l'échec consigné.`,
  api: `Implémente IIlotApi : object? Appeler(ContexteIlot contexte). Entree : le corps de l'appel (dictionnaire). Donnees écrit
comme pour une réaction (Creer, Modifier, Supprimer, Transition). Rend la réponse (dictionnaire, liste ou valeur JSON).`,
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

/** Lance dotnet ; sa sortie n'est montrée qu'en cas d'échec. */
function dotnet(args, options = {}) {
  try {
    return execFileSync('dotnet', args, {
      stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, ...ENV_DOTNET }, ...options,
    });
  } catch (e) {
    const sortie = `${e.stdout ?? ''}${e.stderr ?? ''}`.split('\n').slice(-40).join('\n');
    throw new Error(`dotnet ${args.join(' ')} a échoué :\n${sortie}`);
  }
}

/** Fichiers sources d'un dossier (hors bin/ et obj/), triés. */
function sources(dossier) {
  return readdirSync(dossier, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath ?? f.path, f.name))
    .filter((f) => !/^(bin|obj)$/.test(relative(dossier, f).split(/[\\/]/)[0]))
    .sort();
}

/**
 * Version du socle : celle du projet (`<Version>`), suivie d'une empreinte de ses sources (`0.1.0-local.h…`). Le
 * paquet d'une version ne change jamais : toute modification du socle donne une autre version, que le cache NuGet ne
 * peut pas confondre avec la précédente.
 */
export function versionDuSocle() {
  const empreinte = createHash('sha256');
  for (const fichier of [join(ICI, 'Directory.Build.props'), ...sources(DOSSIER_SOCLE)]) {
    empreinte.update(relative(ICI, fichier)).update('\0').update(readFileSync(fichier)).update('\0');
  }
  return `${VERSION_BASE_SOCLE}-local.h${empreinte.digest('hex').slice(0, 12)}`;
}

/**
 * Le paquet du socle (`dotnet pack`) dans le dépôt NuGet local (`paquets/`, `DEFAR_DOTNET_PAQUETS`), refait s'il a
 * changé ; les paquets locaux plus anciens sont retirés. Rend { version, paquet }.
 */
export function preparerSocle() {
  const version = versionDuSocle();
  const paquet = join(PAQUETS, `Defar.Socle.${version}.nupkg`);
  if (!existsSync(paquet)) {
    mkdirSync(PAQUETS, { recursive: true });
    dotnet(['pack', PROJET_SOCLE, '-c', 'Release', '-o', PAQUETS, `-p:Version=${version}`, '--nologo', '-v', 'quiet']);
    for (const f of readdirSync(PAQUETS)) {
      if (/^Defar\.Socle\..*-local\.h[0-9a-f]+\.s?nupkg$/.test(f) && !f.startsWith(`Defar.Socle.${version}.`)) rmSync(join(PAQUETS, f), { force: true });
    }
  }
  return { version, paquet };
}

/** Outil des migrations du socle (outils/migrations), construit si besoin ; rend le bilan JSON de la dernière ligne. */
function outilMigrations(args) {
  dotnet(['build', join(OUTIL_MIGRATIONS, 'Defar.Outils.Migrations.csproj'), '-c', 'Release', '--nologo', '-v', 'quiet']);
  const sortie = dotnet([join(OUTIL_MIGRATIONS, 'bin', 'Release', 'net10.0', 'Defar.Outils.Migrations.dll'), ...args]);
  return JSON.parse(sortie.trim().split('\n').at(-1));
}

/**
 * Historique des migrations (V<n>__….sql et V<n>.modele.json, le modèle résolu que chacune sert) : la migration
 * initiale, puis une nouvelle à chaque modèle qui change le schéma.
 * @returns {{ fichier: string|null, automatiques: number, aDecider: string[], versions: string[] }}
 */
function ecrireMigrations({ historique, modeleResolu }) {
  mkdirSync(historique, { recursive: true });
  const numeros = readdirSync(historique).map((f) => /^V(\d+)\.modele\.json$/.exec(f)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b);
  const derniere = numeros.at(-1);
  const version = JSON.parse(readFileSync(modeleResolu, 'utf8')).app.version ?? '0.0.0';
  const numero = (derniere ?? 0) + 1;
  const fichier = join(historique, derniere === undefined ? 'V1__initiale.sql' : `V${numero}__version_${version.replace(/[^A-Za-z0-9]+/g, '_')}.sql`);
  if (existsSync(fichier)) throw new Error(`${fichier} existe déjà sans son modèle (V${numero}.modele.json) : historique des migrations incohérent`);
  const bilan = derniere === undefined
    ? outilMigrations(['initiale', modeleResolu, fichier])
    : outilMigrations(['suivante', join(historique, `V${derniere}.modele.json`), modeleResolu, fichier,
      String(versionSystemeDe(historique, derniere))]);
  if (bilan.ecrite) copyFileSync(modeleResolu, join(historique, `V${numero}.modele.json`));
  const versions = readdirSync(historique).filter((f) => /^V\d+__.*\.sql$/.test(f)).sort((a, b) => Number(/^V(\d+)/.exec(a)[1]) - Number(/^V(\d+)/.exec(b)[1]));
  // Les décisions en attente de tout l'historique, pas seulement de la migration écrite à l'instant : une migration
  // d'une fabrication précédente, encore non tranchée, arrêterait de même la production.
  return { fichier: bilan.ecrite ? fichier : null, automatiques: bilan.automatiques, aDecider: decisionsEnAttente(historique), versions };
}

/**
 * Version des tables du système que la migration V<numero> a mises dans la base : ligne d'en-tête
 * « -- Tables du système : version N. » (Defar.Socle.Migrations.Migration.EnteteSysteme), 1 sans elle (migration écrite
 * avant le 7 décembre 2026). Une base créée par un socle plus ancien reçoit ainsi les tables du système qui lui
 * manquent dans la migration suivante, même si le modèle n'a pas changé.
 * @param {string} historique dossier des migrations
 * @param {number} numero
 * @returns {number}
 */
export function versionSystemeDe(historique, numero) {
  const fichier = readdirSync(historique).find((f) => new RegExp(`^V${numero}__.*\\.sql$`).test(f));
  if (!fichier) return 1;
  const m = /^--\s*Tables du système : version (\d+)\.?\s*$/m.exec(readFileSync(join(historique, fichier), 'utf8').normalize('NFC'));
  return m ? Number(m[1]) : 1;
}

/** Marque d'une décision en attente dans une migration (Defar.Socle.Migrations.ExecutantMigrations.MarqueADecider). */
const MARQUE_A_DECIDER = '-- À DÉCIDER :';

/**
 * Décisions encore en attente dans l'historique des migrations : une ligne `<fichier> : <raison>` par marque
 * `-- À DÉCIDER :` restante (l'exécutant du socle refuse d'appliquer une telle migration).
 * @param {string} historique dossier des migrations
 * @returns {string[]}
 */
export function decisionsEnAttente(historique) {
  if (!existsSync(historique)) return [];
  return readdirSync(historique)
    .filter((f) => /^V\d+__.*\.sql$/.test(f))
    .sort((a, b) => Number(/^V(\d+)/.exec(a)[1]) - Number(/^V(\d+)/.exec(b)[1]))
    .flatMap((f) => readFileSync(join(historique, f), 'utf8').normalize('NFC').split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith(MARQUE_A_DECIDER))
      .map((l) => `${f} : ${l.slice(MARQUE_A_DECIDER.length).trim()}`));
}

/** Îlots C# d'un module : `<module>/implementations/dotnet-react/**.cs`. */
function ilotsDuModule(dossierModule) {
  const dossier = join(dossierModule, 'implementations', DOSSIER_ILOTS);
  if (!existsSync(dossier)) return [];
  return readdirSync(dossier, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.cs'))
    .map((f) => join(f.parentPath ?? f.path, f.name))
    .sort();
}

/** Version du SDK .NET (consignée dans fabrication.json). */
function versionDotnet() {
  try {
    return dotnet(['--version']).trim();
  } catch {
    return null;
  }
}

const cible = {
  nom: 'dotnet-react',
  description: '.NET 10 LTS (ASP.NET Core, Npgsql, NodaTime), PostgreSQL 16 : le socle defar exécute le modèle résolu ; interface web générique',
  ilots: { dossier: DOSSIER_ILOTS, extensions: ['cs'] },
  contratIlot: (usage) => `${CONTRAT_CS.commun}\n\n${CONTRAT_CS[usage] ?? ''}`.trim(),
  fichierIlot: ({ element }) => `${classeDeLIlot(element)}.cs`,
  /** Parties que le socle fournit lui-même : rien à écrire. */
  ilotsIntegres: ['business-lifecycle:rules.awaitingDecision'],

  /**
   * Compile un îlot C# seul contre le socle (projet outils/verification-ilot, quelques secondes) : premier contrôle de
   * l'atelier, et commande donnée à l'agent (npm run scenarios -- … --cible dotnet-react --ilot <fichier>). Les classes
   * d'aide du même dossier (fichiers .cs sans [Ilot]) sont compilées avec lui.
   * @param {{ fichier: string }} options
   * @returns {Promise<{ ok: boolean, sortie: string }>}
   */
  async verifierIlot({ fichier: donne }) {
    const fichier = resolve(donne);
    if (!existsSync(fichier)) return { ok: false, sortie: `${donne} n'existe pas` };
    const source = readFileSync(fichier, 'utf8');
    if (!/^\s*namespace\s+Defar\.Ilots(\.[\w.]+)?\s*[;{]/m.test(source)) return { ok: false, sortie: `${donne} : un îlot vit dans l'espace de noms Defar.Ilots.<Module>` };
    if (!/\[\s*(Defar\.Socle\.Ilots\.)?Ilot\s*\(\s*"[^"]+"\s*\)\s*\]/.test(source)) return { ok: false, sortie: `${donne} : la classe porte l'attribut [Ilot("<référence de l'élément>")]` };
    const aides = readdirSync(dirname(fichier))
      .filter((f) => f.endsWith('.cs') && join(dirname(fichier), f) !== fichier)
      .map((f) => join(dirname(fichier), f))
      .filter((f) => !/\[\s*(Defar\.Socle\.Ilots\.)?Ilot\s*\(/.test(readFileSync(f, 'utf8')));
    try {
      execFileSync('dotnet', ['build', VERIFICATION_ILOT, '-c', 'Release', '--nologo', '-v', 'quiet', '-clp:NoSummary;ErrorsOnly',
        `-p:Ilot=${fichier}`, ...(aides.length ? [`-p:Aides=${aides.join('%3B')}`] : [])],
      { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', env: { ...process.env, ...ENV_DOTNET } });
      return { ok: true, sortie: '' };
    } catch (e) {
      const lignes = `${e.stdout ?? ''}${e.stderr ?? ''}`.split('\n').map((l) => l.replace(/\s*\[[^\]]*\.csproj\]\s*$/, '').trim()).filter(Boolean);
      return { ok: false, sortie: [...new Set(lignes)].join('\n') || e.message };
    }
  },

  /**
   * Écrit le projet .NET de l'application dans `sortie` depuis gabarit/ : tout y est réécrit sauf `bin/`, `obj/`,
   * `publication/` et `migrations/` (l'historique).
   * @param {{ dossierProjet: string, catalogue?: string, sortie: string, essai?: boolean, migrations?: string }} options
   *   migrations : dossier de l'historique des migrations (par défaut `<sortie>/migrations`)
   */
  async assembler({ dossierProjet, catalogue, sortie, essai = false, migrations }) {
    if (!sortie) throw new Error('la cible dotnet-react assemble dans un dossier de sortie');
    const projet = await chargerProjet(dossierProjet, { catalogue });
    const { valide } = verifierProjet(projet);
    if (!valide) throw new Error('le projet est invalide : rien à assembler (npm run valider)');
    const resolu = resoudreProjet(projet);
    const app = resolu.modele.app;
    const assemblage = `Defar.Applications.${pascal(app.name)}`;
    const socle = preparerSocle();
    const nomBase = app.name.replace(/[^a-z0-9]+/g, '_');
    const auth = app.auth ?? {};
    const valeurs = {
      nom: app.name,
      libelle: app.label ?? app.name,
      version: app.version ?? '0.0.0',
      versionAssemblage: /^\d+(\.\d+){0,3}(-[0-9A-Za-z.-]+)?$/.test(app.version ?? '') ? app.version : '0.0.0',
      assemblage,
      versionSocle: socle.version,
      schema: 'defar',
      nomBase,
      baseEssai: `defar_dotnet_${nomBase}`,
      essai,
      aDecider: false,
      revendicationLogin: `\`${auth.user?.claim ?? 'preferred_username'}\``,
      revendicationRoles: auth.rolesClaim ? `\`${auth.rolesClaim}\`` : '`roles` (à défaut `realm_access.roles`, Keycloak)',
      rolesApplicatifs: Object.keys(resolu.modele.roles ?? {}).map((r) => `\`${r}\``).join(', ') || 'aucun',
    };

    mkdirSync(sortie, { recursive: true });
    for (const entree of readdirSync(sortie)) {
      if (!GARDES.includes(entree)) rmSync(join(sortie, entree), { recursive: true, force: true });
    }
    const ecrire = (chemin, contenu) => {
      mkdirSync(dirname(join(sortie, chemin)), { recursive: true });
      writeFileSync(join(sortie, chemin), contenu);
    };
    const gabarit = (chemin) => readFileSync(join(GABARIT, chemin), 'utf8');
    ecrire(`${assemblage}.csproj`, rendre(gabarit('Application.csproj'), valeurs));
    for (const fichier of ['Program.cs', 'Directory.Build.props', 'nuget.config', 'appsettings.json', 'Dockerfile', 'compose.yaml']) {
      ecrire(fichier, rendre(gabarit(fichier), valeurs));
    }
    if (essai) ecrire('appsettings.Essai.json', rendre(gabarit('appsettings.Essai.json'), valeurs));
    // Compte restreint de l'application dans la base du compose (ni superutilisateur, ni CREATEDB, ni CREATEROLE).
    const compteBase = join('base', 'initdb', '10-compte-application.sh');
    ecrire(compteBase, gabarit(compteBase));
    chmodSync(join(sortie, compteBase), 0o755);
    ecrire('.gitignore', gabarit('gitignore'));
    ecrire('.dockerignore', 'bin/\nobj/\npublication/\n*.log\n');

    // Le socle, joint en paquet NuGet local : le dossier se construit seul (nuget.config → paquets/).
    mkdirSync(join(sortie, 'paquets'), { recursive: true });
    copyFileSync(socle.paquet, join(sortie, 'paquets', `Defar.Socle.${socle.version}.nupkg`));

    // Modèle résolu et jeu d'essai (seulement si demandé). Le document OpenAPI n'est pas joint : le socle le produit
    // depuis le modèle, pour chaque utilisateur (GET /api/openapi.json).
    const modeleResolu = join(sortie, 'defar', 'modele.json');
    ecrire('defar/modele.json', `${JSON.stringify(resolu.modele, null, 2)}\n`);
    if (essai) ecrire('defar/essai.json', `${JSON.stringify(resolu.essai, null, 2)}\n`);

    // Îlots C# de chaque module (projet et catalogue), un dossier par module.
    const ilots = [];
    for (const [nom, module] of projet.modules) {
      if (!module.dossier) continue;
      for (const source of ilotsDuModule(module.dossier)) {
        const chemin = join('Ilots', pascal(nom), relative(join(module.dossier, 'implementations', DOSSIER_ILOTS), source));
        if (existsSync(join(sortie, chemin))) throw new Error(`deux îlots donnent le même fichier : ${chemin}`);
        mkdirSync(dirname(join(sortie, chemin)), { recursive: true });
        copyFileSync(source, join(sortie, chemin));
        ilots.push(relative(DEPOT, source));
      }
    }

    // Interface web construite (clients/web/dist), servie à la racine par le socle.
    const interfaceWeb = existsSync(join(CLIENT_WEB, 'index.html'));
    if (interfaceWeb) cpSync(CLIENT_WEB, join(sortie, 'wwwroot'), { recursive: true });

    // Migrations : historique (gardé d'un assemblage à l'autre), copié dans migrations/ s'il vit ailleurs.
    const historique = resolve(migrations ?? join(sortie, 'migrations'));
    const migration = ecrireMigrations({ historique, modeleResolu });
    if (historique !== resolve(sortie, 'migrations')) {
      rmSync(join(sortie, 'migrations'), { recursive: true, force: true });
      for (const fichier of migration.versions) ecrire(join('migrations', fichier), readFileSync(join(historique, fichier)));
    }
    if (migration.aDecider.length) ecrire('README.md', rendre(gabarit('README.md'), { ...valeurs, aDecider: true }));
    else ecrire('README.md', rendre(gabarit('README.md'), valeurs));

    const fiche = {
      cible: cible.nom, application: app.name, version: valeurs.version, assemblage, essai, baseEssai: valeurs.baseEssai,
      versions: { socle: socle.version, dotnet: versionDotnet(), cadre: 'net10.0', ...DEPENDANCES_SOCLE },
      ilots, interfaceWeb, migrations: migration.versions, aDecider: migration.aDecider,
    };
    ecrire(FICHE, `${JSON.stringify(fiche, null, 2)}\n`);
    return { dossier: sortie, migration, ilots, interfaceWeb };
  },

  /** Construit l'application (`dotnet publish -c Release -o publication`) : l'artefact est le dossier publié. */
  async construire({ dossier: dossierDonne }) {
    const dossier = dossierDonne && resolve(dossierDonne);
    if (!dossier || !existsSync(join(dossier, FICHE))) throw new Error('rien à construire : assemblez d\'abord l\'application dans un dossier de sortie');
    const fiche = JSON.parse(readFileSync(join(dossier, FICHE), 'utf8'));
    const publication = join(dossier, 'publication');
    rmSync(publication, { recursive: true, force: true });
    dotnet(['publish', join(dossier, `${fiche.assemblage}.csproj`), '-c', 'Release', '-o', publication, '--nologo', '-v', 'quiet']);
    return { artefact: publication };
  },

  /**
   * Démarre l'application publiée et attend `/sante`. À l'essai, la base est celle de DEFAR_PG, à défaut une base de
   * la grappe locale (cibles/spring-react/outils/postgres-local.sh, démarrée et la base créée si besoin), dans le
   * schéma `fabrication` (recréé à chaque démarrage : il ne gêne pas outils/essai.sh, qui a le sien).
   * @param {{ dossier: string, port?: number, essai?: boolean, environnement?: Record<string, string> }} options
   *   port 0 : un port libre ; environnement : variables ajoutées (production : DEFAR_PG, DEFAR_OIDC_ISSUER…)
   */
  async demarrer({ dossier: dossierDonne, port = 0, essai = true, environnement = {} }) {
    const dossier = resolve(dossierDonne);
    const fiche = JSON.parse(readFileSync(join(dossier, FICHE), 'utf8'));
    if (essai && !fiche.essai) throw new Error('cette application a été assemblée sans jeu d\'essai : assemblez-la avec essai: true');
    const publication = join(dossier, 'publication');
    const dll = join(publication, `${fiche.assemblage}.dll`);
    if (!existsSync(dll)) throw new Error(`${dll} n'existe pas : construisez d'abord l'application`);
    const ecoute = port || await portLibre();
    const env = { ...process.env, ...ENV_DOTNET, ...environnement };
    if (essai) {
      env.ASPNETCORE_ENVIRONMENT = 'Essai';
      env.Defar__Schema ??= 'fabrication';
      if (!env.DEFAR_PG) env.DEFAR_PG = baseEssaiLocale(fiche.baseEssai);
    } else {
      env.ASPNETCORE_ENVIRONMENT ??= 'Production';
    }
    const journal = join(dossier, 'application.log');
    const processus = spawn('dotnet', [dll, '--contentRoot', publication, '--urls', `http://127.0.0.1:${ecoute}`], { cwd: publication, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const fichierJournal = createWriteStream(journal);
    const recentes = [];
    for (const flux of [processus.stdout, processus.stderr]) {
      flux.pipe(fichierJournal);
      flux.on('data', (morceau) => {
        recentes.push(...morceau.toString().split('\n').filter(Boolean));
        recentes.splice(0, Math.max(0, recentes.length - 30));
      });
    }
    const url = `http://127.0.0.1:${ecoute}`;
    let fini = false;
    const fin = new Promise((terminer) => processus.on('exit', (code, signal) => { fini = true; terminer({ code, signal }); }));
    const debut = Date.now();
    while (!(await repond(`${url}/sante`))) {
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

/** Base d'essai sur la grappe locale, démarrée et créée si besoin ; rend la chaîne de connexion Npgsql. */
function baseEssaiLocale(base) {
  const bin = process.env.DEFAR_PG_BIN ?? '/usr/lib/postgresql/16/bin';
  const portPg = process.env.DEFAR_PG_PORT ?? '55432';
  const utilisateur = process.env.DEFAR_PG_UTILISATEUR ?? 'defar';
  execFileSync('bash', [GRAPPE, 'demarrer'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const connexion = ['-h', '127.0.0.1', '-p', portPg, '-U', utilisateur];
  const existe = execFileSync(join(bin, 'psql'), [...connexion, '-d', 'postgres', '-tAc', `SELECT 1 FROM pg_database WHERE datname = '${base}'`], { encoding: 'utf8' }).trim();
  if (existe !== '1') execFileSync(join(bin, 'createdb'), [...connexion, '-E', 'UTF8', '--locale=C.UTF-8', '-T', 'template0', base]);
  return `Host=127.0.0.1;Port=${portPg};Username=${utilisateur};Database=${base}`;
}

export default cible;
