// Saisies directes de l'analyste (docs/conception-edition-directe.md, décisions 2 et 7, sections 5, 10 et 13) :
// leur étape « Saisies directes » dans le brouillon, leur journal, annuler et refaire.
//
// Une saisie est une opération typée écrite dans le brouillon ouvert (ouvert d'office à la première, décision 1).
// Les saisies consécutives forment une seule étape du brouillon, de source « analyste » (`saisies: true`),
// complétée à chaque saisie : son état gardé (etapes/<n>/) reçoit les fichiers que la saisie écrit, ses
// changements sont recalculés depuis l'étape dont elle part. L'étape est close dès qu'une autre écriture survient :
// une proposition acceptée (une étape de plus), un retour à une étape, une demande de revue (close: { par }), ou
// une écriture venue d'ailleurs (la copie de travail n'a plus l'empreinte de l'étape : la saisie suivante ouvre
// une nouvelle étape).
//
// Journal : <projet>/.defar/brouillon/saisies.json (format defar-saisies/1), une ligne par saisie (numéro, date,
// élément, opération, résumés, étape, et pour chaque fichier touché ses empreintes d'avant et d'après ; `rang`, le
// rang du dernier changement d'état de la ligne, et `rangActif`, celui où elle est devenue active, tirés du compteur
// `rang` du journal, que chaque saisie, annulation, reprise ou retour à une étape fait avancer), et
// <projet>/.defar/brouillon/saisies/<numéro>.json, le contenu d'avant et d'après des fichiers touchés, qui sert à
// annuler et à refaire. Le journal vit et s'archive avec la fiche du brouillon (sans les contenus) ; il s'écrit
// dans la même intention que les fichiers et la fiche (src/ecriture.js).
import { champActeur } from '../acteur.js';
import { join } from 'node:path';
import { copierSansCaches, existe, lireOctets, lireTexte } from '../ecriture.js';
import { ouvrirEspace } from '../espace.js';
import { empreinteDocument } from '../empreintes.js';
import { comparer } from '../comparaison.js';
import { lecteurEspace, libelles } from '../lieux.js';
import { entreeDeRessource } from '../ressources.js';
import { lecteurDeSaisies } from './scenarios.js';

export const FORMAT_JOURNAL = 'defar-saisies/1';
/** Source et demande de l'étape des saisies directes (interface.js : « Saisies directes de l'analyste »). */
export const SOURCE_SAISIES = 'analyste';
export const DEMANDE_SAISIES = 'Saisies directes';
/**
 * Source et demande d'une étape « Modifications hors des étapes » (relecture de l'étape 9) : la copie de travail
 * retouchée hors de l'outillage (un éditeur de texte) avant une saisie ou une acceptation ; l'état retouché devient
 * une étape à part, pour que ces changements restent signalés et ne passent jamais pour une saisie de l'analyste.
 */
export const SOURCE_HORS = 'hors-outillage';
export const DEMANDE_HORS = 'Modifications hors des étapes';
/** Lignes du journal jointes au message de l'assistant (section 13) ; au-delà, « et N autres ». */
export const LIGNES_MAX_ASSISTANT = 30;

const chemins = (dossierProjet) => {
  const racine = join(dossierProjet, '.defar', 'brouillon');
  return { racine, copie: join(racine, 'projet'), meta: join(racine, 'brouillon.json'), etapes: join(racine, 'etapes'), journal: join(racine, 'saisies.json'), contenus: join(racine, 'saisies') };
};
const dossierEtape = (dossierProjet, numero) => join(chemins(dossierProjet).etapes, String(numero));

/** Journal des saisies du brouillon ouvert, tel que le voit la transaction ouverte : { format, brouillon, lignes }. */
export function lireJournal(dossierProjet, fiche = null) {
  const texte = lireTexte(chemins(dossierProjet).journal);
  const journal = texte ? JSON.parse(texte) : null;
  if (!journal || (fiche && journal.brouillon !== fiche.id)) return { format: FORMAT_JOURNAL, brouillon: fiche?.id ?? null, lignes: [] };
  return journal;
}

