// Moteur d'exécution de référence : il exécute un modèle résolu (src/resolution.js) en mémoire, avec
// les mêmes droits, règles, workflow et erreurs que toute application fabriquée (docs/execution.md,
// docs/contrat-api.md). Il sert à essayer une application tout de suite, à jouer ses scénarios, et de
// référence pour qualifier chaque cible.
import { createHash } from 'node:crypto';
import { evaluer, estVrai, ErreurEvaluation, operateursNonTraduisibles } from '../evaluation.js';
import { lireDate, lireHeure, lireInstant, dateDansFuseau } from '../operateurs.js';
import { Magasin, identifiantDe } from './magasin.js';
import { cleCanonique } from '../cles.js';
import { Probleme, refuser, interdit, introuvable, invalide, mauvaiseRequete } from './probleme.js';
import { ENTITE, estObjet, vide, isoDe, cheminsDe, entierLu } from './commun.js';
import * as flux from './workflow.js';
import * as faits from './evenements.js';
import * as actions from './actions.js';
import * as historique from './historique.js';
import * as journal from './journal.js';
import * as documents from './documents.js';
import * as numerotation from './numerotation.js';
import { analyserFormat } from '../numerotation.js';
import { agreger as calculerAgregat } from './agregats.js';
import { filtrerContenu } from './meta.js';
import * as minuteurs from './minuteurs.js';
import { CAPACITES_D_EXECUTION, motifsRefuses } from '../primitives.js';
import { calculeDesDelais } from '../delais.js';
import { CAPACITE_DES_MOTS, motsDuModele } from '../operateurs.js';
import { designeUnTableauAExporter } from '../tableaux-exportes.js';
import * as parametres from './parametres.js';
import * as organisation from './organisation.js';
import * as reprise from './reprise.js';
import * as remplacements from './remplacements.js';
import { dansLaPortee } from '../portee.js';
import { refusDeFichier } from '../fichiers-admis.js';

const NIVEAUX = { none: 0, read: 1, write: 2 };
const A_UN = new Set(['manyToOne', 'oneToOne']);
const TEXTES = new Set(['text', 'email', 'phone', 'url']);
const NOMBRES = new Set(['integer', 'decimal', 'amount']);
const SYSTEME = Object.freeze({ systeme: true, login: null, roles: [], appRoles: [], label: 'Système' });

export { isoDe };

/** Rubriques de premier niveau d'un modèle résolu, par format (docs/modele-resolu.md). */
const RUBRIQUES_1 = ['format', 'app', 'modules', 'roles', 'menu', 'enums', 'entities', 'rules', 'moduleRoles', 'features', 'screens',
  'workflows', 'events', 'subscriptions', 'notifications', 'elements', 'seed', 'toImplement', 'icons'];
const RUBRIQUES = {
  'defar-modele/1': new Set(RUBRIQUES_1),
  'defar-modele/2': new Set([...RUBRIQUES_1, 'capabilities', 'organization', 'timers', 'services', 'settings', 'documents', 'imports', 'actions']),
};

/**
 * Contrôle d'un modèle au chargement (docs/conception-primitives.md, section 5.2) : format connu
 * (defar-modele/1 ou /2), aucune rubrique de premier niveau inconnue, capacités requises toutes connues
 * du moteur de référence (une capacité element:… ne l'est jamais : la référence n'exécute aucune
 * extension de socle), motifs des services dans le sous-ensemble sans retour arrière. Lève une erreur
 * qui nomme ce qui manque.
 */
export function controlerModele(modele) {
  const rubriques = RUBRIQUES[modele?.format];
  if (!rubriques) throw new Error(`format de modèle inconnu : ${modele?.format} (le moteur de référence lit defar-modele/1 et defar-modele/2)`);
  const inconnues = Object.keys(modele).filter((k) => !rubriques.has(k));
  if (inconnues.length) throw new Error(`rubrique${inconnues.length > 1 ? 's' : ''} inconnue${inconnues.length > 1 ? 's' : ''} dans un modèle ${modele.format} : ${inconnues.join(', ')}`);
  if (modele.format === 'defar-modele/2') {
    if (!Array.isArray(modele.capabilities)) throw new Error('un modèle defar-modele/2 porte la liste capabilities');
    const manquantes = modele.capabilities.filter((c) => !CAPACITES_D_EXECUTION.includes(c));
    if (manquantes.length) throw new Error(`le moteur de référence ne sait pas exécuter ${manquantes.join(', ')} : capacité${manquantes.length > 1 ? 's' : ''} requise${manquantes.length > 1 ? 's' : ''} par le modèle`);
  }
  // Organisation et rôles réservés à une structure (docs/conception-cloisonnement.md, décision 11) : refusés
  // sans la capacité organization/1, y compris dans un modèle /1 (où une notion inconnue serait sinon ignorée).
  const avecOrganisation = (modele.capabilities ?? []).includes('organization/1');
  const reserves = Object.entries(modele.moduleRoles ?? {}).filter(([, r]) => r?.for !== undefined).map(([ref]) => ref);
  if (!avecOrganisation && reserves.length) throw new Error(`rôle${reserves.length > 1 ? 's' : ''} réservé${reserves.length > 1 ? 's' : ''} à une structure (for) sans la capacité organization/1 : ${reserves.join(', ')}`);
  if (!avecOrganisation && modele.organization !== undefined) throw new Error('rubrique organization sans la capacité organization/1');
  if (avecOrganisation && !modele.organization) throw new Error('la capacité organization/1 est requise, mais le modèle ne porte pas la rubrique organization');
  // Cloisonnement des données (décision 11) : dataScope et scope refusés sans dataScope/1, qui requiert organization/1.
  const avecCloisonnement = (modele.capabilities ?? []).includes('dataScope/1');
  const cloisonnees = Object.entries(modele.entities ?? {}).filter(([, e]) => e?.behaviors?.dataScope !== undefined).map(([ref]) => ref);
  const portees = Object.entries(modele.moduleRoles ?? {}).filter(([, r]) => r?.scope !== undefined).map(([ref]) => ref);
  if (!avecCloisonnement && cloisonnees.length) throw new Error(`entité${cloisonnees.length > 1 ? 's' : ''} cloisonnée${cloisonnees.length > 1 ? 's' : ''} (dataScope) sans la capacité dataScope/1 : ${cloisonnees.join(', ')}`);
  if (!avecCloisonnement && portees.length) throw new Error(`rôle${portees.length > 1 ? 's' : ''} avec une portée (scope) sans la capacité dataScope/1 : ${portees.join(', ')}`);
  if (avecCloisonnement && !avecOrganisation) throw new Error('la capacité dataScope/1 requiert organization/1');
  // Documents (docs/conception-documents.md, décision 19) : rubrique documents, rubrique documents des rôles,
  // spécimens renderOnly et action produce refusés sans la capacité documents/1 (un socle qui l'ignore servirait le
  // spécimen ou ne produirait rien).
  if (!(modele.capabilities ?? []).includes('documents/1')) {
    const usages = [
      ...Object.keys(modele.documents ?? {}).length ? ['rubrique documents'] : [],
      ...Object.entries(modele.moduleRoles ?? {}).filter(([, r]) => r?.documents !== undefined).map(([ref]) => `documents du rôle ${ref}`),
      ...Object.entries(modele.entities ?? {}).flatMap(([ref, e]) => Object.entries(e?.members ?? {}).filter(([, m]) => m?.renderOnly).map(([nom]) => `spécimen ${ref}.${nom}`)),
      ...(modele.workflows ?? []).flatMap((w) => (w.transitions ?? []).filter((t) => (t.onComplete ?? []).some((a) => a.produce)).map((t) => `action produce de ${w.id}/${t.id}`)),
    ];
    if (usages.length) throw new Error(`documents sans la capacité documents/1 : ${usages.join(', ')}`);
  }
  // Références séquentielles (décision 19) : propriété sequence et action assign refusées sans sequences/1 (un socle
  // qui l'ignore n'attribuerait aucun numéro), y compris dans un modèle /1. Format relu ici : un format invalide aussi.
  if (!(modele.capabilities ?? []).includes('sequences/1')) {
    const usages = [
      ...Object.entries(modele.entities ?? {}).flatMap(([ref, e]) => Object.entries(e?.members ?? {}).filter(([, m]) => m?.sequence !== undefined).map(([nom]) => `référence séquentielle ${ref}.${nom}`)),
      ...(modele.workflows ?? []).flatMap((w) => (w.transitions ?? []).filter((t) => (t.onComplete ?? []).some((a) => a?.assign !== undefined)).map((t) => `action assign de ${w.id}/${t.id}`)),
    ];
    if (usages.length) throw new Error(`références séquentielles sans la capacité sequences/1 : ${usages.join(', ')}`);
  }
  // Personnes écartées des approbateurs (docs/conception-exclusion-approbateurs.md, décision 11) : une séparation des
  // tâches promise n'est jamais ignorée, y compris dans un modèle /1.
  if (!(modele.capabilities ?? []).includes('excludedApprovers/1')) {
    const usages = (modele.workflows ?? []).flatMap((w) => Object.entries(w.approvals ?? {}).filter(([, c]) => c?.excludeApprovers !== undefined).map(([id]) => `circuit ${w.id}/${id}`));
    if (usages.length) throw new Error(`personnes écartées des approbateurs (excludeApprovers) sans la capacité excludedApprovers/1 : ${usages.join(', ')}`);
  }
  // Remplacement d'un approbateur (docs/conception-remplacements.md, D14) : refusé sans la capacité, un socle qui
  // l'ignorerait n'ouvrant la demande à personne d'autre.
  if (!(modele.capabilities ?? []).includes('delegation/1')) {
    const usages = [
      ...(modele.workflows ?? []).flatMap((w) => Object.entries(w.approvals ?? {}).filter(([, c]) => c?.delegation !== undefined).map(([id]) => `circuit ${w.id}/${id}`)),
      ...Object.entries(modele.moduleRoles ?? {}).filter(([, r]) => r?.replacements !== undefined).map(([ref]) => `remplacements du rôle ${ref}`),
    ];
    if (usages.length) throw new Error(`remplacement d'un approbateur (delegation) sans la capacité delegation/1 : ${usages.join(', ')}`);
  }
  // Journal des modifications (docs/conception-journal-probant.md, J2) : une trace promise n'est jamais perdue en silence.
  if (!(modele.capabilities ?? []).includes('changes/1')) {
    const usages = Object.entries(modele.entities ?? {}).filter(([, e]) => e?.behaviors?.history).map(([ref]) => `entité ${ref}`);
    if (usages.length) throw new Error(`journal des modifications (behaviors.history) sans la capacité changes/1 : ${usages.join(', ')}`);
  }
  for (const [ref, e] of Object.entries(modele.entities ?? {})) {
    for (const [nom, m] of Object.entries(e?.members ?? {})) {
      if (m?.sequence === undefined) continue;
      const { probleme } = analyserFormat(m.sequence?.format);
      if (probleme) throw new Error(`référence séquentielle ${ref}.${nom} : ${probleme}`);
    }
  }
  // Nombre de lignes au plus et lignes répétées d'un document (docs/conception-rapports.md, décision R7).
  if (!(modele.capabilities ?? []).includes('maxItems/1')) {
    const usages = Object.entries(modele.entities ?? {}).flatMap(([ref, e]) => Object.entries(e?.members ?? {}).filter(([, m]) => m?.maxItems !== undefined).map(([nom]) => `${ref}.${nom}`));
    if (usages.length) throw new Error(`nombre de lignes au plus (maxItems) sans la capacité maxItems/1 : ${usages.join(', ')}`);
  }
  if (!(modele.capabilities ?? []).includes('documentRows/1')) {
    const usages = Object.entries(modele.documents ?? {}).filter(([, d]) => d?.rows !== undefined).map(([ref]) => ref);
    if (usages.length) throw new Error(`lignes répétées d'un document (rows) sans la capacité documentRows/1 : ${usages.join(', ')}`);
  }
  // Export d'un tableau désigné (docs/conception-rapports.md, décision R1) : un moteur qui l'ignorerait exporterait un autre tableau.
  if (!(modele.capabilities ?? []).includes('exports/1')) {
    const usages = Object.entries(modele.screens ?? {}).filter(([, s]) => designeUnTableauAExporter(s.content)).map(([ref]) => `écran ${ref}`);
    if (usages.length) throw new Error(`export d'un tableau désigné (target) sans la capacité exports/1 : ${usages.join(', ')}`);
  }
  // Délais par étape (docs/conception-rapports.md, décision R6) : un moteur qui l'ignorerait compterait les enregistrements.
  if (!(modele.capabilities ?? []).includes('stepDurations/1')) {
    const usages = Object.entries(modele.screens ?? {}).filter(([, s]) => calculeDesDelais(s.content)).map(([ref]) => `écran ${ref}`);
    if (usages.length) throw new Error(`délais par étape (source « steps ») sans la capacité stepDurations/1 : ${usages.join(', ')}`);
  }
  // Mots ajoutés aux expressions (docs/conception-regles-avancees.md, section 6).
  if (!(modele.capabilities ?? []).includes(CAPACITE_DES_MOTS)) {
    const usages = motsDuModele(modele);
    if (usages.length) throw new Error(`expressions sans la capacité ${CAPACITE_DES_MOTS} : ${usages.join(', ')}`);
  }
  // Actions métier (docs/conception-actions-metier.md) : un socle qui les ignorerait ne ferait qu'une partie de ce qui est promis.
  if (!(modele.capabilities ?? []).includes('actions/1')) {
    const usages = [
      ...Object.keys(modele.actions ?? {}).map((ref) => `action ${ref}`),
      ...(modele.workflows ?? []).flatMap((w) => (w.transitions ?? []).filter((t) => (t.onComplete ?? []).some((a) => a?.run !== undefined)).map((t) => `action lancée par ${w.id}/${t.id}`)),
      ...(modele.subscriptions ?? []).filter((a) => a?.reaction?.run !== undefined || a?.blocking).map((a) => `abonnement ${a.id}`),
    ];
    if (usages.length) throw new Error(`actions sans la capacité actions/1 : ${usages.join(', ')}`);
  }
  // Reprise de données (docs/conception-reprise.md, section 11) : rubrique imports refusée sans la capacité import/1.
  if (Object.keys(modele.imports ?? {}).length && !(modele.capabilities ?? []).includes('import/1')) {
    throw new Error(`reprises de données sans la capacité import/1 : ${Object.keys(modele.imports).join(', ')}`);
  }
  const refuses = motifsRefuses(modele.services);
  if (refuses.length) throw new Error(`motif hors du sous-ensemble sans retour arrière : ${refuses.join(' ; ')}`);
}

/** Marque, parmi les variables d'une expression, qu'elle appelle une règle : ce que lit la règle n'est pas connu ici. */
const TOUT = '*';
/**
 * Membres cités par une erreur de validation (docs/execution.md, « Membres cités par une erreur ») :
 * propriété cachée, liste de membres enregistrés, ou null s'ils sont inconnus (règle à implémenter…).
 */
export const CITES = Symbol('membres cités');

/** Refus d'une liste trop longue (maxItems ; docs/conception-rapports.md, décision R7). */
const tropDeLignes = (m, lignes) => `« ${m.label} » compte ${lignes} lignes : ${m.maxItems} au plus`;

/** Nombre de chiffres de la partie entière d'un nombre (0 pour une valeur inférieure à 1 en valeur absolue). */
function chiffresEntiers(v) {
  const n = Math.trunc(Math.abs(v));
  if (n === 0) return 0;
  return n < 1e21 ? n.toFixed(0).length : Math.floor(Math.log10(n)) + 1;
}

/** Nombre de chiffres après la virgule de l'écriture la plus courte d'un nombre. */
function decimalesDe(v) {
  const [mantisse, exposant = '0'] = Math.abs(v).toString().split('e');
  return Math.max(0, (mantisse.split('.')[1]?.length ?? 0) - Number(exposant));
}

/** Règles appelées par une expression ({ "rule": … }), sans doublon. */
function reglesAppelees(expr, vues = new Set()) {
  if (Array.isArray(expr)) expr.forEach((e) => reglesAppelees(e, vues));
  else if (estObjet(expr)) {
    for (const [op, args] of Object.entries(expr)) {
      if (op === 'rule') {
        const [ref, params] = Array.isArray(args) ? args : [args];
        if (typeof ref === 'string') vues.add(ref);
        reglesAppelees(params, vues);
      } else reglesAppelees(args, vues);
    }
  }
  return vues;
}

/** Variables (premier segment) lues par une expression ; TOUT si elle appelle une règle. */
function variablesDe(expr, vues = new Set()) {
  if (Array.isArray(expr)) expr.forEach((e) => variablesDe(e, vues));
  else if (estObjet(expr)) {
    for (const [op, args] of Object.entries(expr)) {
      if (op === 'var') {
        const nom = Array.isArray(args) ? args[0] : args;
        if (typeof nom === 'string' && nom !== '') vues.add(nom.split('.')[0]);
      } else if (op === 'measure') {
        // Une mesure lit d'autres enregistrements : ce qui la change n'est pas connu ici.
        vues.add(TOUT);
      } else {
        if (op === 'rule') vues.add(TOUT);
        variablesDe(args, vues);
      }
    }
  }
  return vues;
}

