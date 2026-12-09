// Brouillon d'un projet (docs/studio.md, parcours 5 et 6) : une copie de travail sous
// <projet>/.defar/brouillon/projet/, où s'écrivent les propositions acceptées « dans un brouillon ».
// L'analyste essaie le brouillon (aperçu, maquettes, scénarios), puis le publie (écriture dans le projet,
// après revalidation) ou l'abandonne. Un seul brouillon à la fois ; tant qu'il est ouvert, les propositions
// suivantes se préparent sur lui (l'assistant et le studio lisent l'espace courant, voir ouvrirSession).
//
// Étapes : chaque proposition acceptée dans le brouillon y devient une étape numérotée (demande, source,
// résumés des changements, date), et l'état de la copie de travail après chaque étape est gardé tel quel
// sous <projet>/.defar/brouillon/etapes/<n>/ (l'étape 0 est le brouillon à son ouverture). Revenir à
// l'étape N remet la copie de travail dans cet état, octet pour octet, et annule les étapes suivantes, qui
// restent dans la fiche avec le statut « annulée ». Les numéros ne sont jamais réutilisés.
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
  return { racine, copie: join(racine, 'projet'), meta: join(racine, 'brouillon.json'), etapes: join(racine, 'etapes'), historique: join(dossierProjet, '.defar', 'brouillons') };
};
const dossierEtape = (dossierProjet, numero) => join(chemins(dossierProjet).etapes, String(numero));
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
  copierProjet(copie, dossierEtape(dossierProjet, 0));
  const fiche = {
    format: FORMAT_BROUILLON,
    id: prochainId(dossierProjet),
    nom: nom || 'Brouillon',
    statut: 'ouvert',
    ouvert: new Date().toISOString(),
    base: empreinteEspace(ouvrirEspace(dossierProjet, { catalogue })),
    propositions: [],
    etapes: [],
  };
  ecrireJson(meta, fiche);
  return fiche;
}

/** Étapes du brouillon qui ne sont pas annulées, dans l'ordre (elles forment une suite : chacune part de la précédente). */
export const etapesActives = (fiche) => (fiche?.etapes ?? []).filter((e) => e.statut !== 'annulée').sort((a, b) => a.numero - b.numero);

/** Numéro de l'étape où en est le brouillon : la dernière étape active, 0 s'il n'y en a pas. */
export const etapeCourante = (fiche) => etapesActives(fiche).at(-1)?.numero ?? 0;

/**
 * Enregistre comme une étape la proposition qui vient d'être acceptée (écrite) dans le brouillon ouvert :
 * numéro, étape de départ, proposition, demande, source, lignes retenues, date, résumés des changements
 * par rapport à l'étape de départ, empreinte ; l'état de la copie de travail est gardé tel quel.
 * Rend { fiche, etape }, ou null sans brouillon ouvert.
 */
export function enregistrerEtape(dossierProjet, { proposition, demande = null, source = null, indices = null, catalogue } = {}) {
  const fiche = brouillonOuvert(dossierProjet);
  if (!fiche) return null;
  const { copie, meta } = chemins(dossierProjet);
  const etapes = fiche.etapes ?? [];
  const precedente = etapeCourante(fiche);
  const numero = Math.max(0, ...etapes.map((e) => e.numero)) + 1;
  const apres = ouvrirEspace(copie, { catalogue });
  const depart = dossierEtape(dossierProjet, precedente);
  const changements = existsSync(depart) ? comparer(ouvrirEspace(depart, { catalogue }), apres).map((c) => c.resume) : null;
  const instantane = dossierEtape(dossierProjet, numero);
  rmSync(instantane, { recursive: true, force: true });
  copierProjet(copie, instantane);
  const etape = {
    numero, precedente, proposition, demande, source, ...(indices ? { indices } : {}),
    date: new Date().toISOString(), changements: changements ?? [], ...(changements ? {} : { changementsInconnus: true }),
    empreinte: empreinteEspace(apres), statut: 'active',
  };
  fiche.etapes = [...etapes, etape];
  if (!fiche.propositions.includes(proposition)) fiche.propositions.push(proposition);
  ecrireJson(meta, fiche);
  return { fiche, etape };
}

/**
 * Revient à l'étape `numero` du brouillon ouvert (0 : le brouillon tel qu'à son ouverture) : la copie de
 * travail reprend exactement l'état gardé après cette étape, les étapes suivantes passent au statut
 * « annulée » (avec la date et l'étape de retour) et leurs propositions sortent de la liste du brouillon.
 * Rend { fiche, etape, annulees, date }. Les propositions annulées sont à remettre en attente par l'appelant.
 */
