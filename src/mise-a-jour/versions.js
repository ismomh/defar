// Archive des versions livrées d'une application (docs/conception-mise-a-jour.md, M1) : releases/<version>/, à la racine
// du projet et versionné avec lui. Elle garde le modèle que chaque version portait, pour savoir d'où part la mise à
// jour suivante même quand le projet a été cloné.
//
//   releases/<version>/release.json   version, statut (« prepared » ou « inService »), dates, départ, empreintes
//   releases/<version>/model.json     modèle résolu livré
//   releases/<version>/update.json    décisions de l'analyste pour y passer depuis la version en service (./decisions.js)
//   releases/decisions.json           réponses données dans le studio, reprises par la prochaine préparation
//   releases/<version>/renames.json   trace des renommages à ce moment ; ce qui s'y ajoute ensuite concerne la version suivante
//
// Une version préparée se refait autant de fois qu'il le faut ; déclarée en service, elle ne bouge plus. Personne ne
// retouche ces fichiers à la main : leurs empreintes le vérifient à chaque lecture.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { transaction } from '../ecriture.js';
import { DOSSIER_VERSIONS } from '../espace.js';
import { chargerProjet } from '../projet.js';
import { resoudreProjet } from '../resolution.js';
import { renommagesDuProjet, traceDesRenommages } from '../fabrication/renommages.js';
import { verifierProjet } from '../validateur.js';
import { comparer, lireVersion } from '../versions.js';
import { avecCircuitsGardes, circuitsGardes } from './circuits.js';
import { decider, FORMAT_DECISIONS, plierLesDecisions } from './decisions.js';
import { calculerPlan, renommagesDepuis } from './plan.js';

export const FORMAT_VERSION = 'defar-version/1';
const FICHIERS = { model: 'model.json', renames: 'renames.json' };
const FICHIER_DECISIONS = 'update.json';
const FICHIER_A_VENIR = 'decisions.json';

export class ErreurMiseAJour extends Error {
  constructor(message, code, details = {}) {
    super(message);
    this.name = 'ErreurMiseAJour';
    this.code = code;
    Object.assign(this, details);
  }
}

const empreinte = (texte) => createHash('sha256').update(texte).digest('hex');
const enTexte = (v) => `${JSON.stringify(v, null, 2)}\n`;
const complete = (texte) => {
  const v = lireVersion(texte);
  return { ...v, mineure: v.mineure ?? 0, correctif: v.correctif ?? 0 };
};
const ordre = (a, b) => comparer(complete(a), complete(b));

/**
 * Versions archivées d'un projet, de la plus ancienne à la plus récente : le contenu de release.json, vérifié. Une
 * archive illisible, mal rangée ou retouchée à la main est refusée (archive-alteree) : on ne calcule rien depuis elle.
 */
export function versionsArchivees(dossierProjet) {
  const racine = join(dossierProjet, DOSSIER_VERSIONS);
  if (!existsSync(racine)) return [];
  return readdirSync(racine, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => verifierArchive(racine, e.name))
    .sort((a, b) => ordre(a.version, b.version));
}

function verifierArchive(racine, nom) {
  const refuser = (raison) => { throw new ErreurMiseAJour(`l'archive ${DOSSIER_VERSIONS}/${nom} ${raison} : reprenez-la depuis l'historique du projet`, 'archive-alteree', { version: nom }); };
  let fiche;
  try { fiche = JSON.parse(readFileSync(join(racine, nom, 'release.json'), 'utf8')); } catch { refuser('n\'a pas de release.json lisible'); }
  if (fiche?.format !== FORMAT_VERSION || fiche.version !== nom || !lireVersion(nom) || !['prepared', 'inService'].includes(fiche.status)) refuser('a un release.json inattendu');
  for (const [cle, fichier] of Object.entries(FICHIERS)) {
    const chemin = join(racine, nom, fichier);
    if (!existsSync(chemin) || empreinte(readFileSync(chemin, 'utf8')) !== fiche.fingerprints?.[cle]) refuser(`a un ${fichier} absent ou modifié`);
  }
  // Facultatif : aucune décision prise, ou une archive d'avant les décisions.
  const decisions = join(racine, nom, FICHIER_DECISIONS);
  if ((existsSync(decisions) ? empreinte(readFileSync(decisions, 'utf8')) : undefined) !== fiche.fingerprints.update) refuser(`a un ${FICHIER_DECISIONS} absent ou modifié`);
  return fiche;
}