export class Moteur {
  /**
   * @param {object} modele modèle résolu (resoudreProjet)
   * @param {{ implementations?: Map<string, Function>, essai?: object|null }} options
   *   implementations : élément (« module:rules.nom »…) → fonction ;
   *   essai : jeu d'essai du projet ({ clock, personas, data }). Avec lui, le moteur est en mode essai :
   *   les personas sont ses utilisateurs, l'horloge est figée, et une partie à implémenter absente prend
   *   le comportement par défaut de son usage au lieu d'échouer.
   */
  constructor(modele, { implementations = new Map(), essai = null, ressources = new Map() } = {}) {
    controlerModele(modele);
    this.modele = modele;
    // Ressources qui voyagent à côté du modèle (docs/modele-resolu.md, « Ressources ») : empreinte → { octets,
    // mediaType }. À cette étape, seuls les fichiers d'essai cités par les jeux de données en font partie.
    this.ressources = ressources;
    // Logo et police du système de design : une cible qui ne les trouve pas parmi les ressources reçues refuse de
    // démarrer (docs/modele-resolu.md, « Ressources » ; même message que Moteur.verifierRessourcesDuTheme de spring-react).
    for (const jeton of ['logo', 'font']) {
      const empreinte = modele.app?.designSystem?.[jeton]?.resource;
      if (typeof empreinte === 'string' && !ressources.has(empreinte)) {
        throw new Error(`${jeton === 'logo' ? 'le logo' : 'la police'} du système de design (${empreinte}) manque aux ressources transportées`);
      }
    }
    this.fuseau = modele.app.locale?.timezone ?? 'UTC';
    this.implementations = new Map([...flux.ILOTS_INTEGRES, ...implementations]);
    this.essai = essai;
    this.modeEssai = essai !== null;
    // Bornes d'un export (exports.js, LIGNES_MAX et COLONNES_MAX) ; un test en pose de plus petites.
    this.bornesDExport = undefined;
    this.nonImplementes = new Set();
    this.magasin = new Magasin();
    this.horlogeFigee = null;
    this.annuaire = new Map();
    this.livraisonEnCours = false;
    // Actions métier (actions.js) : celle qui s'exécute, et les fiches en cours d'enregistrement (id → { ecrire }).
    this.actionEnCours = null;
    this.enregistrements = new Map();
    this.profondeur = 0; // profondeur de ce qu'émet la réaction en cours (0 hors réaction)
    this.simulations = structuredClone(essai?.services ?? {}); // réponses simulées des services (essai)
    this.SYSTEME = SYSTEME;
    // Rôles de module réservés à une structure (for), filtrés à chaque requête (organisation.js).
    this.rolesReserves = organisation.rolesReserves(modele);
    // Entités cloisonnées (dataScope, capacité dataScope/1) : sans elles, rien du cloisonnement des données ne joue.
    this.avecCloisonnement = Object.values(modele.entities ?? {}).some((e) => e.behaviors?.dataScope);
    // Références séquentielles numérotées à la création (sans action assign qui les cite) : entité → attributs.
    this.numerotesALaCreation = numerotation.attributionsALaCreation(modele);
    // Reprise de données : entités visées (marque _import de la fiche) ; fenêtre ouverte à l'essai sauf importClosed.
    this.entitesReprises = reprise.entitesReprises(modele);
    this.repriseFermee = false;
    this.definirAnnuaire(essai?.personas ?? {});

    // Index du modèle.
    this.transitions = new Map(); // entité → Map(id de transition → { w, t })
    this.workflowsDe = new Map();
    for (const w of modele.workflows) {
      if (!this.workflowsDe.has(w.entity)) { this.workflowsDe.set(w.entity, []); this.transitions.set(w.entity, new Map()); }
      this.workflowsDe.get(w.entity).push(w);
      for (const t of w.transitions) this.transitions.get(w.entity).set(t.id, { w, t });
    }
    this.cycle = new Map(); // entité → événements émis par son cycle de vie
    for (const [ref, ev] of Object.entries(modele.events)) {
      if (!ev.lifecycle || !ev.entity) continue;
      if (!this.cycle.has(ev.entity)) this.cycle.set(ev.entity, []);
      this.cycle.get(ev.entity).push({ ref, ev });
    }
    this.abonnes = new Map();
    for (const a of modele.subscriptions) {
      if (!this.abonnes.has(a.event)) this.abonnes.set(a.event, []);
      this.abonnes.get(a.event).push(a);
    }
    this.referents = new Map(); // entité cible → relations vers un élément qui la désignent
    for (const [ref, e] of Object.entries(modele.entities)) {
      for (const [nom, m] of Object.entries(e.members)) {
        if (m.kind !== 'relation') continue;
        if (!this.referents.has(m.target)) this.referents.set(m.target, []);
        this.referents.get(m.target).push({ ref, nom, membre: m });
      }
    }
  }

  // ---------------------------------------------------------------- horloge

  maintenant() { return this.horlogeFigee ?? Date.now(); }

  instant() { return isoDe(this.maintenant()); }

  aujourdhui() { return dateDansFuseau(this.maintenant(), this.fuseau); }

  /** Fige l'horloge sur un instant (valeur sans décalage lue dans le fuseau de l'application), ou la libère. */
  figerHorloge(instant) {
    if (instant === null) { this.horlogeFigee = null; return; }
    const ms = lireInstant(instant, this.fuseau);
    if (ms === null) mauvaiseRequete(`instant illisible : ${instant}`);
    this.horlogeFigee = ms;
  }

  // ---------------------------------------------------------------- utilisateurs

  /** Annuaire des utilisateurs : { identifiant: { label, login, roles: [rôles applicatifs] } }. */
  definirAnnuaire(personas) {
    this.annuaire = new Map();
    for (const [id, p] of Object.entries(personas ?? {})) this.inscrire({ id, login: p.login ?? id, label: p.label ?? id, appRoles: p.roles ?? [] });
  }

  /**
   * Inscrit (ou met à jour) un utilisateur : en production, à chaque connexion ; à l'essai, les personas.
   * roles : tous les rôles de module inclus par ses rôles applicatifs, y compris ceux réservés à une structure,
   * que session() et membresDuRole filtrent à chaque appel.
   */
  inscrire({ id, login, label, appRoles }) {
    const roles = new Set();
    for (const r of appRoles) for (const inclus of this.modele.roles[r]?.includes ?? []) roles.add(inclus);
    const u = { id: id ?? login, login, label: label ?? login, appRoles: [...appRoles], roles: [...roles] };
    this.annuaire.set(login, u);
    return u;
  }

  /**
   * Session d'un utilisateur désigné par son identifiant de persona ou son identifiant de connexion,
   * construite à chaque requête : ses rôles de module réservés à une structure (for) n'y figurent que s'il y
   * est rattaché au moment de l'appel (docs/conception-cloisonnement.md, décision 8).
   */
  session(identifiant) {
    const u = this.annuaire.get(identifiant) ?? [...this.annuaire.values()].find((x) => x.id === identifiant);
    if (!u) refuser(401, 'unauthenticated', `utilisateur inconnu : ${identifiant}`);
    if (!this.rolesReserves.size || !u.roles.some((r) => this.rolesReserves.has(r))) return u;
    const vaut = organisation.filtreDesRoles(this);
    return { ...u, roles: u.roles.filter((r) => vaut(u.login, r)) };
  }

  /**
   * Identifiants de connexion des utilisateurs qui ont un rôle de module (pour qui il vaut, s'il est réservé à une
   * structure). reference : { ref, enr } de l'enregistrement de référence d'une désignation (décision 9c) ; si son
   * entité est cloisonnée, seuls restent les porteurs dont la portée du rôle couvre sa structure.
   */
  membresDuRole(role, reference = null) {
    const vaut = this.rolesReserves.has(role) ? organisation.filtreDesRoles(this) : () => true;
    let membres = [...this.annuaire.values()].filter((u) => u.roles.includes(role) && vaut(u.login, role));
    if (reference?.ref && reference.enr && organisation.cheminDe(this.modele, reference.ref)) {
      const structure = organisation.structureDeLEnregistrement(this, reference.ref, reference.enr);
      const cache = new Map();
      membres = membres.filter((u) => dansLaPortee(this.ensembleDuRole({ login: u.login }, role, cache), structure));
    }
    return membres.map((u) => u.login).sort();
  }

  /**
   * Ensemble de la portée d'un rôle pour la personne d'une session (organisation.js) : méthode, comme
   * garderOrganisation, pour que les tests de la chaîne la faussent.
   */
  ensembleDuRole(session, role, cache = null) {
    return organisation.ensembleDuRole(this, role, session.login ?? null, cache);
  }

  /** La portée du rôle, pour la personne de la session, couvre-t-elle l'enregistrement (vrai si l'entité n'est pas cloisonnée) ? */
  couvre(session, role, ref, enr, cache = null) {
    if (!organisation.cheminDe(this.modele, ref)) return true;
    return dansLaPortee(this.ensembleDuRole(session, role, cache), organisation.structureDeLEnregistrement(this, ref, enr));
  }

  /**
   * Cible d'une relation visible pour la session (décision 9, a et d) : si la session a un rôle sur l'entité
   * cible, la cible doit lui être visible (acces) ; sinon, sa structure doit être dans la portée d'un des rôles
   * donnés (ceux qui écrivent la source, ou qui la lisent). Toujours vrai pour une cible non cloisonnée.
   */
  cibleVisible(session, refCible, cible, rolesSource) {
    if (session.systeme || !organisation.cheminDe(this.modele, refCible)) return true;
    if (this.rolesSur(session, refCible).length) return this.acces(session, refCible, cible).visible;
    const structure = organisation.structureDeLEnregistrement(this, refCible, cible);
    const cache = new Map();
    return rolesSource.some(({ role }) => dansLaPortee(this.ensembleDuRole(session, role, cache), structure));
  }

  /**
   * Règle de filtre demandée par le client (?rule=) : refus 400 si une règle à expression qu'elle appelle, de
   * proche en proche, lit au-delà d'une relation vers une entité cloisonnée (décision 9b).
   */
  controlerRegleCloisonnee(ref, refListee, vues = new Set()) {
    const r = this.modele.rules[ref];
    if (!r || vues.has(ref)) return;
    vues.add(ref);
    if (r.kind === 'expr') {
      const traverse = [...cheminsDe(r.expr)].find((c) => this.traverseCloisonnement(refListee, c));
      if (traverse) mauvaiseRequete(`filtre : la règle « ${ref} » lit « ${traverse} », au-delà d'une relation vers une entité cloisonnée`);
      for (const appel of reglesAppelees(r.expr)) this.controlerRegleCloisonnee(appel, refListee, vues);
    }
    if (r.kind === 'call') this.controlerRegleCloisonnee(r.rule, refListee, vues);
  }

  /**
   * Une cible nouvelle d'une relation écrite par la session est-elle admise (décision 9a) ? Visible d'elle
   * (cibleVisible), avec pour rôles de la source ceux qui écrivent l'entité source, ou la racine de sa
   * composition pour un enfant (que le moteur écrit au nom du système).
   */
  cibleAdmise(session, refSource, refCible, cible) {
    if (session.systeme || !organisation.cheminDe(this.modele, refCible)) return true;
    const racine = organisation.racineDeComposition(this.modele, refSource);
    const ecrivains = this.rolesSur(session, racine).filter((r) => r.droits.create || r.droits.update);
    return this.cibleVisible(session, refCible, cible, ecrivains);
  }

  /**
   * L'entité est-elle cloisonnée, pour ce qui se lit au-delà d'une relation vers elle (décision 9b) ? Méthode,
   * comme garderOrganisation, pour que les tests de la chaîne la faussent.
   */
  estCloisonnee(ref) {
    return Boolean(organisation.cheminDe(this.modele, ref));
  }

  /** Le chemin (« demande.motif ») traverse-t-il une relation vers une entité cloisonnée (décision 9b) ? */
  traverseCloisonnement(ref, chemin) {
    const segments = String(chemin).split('.');
    let e = this.modele.entities[ref];
    for (let i = 0; i < segments.length - 1; i++) {
      const m = e?.members[segments[i]];
      if (!m || m.kind !== 'relation') return false;
      if (this.estCloisonnee(m.target)) return true;
      e = this.modele.entities[m.target];
    }
    return false;
  }

  /** Garde de l'écriture de l'organisation (décision 5, organisation.js) : méthode, pour que les tests de la chaîne la faussent. */
  garderOrganisation(session, ref, operation, avant, apres, roles) {
    organisation.garderEcriture(this, session, ref, operation, avant, apres, roles);
  }

  /**
   * Rôles de module qui font décider un approbateur désigné par rôle (workflow.js, attend) : ceux de la session
   * de la requête, for appliqué. Méthode, comme garderOrganisation, pour que les tests de la chaîne la faussent.
   */
  rolesPourDecider(session) {
    return session.roles ?? [];
  }

  /** La structure, avec son parent, dépendrait-elle d'elle-même ? (organisation.js ; méthode, comme garderOrganisation) */
  formeUneBoucle(apres) {
    return organisation.formeUneBoucle(this, apres);
  }

  /** Enregistrement de l'entité des utilisateurs lié à un identifiant de connexion, ou null. */
  enregistrementUtilisateur(login) {
    const u = this.modele.app.auth?.user;
    if (!u || login === null || login === undefined) return null;
    return this.magasin.tous(u.entity).find((x) => !x._deleted && x[u.login] === login) ?? null;
  }

  /** Identifiant de connexion désigné par une valeur : enregistrement de l'entité des utilisateurs, ou texte. */
  loginDe(valeur) {
    const u = this.modele.app.auth?.user;
    if (valeur === null || valeur === undefined) return null;
    if (typeof valeur === 'string') {
      if (this.annuaire.has(valeur)) return valeur;
      const enr = u ? this.magasin.lire(u.entity, valeur) : null;
      return enr ? enr[u.login] ?? null : valeur;
    }
    if (estObjet(valeur) && u) {
      if (typeof valeur[u.login] === 'string') return valeur[u.login];
      const enr = valeur.id ? this.magasin.lire(u.entity, valeur.id) : null;
      return enr ? enr[u.login] ?? null : null;
    }
    return null;
  }

  /** Nom affiché d'un utilisateur : celui de son enregistrement, à défaut celui de l'annuaire. */
  nomDe(login) {
    const u = this.modele.app.auth?.user;
    const enr = this.enregistrementUtilisateur(login);
    return enr ? this.affichage(u.entity, enr) : this.annuaire.get(login)?.label ?? login;
  }

  // ---------------------------------------------------------------- modèle

  entite(ref) {
    const e = this.modele.entities[ref];
    if (!e) introuvable(`entité inconnue : ${ref}`);
    return e;
  }

  /** Côté qui porte les identifiants d'une relation à plusieurs-plusieurs ou un-à-un. */
  porteLaRelation(ref, nom, membre) {
    if (membre.relation === 'manyToOne') return true;
    if (membre.relation === 'oneToMany') return false;
    if (!membre.inverse) return true;
    return `${ref}.${nom}` < `${membre.target}.${membre.inverse}`;
  }

  // ---------------------------------------------------------------- vues (données des expressions)

  /**
   * Vue d'un enregistrement pour les expressions et les parties à implémenter : attributs, attributs
   * calculés et relations, lus à la demande et sans filtre de droits (les règles voient tout).
   */
  vue(ref, enr, session = SYSTEME) {
    if (!enr) return null;
    const e = this.modele.entities[ref];
    const v = {};
    const paresseux = (nom, calcul) => {
      let fait = false;
      let valeur;
      Object.defineProperty(v, nom, { enumerable: true, get: () => { if (!fait) { valeur = calcul(); fait = true; } return valeur; } });
    };
    Object.defineProperty(v, ENTITE, { value: ref });
    Object.defineProperty(v, 'id', { enumerable: true, value: enr.id });
    paresseux('_display', () => this.affichage(ref, enr));
    for (const [nom, m] of Object.entries(e.members)) {
      if (m.kind === 'attribute') {
        if (m.computed) paresseux(nom, () => this.calculer(ref, m, v, session));
        else Object.defineProperty(v, nom, { enumerable: true, value: enr[nom] ?? null });
      } else if (A_UN.has(m.relation)) {
        paresseux(nom, () => {
          if (this.porteLaRelation(ref, nom, m)) return this.vue(m.target, this.magasin.lire(m.target, enr[nom]), session);
          const lie = this.magasin.tous(m.target).find((x) => !x._deleted && x[m.inverse] === enr.id);
          return this.vue(m.target, lie, session);
        });
      } else {
        paresseux(nom, () => this.lies(ref, enr, nom, m).map((x) => this.vue(m.target, x, session)));
      }
    }
    return v;
  }