/** Contenus d'avant et d'après des fichiers touchés par la saisie `numero` : { avant, apres } (chemin → document ou null). */
function lireContenus(dossierProjet, numero) {
  const texte = lireTexte(join(chemins(dossierProjet).contenus, `${numero}.json`));
  return texte ? JSON.parse(texte) : null;
}

/** Empreinte d'un fichier de l'espace (document JSON), ou null s'il n'existe pas. */
const empreinteFichier = (espace, rel) => (espace.fichiers.has(rel) ? empreinteDocument(espace.fichiers.get(rel)) : null);
/** Empreinte d'une ressource de l'espace (fichier non JSON : gabarit, logo, police…), ou null si elle n'existe pas. */
const empreinteRessource = (espace, rel) => espace.ressources?.get(rel)?.empreinte ?? null;
/** Empreinte d'un fichier touché d'une ligne du journal : document JSON, ou ressource (`ressource: true`). */
const empreinteDuTouche = (espace, f) => (f.ressource ? empreinteRessource(espace, f.fichier) : empreinteFichier(espace, f.fichier));

/**
 * Ressources (fichiers non JSON, docs/conception-documents.md, section 2) déposées, remplacées ou retirées entre deux
 * espaces, comparées par empreinte, triées. Une saisie qui dépose un gabarit (deposerGabarit…) les écrit dans la
 * copie de travail comme ses fichiers JSON ; leurs octets d'avant et d'après sont gardés pour annuler et refaire.
 */
export function ressourcesTouchees(avant, apres) {
  const a = avant.ressources ?? new Map();
  const b = apres.ressources ?? new Map();
  const touches = [];
  for (const [rel, r] of b) if (a.get(rel)?.empreinte !== r.empreinte) touches.push(rel);
  for (const rel of a.keys()) if (!b.has(rel)) touches.push(rel);
  return touches.sort();
}
/** Octets gardés d'une ressource touchée par la saisie `numero` (sens : 'avant' | 'apres'), sous saisies/<n>.ressources/. */
const cheminOctetsGardes = (dossierProjet, numero, sens, rel) => join(chemins(dossierProjet).contenus, `${numero}.ressources`, sens, rel);

/** Fichiers écrits ou retirés entre deux espaces (le JSON comparé, pas la mise en forme), triés. */
export function fichiersTouches(avant, apres) {
  const touches = [];
  for (const [rel, doc] of apres.fichiers) if (!avant.fichiers.has(rel) || JSON.stringify(avant.fichiers.get(rel)) !== JSON.stringify(doc)) touches.push(rel);
  for (const rel of avant.fichiers.keys()) if (!apres.fichiers.has(rel)) touches.push(rel);
  return touches.sort();
}

/**
 * Étape « Saisies directes » ouverte du brouillon, ou null : la dernière étape du brouillon (aucune autre, même
 * annulée, n'a de numéro plus grand), active, de saisies, non close, et la copie de travail a encore son empreinte
 * (sinon une écriture venue d'ailleurs l'a close).
 */
export function etapeDeSaisiesOuverte(fiche, empreinteCopie) {
  const etapes = fiche?.etapes ?? [];
  if (!etapes.length) return null;
  const derniere = etapes.reduce((a, b) => (b.numero > a.numero ? b : a));
  if (!derniere.saisies || derniere.statut === 'annulée' || derniere.close) return null;
  return empreinteCopie === undefined || derniere.empreinte === empreinteCopie ? derniere : null;
}

/** Clôt l'étape de saisies encore ouverte de la fiche (sans l'écrire) : rend true si elle l'était. */
export function cloreEtapeDeSaisies(fiche, par, date = new Date().toISOString()) {
  const e = etapeDeSaisiesOuverte(fiche);
  if (!e) return false;
  e.close = { date, par };
  return true;
}

/** Dernière saisie active de l'étape (celle qu'« Annuler » défait), ou null. */
export function saisieAAnnuler(journal, etape) {
  if (!etape) return null;
  return journal.lignes.filter((l) => l.etape === etape.numero && l.statut === 'active').at(-1) ?? null;
}
/** Saisie annulée la plus récente qu'on peut refaire dans l'étape, ou null. */
export function saisieARefaire(journal, etape) {
  if (!etape) return null;
  return journal.lignes.filter((l) => l.etape === etape.numero && l.statut === 'annulée' && l.refaisable)
    .sort((a, b) => String(a.annulee?.date ?? '').localeCompare(String(b.annulee?.date ?? '')) || a.numero - b.numero).at(-1) ?? null;
}

