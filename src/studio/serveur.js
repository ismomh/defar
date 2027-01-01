// Studio de l'analyste (docs/studio.md, « Ce qui est fait ») : un serveur HTTP local qui montre le projet
// et les propositions (de l'assistant par le serveur MCP, ou saisies ici), et où l'analyste décide.
// node:http sans framework ; la page est servie telle quelle, sans étape de construction, et dessinée
// avec les composants wf (CDN à la version du registre, ou copie locale).
//
// Sécurité minimale : écoute sur 127.0.0.1 seulement, en-tête Host vérifié (contre le rebond DNS), jeton
// aléatoire par lancement exigé par toute l'API (en-tête X-Defar-Jeton, ou ?jeton= dans l'adresse) ; le flux
// poussé (GET /api/flux, Server-Sent Events) n'accepte que l'en-tête ou un ticket à usage unique (flux.js).
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { acteurCourant, avecActeur, ENTETE_ACTEUR, lireActeur } from '../acteur.js';
import { ErreurEcriture, existe, transaction } from '../ecriture.js';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { elementDeLaFiche, ouvrirSession, SaisieDepassee } from '../assistant/outils.js';
import { RefusSaisie } from '../assistant/saisies.js';
import { appliquerOperations, ErreurEdition } from '../edition.js';
import { empreinteEspace } from '../assistant/propositions.js';
import { DemandeInvalide, preparerEcran } from './creation-ecran.js';
import { composerLaGeneration, preparerLaGeneration, resultatDeLaGeneration } from './generation.js';
import { ecrireModelesDeLOrganisation, fichierDeLOrganisation, lireModelesDeLOrganisation } from '../modeles-organisation.js';
import { modeleDuCycle, modelesProposes, MODELES_FOURNIS } from '../modeles-cycle.js';
import { essayerRegle, scenarioDUneRegle, vocabulaireDeRegle } from './essai-regle.js';
import { copierEcran, ecransACorriger, reglagesDeLEcran } from './reglages-ecran.js';
import { contenuElement, empreinteDocument, empreinteDossier, empreinteElement } from '../empreintes.js';
import { annoterBrouillon, changementsDuBrouillon, dossierBrouillon, ecartHorsEtapes, etapeCourante, etapesActives, historiqueBrouillons, noterRevueBrouillon } from '../assistant/brouillon.js';
import { ouvrirEspace } from '../espace.js';
import { journalDesRenommages, relectureDuBrouillon } from './revue-brouillon.js';
import { dossierDeLApplication } from './dossier.js';
import { vueMiseAJour } from './mise-a-jour.js';
import { deciderAVenir, deposerRepetition, ErreurMiseAJour, miseAJourAVenir, preparerVersion, rouvrirPreparation, versionEnService, versionsArchivees } from '../mise-a-jour/versions.js';
import { ErreurDecision } from '../mise-a-jour/decisions.js';
import { comparer as comparerVersions, lireVersion } from '../versions.js';
import { creerMoteurIA } from '../assistant/moteurs/index.js';
import { AIDES_MODES, LIBELLES_MODES, MODES } from '../assistant/outils-mcp.js';
import { ConversationEnCours, creerConversations } from './conversation.js';
import { vuesMetier } from './vues.js';
import { composerRevue } from './blocs-revue.js';
import { creerRejeu, effetsSurLeJeuDEssai } from './rejeu.js';
import { apercuEcran, apercuUtilisateur, contexteDExecution, galerieDesEcrans, modeleResolu, revueParEcran, vignetteDEcran } from './apercu.js';
import { essaiDeLaReprise } from './fiche-reprise.js';
import { choixDeLHistorique, historiqueALaFinDuScenario } from './apercu-historique.js';
import { expliquerDroit } from './explication.js';
import { choixDeCreation, essayerTraitement, exemplesDuFormat } from './fiche-automatisme.js';
import { arbreDesStructures, modeleAvecStructures, personneDuJeuDEssai } from './structures.js';
import { decrireElement, ElementInconnu } from './modele.js';
import { elementDemande, ElementIntrouvable, ficheElement, SORTES_FICHE } from './fiches.js';
import { octetsDeLApparence } from './fiche-application.js';
import { restes, suitesDe } from './suites.js';
import { verificationPartagee } from './verification.js';
import { schemaDuModele, SchemaInconnu } from './graphes.js';
import { SORTES_RECHERCHE, chercher, compteursParModule, elementsDuModele, indexDuModele, scenariosDuModele } from './index-modele.js';
import { elementVise, indexDesUtilisations, segmentsDuPointeur } from '../utilisations.js';
import { sorteDeFichier } from '../references.js';
import { avecCorrections, menageDe } from './corrections.js';
import { lireDesLignes, lireLExistant, preparerObjet } from './depuis-existant.js';
import { lireLeDocument } from './lire-texte.js';
import { ecartsDuBesoin, suggestionsPour } from './suggestions-besoin.js';
import { copiePossible, preparerCopie } from './copie-fonctionnalite.js';
import { etatDuBesoin, jouerLesScenarios } from './besoin.js';
import { ouvrirEssai } from './essai-suivi.js';
import { pourLaPage, pourquoi, QuestionInvalide } from './pourquoi.js';
import { etapesDesGestes, fonctionnaliteDesGestes } from './gestes-essai.js';
import { creerPassages } from './passages.js';
import { vocabulaireDuScenario } from './vocabulaire-scenario.js';
import { phrasesDuPassage, phrasesDuScenario, transitionsDesScenarios } from './phrases-scenario.js';
import { fichierDuNouveau, nouveauConstruit, PAGE_NOUVELLE, pageNouveau, POLITIQUE_NOUVEAU } from './nouveau.js';
import { pageAConstruire } from './page.js';
import { nomFichierRevue, nomFichierRevueBrouillon, pageDeRevue, pageDeRevueBrouillon, POLITIQUE } from './revue.js';
import { creerBons, RefusBon } from './bon.js';
import { nomFichierBon, pageDuBon } from './bon-page.js';
import { bonEnMarkdown } from '../fabrication/bon.js';
import { idsTenusAEcart, masquerProposition } from '../assistant/scenarios.js';
import { creerDiffuseur, creerTickets, creerVeille } from './flux.js';
import { decrireLieu, lecteurEspace } from '../lieux.js';
import { anomaliesEnMots, enMots, nomsDuProjet } from './en-mots.js';
import { capaciteActive, etatDesCapacites } from '../capacites.js';
import { lireCatalogueDisponible } from '../projet.js';
import { tableDesTypes } from '../operations-types.js';
import { ErreurDepot, deposer } from '../depots.js';
import { SORTES_DE_RESSOURCES, tailleLisible } from '../ressources.js';
import { champsDifferents, empreintesDuDocument, lecteurDEspace, rendreALaFinDuScenario } from '../approbation.js';
import { choixDeLApercu } from './fiche-document.js';

const ICI = new URL('.', import.meta.url);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const TAILLE_MAX = 2 * 1024 * 1024;
/** Studio Web : essais gardés à la fois pour un projet, un par personne. */
const ESSAIS_MAX = 10;

const fermerServeur = (s) => {
  const ferme = new Promise((ok) => s.close(ok));
  s.closeAllConnections?.();
  return ferme;
};

class ErreurHttp extends Error {
  /** `details` : champs ajoutés au corps de la réponse d'erreur (code, fiche à jour…). */
  constructor(status, message, details = null) { super(message); this.status = status; this.details = details; }
}

/** Élément à ouvrir pour une anomalie : celui du modèle, ou l'exigence et l'hypothèse de la page « Besoin ». */
function elementDe(espace, fichier, chemin) {
  if (fichier !== 'requirements.json') return elementVise(espace, fichier, chemin);
  const [liste, rang] = segmentsDuPointeur(chemin);
  const nom = espace.fichiers.get(fichier)?.[liste]?.[rang]?.id;
  return nom ? { sorte: liste === 'requirements' ? 'exigence' : 'hypothese', nom } : { sorte: 'besoin', nom: 'besoin' };
}

// ---- Saisies directes (docs/conception-edition-directe.md, décisions 1, 2, 6, 7, 9, 12 et 16 ; sections 5, 10 et 13)

/** Élément d'une saisie (celui de la fiche ouverte) : une sorte de fiche, une énumération ou le besoin ; 400 sinon. */
const NOM_SAISIE = /^[A-Za-z0-9_-]{1,120}$/;
function elementDeSaisie(e, quoi = 'l\'élément de la fiche ouverte') {
  if (!e || typeof e !== 'object' || Array.isArray(e)) throw new ErreurHttp(400, `saisie : ${quoi} est attendu ({ sorte, module, nom, … })`);
  if (e.sorte === 'besoin') return { sorte: 'besoin', nom: 'besoin' };
  if (e.sorte === 'enumeration') {
    for (const cle of ['module', 'nom']) if (typeof e[cle] !== 'string' || !NOM_SAISIE.test(e[cle])) throw new ErreurHttp(400, `élément demandé : « ${cle} » manquant ou illisible`);
    return { sorte: 'enumeration', module: e.module, nom: e.nom };
  }
  if (e.sorte === 'membre') {
    for (const cle of ['module', 'entite', 'nom']) if (typeof e[cle] !== 'string' || !NOM_SAISIE.test(e[cle])) throw new ErreurHttp(400, `élément demandé : « ${cle} » manquant ou illisible`);
    return { sorte: 'membre', module: e.module, entite: e.entite, nom: e.nom };
  }
  try { return elementDemande(e); } catch (x) {
    if (x instanceof ElementInconnu) throw new ErreurHttp(400, x.message);
    throw x;
  }
}

/** Noms des sortes d'éléments qui en citent un autre (« Utilisé par 4 écrans et 2 règles »). */
const NOMS_DES_SORTES = {
  ecran: ['écran', 'écrans'], cycle: ['cycle de vie', 'cycles de vie'], regle: ['règle', 'règles'], role: ['rôle', 'rôles'],
  roleApplicatif: ['rôle applicatif', 'rôles applicatifs'], entite: ['entité', 'entités'], automatisme: ['automatisme', 'automatismes'],
  abonnement: ['abonnement', 'abonnements'], evenement: ['événement', 'événements'], notification: ['notification', 'notifications'],
  parametre: ['paramètre', 'paramètres'], fonctionnalite: ['fonctionnalité', 'fonctionnalités'], module: ['module', 'modules'],
  application: ['réglage de l\'application', 'réglages de l\'application'], exigence: ['exigence', 'exigences'], hypothese: ['hypothèse', 'hypothèses'],
  scenario: ['scénario', 'scénarios'], donnees: ['jeu de données', 'jeux de données'], jeuEssai: ['jeu d\'essai', 'jeux d\'essai'],
  provenance: ['fichier de provenance', 'fichiers de provenance'],
};
const enListeEt = (v) => (v.length <= 1 ? v.join('') : `${v.slice(0, -1).join(', ')} et ${v.at(-1)}`);
const nombreDe = (n, [un, plusieurs]) => `${n} ${n > 1 ? plusieurs : un}`;

/** « Utilisé par » d'un élément, compté par sorte : { total, parSorte: [{ sorte, nombre }], texte }. */
function utilisePar(lignes) {
  const parSorte = new Map();
  for (const l of lignes) parSorte.set(l.source.sorte, (parSorte.get(l.source.sorte) ?? 0) + 1);
  const ordre = Object.keys(NOMS_DES_SORTES);
  const tri = [...parSorte].sort(([a], [b]) => ((ordre.indexOf(a) + 1 || 99) - (ordre.indexOf(b) + 1 || 99)));
  return {
    total: lignes.length,
    parSorte: tri.map(([sorte, nombre]) => ({ sorte, nombre })),
    texte: lignes.length ? `Utilisé par ${enListeEt(tri.map(([sorte, n]) => nombreDe(n, NOMS_DES_SORTES[sorte] ?? ['élément', 'éléments'])))}` : 'Utilisé par aucun élément',
  };
}

/**
 * Anomalies qu'aucune surface de saisie ne saura corriger (décision 6) : celles du jeu d'essai, des scénarios, des
 * jeux de données, des événements, des notifications, des abonnements et de la provenance (section 18), comptées
 * par ce qu'il faudra corriger (un persona, un scénario…) ; { groupes: [{ genre, nombre }], texte } ou null.
 */
const HORS_SURFACES = {
  persona: ['persona du jeu d\'essai', 'personas du jeu d\'essai'], trial: ['jeu d\'essai', 'jeux d\'essai'],
  scenarios: ['scénario', 'scénarios'], data: ['jeu de données', 'jeux de données'], events: ['événement', 'événements'],
  notifications: ['notification', 'notifications', 'f'], subscriptions: ['abonnement', 'abonnements'], provenance: ['fichier de provenance', 'fichiers de provenance'],
};
function horsSurfaces(anomalies) {
  const groupes = new Map();
  for (const a of anomalies) {
    const { sorte } = sorteDeFichier(a.fichier ?? '');
    if (!sorte || !HORS_SURFACES[sorte]) continue;
    const seg = segmentsDuPointeur(a.chemin);
    const genre = sorte === 'trial' && seg[0] === 'personas' && seg[1] ? 'persona' : sorte;
    const id = genre === 'persona' ? seg[1] : sorte === 'scenarios' && seg[0] === 'scenarios' ? `${a.fichier}|${seg[1]}` : `${a.fichier}|${sorte === 'trial' ? '' : seg[0] ?? ''}|${sorte === 'trial' ? '' : seg[1] ?? ''}`;
    if (!groupes.has(genre)) groupes.set(genre, new Set());
    groupes.get(genre).add(id);
  }
  if (!groupes.size) return null;
  const liste = [...groupes].map(([genre, ids]) => ({ genre, nombre: ids.size }));
  const total = liste.reduce((n, g) => n + g.nombre, 0);
  const feminin = liste.every((g) => HORS_SURFACES[g.genre][2] === 'f');
  const accord = `${total > 1 ? 'devront' : 'devra'} être corrigé${feminin ? 'e' : ''}${total > 1 ? 's' : ''}`;
  return { groupes: liste, texte: `${enListeEt(liste.map((g) => nombreDe(g.nombre, HORS_SURFACES[g.genre])))} ${accord} par l'assistant` };
}

/** Dossier d'une copie locale de wf (contient wf.js et wf.css, à la racine ou dans lib/), ou null. */
export function libWfLocale(dossier) {
  if (!dossier) return null;
  const d = resolve(dossier);
  return [join(d, 'lib'), d].find((x) => existsSync(join(x, 'wf.js')) && existsSync(join(x, 'wf.css'))) ?? null;
}

/** Fichier d'un dossier servi, sans sortir du dossier ; null si absent. */
function fichierSous(racine, relatif) {
  let rel;
  try { rel = decodeURIComponent(relatif); } catch { return null; }
  const chemin = normalize(join(racine, rel));
  if (chemin !== racine && !chemin.startsWith(racine + sep)) return null;
  if (!existsSync(chemin)) return null;
  const final = statSync(chemin).isDirectory() ? join(chemin, 'index.html') : chemin;
  return existsSync(final) ? final : null;
}

/**
 * Empreinte du catalogue : chemins, tailles et dates des fichiers de son dossier (empreinteDossier). La validation
 * lit le catalogue sur le disque : elle n'est gardée que tant qu'il ne change pas non plus.
 */
const empreinteCatalogue = (dossier) => empreinteDossier(dossier);

/**
 * Analyse d'un état du modèle (docs/conception-studio-echelle.md, décision 5) : validation, relevé, capacités,
 * vues et opérations des types, éléments de l'index et compteurs par module, anomalies avec leur lieu et l'élément
 * qu'elles désignent. Calculée une fois par empreinte de l'espace et du catalogue : GET /api/projet ne revalide
 * le projet que si l'une des deux a changé.
 */