/** La version en service (la plus récente déclarée telle), ou null. */
export const versionEnService = (versions) => versions.filter((v) => v.status === 'inService').at(-1) ?? null;

/** Modèle résolu et trace des renommages d'une version archivée. */
export function lireArchive(dossierProjet, version) {
  const lire = (fichier) => JSON.parse(readFileSync(join(dossierProjet, DOSSIER_VERSIONS, version, fichier), 'utf8'));
  const decisions = existsSync(join(dossierProjet, DOSSIER_VERSIONS, version, FICHIER_DECISIONS)) ? lire(FICHIER_DECISIONS).decisions : [];
  return { modele: lire(FICHIERS.model), renommages: lire(FICHIERS.renames).renommages, decisions };
}

/**
 * Circuits que garde une version archivée pour ses demandes en cours (./circuits.js) : recalculés depuis les archives,
 * de version en version, jamais enregistrés.
 */
function gardesDe(dossierProjet, version) {
  const depuis = JSON.parse(readFileSync(join(dossierProjet, DOSSIER_VERSIONS, version, 'release.json'), 'utf8')).from;
  if (!depuis) return [];
  const [depart, arrivee] = [lireArchive(dossierProjet, depuis), lireArchive(dossierProjet, version)];
  return circuitsGardes({
    avant: depart.modele, apres: arrivee.modele, renommages: renommagesDepuis(depart.renommages, arrivee.renommages),
    gardes: gardesDe(dossierProjet, depuis), decisions: arrivee.decisions,
  });
}

/** Plan d'une version à une autre, avec les choix offerts et les décisions déjà prises. */
function planEntre(depart, arrivee, decisions, gardes) {
  const modeles = { avant: depart.modele, apres: arrivee.modele };
  const plan = calculerPlan({ ...modeles, renommages: renommagesDepuis(depart.renommages, arrivee.renommages), gardes });
  return { modeles, plan: plierLesDecisions(plan, decisions, modeles) };
}

/** Plan de la version préparée, depuis les seules archives : null si rien n'est préparé, ou si c'est la première version. */
export function planPrepare(dossierProjet) {
  const fiche = versionsArchivees(dossierProjet).find((v) => v.status === 'prepared');
  if (!fiche?.from) return null;
  const arrivee = lireArchive(dossierProjet, fiche.version);
  return { fiche, decisions: arrivee.decisions, ...planEntre(lireArchive(dossierProjet, fiche.from), arrivee, arrivee.decisions, gardesDe(dossierProjet, fiche.from)) };
}

/**
 * Mise à jour archivée qui livre exactement ce modèle : sa version de départ, son statut, ses décisions, les questions
 * sur les circuits encore sans réponse et le modèle à livrer, avec les circuits gardés. Null si le modèle n'est pas celui
 * d'une archive, ou si c'est la première version : la cible pose alors elle-même ses questions.
 */
export function livraisonArchivee(dossierProjet, modele) {
  const fiche = versionsArchivees(dossierProjet).find((v) => v.version === modele.app.version);
  if (!fiche?.from || fiche.fingerprints.model !== empreinte(enTexte(modele))) return null;
  const arrivee = lireArchive(dossierProjet, fiche.version);
  const { plan } = planEntre(lireArchive(dossierProjet, fiche.from), arrivee, arrivee.decisions, gardesDe(dossierProjet, fiche.from));
  return {
    depuis: fiche.from, statut: fiche.status, decisions: arrivee.decisions, modele: avecCircuitsGardes(modele, gardesDe(dossierProjet, fiche.version)),
    enAttente: plan.lines.filter((l) => l.kind === 'approval' && l.question && !l.decision).map(({ code, element, text }) => ({ code, element, choice: 'pending', value: text })),
  };
}