/** Ce que la page dit d'annuler et de refaire : { annuler: { numero, resume } | null, refaire: … | null }. */
export function pileDesSaisies(journal, etape) {
  const resume = (l) => (l ? { numero: l.numero, resume: l.resumes.join(' ; ') || l.libelle } : null);
  return { annuler: resume(saisieAAnnuler(journal, etape)), refaire: resume(saisieARefaire(journal, etape)) };
}

// Espaces des états gardés qui ne changent plus (l'étape dont part une étape de saisies) : relus une fois.
const ETATS = new Map();
function etatGarde(dossierProjet, fiche, numero, catalogue) {
  const cle = `${dossierProjet}|${fiche.id}|${numero}|${catalogue ?? ''}`;
  if (!ETATS.has(cle)) {
    const dossier = dossierEtape(dossierProjet, numero);
    ETATS.set(cle, existe(dossier) ? ouvrirEspace(dossier, { catalogue }) : null);
    while (ETATS.size > 4) ETATS.delete(ETATS.keys().next().value);
  }
  return ETATS.get(cle);
}

/** Libellé de l'élément d'une saisie (nom du brouillon ouvert d'office, lignes du journal). */
export function libelleElement(espace, element) {
  if (!element) return 'le modèle';
  const L = libelles(lecteurEspace(espace));
  const { sorte, module, nom } = element;
  const lire = (f) => espace.fichiers.get(f);
  switch (sorte) {
    case 'entite': return L.entite(module, nom);
    case 'membre': return `${L.entite(module, element.entite)} › ${L.membre(module, element.entite, nom)}`;
    case 'enumeration': return lire(`modules/${module}/domain.json`)?.enums?.[nom]?.label ?? nom;
    case 'role': return L.role(module, nom);
    case 'droits': return `Droits du module ${L.module(module)}`;
    case 'roleApplicatif': return lire('app.json')?.roles?.[nom]?.label ?? nom;
    case 'droitsApplication': return 'Rôles applicatifs';
    case 'fonctionnalite': return L.fonctionnalite(module, nom);
    case 'module': return L.module(module);
    case 'parametre': return L.parametre(module, nom);
    case 'cycle': case 'automatisme': return lire(`modules/${module}/features/${element.fonctionnalite}/${nom}.json`)?.label ?? nom;
    case 'numero': return `Numéro ${L.membre(module, element.entite, nom)}`;
    case 'reaction': return lire(`modules/${module}/features/${element.fonctionnalite}/subscriptions.json`)?.subscriptions?.find((x) => x?.id === nom)?.label ?? nom;
    case 'transition': return (lire(`modules/${module}/features/${element.fonctionnalite}/${element.cycle}.json`)?.transitions ?? []).find((t) => t?.id === nom)?.label ?? nom;
    case 'ecran': { const d = lire(`modules/${module}/features/${element.fonctionnalite}/screens/${nom}.json`); return typeof d?.title === 'string' ? d.title : nom; }
    case 'regle': return L.regle(module, nom);
    case 'action': return L.action(module, nom);
    // Ce libellé nomme le brouillon, que l'assistant lit : jamais le titre d'un scénario tenu à l'écart.
    case 'scenario': {
      const s = lire(`modules/${module}/features/${element.fonctionnalite}/scenarios.json`)?.scenarios?.find((x) => x?.id === nom);
      return s && !s.holdout && typeof s.label === 'string' ? s.label : `Scénarios de ${L.fonctionnalite(module, element.fonctionnalite)}`;
    }
    case 'besoin': return 'Besoin';
    case 'application': return 'Application';
    case 'jeuEssai': return 'Jeu d\'essai';
    case 'donnees': return `Données d'essai : ${L.entite(module, nom)}`;
    default: return nom ?? sorte;
  }
}