async function analyser(espace) {
  const app = espace.fichiers.get('app.json') ?? {};
  // Projet chargé et vérifié, partagé avec l'aperçu (verification.js).
  const { valide, anomalies, releve } = await verificationPartagee(espace);
  // Capacités (docs/conception-capacites.md, décision 6 et section 9) : la carte « Capacités du projet », les vues
  // et les opérations des types des seules capacités activées (déclarées dans modules.catalog).
  const disponibles = lireCatalogueDisponible(espace.catalogue);
  const declares = new Set((app.modules?.catalog ?? []).map((c) => c?.name));
  const typesActifs = new Set([...declares].flatMap((n) => disponibles[n]?.elementTypes ?? []));
  const operationsTypes = [...tableDesTypes(espace.catalogue).operations.values()]
    .filter((o) => declares.has(o.module))
    .map((o) => ({ nom: o.nom, label: o.label ?? o.nom, module: o.module, type: o.type, capacite: disponibles[o.module]?.activation?.label ?? null }));
  const elements = elementsDuModele(espace);
  const lire = lecteurEspace(espace);
  const noms = nomsDuProjet(espace.fichiers);
  return {
    valide,
    releve,
    elements,
    capacites: etatDesCapacites({ app, releve, disponibles }),
    differees: releve.differees.length,
    // Portées sans effet (relevé du cloisonnement, docs/conception-cloisonnement.md) : rôle à portée qui ne touche
    // aucune entité cloisonnée ; la portée demande pourtant la capacité d'exécution dataScope/1.
    porteesSansEffet: (releve.porteesSansEffet ?? []).map(({ role, scope, fichier }) => ({ role, scope, fichier })),
    // Vues du groupe « Modèle » qu'une capacité activée fournit : le menu masque les autres quand le modèle
    // n'en décrit aucun élément (clients/studio/src/cadre/menu.ts).
    // « Structures » (docs/conception-studio-echelle.md, décision 12) : présente si la capacité organization est
    // activée ou si un rôle porte for ou scope ; « Paramètres » se compte dans l'index (un paramètre au moins).
    // « Documents » (docs/conception-documents.md, étape 7) : présente si la capacité documents est activée ou si le
    // modèle déclare un document (compté dans l'index). « Reprises » (docs/conception-reprise.md, étape 5) : de même
    // avec la capacité import.
    vues: { cycles: typesActifs.has('workflow'), automatismes: [...typesActifs].some((t) => t !== 'workflow'), ...(modeleAvecStructures(espace) ? { structures: true } : {}), ...(capaciteActive(app, 'documents') ? { documents: true } : {}), ...(capaciteActive(app, 'import') ? { reprises: true } : {}) },
    operationsTypes,
    compteurs: compteursParModule(elements),
    anomalies: anomalies.map(({ gravite, code, fichier, chemin, message }) => {
      const element = elementDe(espace, fichier, chemin);
      // Fichier illisible (espace tolérant) : le message en français, sans celui du parseur.
      const illisible = code === 'json-illisible' ? espace.illisibles?.get(fichier) : null;
      // Un fichier illisible n'a pas d'élément à ouvrir : son lieu reste un texte.
      const dite = illisible ? { message: `${illisible.message}.`, lieu: decrireLieu(fichier, chemin, lire) } : enMots({ code, fichier, chemin, message }, lire, noms);
      return { gravite, code, fichier, chemin, message: dite.message, lieu: dite.lieu, ...(dite.technique ? { technique: dite.technique } : {}), ...(element && !illisible ? { element } : {}) };
    }),
  };
}

/**
 * Résumé du projet pour la page (GET /api/projet), réduit aux compteurs et à l'état : cible, brouillon, besoin,
 * application, capacités, vues et opérations des types, compteurs par module, état de validation (valide, nombres
 * d'erreurs et d'avertissements) et empreinte de l'espace. Les listes d'éléments sont dans l'index du modèle
 * (GET /api/modele/index), les anomalies sur leur route (GET /api/anomalies).
 */
function resumerPourLaPage(espace, session, analyse, empreinte, bon = null) {
  const app = espace.fichiers.get('app.json') ?? {};
  const exigences = espace.fichiers.get('requirements.json');
  const brouillon = session.brouillon();
  // Annuler et refaire de l'étape « Saisies directes » en cours (sans les lignes du journal).
  const saisies = brouillon ? (({ etape, annuler, refaire }) => ({ etape, annuler, refaire }))(session.journalDesSaisies({ empreinte })) : null;
  const manques = [
    ...(app.menu?.length ? [] : ['menu']), ...(app.auth ? [] : ['connexion']),
    ...(Object.keys(espace.fichiers.get('trial.json')?.personas ?? {}).length ? [] : ['personnes']),
  ];
  return {
    cible: session.cible(),
    brouillon: brouillon ? { id: brouillon.id, nom: brouillon.nom, ouvert: brouillon.ouvert, propositions: brouillon.propositions, etapes: (brouillon.etapes ?? []).filter((e) => e.statut !== 'annulée').length, saisies } : null,
    // Besoin (requirements.json) : compteurs du menu et de la vue d'ensemble ; null sans besoin décrit.
    besoin: exigences ? {
      exigences: (exigences.requirements ?? []).length,
      hypotheses: (exigences.assumptions ?? []).length,
      aConfirmer: (exigences.assumptions ?? []).filter((h) => (h.status ?? 'toConfirm') === 'toConfirm').length,
    } : null,
    app: { nom: app.name ?? null, label: app.label ?? app.name ?? null, version: app.version ?? null, catalogue: (app.modules?.catalog ?? []).map((c) => c.name) },
    // Ce qui manque pour que l'application s'ouvre et s'essaie (« Par où commencer ») ; absent quand rien ne manque.
    ...(manques.length ? { manques } : {}),
    empreinte,
    // Dernier bon de livraison (bon.js) : présent seulement si le projet en a un, ou si une fabrication est en cours.
    ...(bon ? { bon } : {}),
    compteurs: analyse.compteurs,
    // Capacités sans leurs champs nuls (version et contrainte d'une capacité du noyau, description absente) ni leur
    // description (lue par l'assistant, projet_resume, jamais par la page) : la carte ne les lit pas, et la taille de la
    // réponse a sa cible (tests/studio-echelle/cibles.js, api.projet.octets).
    capacites: analyse.capacites.map((c) => Object.fromEntries(Object.entries(c).filter(([k, v]) => v !== null && k !== 'description'))),
    differees: analyse.differees,
    porteesSansEffet: analyse.porteesSansEffet,
    vues: analyse.vues,
    operationsTypes: analyse.operationsTypes,
    validation: {
      valide: analyse.valide,
      erreurs: analyse.anomalies.filter((a) => a.gravite === 'erreur').length,
      avertissements: analyse.anomalies.filter((a) => a.gravite !== 'erreur').length,
    },
  };
}

/**
 * Vues servies à la page. Une proposition décidée garde les vues de ce jour-là : celles d'avant la refonte portent leur
 * rendu simple à part (`statique`), ou seulement des balises wf ; `avant` et `apres` sont alors nuls, et la page dit les
 * changements en mots.
 */
function vuesServies(r) {
  if (!Array.isArray(r?.ecrans)) return r;
  const simple = (h) => (typeof h === 'string' && h.includes('<wf-') ? null : h);
  return { ...r, ecrans: r.ecrans.map(({ statique, ...e }) => ({ ...e, avant: simple(statique ? statique.avant : e.avant) ?? null, apres: simple(statique ? statique.apres : e.apres) ?? null })) };
}

/**
 * Crée le studio d'un projet. Rend { serveur (non démarré), jeton, fermer }.
 * Options : catalogue, wf (dossier d'une copie locale de wf ; sinon le CDN à la version du registre),
 * jeton (imposé, pour les tests), moteur (nom du moteur d'IA : claude-code, api, simule, ou un objet
 * moteur ; défaut DEFAR_MOTEUR, sinon claude-code), optionsMoteur, limites ({ dureeMax (s), coutMax (USD) }),
 * acteurs (Studio Web : la passerelle nomme la personne de chaque requête par un en-tête, src/acteur.js).
 */