export function revenirAEtape(dossierProjet, numero, { catalogue } = {}) {
  const fiche = brouillonOuvert(dossierProjet);
  if (!fiche) throw new ErreurEdition('aucun brouillon ouvert');
  if (!Number.isInteger(numero) || numero < 0) throw new ErreurEdition('étape invalide : un numéro d\'étape (entier, 0 pour l\'ouverture du brouillon) est attendu');
  const actives = etapesActives(fiche);
  const cible = numero === 0 ? null : actives.find((e) => e.numero === numero);
  if (numero !== 0 && !cible) {
    const connue = (fiche.etapes ?? []).find((e) => e.numero === numero);
    throw new ErreurEdition(connue ? `l'étape ${numero} est annulée : on ne revient qu'à une étape active` : `le brouillon n'a pas d'étape ${numero}`);
  }
  if (numero === etapeCourante(fiche)) throw new ErreurEdition(`le brouillon est déjà à l'étape ${numero}`);
  const instantane = dossierEtape(dossierProjet, numero);
  if (!existsSync(instantane)) throw new ErreurEdition(`l'état du brouillon après l'étape ${numero} n'a pas été gardé (brouillon ouvert avant l'enregistrement des étapes) : abandonnez-le plutôt`);
  const { racine, copie, meta } = chemins(dossierProjet);
  // La nouvelle copie est préparée à côté puis mise en place par deux renommages : un processus qui lit le
  // brouillon n'y voit jamais un état partiel.
  const preparee = join(racine, 'projet-retour');
  const retiree = join(racine, 'projet-retire');
  rmSync(preparee, { recursive: true, force: true });
  rmSync(retiree, { recursive: true, force: true });
  copierProjet(instantane, preparee);
  const attendue = cible ? cible.empreinte : fiche.base;
  const obtenue = empreinteEspace(ouvrirEspace(preparee, { catalogue }));
  if (attendue && obtenue !== attendue) {
    rmSync(preparee, { recursive: true, force: true });
    throw new ErreurEdition(`l'état gardé de l'étape ${numero} ne correspond plus à son empreinte : retour refusé`);
  }
  // Ce que le retour écarte sans que ce soit une étape (fichier du brouillon modifié à la main depuis l'étape
  // courante) : il n'a pas de proposition à remettre en attente, ses résumés sont gardés dans la trace du retour.
  const courante = etapeCourante(fiche);
  const ecart = ecartHorsEtapes(dossierProjet, fiche, { catalogue });
  const horsEtapes = !ecart ? [] : ecart.changements?.length ? ecart.changements.map((c) => c.resume) : [HORS_ETAPES_NON_DETAILLEES];
  renameSync(copie, retiree);
  renameSync(preparee, copie);
  rmSync(retiree, { recursive: true, force: true });
  const date = new Date().toISOString();
  const annulees = actives.filter((e) => e.numero > numero);
  const numerosAnnules = new Set(annulees.map((e) => e.numero));
  for (const e of annulees) rmSync(dossierEtape(dossierProjet, e.numero), { recursive: true, force: true });
  fiche.etapes = (fiche.etapes ?? []).map((e) => (numerosAnnules.has(e.numero) ? { ...e, statut: 'annulée', annulee: { date, retour: numero } } : e));
  const gardees = new Set(etapesActives(fiche).map((e) => e.proposition));
  const retirees = new Set(annulees.map((e) => e.proposition).filter((p) => !gardees.has(p)));
  fiche.propositions = fiche.propositions.filter((p) => !retirees.has(p));
  fiche.retours = [...(fiche.retours ?? []), { date, etape: numero, depuis: courante, annulees: annulees.map((e) => e.numero), ...(horsEtapes.length ? { horsEtapes } : {}) }];
  ecrireJson(meta, fiche);
  return { fiche, etape: numero, annulees: fiche.etapes.filter((e) => numerosAnnules.has(e.numero)), date };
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

const HORS_ETAPES_NON_DETAILLEES = 'modifications hors des étapes (non détaillées)';

/**
 * Changements faits dans la copie de travail hors des étapes (fichier du brouillon modifié à la main depuis la
 * dernière étape active, ou depuis l'ouverture) : null si la copie est dans l'état gardé après l'étape courante ;
 * sinon { etape, changements } (changements de la comparaison entre l'état gardé de cette étape et la copie), ou
 * { etape, changements: null } quand cet état n'a pas été gardé (brouillon ouvert avant l'enregistrement des étapes) ;
 * `avant` : l'espace de cet état gardé.
 * La revue d'un brouillon les signale (docs/conception-studio-echelle.md, section 8), un retour en arrière les écarte.
 */
export function ecartHorsEtapes(dossierProjet, fiche = brouillonOuvert(dossierProjet), { catalogue } = {}) {
  if (!fiche) return null;
  const courante = etapeCourante(fiche);
  const empreinteCourante = courante ? etapesActives(fiche).find((e) => e.numero === courante)?.empreinte : fiche.base;
  const travail = ouvrirEspace(chemins(dossierProjet).copie, { catalogue });
  if (!empreinteCourante || empreinteEspace(travail) === empreinteCourante) return null;
  const reference = dossierEtape(dossierProjet, courante);
  if (!existsSync(reference)) return { etape: courante, changements: null };
  const avant = ouvrirEspace(reference, { catalogue });
  return { etape: courante, changements: comparer(avant, travail), avant };
}

/** États gardés avant et après une étape (celle dont elle part, puis elle) : { avant, apres }, ou null s'ils manquent. */
export function etatsDeLEtape(dossierProjet, etape, { catalogue } = {}) {
  const depart = dossierEtape(dossierProjet, etape.precedente ?? etape.numero - 1);
  const arrivee = dossierEtape(dossierProjet, etape.numero);
  if (!existsSync(depart) || !existsSync(arrivee)) return null;
  return { avant: ouvrirEspace(depart, { catalogue }), apres: ouvrirEspace(arrivee, { catalogue }) };
}

/**
 * Note une demande de revue du brouillon ouvert (page exportée, docs/conception-studio-echelle.md, décision 10) :
 * { date, fichier } ajouté à `revues` dans sa fiche. Rend la fiche.
 */
export function noterRevueBrouillon(dossierProjet, { date, fichier }) {
  const fiche = brouillonOuvert(dossierProjet);
  if (!fiche) throw new ErreurEdition('aucun brouillon ouvert');
  fiche.revues = [...(fiche.revues ?? []), { date, fichier }];
  ecrireJson(chemins(dossierProjet).meta, fiche);
  return fiche;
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