/** Rangs d'une ligne (un journal d'avant les rangs : son numéro) et rang courant du journal. */
const rangDe = (l) => l.rang ?? l.numero;
const rangActifDe = (l) => l.rangActif ?? l.numero;
const rangDuJournal = (journal) => journal.rang ?? journal.lignes.reduce((n, l) => Math.max(n, rangDe(l)), 0);
/** Fait avancer le rang du journal (une saisie, une annulation, une reprise ou un retour) : rend le nouveau rang. */
function avancer(journal) {
  journal.rang = rangDuJournal(journal) + 1;
  return journal.rang;
}

/**
 * Ce qui a changé dans le journal depuis un repère, pour l'assistant (section 13, décision 13 : aucune saisie
 * silencieuse). Repère : { brouillon, rang } (le rang du journal déjà transmis) ; null ou un autre brouillon : depuis
 * l'ouverture du brouillon ; { brouillon, depuis: date } (conversation d'avant le journal) : après une date ;
 * { brouillon, jusqua } (repère d'avant les rangs) : après ce numéro de ligne. Sont dites, dans l'ordre où elles ont
 * changé : les saisies actives qui ont changé après le repère (« saisie refaite : … » pour une saisie refaite), et
 * les saisies que l'assistant a connues actives puis qui ont été défaites (« saisie annulée : … », par Annuler ou par
 * un retour à une étape). Une saisie faite et annulée entre deux appels n'est pas dite. Rend { brouillon, rang,
 * lignes: [texte], autres } : au plus LIGNES_MAX_ASSISTANT lignes, `autres` compte le reste. `espace` : l'état courant,
 * dont les scénarios tenus à l'écart sont tus (lecteurDeSaisies de scenarios.js).
 */
export function saisiesDepuis(journal, repere = null, { max = LIGNES_MAX_ASSISTANT, espace = null } = {}) {
  const lire = lecteurDeSaisies(espace);
  const texteLigne = (l) => lire(l).join(' ; ');
  const rang = rangDuJournal(journal);
  const memeBrouillon = Boolean(repere) && repere.brouillon === journal.brouillon;
  let dites;
  if (memeBrouillon && Number.isInteger(repere.rang)) {
    const base = repere.rang;
    dites = journal.lignes
      .filter((l) => rangDe(l) > base && (l.statut === 'active' || rangActifDe(l) <= base))
      .sort((a, b) => rangDe(a) - rangDe(b) || a.numero - b.numero)
      .map((l) => {
        if (l.statut !== 'active') return `saisie annulée${l.annulee?.par === 'retour' ? ' par un retour à une étape' : ''} : ${texteLigne(l)}`;
        return l.refaite?.length ? `saisie refaite : ${texteLigne(l)}` : texteLigne(l);
      });
  } else {
    const apres = (l) => (!memeBrouillon ? true : Number.isInteger(repere.jusqua) ? l.numero > repere.jusqua : String(l.date) > String(repere.depuis ?? ''));
    dites = journal.lignes.filter((l) => l.statut === 'active' && apres(l))
      .sort((a, b) => rangDe(a) - rangDe(b) || a.numero - b.numero).map(texteLigne);
  }
  return { brouillon: journal.brouillon, rang, lignes: dites.slice(0, max), autres: Math.max(0, dites.length - max) };
}

/** Texte joint au message de l'analyste (section 13), ou null s'il n'y a rien à dire. */
export function texteDesSaisies({ lignes = [], autres = 0 } = {}) {
  if (!lignes.length) return null;
  return `Depuis votre dernière conversation, l'analyste a modifié directement :\n${lignes.map((l) => `- ${l}`).join('\n')}${autres ? `\net ${autres} autre${autres > 1 ? 's' : ''} : lisez le brouillon` : ''}`;
}

/** Résumés de l'étape (changements depuis l'étape dont elle part), ou null si cet état n'a pas été gardé. */
function changementsDeLEtape(dossierProjet, fiche, precedente, apres, catalogue) {
  const depart = etatGarde(dossierProjet, fiche, precedente, catalogue);
  return depart ? comparer(depart, apres).map((c) => c.resume) : null;
}

/** Étape active la plus récente du brouillon (celle dont part la suivante), ou null (étape 0). */
const derniereActive = (fiche) => (fiche.etapes ?? []).filter((e) => e.statut !== 'annulée').reduce((a, b) => (!a || b.numero > a.numero ? b : a), null);