// ---- Avant la préparation : le studio montre l'effet du modèle courant et garde les réponses de l'analyste ----

const fichierAVenir = (dossierProjet) => join(dossierProjet, DOSSIER_VERSIONS, FICHIER_A_VENIR);

/** Réponses données depuis la dernière préparation, pour quitter la version en service ; vide si elle a changé depuis. */
function decisionsAVenir(dossierProjet, enService) {
  const fichier = fichierAVenir(dossierProjet);
  if (!enService || !existsSync(fichier)) return [];
  const { format, from, decisions } = JSON.parse(readFileSync(fichier, 'utf8'));
  return format === FORMAT_DECISIONS && from === enService.version && Array.isArray(decisions) ? decisions : [];
}

/** Réponses connues : celles de la version préparée, remplacées par les plus récentes. */
function decisionsConnues(dossierProjet, versions) {
  const enService = versionEnService(versions);
  const preparee = versions.find((v) => v.status === 'prepared' && v.from === enService?.version);
  const parQuestion = new Map((enService && preparee ? lireArchive(dossierProjet, preparee.version).decisions : []).map((d) => [d.question, d]));
  for (const d of decisionsAVenir(dossierProjet, enService)) parQuestion.set(d.question, d);
  return [...parQuestion.values()];
}

/**
 * Mise à jour qu'apporterait un modèle, sans rien écrire.
 * @param {{ modele: object, copie?: string }} etat modèle résolu du projet ou de son brouillon ; copie : dossier de ce brouillon
 * @returns {{ enService, preparee, aJour, plan, modeles, decisions }} aJour : la version préparée porte ce modèle et ces réponses ;
 *   plan null sans version en service
 */
export function miseAJourAVenir(dossierProjet, { modele, copie }) {
  const versions = versionsArchivees(dossierProjet);
  const enService = versionEnService(versions);
  const preparee = versions.find((v) => v.status === 'prepared') ?? null;
  const aJour = preparee?.fingerprints.model === empreinte(enTexte(modele)) && !decisionsAVenir(dossierProjet, enService).length;
  if (!enService) return { enService, preparee, aJour, plan: null, modeles: null, decisions: [] };
  const decisions = decisionsConnues(dossierProjet, versions);
  const arrivee = { modele, renommages: renommagesDuProjet(dossierProjet, { copie }).renommages };
  return { enService, preparee, aJour, decisions, ...planEntre(lireArchive(dossierProjet, enService.version), arrivee, decisions, gardesDe(dossierProjet, enService.version)) };
}

/** Enregistre la réponse de l'analyste à une question que pose ce modèle, avant toute préparation. Même règle que deciderMiseAJour. */
export function deciderAVenir(dossierProjet, etat, reponse, { maintenant = () => new Date() } = {}) {
  return transaction(dossierProjet, (tx) => {
    const { enService, plan, modeles } = miseAJourAVenir(dossierProjet, etat);
    if (!plan) throw new ErreurMiseAJour('aucune version n\'est en service : rien n\'est à décider', 'version-inconnue');
    const decision = decider(plan, modeles, { ...reponse, instant: maintenant().toISOString() });
    const decisions = [...decisionsAVenir(dossierProjet, enService).filter((d) => d.question !== decision.question), decision];
    tx.ecrire(fichierAVenir(dossierProjet), enTexte({ format: FORMAT_DECISIONS, from: enService.version, decisions }));
    return decision;
  }, { ecrivain: 'une décision de mise à jour' });
}

