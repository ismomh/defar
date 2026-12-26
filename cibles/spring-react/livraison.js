// Livraison d'une version d'application (docs/livraison.md, décision DA-03) : un dossier qui se suffit, à copier tel quel de
// la recette à la production. Il réunit l'image, les fichiers d'installation, le bon de livraison, la liste des composants
// et un manifeste, livraison.json, qui lie le tout par empreintes. Le manifeste est détaché de l'image : l'empreinte d'une
// image ne peut pas être écrite dans cette image.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../../src/projet.js';
import { resoudreProjet } from '../../src/resolution.js';
import { fabriquer } from '../../src/fabrication/chaine.js';
import cible, { FICHIERS_D_INSTALLATION, publierSocle, listerComposants } from './cible.js';
import { entreesTar } from './outils/inspecter-image.mjs';

const DEPOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLIENT = join(DEPOT, 'clients', 'web');
export const FORMAT = 'defar-livraison/1';

const sha256 = (contenu) => createHash('sha256').update(contenu).digest('hex');
const lireJson = (fichier) => JSON.parse(readFileSync(fichier, 'utf8'));

/** Fichiers d'un dossier, chemins relatifs triés. */
function fichiersDe(dossier) {
  return readdirSync(dossier, { recursive: true }).filter((f) => statSync(join(dossier, f)).isFile()).sort();
}

/**
 * Identité du code de la fabrique : le commit, et s'il décrit bien les fichiers présents. Une image de conteneur n'a pas de
 * dépôt Git : sa construction l'a écrite dans source.json (deploiement/studio-web/Dockerfile.fabrique).
 */