/**
 * Pose, dans la transaction `tx`, une étape « Modifications hors des étapes » quand la copie de travail `avant` (lue
 * avant une saisie ou une acceptation, d'empreinte `empreinteAvant`) n'est plus dans l'état gardé de l'étape
 * courante : elle a été retouchée hors de l'outillage. L'étape part de l'étape courante, a pour état la copie
 * telle quelle (`copierDuDisque` : copiée du disque, quand la transaction a déjà préparé des écritures sous la
 * copie), et pour changements ceux de la retouche. Rend l'étape posée, ou null si la copie n'a pas été retouchée.
 */
export function poserEtapeHorsOutillage(tx, dossierProjet, fiche, { avant, empreinteAvant, catalogue, date = new Date().toISOString(), copierDuDisque = false }) {
  const courante = derniereActive(fiche);
  const precedente = courante?.numero ?? 0;
  const attendue = courante ? courante.empreinte : fiche.empreinteOuverture;
  let retouchee;
  if (attendue) retouchee = attendue !== empreinteAvant;
  else {
    // Fiche d'avant ces empreintes : l'état gardé de l'étape courante, comparé fichier par fichier.
    const garde = etatGarde(dossierProjet, fiche, precedente, catalogue);
    retouchee = garde ? fichiersTouches(garde, avant).length > 0 : false;
  }
  if (!retouchee) return null;
  const { copie } = chemins(dossierProjet);
  const numero = Math.max(0, ...(fiche.etapes ?? []).map((e) => e.numero)) + 1;
  if (copierDuDisque) tx.placerDossier(dossierEtape(dossierProjet, numero), (temporaire) => copierSansCaches(copie, temporaire));
  else tx.copierDossier(copie, dossierEtape(dossierProjet, numero));
  const changements = changementsDeLEtape(dossierProjet, fiche, precedente, avant, catalogue);
  const etape = {
    numero, precedente, proposition: null, horsOutillage: true, demande: DEMANDE_HORS, source: SOURCE_HORS, date,
    changements: changements ?? [], ...(changements ? {} : { changementsInconnus: true }), empreinte: empreinteAvant, statut: 'active',
  };
  fiche.etapes = [...(fiche.etapes ?? []), etape];
  // L'état de cette étape est la copie lue : la saisie qui suit en part sans le relire.
  ETATS.set(`${dossierProjet}|${fiche.id}|${numero}|${catalogue ?? ''}`, avant);
  return etape;
}

/**
 * Enregistre une saisie dans la transaction ouverte `tx` (verrou détenu, brouillon ouvert) : fichiers changés de la
 * copie, étape « Saisies directes » complétée (ou ouverte, en clôturant une étape de saisies que l'état de la copie
 * a dépassée), ligne du journal et contenus d'avant et d'après, fiche du brouillon. `avant` : la copie relue sous le
 * verrou ; `apres` : son état après l'opération. Rend { fiche, etape, ligne }.
 */
