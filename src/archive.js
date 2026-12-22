// Archive d'un projet (docs/conception-studio-web.md, sections 5 et 6) : un fichier .zip que l'on garde, que l'on ouvre
// en local, ou que l'on importe dans un autre studio. L'export contient le projet entier, sans rien de caché ; l'import
// n'accepte que le modèle et ses ressources, à leurs emplacements fermés : jamais du code, un lien ou un chemin qui sort.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cheminDeProjetValide, DOSSIER_VERSIONS, estImplementation, ouvrirEspace, validerEspace } from './espace.js';
import { controlerRessource, sousRacineDeRessources, tailleLisible } from './ressources.js';
import { ecrireZip } from './tableur/ecrire-zip.js';
import { ErreurZip, ouvrirZip } from './tableur/zip.js';

const MIO = 1024 * 1024;
export const LIMITES_ARCHIVE = { taille: 20 * MIO, decompressee: 60 * MIO, fichiers: 3000, chemin: 240, profondeur: 100 };
const REFUS_MONTRES = 10;

/** Archive refusée ; `refus` : une phrase par fichier en cause. */
export class ErreurArchive extends Error {
  constructor(message, { refus = [], code = 'archive-refusee' } = {}) { super(message); this.name = 'ErreurArchive'; this.refus = refus; this.code = code; }
}

