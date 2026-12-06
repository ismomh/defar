// Brouillon d'un projet (docs/studio.md, parcours 5 et 6) : une copie de travail sous
// <projet>/.defar/brouillon/projet/, où s'écrivent les propositions acceptées « dans un brouillon ».
// L'analyste essaie le brouillon (aperçu, maquettes, scénarios), puis le publie (écriture dans le projet,
// après revalidation) ou l'abandonne. Un seul brouillon à la fois ; tant qu'il est ouvert, les propositions
// suivantes se préparent sur lui (l'assistant et le studio lisent l'espace courant, voir ouvrirSession).
//
// Traces : <projet>/.defar/brouillon/brouillon.json pour le brouillon ouvert, puis
// <projet>/.defar/brouillons/<id>.json une fois publié ou abandonné (format defar-brouillon/1).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clonerEspace, ecrireEspace, ouvrirEspace, validerEspace } from '../espace.js';
import { comparer } from '../comparaison.js';
import { ErreurEdition } from '../edition.js';
import { empreinteEspace } from './propositions.js';

export const FORMAT_BROUILLON = 'defar-brouillon/1';

const chemins = (dossierProjet) => {
  const racine = join(dossierProjet, '.defar', 'brouillon');
  return { racine, copie: join(racine, 'projet'), meta: join(racine, 'brouillon.json'), historique: join(dossierProjet, '.defar', 'brouillons') };
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const ecrireJson = (f, v) => writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);

/** Dossier de la copie de travail (qu'un brouillon soit ouvert ou non). */
export const dossierBrouillon = (dossierProjet) => chemins(dossierProjet).copie;

/** Brouillon ouvert (sa fiche), ou null. */
export function brouillonOuvert(dossierProjet) {
  const { meta, copie } = chemins(dossierProjet);
  return existsSync(meta) && existsSync(copie) ? lireJson(meta) : null;
}

/** Brouillons publiés ou abandonnés, le plus récent d'abord. */
export function historiqueBrouillons(dossierProjet) {
  const { historique } = chemins(dossierProjet);
  if (!existsSync(historique)) return [];
  return readdirSync(historique).filter((f) => /^b\d+\.json$/.test(f)).map((f) => lireJson(join(historique, f)))
    .sort((a, b) => Number(b.id.slice(1)) - Number(a.id.slice(1)));
}

/** Copie récursive du projet, sans les dossiers et fichiers cachés (dont .defar/, où va la copie). */
function copierProjet(source, cible) {
  mkdirSync(cible, { recursive: true });
  for (const e of readdirSync(source, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    if (e.isDirectory()) copierProjet(join(source, e.name), join(cible, e.name));
    else if (e.isFile()) copyFileSync(join(source, e.name), join(cible, e.name));
  }
}

function prochainId(dossierProjet) {
  const n = Math.max(0, ...historiqueBrouillons(dossierProjet).map((b) => Number(b.id.slice(1))));
  return `b${n + 1}`;
}

/**
 * Ouvre un brouillon : copie du projet (métadonnées et parties à implémenter, sans les dossiers cachés).
 * Rend sa fiche. Refusé si un brouillon est déjà ouvert.
 */
export function ouvrirBrouillon(dossierProjet, { nom, catalogue } = {}) {
  if (brouillonOuvert(dossierProjet)) throw new ErreurEdition('un brouillon est déjà ouvert : publiez-le ou abandonnez-le d\'abord');
  const { racine, copie, meta } = chemins(dossierProjet);
  rmSync(racine, { recursive: true, force: true });
  mkdirSync(racine, { recursive: true });
  copierProjet(dossierProjet, copie);
  const fiche = {
    format: FORMAT_BROUILLON,
    id: prochainId(dossierProjet),
    nom: nom || 'Brouillon',
    statut: 'ouvert',
    ouvert: new Date().toISOString(),
    base: empreinteEspace(ouvrirEspace(dossierProjet, { catalogue })),
    propositions: [],
  };
  ecrireJson(meta, fiche);
  return fiche;
}

/** Note dans la fiche du brouillon ouvert une proposition acceptée dedans. */
export function noterProposition(dossierProjet, id) {
  const fiche = brouillonOuvert(dossierProjet);
  if (!fiche) return null;
  if (!fiche.propositions.includes(id)) fiche.propositions.push(id);
  ecrireJson(chemins(dossierProjet).meta, fiche);
  return fiche;
}

function archiver(dossierProjet, fiche) {
  const { racine, historique } = chemins(dossierProjet);
  mkdirSync(historique, { recursive: true });
  ecrireJson(join(historique, `${fiche.id}.json`), fiche);
  // La copie de travail est retirée (renommée d'abord : un processus qui la lit n'y voit jamais un état partiel).
  const corbeille = `${racine}-${fiche.id}-retire`;
  renameSync(racine, corbeille);
  rmSync(corbeille, { recursive: true, force: true });
}

/** Changements du brouillon par rapport au projet, résumés par la plateforme. */
export function changementsDuBrouillon(dossierProjet, { catalogue } = {}) {
  if (!brouillonOuvert(dossierProjet)) return [];
  return comparer(ouvrirEspace(dossierProjet, { catalogue }), ouvrirEspace(dossierBrouillon(dossierProjet), { catalogue }));
}

/**
 * Publie le brouillon : revalidation (les erreurs bloquent la publication, pas les avertissements), contrôle
 * que le projet n'a pas changé depuis l'ouverture du brouillon, écriture des métadonnées dans le projet.
 * Rend { fiche, ecrits, supprimes, avertissements }.
 */
export async function publierBrouillon(dossierProjet, { catalogue } = {}) {
  const fiche = brouillonOuvert(dossierProjet);
  if (!fiche) throw new ErreurEdition('aucun brouillon ouvert');
  const projet = ouvrirEspace(dossierProjet, { catalogue });
  if (empreinteEspace(projet) !== fiche.base) {
    throw new ErreurEdition('le projet a changé depuis l\'ouverture du brouillon (modification hors du brouillon) : abandonnez le brouillon et refaites les changements');
  }
  const brouillon = ouvrirEspace(dossierBrouillon(dossierProjet), { catalogue });
  const { anomalies } = await validerEspace(brouillon);
  const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
  if (erreurs.length) {
    const e = new ErreurEdition(`le brouillon a ${erreurs.length} erreur(s) : corrigez-les avant de le publier`);
    e.anomalies = erreurs;
    throw e;
  }
  const changements = comparer(projet, brouillon).map((c) => c.resume);
  const { ecrits, supprimes } = ecrireEspace({ ...clonerEspace(brouillon), dossier: projet.dossier });
  const archivee = { ...fiche, statut: 'publié', ferme: new Date().toISOString(), ecrits, supprimes, changements };
  archiver(dossierProjet, archivee);
  return { fiche: archivee, ecrits, supprimes, avertissements: anomalies.length };
}

/** Abandonne le brouillon : rien n'est écrit dans le projet. */
export function abandonnerBrouillon(dossierProjet, { motif, catalogue } = {}) {
  const fiche = brouillonOuvert(dossierProjet);
  if (!fiche) throw new ErreurEdition('aucun brouillon ouvert');
  const changements = changementsDuBrouillon(dossierProjet, { catalogue }).map((c) => c.resume);
  const archivee = { ...fiche, statut: 'abandonné', ferme: new Date().toISOString(), changements, ...(motif ? { motif } : {}) };
  archiver(dossierProjet, archivee);
  return archivee;
}