export function enregistrerSaisie(tx, dossierProjet, { fiche, avant, apres, empreinteAvant, empreinteApres, operation, suite = null, element, libelle, resumes, resumesAssistant = null, catalogue, ecriture, date = new Date().toISOString() }) {
  const { copie, meta, journal: cheminJournal, contenus } = chemins(dossierProjet);
  const touches = fichiersTouches(avant, apres);
  const ressources = ressourcesTouchees(avant, apres);
  const journal = lireJournal(dossierProjet, fiche);
  let etape = etapeDeSaisiesOuverte(fiche, empreinteAvant);
  // Copie retouchée hors de l'outillage depuis l'étape courante : la retouche devient une étape à part, posée
  // avant que la saisie n'écrive (relecture de l'étape 9) ; la nouvelle étape de saisies en part.
  if (!etape) {
    cloreEtapeDeSaisies(fiche, 'ecriture', date);
    poserEtapeHorsOutillage(tx, dossierProjet, fiche, { avant, empreinteAvant, catalogue, date });
  }
  const ecrireDans = (base) => {
    for (const rel of touches) {
      if (apres.fichiers.has(rel)) tx.ecrireJson(join(base, rel), apres.fichiers.get(rel));
      else tx.supprimer(join(base, rel));
    }
    for (const rel of ressources) {
      if (apres.ressources?.has(rel)) tx.ecrire(join(base, rel), apres.ressources.get(rel).octets);
      else tx.supprimer(join(base, rel));
    }
  };
  ecrireDans(copie);
  if (etape) {
    // L'état gardé de l'étape est celui de la copie avant cette saisie : il reçoit les mêmes fichiers.
    ecrireDans(dossierEtape(dossierProjet, etape.numero));
  } else {
    // Une étape de saisies dépassée par une écriture venue d'ailleurs est close (ci-dessus) ; la nouvelle part de
    // l'étape courante (celle des modifications hors des étapes, s'il en a été posé une).
    const actives = (fiche.etapes ?? []).filter((e) => e.statut !== 'annulée');
    const precedente = actives.length ? actives.reduce((a, b) => (b.numero > a.numero ? b : a)).numero : 0;
    const numero = Math.max(0, ...(fiche.etapes ?? []).map((e) => e.numero)) + 1;
    tx.copierDossier(copie, dossierEtape(dossierProjet, numero));
    etape = { numero, precedente, proposition: null, saisies: true, demande: DEMANDE_SAISIES, source: SOURCE_SAISIES, date, changements: [], empreinte: null, statut: 'active' };
    fiche.etapes = [...(fiche.etapes ?? []), etape];
  }
  const changements = changementsDeLEtape(dossierProjet, fiche, etape.precedente, apres, catalogue);
  // Plusieurs personnes ont pu se relayer dans l'étape : elle porte la dernière, chaque ligne la sienne.
  Object.assign(etape, { date, ...champActeur(), changements: changements ?? [], empreinte: empreinteApres, ...(changements ? {} : { changementsInconnus: true }) });
  // Toute nouvelle saisie vide la pile de refaire (section 10).
  for (const l of journal.lignes) if (l.refaisable) delete l.refaisable;
  const numero = journal.lignes.reduce((n, l) => Math.max(n, l.numero), 0) + 1;
  const rang = avancer(journal);
  const ligne = {
    numero, rang, rangActif: rang, date, etape: etape.numero, element, libelle, operation, ...(suite?.length ? { suite } : {}), resumes, ...(resumesAssistant ? { resumesAssistant } : {}), ecriture, ...champActeur(),
    fichiers: [
      ...touches.map((rel) => ({ fichier: rel, avant: empreinteFichier(avant, rel), apres: empreinteFichier(apres, rel) })),
      ...ressources.map((rel) => ({ fichier: rel, ressource: true, avant: empreinteRessource(avant, rel), apres: empreinteRessource(apres, rel) })),
    ],
    statut: 'active',
  };
  journal.lignes.push(ligne);
  etape.lignes = journal.lignes.filter((l) => l.etape === etape.numero).length;
  tx.ecrireJson(join(contenus, `${numero}.json`), {
    avant: Object.fromEntries(touches.map((rel) => [rel, avant.fichiers.get(rel) ?? null])),
    apres: Object.fromEntries(touches.map((rel) => [rel, apres.fichiers.get(rel) ?? null])),
    // Ressources : leur présence d'avant et d'après ; les octets sont gardés à côté (saisies/<n>.ressources/).
    ...(ressources.length ? {
      ressources: {
        avant: Object.fromEntries(ressources.map((rel) => [rel, empreinteRessource(avant, rel)])),
        apres: Object.fromEntries(ressources.map((rel) => [rel, empreinteRessource(apres, rel)])),
      },
    } : {}),
  });
  for (const rel of ressources) {
    for (const [sens, espace] of [['avant', avant], ['apres', apres]]) {
      if (espace.ressources?.has(rel)) tx.ecrire(cheminOctetsGardes(dossierProjet, numero, sens, rel), espace.ressources.get(rel).octets);
    }
  }
  tx.ecrireJson(cheminJournal, { format: FORMAT_JOURNAL, brouillon: fiche.id, rang: journal.rang, lignes: journal.lignes });
  fiche.journal = (fiche.journal ?? 0) + 1;
  tx.ecrireJson(meta, fiche);
  return { fiche, etape, ligne };
}