  /** Enregistrements liés par une relation vers plusieurs éléments (non supprimés, dans l'ordre d'insertion). */
  lies(ref, enr, nom, m) {
    if (m.relation === 'manyToMany' && this.porteLaRelation(ref, nom, m)) {
      return (enr[nom] ?? []).map((id) => this.magasin.lire(m.target, id)).filter((x) => x && !x._deleted);
    }
    return this.magasin.tous(m.target).filter((x) => {
      if (x._deleted) return false;
      const lien = x[m.inverse];
      return Array.isArray(lien) ? lien.includes(enr.id) : lien === enr.id;
    });
  }

  /**
   * Texte qui désigne un enregistrement (_display) : la valeur de l'attribut d'affichage de l'entité,
   * enregistré ou calculé (le calcul se fait sans filtre de droits, comme pour les règles). À défaut
   * (pas d'attribut, valeur vide, fichier, relation, calcul en échec ou qui se cite lui-même), le
   * libellé de l'entité suivi de la fin de l'identifiant.
   */
  affichage(ref, enr) {
    const e = this.modele.entities[ref];
    const m = e.display ? e.members[e.display] : null;
    let valeur = null;
    if (m?.kind === 'attribute' && m.type !== 'file' && m.type !== 'image') {
      if (!m.computed) valeur = enr[e.display];
      else {
        const cle = `${ref}#${enr.id}`;
        this.affichagesEnCours ??= new Set();
        if (!this.affichagesEnCours.has(cle)) {
          this.affichagesEnCours.add(cle);
          try {
            valeur = this.calculer(ref, m, this.vue(ref, enr), SYSTEME);
          } catch {
            valeur = null;
          } finally {
            this.affichagesEnCours.delete(cle);
          }
        }
      }
    }
    if (estObjet(valeur) || Array.isArray(valeur)) valeur = null;
    return valeur === null || valeur === undefined ? `${e.label.singular} ${enr.id.slice(-6)}` : String(valeur);
  }

  /** Forme canonique d'une valeur de clé métier de l'entité (src/cles.js), ou null. */
  cleDe(ref, valeur) {
    const e = this.modele.entities[ref];
    return e?.key ? cleCanonique(e.members[e.key]?.type, valeur) : null;
  }

  /** Enregistrement non supprimé dont la clé métier vaut cette valeur (comparée sous sa forme canonique), ou null. */
  parCle(ref, valeur) {
    const e = this.modele.entities[ref];
    const voulue = this.cleDe(ref, valeur);
    if (!e?.key || voulue === null) return null;
    return this.magasin.tous(ref).find((x) => !x._deleted && this.cleDe(ref, x[e.key]) === voulue) ?? null;
  }

  calculer(ref, membre, vue, session) {
    if (membre.computed.toImplement) return this.ilot(membre.computed.element, 'computation', { enregistrement: vue }, session) ?? null;
    return this.evaluer(membre.computed.expr, vue, session);
  }

  // ---------------------------------------------------------------- expressions et règles

  contexte(session, donnees, params) {
    const utilisateur = session.systeme
      ? { enregistrement: null, roles: [] }
      : { enregistrement: this.vue(this.modele.app.auth?.user?.entity, this.enregistrementUtilisateur(session.login)), roles: session.roles };
    const contexte = {
      donnees,
      params,
      horloge: new Date(this.maintenant()),
      fuseau: this.fuseau,
      utilisateur,
      regles: (ref, valeurs, ctx) => this.appelerRegle(ref, valeurs, ctx.donnees, session),
      // Ce que parcourt « measure » : les enregistrements vivants, sans filtre de droits (les règles voient tout).
      enregistrements: (ref) => this.magasin.tous(ref).filter((x) => !x._deleted).map((x) => this.vue(ref, x)),
    };
    // Paramètres applicatifs : valeurs courantes, relues à chaque évaluation (effet immédiat, décision 6).
    const valeurs = parametres.valeursCourantes(this);
    if (valeurs) contexte.parametresApplicatifs = valeurs;
    return contexte;
  }

  evaluer(expr, donnees, session = SYSTEME, params, action) {
    try {
      return evaluer(expr, action ? { ...this.contexte(session, donnees, params), action } : this.contexte(session, donnees, params));
    } catch (e) {
      if (e instanceof ErreurEvaluation && e.cause instanceof Probleme) throw e.cause;
      throw e;
    }
  }

  /**
   * Évalue fn avec un enregistrement de référence de désignation ({ ref, enr } ou null) : roleMembers le prend
   * quand les données évaluées ne portent pas d'entité (décision 9c ; destinataires d'un abonnement).
   */
  avecReferenceDeDesignation(reference, fn) {
    const precedente = this.referenceDeDesignation;
    this.referenceDeDesignation = reference ?? null;
    try {
      return fn();
    } finally {
      this.referenceDeDesignation = precedente;
    }
  }

  /** Appel d'une règle nommée sur des données : rend sa valeur (booléen, valeur calculée, approbateurs). */
  appelerRegle(ref, params, donnees, session = SYSTEME) {
    const regle = this.modele.rules[ref];
    if (!regle) throw new Error(`règle inconnue : ${ref}`);
    if (regle.kind === 'platform') {
      if (ref === 'currentUser') return this.satisfait(this.filtreDeRegle(ref, params, session), donnees, session);
      if (ref === 'roleMembers') {
        // L'enregistrement de chaque membre, à défaut son identifiant de connexion.
        // Désignation réduite par la portée (décision 9c) : la vue de l'appel porte son entité.
        // À défaut, celui d'une désignation en cours (destinataires d'un abonnement : la charge utile n'a pas d'entité).
        const reference = donnees && donnees[ENTITE] ? { ref: donnees[ENTITE], enr: donnees } : this.referenceDeDesignation ?? null;
        return this.membresDuRole(params.role, reference).map((login) => this.vue(this.modele.app.auth?.user?.entity, this.enregistrementUtilisateur(login)) ?? login);
      }
      throw new Error(`règle de la plateforme inconnue : ${ref}`);
    }
    if (regle.kind === 'expr') return this.evaluer(regle.expr, donnees, session, params);
    if (regle.kind === 'call') {
      const transmis = Object.fromEntries(Object.entries(regle.with ?? {}).map(([n, v]) => [n, typeof v === 'string' ? v : this.evaluer(v, donnees, session, params)]));
      return this.appelerRegle(regle.rule, transmis, donnees, session);
    }
    // À implémenter : une règle de filtre rend une expression, évaluée ici sur les données.
    if (regle.usage === 'filter') {
      const filtre = this.filtreDeRegle(ref, params, session);
      return this.satisfait(filtre, donnees, session);
    }
    return this.ilot(regle.element, regle.usage, { enregistrement: donnees, params }, session);
  }

  /**
   * Appelle une partie à implémenter. Sans implémentation : échec explicite, sauf à l'essai où le
   * comportement par défaut de l'usage s'applique (validation et condition passent, un filtre ne
   * montre rien, un calcul est vide, personne n'approuve) et où l'absence est consignée.
   */
  ilot(element, usage, arguments_, session = SYSTEME) {
    const fn = this.implementations.get(element);
    if (!fn) {
      if (!this.modeEssai) refuser(500, 'not-implemented', `la partie à implémenter « ${element} » n'a pas d'implémentation`);
      this.nonImplementes.add(element);
      return { validation: true, condition: true, filter: false, computation: null, approver: null, reaction: undefined }[usage];
    }
    const module = element.split(':')[0];
    const ecriture = usage === 'reaction' || usage === 'api';
    const contexte = {
      ...arguments_,
      donnees: this.accesDonnees(module, ecriture),
      maintenant: this.instant(),
      aujourdhui: this.aujourdhui(),
      utilisateur: session.systeme ? null : this.vue(this.modele.app.auth?.user?.entity, this.enregistrementUtilisateur(session.login)),
      roles: session.roles ?? [],
    };
    // Seules les parties fournies par le moteur lui-même reçoivent le moteur et la session.
    return fn === flux.ILOTS_INTEGRES.get(element) ? fn({ ...contexte, moteur: this, session }) : fn(contexte);
  }

  /** Accès aux données offert aux parties à implémenter : lecture, et écriture pour les réactions. */
  accesDonnees(module, ecriture) {
    const q = (ref) => (ref.includes(':') ? ref : `${module}:${ref}`);
    const lecture = {
      lire: (ref, id) => { const r = this.magasin.lire(q(ref), id); return r && !r._deleted ? this.vue(q(ref), r) : null; },
      chercher: (ref, filtre = null, { tri = [], limite = null } = {}) => {
        let lignes = this.magasin.tous(q(ref)).filter((x) => !x._deleted).map((x) => this.vue(q(ref), x));
        if (filtre !== null) lignes = lignes.filter((v) => estVrai(this.evaluer(filtre, v)));
        if (tri.length) lignes = this.trier(lignes, tri);
        return limite === null ? lignes : lignes.slice(0, limite);
      },
      compter: (ref, filtre = null) => lecture.chercher(ref, filtre).length,
    };
    if (!ecriture) return lecture;
    return {
      ...lecture,
      creer: (ref, valeurs) => this.vue(q(ref), this.magasin.lire(q(ref), this.creer(SYSTEME, q(ref), valeurs, { interne: true }).id)),
      modifier: (ref, id, valeurs) => this.vue(q(ref), this.magasin.lire(q(ref), this.modifier(SYSTEME, q(ref), id, valeurs, { interne: true }).id)),
      supprimer: (ref, id) => { this.supprimer(SYSTEME, q(ref), id); },
      transition: (ref, id, transition, valeurs = {}) => { flux.declencher(this, SYSTEME, q(ref), id, transition, { values: valeurs }); return this.vue(q(ref), this.magasin.lire(q(ref), id)); },
    };
  }

  /**
   * Règles appelées par le filtre d'une liste ou d'un agrégat ({"rule": …}, de proche en proche à travers
   * les règles à expression et les appels) : une règle inconnue, ou à implémenter sans être un filtre
   * (validation, approbateurs…), ne donne pas de prédicat et est refusée (400), avant toute évaluation
   * (docs/expressions.md, « Traduction en requête »).
   */
  controlerReglesDuFiltre(filtre, refListee = null) {
    const vues = new Set();
    const regle = (ref, profondeur, params) => {
      if (typeof ref !== 'string' || profondeur > 20) return;
      const r = this.modele.rules[ref];
      if (!r) mauvaiseRequete(`filtre : la règle « ${ref} » a échoué : règle inconnue : ${ref}`);
      if (ref === 'currentUser' && typeof params?.field !== 'string') mauvaiseRequete('filtre : la règle « currentUser » attend le nom d\'un attribut dans son paramètre « field »');
      if (ref === 'currentUser' && refListee) this.refuserCheminsVersPlusieurs(refListee, [params.field], 'filtre');
      if (vues.has(ref)) return;
      vues.add(ref);
      if (r.kind === 'toImplement' && r.usage !== 'filter') {
        mauvaiseRequete(`filtre : la règle « ${ref} » est à implémenter et n'est pas un filtre : elle ne peut pas servir dans le filtre d'une liste`);
      }
      if (r.kind === 'expr') {
        // Cloisonnement (décision 9b) : une règle dont l'expression traverse une relation vers une entité cloisonnée.
        const traverse = refListee ? [...cheminsDe(r.expr)].find((c) => this.traverseCloisonnement(refListee, c)) : undefined;
        if (traverse) mauvaiseRequete(`filtre : la règle « ${ref} » lit « ${traverse} », au-delà d'une relation vers une entité cloisonnée`);
        // Une relation vers plusieurs ne se suit pas plus à travers une règle qu'écrite dans le filtre.
        if (refListee) this.refuserCheminsVersPlusieurs(refListee, [...cheminsDe(r.expr)].filter((c) => !Object.hasOwn(r.params ?? {}, c.split('.')[0])), 'filtre');
        visiter(r.expr, profondeur + 1);
      }
      if (r.kind === 'call') regle(r.rule, profondeur + 1, r.with);
    };
    const visiter = (e, profondeur) => {
      if (Array.isArray(e)) { e.forEach((x) => visiter(x, profondeur)); return; }
      if (!estObjet(e)) return;
      for (const [op, args] of Object.entries(e)) {
        if (op === 'rule') {
          const [ref, params] = Array.isArray(args) ? args : [args];
          regle(ref, profondeur, params);
          if (estObjet(params)) Object.values(params).forEach((v) => visiter(v, profondeur));
        } else if (op !== 'var') visiter(args, profondeur);
      }
    };
    visiter(filtre, 0);
  }

  /** Filtre { expr, params } désigné par une règle de type filter, ou false (rien n'est visible). */
  filtreDeRegle(ref, params, session) {
    const regle = this.modele.rules[ref];
    if (!regle) throw new Error(`règle inconnue : ${ref}`);
    if (ref === 'currentUser') {
      // Sans enregistrement lié à l'utilisateur, le filtre ne retient rien (et non les enregistrements sans valeur).
      if (session.systeme || !this.enregistrementUtilisateur(session.login)) return false;
      return { expr: { '==': [{ var: params.field }, { currentUser: [] }] } };
    }
    if (regle.kind === 'expr') return { expr: regle.expr, params };
    if (regle.kind === 'call') {
      const transmis = Object.fromEntries(Object.entries(regle.with ?? {}).map(([n, v]) => [n, typeof v === 'string' ? v : this.evaluer(v, {}, session, params)]));
      return this.filtreDeRegle(regle.rule, transmis, session);
    }
    const filtre = this.ilot(regle.element, 'filter', { params }, session);
    if (filtre === false || filtre === null || filtre === undefined) return false;
    return filtre.expr !== undefined && Object.keys(filtre).every((k) => k === 'expr' || k === 'params') ? filtre : { expr: filtre };
  }

  /** Filtre d'un rôle sur une entité : null (pas de filtre), false (rien), ou { expr, params }. */
  filtreDuRole(spec, session) {
    if (!spec) return null;
    if (spec.expr !== undefined) return { expr: spec.expr };
    if (spec.toImplement) {
      const filtre = this.ilot(spec.element, 'filter', { params: {} }, session);
      return filtre === false || filtre === null || filtre === undefined ? false : { expr: filtre.expr ?? filtre, params: filtre.params };
    }
    return this.filtreDeRegle(spec.rule, spec.with ?? {}, session);
  }

  satisfait(filtre, vue, session) {
    if (filtre === null) return true;
    if (filtre === false) return false;
    return estVrai(this.evaluer(filtre.expr, vue, session, filtre.params));
  }

  // ---------------------------------------------------------------- droits

  /** Rôles de la session qui donnent un accès à l'entité : [{ role, droits }]. */
  rolesSur(session, ref) {
    const trouves = [];
    for (const role of session.roles ?? []) {
      const droits = this.modele.moduleRoles[role]?.entities?.[ref];
      if (droits && droits.access !== 'none') trouves.push({ role, droits });
    }
    return trouves;
  }

  /**
   * Accès d'une session à un enregistrement : les droits de ses rôles s'additionnent, chaque rôle ne
   * comptant que pour les enregistrements que son filtre lui montre ; l'approbateur d'un circuit voit
   * l'enregistrement en lecture.
   */
  acces(session, ref, enr, cache = null) {
    if (session.systeme) return { visible: true, update: true, delete: true, niveau: () => 'write', roles: [] };
    const vue = this.vue(ref, enr, session);
    // Cloisonnement (décision 1) : la portée de chaque rôle se compose par un « et » avec son filtre.
    const cloisonnee = Boolean(organisation.cheminDe(this.modele, ref));
    let structure;
    const roles = this.rolesSur(session, ref).filter(({ role, droits }) => {
      if (cloisonnee) {
        if (structure === undefined) structure = organisation.structureDeLEnregistrement(this, ref, enr);
        if (!dansLaPortee(this.ensembleDuRole(session, role, cache), structure)) return false;
      }
      let filtre;
      if (cache?.has(role)) filtre = cache.get(role);
      else { filtre = this.filtreDuRole(droits.filter, session); cache?.set(role, filtre); }
      return this.satisfait(filtre, vue, session);
    });
    const approbateur = flux.estApprobateur(this, session, ref, enr.id);
    return {
      visible: roles.length > 0 || approbateur,
      update: roles.some((r) => r.droits.update),
      delete: roles.some((r) => r.droits.delete),
      roles,
      approbateur,
      niveau: (membre) => {
        let n = approbateur ? 1 : 0;
        for (const { droits } of roles) n = Math.max(n, NIVEAUX[droits.attributes[membre] ?? droits.access]);
        return ['none', 'read', 'write'][n];
      },
    };
  }

  /** Niveau d'accès à un attribut tous enregistrements confondus (pour les métadonnées et la création). */
  niveauEntite(session, ref, membre, seulement = () => true) {
    if (session.systeme) return 'write';
    let n = 0;
    for (const { droits } of this.rolesSur(session, ref)) {
      if (seulement(droits)) n = Math.max(n, NIVEAUX[(membre && droits.attributes[membre]) ?? droits.access]);
    }
    return ['none', 'read', 'write'][n];
  }