/** Octets de l'archive d'un dossier de projet, rangé sous `racine/` : fichiers cachés, liens et node_modules exclus. */
export function archiverProjet(dossier, racine) {
  const entrees = [];
  const parcourir = (rel) => {
    for (const e of readdirSync(join(dossier, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const chemin = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) parcourir(chemin);
      else if (e.isFile()) entrees.push([`${racine}/${chemin}`, readFileSync(join(dossier, chemin))]);
    }
  };
  parcourir('');
  return ecrireZip(entrees);
}

/** Raison de refuser un document JSON que l'outillage ne saurait pas parcourir sans risque, ou null. */
function defautDuDocument(doc) {
  if (!doc || typeof doc !== 'object') return 'un objet ou une liste est attendu';
  const pile = [[doc, 1]];
  while (pile.length) {
    const [v, profondeur] = pile.pop();
    if (profondeur > LIMITES_ARCHIVE.profondeur) return 'imbrication trop profonde';
    for (const k of Object.keys(v)) {
      if (k === '__proto__') return 'clé réservée « __proto__ »';
      if (v[k] && typeof v[k] === 'object') pile.push([v[k], profondeur + 1]);
    }
  }
  return null;
}

/** Texte montrable d'un nom venu de l'archive. */
const montrer = (nom) => `« ${nom.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, '?').slice(0, 120)} »`;

/** Contenu d'une archive, contrôlé : { fichiers: Map(chemin → octets), ignores: [chemin] }. */
export function lireArchive(octets, { taille = LIMITES_ARCHIVE.taille, decompressee = LIMITES_ARCHIVE.decompressee } = {}) {
  if (octets.length > taille) throw new ErreurArchive(`archive trop grande : ${tailleLisible(taille)} au plus`);
  let zip;
  try { zip = ouvrirZip(octets, { decompressionMax: decompressee }); } catch (e) {
    if (e instanceof ErreurZip) throw new ErreurArchive('ce fichier n\'est pas une archive .zip lisible');
    throw e;
  }
  // Dossiers, et fichiers qu'un poste ajoute en refaisant l'archive : sans contenu pour nous.
  const noms = zip.noms.filter((n) => !n.endsWith('/') && !n.startsWith('__MACOSX/') && !/(^|\/)(\.DS_Store|Thumbs\.db)$/.test(n));
  if (noms.length > LIMITES_ARCHIVE.fichiers) throw new ErreurArchive(`trop de fichiers dans l'archive : ${LIMITES_ARCHIVE.fichiers} au plus`);
  // Le projet est à la racine de l'archive, ou dans son unique dossier.
  const premier = noms[0]?.split('/')[0];
  const prefixe = !noms.includes('app.json') && noms.every((n) => n.startsWith(`${premier}/`)) ? `${premier}/` : '';
  if (!noms.includes(`${prefixe}app.json`)) throw new ErreurArchive('cette archive ne contient pas de projet : app.json est introuvable');

  const fichiers = new Map();
  const ignores = [];
  const refus = [];
  for (const nom of noms) {
    const rel = nom.slice(prefixe.length);
    const refuser = (raison) => refus.push(`${montrer(rel)} : ${raison}`);
    if (rel.length > LIMITES_ARCHIVE.chemin) { refuser('chemin trop long'); continue; }
    if (/[\\:\u0000-\u001f\u007f]/.test(nom) || nom.split('/').some((s) => s === '' || s.startsWith('.'))) { refuser('chemin non admis ou fichier caché'); continue; }
    if (estImplementation(rel)) {
      refuser('partie à implémenter : un projet qui contient du code est installé par l\'exploitant du studio');
      continue;
    }
    // Versions livrées : l'histoire de l'application d'origine, qu'un import ne reprend pas.
    if (rel.startsWith(`${DOSSIER_VERSIONS}/`)) { ignores.push(rel); continue; }
    const ressource = sousRacineDeRessources(rel);
    if (!ressource && /\.(md|txt)$/i.test(rel)) { ignores.push(rel); continue; }
    if (!ressource && !cheminDeProjetValide(rel)) { refuser('ni un fichier du modèle, ni une ressource à sa place'); continue; }
    let contenu;
    try { contenu = zip.lire(nom); } catch (e) {
      if (!(e instanceof ErreurZip)) throw e;
      if (e.code === 'decompression') throw new ErreurArchive(`archive trop grande une fois ouverte : ${tailleLisible(decompressee)} au plus`);
      refuser('fichier abîmé dans l\'archive');
      continue;
    }
    if (ressource) {
      const defauts = controlerRessource(rel, contenu);
      if (defauts.length) { refuser(defauts[0]); continue; }
    } else {
      let doc;
      try { doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(contenu)); } catch { refuser('JSON illisible'); continue; }
      const defaut = defautDuDocument(doc);
      if (defaut) { refuser(defaut); continue; }
    }
    fichiers.set(rel, contenu);
  }
  // Deux chemins où l'un est le dossier de l'autre ne peuvent pas être écrits ensemble.
  for (const rel of fichiers.keys()) for (let i = rel.indexOf('/'); i > 0; i = rel.indexOf('/', i + 1)) if (fichiers.has(rel.slice(0, i))) refus.push(`${montrer(rel)} : ${montrer(rel.slice(0, i))} est aussi un fichier`);
  if (refus.length) throw new ErreurArchive(`archive refusée : ${refus.length} fichier${refus.length > 1 ? 's' : ''} en cause`, { refus: refus.slice(0, REFUS_MONTRES) });
  return { fichiers, ignores };
}

/**
 * Écrit le contenu contrôlé d'une archive dans un dossier vide, et vérifie qu'il s'ouvre : un modèle à compléter est
 * admis (le studio montre ses anomalies), un fichier que ses schémas refusent ne l'est pas. Rend { fichiers, ignores }.
 */
export async function extraireArchive(octets, dossier, { catalogue, taille, decompressee } = {}) {
  const { fichiers, ignores } = lireArchive(octets, { taille, decompressee });
  for (const [rel, contenu] of fichiers) {
    mkdirSync(dirname(join(dossier, rel)), { recursive: true });
    writeFileSync(join(dossier, rel), contenu, { flag: 'wx' });
  }
  const { anomalies } = await validerEspace(ouvrirEspace(dossier, { catalogue }));
  const formes = anomalies.filter((a) => a.code === 'schema' && a.gravite === 'erreur');
  if (formes.length) throw new ErreurArchive('le modèle de cette archive n\'a pas la forme attendue', { refus: formes.slice(0, REFUS_MONTRES).map((a) => `${montrer(a.fichier)} ${a.chemin} : ${a.message}`) });
  return { fichiers: fichiers.size, ignores, anomalies: anomalies.filter((a) => a.gravite === 'erreur').length };
}