/** Refus d'annuler ou de refaire (rien n'est écrit) ; `code` : saisie-absente, saisie-depassee. */
export class RefusSaisie extends Error {
  constructor(message, code, details = null) { super(message); this.name = 'RefusSaisie'; this.code = code; if (details?.pile) this.pile = details.pile; }
}

/**
 * Annule (sens « annuler ») ou refait (« refaire ») une saisie de l'étape « Saisies directes » ouverte, dans la
 * transaction `tx` : chaque fichier touché doit avoir encore l'empreinte d'après (d'avant, pour refaire), sinon le
 * refus dit de revenir plutôt à une étape. Les fichiers reprennent leur contenu d'avant (d'après), l'état gardé de
 * l'étape aussi, ses changements sont recalculés et la ligne est marquée. `copie` : la copie relue sous le verrou.
 * Avec `numero` (la saisie que montrait le bouton), refus pile-changee si la saisie visée est une autre ; avec
 * `brouillon` (l'identifiant du brouillon que montrait la page), refus pile-changee s'il n'est plus le brouillon
 * ouvert : les numéros des saisies recommencent à 1 dans chaque brouillon, une page restée sur un brouillon publié ne
 * défait jamais une saisie du suivant (relecture de l'étape 9).
 * Rend { fiche, etape, ligne, apres } (`apres` : la copie après l'annulation).
 */
export function defaireOuRefaire(tx, dossierProjet, { sens, numero = null, brouillon = null, fiche, copie, empreinteCopie, empreinteDe, catalogue, date = new Date().toISOString() }) {
  const etape = etapeDeSaisiesOuverte(fiche, empreinteCopie);
  const journal = lireJournal(dossierProjet, fiche);
  if (brouillon !== null && brouillon !== undefined && brouillon !== fiche.id) {
    const verbe = sens === 'annuler' ? 'annulé' : 'refait';
    throw new RefusSaisie(`le brouillon que vous voyiez a été publié ou abandonné, et un autre est ouvert : rien n'est ${verbe}`, 'pile-changee', { pile: pileDesSaisies(journal, etape) });
  }
  if (!etape) throw new RefusSaisie(`aucune étape de saisies directes n'est en cours : ${sens === 'annuler' ? 'revenez plutôt à une étape' : 'rien à refaire'}`, 'saisie-absente');
  const ligne = sens === 'annuler' ? saisieAAnnuler(journal, etape) : saisieARefaire(journal, etape);
  if (!ligne) throw new RefusSaisie(sens === 'annuler' ? 'aucune saisie à annuler dans l\'étape en cours' : 'aucune saisie à refaire', 'saisie-absente');
  // Garde de la saisie visée (section 10) : celle que montrait le bouton ; une saisie faite entre-temps (autre
  // onglet, redessin reporté) n'est jamais annulée à la place de celle que l'analyste voyait.
  if (numero !== null && numero !== undefined && ligne.numero !== numero) {
    const verbe = sens === 'annuler' ? 'annulé' : 'refait';
    throw new RefusSaisie(`la dernière saisie n'est plus celle que vous voyiez : rien n'est ${verbe} ; c'est maintenant « ${ligne.resumes.join(' ; ') || ligne.libelle} »`, 'pile-changee', { pile: pileDesSaisies(journal, etape) });
  }
  const contenus = lireContenus(dossierProjet, ligne.numero);
  if (!contenus) throw new RefusSaisie(`le contenu d'avant de la saisie ${ligne.numero} n'a pas été gardé : revenez plutôt à une étape`, 'saisie-depassee');
  const attendu = sens === 'annuler' ? 'apres' : 'avant';
  const vise = sens === 'annuler' ? contenus.avant : contenus.apres;
  if (ligne.fichiers.some((f) => empreinteDuTouche(copie, f) !== f[attendu])) {
    throw new RefusSaisie(`« ${ligne.libelle} » a changé depuis cette saisie : revenez plutôt à une étape`, 'saisie-depassee');
  }
  const { copie: dossierCopie, meta, journal: cheminJournal } = chemins(dossierProjet);
  const apres = { ...copie, fichiers: new Map(copie.fichiers), ...(copie.ressources ? { ressources: new Map(copie.ressources) } : {}) };
  const sensVise = sens === 'annuler' ? 'avant' : 'apres';
  for (const [rel, empreinte] of Object.entries(contenus.ressources?.[sensVise] ?? {})) {
    let octets = null;
    if (empreinte !== null) {
      octets = lireOctets(cheminOctetsGardes(dossierProjet, ligne.numero, sensVise, rel));
      if (!octets) throw new RefusSaisie(`le contenu d'${sensVise === 'avant' ? 'avant' : 'après'} de la ressource « ${rel} » n'a pas été gardé : revenez plutôt à une étape`, 'saisie-depassee');
    }
    for (const base of [dossierCopie, dossierEtape(dossierProjet, etape.numero)]) {
      if (octets === null) tx.supprimer(join(base, rel));
      else tx.ecrire(join(base, rel), octets);
    }
    if (!apres.ressources) apres.ressources = new Map();
    if (octets === null) apres.ressources.delete(rel);
    else apres.ressources.set(rel, entreeDeRessource(octets));
  }
  for (const [rel, doc] of Object.entries(vise)) {
    for (const base of [dossierCopie, dossierEtape(dossierProjet, etape.numero)]) {
      if (doc === null) tx.supprimer(join(base, rel));
      else tx.ecrireJson(join(base, rel), doc);
    }
    if (doc === null) apres.fichiers.delete(rel);
    else apres.fichiers.set(rel, doc);
  }
  const changements = changementsDeLEtape(dossierProjet, fiche, etape.precedente, apres, catalogue);
  Object.assign(etape, { date, changements: changements ?? [], empreinte: empreinteDe(apres) });
  const rang = avancer(journal);
  if (sens === 'annuler') {
    Object.assign(ligne, { statut: 'annulée', annulee: { date, par: 'annuler' }, refaisable: true, rang });
  } else {
    Object.assign(ligne, { rang, rangActif: rang });
    ligne.statut = 'active';
    delete ligne.annulee;
    delete ligne.refaisable;
    ligne.refaite = [...(ligne.refaite ?? []), date];
  }
  tx.ecrireJson(cheminJournal, journal);
  fiche.journal = (fiche.journal ?? 0) + 1;
  tx.ecrireJson(meta, fiche);
  return { fiche, etape, ligne, apres };
}