  /**
   * Suite d'un chemin au-delà de son premier membre (« fournisseur.evaluation »), contrôlée sur chaque
   * entité traversée par une relation vers un enregistrement (le premier membre est contrôlé par
   * l'appelant). Si la session a des rôles sur l'entité traversée, le membre doit y être lisible : par au
   * moins un de ces rôles, ou par chacun avec { partout: true } (agrégats). Sans rôle sur elle, seuls une
   * relation et l'attribut d'affichage sont admis : ce que montre déjà le _display d'une relation.
   * Rend null, ou { chemin, membre, entite, inconnu } : le chemin jusqu'au membre refusé, ce membre, le
   * nom court de son entité, et inconnu si le membre n'existe pas (id est toujours admis).
   */
  suiteIllisible(session, ref, chemin, { partout = false } = {}) {
    const segments = String(chemin).split('.');
    let m = this.modele.entities[ref]?.members[segments[0]];
    for (let i = 1; i < segments.length; i++) {
      if (!m || m.kind !== 'relation' || !A_UN.has(m.relation)) return null;
      const cible = m.target;
      const e = this.modele.entities[cible];
      const nom = segments[i];
      if (!e || nom === 'id') return null;
      m = e.members[nom];
      const refus = { chemin: segments.slice(0, i + 1).join('.'), membre: nom, entite: e.name };
      if (!m || m.hidden) return { ...refus, inconnu: true };
      if (session.systeme) continue;
      // Au-delà d'une relation vers une entité cloisonnée, rien ne se lit (décision 9b).
      if (this.estCloisonnee(cible)) return { ...refus, inconnu: false };
      const roles = this.rolesSur(session, cible);
      const lit = ({ droits }) => NIVEAUX[droits.attributes?.[nom] ?? droits.access] > 0;
      const lisible = roles.length ? (partout ? roles.every(lit) : roles.some(lit)) : m.kind === 'relation' || e.display === nom;
      if (!lisible) return { ...refus, inconnu: false };
    }
    return null;
  }

  /**
   * Structure d'un enregistrement d'une entité cloisonnée telle que la lit la session (tâches ;
   * docs/conception-structure-des-taches.md) : { id, _display }, ou null si l'enregistrement n'en a pas. undefined
   * si l'entité n'est pas cloisonnée, ou si un membre du chemin n'est pas lisible : les droits sont ceux de
   * fields=demandeur.structure sur la fiche.
   */
  structureLisible(session, ref, enr) {
    const chemin = organisation.cheminDe(this.modele, ref);
    if (!chemin) return undefined;
    if (this.modele.entities[ref].members[chemin[0]]?.hidden || this.acces(session, ref, enr).niveau(chemin[0]) === 'none') return undefined;
    if (this.suiteIllisible(session, ref, chemin.join('.'))) return undefined;
    const { entity } = this.modele.organization;
    const id = organisation.structureDeLEnregistrement(this, ref, enr);
    const structure = id === null ? null : this.magasin.lire(entity, id);
    return structure ? { id: structure.id, _display: this.affichage(entity, structure) } : null;
  }

  /**
   * Premier membre d'un chemin d'un filtre ou d'un tri du client qui est une relation vers plusieurs
   * (plusieurs-plusieurs, un-à-plusieurs, composition), ou null. Un tel chemin est refusé (400), comme dans
   * spring-react et le contrat (« Chemins à travers les relations ») : un filtre ne suit que les relations vers
   * un enregistrement ; évalué sur la vue, il lirait les cibles que la fiche cache (décisions 9b et 9d).
   */
  relationVersPlusieurs(ref, chemin) {
    let e = this.modele.entities[ref];
    for (const segment of String(chemin).split('.')) {
      const m = e?.members[segment];
      if (!m || m.kind !== 'relation') return null;
      if (!A_UN.has(m.relation)) return segment;
      e = this.modele.entities[m.target];
    }
    return null;
  }

  /** Refuse (400) un filtre ou un tri du client qui traverse une relation vers plusieurs (relationVersPlusieurs). */
  refuserCheminsVersPlusieurs(ref, chemins, quoi) {
    for (const chemin of chemins) {
      const plusieurs = this.relationVersPlusieurs(ref, chemin.replace(/^-/, ''));
      if (plusieurs) mauvaiseRequete(`${quoi} : « ${plusieurs} » désigne plusieurs enregistrements : un filtre ne suit que les relations vers un enregistrement`);
    }
  }

  fonctionnalitesDe(session) {
    const acces = new Set();
    for (const role of session.roles ?? []) for (const f of this.modele.moduleRoles[role]?.features ?? []) acces.add(f);
    return acces;
  }

  // ---------------------------------------------------------------- valeurs reçues

  /**
   * Convertit une valeur reçue (JSON de l'API) en valeur enregistrée ; signale les valeurs mal formées. attache :
   * qui écrit, et dans quel enregistrement ({ session, id }, id absent pour un enregistrement nouveau), dont dépend
   * la garde d'un spécimen de signature ; null pour un brouillon (conditions d'affichage), où un spécimen n'est
   * jamais reçu ni marqué. attache.confiance : valeur calculée par le modèle (action set), et non reçue de la personne.
   */
  convertir(ref, nom, m, valeur, erreurs, attache = null) {
    const erreur = (message) => { erreurs.push({ path: nom, code: 'format', message: `« ${m.label} » : ${message}` }); return undefined; };
    if (valeur === undefined) return undefined;
    if (m.kind === 'relation') {
      if (A_UN.has(m.relation)) {
        if (valeur === null || valeur === '') return null;
        const id = estObjet(valeur) ? valeur.id : valeur;
        return typeof id === 'string' ? id : erreur('un enregistrement se désigne par son identifiant');
      }
      if (!Array.isArray(valeur)) return valeur === null ? [] : erreur('une liste est attendue');
      if (m.composition) return valeur.every(estObjet) ? valeur : erreur('une liste d\'enregistrements est attendue');
      const ids = valeur.map((x) => (estObjet(x) ? x.id : x));
      // Une relation à plusieurs-plusieurs est un ensemble : un identifiant répété ne compte qu'une fois.
      return ids.every((x) => typeof x === 'string') ? [...new Set(ids)] : erreur('une liste d\'identifiants est attendue');
    }
    if (valeur === null || valeur === '') return null;
    if (TEXTES.has(m.type) || m.type === 'enum') return typeof valeur === 'string' ? valeur : erreur('un texte est attendu');
    if (NOMBRES.has(m.type)) {
      if (typeof valeur !== 'number' || !Number.isFinite(valeur)) return erreur('un nombre est attendu');
      return m.type === 'integer' && !Number.isInteger(valeur) ? erreur('un nombre entier est attendu') : valeur;
    }
    if (m.type === 'boolean') return typeof valeur === 'boolean' ? valeur : erreur('vrai ou faux est attendu');
    if (m.type === 'date') return typeof valeur === 'string' && lireDate(valeur) !== null ? valeur : erreur('une date AAAA-MM-JJ est attendue');
    if (m.type === 'datetime') {
      const ms = typeof valeur === 'string' ? lireInstant(valeur, this.fuseau) : null;
      return ms === null ? erreur('une date et une heure sont attendues (ex. 2027-01-11T09:00)') : isoDe(ms);
    }
    if (m.type === 'time') {
      if (typeof valeur !== 'string' || lireHeure(valeur) === null) return erreur('une heure HH:MM est attendue');
      return valeur.length === 5 ? `${valeur}:00` : valeur;
    }
    if (m.type === 'file' || m.type === 'image') {
      const id = estObjet(valeur) ? valeur.id : valeur;
      const fichier = typeof id === 'string' ? this.magasin.lire('_files', id) : null;
      if (!fichier) return erreur('fichier inconnu');
      // Spécimen de signature (docs/execution.md, « Spécimens de signature ») : la marque specimen, posée dès que le
      // fichier devient la valeur d'un attribut renderOnly (dans la transaction de l'écriture ou du chargement), ne
      // s'enlève jamais : remplacé, l'ancien spécimen reste caché à tous, et il ne peut pas devenir la valeur d'un
      // attribut ordinaire, qui le servirait à ses lecteurs ou le placerait dans un bouton de document. Seul un fichier
      // que la personne vient de déposer pour cela devient un spécimen (specimenAdmis).
      if (m.renderOnly) {
        if (!attache || !this.specimenAdmis(fichier, ref, nom, attache)) return erreur('fichier inconnu');
        if (!fichier.specimen) this.magasin.remplacer('_files', { ...fichier, specimen: true });
      } else if (fichier.specimen) return erreur('fichier inconnu');
      // Attacher un fichier le fait lire à qui lit l'enregistrement : la personne doit le lire elle-même (même refus qu'un
      // fichier absent), et les limites de l'attribut (accept, maxSize) valent aussi pour un fichier déposé sans le nommer.
      // Le fichier que porte déjà l'attribut n'est pas rejugé (docs/execution.md, « API »).
      if (attache && !attache.session.systeme && !attache.confiance) {
        const porte = attache.id ? this.magasin.lire(ref, attache.id)?.[nom]?.id === fichier.id : false;
        if (!porte) {
          if (!m.renderOnly && !this.fichierLisible(attache.session, fichier)) return erreur('fichier inconnu');
          const refus = refusDeFichier(nom, m, fichier);
          if (refus.length) { erreurs.push(...refus); return undefined; }
        }
      }
      return { id: fichier.id, name: fichier.name, size: fichier.size, contentType: fichier.contentType };
    }
    return valeur;
  }

  /**
   * Un fichier peut-il devenir la valeur de l'attribut renderOnly nom de ref ? Non s'il est un document figé (marque
   * produced), s'il n'a pas été déposé par la personne qui écrit (sauf pour le système : chargement du jeu d'essai
   * ou des données), ou s'il est déjà la valeur d'un autre attribut fichier ou image d'un enregistrement vivant
   * (d'un autre enregistrement, ou d'un autre attribut) : sans quoi quiconque écrit dans le registre cacherait pour
   * toujours un fichier qu'il lit (docs/execution.md, « Spécimens de signature »).
   */
  specimenAdmis(fichier, ref, nom, { session, id }) {
    if (fichier.produced) return false;
    if (!session.systeme && (!session.login || fichier.by !== session.login)) return false;
    for (const [refX, e] of Object.entries(this.modele.entities)) {
      for (const [nomX, x] of Object.entries(e.members)) {
        if (x.kind !== 'attribute' || x.computed || (x.type !== 'file' && x.type !== 'image')) continue;
        const ici = refX === ref && nomX === nom;
        if (this.magasin.tous(refX).some((enr) => !enr._deleted && enr[nomX]?.id === fichier.id && !(ici && id !== null && enr.id === id))) return false;
      }
    }
    return true;
  }

  /**
   * Valeurs reçues → valeurs enregistrées, membre par membre. Les propriétés techniques (_…) sont
   * ignorées, sauf, pour le moteur lui-même (technique), le lien masqué d'un enfant vers son parent.
   * Un attribut inconnu est refusé (400). Une valeur mal formée (format) est refusée (422), sauf si
   * l'appelant fournit la liste formats : l'erreur y est alors ajoutée et la valeur omise, pour être
   * rendue avec les autres erreurs de validation (docs/contrat-api.md, « Ordre des contrôles en écriture »).
   */
  normaliser(ref, entree, { technique = false, formats = null, session = SYSTEME, id = null, confiance = false } = {}) {
    if (!estObjet(entree)) mauvaiseRequete('un objet est attendu');
    const e = this.entite(ref);
    const erreurs = formats ?? [];
    const valeurs = {};
    for (const [nom, brut] of Object.entries(entree)) {
      const m = e.members[nom];
      if (technique && m?.hidden) { valeurs[nom] = brut; continue; }
      if (nom === 'id' || nom.startsWith('_')) continue;
      if (!m || m.hidden) mauvaiseRequete(`« ${nom} » n'est ni un attribut ni une relation de « ${e.name} »`);
      const valeur = this.convertir(ref, nom, m, brut, erreurs, { session, id, confiance });
      if (valeur !== undefined) valeurs[nom] = valeur;
    }
    if (!formats && erreurs.length) invalide(erreurs);
    return valeurs;
  }

  /** Erreurs de validation rendues ensemble : valeurs mal formées, puis les autres sauf celles qui portent sur un membre mal formé. */
  static ensemble(formats, erreurs) {
    const malformes = new Set(formats.map((x) => x.path));
    return [...formats, ...erreurs.filter((x) => !malformes.has(x.path))];
  }

  // ---------------------------------------------------------------- validation

  /** Membres dont la valeur enregistrée diffère entre deux états d'un enregistrement. */
  changements(ref, avant, apres) {
    const e = this.modele.entities[ref];
    const change = new Set();
    for (const [nom, m] of Object.entries(e.members)) {
      if (m.kind === 'attribute' && m.computed) continue;
      if (JSON.stringify(avant?.[nom] ?? null) !== JSON.stringify(apres[nom] ?? null)) change.add(nom);
    }
    return change;
  }

  /**
   * Membres enregistrés dont dépend un membre : lui-même, ou, pour un attribut calculé, ceux que lit
   * son expression (de proche en proche) ; TOUT si le calcul est à implémenter, appelle une règle ou mesure d'autres
   * enregistrements.
   */
  dependances(ref, nom, vus = new Set()) {
    const m = this.modele.entities[ref].members[nom];
    if (nom === TOUT || !m || m.kind !== 'attribute' || !m.computed) return [nom];
    if (vus.has(nom)) return [];
    vus.add(nom);
    if (m.computed.toImplement) return [TOUT];
    return [...variablesDe(m.computed.expr)].flatMap((n) => this.dependances(ref, n, vus));
  }

  /** Composition bornée (maxItems) de l'entité parente dont les lignes sont de l'entité ref et la désignent par inverse, ou null. */
  listeDuParent(parente, inverse, ref) {
    return Object.values(this.modele.entities[parente]?.members ?? {})
      .find((m) => m.maxItems !== undefined && m.composition && m.target === ref && m.inverse === inverse) ?? null;
  }

