// Cible dotnet-react (docs/fabrication.md, « Cibles » ; plan dans docs/cibles/seconde-cible.md) : socle .NET 10
// (ASP.NET Core, Npgsql, NodaTime) qui exécute le modèle résolu et sert le contrat d'API au client web générique.
//
//   assembler({ dossierProjet, catalogue, sortie, essai }) → { dossier, ilots }
//   construire({ dossier }) → { artefact }
//   demarrer({ dossier, port, essai, environnement }) → { url, journal, arreter() }
//
// Version de l'étape 2 : minimale mais réelle. Le projet assemblé référence le projet du socle
// (socle/Defar.Socle/Defar.Socle.csproj) au lieu d'un paquet NuGet ; ni gabarit complet (Dockerfile, compose),
// ni migrations, ni interface web, ni OIDC : c'est l'étape 4. Rien n'y est engendré par entité ni par écran.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../../src/projet.js';
import { verifierProjet } from '../../src/validateur.js';
import { resoudreProjet } from '../../src/resolution.js';

const ICI = dirname(fileURLToPath(import.meta.url));
const DEPOT = resolve(ICI, '../..');
const SOCLE = join(ICI, 'socle', 'Defar.Socle', 'Defar.Socle.csproj');
const GRAPPE = join(DEPOT, 'cibles', 'spring-react', 'outils', 'postgres-local.sh');
/** Fichier qui décrit, dans le projet assemblé, ce que la fabrication y a mis : construire et démarrer le relisent. */
const FICHE = 'fabrication.json';
const DOSSIER_ILOTS = 'dotnet-react';
/** Ce que l'assemblage ne réécrit pas : sorties de la construction. */
const GARDES = ['bin', 'obj', 'publication'];
const DELAI_DE_DEMARRAGE = 180_000;
const DELAI_D_ARRET = 20_000;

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
constructeur sans paramètre, et qui implémente l'interface de son usage (espace de noms Defar.Socle.Ilots). Le contexte
(ContexteIlot) donne : Enregistrement (IReadOnlyDictionary<string, object?> : attributs et relations du modèle ; une relation
vers un enregistrement donne ce dictionnaire), Parametres, Donnees (Lire(entité, id), Chercher(entité, filtre JsonNode,
tri, limite), Compter(entité, filtre) ; filtre JSON Logic du sous-ensemble traduisible, docs/expressions.md ; une entité du
module se désigne par son nom, celle d'un autre module par « module:Entite »), Maintenant (instant ISO), Aujourdhui (date
AAAA-MM-JJ dans le fuseau de l'application), Utilisateur et Roles. Les nombres sont des decimal, les dates et instants des
textes ISO. La classe est sans état et sans effet de bord : ni réseau, ni disque, ni horloge du système ; aucune dépendance
autre que le socle. Elle reprend exactement le comportement de l'implémentation de référence
(implementations/reference/*.js) quand elle existe.`,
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

/** Lance dotnet ; sa sortie n'est montrée qu'en cas d'échec. */
function dotnet(args, options = {}) {
  try {
    execFileSync('dotnet', args, {
      stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' }, ...options,
    });
  } catch (e) {
    const sortie = `${e.stdout ?? ''}${e.stderr ?? ''}`.split('\n').slice(-40).join('\n');
    throw new Error(`dotnet ${args.join(' ')} a échoué :\n${sortie}`);
  }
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

const echapperXml = (texte) => texte.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const cible = {
  nom: 'dotnet-react',
  description: '.NET 10 LTS (ASP.NET Core, Npgsql, NodaTime), PostgreSQL 16 : le socle defar exécute le modèle résolu ; interface web générique (étape 4)',
  ilots: { dossier: DOSSIER_ILOTS, extensions: ['cs'] },
  contratIlot: (usage) => `${CONTRAT_CS.commun}\n\n${CONTRAT_CS[usage] ?? ''}`.trim(),
  fichierIlot: ({ element }) => `${classeDeLIlot(element)}.cs`,
  /** Parties que le socle fournit lui-même : rien à écrire. */
  ilotsIntegres: ['business-lifecycle:rules.awaitingDecision'],

  /**
   * Écrit le projet .NET de l'application dans `sortie` : tout y est réécrit sauf `bin/`, `obj/` et `publication/`.
   * @param {{ dossierProjet: string, catalogue?: string, sortie: string, essai?: boolean }} options
   */
  async assembler({ dossierProjet, catalogue, sortie, essai = false }) {
    if (!sortie) throw new Error('la cible dotnet-react assemble dans un dossier de sortie');
    const projet = await chargerProjet(dossierProjet, { catalogue });
    const { valide } = verifierProjet(projet);
    if (!valide) throw new Error('le projet est invalide : rien à assembler (npm run valider)');
    const resolu = resoudreProjet(projet);
    const app = resolu.modele.app;
    const assemblage = `Defar.Applications.${pascal(app.name)}`;

    mkdirSync(sortie, { recursive: true });
    for (const entree of readdirSync(sortie)) {
      if (!GARDES.includes(entree)) rmSync(join(sortie, entree), { recursive: true, force: true });
    }
    const ecrire = (chemin, contenu) => {
      mkdirSync(dirname(join(sortie, chemin)), { recursive: true });
      writeFileSync(join(sortie, chemin), contenu);
    };

    // Réglages propres au projet assemblé : ils arrêtent la recherche d'un Directory.Build.props plus haut.
    ecrire('Directory.Build.props', `<Project>
  <!-- Projet assemblé par la cible dotnet-react de defar : ne pas modifier, il est réécrit à chaque fabrication. -->
  <PropertyGroup>
    <TargetFramework>net10.0</TargetFramework>
    <LangVersion>latest</LangVersion>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <TreatWarningsAsErrors>true</TreatWarningsAsErrors>
    <InvariantGlobalization>false</InvariantGlobalization>
  </PropertyGroup>
</Project>
`);
    ecrire(`${assemblage}.csproj`, `<Project Sdk="Microsoft.NET.Sdk.Web">

  <!-- Application ${echapperXml(app.label ?? app.name)} ${echapperXml(app.version ?? '')} : le socle dotnet-react, le modèle résolu (defar/) et les îlots C# (Ilots/). -->
  <PropertyGroup>
    <AssemblyName>${assemblage}</AssemblyName>
    <RootNamespace>${assemblage}</RootNamespace>
    <IsPackable>false</IsPackable>
  </PropertyGroup>

  <ItemGroup>
    <ProjectReference Include="${echapperXml(SOCLE)}" />
  </ItemGroup>

  <ItemGroup>
    <Content Update="defar/**" CopyToOutputDirectory="PreserveNewest" CopyToPublishDirectory="PreserveNewest" />
  </ItemGroup>

</Project>
`);
    ecrire('Program.cs', `using Defar.Socle.Configuration;

// Application fabriquée : le socle exécute le modèle résolu (defar/modele.json).
var builder = WebApplication.CreateBuilder(args);
builder.AddDefar();
var app = builder.Build();
app.MapDefar();
app.Run();
`);
    ecrire('appsettings.json', `${JSON.stringify({
      Logging: { LogLevel: { Default: 'Information', 'Microsoft.AspNetCore': 'Warning' } },
      AllowedHosts: '*',
      Defar: { Dossier: 'defar', Schema: 'defar' },
    }, null, 2)}\n`);
    if (essai) ecrire('appsettings.Essai.json', `${JSON.stringify({ Defar: { Schema: 'essai' } }, null, 2)}\n`);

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
    ecrire('.gitignore', 'bin/\nobj/\npublication/\n');

    const fiche = {
      cible: cible.nom, application: app.name, version: app.version ?? null, assemblage, essai,
      baseEssai: `defar_dotnet_${app.name.replace(/[^a-z0-9]+/g, '_')}`, ilots, interfaceWeb: false,
    };
    ecrire(FICHE, `${JSON.stringify(fiche, null, 2)}\n`);
    return { dossier: sortie, ilots };
  },

  /** Construit l'application (`dotnet publish -c Release -o publication`) : l'artefact est le dossier publié. */
  async construire({ dossier: dossierDonne }) {
    const dossier = dossierDonne && resolve(dossierDonne);
    if (!dossier || !existsSync(join(dossier, FICHE))) throw new Error('rien à construire : assemblez d\'abord l\'application dans un dossier de sortie');
    const fiche = JSON.parse(readFileSync(join(dossier, FICHE), 'utf8'));
    const publication = join(dossier, 'publication');
    dotnet(['publish', join(dossier, `${fiche.assemblage}.csproj`), '-c', 'Release', '-o', publication, '--nologo', '-v', 'quiet']);
    return { artefact: publication };
  },

  /**
   * Démarre l'application publiée et attend `/sante`. À l'essai, la base est celle de DEFAR_PG, à défaut une base
   * de la grappe locale (cibles/spring-react/outils/postgres-local.sh, démarrée et la base créée si besoin), dans
   * le schéma `fabrication` (recréé à chaque démarrage : il ne gêne pas outils/essai-<application>.sh, qui a le sien).
   * @param {{ dossier: string, port?: number, essai?: boolean, environnement?: Record<string, string> }} options
   */
  async demarrer({ dossier: dossierDonne, port = 0, essai = true, environnement = {} }) {
    const dossier = resolve(dossierDonne);
    const fiche = JSON.parse(readFileSync(join(dossier, FICHE), 'utf8'));
    if (essai && !fiche.essai) throw new Error('cette application a été assemblée sans jeu d\'essai : assemblez-la avec essai: true');
    const publication = join(dossier, 'publication');
    const dll = join(publication, `${fiche.assemblage}.dll`);
    if (!existsSync(dll)) throw new Error(`${dll} n'existe pas : construisez d'abord l'application`);
    const ecoute = port || await portLibre();
    const env = { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1', ...environnement };
    if (essai) {
      env.ASPNETCORE_ENVIRONMENT = 'Essai';
      env.Defar__Schema ??= 'fabrication';
      if (!env.DEFAR_PG) env.DEFAR_PG = baseEssaiLocale(fiche.baseEssai);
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