/**
 * Retour à une étape (brouillon.js) : les saisies des étapes annulées sont marquées « annulées » (par le retour),
 * dans la transaction `tx`. Sans effet sans journal.
 */
export function annulerSaisiesDesEtapes(tx, dossierProjet, fiche, numeros, { date, retour }) {
  if (!numeros.size) return;
  const journal = lireJournal(dossierProjet, fiche);
  let change = false;
  for (const l of journal.lignes) {
    if (!numeros.has(l.etape) || (l.statut !== 'active' && !l.refaisable)) continue;
    if (l.statut === 'active') Object.assign(l, { statut: 'annulée', annulee: { date, par: 'retour', retour }, rang: avancer(journal) });
    delete l.refaisable;
    change = true;
  }
  if (change) tx.ecrireJson(chemins(dossierProjet).journal, journal);
}

/** Journal archivé avec la fiche à la publication ou à l'abandon : ses lignes, sans les contenus (.defar/brouillons/<id>.saisies.json). */
export function archiverJournal(tx, dossierProjet, fiche) {
  const journal = lireJournal(dossierProjet, fiche);
  if (!journal.lignes.length) return;
  tx.ecrireJson(join(dossierProjet, '.defar', 'brouillons', `${fiche.id}.saisies.json`), journal);
}

/**
 * Clôt, dans la transaction `tx`, l'étape « Saisies directes » en cours du brouillon ouvert (demande de revue d'une
 * proposition, décision 2) ; sans effet sans brouillon ou sans étape de saisies ouverte.
 */
export function cloreSaisiesEnCours(tx, dossierProjet, par, date = new Date().toISOString()) {
  const { meta } = chemins(dossierProjet);
  const texte = lireTexte(meta);
  if (!texte) return false;
  const fiche = JSON.parse(texte);
  if (!cloreEtapeDeSaisies(fiche, par, date)) return false;
  tx.ecrireJson(meta, fiche);
  return true;
}