  /**
   * Contrôles d'un enregistrement déjà écrit dans le magasin : options des attributs, contraintes du
   * domaine et règles de validation de l'entité. Un contrôle n'est évalué qu'à la création ou quand un
   * membre qu'il cite a changé ; une règle à implémenter l'est toujours.
   * Options de la reprise de données (docs/conception-reprise.md, section 0.2, décisions 5 et 15), sans effet hors
   * d'elle : exemptions { notInPast: Set, rules: Set } retire ces seuls contrôles ; unicite, juge d'unicité par index
   * (prise(ref, noms, apres) → booléen), remplace le parcours de la table et rend le même résultat.
   */
  valider(ref, avant, apres, session = SYSTEME, { ecrites = [], auteur = null, exemptions = null, unicite = null, parLaListe = false } = {}) {
    const e = this.modele.entities[ref];
    // Ont changé : les membres enregistrés qui diffèrent, et les compositions reçues avec la modification.
    const change = new Set([...this.changements(ref, avant, apres), ...ecrites]);
    const touche = (noms) => !avant || noms.some((n) => this.dependances(ref, n).some((d) => d === TOUT || change.has(d)));
    const vue = this.vue(ref, apres, session);
    const erreurs = [];
    const refus = (path, code, message, plus = {}, cites = path ? [path] : []) => {
      const erreur = { path, code, message, ...plus };
      Object.defineProperty(erreur, CITES, { value: cites });
      erreurs.push(erreur);
    };
    // Membres enregistrés que lisent des noms cités (un attribut calculé est remplacé par ce qu'il lit) ; null si inconnus.
    const citer = (noms) => {
      const lus = noms.flatMap((n) => this.dependances(ref, n));
      return lus.includes(TOUT) ? null : [...new Set(lus)];
    };
    const autres = () => this.magasin.tous(ref).filter((x) => !x._deleted && x.id !== apres.id);
    const compare = (op, a, b) => estVrai(this.evaluer({ [op]: [a, b] }, {}, session));

    for (const [nom, m] of Object.entries(e.members)) {
      if (!touche([nom]) || (m.kind === 'attribute' && m.computed)) continue;
      const v = apres[nom] ?? null;
      const L = `« ${m.label} »`;
      if (m.required && vide(v)) { refus(nom, 'required', `${L} est obligatoire`); continue; }
      // Nombre de lignes au plus (docs/conception-rapports.md, décision R7) : jugé quand la liste est écrite ; les lignes
      // sont déjà dans le magasin, et la valeur du membre est vide (le lien est porté par la ligne).
      if (m.maxItems !== undefined) {
        const lignes = this.lies(ref, apres, nom, m).length;
        if (lignes > m.maxItems) refus(nom, 'maxItems', tropDeLignes(m, lignes));
      }
      if (vide(v)) continue;
      if (m.kind === 'relation') {
        if (m.composition) continue;
        // Une ligne écrite pour elle-même (son lien vers le parent est visible) : la liste du parent garde sa borne.
        const liste = parLaListe || Array.isArray(v) ? null : this.listeDuParent(m.target, nom, ref);
        const parent = liste ? this.magasin.lire(m.target, v) : null;
        if (parent) {
          const lignes = this.lies(m.target, parent, liste.name, liste).length;
          if (lignes > liste.maxItems) refus(nom, 'maxItems', tropDeLignes(liste, lignes));
        }
        // Une cible nouvelle doit être visible de qui écrit (décision 9a) : sinon, même refus qu'une cible inexistante.
        const deja = new Set([].concat(avant?.[nom] ?? []));
        for (const id of Array.isArray(v) ? v : [v]) {
          const cible = this.magasin.lire(m.target, id);
          if (!cible || cible._deleted || (!deja.has(id) && !this.cibleAdmise(auteur ?? session, ref, m.target, cible))) refus(nom, 'reference', `${L} : l'enregistrement désigné n'existe pas`);
        }
        continue;
      }
      if (m.maxLength && typeof v === 'string' && v.length > m.maxLength) refus(nom, 'maxLength', `${L} dépasse ${m.maxLength} caractères`);
      if (m.pattern && typeof v === 'string' && !new RegExp(`^(?:${m.pattern})$`, 'u').test(v)) refus(nom, 'pattern', `${L} n'a pas la forme attendue`);
      if (m.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) refus(nom, 'format', `${L} n'est pas une adresse électronique`);
      if (m.type === 'phone' && !/^\+?[0-9][0-9 ().-]{2,}$/.test(v)) refus(nom, 'format', `${L} n'est pas un numéro de téléphone`);
      if (m.type === 'url' && !/^https?:\/\/[^\s]+$/.test(v)) refus(nom, 'format', `${L} n'est pas une adresse web`);
      if (m.type === 'enum' && !this.modele.enums[m.enum]?.values.some((x) => x.code === v)) refus(nom, 'format', `${L} : « ${v} » n'est pas une valeur possible`);
      if (m.scale !== undefined && typeof v === 'number' && Math.abs(v * 10 ** m.scale - Math.round(v * 10 ** m.scale)) > 1e-9) refus(nom, 'format', `${L} admet au plus ${m.scale} décimale(s)`);
      // precision : nombre total de chiffres, dont scale après la virgule (comme un numeric(precision, scale)).
      if (m.precision !== undefined && typeof v === 'number' && chiffresEntiers(v) + (m.scale ?? decimalesDe(v)) > m.precision) {
        refus(nom, 'format', `${L} admet au plus ${m.precision} chiffre(s)${m.scale !== undefined ? ` dont ${m.scale} décimale(s)` : ''}`);
      }
      if (m.min !== undefined && compare('<', v, m.type === 'datetime' ? isoDe(lireInstant(m.min, this.fuseau)) : m.min)) refus(nom, 'min', `${L} doit être au moins ${m.min}`);
      if (m.max !== undefined && compare('>', v, m.type === 'datetime' ? isoDe(lireInstant(m.max, this.fuseau)) : m.max)) refus(nom, 'max', `${L} doit être au plus ${m.max}`);
      if (m.notInPast && !exemptions?.notInPast?.has(nom) && compare('<', v, m.type === 'date' ? this.aujourdhui() : this.instant())) refus(nom, 'notInPast', `${L} ne peut pas être dans le passé`);
      if (m.unique && (unicite ? unicite.prise(ref, [nom], apres) : autres().some((x) => x[nom] === v))) refus(nom, 'unique', `${L} : la valeur « ${v} » est déjà utilisée`);
    }

    // Organisation (décision 5) : une structure ne dépend pas d'elle-même, de proche en proche.
    const o = this.modele.organization;
    if (o && ref === o.entity && touche([o.parent]) && !vide(apres[o.parent]) && this.formeUneBoucle(apres)) {
      refus(o.parent, 'cycle', `« ${e.members[o.parent].label} » : ${this.affichage(ref, apres)} dépendrait d'elle-même`);
    }

    e.constraints.forEach((c) => {
      const cites = [c.field, c.than, ...(c.fields ?? []), ...variablesDe(c.expr), ...variablesDe(c.when)].filter(Boolean);
      if (!touche(cites)) return;
      const libelle = (n) => `« ${e.members[n]?.label ?? n} »`;
      const a = c.field ? vue[c.field] : null;
      switch (c.rule) {
        case 'after': case 'greaterThan': case 'before': case 'lessThan': {
          const b = c.than ? vue[c.than] : c.value;
          if (vide(a) || vide(b)) return;
          const op = c.rule === 'after' || c.rule === 'greaterThan' ? '>' : '<';
          if (!compare(op, a, b)) {
            const sens = { after: 'après', greaterThan: 'supérieur à', before: 'avant', lessThan: 'inférieur à' }[c.rule];
            refus(c.field, c.rule, c.message ?? `${libelle(c.field)} doit être ${sens} ${c.than ? libelle(c.than) : c.value}`, undefined, citer(cites));
          }
          return;
        }
        case 'between':
          if (!vide(a) && !estVrai(this.evaluer({ '<=': [c.min, a, c.max] }, {}, session))) refus(c.field, 'between', c.message ?? `${libelle(c.field)} doit être entre ${c.min} et ${c.max}`, undefined, citer(cites));
          return;
        case 'requiredIf':
          if (vide(a) && estVrai(this.evaluer(c.when, vue, session))) refus(c.field, 'requiredIf', c.message ?? `${libelle(c.field)} est obligatoire`, undefined, citer(cites));
          return;
        case 'unique': {
          const cle = (x) => JSON.stringify(c.fields.map((n) => x[n] ?? null));
          if (c.fields.every((n) => !vide(apres[n])) && (unicite ? unicite.prise(ref, c.fields, apres) : autres().some((x) => cle(x) === cle(apres)))) refus(c.fields[0], 'unique', c.message, undefined, citer(cites));
          return;
        }
        default:
          if (!estVrai(this.evaluer(c.expr, vue, session))) refus('', 'expr', c.message, undefined, citer(cites));
      }
    });

    for (const refRegle of e.validations) {
      if (exemptions?.rules?.has(refRegle)) continue;
      const regle = this.modele.rules[refRegle];
      if (regle.kind === 'expr' && !touche([...variablesDe(regle.expr)])) continue;
      if (!estVrai(this.appelerRegle(refRegle, {}, vue, session))) refus('', 'rule', regle.message ?? `la règle « ${regle.label} » n'est pas respectée`, { rule: refRegle }, regle.kind === 'expr' ? citer([...variablesDe(regle.expr)]) : null);
    }
    return erreurs;
  }

  // ---------------------------------------------------------------- écriture

  /** Valeur par défaut d'un membre à la création, ou undefined. */
  defaut(ref, nom, m, brouillon, session) {
    if (m.state) return this.workflowsDe.get(ref)?.find((w) => w.stateField === nom)?.initial ?? m.default;
    // Cloisonnement par une relation directe (section 5) : à la création, la structure de l'utilisateur.
    const chemin = organisation.cheminDe(this.modele, ref);
    if (m.default === undefined && chemin?.length === 1 && chemin[0] === nom && session && !session.systeme) {
      return organisation.rattachementDe(this, session.login) ?? undefined;
    }
    if (m.default === undefined) return m.type === 'boolean' && m.required ? false : undefined;
    if (!estObjet(m.default) || m.default.expr === undefined) return m.default;
    const valeur = this.evaluer(m.default.expr, brouillon, session);
    if (m.kind === 'relation') return estObjet(valeur) ? valeur.id ?? null : valeur ?? null;
    return valeur;
  }

  auditer(enr, session, creation) {
    const qui = session.systeme ? 'système' : session.login;
    const quand = this.instant();
    enr._audit = creation ? { createdBy: qui, createdAt: quand, updatedBy: qui, updatedAt: quand } : { ...enr._audit, updatedBy: qui, updatedAt: quand };
  }

  /**
   * Crée un enregistrement. options.interne : valeurs déjà au format enregistré, écrites par le
   * système (réaction, chargement de données) — les membres en lecture seule sont alors renseignables.
   * options.sansControle : chargement de jeux de données, sans validation ni événement.
   * options.transition : transition déclenchée sur l'enregistrement créé, dans la même transaction
   * (POST …?transition=t) ; au moindre refus, rien n'est créé.
   */
  creer(session, ref, entree, options = {}) {
    const e = this.entite(ref);
    if (options.transition !== undefined && !this.transitions.get(ref)?.has(options.transition)) {
      mauvaiseRequete(`« ${options.transition} » n'est pas une transition de « ${e.name} »`);
    }
    const createurs = this.rolesSur(session, ref).filter((r) => r.droits.create);
    if (!session.systeme && !createurs.length) interdit(`vous ne pouvez pas créer de ${e.label.singular.toLowerCase()}`);
    actions.compter(this);
    const resultat = this.magasin.transaction(() => {
      // Les valeurs mal formées sont rendues avec les autres erreurs de validation, après le contrôle
      // des attributs non modifiables (sauf au chargement de données, qui ne valide pas).
      const formats = options.sansControle ? null : [];
      const { enfants, ...valeurs } = this.separerCompositions(ref, this.normaliser(ref, entree, { technique: Boolean(options.technique), formats, session: options.auteur ?? session, id: options.id ?? null }));
      const malformes = new Set((formats ?? []).map((x) => x.path));
      const enr = { id: options.id ?? this.magasin.nouvelIdentifiant(), _version: 1, _deleted: false };
      // Valeurs par défaut d'abord : un membre en lecture seule ne peut recevoir que sa valeur par défaut.
      const brouillon = { ...valeurs };
      for (const [nom, m] of Object.entries(e.members)) {
        if (m.kind === 'attribute' && m.computed) continue;
        const d = this.defaut(ref, nom, m, brouillon, session);
        const recu = valeurs[nom];
        // Un attribut numéroté (sequence) n'est écrit que par le moteur, même par une écriture interne (enfant de
        // composition, réaction, partie à implémenter) : seuls le chargement et la numérotation le remplissent.
        if ((recu !== undefined || malformes.has(nom)) && !options.sansControle && (m.sequence || !options.interne)) {
          const systeme = m.state || m.readOnly || (m.kind === 'attribute' && m.computed) || Boolean(m.sequence);
          // Une valeur mal formée diffère toujours de la valeur par défaut.
          if ((systeme || this.niveauEntite(session, ref, nom, (droits) => droits.create) !== 'write') && (malformes.has(nom) || JSON.stringify(recu) !== JSON.stringify(d ?? null))) {
            interdit(`« ${m.label} » ne se saisit pas`, 'attribute-not-writable');
          }
        }
        enr[nom] = recu !== undefined ? recu : d ?? (m.kind === 'relation' && !A_UN.has(m.relation) && this.porteLaRelation(ref, nom, m) ? [] : null);
        if (m.kind === 'relation' && !this.porteLaRelation(ref, nom, m)) delete enr[nom];
        brouillon[nom] = enr[nom];
      }
      for (const nom of [...Object.keys(valeurs), ...malformes]) if (e.members[nom].kind === 'attribute' && e.members[nom].computed && !options.interne) interdit(`« ${e.members[nom].label} » est calculé`, 'attribute-not-writable');
      // Référence séquentielle numérotée à la création (docs/execution.md, « Références séquentielles ») : dans la
      // transaction, qui restaure le compteur si la création est refusée ; jamais au chargement de données.
      if (!options.sansControle) {
        for (const nom of this.numerotesALaCreation.get(ref) ?? []) if (vide(enr[nom])) enr[nom] = numerotation.prochainNumero(this, ref, nom);
      }
      this.garderOrganisation(session, ref, 'create', null, enr, createurs);
      this.auditer(enr, session, true);
      this.magasin.inserer(ref, enr);
      const { resultat: erreursEnfants, contenus } = journal.differer(this, () => this.ecrireCompositions(session, ref, enr, enfants, { ...options, roles: options.roles ?? createurs.map((r) => r.role) }));
      if (options.sansControle) return enr;
      // Toutes les erreurs ensemble : celles du parent (jugé avec ses enfants tels qu'ils ont été reçus), puis celles des enfants.
      const erreurs = [...Moteur.ensemble(formats, this.valider(ref, null, enr, session, { auteur: options.auteur ?? null, parLaListe: options.parLaListe })), ...erreursEnfants];
      if (erreurs.length) invalide(erreurs);
      let rolesDeCreation = [];
      if (!session.systeme) {
        rolesDeCreation = this.acces(session, ref, enr).roles.filter((r) => r.droits.create).map((r) => r.role);
        if (!rolesDeCreation.length) interdit('cet enregistrement sortirait de votre périmètre');
      }
      // Historique : la création, avant les circuits qu'elle ouvre et la transition qui la suit.
      historique.creation(this, ref, enr, session, rolesDeCreation);
      journal.creation(this, ref, enr, session, { auteur: options.auteur, roles: options.roles ?? rolesDeCreation });
      journal.ecrire(this, contenus);
      actions.pendant(this, enr.id, null, () => faits.cycleDeVie(this, ref, 'created', null, enr, options.auteur ?? session));
      flux.ouvrirCircuits(this, ref, enr.id, session);
      if (options.transition !== undefined) this.transitionALaCreation(session, ref, enr, options.transition);
      return enr;
    });
    if (options.sansControle || options.interne) return resultat;
    faits.livrer(this);
    const cree = this.magasin.lire(ref, resultat.id);
    if (options.transition === undefined) return this.presenter(session, ref, cree);
    if (!cree || cree._deleted) return { id: resultat.id };
    const acces = this.acces(session, ref, cree);
    return acces.visible ? this.presenter(session, ref, cree, acces) : { id: resultat.id };
  }

  /**
   * Transition déclenchée sur un enregistrement qui vient d'être créé, dans la transaction de la
   * création (docs/contrat-api.md, « Création suivie d'une transition ») : état de départ (409), puis
   * permission (403, aussi pour une transition à approbation, dont le circuit ne peut pas être ouvert),
   * puis garde, attributs exigés et validation dans le nouvel état, comme toute transition.
   */
  transitionALaCreation(session, ref, enr, idTransition) {
    const { w, t } = this.transitions.get(ref).get(idTransition);
    if (!t.from.includes(enr[w.stateField])) {
      refuser(409, 'transition-not-available', `« ${t.label} » n'est pas possible à la création`);
    }
    if (t.approval && !session.systeme) interdit(`« ${t.label} » est soumise à approbation : elle ne se déclenche pas à la création`, 'transition-forbidden');
    flux.franchirSansLivrer(this, session, ref, enr.id, idTransition, {});
  }

  separerCompositions(ref, valeurs) {
    const e = this.modele.entities[ref];
    const enfants = {};
    const reste = {};
    for (const [nom, v] of Object.entries(valeurs)) {
      if (e.members[nom].kind === 'relation' && e.members[nom].composition) enfants[nom] = v;
      else reste[nom] = v;
    }
    return { ...reste, enfants };
  }

  /**
   * Composition : la liste reçue remplace l'ensemble des enfants (avec id : modifié ; sans : créé ;
   * absent : supprimé). Rend les erreurs de validation des enfants, leur chemin préfixé par le nom de
   * la composition et le rang de l'enfant dans la liste reçue (« lignes.2.quantite »).
   */
  ecrireCompositions(session, ref, parent, enfants, options = {}) {
    const e = this.modele.entities[ref];
    const erreurs = [];
    // Qui écrit vraiment les enfants (le moteur les écrit au nom du système) : pour juger les cibles de leurs relations (décision 9a).
    const auteur = options.auteur ?? (session.systeme ? null : session);
    for (const [nom, liste] of Object.entries(enfants ?? {})) {
      const m = e.members[nom];
      const existants = new Map(this.lies(ref, parent, nom, m).map((x) => [x.id, x]));
      liste.forEach((enfant, rang) => {
        // Le lien vers le parent ne se reçoit pas : c'est la place de l'enfant dans la liste qui le fixe.
        const { id, [m.inverse]: _lien, ...valeurs } = enfant;
        try {
          if (id && existants.has(id)) {
            this.modifier(SYSTEME, m.target, id, valeurs, { interne: true, auteur, roles: options.roles, parLaListe: true });
            existants.delete(id);
          } else {
            this.creer(SYSTEME, m.target, { ...valeurs, [m.inverse]: parent.id }, { interne: true, technique: true, sansControle: options.sansControle, auteur, roles: options.roles, parLaListe: true });
          }
        } catch (erreur) {
          if (!(erreur instanceof Probleme) || erreur.code !== 'validation') throw erreur;
          for (const x of erreur.errors) erreurs.push({ ...x, path: [nom, rang, x.path].filter((p) => p !== '').join('.') });
        }
      });
      for (const id of existants.keys()) this.supprimer(SYSTEME, m.target, id, { cascade: true, auteur, roles: options.roles });
    }
    return erreurs;
  }