/** Retire la version préparée, jamais mise en service ; ses réponses restent pour la suivante. */
export function rouvrirPreparation(dossierProjet) {
  return transaction(dossierProjet, (tx) => {
    const versions = versionsArchivees(dossierProjet);
    const preparee = versions.find((v) => v.status === 'prepared');
    if (!preparee) throw new ErreurMiseAJour('aucune version n\'est préparée', 'version-inconnue');
    const decisions = decisionsConnues(dossierProjet, versions);
    if (decisions.length) tx.ecrire(fichierAVenir(dossierProjet), enTexte({ format: FORMAT_DECISIONS, from: preparee.from, decisions }));
    tx.supprimer(join(dossierProjet, DOSSIER_VERSIONS, preparee.version));
    return preparee;
  }, { ecrivain: 'la réouverture d\'une préparation' });
}

const texteDesDecisions = (fiche, decisions) => enTexte({ format: FORMAT_DECISIONS, from: fiche.from, to: fiche.version, decisions });

/**
 * Enregistre la réponse de l'analyste à une question de la version préparée ; elle remplace sa réponse précédente.
 * Seul l'analyste décide : l'assistant n'a aucun outil qui mène ici.
 * @param {{ question: string, choix: string, valeur?: *, confirmePerte?: boolean, par: string }} reponse
 */
export function deciderMiseAJour(dossierProjet, reponse, { maintenant = () => new Date() } = {}) {
  return transaction(dossierProjet, (tx) => {
    const prepare = planPrepare(dossierProjet);
    if (!prepare) throw new ErreurMiseAJour('aucune mise à jour n\'est préparée', 'version-inconnue');
    const decision = decider(prepare.plan, prepare.modeles, { ...reponse, instant: maintenant().toISOString() });
    const decisions = [...prepare.decisions.filter((d) => d.question !== decision.question), decision];
    const texte = texteDesDecisions(prepare.fiche, decisions);
    const dossier = join(dossierProjet, DOSSIER_VERSIONS, prepare.fiche.version);
    tx.ecrire(join(dossier, FICHIER_DECISIONS), texte);
    tx.ecrire(join(dossier, 'release.json'), enTexte({ ...prepare.fiche, fingerprints: { ...prepare.fiche.fingerprints, update: empreinte(texte) } }));
    return { decision, plan: plierLesDecisions(prepare.plan, decisions, prepare.modeles) };
  }, { ecrivain: 'une décision de mise à jour' });
}

const decisionsManquantes = (version, n) => new ErreurMiseAJour(`la version ${version} attend encore ${n} décision${n > 1 ? 's' : ''} : répondez-y d'abord`, 'decisions-manquantes');

/** Modèle résolu d'un projet valide ; erreur projet-invalide sinon, avec les anomalies. */
async function modeleDuProjet(dossierProjet, catalogue) {
  const projet = await chargerProjet(dossierProjet, { catalogue });
  const { valide, anomalies } = verifierProjet(projet);
  if (!valide) throw new ErreurMiseAJour('le projet est invalide : corrigez-le avant de préparer une version', 'projet-invalide', { anomalies: anomalies.filter((a) => a.gravite === 'erreur') });
  return resoudreProjet(projet).modele;
}

/**
 * Prépare la version que déclare app.json : archive le modèle courant et sa trace de renommages. La version préparée
 * auparavant, jamais mise en service, est remplacée ; ses décisions, et celles données depuis dans le studio, restent là
 * où la même question se pose encore. `complete` refuse une version dont une question est sans réponse.
 * @returns {Promise<{ fiche: object, remplacees: string[], plan: object | null }>} plan depuis la version en service (./plan.js)
 */