export function sourceDeLaFabrique(depot = DEPOT) {
  const fichier = join(depot, 'source.json');
  if (!existsSync(join(depot, '.git')) && existsSync(fichier)) {
    const { commit, modifie } = lireJson(fichier);
    return { commit: /^[0-9a-f]{40}$/.test(commit) ? commit : null, modifie: modifie !== false };
  }
  const git = (...args) => execFileSync('git', ['-C', depot, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    return { commit: git('rev-parse', 'HEAD'), modifie: git('status', '--porcelain', '--untracked-files=no') !== '' };
  } catch {
    return { commit: null, modifie: true };
  }
}

/** Version publiée d'un composant de la fabrique (socle, client) : sa version et le commit, donc un seul contenu par version. */
export const versionPubliee = (version, { commit, modifie }) => `${version.replace(/-SNAPSHOT$/, '')}-${commit?.slice(0, 12) ?? 'inconnu'}${modifie ? '-modifie' : ''}`;

/**
 * Ce qui interdit une livraison de production (profil « production » de docs/livraison.md) ; liste vide : rien.
 * @param {{ source: { commit: string|null, modifie: boolean }, bon: object, empreinteModele: string, aDecider: string[], interfaceWeb: boolean }} x
 */
export function refusDeLivrer({ source, bon, empreinteModele, aDecider, interfaceWeb }) {
  const refus = [];
  if (!source.commit) refus.push('la fabrique n\'est pas dans un dépôt Git : la version du socle ne serait pas identifiable');
  else if (source.modifie) refus.push('des fichiers de la fabrique sont modifiés sans être enregistrés dans Git : ce qui serait livré ne pourrait pas être refait');
  if (!interfaceWeb) refus.push('l\'interface web n\'est pas construite (clients/web/dist)');
  if (aDecider.length) refus.push(`${aDecider.length} décision(s) « À DÉCIDER » en attente dans les migrations`);
  if (!bon) refus.push('pas de bon de livraison');
  else {
    if (!['conforme', 'conforme avec réserves'].includes(bon.verdict)) refus.push(`le bon de livraison est « ${bon.verdict} »`);
    if (bon.cible?.nom !== cible.nom) refus.push(`le bon de livraison vaut pour la cible « ${bon.cible?.nom} », pas pour « ${cible.nom} »`);
    if (bon.modele?.empreinte !== empreinteModele) refus.push('le bon de livraison décrit un autre modèle que celui de l\'image');
  }
  return refus;
}

/** Empreintes d'une archive d'image OCI : celle de son manifeste et celle de sa configuration (Docker désigne l'image par l'une ou l'autre). */
export function identiteDeLImage(archive) {
  const entrees = new Map(entreesTar(readFileSync(archive)).map((e) => [e.nom, e.donnees]));
  const digest = JSON.parse(entrees.get('index.json')).manifests[0].digest;
  const configuration = JSON.parse(entrees.get(`blobs/${digest.replace(':', '/')}`)).config.digest;
  return { digest, configuration };
}

/** Copie un fichier en gardant son droit d'exécution. */
function copier(source, destination) {
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(source, destination);
  chmodSync(destination, statSync(source).mode & 0o777);
}

/**
 * Vérifie, construit et réunit une livraison dans <sortie>/<application>-<version>/.
 * @param {{ dossierProjet: string, catalogue?: string, sortie: string, travail?: string, migrations: string, profil?: 'production'|'essai', imageBase?: string, dire?: (texte: string) => void, suivre?: (ligne: object) => void }} options
 *   suivre : reçoit chaque ligne de la vérification (src/fabrication/chaine.js) ; une livraison refusée porte son bon (erreur.bon) ;
 *   profil « essai » : sans bon ni contrôle de la fabrique, pour éprouver l'installation ; refusé par le serveur par défaut.
 * @returns {Promise<{ dossier: string, manifeste: object, bon: object|null, empreinte: string }>}
 */
export async function livrer({ dossierProjet, catalogue, sortie, travail, migrations, profil = 'production', imageBase, dire = () => {}, suivre = () => {} }) {
  const production = profil === 'production';
  const projet = await chargerProjet(dossierProjet, { catalogue });
  const { name: nom, label: libelle, version } = projet.app;
  if (!version) throw new Error('app.json ne donne pas de version : une livraison en a toujours une');
  const dossier = resolve(sortie, `${nom}-${version}`);
  if (existsSync(dossier)) throw new Error(`${dossier} existe déjà : une version livrée ne change plus ; augmenter « version » dans app.json, ou effacer ce dossier s'il n'a jamais été installé`);
  const atelier = resolve(travail ?? join(sortie, '.travail', nom));
  const source = sourceDeLaFabrique();
  // Avant la vérification, qui dure plusieurs minutes : ce qui la rendrait inutile.
  if (production && (source.modifie || !source.commit)) throw new Error(refusDeLivrer({ source, bon: null, aDecider: [], interfaceWeb: true })[0]);

  let bon = null;
  if (production) {
    dire('vérification de l\'application (bon de livraison)');
    bon = await fabriquer({ dossierProjet, catalogue, cible: cible.nom, sortie: join(atelier, 'verification'), jusquA: 5, suivre: (e) => { suivre(e); if (e.statut !== 'en cours') dire(`  rang ${e.rang} : ${e.statut}, ${e.resume}`); } });
  }

  dire('construction de l\'image de production');
  const socle = versionPubliee(cible.versionSocle, source);
  publierSocle(socle);
  const assemblage = join(atelier, 'application');
  const { migration, interfaceWeb } = await cible.assembler({ dossierProjet, catalogue, sortie: assemblage, essai: false, migrations, versionSocle: socle });
  const { modele } = resoudreProjet(projet);
  const empreinteModele = sha256(JSON.stringify(modele));
  if (production) {
    const refus = refusDeLivrer({ source, bon, empreinteModele, aDecider: migration.aDecider, interfaceWeb });
    if (refus.length) throw Object.assign(new Error(`rien n'est livré :\n${refus.map((r) => `  - ${r}`).join('\n')}`), { refus, bon });
  }
  const construit = await cible.construire({ dossier: assemblage, image: { base: imageBase } });

  dire('réunion des pièces');
  const provisoire = `${dossier}.en-cours`;
  rmSync(provisoire, { recursive: true, force: true });
  mkdirSync(provisoire, { recursive: true });
  copier(construit.image, join(provisoire, 'image.tar'));
  for (const fichier of FICHIERS_D_INSTALLATION) copier(join(assemblage, fichier), join(provisoire, 'installation', fichier));
  if (bon) for (const fichier of ['bon-de-livraison.json', 'bon-de-livraison.md']) copier(join(atelier, 'verification', fichier), join(provisoire, fichier));
  const composants = listerComposants({ dossier: assemblage, client: CLIENT });
  for (const [fichier, contenu] of Object.entries(composants)) writeFileSync(join(provisoire, fichier), contenu);

  const dist = join(CLIENT, 'dist');
  const manifeste = {
    format: FORMAT,
    profil,
    application: { nom, version, libelle },
    image: { nom: construit.imageNom, ...identiteDeLImage(construit.image), base: construit.imageBase },
    modele: { format: modele.format, empreinte: empreinteModele },
    bon: bon ? { verdict: bon.verdict, reserves: bon.reserves.length, date: bon.date, empreinte: sha256(readFileSync(join(provisoire, 'bon-de-livraison.json'))) } : null,
    fabrique: { commit: source.commit, modifiee: source.modifie },
    socle: { version: socle },
    client: {
      version: versionPubliee(lireJson(join(CLIENT, 'package.json')).version, source),
      // Une ligne « empreinte  chemin » par fichier servi, hachée à son tour.
      empreinte: interfaceWeb ? sha256(fichiersDe(dist).map((f) => `${sha256(readFileSync(join(dist, f)))}  ${f}\n`).join('')) : null,
    },
    modules: [...projet.modules.values()].map((m) => ({ nom: m.nom, version: m.module?.version ?? null, origine: m.origine })),
    migrations: migration.versions.map((f) => ({ fichier: f, empreinte: sha256(readFileSync(join(assemblage, 'src/main/resources/db/migration', f))) })),
    composants: Object.keys(composants),
  };
  writeFileSync(join(provisoire, 'livraison.json'), `${JSON.stringify(manifeste, null, 2)}\n`);
  const sommes = fichiersDe(provisoire).map((f) => `${sha256(readFileSync(join(provisoire, f)))}  ${relative('.', f)}\n`).join('');
  writeFileSync(join(provisoire, 'SHA256SUMS'), sommes);
  execFileSync('mv', ['-T', provisoire, dossier]);
  // L'empreinte de SHA256SUMS identifie la livraison entière : c'est elle qu'on approuve, et qu'on recopie d'un environnement à l'autre.
  return { dossier, manifeste, bon, empreinte: sha256(sommes) };
}