  modifier(session, ref, id, entree, options = {}) {
    const e = this.entite(ref);
    actions.compter(this);
    const resultat = this.magasin.transaction(() => {
      // Le droit sur l'entité d'abord : sans lui, 403 que l'enregistrement existe ou non (comme la lecture).
      this.exigerDroitSurEntite(session, ref);
      const avant = this.magasin.lire(ref, id);
      if (!avant || avant._deleted) introuvable();
      const acces = this.acces(session, ref, avant);
      if (!acces.visible) introuvable();
      if (!acces.update) interdit(`vous ne pouvez pas modifier ${this.affichage(ref, avant)}`);
      if (!options.interne && !flux.modifiable(this, ref, avant)) refuser(409, 'not-editable', `« ${this.affichage(ref, avant)} » ne se modifie plus dans son état actuel`);
      if (estObjet(entree) && entree._version !== undefined && e.behaviors.optimisticLock && entree._version !== avant._version) {
        refuser(409, 'conflict', 'cet enregistrement a été modifié entre-temps : rechargez-le');
      }
      const formats = [];
      const { enfants, ...valeurs } = this.separerCompositions(ref, this.normaliser(ref, entree, { formats, session: options.auteur ?? session, id }));
      const malformes = new Set(formats.map((x) => x.path));
      // Une valeur mal formée change toujours : elle passe le contrôle des attributs non modifiables, puis
      // le membre garde sa valeur et l'erreur est rendue avec les autres erreurs de validation.
      for (const nom of malformes) {
        const m = e.members[nom];
        if (options.interne && !m.sequence) continue;
        if (m.sequence || m.state || m.readOnly || (m.kind === 'attribute' && m.computed) || acces.niveau(nom) !== 'write') interdit(`« ${m.label} » ne se modifie pas`, 'attribute-not-writable');
        // Une composition mal formée n'est pas une relation renseignée du mauvais côté : erreur de format, comme à la création.
        if (m.kind === 'relation' && !m.composition && !this.porteLaRelation(ref, nom, m)) mauvaiseRequete(`« ${nom} » se renseigne depuis ${m.target}`);
      }
      const apres = { ...avant };
      let calcules = null; // valeurs calculées en cours, lues seulement si le client en renvoie
      for (const [nom, v] of Object.entries(valeurs)) {
        const m = e.members[nom];
        if (m.kind === 'attribute' && m.computed) {
          // Un attribut calculé renvoyé tel qu'il a été lu n'est pas une modification (il n'est jamais stocké).
          calcules ??= this.vue(ref, avant);
          if (JSON.stringify(v) === JSON.stringify(calcules[nom] ?? null)) continue;
          if (options.interne) continue;
          interdit(`« ${m.label} » ne se modifie pas`, 'attribute-not-writable');
        }
        // Plusieurs-plusieurs vers une entité cloisonnée (décision 9d) : les cibles que la session ne voit pas, qu'elle
        // n'a donc pas reçues, restent liées.
        let v2 = v;
        if (m.kind === 'relation' && m.relation === 'manyToMany' && Array.isArray(v) && !session.systeme && organisation.cheminDe(this.modele, m.target)) {
          const cachees = (avant[nom] ?? []).filter((x) => { const c = this.magasin.lire(m.target, x); return c && !c._deleted && !this.cibleVisible(session, m.target, c, acces.roles); });
          v2 = [...new Set([...v, ...cachees])];
        }
        if (JSON.stringify(v2) === JSON.stringify(avant[nom] ?? null)) continue;
        // Un numéro attribué ne se remplace jamais, même par une écriture interne (décision 4).
        if (m.sequence || (!options.interne && (m.state || m.readOnly || (m.kind === 'attribute' && m.computed) || acces.niveau(nom) !== 'write'))) {
          interdit(`« ${m.label} » ne se modifie pas`, 'attribute-not-writable');
        }
        if (m.kind === 'relation' && !this.porteLaRelation(ref, nom, m)) mauvaiseRequete(`« ${nom} » se renseigne depuis ${m.target}`);
        apres[nom] = v2;
      }
      this.garderOrganisation(session, ref, 'update', avant, apres, acces.roles.filter((r) => r.droits.update));
      apres._version = avant._version + 1;
      this.auditer(apres, session, false);
      this.magasin.remplacer(ref, apres);
      const roles = options.roles ?? acces.roles.filter((r) => r.droits.update).map((r) => r.role);
      const { resultat: erreursEnfants, contenus } = journal.differer(this, () => this.ecrireCompositions(session, ref, apres, enfants, { auteur: options.auteur ?? null, roles }));
      const erreurs = [...Moteur.ensemble(formats, this.valider(ref, avant, apres, session, { ecrites: Object.keys(enfants), auteur: options.auteur ?? null, parLaListe: options.parLaListe })), ...erreursEnfants];
      if (erreurs.length) invalide(erreurs);
      if (!session.systeme && !this.acces(session, ref, apres).update) interdit('cet enregistrement sortirait de votre périmètre');
      journal.modification(this, ref, avant, apres, session, { auteur: options.auteur, roles });
      journal.ecrire(this, contenus);
      faits.cycleDeVie(this, ref, 'updated', avant, apres, options.auteur ?? session);
      return apres;
    });
    if (options.interne) return resultat;
    faits.livrer(this);
    return this.presenter(session, ref, this.magasin.lire(ref, id));
  }

  supprimer(session, ref, id, options = {}) {
    const e = this.entite(ref);
    actions.compter(this);
    this.magasin.transaction(() => {
      this.exigerDroitSurEntite(session, ref);
      const enr = this.magasin.lire(ref, id);
      if (!enr || enr._deleted) introuvable();
      const acces = this.acces(session, ref, enr);
      if (!acces.visible) introuvable();
      if (!acces.delete) interdit(`vous ne pouvez pas supprimer ${this.affichage(ref, enr)}`);
      this.garderOrganisation(session, ref, 'delete', enr, null, acces.roles.filter((r) => r.droits.delete));
      if (!session.systeme && !flux.modifiable(this, ref, enr)) refuser(409, 'not-editable', `« ${this.affichage(ref, enr)} » ne se supprime plus dans son état actuel`);
      // Un enregistrement désigné par d'autres ne se supprime pas (hors de ses propres compositions).
      if (!options.cascade) {
        for (const { ref: source, nom, membre } of this.referents.get(ref) ?? []) {
          if (membre.hidden || !this.porteLaRelation(source, nom, membre)) continue;
          const parentDeComposition = this.modele.entities[ref].members[membre.inverse]?.composition;
          if (parentDeComposition) continue;
          const utilise = this.magasin.tous(source).some((x) => !x._deleted && (Array.isArray(x[nom]) ? x[nom].includes(id) : x[nom] === id));
          if (utilise) refuser(409, 'in-use', `« ${this.affichage(ref, enr)} » est utilisé par des ${this.modele.entities[source].label.plural.toLowerCase()}`);
        }
      }
      const auteur = options.auteur ?? (session.systeme ? null : session);
      const roles = options.roles ?? acces.roles.filter((r) => r.droits.delete).map((r) => r.role);
      const { contenus } = journal.differer(this, () => {
        for (const [nom, m] of Object.entries(e.members)) {
          if (m.kind === 'relation' && m.composition) for (const enfant of this.lies(ref, enr, nom, m)) this.supprimer(SYSTEME, m.target, enfant.id, { cascade: true, auteur, roles });
        }
      });
      // Historique : clôture des circuits ouverts, « deleted », au nom de qui supprime.
      flux.fermerCircuits(this, ref, id, 'cancelled', { suppression: session, roles });
      journal.suppression(this, ref, enr, session, { auteur, roles });
      journal.ecrire(this, contenus);
      if (e.behaviors.softDelete) {
        const supprime = { ...enr, _deleted: true, _version: enr._version + 1 };
        this.auditer(supprime, session, false);
        this.magasin.remplacer(ref, supprime);
      } else {
        this.magasin.retirer(ref, id);
      }
      faits.cycleDeVie(this, ref, 'deleted', enr, null, options.auteur ?? session);
    });
    if (!options.cascade && !session.systeme) faits.livrer(this);
  }

  // ---------------------------------------------------------------- lecture

  /** Refus 403 si la session n'a aucun droit sur l'entité (avant toute recherche d'enregistrement). */
  exigerDroitSurEntite(session, ref) {
    const e = this.entite(ref);
    if (!session.systeme && !this.rolesSur(session, ref).length) interdit(`vous n'avez pas accès aux ${e.label.plural.toLowerCase()}`);
  }

  /**
   * Enregistrement visible par la session : par un de ses rôles, ou parce qu'elle est (ou a été)
   * approbateur désigné d'un de ses circuits, même sans rôle sur l'entité. Sinon refus : 403 sans
   * aucun droit sur l'entité (que l'enregistrement existe ou non), 404 avec.
   */
  visible(session, ref, id) {
    this.entite(ref);
    const enr = this.magasin.lire(ref, id);
    const acces = enr && !enr._deleted ? this.acces(session, ref, enr) : null;
    if (!acces?.visible) {
      this.exigerDroitSurEntite(session, ref);
      introuvable();
    }
    return { enr, acces };
  }

  lire(session, ref, id) {
    const { enr, acces } = this.visible(session, ref, id);
    const sortie = this.presenter(session, ref, enr, acces);
    // Marque de la reprise de données (docs/conception-reprise.md, section 7) : sur la fiche seulement, jamais dans les listes.
    if (this.entitesReprises.has(ref)) sortie._import = reprise.marqueServie(this, ref, id);
    return sortie;
  }

  /** Enregistrement tel que le voit la session (docs/contrat-api.md, « Enregistrement »). */
  presenter(session, ref, enr, acces = this.acces(session, ref, enr), { champs = null, enfant = false, lecture = false } = {}) {
    const e = this.modele.entities[ref];
    const vue = this.vue(ref, enr, session);
    const sortie = { id: enr.id, _display: this.affichage(ref, enr) };
    if (e.behaviors.optimisticLock) sortie._version = enr._version;
    if (e.behaviors.audit && enr._audit) {
      const qui = (login) => (login === 'système' ? { login: null, label: 'Système' } : { login, label: this.nomDe(login) });
      sortie._audit = { createdBy: qui(enr._audit.createdBy), createdAt: enr._audit.createdAt, updatedBy: qui(enr._audit.updatedBy), updatedAt: enr._audit.updatedAt };
    }
    if (!enfant && !lecture) {
      const modifiable = flux.modifiable(this, ref, enr);
      const { transitions, unavailable } = flux.transitionsPermises(this, session, ref, enr, acces);
      sortie._allowed = { update: acces.update && modifiable, delete: acces.delete && modifiable, transitions, unavailable };
      // Documents à la demande (docs/contrat-api.md, « Documents ») : seulement pour une entité qui en a.
      if (documents.documentsDeLEntite(this, ref).length) sortie._allowed.documents = documents.documentsPermis(this, session, ref, acces);
      sortie._approval = flux.approbationEnCours(this, session, ref, enr);
    }
    const lien = (cible, x) => (x ? { id: x.id, _display: this.affichage(cible, x) } : null);
    const voulus = champs ? new Set(champs.map((c) => c.split('.')[0])) : null;
    for (const [nom, m] of Object.entries(e.members)) {
      if (m.hidden || (voulus && !voulus.has(nom)) || (!enfant && acces.niveau(nom) === 'none')) continue;
      if (m.kind === 'attribute') {
        // Spécimen de signature (renderOnly) : le nom du fichier, jamais son identifiant (il n'est servi à personne).
        if (m.renderOnly && estObjet(vue[nom])) {
          const { name, size, contentType } = vue[nom];
          sortie[nom] = { name, size, contentType };
        } else sortie[nom] = vue[nom] ?? null;
      } else if (A_UN.has(m.relation)) {
        const cible = vue[nom];
        sortie[nom] = cible ? { id: cible.id, _display: cible._display } : null;
      } else if (m.composition) {
        sortie[nom] = this.lies(ref, enr, nom, m).map((x) => this.presenter(session, m.target, x, acces, { enfant: true }));
      } else if (m.relation === 'manyToMany' && this.porteLaRelation(ref, nom, m)) {
        // Cibles visibles seulement (décision 9d) : la portée des rôles qui donnent accès à l'enregistrement.
        sortie[nom] = this.lies(ref, enr, nom, m).filter((x) => this.cibleVisible(session, m.target, x, acces.roles ?? [])).map((x) => lien(m.target, x));
      }
    }
    // Chemins demandés à travers les relations (fields=salle.nom) : ajoutés dans l'objet de la relation.
    for (const chemin of champs ?? []) {
      const [relation, ...suite] = chemin.split('.');
      if (!suite.length || !estObjet(sortie[relation])) continue;
      const refus = this.suiteIllisible(session, ref, chemin);
      if (refus && !refus.inconnu) continue; // membre illisible au-delà de la relation : omis, comme un membre illisible de l'enregistrement
      let v = vue[relation];
      for (const s of suite) v = v?.[s] ?? null;
      // Un chemin qui mène à plusieurs enregistrements est omis : la liste citerait des enregistrements que
      // l'utilisateur ne voit pas (et ses vues, circulaires, ne s'écrivent pas en JSON).
      if (Array.isArray(v)) continue;
      sortie[relation][suite.join('.')] = estObjet(v) && v.id ? { id: v.id, _display: v._display } : v;
    }
    return sortie;
  }