export async function preparerVersion(dossierProjet, { catalogue, complete: entiere = false, maintenant = () => new Date() } = {}) {
  const modele = await modeleDuProjet(dossierProjet, catalogue);
  const trace = traceDesRenommages(dossierProjet);
  const textes = { model: enTexte(modele), renames: enTexte(trace) };
  const { name, version } = modele.app;
  return transaction(dossierProjet, (tx) => {
    const versions = versionsArchivees(dossierProjet);
    const enService = versionEnService(versions);
    if (enService && enService.application !== name) {
      throw new ErreurMiseAJour(`l'application en service s'appelle « ${enService.application} », le projet « ${name} » : ce nom ne change pas, sa base et ses adresses en dépendent (le libellé, lui, peut changer)`, 'nom-d-application-change');
    }
    if (enService && ordre(version, enService.version) <= 0) {
      if (enService.version === version && enService.fingerprints.model === empreinte(textes.model)) {
        throw new ErreurMiseAJour(`la version ${version} est déjà en service, et le modèle n'a pas changé depuis`, 'version-deja-en-service');
      }
      throw new ErreurMiseAJour(`la version ${enService.version} est en service : donnez un numéro plus grand à celle-ci (app.json porte ${version})`, 'version-non-augmentee');
    }
    const fiche = {
      format: FORMAT_VERSION, application: name, version, status: 'prepared', preparedAt: maintenant().toISOString(),
      from: enService?.version ?? null,
      fingerprints: { model: empreinte(textes.model), renames: empreinte(textes.renames) },
    };
    const depart = enService && lireArchive(dossierProjet, enService.version);
    const prises = decisionsConnues(dossierProjet, versions);
    const plan = depart ? planEntre(depart, { modele, renommages: trace.renommages }, prises, gardesDe(dossierProjet, enService.version)).plan : null;
    if (entiere && plan?.pending) throw decisionsManquantes(version, plan.pending);
    const gardees = plan ? plan.lines.flatMap((l) => l.decision ?? []) : [];
    if (gardees.length) fiche.fingerprints.update = empreinte(texteDesDecisions(fiche, gardees));
    const remplacees = versions.filter((v) => v.status === 'prepared').map((v) => v.version);
    for (const v of remplacees) if (v !== version) tx.supprimer(join(dossierProjet, DOSSIER_VERSIONS, v));
    const dossier = join(dossierProjet, DOSSIER_VERSIONS, version);
    for (const [cle, fichier] of Object.entries(FICHIERS)) tx.ecrire(join(dossier, fichier), textes[cle]);
    if (gardees.length) tx.ecrire(join(dossier, FICHIER_DECISIONS), texteDesDecisions(fiche, gardees));
    else if (existsSync(join(dossier, FICHIER_DECISIONS))) tx.supprimer(join(dossier, FICHIER_DECISIONS));
    tx.ecrire(join(dossier, 'release.json'), enTexte(fiche));
    if (existsSync(fichierAVenir(dossierProjet))) tx.supprimer(fichierAVenir(dossierProjet));
    return { fiche, remplacees: remplacees.filter((v) => v !== version), plan };
  }, { ecrivain: 'la préparation d\'une version' });
}

/** Déclare en service une version préparée, dont toutes les décisions sont prises : elle ne bouge plus. */
export function declarerEnService(dossierProjet, version, { maintenant = () => new Date() } = {}) {
  return transaction(dossierProjet, (tx) => {
    const fiche = versionsArchivees(dossierProjet).find((v) => v.version === version);
    if (!fiche) throw new ErreurMiseAJour(`la version ${version} n'est pas préparée`, 'version-inconnue');
    if (fiche.status === 'inService') throw new ErreurMiseAJour(`la version ${version} est déjà en service`, 'version-deja-en-service');
    const attente = planPrepare(dossierProjet)?.plan.pending ?? 0;
    if (attente) throw decisionsManquantes(version, attente);
    const declaree = { ...fiche, status: 'inService', inServiceAt: maintenant().toISOString() };
    tx.ecrire(join(dossierProjet, DOSSIER_VERSIONS, version, 'release.json'), enTexte(declaree));
    return declaree;
  }, { ecrivain: 'la mise en service d\'une version' });
}