export function creerStudio(dossier, { catalogue, wf = null, jeton = randomBytes(18).toString('base64url'), moteur = null, optionsMoteur = {}, limites = {}, flux: optionsFlux = {}, acteurs = false } = {}) {
  // Session tolérante : un fichier JSON illisible devient l'anomalie json-illisible au lieu de faire tomber l'API.
  const session = ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'studio', tolerant: true });
  // Flux poussé : la veille ne tourne que tant qu'une page au moins est abonnée.
  let veille = null;
  const diffuseur = creerDiffuseur({ ...optionsFlux, surAbonnes: (n) => { if (n && !veille.active()) veille.demarrer(); else if (!n) veille.arreter(); } });
  veille = creerVeille(dossier, { catalogue, publier: (type, donnees) => diffuseur.publier(type, donnees) });
  const tickets = creerTickets();
  const signaler = (type, donnees) => {
    diffuseur.publier('conversation', { type, ...donnees });
    // Une proposition de l'IA, ou la fin de la conversation : les statuts des propositions ont pu changer.
    if (type === 'propositions' || type === 'fin') veille.verifier();
  };
  const conversations = creerConversations({ session, catalogue, moteur: creerMoteurIA(moteur, optionsMoteur), limites, signaler });
  // Bon de livraison (bon.js) : fabriqué sur l'état que montre le studio, le brouillon ouvert sinon le projet.
  const bons = creerBons({
    racine: session.dossier, catalogue, section: session.section, publier: () => diffuseur.publier('bon', {}),
    etat: () => { const espace = session.actualiser(); return { espace, empreinte: empreinteEspace(espace), cible: session.cible(), brouillon: session.brouillon()?.id ?? null }; },
  });
  const passages = creerPassages(); // derniers passages des scénarios, tant que le studio tourne
  const libLocale = libWfLocale(wf);
  if (wf && !libLocale) throw new Error(`wf.js et wf.css introuvables dans ${resolve(wf)} (ni dans son dossier lib/)`);
  const jetonOctets = Buffer.from(jeton);
  const temporaires = [];
  let maquettes = null; // { dossier, url }
  let essai = null; // { serveur, adresse }
  // Studio Web : un essai par personne (le plus ancien cède sa place au-delà de la limite), derrière un seul port, qui
  // reste celui de ce processus : l'adresse d'un essai arrêté ne peut pas devenir celle d'un autre projet.
  const essais = new Map(); // personne → serveur, jamais mis à l'écoute
  const gestesDesEssais = new Map(); // personne → gestes de son dernier essai, gardés quand elle le quitte
  let porte = null; // { serveur, adresse }
  async function ouvrirPorte() {
    const { ecouter } = await import('../execution/serveur.js');
    return ecouter(createServer((req, res) => {
      const sien = essais.get(lireActeur(req.headers[ENTETE_ACTEUR])?.id);
      if (sien) sien.emit('request', req, res);
      else { res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' }); res.end('{"erreur":"l\'essai est arrêté : relancez-le depuis le studio","code":"essai-ferme"}'); }
    }), { port: 0, hote: '127.0.0.1' });
  }

  const jetonValide = (v) => typeof v === 'string' && v.length === jeton.length && timingSafeEqual(Buffer.from(v), jetonOctets);

  async function lireCorps(req, max = TAILLE_MAX) {
    const morceaux = [];
    let taille = 0;
    for await (const m of req) {
      taille += m.length;
      if (taille > max) throw new ErreurHttp(413, 'requête trop volumineuse');
      morceaux.push(m);
    }
    const texte = Buffer.concat(morceaux).toString('utf8');
    if (!texte.trim()) return {};
    try { return JSON.parse(texte); } catch { throw new ErreurHttp(400, 'corps illisible : du JSON est attendu'); }
  }

  /**
   * Dépôt d'une ressource (POST /api/ressources, docs/conception-documents.md, section 9, « Dépôt ») : un corps
   * multipart/form-data avec le fichier (`fichier`), sa sorte (`sorte` : gabarit, logo, police, fichier-d-essai,
   * fichier-d-import), son module pour une sorte rangée par module (`module`) et, à défaut du nom du fichier envoyé,
   * son nom (`nom`). Le corps est borné par la plus grande taille admise (plus l'enveloppe) ; la sorte borne ensuite
   * le fichier. Les octets sont contrôlés puis gardés sous .defar/depots/<empreinte>, sous le verrou commun ; rien
   * n'entre dans le modèle : une opération typée citera { depot } (étape 7). Rend { depot, sorte, chemin, extraction },
   * jamais les octets. 422 (code depot-refuse, emplacement-non-admis ou module-inconnu) si le dépôt est refusé.
   */
  async function deposerRessource(req) {
    const type = req.headers['content-type'] ?? '';
    if (!/^multipart\/form-data\b/i.test(type)) throw new ErreurHttp(415, 'dépôt d\'une ressource : corps multipart/form-data attendu (champs fichier, sorte, module, nom)');
    const plafond = Math.max(...Object.values(SORTES_DE_RESSOURCES).map((x) => x.tailleMax)) + 64 * 1024;
    const morceaux = [];
    let taille = 0;
    for await (const m of req) {
      taille += m.length;
      if (taille > plafond) throw new ErreurHttp(413, `fichier trop volumineux : au plus ${tailleLisible(plafond - 64 * 1024)}`);
      morceaux.push(m);
    }
    let formulaire;
    try { formulaire = await new Response(Buffer.concat(morceaux), { headers: { 'content-type': type } }).formData(); } catch { throw new ErreurHttp(400, 'corps multipart illisible'); }
    const fichier = formulaire.get('fichier');
    if (!fichier || typeof fichier === 'string') throw new ErreurHttp(400, 'dépôt d\'une ressource : le champ « fichier » (un fichier) est attendu');
    const sorte = formulaire.get('sorte');
    const module = formulaire.get('module') || null;
    const nom = formulaire.get('nom') || fichier.name;
    if (typeof sorte !== 'string' || !SORTES_DE_RESSOURCES[sorte]) throw new ErreurHttp(422, `sorte de ressource inconnue : « ${sorte ?? ''} » (${Object.keys(SORTES_DE_RESSOURCES).join(', ')})`, { code: 'depot-refuse' });
    if (SORTES_DE_RESSOURCES[sorte].parModule && !session.espace.fichiers.has(`modules/${module}/module.json`)) {
      throw new ErreurHttp(422, `module inconnu : « ${module ?? ''} » (un ${SORTES_DE_RESSOURCES[sorte].libelle} se dépose dans un module du projet)`, { code: 'module-inconnu' });
    }
    const octets = Buffer.from(await fichier.arrayBuffer());
    try {
      return await session.section(() => deposer(session.dossier, octets, { sorte, nom, module, ecrivain: 'studio' }));
    } catch (e) {
      if (e instanceof ErreurDepot) throw new ErreurHttp(422, e.message, { code: e.code, problemes: e.problemes });
      throw e;
    }
  }

  /** Génère les maquettes wf du projet tel qu'il est, dans un dossier temporaire servi sous /m/<jeton>/. */
  async function genererMaquettes() {
    const { genererMaquettes: generer } = await import('../maquettes/index.js');
    const { fichiers, avertissements } = await generer({ dossier: session.espace.dossier, catalogue, wf: libLocale ? { mode: 'url', base: '/wf/' } : { mode: 'cdn' } });
    const sortie = mkdtempSync(join(tmpdir(), 'defar-studio-maquettes-'));
    temporaires.push(sortie);
    for (const f of fichiers) {
      await mkdir(dirname(join(sortie, f.chemin)), { recursive: true });
      await writeFile(join(sortie, f.chemin), f.contenu);
    }
    if (maquettes) rmSync(maquettes.dossier, { recursive: true, force: true });
    maquettes = { dossier: sortie, url: `/m/${jeton}/index.html` };
    return { url: maquettes.url, pages: fichiers.filter((f) => f.chemin.endsWith('.html')).length, avertissements };
  }

  /**
   * Lance l'application à l'essai. `suivre` : celle qui tourne est portée sur le modèle actuel, à la même adresse, avec ce
   * qu'on y avait saisi (essai-suivi.js) ; un modèle qui a une erreur la laisse comme elle était, et la réponse le dit.
   * `garder` : de même, pour l'ouvrir ailleurs, avec son adresse. `cote` : à côté du modèle, sans la page d'essai.
   */
  async function lancerEssai(req) {
    const corps = await lireCorps(req);
    const qui = acteurs ? acteurCourant().id : '';
    const enCours = acteurs ? essais.has(qui) : Boolean(essai);
    const brouillon = session.brouillon();
    const suivi = gestesDesEssais.get(qui);
    const dire = (s) => ({ application: s.modele.app.label, ecrans: Object.keys(s.modele.screens ?? {}).length });
    if ((corps.suivre || corps.garder) && enCours && suivi) {
      let r;
      try { r = await suivi.suivre(); } catch (e) {
        if (e.name !== 'ProjetInvalide') throw e;
        r = { etat: 'garde', erreurs: e.anomalies.filter((a) => a.gravite === 'erreur').length };
      }
      if (corps.suivre) return { ...r, ...dire(suivi) };
      return { ...r, url: acteurs ? (await porte).adresse : essai.adresse, interface: true, ...dire(suivi), ...(corps.cote ? { cote: true } : {}), brouillon: brouillon ? { etapes: etapesActives(brouillon).length } : null };
    }
    const [{ demarrer }, { creerServeur, ecouter }] = await Promise.all([import('../execution/demarrage.js'), import('../execution/serveur.js')]);
    const origine = req.headers.origin ?? null;
    // Adresse du projet dans le studio, pour les liens de « Pourquoi ? » : la page la dit, jamais autre chose qu'un chemin connu.
    const base = /^\/(p\/[a-z0-9-]{1,80}\/)?$/.test(corps.base ?? '') ? corps.base : '/';
    const s = await ouvrirEssai({
      demarrer: () => demarrer(session.espace.dossier, { catalogue }), studio: () => (origine ? { origine, base } : null),
      pourquoi: (contexte, q) => pourLaPage(repondre(contexte, q)),
      corriger: acteurs ? null : (geste, demande, venue) => {
        if (!essai || venue !== new URL(essai.adresse).origin) throw new ErreurHttp(403, 'requête refusée : elle ne vient pas de l\'essai');
        return geste === 'corriger' ? corrigerDepuisLEssai(demande) : annulerDepuisLEssai(demande);
      },
    });
    gestesDesEssais.delete(qui);
    if (gestesDesEssais.size >= ESSAIS_MAX) gestesDesEssais.delete(gestesDesEssais.keys().next().value);
    gestesDesEssais.set(qui, s);
    const parDefaut = new URL('../../clients/web/dist', ICI);
    const statique = existsSync(parDefaut) ? fileURLToPath(parDefaut) : null;
    const commun = { ...(corps.cote ? { cote: true } : {}), interface: Boolean(statique), ...dire(s) };
    // La commande vise ce qui est essayé : le brouillon ouvert (sa copie de travail), sinon le projet.
    if (acteurs) {
      porte ??= ouvrirPorte();
      const { adresse } = await porte;
      essais.delete(qui);
      if (essais.size >= ESSAIS_MAX) essais.delete(essais.keys().next().value);
      essais.set(qui, creerServeur(s.api, { statique }));
      return { url: adresse, ...commun, brouillon: brouillon ? { etapes: etapesActives(brouillon).length } : null };
    }
    if (essai) await fermerServeur(essai.serveur);
    const { serveur, adresse } = await ecouter(creerServeur(s.api, { statique }), { port: 0, hote: '127.0.0.1' });
    essai = { serveur, adresse };
    return { url: adresse, ...commun, ...(brouillon ? { brouillon: brouillon.id } : {}), commande: `npm run essayer -- ${session.espace.dossier}${catalogue ? ` --catalogue ${catalogue}` : ''}` };
  }

  /** Réponse à « Pourquoi ? » (src/studio/pourquoi.js) ; une correction qui ne s'appliquerait pas n'est pas proposée. */
  function repondre(contexte, q) {
    const espace = session.actualiser();
    let r;
    try { r = pourquoi(contexte, espace, q); } catch (e) { if (e instanceof QuestionInvalide) throw new ErreurHttp(400, e.message, { code: 'question-invalide' }); throw e; }
    if (r.geste?.type === 'corriger') { try { appliquerOperations(espace, [r.geste.operation]); } catch (e) { if (!(e instanceof ErreurEdition)) throw e; r.geste = null; } }
    return r;
  }
  /** L'essai suit la saisie qui vient d'être faite, et rend de quoi l'annuler. */
  async function suivreLaCorrection(suivi, { pile, brouillon }) {
    let etat;
    try { etat = await suivi.suivre(); } catch (e) { if (e.name !== 'ProjetInvalide') throw e; etat = { etat: 'garde' }; }
    return { ...etat, annuler: pile?.annuler ? { numero: pile.annuler.numero, brouillon: brouillon.id } : null };
  }
  const essaiEnCours = () => {
    const suivi = gestesDesEssais.get(acteurs ? acteurCourant().id : '');
    if (!suivi) throw new ErreurHttp(404, 'l\'essai est arrêté : relancez-le depuis le studio', { code: 'essai-ferme' });
    return suivi;
  };
  /**
   * POST /api/essai/corriger { …question, cle } : la question est refaite ici, et seule la correction qu'elle rend encore
   * s'applique, comme une saisie. Elle ne passe pas si elle laisse une erreur de plus dans le modèle.
   */
  async function corrigerDepuisLEssai({ cle, ...question }) {
    const suivi = essaiEnCours();
    const { geste } = repondre({ modele: suivi.modele, moteur: suivi.moteur, essai: suivi.moteur.essai }, question);
    if (geste?.type !== 'corriger' || geste.cle !== cle) throw new ErreurHttp(409, 'le modèle a changé : reposez la question', { code: 'reponse-changee' });
    const saisie = { element: geste.element, operation: geste.operation, empreinteElement: empreinteElement(session.actualiser(), elementDeLaFiche(geste.element)) };
    const blanc = await saisir({ ...saisie, aBlanc: true });
    if (blanc.introduites?.some((a) => a.gravite === 'erreur')) throw new ErreurHttp(422, 'cette correction laisserait une erreur dans le modèle : faites-la dans le studio', { code: 'correction-refusee' });
    const r = await saisir(saisie);
    return { libelle: geste.libelle, ...await suivreLaCorrection(suivi, r) };
  }
  async function annulerDepuisLEssai({ numero, brouillon }) {
    const suivi = essaiEnCours();
    const r = await defaire('annuler', { numero, brouillon });
    return { ...await suivreLaCorrection(suivi, r), annuler: null };
  }

  /**
   * Vues métier d'une proposition : enregistrées à sa décision, sinon calculées sur l'espace courant. Les modèles
   * résolus des deux états (aperçu partagé) disent en phrase les gardes et conditions écrites en expression.
   */
  async function vuesDe(id, indices = null) {
    const p = session.proposition(id);
    if (p.vues && (indices === null || p.statut !== 'en attente')) return p.vues;
    const ops = p.operations.filter((_, i) => indices === null || indices.includes(i)).map(({ pourquoi, hypothese, ...op }) => op);
    const espace = session.actualiser();
    let apres;
    let journal;
    try {
      ({ espace: apres, journal } = appliquerOperations(espace, ops));
    } catch (e) {
      return { entites: [], workflows: [], ecrans: [], droits: [], indisponible: `les opérations ne s'appliquent plus à l'état courant (${e.message})` };
    }
    const modeles = { avant: await modeleResolu(espace, catalogue), apres: await modeleResolu(apres, catalogue) };
    try {
      return { ...vuesMetier(espace, apres, { modeles, journal }), ...(p.statut !== 'en attente' ? { sur: 'état courant' } : {}) };
    } catch (e) {
      return { entites: [], workflows: [], ecrans: [], droits: [], indisponible: `les opérations ne s'appliquent plus à l'état courant (${e.message})` };
    }
  }

  /**
   * « Ce que verra l'utilisateur » d'une proposition en attente, pour les lignes retenues (toutes sans
   * `indices`) et un persona du jeu d'essai. Les derniers aperçus sont gardés (même état, mêmes lignes, même persona).
   */
  const rejeu = creerRejeu({ catalogue });
  const apercus = new Map();
  /** Blocs, dépendances et questions d'une proposition à décider, gardés tant qu'elle et l'état ne changent pas. */
  const revuesComposees = new Map();
  function revueComposee(p) {
    const espace = session.actualiser();
    const cle = `${p.id}|${p.version}|${empreinteEspace(espace)}`;
    if (!revuesComposees.has(cle)) {
      revuesComposees.set(cle, composerRevue(espace, p));
      if (revuesComposees.size > 8) revuesComposees.delete(revuesComposees.keys().next().value);
    }
    return revuesComposees.get(cle);
  }

  async function apercuDe(id, indices, persona, avant = false) {
    const p = session.proposition(id);
    if (p.statut !== 'en attente') return { indisponible: 'la proposition est décidée : l\'aperçu ne porte que sur une proposition en attente' };
    const espace = session.actualiser();
    const empreinte = empreinteEspace(espace);
    const cle = JSON.stringify([empreinte, p.version, id, indices, persona, avant]);
    if (apercus.has(cle)) return apercus.get(cle);
    const ops = p.operations.filter((_, i) => indices === null || indices.includes(i)).map(({ pourquoi, hypothese, ...op }) => op);
    let r;
    try {
      const { espace: apres } = appliquerOperations(espace, ops);
      // Écrans touchés indirectement : par l'index « où est utilisé » de l'état courant (gardé) et de l'état d'après.
      r = await apercuUtilisateur(espace, apres, { catalogue, persona, index: { avant: utilisationsDe(espace, empreinte) }, montrerAvant: avant });
    } catch (e) {
      r = { indisponible: `les lignes retenues ne s'appliquent pas à l'état courant (${e.message})` };
    }
    apercus.set(cle, r);
    if (apercus.size > 8) apercus.delete(apercus.keys().next().value);
    return r;
  }

  /**
   * Analyse de l'état courant (validation comprise), gardée tant que l'empreinte de l'espace et celle du catalogue
   * ne changent pas (docs/conception-studio-echelle.md, décision 5). `analyses` compte les analyses faites (tests).
   * L'espace est relu à chaque appel (session.actualiser), comme avant.
   */
  let analyse = null; // { cle, resultat (promesse) }
  let analyses = 0;
  function etatCourant() {
    const espace = session.actualiser();
    const empreinte = empreinteEspace(espace);
    // Ce qu'une page va lire devient la référence de la veille : un état passager qu'elle n'a pas vu (un fichier lu
    // entre deux écritures rapprochées) sera suivi d'un événement quand il cesse (relecture de l'étape 5).
    veille.vu(empreinte, espace);
    const cle = JSON.stringify([empreinte, empreinteCatalogue(catalogue)]);
    if (analyse?.cle !== cle) {
      analyses += 1;
      const resultat = analyser(espace);
      analyse = { cle, resultat };
      resultat.catch(() => { if (analyse?.resultat === resultat) analyse = null; });
    }
    return { espace, empreinte, analyse: analyse.resultat };
  }

  /** Index « où est utilisé » de l'état courant, gardé par empreinte de l'espace. */
  let utilisations = null; // { empreinte, index }
  function utilisationsDe(espace, empreinte, { avant = null, fichiers = null } = {}) {
    if (utilisations?.empreinte !== empreinte) {
      // Après une écriture de saisie (décision 16) : l'index de l'état d'avant est mis à jour par les fichiers écrits.
      const precedent = avant && fichiers && utilisations?.empreinte === avant ? utilisations.index : null;
      utilisations = { empreinte, index: indexDesUtilisations(espace, { precedent, changes: fichiers }) };
    }
    return utilisations.index;
  }

  /** GET /api/anomalies?gravite=&module=&fonctionnalite= : anomalies de l'état courant, filtrées. */
  async function anomaliesFiltrees(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const { espace, analyse: a } = etatCourant();
    const toutes = (await a).anomalies;
    const gravite = q.get('gravite') || null;
    const module = q.get('module') || null;
    const fonctionnalite = q.get('fonctionnalite') || null;
    if (fonctionnalite && !module) throw new ErreurHttp(400, 'filtre par fonctionnalité : le module est attendu aussi');
    const dans = (a) => {
      const m = /^modules\/([^/]+)\/(?:features\/([^/]+)\/)?/.exec(a.fichier ?? '');
      return (!module || m?.[1] === module) && (!fonctionnalite || m?.[2] === fonctionnalite);
    };
    const retenues = toutes.filter((a) => (!gravite || (gravite === 'avertissement' ? a.gravite !== 'erreur' : a.gravite === gravite)) && dans(a));
    return {
      total: retenues.length,
      erreurs: toutes.filter((a) => a.gravite === 'erreur').length,
      avertissements: toutes.filter((a) => a.gravite !== 'erreur').length,
      filtres: { gravite, module, fonctionnalite },
      anomalies: avecCorrections(espace, retenues),
    };
  }

  /**
   * GET /api/modele/index[?modules=a,b] : index du modèle actuel (éléments par module, empreintes courtes). Avec
   * `modules`, l'index partiel de ces seuls modules (`partiel: true`), avec l'empreinte de l'espace, les rôles
   * applicatifs et les entités du catalogue : la page qui vient de saisir ne relit que le module touché (décision 16
   * du chantier 13) et le recoud à l'index qu'elle garde.
   */
  async function indexCourant(req) {
    const { espace, analyse: a } = etatCourant();
    const brouillon = session.brouillon();
    const index = indexDuModele(espace, { cible: brouillon ? 'brouillon' : 'projet', brouillon: brouillon ? { id: brouillon.id, nom: brouillon.nom } : null, elements: (await a).elements });
    const demandes = new URL(req?.url ?? '/', 'http://127.0.0.1').searchParams.get('modules');
    if (demandes === null) return index;
    const voulus = new Set(demandes.split(',').map((x) => x.trim()).filter(Boolean));
    return { ...index, partiel: true, modules: index.modules.filter((m) => voulus.has(m.nom)), ordre: index.modules.map((m) => m.nom) };
  }

  /**
   * Modules que touchent des fichiers écrits (chemins relatifs) : { modules, global } ; `global` quand un fichier hors
   * d'un module change (app.json : rôles applicatifs, modules déclarés), la page relit alors l'index entier.
   */
  function modulesTouches(fichiers = []) {
    const modules = new Set();
    let global = false;
    for (const f of fichiers) {
      const m = /^modules\/([^/]+)\//.exec(f)?.[1];
      if (m) modules.add(m); else global = true;
    }
    return { modules: [...modules].sort(), global };
  }

  /**
   * GET /api/modele/element : fiche d'un élément du modèle actuel, avec « Utilisé par ». L'empreinte de la fiche
   * (ce qu'elle montre) est servie en ETag : une demande qui la porte déjà (If-None-Match) reçoit 304 sans corps,
   * si bien que la page peut redemander la fiche ouverte après chaque écriture pour quelques octets.
   */
  async function ficheCourante(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const { espace, empreinte } = etatCourant();
    try {
      const demande = elementDemande(q);
      // Un cycle, une transition ou une règle disent leurs expressions en phrase, sur le modèle résolu de l'aperçu
      // partagé (section 9) ; sans modèle valide, la phrase de repli.
      const modele = ['cycle', 'transition', 'regle'].includes(demande.sorte) ? await modeleResolu(espace, catalogue) : null;
      const fiche = ficheElement(espace, demande, { index: utilisationsDe(espace, empreinte), modele });
      const etag = `"${fiche.empreinte}"`;
      if (req.headers['if-none-match'] === etag) return { status: 304, corps: '', entetes: { etag } };
      return { status: 200, corps: fiche, entetes: { etag } };
    } catch (e) {
      if (e instanceof ElementIntrouvable) {
        // L'élément n'est pas introuvable mais illisible quand un fichier de son module ne se lit plus (en cours
        // d'écriture, abîmé) : 409, avec le fichier en cause, au lieu d'un « introuvable » qui ferait chercher un
        // renommage.
        const module = q.get('module');
        const illisible = [...(espace.illisibles?.keys() ?? [])].find((f) => (module ? f.startsWith(`modules/${module}/`) : true));
        if (illisible) throw new ErreurHttp(409, `le fichier « ${illisible} » est illisible : l'élément ne peut pas être lu tant qu'il ne l'est pas redevenu`);
        throw new ErreurHttp(404, e.message);
      }
      if (e instanceof ElementInconnu) throw new ErreurHttp(400, e.message);
      throw e;
    }
  }

  /**
   * GET /api/modele/recherche?q= : recherche sur les noms et libellés ; quand le modèle se sert des structures, les
   * structures du jeu d'essai (clé et libellé) en sont aussi.
   */
  async function rechercher(req) {
    const parametres = new URL(req.url, 'http://127.0.0.1').searchParams;
    const q = parametres.get('q') ?? '';
    if (q.length > 120) throw new ErreurHttp(400, 'recherche trop longue (120 caractères au plus)');
    const sorte = parametres.get('sorte') || null;
    if (sorte && !SORTES_RECHERCHE.some(([s]) => s === sorte)) throw new ErreurHttp(400, `sorte de recherche inconnue : ${sorte}`);
    const { espace, analyse: a } = etatCourant();
    const analyse = await a;
    let structures = [];
    if (analyse.vues.structures && analyse.valide) {
      const arbre = await structuresCourantes(espace);
      if (!arbre.indisponible) structures = arbre.structures.map((x) => ({ cle: x.cle, libelle: x.libelle, niveauLabel: x.niveauLabel }));
    }
    return chercher(espace, analyse.elements, q, { structures, sorte });
  }

  /**
   * GET /api/modele/schema?vue=objets&module= : blocs et liens d'un schéma du modèle actuel (graphes.js), avec son
   * empreinte en ETag, comme une fiche. `vue=modules` porte sur le projet entier.
   */
  function schemaCourant(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    try {
      const schema = schemaDuModele(etatCourant().espace, { vue: q.get('vue'), module: q.get('module') });
      const etag = `"${schema.empreinte}"`;
      if (req.headers['if-none-match'] === etag) return { status: 304, corps: '', entetes: { etag } };
      return { status: 200, corps: schema, entetes: { etag } };
    } catch (e) {
      if (e instanceof SchemaInconnu) throw new ErreurHttp(404, e.message);
      throw e;
    }
  }

  /** Arbre des structures du jeu d'essai de l'état courant (contexte d'exécution partagé de l'aperçu). */
  async function structuresCourantes(espace) {
    const contexte = await contexteDExecution(espace, catalogue);
    if (!contexte.valide) return { indisponible: `Le modèle a ${contexte.erreurs} erreur${contexte.erreurs > 1 ? 's' : ''} : le jeu d'essai ne peut pas être exécuté, et l'arbre des structures ne peut pas être montré.` };
    return arbreDesStructures(contexte);
  }

  /**
   * GET /api/modele/structures : l'arbre des structures du jeu d'essai (docs/conception-studio-echelle.md, décision
   * 12, section 10), chaque nœud avec ses personas et ses rôles réservés, et « voir en tant que » de chaque persona
   * rattaché (structure, rôles, rôles écartés par for, portée effective) ; { indisponible } sinon. Servi avec
   * l'empreinte de l'espace en ETag (304 si inchangé).
   */
  async function structuresDuModele(req) {
    const { espace, empreinte } = etatCourant();
    const etag = `"${empreinte}.${empreinteCatalogue(catalogue) ?? ''}"`;
    if (req.headers['if-none-match'] === etag) return { status: 304, corps: '', entetes: { etag } };
    const contexte = await contexteDExecution(espace, catalogue);
    let corps;
    if (!contexte.valide) corps = { indisponible: `le modèle a ${contexte.erreurs} erreur${contexte.erreurs > 1 ? 's' : ''} : le jeu d'essai ne peut pas être exécuté` };
    else {
      const arbre = arbreDesStructures(contexte);
      corps = arbre.indisponible ? arbre : {
        ...arbre,
        structures: arbre.structures.map(({ id, ...x }) => x),
        personnes: Object.fromEntries(Object.keys(contexte.essai?.personas ?? {}).map((id) => [id, personneDuJeuDEssai(contexte, espace, id)])),
        personas: Object.fromEntries(Object.entries(contexte.essai?.personas ?? {}).map(([id, p]) => [id, p?.label ?? id])),
      };
    }
    return { status: 200, corps: { empreinte, ...corps }, entetes: { etag } };
  }

  /**
   * GET /api/modele/explication?personne=&role=&objet=&action=&enregistrement=&structure= : « Expliquer un droit »
   * (maquette UX-B, explication.js) sur l'état courant ; un choix absent ou disparu prend le premier possible.
   */
  async function explicationDuDroit(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const { espace } = etatCourant();
    const contexte = await contexteDExecution(espace, catalogue);
    if (!contexte.valide) return { indisponible: 'modele', erreurs: contexte.erreurs };
    return expliquerDroit(contexte, espace, { persona: q.get('personne'), role: q.get('role'), entite: q.get('objet'), action: q.get('action'), enregistrement: q.get('enregistrement'), structure: q.get('structure') });
  }

  /**
   * GET /api/automatismes/creation?module= : ce qu'il faut pour ajouter un automatisme ; /format?format= : ce que donne un
   * modèle de numéro ; /essai?module=&fonctionnalite=&nom=&date= : prochains passages d'un traitement et enregistrements du jeu d'essai
   * qu'il retiendrait à une date (maquette UX-L5, fiche-automatisme.js). Rien n'y est écrit.
   */
  async function automatisme(quoi, req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    if (quoi === 'format') return exemplesDuFormat((q.get('format') ?? '').slice(0, 200));
    const { espace } = etatCourant();
    if (quoi === 'creation') return choixDeCreation(espace, q.get('module'));
    const date = q.get('date') || null;
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) throw new ErreurHttp(400, 'la date de l\'essai s\'écrit AAAA-MM-JJ');
    const contexte = await contexteDExecution(espace, catalogue);
    if (!contexte.valide) return { indisponible: 'modele', erreurs: contexte.erreurs };
    const r = essayerTraitement(contexte, { module: q.get('module'), fonctionnalite: q.get('fonctionnalite'), nom: q.get('nom'), date });
    if (!r) throw new ErreurHttp(404, 'ce traitement n\'existe pas dans le modèle actuel');
    return r;
  }

  /**
   * Groupe « Modèle » : aperçu d'un écran pour un persona (huit gardés, par empreinte de l'espace). Les vues du
   * groupe lisent l'index et la fiche d'un élément ; GET /api/modele, qui rendait tout le modèle, est retiré
   * (docs/conception-studio-echelle.md, étape 4).
   */
  const apercusModele = new Map();
  async function apercuDuModele(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const ecran = { module: q.get('module'), fonctionnalite: q.get('fonctionnalite'), ecran: q.get('ecran') };
    if (Object.values(ecran).some((v) => !v || !/^[A-Za-z0-9_-]{1,120}$/.test(v))) throw new ErreurHttp(400, 'écran attendu : module, fonctionnalite et ecran dans l\'adresse');
    const espace = session.actualiser();
    const persona = q.get('persona') || null;
    // Le dossier montré : un nom de page rendu par un aperçu précédent ; inconnu, celui d'office.
    const page = q.get('page') || null;
    const cle = JSON.stringify([empreinteEspace(espace), ecran, persona, page]);
    if (apercusModele.has(cle)) return apercusModele.get(cle);
    const r = await apercuEcran(espace, ecran, { catalogue, persona, page });
    apercusModele.set(cle, r);
    if (apercusModele.size > 8) apercusModele.delete(apercusModele.keys().next().value);
    return r;
  }

  /** Copie d'une fonctionnalité (src/studio/copie-fonctionnalite.js) : rien n'est écrit, la page en fait une proposition. */
  async function laCopie(lire) {
    try { return await lire(session.actualiser()); } catch (e) {
      if (e instanceof ErreurEdition) throw new ErreurHttp(404, e.message);
      throw e;
    }
  }

  /**
   * POST /api/ecrans/preparer (docs/conception-ecrans-scenarios.md, section 4) : ce que donneraient les choix de la page
   * « Créer un écran », sans rien écrire (src/studio/creation-ecran.js), avec l'empreinte de la fonctionnalité qui
   * gardera la saisie.
   */
  async function preparerUnEcran(corps) {
    const espace = session.actualiser();
    try {
      const r = await preparerEcran(espace, corps, { catalogue });
      return { ...r, empreinteElement: empreinteElement(espace, { sorte: 'fonctionnalite', module: r.module, nom: r.fonctionnalite }) };
    } catch (e) {
      if (e instanceof DemandeInvalide) throw new ErreurHttp(e.status, e.message);
      throw e;
    }
  }

  /**
   * POST /api/objets/generer/preparer (src/studio/generation.js) : ce que donneraient les choix de la page « Générer… »,
   * sans rien écrire. POST /api/objets/generer { demande, empreinteElement } : les mêmes choix, composés de nouveau sur
   * l'état relu et écrits en une seule saisie, gardée par la fiche de l'objet.
   */
  async function preparerUneGeneration(corps) {
    const espace = session.actualiser();
    try {
      const r = await preparerLaGeneration(espace, corps, lireModelesDeLOrganisation(), { catalogue });
      return { ...r, empreinteElement: empreinteElement(espace, { sorte: 'entite', module: r.module, nom: r.entite }) };
    } catch (e) {
      if (e instanceof DemandeInvalide) throw new ErreurHttp(e.status, e.message);
      throw e;
    }
  }
  async function genererDepuis({ demande, empreinteElement: attendue }) {
    let genere = null;
    try {
      const r = await saisir({ element: { sorte: 'entite', module: demande?.module, nom: demande?.entite }, empreinteElement: attendue ?? null }, (espace) => {
        genere = composerLaGeneration(espace, demande, lireModelesDeLOrganisation());
        return genere.operations;
      });
      return { ...r, genere: resultatDeLaGeneration(genere, demande.module) };
    } catch (e) {
      if (e instanceof DemandeInvalide) throw new ErreurHttp(e.status, e.message);
      throw e;
    }
  }

  /** Vocabulaire, essai et scénario d'une règle composée (src/studio/essai-regle.js) : rien n'est écrit. */
  async function regleComposee(faire) {
    try { return await faire(session.actualiser()); } catch (e) {
      if (e instanceof DemandeInvalide) throw new ErreurHttp(e.status, e.message);
      throw e;
    }
  }

  /**
   * GET /api/modeles-de-cycle : ceux du projet et de l'organisation, et si la personne peut changer ces derniers
   * (`gere`). Dans le Studio Web, la passerelle dit `gere` et écrit le fichier elle-même, pour un administrateur.
   */
  function modelesDeCycle() {
    const organisation = lireModelesDeLOrganisation();
    return {
      modeles: modelesProposes(session.actualiser(), organisation), gere: Boolean(fichierDeLOrganisation()) && !acteurs,
      masques: (organisation?.hidden ?? []).filter((n) => Object.hasOwn(MODELES_FOURNIS, n)).map((nom) => ({ nom, label: MODELES_FOURNIS[nom].label })),
    };
  }
  /** GET /api/modeles-de-cycle/extrait?module=…&fonctionnalite=… : le modèle qu'on tirerait d'un cycle, et ce qu'il laisse. */
  function modeleExtrait(req) {
    const { module, fonctionnalite } = Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams);
    const r = modeleDuCycle(session.actualiser(), { module, fonctionnalite });
    if (!r) throw new ErreurHttp(404, 'ce cycle de vie n\'existe pas dans le modèle actuel');
    return r;
  }
  function modelesDeLOrganisation(geste) {
    const fichier = fichierDeLOrganisation();
    if (!fichier) throw new ErreurHttp(409, 'ce studio n\'a pas de fichier de modèles d\'organisation (DEFAR_MODELES_DE_CYCLE)', { code: 'sans-organisation' });
    ecrireModelesDeLOrganisation(fichier, geste);
    return modelesDeCycle();
  }

  /** De quoi régler un écran jusqu'au bout, ou le copier (src/studio/reglages-ecran.js) : rien n'est écrit. */
  function ecranLu(req, lire) {
    try { return lire(session.actualiser(), Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams)); } catch (e) {
      if (e instanceof DemandeInvalide) throw new ErreurHttp(e.status, e.message);
      throw e;
    }
  }

  /** Galerie des écrans : qui voit chacun, et ceux à corriger ; l'image de chacun se demande ensuite, une par une. */
  async function laGalerie() {
    const espace = session.actualiser();
    return { ...(await galerieDesEcrans(espace, { catalogue })), aCorriger: ecransACorriger(espace) };
  }
  function laVignette(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const demande = { module: q.get('module'), fonctionnalite: q.get('fonctionnalite'), ecran: q.get('ecran') };
    const espace = session.actualiser();
    if (!espace.fichiers.has(`modules/${demande.module}/features/${demande.fonctionnalite}/screens/${demande.ecran}.json`)) throw new ErreurHttp(404, 'cet écran n\'existe pas dans le modèle actuel');
    return vignetteDEcran(espace, demande, { catalogue });
  }

  /** Objet repris d'un tableau ou d'un formulaire PDF (src/studio/depuis-existant.js) : lu puis préparé, rien n'est écrit. */
  async function depuisLExistant(faire) {
    try { return await faire(session.actualiser(), { catalogue, dossierProjet: session.dossier }); } catch (e) {
      if (e instanceof DemandeInvalide) throw new ErreurHttp(e.status, e.message);
      throw e;
    }
  }

  /**
   * « Demander une revue » d'une proposition en attente : une page HTML autonome, en lecture seule (revue.js),
   * enregistrée sous <projet>/.defar/revues/<proposition>-<horodatage>.html ; la proposition est notée « en
   * revue » dans le registre (attribut `revue`, elle reste acceptable ou refusable). La page reprend la
   * proposition entière : lignes (scénarios tenus à l'écart masqués), vues métier, et « Ce que verra
   * l'utilisateur » : chaque écran touché une fois, vu par un persona qui le voit, les autres nommés
   * (docs/conception-studio-echelle.md, décision 6) ; corps { personas: [...] } : personas montrés en plus.
   */
  const DOSSIER_REVUES = join(session.dossier, '.defar', 'revues');
  const NOM_REVUE = /^(?:p\d+|brouillon)-[0-9TZ-]+\.html$/;

  /**
   * Écrit une page de revue sous .defar/revues/, sans jamais écraser une page déjà là (horodatage suivant), puis
   * `noter({ date, fichier })` (registre ou fiche du brouillon) : une section d'écriture, une seule intention.
   */
  function ecrireRevue(nommer, produire, noter) {
    return session.section(() => transaction(session.dossier, (tx) => {
      let date = new Date().toISOString();
      // Deux demandes dans la même milliseconde : l'horodatage suivant.
      while (existe(join(DOSSIER_REVUES, nommer(date)))) date = new Date(Date.parse(date) + 1).toISOString();
      const nom = nommer(date);
      const html = produire(date);
      tx.ecrire(join(DOSSIER_REVUES, nom), html);
      return { date, nom, html, note: noter({ date, fichier: nom }) };
    }));
  }

  /** Personas demandés en plus pour une page de revue : dix identifiants au plus. */
  function personasEnPlus(corps) {
    const enPlus = corps?.personas ?? [];
    if (!Array.isArray(enPlus) || enPlus.some((x) => typeof x !== 'string') || enPlus.length > 10) throw new ErreurHttp(400, 'personas : une liste d\'au plus dix identifiants du jeu d\'essai est attendue');
    return enPlus;
  }
  async function demanderRevue(id, corps = {}) {
    const p = session.proposition(id);
    if (p.statut !== 'en attente') throw new ErreurHttp(409, `la proposition ${id} est ${p.statut} : seule une proposition en attente se met en revue`);
    const enPlus = personasEnPlus(corps);
    const espace = session.actualiser();
    const { espace: apres } = appliquerOperations(espace, p.operations.map(({ pourquoi, hypothese, ...op }) => op));
    const proposition = masquerProposition(p, espace, apres);
    const vues = await vuesDe(id, null);
    // Chaque écran touché une fois, vu par un persona qui le voit ; les personas demandés en plus à la suite.
    let apercu;
    try {
      apercu = await revueParEcran(espace, apres, { catalogue, personasEnPlus: enPlus, index: { avant: utilisationsDe(espace, empreinteEspace(espace)) } });
    } catch (e) {
      apercu = { indisponible: `le modèle après la proposition ne peut pas être exécuté (${e.message})` };
    }
    const app = espace.fichiers.get('app.json') ?? {};
    const { nom, html, note: revue } = await ecrireRevue((d) => nomFichierRevue(id, d), (d) => pageDeRevue({ app: { label: app.label ?? app.name ?? null, nom: app.name ?? null }, proposition, vues, apercu, date: d }), (demande) => session.noterDemandeDeRevue(id, demande));
    return { status: 201, corps: { fichier: nom, chemin: `.defar/revues/${nom}`, taille: Buffer.byteLength(html), revue, proposition: session.proposition(id) } };
  }

  // ---- Revue d'un brouillon entier (docs/conception-studio-echelle.md, décision 10, section 8) : la différence
  // finale entre le projet et la copie de travail, avec les mêmes vues métier, le même aperçu et la même page
  // exportée que pour une proposition. Publier reste le geste qui conclut (POST /api/brouillon/publier).

  /** Les deux espaces de la revue d'un brouillon : le projet et la copie de travail ; 409 sans brouillon ouvert. */
  function espacesDuBrouillon() {
    const fiche = session.brouillon();
    if (!fiche) throw new ErreurHttp(409, 'aucun brouillon ouvert : la revue d\'un brouillon porte sur le brouillon ouvert');
    const copie = session.actualiser();
    const projet = ouvrirEspace(session.dossier, { catalogue, tolerant: true });
    return { fiche, projet, copie, cle: JSON.stringify([empreinteEspace(projet), empreinteEspace(copie)]) };
  }

  /** Index « où est utilisé » du projet (état d'avant d'un brouillon), gardé par empreinte. */
  let utilisationsProjet = null; // { empreinte, index }
  function utilisationsDuProjet(projet) {
    const empreinte = empreinteEspace(projet);
    if (utilisationsProjet?.empreinte !== empreinte) utilisationsProjet = { empreinte, index: indexDesUtilisations(projet) };
    return utilisationsProjet.index;
  }

  /** GET /api/brouillon/relecture : étapes en lecture, différence finale, changements hors étapes, contrôle. */
  async function relectureCourante() {
    const { fiche, projet, copie } = espacesDuBrouillon();
    return relectureDuBrouillon(session.dossier, { fiche, projet, copie, catalogue });
  }

  /** GET /api/dossier?etat=projet|brouillon : le dossier à faire valider, lu dans la version publiée ou dans le travail en cours. */
  async function dossierCourant(req) {
    const etat = new URL(req.url, 'http://127.0.0.1').searchParams.get('etat') ?? 'projet';
    if (!['brouillon', 'projet'].includes(etat)) throw new ErreurHttp(400, 'état attendu : « brouillon » ou « projet »');
    const ouvert = Boolean(session.brouillon());
    if (etat === 'brouillon' && !ouvert) throw new ErreurHttp(409, 'aucun brouillon ouvert');
    const espace = etat === 'projet' && ouvert ? ouvrirEspace(session.dossier, { catalogue, tolerant: true }) : session.actualiser();
    return { etat, brouillon: ouvert, ...dossierDeLApplication(espace, { modele: await modeleResolu(espace, catalogue) }) };
  }

  // ---- Mise à jour d'une application en service (docs/conception-mise-a-jour.md, M12)

  /** Modèle à comparer à la version en service : celui du brouillon ouvert, ou du projet publié. */
  async function etatDeMiseAJour(de) {
    if (!['brouillon', 'projet'].includes(de)) throw new ErreurHttp(400, 'état attendu : « brouillon » ou « projet »');
    const ouvert = Boolean(session.brouillon());
    if (de === 'brouillon' && !ouvert) throw new ErreurHttp(409, 'aucun brouillon ouvert');
    const espace = de === 'projet' && ouvert ? ouvrirEspace(session.dossier, { catalogue, tolerant: true }) : session.actualiser();
    const modele = await modeleResolu(espace, catalogue);
    if (!modele) throw new ErreurHttp(422, `${de === 'projet' ? 'le projet' : 'le brouillon'} a des erreurs : corrigez-les pour voir l'effet sur les données`, { code: 'projet-invalide' });
    return { modele, catalogue, ...(de === 'brouillon' ? { copie: dossierBrouillon(session.dossier) } : {}) };
  }
  const repondreMiseAJour = async (etat) => ({ ...vueMiseAJour(session.dossier, etat), acteur: acteurCourant()?.nom ?? null, brouillon: Boolean(session.brouillon()) });

  /** GET /api/mise-a-jour?etat=brouillon|projet : questions, changements automatiques, version préparée. */
  const miseAJourCourante = async (req) => repondreMiseAJour(await etatDeMiseAJour(new URL(req.url, 'http://127.0.0.1').searchParams.get('etat') ?? 'projet'));

  /** POST /api/mise-a-jour/decider { etat, question, choix, valeur?, confirmePerte?, par } : la réponse de l'analyste, lui seul. */
  async function deciderLaMiseAJour(corps) {
    const etat = await etatDeMiseAJour(corps.etat);
    const par = acteurCourant()?.nom ?? (typeof corps.par === 'string' ? corps.par.trim() : '');
    if (par.length > 120) throw new ErreurHttp(400, 'nom trop long (120 caractères au plus)');
    await session.section(() => deciderAVenir(session.dossier, etat, { question: corps.question, choix: corps.choix, ...(corps.valeur === undefined ? {} : { valeur: corps.valeur }), confirmePerte: corps.confirmePerte === true, par }));
    return repondreMiseAJour(etat);
  }

  /**
   * POST /api/mise-a-jour/preparer { version } : archive la version, toutes les questions répondues. Un numéro différent de
   * celui du projet y est d'abord écrit, par une proposition de source « analyste ».
   */
  async function preparerLaVersion({ version }) {
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) throw new ErreurHttp(400, 'un numéro de version s\'écrit avec trois nombres, par exemple 0.2.0', { code: 'version-invalide' });
    await session.section(async ({ proposer, accepter }) => {
      const { modele } = await etatDeMiseAJour('projet');
      if (modele.app.version !== version) {
        if (session.brouillon()) throw new ErreurHttp(409, 'un brouillon est ouvert : publiez-le ou abandonnez-le avant de changer le numéro de version', { code: 'brouillon-ouvert' });
        const enService = versionEnService(versionsArchivees(session.dossier));
        if (enService && comparerVersions(lireVersion(version), lireVersion(enService.version)) <= 0) throw new ErreurHttp(409, `la version ${enService.version} est en service : donnez un numéro plus grand`, { code: 'version-non-augmentee' });
        const { plan } = miseAJourAVenir(session.dossier, { modele, catalogue });
        if (plan?.pending) throw new ErreurHttp(409, 'il reste des décisions à prendre', { code: 'decisions-manquantes' });
        const p = await proposer({ demande: `Numéro de la prochaine version : ${version}`, perimetre: [{ application: true }], operations: [{ op: 'remplacer', fichier: 'app.json', chemin: '/version', valeur: version, pourquoi: 'numéro donné à la préparation de la version' }] }, { source: 'analyste' });
        await accepter(p.id, null);
      }
      await preparerVersion(session.dossier, { catalogue, complete: true });
    });
    return repondreMiseAJour(await etatDeMiseAJour('projet'));
  }

  /** GET /api/brouillon/vues : vues métier de la différence finale (modèles résolus des deux états), gardées par état. */
  const vuesBrouillon = new Map();
  async function vuesDuBrouillon() {
    const { fiche, projet, copie, cle } = espacesDuBrouillon();
    if (!vuesBrouillon.has(cle)) {
      const calcul = (async () => {
        const modeles = { avant: await modeleResolu(projet, catalogue), apres: await modeleResolu(copie, catalogue) };
        try {
          return vuesMetier(projet, copie, { modeles, journal: journalDesRenommages(session.dossier, fiche, projet) });
        } catch (e) {
          return { entites: [], workflows: [], ecrans: [], droits: [], indisponible: `les vues du brouillon ne peuvent pas être calculées (${e.message})` };
        }
      })();
      vuesBrouillon.set(cle, calcul);
      calcul.catch(() => vuesBrouillon.delete(cle));
      if (vuesBrouillon.size > 3) vuesBrouillon.delete(vuesBrouillon.keys().next().value);
    }
    return vuesBrouillon.get(cle);
  }

  /** GET /api/brouillon/apercu?persona= : « Ce que verra l'utilisateur » de la différence finale (huit gardés). */
  const apercusBrouillon = new Map();
  async function apercuDuBrouillon(req) {
    const persona = new URL(req.url, 'http://127.0.0.1').searchParams.get('persona') || null;
    const { projet, copie, cle: etatCle } = espacesDuBrouillon();
    const cle = JSON.stringify([etatCle, persona]);
    if (apercusBrouillon.has(cle)) return apercusBrouillon.get(cle);
    let r;
    try {
      r = await apercuUtilisateur(projet, copie, { catalogue, persona, index: { avant: utilisationsDuProjet(projet) } });
    } catch (e) {
      r = { indisponible: `le brouillon ne peut pas être exécuté (${e.message})` };
    }
    apercusBrouillon.set(cle, r);
    if (apercusBrouillon.size > 8) apercusBrouillon.delete(apercusBrouillon.keys().next().value);
    return r;
  }

  /**
   * POST /api/brouillon/revue : page de revue du brouillon entier, autonome et en lecture seule (revue.js), sous
   * <projet>/.defar/revues/brouillon-<horodatage>.html ; la demande est notée dans la fiche du brouillon (`revues`).
   * Les étapes en lecture, la différence finale, les changements hors étapes et le contrôle passent par
   * masquerProposition ; corps { personas: [...] } : personas montrés en plus.
   */
  async function demanderRevueBrouillon(corps = {}) {
    const enPlus = personasEnPlus(corps);
    const { fiche, projet, copie } = espacesDuBrouillon();
    const relecture = await relectureDuBrouillon(session.dossier, { fiche, projet, copie, catalogue, masquer: true });
    const vues = await vuesDuBrouillon();
    let apercu;
    try {
      apercu = await revueParEcran(projet, copie, { catalogue, personasEnPlus: enPlus, index: { avant: utilisationsDuProjet(projet) } });
    } catch (e) {
      apercu = { indisponible: `le brouillon ne peut pas être exécuté (${e.message})` };
    }
    const app = copie.fichiers.get('app.json') ?? {};
    const { date, nom, html, note: ouvert } = await ecrireRevue(nomFichierRevueBrouillon, (d) => pageDeRevueBrouillon({ app: { label: app.label ?? app.name ?? null, nom: app.name ?? null }, relecture, vues, apercu, date: d }), (demande) => noterRevueBrouillon(session.dossier, { ...demande, ecrivain: 'studio' }));
    return { status: 201, corps: { fichier: nom, chemin: `.defar/revues/${nom}`, taille: Buffer.byteLength(html), revue: { date, fichier: nom }, brouillon: ouvert } };
  }

  /** Retour d'un relecteur (texte libre, auteur), saisi par l'analyste dans la revue. */
  async function noterRetour(id, corps) {
    const auteur = typeof corps.auteur === 'string' ? corps.auteur.trim() : '';
    const texte = typeof corps.texte === 'string' ? corps.texte.trim() : '';
    if (!auteur || !texte) throw new ErreurHttp(400, 'retour incomplet : l\'auteur et le texte du retour sont attendus');
    if (auteur.length > 120) throw new ErreurHttp(400, 'auteur trop long (120 caractères au plus)');
    if (texte.length > 5000) throw new ErreurHttp(400, 'retour trop long (5 000 caractères au plus)');
    session.proposition(id);
    const revue = await session.noterRetour(id, { auteur, texte });
    return { revue, proposition: session.proposition(id) };
  }

  // ---- Scénarios (docs/conception-ecrans-scenarios.md, sections 6 et 7) : à la seule page du studio, tenus à l'écart compris.

  /** Ce qui a périmé un passage, en clair : la saisie qui a suivi, si le journal la connaît ; sinon, le modèle a changé. */
  function causeDuPerime(e) {
    if (e.cause === 'scenario') return 'le scénario a changé';
    const lignes = session.brouillon() ? session.journalDesSaisies()?.lignes ?? [] : [];
    const suite = lignes.find((l) => l.statut === 'active' && String(l.date) > e.date && !['scenario', 'besoin'].includes(l.element?.sorte));
    return suite ? `avant la modification de « ${suite.libelle} »` : 'le modèle a changé';
  }

  /**
   * GET /api/scenarios : les scénarios du modèle, l'état du dernier passage de chacun, sans son compte rendu, et les
   * transitions qu'il franchit (« module/fonctionnalité/cycle/nom ») ; `nonVerifiees` : celles qu'aucun ne franchit.
   */
  function listeDesScenarios() {
    const { espace, empreinte } = etatCourant();
    const etats = passages.etats(espace);
    const { transitions, franchies } = transitionsDesScenarios(espace);
    const vues = new Set();
    const scenarios = scenariosDuModele(espace).map(({ sorte, ...s }) => {
      const e = etats.get(`${s.module}:${s.nom}`);
      const franchit = franchies(s.module, contenuElement(espace, { sorte, ...s }));
      for (const t of franchit) vues.add(t);
      return { ...s, etat: e?.etat ?? 'non joué', ...(e?.etat === 'rouge' && e.resultat.etape ? { etape: e.resultat.etape } : {}), ...(franchit.length ? { franchit } : {}) };
    });
    return { empreinte, personnes: Object.keys(espace.fichiers.get('trial.json')?.personas ?? {}).length, scenarios, nonVerifiees: transitions.filter((t) => !vues.has(t.cle)) };
  }

  /**
   * GET /api/scenarios/passage?module=&fonctionnalite=&nom= : dernier passage d'un scénario, rangé comme les étapes de
   * sa fiche. Un résultat périmé dit seulement ce qu'il valait et ce qui l'a dépassé : il n'est plus présenté comme vrai.
   */
  function passageDuScenario(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    let element;
    try { element = elementDemande({ sorte: 'scenario', module: q.get('module'), fonctionnalite: q.get('fonctionnalite'), nom: q.get('nom') }); } catch (x) { throw new ErreurHttp(400, x.message); }
    const { espace } = etatCourant();
    const s = contenuElement(espace, element);
    if (!s) throw new ErreurHttp(404, `le scénario « ${element.nom} » n'existe pas`);
    const e = passages.etats(espace).get(`${element.module}:${element.nom}`) ?? { etat: 'non joué' };
    if (e.etat === 'non joué') return { etat: e.etat };
    if (e.etat === 'périmé') return { etat: e.etat, date: e.date, avant: e.resultat.ok ? 'vert' : 'rouge', cause: causeDuPerime(e) };
    return { etat: e.etat, date: e.date, ...(e.resultat.etape ? { etape: e.resultat.etape } : {}), ...(e.resultat.erreur ? { erreur: e.resultat.erreur } : {}), etapes: phrasesDuPassage(espace, element.module, s, e.resultat) };
  }

  /**
   * GET /api/scenarios/essai : les gestes du dernier essai de la personne, et la fonctionnalité qu'ils montrent. Avec
   * `module` et `fonctionnalite` : leurs étapes en phrases, puis ce que le moteur constate en les rejouant sur le modèle
   * actuel, à confirmer un à un. `sans` : rangs des gestes écartés. Rien n'est écrit : le scénario s'ajoute par une saisie.
   */
  async function scenarioDeLEssai(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const essaye = gestesDesEssais.get(acteurs ? acteurCourant().id : '');
    const { gestes, ignores, trop } = essaye?.gestes() ?? { gestes: [], ignores: [], trop: false };
    const resume = { gestes: gestes.length, ...(gestes.length ? fonctionnaliteDesGestes(gestes, essaye.modele) : {}) };
    const module = q.get('module');
    const fonctionnalite = q.get('fonctionnalite');
    if (!module || !fonctionnalite) return resume;
    const { espace } = etatCourant();
    if (!espace.fichiers.get(`modules/${module}/features/${fonctionnalite}/feature.json`)) throw new ErreurHttp(404, `la fonctionnalité « ${module}:${fonctionnalite} » n'existe pas`);
    const libelle = (e) => essaye.modele.entities[e]?.label?.singular ?? e.split(':').pop();
    const etapes = etapesDesGestes(gestes, { module, sans: new Set((q.get('sans') ?? '').split(',').filter(Boolean).map(Number)), noms: vocabulaireDuScenario(espace, module).noms, libelle });
    const phrases = phrasesDuScenario(espace, module, { steps: etapes.map((e) => e.etape) }).etapes;
    const gardees = etapes.filter((e) => e.garde);
    let passage = [];
    let empeche = null;
    if (gardees.length) {
      const scenario = { id: `essai-${randomBytes(4).toString('hex')}`, label: 'Essai', steps: gardees.map((e) => e.etape) };
      try {
        const { espace: avec } = appliquerOperations(espace, [{ op: 'ajouterScenario', module, fonctionnalite, scenario }]);
        const r = await jouerLesScenarios(avec, { scenario: `${module}:${scenario.id}`, detail: true });
        const resultat = r.resultats.get(`${module}:${scenario.id}`);
        empeche = r.erreurs?.[0] ?? resultat?.erreur ?? null;
        if (resultat) passage = phrasesDuPassage(avec, module, scenario, resultat);
      } catch (e) {
        if (!(e instanceof ErreurEdition)) throw e;
        empeche = e.message;
      }
    }
    // L'état où mène une action réussie est ce qu'un essai montre d'abord : il est proposé coché.
    const cycles = [...espace.fichiers].filter(([f, d]) => d?.type === 'workflow' && f.startsWith(`modules/${module}/`)).map(([, d]) => d);
    const etatDe = (etape) => cycles.find((w) => w.transitions?.some((t) => t.id === etape.transition))?.stateField;
    const aCocher = (etape, constats) => { const etat = etape.transition && etatDe(etape); return constats.map((c) => (etat && Object.hasOwn(c.attente.values ?? {}, etat) ? { ...c, propose: true } : c)); };
    let n = -1;
    return {
      ...resume, ignores, trop, ...(empeche ? { empeche } : {}),
      etapes: etapes.map((e, i) => {
        const vu = e.garde ? passage[n += 1] : null;
        const ecart = vu && !vu.ok ? vu.refus ? `Rejoué maintenant, ce geste est refusé : ${[vu.refus.message, ...vu.refus.details].join(' ; ')}` : vu.attentes.filter((a) => a.ok === false).map((a) => `Rejoué maintenant : ${a.obtenu}`)[0] ?? vu.autres?.[0] : null;
        return { etape: e.etape, garde: e.garde, ...(e.manque !== undefined ? { manque: e.manque } : {}), texte: phrases[i].texte, ...(phrases[i].qui ? { qui: phrases[i].qui } : {}), attentes: phrases[i].attentes.map((a) => a.phrase), ...(ecart ? { ecart } : {}), constats: aCocher(e.etape, vu?.constats ?? []) };
      }),
    };
  }

  /** Décision de l'analyste sur une hypothèse : une proposition de source « analyste », acceptée aussitôt. */
  async function deciderHypothese(identifiant, action, motif) {
    const h = (session.actualiser().fichiers.get('requirements.json')?.assumptions ?? []).find((x) => x.id === identifiant);
    if (!h) throw new ErreurEdition(`l'hypothèse « ${identifiant} » n'existe pas`);
    const op = action === 'confirmer'
      ? { op: 'confirmerHypothese', identifiant, pourquoi: motif || 'confirmée par l\'analyste' }
      : { op: 'rejeterHypothese', identifiant, ...(motif ? { motif } : {}), pourquoi: motif || 'rejetée par l\'analyste' };
    // Proposer et accepter dans une seule section d'écriture (file de la session, verrou du projet) : aucune autre
    // écriture ne s'intercale entre les deux (conception-edition-directe.md, section 11).
    return session.section(async ({ proposer, accepter }) => {
      const p = await proposer({ demande: `${action === 'confirmer' ? 'Confirmer' : 'Rejeter'} l'hypothèse ${identifiant} : « ${h.text} »`, perimetre: [{ application: true }], operations: [op] }, { source: 'analyste' });
      const r = await accepter(p.id, null);
      return { proposition: p.id, ...r };
    });
  }

  // ---- Documents (docs/conception-documents.md, section 11, « Studio », étape 7) : aperçu et approbation du rendu.

  /** Document demandé (module, nom), contrôlé, et sa définition dans l'espace. */
  function documentDemande(espace, module, nom) {
    if ([module, nom].some((v) => typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(v))) throw new ErreurHttp(400, 'document attendu : module et nom');
    const def = espace.fichiers.get(`modules/${module}/documents.json`)?.documents?.[nom];
    if (!def) throw new ErreurHttp(404, `le document « ${nom} » n'existe pas dans le module « ${module} »`);
    return def;
  }

  /**
   * Rendu d'un document à la fin d'un scénario ordinaire, pour un persona, sur la référence (contexte d'exécution
   * partagé de l'aperçu) : { choix, choisi, rendu: { ok, valeurs | raison, pdf? } }. Choix absents : ceux proposés
   * d'office (choixDeLApercu).
   */
  async function rendreLeDocument(espace, { module, nom, scenario, enregistrement, persona }, { pdf = false } = {}) {
    documentDemande(espace, module, nom);
    const choix = choixDeLApercu(espace, module, nom);
    const choisi = scenario ? { scenario, enregistrement: enregistrement ?? choix.scenarios.find((s) => s.id === scenario)?.enregistrements[0] ?? null, persona: persona ?? choix.parDefaut?.persona ?? null } : choix.parDefaut;
    if (!choisi) return { choix, choisi: null, rendu: { ok: false, raison: 'aucun scénario ordinaire ne crée d\'enregistrement de l\'objet du document : écrivez-en un pour voir et approuver son rendu' } };
    // Un scénario tenu à l'écart ou inconnu n'est pas proposé, et ne se demande pas non plus.
    if (!choix.scenarios.some((s) => s.id === choisi.scenario)) throw new ErreurHttp(422, `le scénario « ${choisi.scenario} » n'est pas un scénario ordinaire qui crée un enregistrement de l'objet du document`, { code: 'scenario-non-propose' });
    const contexte = await contexteDExecution(espace, catalogue);
    if (!contexte.valide) return { choix, choisi, rendu: { ok: false, raison: `le modèle a ${contexte.erreurs} erreur${contexte.erreurs > 1 ? 's' : ''} : il ne peut pas être exécuté` } };
    if (!contexte.implementations) return { choix, choisi, rendu: { ok: false, raison: 'le jeu d\'essai (trial.json) ne déclare aucune personne' } };
    const rendu = await rendreALaFinDuScenario(contexte, { document: `${module}:${nom}`, scenario: choisi.scenario, enregistrement: choisi.enregistrement, persona: choisi.persona }, { pdf });
    return { choix, choisi, rendu };
  }

  /** GET /api/apparence/logo et /police : les octets du seul fichier que cite le thème, pour l'aperçu de la page « Application ». */
  function apparence(quoi) {
    const r = octetsDeLApparence(session.actualiser(), quoi);
    if (!r) throw new ErreurHttp(404, quoi === 'logo' ? 'l\'application n\'a pas de logo' : 'l\'application n\'a pas de police propre');
    return { ressource: r.type, corps: r.octets };
  }

  /**
   * GET /api/documents/apercu?module=&nom=[&scenario=&enregistrement=&persona=][&format=pdf] : les choix de l'aperçu
   * et le rendu (valeurs canoniques des champs), ou le PDF du même rendu à télécharger (format=pdf).
   */
  async function apercuDuDocument(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const get = (k) => q.get(k) || undefined;
    const espace = session.actualiser();
    const pdf = q.get('format') === 'pdf';
    const r = await rendreLeDocument(espace, { module: get('module'), nom: get('nom'), scenario: get('scenario'), enregistrement: get('enregistrement'), persona: get('persona') }, { pdf });
    if (pdf) {
      if (!r.rendu.ok || !r.rendu.pdf) throw new ErreurHttp(422, r.rendu.raison ?? 'le PDF n\'a pas pu être rendu', { code: 'rendu-impossible' });
      return { pdf: true, fichier: `apercu-${get('nom')}.pdf`, corps: Buffer.from(r.rendu.pdf, 'base64') };
    }
    return r;
  }

  /**
   * GET /api/reprises/essai?module=&nom=[&fichier=] : fichiers d'essai de la reprise (« Tenu à l'écart » pour ceux que
   * seuls des scénarios tenus à l'écart citent), inventaire du fichier choisi et compte rendu du contrôle à blanc par la
   * référence sur l'état courant (src/studio/fiche-reprise.js). Servi à la seule page du studio, jamais à l'assistant.
   */
  async function essaiDeReprise(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const espace = session.actualiser();
    const r = await essaiDeLaReprise(espace, catalogue, { module: q.get('module') ?? '', nom: q.get('nom') ?? '', fichier: q.get('fichier') || null });
    if (r.introuvable) throw new ErreurHttp(404, `la reprise « ${q.get('nom')} » n'existe pas dans le module « ${q.get('module')} »`);
    return r;
  }

  /**
   * GET /api/apercu/historique?entite=<module:Entité>&persona=[&scenario=&enregistrement=][&proposition=<id>&indices=…]
   * Panneau d'historique de l'aperçu « Ce que verra l'utilisateur » (docs/conception-documents.md, section 11 et
   * étape 9 ; src/studio/apercu-historique.js) : le journal d'un enregistrement de l'entité à la fin d'un scénario
   * ordinaire, joué dans la référence, tel que le persona de l'aperçu le lit. L'état joué est celui que montre
   * l'aperçu : le modèle tel qu'il est (le brouillon s'il est ouvert), ou, avec `proposition`, l'état après ses lignes
   * retenues. Rend { choix, choisi, historique: { ok, entrees, total | raison } }.
   */
  async function historiqueDeLApercu(req) {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams;
    const entite = q.get('entite') ?? '';
    if (!/^[A-Za-z0-9_-]{1,120}:[A-Za-z0-9_-]{1,120}$/.test(entite)) throw new ErreurHttp(400, 'objet attendu : entite=<module>:<Entité>');
    const persona = q.get('persona') || null;
    if (!persona) throw new ErreurHttp(400, 'persona attendu : l\'historique se lit avec les droits de la personne de l\'aperçu');
    let espace = session.actualiser();
    const id = q.get('proposition');
    if (id) {
      if (!/^p\d+$/.test(id)) throw new ErreurHttp(400, 'proposition illisible');
      const p = session.proposition(id);
      if (p.statut !== 'en attente') return { choix: null, choisi: null, historique: { ok: false, raison: 'la proposition est décidée : l\'aperçu ne porte que sur une proposition en attente' } };
      const indices = indicesDe(req);
      const ops = p.operations.filter((_, i) => indices === null || indices.includes(i)).map(({ pourquoi, hypothese, ...op }) => op);
      try {
        espace = appliquerOperations(espace, ops).espace;
      } catch (e) {
        return { choix: null, choisi: null, historique: { ok: false, raison: `les lignes retenues ne s'appliquent pas à l'état courant (${e.message})` } };
      }
    }
    const choix = choixDeLHistorique(espace, entite);
    const scenario = q.get('scenario') || null;
    const choisi = scenario
      ? { scenario, enregistrement: q.get('enregistrement') || choix.scenarios.find((s) => s.id === scenario)?.enregistrements[0] || null, persona }
      : choix.parDefaut ? { ...choix.parDefaut, persona } : null;
    if (!choisi) return { choix, choisi: null, historique: { ok: false, raison: 'aucun scénario ordinaire ne crée d\'enregistrement de cet objet : écrivez-en un pour voir son historique' } };
    // Un scénario tenu à l'écart ou inconnu n'est pas proposé, et ne se demande pas non plus.
    if (!choix.scenarios.some((s) => s.id === choisi.scenario)) throw new ErreurHttp(422, `le scénario « ${choisi.scenario} » n'est pas un scénario ordinaire qui crée un enregistrement de cet objet`, { code: 'scenario-non-propose' });
    const contexte = await contexteDExecution(espace, catalogue);
    if (!contexte.valide) return { choix, choisi, historique: { ok: false, raison: `le modèle a ${contexte.erreurs} erreur${contexte.erreurs > 1 ? 's' : ''} : il ne peut pas être exécuté` } };
    if (!contexte.implementations) return { choix, choisi, historique: { ok: false, raison: 'le jeu d\'essai (trial.json) ne déclare aucune personne' } };
    const historique = await historiqueALaFinDuScenario(contexte, { entite, ...choisi });
    return { choix, choisi, historique };
  }

  /**
   * POST /api/documents/approuver { module, nom, scenario, enregistrement, persona, par, valeurs } : « Approuver ce
   * rendu ». Le serveur refait le rendu sur l'état courant (le brouillon s'il est ouvert, sinon le projet) et le
   * compare à celui que la page a montré (`valeurs`) : un rendu changé entre-temps est refusé (409 rendu-change, avec
   * le nouveau rendu), l'approbation ne porte que sur ce que l'analyste a vu. Puis approuverDocument, de source
   * « analyste », proposée et acceptée dans une seule section d'écriture, comme une décision sur une hypothèse.
   */
  async function approuverRendu(corps) {
    const { module, nom, scenario, enregistrement, persona } = corps;
    // Dans le Studio Web, l'approbation porte la personne connectée, jamais un nom saisi.
    const par = acteurCourant()?.nom ?? (typeof corps.par === 'string' ? corps.par.trim() : '');
    if (!par) throw new ErreurHttp(400, 'approbation : votre nom (par) est attendu', { code: 'parametres-invalides' });
    if (par.length > 120) throw new ErreurHttp(400, 'nom trop long (120 caractères au plus)');
    if (!corps.valeurs || typeof corps.valeurs !== 'object' || Array.isArray(corps.valeurs)) throw new ErreurHttp(400, 'approbation : les valeurs du rendu montré (valeurs) sont attendues', { code: 'parametres-invalides' });
    for (const [k, v] of Object.entries({ scenario, enregistrement, persona })) if (typeof v !== 'string' || !v) throw new ErreurHttp(400, `approbation : « ${k} » est attendu`, { code: 'parametres-invalides' });
    return session.section(async ({ proposer, accepter }) => {
      const espace = session.actualiser();
      const r = await rendreLeDocument(espace, { module, nom, scenario, enregistrement, persona });
      if (!r.rendu.ok) throw new ErreurHttp(422, `le rendu ne peut pas être approuvé : ${r.rendu.raison}`, { code: 'rendu-impossible' });
      const ecarts = champsDifferents(corps.valeurs, r.rendu.valeurs);
      if (ecarts.length) throw new ErreurHttp(409, `le rendu a changé depuis son affichage (${ecarts.map((c) => `« ${c} »`).join(', ')}) : relisez-le avant de l'approuver`, { code: 'rendu-change', apercu: r });
      const empreintes = empreintesDuDocument(lecteurDEspace(espace), `${module}:${nom}`);
      const def = documentDemande(espace, module, nom);
      const op = { op: 'approuverDocument', document: `${module}:${nom}`, scenario, enregistrement, persona, valeurs: r.rendu.valeurs, empreintes, par, instant: new Date().toISOString(), pourquoi: 'rendu approuvé par l\'analyste' };
      const p = await proposer({ demande: `Approuver le rendu du document « ${def.label ?? nom} » à la fin du scénario ${scenario}, pour ${persona}`, perimetre: [{ application: true }], operations: [op] }, { source: 'analyste' });
      const a = await accepter(p.id, null);
      return { proposition: p.id, ...a };
    });
  }

  /** Changements hors étapes du brouillon ouvert, en résumés : null s'il n'y en a pas ; résumés null : non détaillés. */
  function horsEtapesResumes(fiche) {
    const ecart = ecartHorsEtapes(session.dossier, fiche, { catalogue });
    return ecart ? { etape: ecart.etape, changements: ecart.changements ? ecart.changements.map((c) => c.resume) : null } : null;
  }

  // ---- Saisies directes (POST /api/saisies, /api/saisies/annuler, /api/saisies/refaire ; GET /api/saisies)

  /**
   * Garde des saisies (décision 9, section 13) : pendant une conversation de l'assistant en mode Proposer (ou qui
   * démarre), 409 ; en mode Discuter, la saisie reste permise. Revérifiée dans la file des décisions.
   */
  const gardeSaisie = () => {
    if (conversations.modeEnCours() === 'proposer') throw new ErreurHttp(409, 'L\'assistant prépare des changements : vos saisies reprendront à la fin', { code: 'conversation-en-cours' });
  };

  /** Anomalies avec leur lieu et l'élément qu'elles désignent, comme celles de l'analyse. */
  function anomaliesSituees(espace, anomalies) {
    return anomaliesEnMots(espace, anomalies).map(({ gravite, code, fichier, chemin, message, lieu, technique }) => {
      const element = elementDe(espace, fichier, chemin);
      return { gravite, code, fichier, chemin, message, lieu, ...(technique ? { technique } : {}), ...(element ? { element } : {}) };
    });
  }

  /** Fiche d'un élément sur un état (celle de son entité pour un membre), ou null (sorte sans fiche, élément disparu). */
  async function ficheDe(espace, element, empreinte) {
    const demande = element.sorte === 'membre' ? { sorte: 'entite', module: element.module, nom: element.entite } : element;
    if (!SORTES_FICHE.includes(demande.sorte)) return null;
    const modele = ['cycle', 'transition', 'regle'].includes(demande.sorte) ? await modeleResolu(espace, catalogue) : null;
    try {
      return ficheElement(espace, demande, { index: utilisationsDe(espace, empreinte), modele });
    } catch (e) {
      if (e instanceof ElementIntrouvable) return null;
      throw e;
    }
  }

  /**
   * L'état écrit par une saisie devient l'état analysé (l'analyse le reprend de la vérification partagée, déjà faite) :
   * GET /api/projet ne le revalide pas. Rend l'analyse.
   */
  function analyseDe(espace, empreinte) {
    const cle = JSON.stringify([empreinte, empreinteCatalogue(catalogue)]);
    if (analyse?.cle !== cle) {
      analyses += 1;
      const resultat = analyser(espace);
      analyse = { cle, resultat };
      resultat.catch(() => { if (analyse?.resultat === resultat) analyse = null; });
    }
    return analyse.resultat;
  }

  /** Réponse commune d'une écriture de saisie (saisie, annulation, reprise) : fiche à jour, compteurs, anomalies. */
  async function bilanDeSaisie(r, element) {
    const a = await analyseDe(r.apres, r.empreinte);
    utilisationsDe(r.apres, r.empreinte, { avant: r.empreinteAvant, fichiers: r.fichiers });
    // Fichiers que la saisie a écrits, avec leur empreinte d'après : la veille ne marque que ce qu'ils expliquent.
    veille.noterEcriture(r.ecriture, Object.fromEntries((r.fichiers ?? []).map((f) => [f, r.apres?.fichiers?.has(f) ? empreinteDocument(r.apres.fichiers.get(f)) : null])));
    return {
      ecrit: true,
      ecriture: r.ecriture,
      empreinte: r.empreinte,
      element,
      fiche: element ? await ficheDe(r.apres, element, r.empreinte) : null,
      // L'empreinte de la fiche (celle de l'entité pour un membre) : la même que fiche.empreinteElement.
      empreinteElement: element ? empreinteElement(r.apres, elementDeLaFiche(element)) : null,
      validation: { valide: a.valide, erreurs: a.anomalies.filter((x) => x.gravite === 'erreur').length, avertissements: a.anomalies.filter((x) => x.gravite !== 'erreur').length },
      compteurs: a.compteurs,
      introduites: anomaliesSituees(r.apres, r.introduites),
      corrigees: anomaliesSituees(r.avant, r.corrigees),
      brouillon: r.brouillon,
      etape: r.etape,
      ligne: r.ligne,
      pile: r.pile,
      touches: modulesTouches(r.fichiers),
      // L'état réduit du projet (celui de GET /api/projet) : la page se redessine depuis la réponse (décision 16).
      projet: resumerPourLaPage(r.apres, session, a, r.empreinte, bons.resumer()),
    };
  }

  /**
   * POST /api/saisies { operation, suite? (une opération, ou une liste), element, empreinteElement, aBlanc?, cible? } : une saisie de l'analyste (section 5) ;
   * `suite`, seconde opération du même geste, écrite dans la même ligne du journal.
   * L'élément est celui de la fiche ouverte, gardé par son empreinte (sinon 409 avec la fiche à jour). Avec `aBlanc`
   * (confirmation d'une suppression, décision 6), rien n'est écrit : la réponse chiffre « Utilisé par » de `cible`
   * (l'élément supprimé ; par défaut celui de la fiche) et nomme les anomalies hors des surfaces.
   */
  async function saisir(corps, composer = null) {
    const element = elementDeSaisie(corps.element);
    const cible = corps.cible === undefined || corps.cible === null ? element : elementDeSaisie(corps.cible, 'l\'élément visé');
    const attendue = corps.empreinteElement ?? null;
    if (attendue !== null && typeof attendue !== 'string') throw new ErreurHttp(400, 'saisie : l\'empreinte de l\'élément (empreinteElement de la fiche) doit être un texte');
    const aBlanc = corps.aBlanc === true;
    if (!aBlanc) gardeSaisie();
    let r;
    try {
      r = await session.saisir({ operation: corps.operation, suite: corps.suite ?? null, composer, element, empreinteElement: attendue, aBlanc, cible: aBlanc ? cible : null }, { garde: aBlanc ? null : gardeSaisie, verifier: verificationPartagee });
    } catch (e) {
      if (!(e instanceof SaisieDepassee)) throw e;
      const fiche = await ficheDe(e.espace, element, empreinteEspace(e.espace));
      throw new ErreurHttp(409, e.message, { code: e.code, fiche, empreinteElement: empreinteElement(e.espace, elementDeLaFiche(element)) });
    }
    if (r.sansEffet) return { ecrit: false, sansEffet: true, element, libelle: r.libelle, resumes: [], message: 'rien ne change : la saisie n\'a pas été enregistrée' };
    if (r.aBlanc) {
      const index = utilisationsDe(r.avant, empreinteEspace(r.avant));
      const hors = horsSurfaces(r.introduites);
      const menage = await menageDe(r.apres, r.introduites, verificationPartagee);
      return {
        ecrit: false,
        aBlanc: true,
        element,
        cible,
        libelle: r.libelle,
        resumes: r.resumes,
        valide: r.valide,
        utilisePar: utilisePar(index.pour(cible, { membres: true })),
        introduites: anomaliesSituees(r.apres, r.introduites),
        corrigees: anomaliesSituees(r.avant, r.corrigees),
        horsSurfaces: hors,
        // Ce qui citait l'élément supprimé et peut partir avec lui, dans la même saisie (src/studio/corrections.js).
        ...(menage ? { menage: { operations: menage.operations, lieux: menage.lieux, restent: anomaliesSituees(menage.apres, menage.restent) } } : {}),
      };
    }
    return { libelle: r.libelle, resumes: r.resumes, ...(await bilanDeSaisie(r, element)) };
  }

  /**
   * POST /api/saisies/annuler et /refaire { brouillon, numero } : la dernière saisie de l'étape en cours (section 10),
   * si c'est encore celle que montre le bouton (`numero`) dans le brouillon que montre la page (`brouillon`, son
   * identifiant : les numéros recommencent à 1 dans chaque brouillon) ; sinon 409 pile-changee avec la pile à jour,
   * rien n'est écrit.
   */
  async function defaire(sens, corps) {
    const geste = sens === 'annuler' ? 'annuler' : 'refaire';
    gardeSaisie();
    if (!Number.isInteger(corps?.numero)) throw new ErreurHttp(400, `${geste} : le numéro de la saisie que montre le bouton est attendu (numero)`, { code: 'numero-attendu' });
    if (typeof corps?.brouillon !== 'string' || !corps.brouillon) throw new ErreurHttp(400, `${geste} : l'identifiant du brouillon que montre la page est attendu (brouillon)`, { code: 'brouillon-attendu' });
    const options = { garde: gardeSaisie, verifier: verificationPartagee, numero: corps.numero, brouillon: corps.brouillon };
    const r = sens === 'annuler' ? await session.annulerSaisie(options) : await session.refaireSaisie(options);
    return { sens, ...(await bilanDeSaisie(r, r.ligne.element ?? null)) };
  }

  /** Lignes retenues passées dans l'adresse (?indices=0,2 ; vide : aucune) ; null si absentes (toutes). */
  function indicesDe(req) {
    const v = new URL(req.url, 'http://127.0.0.1').searchParams.get('indices');
    if (v === null) return null;
    const indices = v.split(',').filter((x) => x.trim() !== '').map(Number);
    if (indices.some((i) => !Number.isInteger(i) || i < 0)) throw new ErreurHttp(400, 'indices illisibles : des entiers séparés par des virgules sont attendus');
    return indices;
  }

  async function api(methode, chemin, req) {
    if (methode === 'GET' && chemin === '/api/projet') {
      const { espace, empreinte, analyse: a } = etatCourant();
      return resumerPourLaPage(espace, session, await a, empreinte, bons.resumer());
    }
    if (methode === 'GET' && chemin === '/api/anomalies') return anomaliesFiltrees(req);
    if (methode === 'GET' && chemin === '/api/propositions') return session.propositions();
    if (methode === 'POST' && chemin === '/api/propositions') {
      const entree = await lireCorps(req);
      const p = await session.proposer(entree, { source: 'studio' });
      return { status: 201, corps: session.proposition(p.id) };
    }
    let m = /^\/api\/propositions\/(p\d+)$/.exec(chemin);
    if (methode === 'GET' && m) {
      // Ouverture de la revue (conception-edition-directe.md, section 12) : une proposition en attente dont la base
      // n'est plus l'état courant est rejouée ; mêmes résumés, sa base est mise à jour, sinon elle est périmée.
      await session.rejouer(m[1]).catch((e) => { if (!(e instanceof ErreurEcriture)) throw e; });
      const p = session.proposition(m[1]);
      const dites = { ...(p.introduites ? { introduites: anomaliesEnMots(session.actualiser(), p.introduites) } : {}), ...(p.corrigees ? { corrigees: anomaliesEnMots(session.actualiser(), p.corrigees) } : {}) };
      return { ...p, ...dites, ...(p.statut === 'en attente' ? revueComposee(p) : {}) };
    }
    m = /^\/api\/propositions\/(p\d+)\/retouches$/.exec(chemin);
    if (methode === 'POST' && m) return { retouches: await session.demanderRetouche(m[1], await lireCorps(req)) };
    m = /^\/api\/propositions\/(p\d+)\/recalculer$/.exec(chemin);
    if (methode === 'POST' && m) {
      await lireCorps(req);
      const recalcul = await session.recalculer(m[1]);
      return { recalcul, proposition: session.proposition(m[1]) };
    }
    m = /^\/api\/propositions\/(p\d+)\/vues$/.exec(chemin);
    if (methode === 'GET' && m) return vuesServies(await vuesDe(m[1], indicesDe(req)));
    m = /^\/api\/propositions\/(p\d+)\/apercu$/.exec(chemin);
    if (methode === 'GET' && m) {
      session.proposition(m[1]);
      const { searchParams } = new URL(req.url, 'http://127.0.0.1');
      return apercuDe(m[1], indicesDe(req), searchParams.get('persona') || null, searchParams.get('moment') === 'avant');
    }
    // Revue sensible (maquette UX-C) : scénarios rejoués sur les choix faits, effet de chaque ligne sur le jeu d'essai.
    m = /^\/api\/propositions\/(p\d+)\/(scenarios|effets)$/.exec(chemin);
    if (methode === 'GET' && m) {
      const p = session.proposition(m[1]);
      if (p.statut !== 'en attente') throw new ErreurHttp(409, `la proposition ${m[1]} est ${p.statut} : ses scénarios ne se rejouent que tant qu'elle attend une décision`);
      const espace = session.actualiser();
      if (m[2] === 'effets') return { effets: await effetsSurLeJeuDEssai(espace, p, { catalogue }) };
      return rejeu.jouer(espace, p, (indicesDe(req) ?? p.lignes.map((l) => l.indice)).filter((i) => i < p.operations.length));
    }
    m = /^\/api\/propositions\/(p\d+)\/(revue|retours)$/.exec(chemin);
    if (methode === 'POST' && m) {
      const corps = await lireCorps(req);
      return m[2] === 'revue' ? demanderRevue(m[1], corps) : noterRetour(m[1], corps);
    }
    m = /^\/api\/propositions\/(p\d+)\/annotations$/.exec(chemin);
    if (methode === 'POST' && m) {
      session.proposition(m[1]);
      return { annotations: await session.annoter(m[1], await lireCorps(req)) };
    }
    m = /^\/api\/revues\/([^/]+)$/.exec(chemin);
    if (methode === 'GET' && m) {
      if (!NOM_REVUE.test(m[1]) || !existsSync(join(DOSSIER_REVUES, m[1]))) throw new ErreurHttp(404, 'revue introuvable');
      return { status: 200, corps: await readFile(join(DOSSIER_REVUES, m[1])), fichier: m[1] };
    }
    m = /^\/api\/propositions\/(p\d+)\/(accepter|refuser)$/.exec(chemin);
    if (methode === 'POST' && m) {
      const corps = await lireCorps(req);
      if (m[2] === 'refuser') return session.refuser(m[1]);
      // Les vues métier sont figées avant l'écriture : après, l'état « avant » n'existe plus.
      const indices = corps.indices ?? null;
      const vues = session.proposition(m[1]).statut === 'en attente' && (indices === null || Array.isArray(indices)) ? await vuesDe(m[1], indices) : null;
      // Version relue : l'état sur lequel la revue montrée a été calculée ; sans elle, la base enregistrée.
      const resultat = await session.accepter(m[1], indices, { brouillon: corps.brouillon === true, version: typeof corps.version === 'string' ? corps.version : null });
      if (vues && !vues.indisponible) await session.section(() => session.noter(m[1], { vues }));
      return { ...resultat, proposition: session.proposition(m[1]) };
    }
    // Application d'office et annulation (docs/conception-application-d-office.md). Sur demande : ces propositions en
    // attente, de la plus ancienne à la plus récente ; celles qui demandent une relecture restent, avec la raison.
    if (methode === 'POST' && chemin === '/api/propositions/appliquer') {
      const { ids } = await lireCorps(req);
      if (!Array.isArray(ids) || !ids.length || ids.some((i) => typeof i !== 'string' || !/^p\d+$/.test(i))) throw new ErreurHttp(400, 'ids : les propositions à appliquer sont attendues');
      const attendent = new Set(session.propositions().filter((p) => p.statut === 'en attente').map((p) => p.id));
      const resultats = [];
      for (const id of [...new Set(ids)].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))) {
        if (!attendent.has(id)) { resultats.push({ id, appliquee: false, raisons: ['elle n\'attend plus de décision, ou elle est périmée'] }); continue; }
        const { appliquee, raisons } = await session.appliquer(id);
        resultats.push({ id, appliquee, raisons });
      }
      return { resultats };
    }
    m = /^\/api\/propositions\/(p\d+)\/annuler$/.exec(chemin);
    if (methode === 'POST' && m) {
      await lireCorps(req);
      const garde = () => { if (conversations.enCours()) throw new ErreurHttp(409, 'une conversation de l\'assistant est en cours sur le brouillon : attendez sa fin ou arrêtez-la avant d\'annuler une proposition'); };
      garde();
      return session.annuler(m[1], { garde });
    }
    // ---- Saisies directes de l'analyste
    if (methode === 'POST' && chemin === '/api/saisies') return saisir(await lireCorps(req));
    if (methode === 'POST' && chemin === '/api/ressources') return deposerRessource(req);
    m = /^\/api\/saisies\/(annuler|refaire)$/.exec(chemin);
    if (methode === 'POST' && m) return defaire(m[1], await lireCorps(req));
    if (methode === 'GET' && chemin === '/api/saisies') return session.journalDesSaisies();
    // ---- Modèle actuel (groupe « Modèle » du menu)
    if (methode === 'GET' && chemin === '/api/modele/index') return indexCourant(req);
    if (methode === 'GET' && chemin === '/api/modele/element') return ficheCourante(req);
    if (methode === 'GET' && chemin === '/api/modele/recherche') return rechercher(req);
    if (methode === 'GET' && chemin === '/api/apparence/logo') return apparence('logo');
    if (methode === 'GET' && chemin === '/api/apparence/police') return apparence('police');
    if (methode === 'GET' && chemin === '/api/modele/schema') return schemaCourant(req);
    // « Et maintenant ? » : ce qu'il reste à faire d'un élément, ou de tout le projet pour l'accueil (suites.js).
    if (methode === 'GET' && chemin === '/api/suites') { const { espace } = etatCourant(); const q = Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams); return q.sorte ? suitesDe(espace, q) ?? { suites: [] } : { restes: restes(espace) }; }
    if (methode === 'GET' && chemin === '/api/modele/structures') return structuresDuModele(req);
    if (methode === 'GET' && /^\/api\/automatismes\/(creation|format|essai)$/.test(chemin)) return automatisme(chemin.split('/').at(-1), req);
    if (methode === 'GET' && chemin === '/api/modele/explication') return explicationDuDroit(req);
    if (methode === 'GET' && chemin === '/api/modele/apercu') return apercuDuModele(req);
    if (methode === 'POST' && chemin === '/api/ecrans/preparer') return preparerUnEcran(await lireCorps(req));
    if (methode === 'GET' && chemin === '/api/regles/vocabulaire') return regleComposee((espace) => vocabulaireDeRegle(espace, Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams)));
    if (methode === 'POST' && /^\/api\/regles\/(essai|scenario)$/.test(chemin)) {
      const corps = await lireCorps(req);
      return regleComposee((espace) => (chemin.endsWith('essai') ? essayerRegle : scenarioDUneRegle)(espace, corps, { catalogue }));
    }
    if (methode === 'GET' && chemin === '/api/ecrans/reglages') return ecranLu(req, reglagesDeLEcran);
    if (methode === 'GET' && chemin === '/api/ecrans/galerie') return laGalerie();
    if (methode === 'GET' && chemin === '/api/ecrans/vignette') return laVignette(req);
    if (methode === 'GET' && chemin === '/api/ecrans/copie') return ecranLu(req, copierEcran);
    if (methode === 'GET' && chemin === '/api/fonctionnalites/copie') {
      const { module, nom } = Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams);
      return laCopie((espace) => copiePossible(espace, { module, nom }));
    }
    if (methode === 'POST' && chemin === '/api/fonctionnalites/preparer') {
      const corps = await lireCorps(req);
      return laCopie((espace) => preparerCopie(espace, corps));
    }
    if (methode === 'POST' && chemin === '/api/objets/lire') {
      const corps = await lireCorps(req);
      return depuisLExistant((espace, o) => lireLExistant(espace, corps, o));
    }
    if (methode === 'POST' && chemin === '/api/objets/lignes') {
      const corps = await lireCorps(req);
      return depuisLExistant((espace) => lireDesLignes(espace, corps));
    }
    if (methode === 'POST' && chemin === '/api/objets/generer/preparer') return preparerUneGeneration(await lireCorps(req));
    if (methode === 'POST' && chemin === '/api/objets/generer') return genererDepuis(await lireCorps(req));
    if (methode === 'GET' && chemin === '/api/modeles-de-cycle') return modelesDeCycle();
    if (methode === 'GET' && chemin === '/api/modeles-de-cycle/extrait') return modeleExtrait(req);
    if (methode === 'POST' && chemin === '/api/modeles-de-cycle/organisation') return modelesDeLOrganisation(await lireCorps(req));
    if (methode === 'POST' && chemin === '/api/objets/preparer') {
      const corps = await lireCorps(req);
      return depuisLExistant((espace, o) => preparerObjet(espace, corps, o));
    }
    if (methode === 'GET' && chemin === '/api/documents/apercu') return apercuDuDocument(req);
    if (methode === 'GET' && chemin === '/api/apercu/historique') return historiqueDeLApercu(req);
    if (methode === 'GET' && chemin === '/api/reprises/essai') return essaiDeReprise(req);
    if (methode === 'POST' && chemin === '/api/documents/approuver') return approuverRendu(await lireCorps(req));
    // ---- Conversation avec l'assistant (moteur d'IA)
    if (methode === 'GET' && chemin === '/api/moteur') return { ...conversations.moteur, limites: conversations.limites, modes: MODES.map((mode) => ({ mode, libelle: LIBELLES_MODES[mode], aide: AIDES_MODES[mode] })), ...(await conversations.disponibilite()) };
    if (methode === 'GET' && chemin === '/api/conversation') return { conversation: conversations.courante() };
    if (methode === 'GET' && chemin === '/api/conversations') return conversations.lister();
    if (methode === 'POST' && chemin === '/api/conversation') {
      const corps = await lireCorps(req);
      try {
        // Élément visé (« Proposer un changement » depuis une vue du modèle) : retrouvé dans le modèle actuel.
        const element = corps.element === undefined || corps.element === null ? null : decrireElement(session.actualiser(), corps.element);
        return { status: 202, corps: { conversation: await conversations.demarrer({ demande: corps.demande, suite: corps.suite === true, element, mode: corps.mode, office: corps.office === true }) } };
      } catch (e) {
        if (e instanceof ElementInconnu) throw new ErreurHttp(400, e.message);
        if (e instanceof ConversationEnCours) throw new ErreurHttp(409, e.message);
        throw new ErreurHttp(e instanceof TypeError ? 400 : 503, e.message);
      }
    }
    if (methode === 'POST' && chemin === '/api/conversation/arreter') {
      await lireCorps(req);
      return { conversation: conversations.arreter() ?? conversations.courante() };
    }
    // ---- Brouillon
    if (methode === 'GET' && chemin === '/api/brouillon') {
      const fiche = session.brouillon();
      const validation = fiche ? await etatCourant().analyse : null;
      return {
        ouvert: fiche,
        etapes: fiche?.etapes ?? [],
        etape: fiche ? etapeCourante(fiche) : null,
        changements: fiche ? changementsDuBrouillon(session.dossier, { catalogue }).map(({ resume, nature, bloc }) => ({ resume, nature, bloc })) : [],
        // Changements faits à la main dans la copie depuis la dernière étape : signalés (décision 10).
        horsEtapes: fiche ? horsEtapesResumes(fiche) : null,
        // Journal des saisies directes : lignes, étape « Saisies directes » en cours, annuler et refaire.
        saisies: fiche ? session.journalDesSaisies() : null,
        validation: validation ? { valide: validation.valide, erreurs: validation.anomalies.filter((a) => a.gravite === 'erreur').length, avertissements: validation.anomalies.filter((a) => a.gravite !== 'erreur').length } : null,
        historique: historiqueBrouillons(session.dossier),
      };
    }
    if (methode === 'GET' && chemin === '/api/brouillon/relecture') return relectureCourante();
    if (methode === 'GET' && chemin === '/api/dossier') return dossierCourant(req);
    // ---- Mise à jour de l'application en service
    if (methode === 'GET' && chemin === '/api/mise-a-jour') return miseAJourCourante(req);
    if (methode === 'POST' && chemin === '/api/mise-a-jour/decider') return deciderLaMiseAJour(await lireCorps(req));
    if (methode === 'POST' && chemin === '/api/mise-a-jour/preparer') return preparerLaVersion(await lireCorps(req));
    if (methode === 'POST' && chemin === '/api/mise-a-jour/repetition') {
      const { rapport } = await lireCorps(req);
      await session.section(() => deposerRepetition(session.dossier, rapport));
      return repondreMiseAJour(await etatDeMiseAJour('projet'));
    }
    if (methode === 'POST' && chemin === '/api/mise-a-jour/rouvrir') {
      await lireCorps(req);
      await session.section(() => rouvrirPreparation(session.dossier));
      return repondreMiseAJour(await etatDeMiseAJour('projet'));
    }
    if (methode === 'GET' && chemin === '/api/brouillon/vues') return vuesServies(await vuesDuBrouillon());
    if (methode === 'GET' && chemin === '/api/brouillon/apercu') return apercuDuBrouillon(req);
    if (methode === 'POST' && chemin === '/api/brouillon/revue') return demanderRevueBrouillon(await lireCorps(req));
    if (methode === 'POST' && chemin === '/api/brouillon/annotations') {
      const corps = await lireCorps(req);
      return { annotations: await session.section(() => annoterBrouillon(session.dossier, corps, { ecrivain: 'studio' })) };
    }
    if (methode === 'POST' && chemin === '/api/brouillon/revenir') {
      const corps = await lireCorps(req);
      // L'assistant travaille sur le brouillon pendant une conversation : le changer sous lui fausserait ses
      // propositions (préparées sur un état qui disparaît). On attend la fin de la conversation.
      // La vérification est refaite dans la file des décisions : le retour peut y attendre une acceptation, le
      // temps qu'une conversation démarre.
      const garde = () => {
        if (conversations.enCours()) throw new ErreurHttp(409, 'une conversation de l\'assistant est en cours sur le brouillon : attendez sa fin ou arrêtez-la avant de revenir en arrière');
      };
      garde();
      // Ce que montrait la page (relecture de l'étape 9) : le brouillon, sa dernière étape et le compteur de son
      // journal des saisies ; une étape ajoutée ou une saisie faite depuis (autre onglet, serveur MCP lancé à part)
      // fait refuser le retour (409 etapes-changees, avec les étapes à jour) au lieu d'annuler ce qui n'a pas été vu.
      const vu = corps.brouillon !== undefined || corps.derniere !== undefined || corps.journal !== undefined
        ? { brouillon: corps.brouillon ?? null, derniere: corps.derniere ?? null, journal: corps.journal ?? null } : null;
      try {
        return await session.revenirBrouillon(corps.etape, { garde, vu });
      } catch (e) {
        if (e instanceof ErreurEdition && e.code === 'etapes-changees') throw new ErreurHttp(409, e.message, { code: e.code, etapes: e.etapes ?? [] });
        throw e;
      }
    }
    m = /^\/api\/brouillon\/(ouvrir|publier|abandonner)$/.exec(chemin);
    if (methode === 'POST' && m) {
      const corps = await lireCorps(req);
      if (m[1] === 'ouvrir') return session.ouvrirBrouillon(typeof corps.nom === 'string' ? corps.nom : undefined);
      // L'aperçu lancé sur le brouillon ne suit plus rien une fois celui-ci publié ou abandonné : il est arrêté.
      const arreterEssai = async () => { if (essai) { await fermerServeur(essai.serveur); essai = null; } };
      if (m[1] === 'publier') {
        try {
          const r = await session.publierBrouillon();
          await arreterEssai();
          return r;
        } catch (e) {
          if (e.anomalies) throw Object.assign(new ErreurHttp(409, e.message), { anomalies: e.anomalies });
          throw e;
        }
      }
      const fiche = await session.abandonnerBrouillon(typeof corps.motif === 'string' ? corps.motif : undefined);
      await arreterEssai();
      return fiche;
    }
    // ---- Besoin, hypothèses, scénarios
    if (methode === 'GET' && chemin === '/api/besoin') {
      const espace = session.actualiser();
      // L'empreinte du besoin garde les saisies de la page Besoin (POST /api/saisies, élément « besoin »).
      // `perimes` : scénarios joués avant le dernier changement, que la page rejoue d'elle-même.
      return { ...etatDuBesoin(espace, passages.aJour(espace)), perimes: passages.perimes(espace), empreinteElement: empreinteElement(espace, { sorte: 'besoin' }) };
    }
    // Ce que le besoin pourrait citer, et ce dont il ne parle pas : lu à l'ouverture d'une fenêtre, pas avec la page.
    if (methode === 'GET' && chemin === '/api/besoin/suggestions') {
      const s = suggestionsPour(session.actualiser(), new URL(req.url, 'http://studio').searchParams.get('pour'));
      if (!s) throw new ErreurHttp(404, 'cette exigence n\'existe pas, ou n\'existe plus');
      return s;
    }
    if (methode === 'GET' && chemin === '/api/besoin/ecarts') return ecartsDuBesoin(session.actualiser());
    if (methode === 'POST' && chemin === '/api/besoin/lire') { const corps = await lireCorps(req, 7 * 1024 * 1024); return depuisLExistant(() => lireLeDocument(corps)); }
    if (methode === 'GET' && chemin === '/api/scenarios') return listeDesScenarios();
    if (methode === 'GET' && chemin === '/api/scenarios/vocabulaire') {
      const module = new URL(req.url, 'http://studio').searchParams.get('module');
      const espace = session.actualiser();
      if (!module || !espace.fichiers.has(`modules/${module}/module.json`)) throw new ErreurHttp(404, `module inconnu du projet : ${module ?? '(aucun)'}`);
      return vocabulaireDuScenario(espace, module);
    }
    if (methode === 'GET' && chemin === '/api/scenarios/essai') return scenarioDeLEssai(req);
    if (methode === 'GET' && chemin === '/api/scenarios/passage') return passageDuScenario(req);
    if (methode === 'POST' && chemin === '/api/scenarios/jouer') {
      const corps = await lireCorps(req);
      const espace = session.actualiser();
      await passages.jouer(espace, typeof corps.scenario === 'string' ? corps.scenario : undefined);
      return { ...etatDuBesoin(espace, passages.aJour(espace)), empreinteElement: empreinteElement(espace, { sorte: 'besoin' }) };
    }
    m = /^\/api\/hypotheses\/([A-Za-z][A-Za-z0-9-]*)\/(confirmer|rejeter)$/.exec(chemin);
    if (methode === 'POST' && m) {
      const corps = await lireCorps(req);
      return deciderHypothese(m[1], m[2], typeof corps.motif === 'string' && corps.motif.trim() ? corps.motif.trim() : null);
    }
    // ---- Bon de livraison
    if (methode === 'GET' && chemin === '/api/bon') return bons.lire();
    if (methode === 'POST' && chemin === '/api/bon/fabriquer') {
      await lireCorps(req);
      return { status: 202, corps: { enCours: await bons.fabriquer() } };
    }
    if (methode === 'POST' && chemin === '/api/bon/reserves') {
      const { bon, reserve, lue } = await lireCorps(req);
      return bons.marquer({ bon, reserve, lue: lue === true });
    }
    if (methode === 'POST' && chemin === '/api/bon/signer') return bons.signer(await lireCorps(req));
    if (methode === 'GET' && chemin === '/api/bon/page') {
      const { fiche, espace } = bons.courant();
      const { bon } = bons.lire();
      return { status: 200, corps: Buffer.from(pageDuBon({ bon, ecartes: idsTenusAEcart(espace), date: new Date().toISOString() })), fichier: nomFichierBon(fiche.bon.application?.version) };
    }
    if (methode === 'GET' && chemin === '/api/bon/detail') {
      // Le bon de la chaîne de fabrication, tel quel : références techniques et scénarios tenus à l'écart compris.
      const { fiche } = bons.courant();
      return { markdown: bonEnMarkdown(fiche.bon), fichier: nomFichierBon(fiche.bon.application?.version, 'md') };
    }
    if (methode === 'POST' && chemin === '/api/flux/ticket') {
      await lireCorps(req);
      return tickets.emettre();
    }
    if (methode === 'POST' && chemin === '/api/maquettes') return genererMaquettes();
    if (methode === 'POST' && chemin === '/api/essayer') return lancerEssai(req);
    if (methode === 'POST' && chemin === '/api/essai/corriger') return corrigerDepuisLEssai(await lireCorps(req));
    if (methode === 'POST' && chemin === '/api/essai/annuler') return annulerDepuisLEssai(await lireCorps(req));
    throw new ErreurHttp(404, `ressource inconnue : ${methode} ${chemin}`);
  }

  const envoyer = (res, status, corps, type = TYPES['.json'], entetes = {}) => {
    const contenu = typeof corps === 'string' || Buffer.isBuffer(corps) ? corps : JSON.stringify(corps);
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...entetes });
    res.end(contenu);
  };

  const serveur = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      const hote = (req.headers.host ?? '').replace(/:\d+$/, '');
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(hote)) throw new ErreurHttp(403, 'hôte refusé');
      const chemin = url.pathname;
      if (chemin === '/api/flux') {
        // EventSource n'envoie pas d'en-tête : la page présente un ticket à usage unique (POST /api/flux/ticket).
        // Le jeton lui-même n'est pas accepté dans l'adresse d'une connexion durable.
        if (req.method !== 'GET') throw new ErreurHttp(405, 'méthode non permise');
        if (!jetonValide(req.headers['x-defar-jeton']) && !tickets.consommer(url.searchParams.get('ticket'))) throw new ErreurHttp(401, 'ticket absent, expiré ou déjà utilisé : demandez-en un (POST /api/flux/ticket)');
        if (!diffuseur.accepte()) throw new ErreurHttp(503, 'trop de flux ouverts, ou studio en cours d\'arrêt');
        return diffuseur.abonner(req, res);
      }
      if (chemin.startsWith('/api/')) {
        // Opérations, migrations et résumés des types du catalogue : chargés une fois, avant toute requête.
        await session.types();
        if (!jetonValide(req.headers['x-defar-jeton'] ?? url.searchParams.get('jeton'))) throw new ErreurHttp(401, 'jeton absent ou invalide : ouvrez le studio par l\'adresse affichée à son lancement');
        // Seul le dépôt d'une ressource reçoit un corps multipart (il le contrôle lui-même) ; toute autre écriture, du JSON.
        if (req.method === 'POST' && chemin !== '/api/ressources' && !/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new ErreurHttp(415, 'corps JSON attendu (content-type: application/json)');
        let r;
        try { r = await avecActeur(acteurs ? lireActeur(req.headers[ENTETE_ACTEUR]) : null, () => api(req.method, chemin, req)); } finally {
          // Une écriture du studio (même refusée en partie) : les pages abonnées en sont averties sans attendre.
          if (req.method === 'POST' && chemin !== '/api/flux/ticket') veille.verifier();
        }
        // Aperçu d'un document en PDF : un fichier à télécharger, jamais rendu dans l'origine du studio.
        if (r?.pdf === true && Buffer.isBuffer(r.corps)) {
          res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${r.fichier}"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
          return res.end(r.corps);
        }
        // Logo ou police : lus par la page, jamais ouverts comme une page.
        if (r?.ressource && Buffer.isBuffer(r.corps)) return envoyer(res, 200, r.corps, r.ressource, { 'content-disposition': 'attachment', 'content-security-policy': "default-src 'none'; sandbox" });
        // Page de revue exportée : un fichier à télécharger (jamais rendue dans l'origine du studio).
        if (r?.fichier && Buffer.isBuffer(r.corps)) {
          res.writeHead(200, { 'content-type': TYPES['.html'], 'content-disposition': `attachment; filename="${r.fichier}"`, 'content-security-policy': POLITIQUE, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
          return res.end(r.corps);
        }
        if (r && typeof r === 'object' && 'status' in r && 'corps' in r) return envoyer(res, r.status, r.corps, TYPES['.json'], r.entetes ?? {});
        return envoyer(res, 200, r);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErreurHttp(405, 'méthode non permise');
      // Le client (clients/studio), ou comment le construire.
      const racine = chemin === '/' || chemin === '/index.html';
      if (racine && nouveauConstruit()) return envoyer(res, 200, pageNouveau(), TYPES['.html'], { 'content-security-policy': POLITIQUE_NOUVEAU });
      if (racine) return envoyer(res, 503, pageAConstruire(), TYPES['.html'], { 'content-security-policy': "default-src 'none'; frame-ancestors 'none'" });
      // Adresse de la page pendant la refonte : un lien gardé mène à la même page.
      if (chemin === PAGE_NOUVELLE) { res.writeHead(302, { location: `/${url.search}`, 'cache-control': 'no-store' }); return res.end(); }
      const nouveau = fichierDuNouveau(chemin);
      if (nouveau) return envoyer(res, 200, nouveau.octets, nouveau.type, nouveau.entetes);
      if (chemin === '/chargement.css') return envoyer(res, 200, readFileSync(new URL('./chargement.css', ICI)), TYPES['.css']);
      if (chemin.startsWith('/wf/') && libLocale) {
        const f = fichierSous(libLocale, chemin.slice(4));
        if (f) return envoyer(res, 200, readFileSync(f), TYPES[extname(f)] ?? 'application/octet-stream');
      }
      const mq = /^\/m\/([^/]+)\/(.*)$/.exec(chemin);
      if (mq && maquettes && jetonValide(mq[1])) {
        const f = fichierSous(maquettes.dossier, mq[2] || 'index.html');
        if (f) return envoyer(res, 200, readFileSync(f), TYPES[extname(f)] ?? 'application/octet-stream');
      }
      throw new ErreurHttp(404, 'introuvable');
    } catch (e) {
      if (e instanceof ErreurHttp) return envoyer(res, e.status, { erreur: e.message, ...(e.anomalies ? { anomalies: e.anomalies } : {}), ...(e.details ?? {}) });
      if (e instanceof RefusSaisie) return envoyer(res, 409, { erreur: e.message, code: e.code, ...(e.pile ? { pile: e.pile } : {}) });
      if (e instanceof RefusBon) return envoyer(res, e.code === 'aucun-bon' ? 404 : 409, { erreur: e.message, code: e.code });
      if (e instanceof ErreurEcriture) return envoyer(res, 409, { erreur: e.message, code: e.code ?? null });
      if (e instanceof ErreurMiseAJour || e instanceof ErreurDecision) return envoyer(res, 409, { erreur: e.message, code: e.code });
      if (e instanceof ErreurEdition) return envoyer(res, 400, { erreur: e.message, indice: e.indice ?? null, ...(e.code ? { code: e.code } : {}), ...(e.champ ? { champ: e.champ } : {}) });
      if (e?.name === 'ProjetInvalide') return envoyer(res, 409, { erreur: e.message, anomalies: e.anomalies });
      return envoyer(res, 500, { erreur: e.message });
    }
  });

  return {
    serveur,
    jeton,
    session,
    conversations,
    bons,
    flux: diffuseur,
    veille,
    /** Nombre d'analyses (validations) faites depuis le lancement : la validation n'est relancée que si l'état change. */
    analyses: () => analyses,
    /** Studio Web : la personne quitte son essai. */
    quitterEssai: (id) => essais.delete(id),
    async fermer() {
      conversations.arreter();
      await conversations.attendre().catch(() => {});
      await bons.fermer();
      // Les pages abonnées reçoivent « fin », puis leur flux est terminé : rien ne reste ouvert.
      diffuseur.fermer();
      veille.arreter();
      if (essai) await fermerServeur(essai.serveur);
      if (porte) await fermerServeur((await porte).serveur);
      await fermerServeur(serveur);
      for (const d of temporaires) rmSync(d, { recursive: true, force: true });
    },
  };
}

/** Démarre le studio sur 127.0.0.1 ; rend { adresse (avec le jeton), port, fermer, … }. */
export async function demarrerStudio(dossier, { port = 0, ...options } = {}) {
  const studio = creerStudio(dossier, options);
  await new Promise((ok, ko) => { studio.serveur.once('error', ko); studio.serveur.listen(port, '127.0.0.1', ok); });
  const ouvert = studio.serveur.address().port;
  return { ...studio, port: ouvert, base: `http://127.0.0.1:${ouvert}`, adresse: `http://127.0.0.1:${ouvert}/?jeton=${studio.jeton}` };
}