  /** Tri de vues : chemins d'attributs, « - » devant pour décroissant ; les valeurs vides vont à la fin. */
  trier(vues, tri) {
    const lire = (v, chemin) => {
      let x = v;
      for (const s of chemin.split('.')) x = x?.[s] ?? null;
      return estObjet(x) ? x._display ?? null : x;
    };
    const cles = tri.map((t) => (t.startsWith('-') ? { chemin: t.slice(1), sens: -1 } : { chemin: t, sens: 1 }));
    return [...vues].sort((a, b) => {
      for (const { chemin, sens } of cles) {
        const x = lire(a, chemin);
        const y = lire(b, chemin);
        if (x === y) continue;
        if (x === null) return 1;
        if (y === null) return -1;
        const c = typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y, 'fr', { sensitivity: 'base' }) || (x < y ? -1 : 1) : x < y ? -1 : 1;
        return c * sens;
      }
      return 0;
    });
  }

  /**
   * Liste paginée. params : page, size, sort (liste), q, filter (expression), fields (liste),
   * rule (règle de type filter), screen (écran dont on reprend le tableau : filtre, tri, recherche),
   * parmi (ensemble d'identifiants auquel se limiter : liste d'une relation). Un export (exports.js) passe recherche
   * (attributs où chercher q) et complet : la liste entière, sans page ni actions permises, une fois son nombre admis
   * par complet(total).
   */
  lister(session, ref, params = {}) {
    const e = this.entite(ref);
    if (!session.systeme && !this.rolesSur(session, ref).length) interdit(`vous n'avez pas accès aux ${e.label.plural.toLowerCase()}`);
    let { sort = [], rule = null } = params;
    // Règle d'un filtre du client (décision 9b) : refusée si son expression traverse une relation vers une entité cloisonnée.
    // Celle d'un export vient de l'écran.
    if (rule && !params.complet && this.avecCloisonnement) this.controlerRegleCloisonnee(rule, ref);
    let recherche = params.recherche ?? null;
    if (params.screen) {
      const tableau = this.tableauDe(session, params.screen, ref);
      if (tableau.filter) rule = tableau.filter;
      if (!sort.length && tableau.sort) sort = tableau.sort;
      recherche = tableau.search ?? null;
    }
    const cache = new Map();
    let lignes = [];
    for (const enr of this.magasin.tous(ref)) {
      if (enr._deleted) continue;
      const acces = this.acces(session, ref, enr, cache);
      if (acces.visible) lignes.push({ enr, acces, vue: this.vue(ref, enr, session) });
    }
    if (params.parmi) lignes = lignes.filter((l) => params.parmi.has(l.enr.id));
    const lisible = (chemin) => this.niveauEntite(session, ref, chemin.replace(/^-/, '').split('.')[0]) !== 'none' || lignes.some((l) => l.acces.approbateur);
    if (rule) {
      const filtre = this.filtreDeRegle(rule, {}, session);
      lignes = lignes.filter((l) => this.satisfait(filtre, l.vue, session));
    }
    if (params.filter !== undefined && params.filter !== null) {
      const cites = [...variablesDe(params.filter)].filter((nom) => nom !== TOUT && nom !== 'id');
      for (const nom of cites) if (!e.members[nom] || e.members[nom].hidden) mauvaiseRequete(`filtre : « ${nom} » n'est pas un attribut de « ${e.name} »`);
      for (const nom of cites) if (!lisible(nom)) interdit(`filtre sur un attribut que vous ne pouvez pas lire : ${nom}`);
      for (const chemin of cheminsDe(params.filter)) {
        const refus = this.suiteIllisible(session, ref, chemin);
        if (refus?.inconnu) mauvaiseRequete(`filtre : « ${refus.membre} » n'est pas un attribut de « ${refus.entite} »`);
        if (refus) interdit(`filtre sur un attribut que vous ne pouvez pas lire : ${refus.chemin}`);
      }
      const hors = operateursNonTraduisibles(params.filter);
      if (hors.length) mauvaiseRequete(`filtre : « ${hors[0].op} » ne peut pas servir dans le filtre d'une liste (docs/expressions.md)`);
      this.controlerReglesDuFiltre(params.filter, ref);
      this.refuserCheminsVersPlusieurs(ref, cheminsDe(params.filter), 'filtre');
      try {
        lignes = lignes.filter((l) => estVrai(this.evaluer(params.filter, l.vue, session)));
      } catch (erreur) {
        if (erreur instanceof ErreurEvaluation) mauvaiseRequete(`filtre : ${erreur.message}`);
        throw erreur;
      }
    }
    if (params.q) {
      const texte = String(params.q).toLowerCase();
      const ou = recherche ?? [e.display, ...Object.entries(e.members).filter(([, m]) => m.kind === 'attribute' && m.type === 'text' && !m.computed).map(([n]) => n)].filter(Boolean);
      const lireChemin = (v, chemin) => chemin.split('.').reduce((x, s) => x?.[s] ?? null, v);
      // Un chemin qui traverse une relation vers une entité cloisonnée ne sert pas la recherche (décision 9b).
      lignes = lignes.filter((l) => [...new Set(ou)].some((c) => l.acces.niveau(c.split('.')[0]) !== 'none' && !this.traverseCloisonnement(ref, c) && String(lireChemin(l.vue, c) ?? '').toLowerCase().includes(texte)));
    }
    for (const t of sort) {
      const premier = t.replace(/^-/, '').split('.')[0];
      if (!e.members[premier]) mauvaiseRequete(`tri : « ${premier} » n'est pas un attribut de « ${e.name} »`);
      if (!lisible(t)) interdit(`tri sur un attribut que vous ne pouvez pas lire : ${premier}`);
      const refus = this.suiteIllisible(session, ref, t.replace(/^-/, ''));
      if (refus && !refus.inconnu) interdit(`tri sur un attribut que vous ne pouvez pas lire : ${refus.chemin}`);
    }
    this.refuserCheminsVersPlusieurs(ref, sort, 'tri');
    if (sort.length) {
      const ordre = new Map(this.trier(lignes.map((l) => l.vue), sort).map((v, i) => [v.id, i]));
      lignes.sort((a, b) => ordre.get(a.enr.id) - ordre.get(b.enr.id));
    }
    if (params.complet) {
      params.complet(lignes.length);
      return { items: lignes.map((l) => this.presenter(session, ref, l.enr, l.acces, { champs: params.fields, lecture: true })), total: lignes.length };
    }
    const size = Math.min(Math.max(entierLu(params.size) || 20, 1), 200);
    const page = Math.max(entierLu(params.page) || 1, 1);
    const tranche = lignes.slice((page - 1) * size, page * size);
    return {
      items: tranche.map((l) => this.presenter(session, ref, l.enr, l.acces, { champs: params.fields })),
      page,
      size,
      total: lignes.length,
    };
  }

  /** Agrégat vu par la session (src/execution/agregats.js) : { entity, columns, rows, total, truncated }. */
  agreger(session, ref, params = {}, options = {}) {
    return calculerAgregat(this, session, ref, params, options);
  }

  /**
   * Tableau (ou liste) d'un écran qui affiche une entité : ses ajouts filter, sort, search. C'est le premier de l'écran
   * tel que l'utilisateur le reçoit : un tableau réservé à d'autres rôles n'impose pas son filtre au sien.
   */
  tableauDe(session, refEcran, ref) {
    const ecran = this.modele.screens[refEcran];
    if (!ecran) introuvable(`écran inconnu : ${refEcran}`);
    if (!session.systeme && !this.fonctionnalitesDe(session).has(ecran.feature)) interdit(`vous n'avez pas accès à l'écran « ${ecran.title} »`);
    let trouve = null;
    const visiter = (n) => {
      if (trouve) return;
      if (Array.isArray(n)) { n.forEach(visiter); return; }
      if (!estObjet(n)) return;
      const corps = Object.values(n)[0];
      if (!estObjet(corps)) { visiter(corps); return; }
      if (Array.isArray(corps.bind) && (corps.entity ?? ecran.entity) === ref && !corps.relation) { trouve = corps; return; }
      visiter(corps.content);
      for (const c of Object.values(corps.slots ?? {})) visiter(c);
    };
    visiter(session.systeme ? ecran.content : filtrerContenu(ecran.content, new Set(session.roles ?? [])));
    return trouve ?? {};
  }

  /**
   * Conditions d'affichage d'un écran (attribut when de ses composants), évaluées sur un brouillon :
   * les valeurs en cours de saisie, posées sur l'enregistrement existant quand il y en a un. Les
   * compositions reçues (lignes en cours de saisie) remplacent, pour l'évaluation, les lignes de
   * l'enregistrement, et les attributs calculés sont évalués sur elles. Une valeur illisible est tenue
   * pour vide : la saisie n'est pas finie. Rien n'est enregistré. Rend { conditions: { règle: booléen } }, et computed :
   * la valeur, sur ce même brouillon, des membres calculés que l'écran montre (bind d'un composant) et que la session lit.
   */
  conditions(session, refEcran, entree = {}) {
    const ecran = this.modele.screens[refEcran];
    if (!ecran) introuvable(`écran inconnu : ${refEcran}`);
    if (!session.systeme && !this.fonctionnalitesDe(session).has(ecran.feature)) interdit(`vous n'avez pas accès à l'écran « ${ecran.title} »`);
    if (!estObjet(entree)) mauvaiseRequete('un objet est attendu');
    const regles = new Set();
    const montres = new Set(ecran.header?.values ?? []);
    const visiter = (n) => {
      if (Array.isArray(n)) { n.forEach(visiter); return; }
      if (!estObjet(n)) return;
      const corps = Object.values(n)[0];
      if (!estObjet(corps)) { visiter(corps); return; }
      if (corps.when) regles.add(corps.when);
      if (typeof corps.bind === 'string') montres.add(corps.bind);
      visiter(corps.content);
      for (const c of Object.values(corps.slots ?? {})) visiter(c);
    };
    visiter(ecran.content);
    const calcules = Object.entries(this.modele.entities[ecran.entity]?.members ?? {}).filter(([nom, m]) => m.kind === 'attribute' && m.computed && !m.hidden && montres.has(nom)).map(([nom]) => nom);
    if (!ecran.entity || (!regles.size && !calcules.length)) {
      return { conditions: Object.fromEntries([...regles].map((r) => [r, estVrai(this.appelerRegle(r, {}, {}, session))])) };
    }
    const ref = ecran.entity;
    const { enr: existant, acces } = entree.id !== undefined && entree.id !== null ? this.visible(session, ref, entree.id) : { enr: null, acces: null };
    const lisibles = calcules.filter((nom) => (acces ? acces.niveau(nom) : this.niveauEntite(session, ref, nom, (d) => d.create)) !== 'none');
    let conditions;
    let computed;
    // Le brouillon et ses lignes sont posés dans le magasin le temps de l'évaluation, puis tout est annulé.
    const enCours = this.livraisonEnCours;
    this.livraisonEnCours = true;
    try {
      this.magasin.transaction(() => {
        const brouillon = this.brouillon(ref, existant, entree, session);
        if (existant) this.magasin.remplacer(ref, brouillon);
        else this.magasin.inserer(ref, brouillon);
        const donnees = this.vue(ref, brouillon, session);
        conditions = Object.fromEntries([...regles].map((r) => [r, estVrai(this.appelerRegle(r, {}, donnees, session))]));
        if (lisibles.length && this.ciblesAdmises(session, ref, existant, brouillon, entree)) {
          computed = {};
          // Un calcul que la saisie ne permet pas encore ne dit rien ; les autres se montrent.
          for (const nom of lisibles) { try { computed[nom] = donnees[nom] ?? null; } catch { /* rien à montrer */ } }
        }
        throw new Probleme(200, 'essai-termine', '');
      });
    } catch (e) {
      if (!(e instanceof Probleme) || e.code !== 'essai-termine') throw e;
    } finally {
      this.livraisonEnCours = enCours;
    }
    return { conditions, ...(computed ? { computed } : {}) };
  }

  /**
   * Les cibles nouvelles d'un brouillon, lignes reçues comprises, sont-elles toutes de celles que la session pourrait écrire
   * (cibleAdmise) ? Sinon un calcul dirait une valeur d'un enregistrement que l'écriture, elle, refuserait de citer.
   */
  ciblesAdmises(session, ref, existant, brouillon, entree) {
    const nouvelles = (refE, enr, avant) => Object.entries(this.modele.entities[refE].members).every(([nom, m]) => {
      if (m.kind !== 'relation' || m.composition || !this.porteLaRelation(refE, nom, m)) return true;
      const deja = new Set([].concat(avant?.[nom] ?? []));
      return [].concat(enr[nom] ?? []).every((id) => { const cible = deja.has(id) ? null : this.magasin.lire(m.target, id); return !cible || this.cibleAdmise(session, refE, m.target, cible); });
    });
    return nouvelles(ref, brouillon, existant) && Object.entries(this.modele.entities[ref].members).filter(([nom, m]) => m.composition && Array.isArray(entree[nom]))
      .every(([nom, m]) => this.lies(ref, brouillon, nom, m).every((x) => nouvelles(m.target, { ...x, [m.inverse]: null }, null)));
  }

  /**
   * Brouillon d'un enregistrement pour évaluer des conditions : l'enregistrement existant (ou un neuf,
   * avec les valeurs par défaut des membres non reçus) et les valeurs reçues, converties sans contrôle
   * de droits (une valeur illisible, un membre inconnu ou calculé sont ignorés). Les lignes des
   * compositions reçues, avec les valeurs par défaut de leurs membres non reçus, sont écrites dans le
   * magasin à la place des lignes existantes : à n'appeler que dans une transaction annulée.
   */
  brouillon(ref, existant, entree, session = SYSTEME) {
    const e = this.entite(ref);
    // Valeurs par défaut des membres absents de la saisie (une valeur par défaut en échec est tenue pour vide).
    const parDefaut = (refE, enr, recus) => {
      for (const [nom, m] of Object.entries(this.modele.entities[refE].members)) {
        if (recus[nom] !== undefined || (m.kind === 'attribute' && m.computed) || (m.kind === 'relation' && !this.porteLaRelation(refE, nom, m))) continue;
        let d;
        try { d = this.defaut(refE, nom, m, enr, session); } catch { d = undefined; }
        enr[nom] = d ?? (m.kind === 'relation' && !A_UN.has(m.relation) ? [] : null);
      }
    };
    const brouillon = existant ? { ...existant } : { id: this.magasin.nouvelIdentifiant(), _version: 1, _deleted: false };
    if (!existant) parDefaut(ref, brouillon, entree);
    const lignes = {};
    for (const [nom, brut] of Object.entries(entree)) {
      const m = e.members[nom];
      // Un spécimen de signature (renderOnly) n'est lu par aucune condition (specimen-lu-hors-rendu) : il est ignoré.
      if (!m || m.hidden || nom.startsWith('_') || (m.kind === 'attribute' && m.computed) || m.renderOnly) continue;
      if (m.composition) { if (Array.isArray(brut)) lignes[nom] = brut.filter(estObjet); continue; }
      if (m.kind === 'relation' && !this.porteLaRelation(ref, nom, m)) continue;
      const valeur = this.convertir(ref, nom, m, brut, []);
      brouillon[nom] = valeur === undefined ? null : valeur;
    }
    for (const [nom, liste] of Object.entries(lignes)) {
      const m = e.members[nom];
      if (existant) for (const x of this.lies(ref, existant, nom, m)) this.magasin.retirer(m.target, x.id);
      const enfant = this.modele.entities[m.target];
      liste.forEach((ligne) => {
        const enr = { id: this.magasin.nouvelIdentifiant(), _version: 1, _deleted: false };
        parDefaut(m.target, enr, ligne);
        for (const [n, brut] of Object.entries(ligne)) {
          const x = enfant.members[n];
          if (!x || x.hidden || n.startsWith('_') || n === m.inverse || (x.kind === 'attribute' && x.computed) || x.composition) continue;
          if (x.kind === 'relation' && !this.porteLaRelation(m.target, n, x)) continue;
          const valeur = this.convertir(m.target, n, x, brut, []);
          enr[n] = valeur === undefined ? null : valeur;
        }
        enr[m.inverse] = brouillon.id;
        this.magasin.inserer(m.target, enr);
      });
    }
    return brouillon;
  }

  /**
   * Enregistrement vierge avec les valeurs par défaut, pour un formulaire de création, et les
   * permissions d'un enregistrement neuf à l'état initial (_allowed) : les transitions qui partent de
   * l'état initial, sans approbation, que les rôles de l'utilisateur permettent ; leurs gardes ne sont
   * pas évaluées (elles le seront sur la saisie, par …/validate?transition).
   */
  defauts(session, ref) {
    const e = this.entite(ref);
    if (!session.systeme && !this.rolesSur(session, ref).some((r) => r.droits.create)) interdit(`vous ne pouvez pas créer de ${e.label.singular.toLowerCase()}`);
    const brouillon = {};
    const sortie = {};
    for (const [nom, m] of Object.entries(e.members)) {
      if (m.hidden || (m.kind === 'attribute' && m.computed) || (m.kind === 'relation' && !this.porteLaRelation(ref, nom, m))) continue;
      const d = this.defaut(ref, nom, m, brouillon, session) ?? null;
      brouillon[nom] = d;
      if (m.kind === 'relation' && A_UN.has(m.relation)) {
        const cible = d ? this.magasin.lire(m.target, d) : null;
        sortie[nom] = cible ? { id: cible.id, _display: this.affichage(m.target, cible) } : null;
      } else sortie[nom] = d;
    }
    sortie._allowed = { create: true, ...flux.transitionsALaCreation(this, session, ref) };
    return sortie;
  }

  /**
   * Valide un enregistrement sans l'enregistrer : { errors }. options.transition : création suivie de
   * cette transition, jouée à blanc (les refus autres que de validation restent des refus).
   */
  verifier(session, ref, entree, { transition } = {}) {
    let erreurs = [];
    // Avec un id : une modification (docs/contrat-api.md), d'un enregistrement visible. Un enregistrement caché et un
    // identifiant inexistant reçoivent la même réponse (404, après le droit sur l'entité) : ni l'un ni l'autre ne se
    // modifie, et la validation à blanc ne dit pas ce qui existe hors de la portée (décision 9a).
    const existant = Boolean(estObjet(entree) && entree.id);
    if (transition !== undefined) {
      if (!this.transitions.get(ref)?.has(transition)) mauvaiseRequete(`« ${transition} » n'est pas une transition de « ${this.entite(ref).name} »`);
      if (existant) {
        this.visible(session, ref, entree.id);
        mauvaiseRequete('une transition ne s\'enchaîne qu\'à la création : un enregistrement existant se modifie, puis sa transition se valide à part');
      }
    }
    const enCours = this.livraisonEnCours;
    this.livraisonEnCours = true; // rien n'est livré : tout est annulé
    try {
      this.magasin.transaction(() => {
        if (existant) this.modifier(session, ref, entree.id, entree, { interne: false });
        else this.creer(session, ref, entree, transition === undefined ? {} : { transition });
        throw new Probleme(200, 'essai-termine', '');
      });
    } catch (e) {
      if (!(e instanceof Probleme)) throw e;
      if (e.code === 'validation') erreurs = e.errors;
      else if (e.code !== 'essai-termine') throw e;
    } finally {
      this.livraisonEnCours = enCours;
    }
    return { errors: erreurs };
  }

  // ---------------------------------------------------------------- chargement de données

  /**
   * Charge des jeux de données ([{ entity, rows }]) sans contrôle : les relations se désignent par la
   * clé métier de la cible ou par { ref: nom }. Rend la table des noms (_ref) → { entity, id }.
   */
  charger(jeux, noms = new Map()) {
    const attente = [];
    const rangs = new Map();
    const idDe = (entity, ligne) => {
      const cle = this.modele.entities[entity].key;
      if (ligne._ref) return identifiantDe(`${entity}/ref:${ligne._ref}`);
      if (cle && ligne[cle] !== undefined) return identifiantDe(`${entity}/cle:${this.cleDe(entity, ligne[cle]) ?? ligne[cle]}`);
      const rang = rangs.get(entity) ?? this.magasin.tous(entity).length;
      rangs.set(entity, rang + 1);
      return identifiantDe(`${entity}/rang:${rang}`);
    };
    // Première passe : identifiants et noms ; seconde : valeurs (les relations se résolvent alors toutes).
    for (const jeu of jeux) {
      this.entite(jeu.entity);
      for (const ligne of jeu.rows) {
        const id = idDe(jeu.entity, ligne);
        if (ligne._ref) noms.set(ligne._ref, { entity: jeu.entity, id });
        attente.push({ entity: jeu.entity, ligne, id });
      }
    }
    const parCle = (entity, cle) => {
      const e = this.modele.entities[entity];
      const voulue = this.cleDe(entity, cle);
      if (!e.key || voulue === null) return null;
      const prevu = attente.find((a) => a.entity === entity && this.cleDe(entity, a.ligne[e.key]) === voulue);
      if (prevu) return prevu.id;
      return this.parCle(entity, cle)?.id ?? null;
    };
    const resoudre = (m, valeur) => {
      if (valeur === null) return null;
      const parNom = estObjet(valeur) && typeof valeur.ref === 'string' && Object.keys(valeur).length === 1;
      const id = parNom ? noms.get(valeur.ref)?.id ?? null : parCle(m.target, valeur);
      if (id === null) mauvaiseRequete(`jeu de données : ${JSON.stringify(valeur)} ne désigne aucun enregistrement de ${m.target}`);
      return id;
    };
    // Valeur d'un membre dans une ligne : relation résolue ; composition : lignes des enfants, résolues de même.
    const valeurDeLigne = (m, v) => {
      if (m.kind === 'attribute' && (m.type === 'file' || m.type === 'image') && estObjet(v) && typeof v.resource === 'string') return this.chargerFichierDEssai(v);
      if (m.kind !== 'relation') return v;
      if (!m.composition) return Array.isArray(v) ? v.map((x) => resoudre(m, x)) : resoudre(m, v);
      const enfant = this.modele.entities[m.target];
      return (v ?? []).map((ligne) => Object.fromEntries(Object.entries(ligne).filter(([nom]) => nom !== '_ref').map(([nom, x]) => {
        if (!enfant.members[nom] || enfant.members[nom].hidden) mauvaiseRequete(`jeu de données : « ${nom} » n'est ni un attribut ni une relation de « ${enfant.name} »`);
        return [nom, valeurDeLigne(enfant.members[nom], x)];
      })));
    };
    // Un chargement de données n'écrit rien à l'historique (docs/execution.md, « Historique »).
    const chargementPrecedent = this.chargementEnCours;
    this.chargementEnCours = true;
    try {
      this.magasin.transaction(() => {
        for (const { entity, ligne, id } of attente) {
          const e = this.modele.entities[entity];
          const valeurs = {};
          for (const [nom, v] of Object.entries(ligne)) {
            if (nom === '_ref') continue;
            const m = e.members[nom];
            valeurs[nom] = valeurDeLigne(m, v);
          }
          // Une ligne déjà chargée (même clé métier) est mise à jour : c'est ainsi que se rechargent les données de référence.
          const existant = this.magasin.lire(entity, id);
          if (existant) this.magasin.remplacer(entity, { ...existant, ...this.normaliser(entity, valeurs, { id }), _deleted: false, _version: existant._version + 1 });
          else this.creer(SYSTEME, entity, valeurs, { id, interne: true, sansControle: true });
        }
        // Références séquentielles : chaque compteur est porté au plus grand rang chargé, avant les circuits (un circuit
        // qui aboutit au chargement peut franchir une transition qui attribue un numéro).
        numerotation.porterCompteurs(this);
        // Les enregistrements chargés dans un état en attente d'approbation ouvrent leur circuit, sans notification.
        for (const { entity, id } of attente) flux.ouvrirCircuits(this, entity, id, SYSTEME, { chargement: true });
      });
    } finally {
      this.chargementEnCours = chargementPrecedent;
    }
    return noms;
  }
}

/**
 * Membres liés par chaque étape d'un assistant, dans l'ordre des étapes (étapes masquées comprises) :
 * le premier segment de chaque bind (chaîne ou liste) d'un composant de l'étape, et la relation de chaque
 * tableau (dont les bind désignent alors les membres des lignes). Un composant d'une autre entité
 * (entity) ne lie rien. contenu : celui de l'écran tel que servi à l'utilisateur.
 */
export function etapesDeLAssistant(contenu) {
  const etapes = [];
  const lier = (n, membres) => {
    if (Array.isArray(n)) { n.forEach((x) => lier(x, membres)); return; }
    if (!estObjet(n)) return;
    const corps = Object.values(n)[0];
    if (!estObjet(corps)) { lier(corps, membres); return; }
    if (typeof corps.relation === 'string') membres.add(corps.relation.split('.')[0]);
    else if (corps.entity === undefined) for (const b of [].concat(corps.bind ?? [])) if (typeof b === 'string') membres.add(b.split('.')[0]);
    lier(corps.content, membres);
    for (const c of Object.values(corps.slots ?? {})) lier(c, membres);
  };
  const chercher = (n) => {
    if (Array.isArray(n)) { n.forEach(chercher); return; }
    if (!estObjet(n)) return;
    const [nom] = Object.keys(n);
    const corps = n[nom];
    if (!estObjet(corps)) { chercher(corps); return; }
    if (nom === 'wizard' || nom === 'wf-wizard') {
      for (const enfant of [].concat(corps.content ?? [])) {
        if (!estObjet(enfant)) continue;
        const [k] = Object.keys(enfant);
        if (k !== 'step' && k !== 'wf-step') continue;
        const membres = new Set();
        lier(enfant[k]?.content, membres);
        etapes.push(membres);
      }
      return;
    }
    chercher(corps.content);
    for (const c of Object.values(corps.slots ?? {})) chercher(c);
  };
  chercher(contenu);
  return etapes;
}

// Complété ci-dessous : méthodes de mise en service.
Object.assign(Moteur.prototype, {
  /** Déclenche une transition et rend l'enregistrement tel que le voit l'utilisateur. */
  transition(session, ref, id, idTransition, corps) {
    flux.declencher(this, session, ref, id, idTransition, corps);
    const enr = this.magasin.lire(ref, id);
    if (!enr || enr._deleted) return { id };
    const acces = this.acces(session, ref, enr);
    return acces.visible ? this.presenter(session, ref, enr, acces) : { id };
  },

  /**
   * Validation à blanc d'une transition (POST …/transitions/{transition}/validate) : les mêmes contrôles
   * que pour la déclencher, puis tout est annulé. Les refus de validation (422) sont rendus { errors } ;
   * les autres (404, 403, 409, 400) restent des refus.
   */
  verifierTransition(session, ref, id, idTransition, corps) {
    let erreurs = [];
    const enCours = this.livraisonEnCours;
    this.livraisonEnCours = true; // rien n'est livré : tout est annulé
    try {
      this.magasin.transaction(() => {
        flux.declencher(this, session, ref, id, idTransition, corps);
        throw new Probleme(200, 'essai-termine', '');
      });
    } catch (e) {
      if (!(e instanceof Probleme)) throw e;
      if (e.code === 'validation') erreurs = e.errors;
      else if (e.code !== 'essai-termine') throw e;
    } finally {
      this.livraisonEnCours = enCours;
    }
    return { errors: erreurs };
  },

  /**
   * Validation d'une étape d'un assistant (POST /api/screens/{module}/{écran}/validate?step=n,
   * docs/contrat-api.md, « Validation d'une étape ») : la création (ou la modification) jouée à blanc
   * comme …/validate, puis les seules erreurs jugeables à l'étape n. Chaque erreur porte son étape step :
   * la plus grande étape parmi les membres qu'elle cite qui sont liés dans l'écran, null s'ils sont
   * inconnus ou qu'aucun n'est lié ; rendues : step ≤ n, et à la dernière étape celles dont step est null.
   */
  validerEtape(session, refEcran, step, corps) {
    const ecran = this.modele.screens[refEcran];
    if (!ecran) introuvable(`écran inconnu : ${refEcran}`);
    if (!session.systeme && !this.fonctionnalitesDe(session).has(ecran.feature)) interdit(`vous n'avez pas accès à l'écran « ${ecran.title} »`);
    if (ecran.template !== 'wizard' || !ecran.entity) mauvaiseRequete(`l'écran « ${ecran.title} » n'est pas un assistant : il n'a pas d'étapes`);
    const etapes = etapesDeLAssistant(filtrerContenu(ecran.content, new Set(session.roles ?? [])));
    const texte = step === undefined || step === null ? '' : String(step).trim();
    const n = /^[0-9]+$/.test(texte) ? Number(texte) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > etapes.length) mauvaiseRequete(`step : un numéro d'étape de 1 à ${etapes.length} est attendu`);
    if (!estObjet(corps)) mauvaiseRequete('le corps de la requête est un objet JSON');
    const ref = ecran.entity;
    const e = this.modele.entities[ref];
    // Étape d'un membre : la première qui le lie.
    const etapeDe = new Map();
    etapes.forEach((membres, i) => { for (const nom of membres) if (!etapeDe.has(nom)) etapeDe.set(nom, i + 1); });
    const { errors } = this.verifier(session, ref, corps);
    const sortie = [];
    for (const erreur of errors) {
      let cites = erreur[CITES];
      if (cites === undefined) cites = erreur.path ? [erreur.path.split('.')[0]] : null;
      let etape = null;
      if (cites !== null) {
        const rangs = cites.filter((nom) => e.members[nom] && etapeDe.has(nom)).map((nom) => etapeDe.get(nom));
        etape = rangs.length ? Math.max(...rangs) : null;
      }
      if (etape === null ? n === etapes.length : etape <= n) sortie.push({ ...erreur, step: etape });
    }
    return { errors: sortie };
  },

  /** Dépose un fichier : { name, contentType, content (base64), entity, attribute } → { id, name, size, contentType }. */
  deposerFichier(session, { name, contentType = 'application/octet-stream', content, entity, attribute }) {
    if (typeof name !== 'string' || name === '' || typeof content !== 'string') mauvaiseRequete('un fichier se dépose avec name, contentType et content (contenu en base64)');
    const size = Math.floor((content.length * 3) / 4) - (content.endsWith('==') ? 2 : Number(content.endsWith('=')));
    if (entity !== undefined || attribute !== undefined) {
      const m = this.entite(entity).members[attribute];
      if (!m || (m.type !== 'file' && m.type !== 'image')) mauvaiseRequete(`« ${attribute} » n'est pas un attribut de type fichier de « ${entity} »`);
      const erreurs = refusDeFichier(attribute, m, { name, contentType, size });
      if (erreurs.length) invalide(erreurs);
    }
    const fichier = { id: this.magasin.nouvelIdentifiant(), name, contentType, size, content, by: session.login, at: this.instant() };
    this.magasin.inserer('_files', fichier);
    return { id: fichier.id, name, size, contentType };
  },

  /**
   * Fichier que l'utilisateur a déposé, ou que porte un attribut file ou image qu'il lit sur un
   * enregistrement vivant : même règle que la lecture de cet enregistrement (visible), approbateur
   * sans rôle sur l'entité compris. Sinon 404, comme un fichier absent.
   */
  lireFichier(session, id) {
    const fichier = this.magasin.lire('_files', id);
    if (!fichier) introuvable('fichier inconnu');
    // Spécimen de signature, attaché ou l'ayant été (marque specimen, posée par convertir et jamais retirée) : servi à
    // personne, déposant et titulaire compris (docs/execution.md, « Spécimens de signature ») ; seul le rendu d'un
    // document le lit.
    if (fichier.specimen || !this.fichierLisible(session, fichier)) introuvable('fichier inconnu');
    return fichier;
  },

  /** La personne lit-elle ce fichier (hors spécimen) ? Elle l'a déposé, ou lit un enregistrement vivant qui le porte. */
  fichierLisible(session, fichier) {
    const { id } = fichier;
    if (session.login && fichier.by === session.login) return true;
    for (const [ref, e] of Object.entries(this.modele.entities)) {
      // Un attribut renderOnly ne fait jamais lire un fichier à ses lecteurs, même s'il n'est pas (encore) marqué.
      const attributs = Object.entries(e.members).filter(([, m]) => (m.type === 'file' || m.type === 'image') && !m.renderOnly).map(([nom]) => nom);
      if (!attributs.length) continue;
      for (const enr of this.magasin.tous(ref)) {
        const porteurs = enr._deleted ? [] : attributs.filter((nom) => enr[nom]?.id === id);
        if (!porteurs.length) continue;
        const acces = this.acces(session, ref, enr);
        if (acces.visible && porteurs.some((nom) => acces.niveau(nom) !== 'none')) return true;
      }
    }
    return false;
  },

  /**
   * Fichier d'essai cité par une ligne d'un jeu de données ({ resource: <empreinte>, name, mediaType }, docs/scenarios.md,
   * « Fichiers d'essai ») : ses octets, reçus avec le modèle, sont déposés dans _files au nom du système, comme un
   * fichier déposé par l'API. Rend l'identifiant du fichier. Une ressource absente ou altérée est refusée.
   */
  chargerFichierDEssai({ resource, name, mediaType }) {
    const r = this.ressources.get(resource);
    const octets = r?.octets ?? r;
    if (!octets || createHash('sha256').update(octets).digest('hex') !== resource) {
      mauvaiseRequete(`jeu de données : le fichier d'essai « ${name ?? resource} » (${resource}) manque aux ressources reçues avec le modèle, ou il a été altéré`);
    }
    // Identifiant déduit du contenu et du nom, comme sur toute cible : un fichier cité deux fois n'est déposé qu'une fois.
    const id = identifiantDe(`fichier-d-essai:${resource}:${name ?? resource}`);
    if (this.magasin.lire('_files', id)) return id;
    const fichier = { id, name: name ?? resource, contentType: mediaType ?? r?.mediaType ?? 'application/octet-stream', size: octets.length, content: Buffer.from(octets).toString('base64'), by: null, at: this.instant() };
    this.magasin.inserer('_files', fichier);
    return id;
  },

  /** Mise en service : charge les données de référence (seed) du modèle et initialise les minuteurs. */
  installer() {
    const noms = this.charger(this.modele.seed);
    minuteurs.initialiserMinuteurs(this);
    return noms;
  },

  /**
   * Mode essai : repart d'un magasin vide (file des appels et état des minuteurs compris), fige l'horloge
   * et recharge les données de référence, le jeu d'essai et les données supplémentaires, puis initialise
   * les minuteurs. services : simulations propres au scénario ({ service qualifié: { opération:
   * simulation } }), qui remplacent celles du jeu d'essai pour les opérations citées ; settings : valeurs
   * des paramètres applicatifs ({ "module:nom": valeur }), posées après les données (les autres gardent
   * leur défaut). Rend la table des noms (_ref) → { entity, id }.
   */
  reinitialiser({ horloge = this.essai?.clock ?? null, donnees = [], services = {}, settings = null, importClosed = false } = {}) {
    if (!this.modeEssai) refuser(404, 'not-found', "le mode essai n'est pas actif");
    parametres.controlerValeursDEssai(this, settings);
    this.magasin = new Magasin();
    this.repriseFermee = importClosed === true;
    this.nonImplementes.clear();
    this.livraisonEnCours = false;
    this.profondeur = 0;
    this.horlogeFigee = null;
    this.simulations = structuredClone(this.essai.services ?? {});
    for (const [service, operations] of Object.entries(services ?? {})) {
      this.simulations[service] = { ...this.simulations[service], ...structuredClone(operations) };
    }
    if (horloge) this.figerHorloge(horloge);
    const noms = new Map();
    this.charger(this.modele.seed, noms);
    this.charger(this.essai.data ?? [], noms);
    this.charger(donnees, noms);
    // Paramètres applicatifs : le magasin neuf part des défauts (valeurs et journal vides), puis les valeurs du scénario.
    parametres.poserValeursDEssai(this, settings);
    minuteurs.initialiserMinuteurs(this);
    return noms;
  },

  /**
   * Passage à l'essai, après un changement de l'horloge (docs/contrat-api.md, « Mode essai ») : échéances
   * d'approbation, puis minuteurs échus (après recalage si l'horloge a reculé), puis livraison des
   * événements et des tentatives d'appel dues.
   */
  /**
   * Mode essai avec l'horloge réelle (essayer --horloge-reelle) : libère l'horloge, puis initialise à
   * nouveau l'état des minuteurs à l'heure réelle (dernière échéance passée, sans exécution), comme au
   * démarrage d'une application en service : l'état initialisé à l'horloge du jeu d'essai ferait exécuter,
   * au premier passage, des échéances fusionnées à une heure non prévue.
   */
  libererHorloge() {
    this.horlogeFigee = null;
    for (const ligne of this.magasin.tous('_timers')) this.magasin.retirer('_timers', ligne.id);
    minuteurs.initialiserMinuteurs(this);
  },

  passage() {
    remplacements.annoncerLesDebuts(this);
    flux.echeances(this, { livrer: false });
    minuteurs.recalerMinuteurs(this);
    minuteurs.passerMinuteurs(this);
    faits.livrer(this);
  },

  /** Mode essai : avance l'horloge figée d'une durée en millisecondes, puis fait le passage. */
  avancerHorloge(ms) {
    this.horlogeFigee = this.maintenant() + ms;
    this.passage();
    return this.instant();
  },
});

export function creerMoteur(modele, options) {
  return new Moteur(modele, options);
}
