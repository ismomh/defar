// Opérations d'édition typées sur un espace de travail (voir docs/edition.md). Les opérations sont des
// objets JSON sérialisables : ce sont elles que produisent les vues du studio, les correctifs rapides
// et l'assistant IA (sous forme d'appels d'outils). Elles ne s'appliquent qu'aux modules locaux.
import { cheminDeProjetValide, clonerEspace, validerEspace } from './espace.js';
import { lecturesDuParametre, renommerDansEspace } from './references.js';
import { segments, lire as lirePointeur, ajouter, remplacer, supprimer } from './pointeurs.js';
import { comparer } from './comparaison.js';
import { decrireLieu, estNoeud, lecteurEspace, proprietesNoeud } from './lieux.js';
import { pointeur } from './anomalies.js';
import { ajvPartage, valider as validerSchema } from './schemas.js';
import { appliquerOperationDeType, elementDuModule, migrerElementsDuType, operationDeType, tableDesTypes } from './operations-types.js';
import { CAPACITES_DU_NOYAU, NOTIONS_DU_COEUR, capaciteActive, contrainteProposee } from './capacites.js';
import { lireCatalogueDisponible } from './projet.js';
import { respecte } from './versions.js';
import { ErreurDepot, placerDepot } from './depots.js';
import { cheminDeLaSorte, sorteDeRessource } from './ressources.js';
import { analyserFormat } from './numerotation.js';
import { lecteurAvecCatalogue } from './phrases-cloisonnement.js';
import { TYPES_CONVERTIBLES, problemesDeFormats } from './tableur/conversions.js';

/** Erreur levée quand une opération ne peut pas s'appliquer ; le message est destiné à l'analyste. */
/**
 * Erreur levée quand une opération ne peut pas s'appliquer ; le message est destiné à l'analyste. `code`
 * (facultatif) identifie le motif pour les opérations qui en déclarent (événements, abonnements, API,
 * simulations, opérations des types, migrations : docs/edition.md).
 */
export class ErreurEdition extends Error {
  constructor(message, { operation, indice, code, champ } = {}) {
    super(message);
    this.name = 'ErreurEdition';
    this.operation = operation;
    this.indice = indice;
    if (code) this.code = code;
    // Précision en cause (une surface de saisie dit le message sous ce champ), quand l'opération la connaît.
    if (champ) this.champ = champ;
  }
}

const echec = (message, code) => { throw new ErreurEdition(message, { code }); };

function fichierModule(espace, module, nom) {
  const chemin = `modules/${module}/${nom}`;
  if (!espace.fichiers.has(`modules/${module}/module.json`)) echec(`le module « ${module} » n'est pas un module local du projet`, 'module-inconnu');
  return chemin;
}

function domaine(espace, module) {
  const chemin = fichierModule(espace, module, 'domain.json');
  if (!espace.fichiers.has(chemin)) espace.fichiers.set(chemin, { entities: {} });
  return espace.fichiers.get(chemin);
}

function entite(espace, module, nom) {
  const e = domaine(espace, module).entities[nom];
  if (!e) echec(`l'entité « ${nom} » n'existe pas dans le module « ${module} »`, 'entite-inconnue');
  return e;
}

const estMembre = (e, nom) => Object.hasOwn(e.attributes ?? {}, nom) || Object.hasOwn(e.relations ?? {}, nom);

/** Fusionne des changements dans un objet : une valeur null retire la propriété. */
function fusionner(objet, changements) {
  for (const [cle, valeur] of Object.entries(changements)) {
    if (valeur === null) delete objet[cle];
    else objet[cle] = valeur;
  }
}

function roles(espace, module) {
  const chemin = fichierModule(espace, module, 'roles.json');
  const doc = espace.fichiers.get(chemin);
  if (!doc) echec(`le module « ${module} » n'a pas de roles.json`, 'role-inconnu');
  return doc;
}

function manifeste(espace) {
  const app = espace.fichiers.get('app.json');
  if (!app) echec('le projet n\'a pas encore de manifeste app.json : créez d\'abord l\'application (creerApplication)');
  return app;
}

/** Nom de projet, de module ou de fonctionnalité : minuscules, chiffres et tirets (kebab-case). */
function verifierNom(nom, quoi) {
  if (typeof nom !== 'string' || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(nom)) echec(`le nom de ${quoi} « ${nom} » doit être en minuscules, chiffres et tirets (ex. gestion-conges)`);
}


// ---------------------------------------------------------------- fonctionnalités, écrans, éléments

const SCHEMAS = {
  screen: 'https://fabrique.local/schemas/screen/v1.json',
  rules: 'https://fabrique.local/schemas/rules/v1.json',
  scenarios: 'https://fabrique.local/schemas/scenarios/v1.json',
  data: 'https://fabrique.local/schemas/data/v1.json',
  notifications: 'https://fabrique.local/schemas/notifications/v1.json',
  trial: 'https://fabrique.local/schemas/trial/v1.json',
  events: 'https://fabrique.local/schemas/events/v1.json',
  settings: 'https://fabrique.local/schemas/settings/v1.json',
  subscriptions: 'https://fabrique.local/schemas/subscriptions/v1.json',
  workflow: 'https://fabrique.local/catalogue/business-lifecycle/schemas/workflow/v1.json',
  requirements: 'https://fabrique.local/schemas/requirements/v1.json',
};

/** Vérifie qu'une fonctionnalité existe dans un module local ; rend le chemin de son dossier. */
function dossierFonctionnalite(espace, module, fonctionnalite) {
  const desc = espace.fichiers.get(fichierModule(espace, module, 'module.json'));
  if (!(desc.features ?? []).includes(fonctionnalite)) echec(`la fonctionnalité « ${fonctionnalite} » n'existe pas dans le module « ${module} »`, 'fonctionnalite-inconnue');
  return `modules/${module}/features/${fonctionnalite}`;
}

/** Fichiers d'un module dont le chemin, sous features/<f>/, vérifie un motif : [chemin, fonctionnalité, document]. */
function fichiersDesFonctionnalites(espace, module, motif) {
  fichierModule(espace, module, 'module.json');
  const prefixe = `modules/${module}/features/`;
  return [...espace.fichiers].flatMap(([f, doc]) => {
    if (!f.startsWith(prefixe)) return [];
    const [fct, ...reste] = f.slice(prefixe.length).split('/');
    return motif.test(reste.join('/')) ? [[f, fct, doc]] : [];
  });
}

/** Écran d'un module, cherché par son identifiant dans toutes ses fonctionnalités. */
function ecranDe(espace, module, ecran) {
  const trouves = fichiersDesFonctionnalites(espace, module, new RegExp(`^screens/${ecran.replace(/[^a-z0-9-]/g, '')}\\.json$`));
  if (!trouves.length) echec(`l'écran « ${ecran} » n'existe pas dans le module « ${module} »`, 'ecran-inconnu');
  return trouves[0][2];
}

/** Composant d'un écran désigné par un pointeur JSON (« /content/1/card/content/0 ») : [liste qui le contient, indice]. */
function composantDe(doc, pointeurComposant, ecran) {
  const s = segmentsSurs(pointeurComposant);
  if (!s.length) echec('le chemin d\'un composant ne peut pas être vide (c\'est l\'écran lui-même)');
  const liste = lirePointeur(doc, s.slice(0, -1));
  const i = Number(s.at(-1));
  if (!Array.isArray(liste) || !Number.isInteger(i) || !estNoeud(liste[i])) echec(`aucun composant en « ${pointeurComposant} » dans l'écran « ${ecran} »`, 'composant-inconnu');
  return [liste, i];
}

/** Liste d'enfants où insérer : le contenu de l'écran (parent vide), ou le contenu ou un emplacement (slot) d'un composant. */
function enfantsDe(doc, parent, slot, ecran) {
  if (!parent) {
    if (slot) echec('un emplacement (slot) appartient à un composant : donnez aussi le composant parent');
    return (doc.content ??= []);
  }
  const s = segmentsSurs(parent);
  const noeud = lirePointeur(doc, s);
  if (!estNoeud(noeud)) echec(`aucun composant en « ${parent} » dans l'écran « ${ecran} »`);
  const p = proprietesNoeud(noeud);
  if (slot) return ((p.slots ??= {})[slot] ??= []);
  if (p.content !== undefined && !Array.isArray(p.content)) echec(`le composant en « ${parent} » a un texte pour contenu : il ne reçoit pas de composant`);
  return (p.content ??= []);
}

function segmentsSurs(pointeur) {
  try {
    return segments(pointeur ?? '');
  } catch (e) {
    return echec(e.message);
  }
}

function inserer(liste, element, position) {
  const i = position === undefined || position === null ? liste.length : position;
  if (!Number.isInteger(i) || i < 0 || i > liste.length) echec(`position ${position} hors de la liste (0 à ${liste.length})`, 'position-invalide');
  liste.splice(i, 0, element);
}

function verifierNoeud(composant) {
  if (!estNoeud(composant)) echec('un composant s\'écrit comme un objet à une seule clé, son type, dont la valeur est l\'objet de ses attributs (ex. { "field": { "bind": "nom" } })');
}

/** Workflow d'une fonctionnalité (élément typé « workflow ») : [chemin, document]. */
function workflowDe(espace, module, fonctionnalite) {
  const dossier = dossierFonctionnalite(espace, module, fonctionnalite);
  const trouves = [...espace.fichiers].filter(([f, doc]) => f.startsWith(`${dossier}/`) && !f.slice(dossier.length + 1).includes('/') && doc?.type === 'workflow');
  if (!trouves.length) echec(`la fonctionnalité « ${fonctionnalite} » n'a pas de workflow (ajouterWorkflow)`, 'cycle-inconnu');
  return trouves[0];
}

function transitionDe(w, id, fonctionnalite) {
  const t = (w.transitions ?? []).find((x) => x.id === id);
  if (!t) echec(`le workflow de « ${fonctionnalite} » n'a pas de transition « ${id} » (${(w.transitions ?? []).map((x) => x.id).join(', ') || 'aucune'})`, 'transition-inconnue');
  return t;
}

/** Énumération qui porte les états d'un workflow (type enum de son attribut d'état). */
function etatsDe(espace, module, w) {
  const d = domaine(espace, module);
  const nomEntite = w.entity;
  const e = d.entities[nomEntite];
  if (!e) echec(`l'entité « ${nomEntite} » du workflow n'est pas une entité du module « ${module} »`);
  const a = e.attributes?.[w.stateField];
  if (a?.type !== 'enum' || !d.enums?.[a.enum]) echec(`l'attribut d'état « ${w.stateField} » de « ${nomEntite} » n'est pas une énumération du module`);
  return { nom: a.enum, def: d.enums[a.enum] };
}
const codesEnum = (def) => (Array.isArray(def) ? def : def.values.map((v) => v.code));

/** Règle d'un module, cherchée dans les rules.json de ses fonctionnalités : [chemin, document]. */
function regleDe(espace, module, regle) {
  const trouve = fichiersDesFonctionnalites(espace, module, /^rules\.json$/).find(([, , doc]) => Object.hasOwn(doc.rules ?? {}, regle));
  if (!trouve) echec(`la règle « ${regle} » n'existe pas dans le module « ${module} »`, 'regle-inconnue');
  return trouve;
}

/** Scénario d'un module, cherché dans les scenarios.json de ses fonctionnalités. */
function scenarioDe(espace, module, id) {
  for (const [, , doc] of fichiersDesFonctionnalites(espace, module, /^scenarios\.json$/)) {
    const s = (doc.scenarios ?? []).find((x) => x.id === id);
    if (s) return s;
  }
  return echec(`le scénario « ${id} » n'existe pas dans le module « ${module} »`);
}

function verifierObjet(valeur, quoi, code = undefined) {
  if (!valeur || typeof valeur !== 'object' || Array.isArray(valeur)) echec(`${quoi} doit être un objet`, code);
}

/** Hypothèse du besoin (requirements.json) : [liste des hypothèses, hypothèse]. */
function hypotheseDe(espace, id) {
  const besoin = espace.fichiers.get('requirements.json');
  if (!besoin) echec('le projet ne décrit pas son besoin (requirements.json absent)');
  const liste = besoin.assumptions ?? [];
  const h = liste.find((x) => x.id === id);
  if (!h) echec(`l'hypothèse « ${id} » n'existe pas (${liste.map((x) => x.id).join(', ') || 'aucune'})`, 'hypothese-inconnue');
  return [liste, h];
}

/** Jeu d'essai (trial.json), créé au besoin. */
function essai(espace) {
  if (!espace.fichiers.has('trial.json')) espace.fichiers.set('trial.json', { $schema: SCHEMAS.trial, personas: {} });
  return espace.fichiers.get('trial.json');
}

/** Applique une opération en place ; renvoie les détails à garder dans le journal. */
/**
 * Refuse qu'une opération générique écrive elementTypes d'un module.json : directement (chemin sous
 * /elementTypes) ou en écrivant le fichier entier avec des types d'éléments différents de ceux qu'il a.
 */
function refuserTypesDElements(espace, fichier, chemin, valeur) {
  if (!/^modules\/[^/]+\/module\.json$/.test(fichier)) return;
  const message = `les types d'éléments (elementTypes) de « ${fichier} » ne s'écrivent pas par une opération générique : ils désignent du code exécuté par l'outillage, réservé aux modules du catalogue`;
  if (chemin === '/elementTypes' || String(chemin).startsWith('/elementTypes/')) echec(message);
  if (chemin === '') {
    const avant = espace.fichiers.get(fichier)?.elementTypes;
    if (JSON.stringify(valeur?.elementTypes) !== JSON.stringify(avant)) echec(message);
  }
}

// ---------------------------------------------------------------- capacités (docs/conception-capacites.md, section 9)

/** Libellé d'une capacité pour un message : « Libellé » (nom). */
const nommerCapacite = (label, nom) => (label ? `« ${label} » (${nom})` : `« ${nom} »`);

/**
 * Capacité visée par activerCapacite ou desactiverCapacite : du noyau (CAPACITES_DU_NOYAU), ou module du
 * dossier du catalogue qui porte un bloc activation (descripteur lu sur le disque, décision 7 : disponible =
 * présent dans le dossier). Refuse une notion du cœur, un module de contenu et un nom inconnu, en le disant.
 * Rend { origine: 'noyau' | 'catalogue', label, requires, descripteur? }.
 */
function capaciteVisee(espace, capacite) {
  if (typeof capacite !== 'string' || !capacite) echec('précisez la capacité (ex. notifications, planification)', 'capacite-inconnue');
  if (Object.hasOwn(CAPACITES_DU_NOYAU, capacite)) {
    const def = CAPACITES_DU_NOYAU[capacite];
    return { origine: 'noyau', label: def.label, level: def.level, requires: def.requires ?? [] };
  }
  if (Object.hasOwn(NOTIONS_DU_COEUR, capacite)) {
    echec(`« ${capacite} » (${NOTIONS_DU_COEUR[capacite]}) fait partie du cœur : toujours actif, il ne s'active ni ne se désactive`, 'capacite-du-coeur');
  }
  const disponibles = lireCatalogueDisponible(espace.catalogue);
  const d = Object.hasOwn(disponibles, capacite) ? disponibles[capacite] : null;
  if (d?.activation) return { origine: 'catalogue', label: d.activation.label, level: d.activation.level, requires: d.activation.requires ?? [], descripteur: d };
  if (d) echec(`« ${capacite} » est un module de contenu du catalogue, pas une capacité : un module local le déclare par ajouterDependance`, 'capacite-inconnue');
  const duCatalogue = Object.entries(disponibles).filter(([, x]) => x.activation).map(([n]) => n);
  const ailleurs = !espace.catalogue
    ? ' ; sans catalogue, aucune capacité du catalogue n\'est connue'
    : `, capacités du catalogue ${duCatalogue.join(', ') || '(aucune)'}`;
  return echec(`« ${capacite} » n'est pas une capacité disponible (capacités du noyau ${Object.keys(CAPACITES_DU_NOYAU).join(', ')}${ailleurs})`, 'capacite-inconnue');
}

/** Exigences (requires) d'une capacité : la première qui n'est pas active fait refuser, en la nommant (sans cascade). */
function refuserExigenceManquante(espace, app, nom, visee) {
  const manquante = visee.requires.find((r) => !capaciteActive(app, r));
  if (!manquante) return;
  const libelle = Object.hasOwn(CAPACITES_DU_NOYAU, manquante)
    ? CAPACITES_DU_NOYAU[manquante].label
    : lireCatalogueDisponible(espace.catalogue)[manquante]?.activation?.label;
  echec(`la capacité ${nommerCapacite(visee.label, nom)} requiert la capacité ${nommerCapacite(libelle, manquante)}, qui n'est pas activée : `
    + `activez-la d'abord, dans la même proposition (activerCapacite, capacité « ${manquante} »)`, 'capacite-requise-non-active');
}

/**
 * Refus communs à toute déclaration d'une capacité du catalogue (activerCapacite, ajouterDependance vers une
 * capacité que le manifeste ne déclare pas encore, qui l'active aussi) : exigence (requires) non active,
 * version manquante ou que la contrainte n'admet pas, module local homonyme.
 */
function refuserDeclarationDeCapacite(espace, app, capacite, visee, version) {
  const nom = nommerCapacite(visee.label, capacite);
  refuserExigenceManquante(espace, app, capacite, visee);
  const d = visee.descripteur;
  const contrainte = contrainteProposee(d.version);
  if (!version) echec(`la version est obligatoire pour activer ${nom}, module du catalogue${contrainte ? ` (version disponible ${d.version} : « ${contrainte} »)` : ''}`, 'version-obligatoire');
  if (d.version && !respecte(d.version, version)) echec(`la contrainte « ${version} » n'admet pas la version de ${nom} disponible au catalogue (${d.version})${contrainte ? ` : prenez « ${contrainte} »` : ''}`, 'version-non-satisfaite');
  if ((app.modules?.local ?? []).includes(capacite)) echec(`un module local du projet s'appelle déjà « ${capacite} » : la capacité du catalogue ne peut pas être déclarée à côté`, 'module-homonyme');
}

/**
 * Déclare la dépendance d'un module local envers un autre module, et un module du catalogue dans le manifeste
 * (modules.catalog) : le code commun d'ajouterDependance et d'activerCapacite. exigerNouveau : refuser une
 * dépendance qui existe déjà pour tout cela (ajouterDependance) ; sinon la compléter sans refus. Une capacité
 * du catalogue que le manifeste ne déclare pas encore est activée par cette déclaration : mêmes refus
 * qu'activerCapacite (refuserDeclarationDeCapacite), pour que l'opération voisine ne les contourne pas.
 */
function declarerDependance(espace, { module, dependance, version, utilise = [] }, { exigerNouveau = true } = {}) {
  const chemin = fichierModule(espace, module, 'module.json');
  const desc = espace.fichiers.get(chemin);
  if (dependance === module) echec('un module ne dépend pas de lui-même');
  const app = manifeste(espace);
  const local = (app.modules?.local ?? []).includes(dependance);
  if (!local && !(app.modules?.catalog ?? []).some((c) => c?.name === dependance)) {
    const d = lireCatalogueDisponible(espace.catalogue)[dependance];
    if (d?.activation) {
      refuserDeclarationDeCapacite(espace, app, dependance, { label: d.activation.label, requires: d.activation.requires ?? [], descripteur: d }, version);
    }
  }
  const existante = (desc.dependsOn ??= []).find((d) => d.module === dependance);
  if (!local && !version && !existante) echec(`la version est obligatoire pour « ${dependance} », qui n'est pas un module local`);
  if (existante) {
    const nouveaux = utilise.filter((u) => !(existante.uses ?? []).includes(u));
    if (!nouveaux.length && exigerNouveau) echec(`« ${module} » dépend déjà de « ${dependance} » pour tout cela`);
    if (nouveaux.length) (existante.uses ??= []).push(...nouveaux);
    if (version && !local) existante.version = version;
  } else {
    desc.dependsOn.push({ module: dependance, ...(version && !local ? { version } : {}), ...(utilise.length ? { uses: [...utilise] } : {}) });
  }
  // Un module du catalogue est aussi déclaré dans le manifeste, avec sa contrainte de version.
  if (!local && !((app.modules ??= {}).catalog ??= []).some((c) => c.name === dependance)) app.modules.catalog.push({ name: dependance, version });
}

/**
 * Garde des opérations génériques sur app.json (section 9) : elles n'écrivent pas activations (chemin, ou
 * fichier entier dont les activations changent) et n'ajoutent pas à modules.catalog un module du catalogue
 * qui porte un bloc activation. L'activation est toujours une ligne typée, soumise à l'analyste (décision 6).
 * Écrire app.json entier reste permis quand ces deux parties ne changent pas. avant : app.json avant l'opération.
 */
function refuserActivationGenerique(espace, fichier, avant) {
  if (fichier !== 'app.json') return;
  const apres = espace.fichiers.get('app.json');
  if (JSON.stringify(avant?.activations) !== JSON.stringify(apres?.activations)) {
    echec('les activations des capacités du noyau (activations d\'app.json) ne s\'écrivent pas par une opération générique : '
      + 'activerCapacite ou desactiverCapacite, une ligne que l\'analyste accepte', 'activation-reservee');
  }
  const noms = (app) => new Set((Array.isArray(app?.modules?.catalog) ? app.modules.catalog : []).map((c) => c?.name));
  const avantNoms = noms(avant);
  const ajoutes = [...noms(apres)].filter((n) => !avantNoms.has(n));
  if (!ajoutes.length) return;
  if (!espace.catalogue) {
    // Sans catalogue, rien ne dit si le module ajouté est une capacité : l'ajout passe par une ligne typée.
    echec(`sans catalogue, on ne sait pas si « ${ajoutes[0]} » est une capacité : un module ne s'ajoute pas à modules.catalog par une opération générique `
      + `(activerCapacite pour une capacité, ajouterDependance pour un module de contenu)`, 'activation-reservee');
  }
  const disponibles = lireCatalogueDisponible(espace.catalogue);
  const capacite = ajoutes.find((n) => Object.hasOwn(disponibles, n) && disponibles[n].activation);
  if (!capacite) return;
  const d = disponibles[capacite];
  const contrainte = contrainteProposee(d.version);
  echec(`« ${capacite} » est la capacité du catalogue « ${d.activation.label} » : elle s'active par activerCapacite `
    + `(capacité « ${capacite} »${contrainte ? `, version « ${contrainte} »` : ''}), pas en l'ajoutant à modules.catalog par une opération générique`, 'activation-reservee');
}

/** Applique une opération générique en place puis la garde des capacités sur app.json. */
/**
 * Une approbation de document (signoffs.json) n'est écrite que par l'analyste, depuis le studio, par approuverDocument
 * (décision 9) : les opérations génériques ne l'écrivent pas.
 */
function refuserApprobationGenerique(fichier) {
  if (fichier === FICHIER_SIGNOFFS) echec('signoffs.json (approbations des documents) ne s\'écrit que par approuverDocument, depuis le studio', 'approbation-reservee');
}

function avecGardeDesCapacites(espace, fichier, appliquer) {
  const avant = fichier === 'app.json' ? structuredClone(espace.fichiers.get('app.json')) : undefined;
  appliquer();
  refuserActivationGenerique(espace, fichier, avant);
}

// ---------------------------------------------------------------- paramètres applicatifs (docs/conception-parametres.md)

/** Nom d'un paramètre applicatif : camelCase (motif settingName du schéma). */
function verifierNomParametre(nom) {
  if (typeof nom !== 'string' || !/^[a-z][A-Za-z0-9]*$/.test(nom)) echec(`le nom du paramètre « ${nom} » doit être en camelCase, sans accent ni tiret (ex. seuilValidationDrh)`, 'parametres-invalides');
}

/** settings.json d'un module local (créé vide si `creer`), ou échec s'il n'en a pas. */
function parametresDuModule(espace, module, { creer = false } = {}) {
  const chemin = fichierModule(espace, module, 'settings.json');
  if (!espace.fichiers.has(chemin)) {
    if (!creer) echec(`le module « ${module} » ne déclare aucun paramètre applicatif (settings.json)`, 'parametre-inconnu');
    espace.fichiers.set(chemin, { $schema: SCHEMAS.settings, settings: {} });
  }
  const doc = espace.fichiers.get(chemin);
  doc.settings ??= {};
  return doc;
}

/** Définition d'un paramètre du module, ou échec. */
function parametreDe(espace, module, nom) {
  const def = parametresDuModule(espace, module).settings[nom];
  if (!def) echec(`le paramètre « ${nom} » n'existe pas dans le module « ${module} »`, 'parametre-inconnu');
  return def;
}

// ---------------------------------------------------------------- cloisonnement par structure (docs/conception-cloisonnement.md)

const CAPACITE_ORGANISATION = 'organization';

/**
 * Les opérations qui écrivent un cloisonnement, une portée ou une condition de rattachement échouent sans la
 * capacité « organization » (section 9), en nommant activerCapacite ; celles qui retirent (decloisonnerEntite,
 * portée ou condition retirée par null) passent, pour défaire les usages d'une capacité désactivée.
 */
function exigerOrganisation(espace, quoi) {
  if (capaciteActive(manifeste(espace), CAPACITE_ORGANISATION)) return;
  const label = CAPACITES_DU_NOYAU[CAPACITE_ORGANISATION]?.label ?? CAPACITE_ORGANISATION;
  echec(`${quoi} demande la capacité ${nommerCapacite(label, CAPACITE_ORGANISATION)}, qui n'est pas activée : `
    + `activez-la d'abord, dans la même proposition (activerCapacite, capacité « ${CAPACITE_ORGANISATION} »)`, 'capacite-non-activee');
}

/**
 * Écrit for ou scope dans un rôle, juste après son libellé et sa description (ordre de roles.json : label,
 * description, for, scope, puis le reste), pour que le fichier se lise comme ceux écrits à la main.
 */
function ecrireDansLeRole(doc, role, cle, valeur) {
  const r = doc.roles[role];
  const tete = ['label', 'description', 'for', 'scope'];
  const nouveau = {};
  for (const k of tete) {
    if (k === cle) nouveau[k] = valeur;
    else if (Object.hasOwn(r, k)) nouveau[k] = r[k];
  }
  for (const [k, v] of Object.entries(r)) if (!tete.includes(k)) nouveau[k] = v;
  doc.roles[role] = nouveau;
}

/** Portée d'un rôle (scope de roles.json) : structure, descendants, all, ou { level: CODE }. */
function verifierPortee(portee) {
  if (['structure', 'descendants', 'all'].includes(portee)) return;
  if (portee && typeof portee === 'object' && !Array.isArray(portee) && Object.keys(portee).length === 1
    && typeof portee.level === 'string' && /^[A-Z][A-Z0-9_]*$/.test(portee.level)) return;
  echec('la portée vaut « structure » (sa structure de rattachement), « descendants » (elle et ce qui en dépend), « all » (toutes) '
    + 'ou { "level": "<CODE>" } (le code d\'un niveau de l\'organisation, ex. SITE) ; null la retire', 'parametres-invalides');
}

// ---------------------------------------------------------------- liste fermée de l'édition directe (docs/conception-edition-directe.md, section 8)

const memeValeur = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Contrôle les changements d'une opération « modifier… » à liste fermée : un objet, dont chaque clé est permise ;
 * une clé réservée est refusée (propriete-reservee) avec le geste qui convient (reservees[cle]), une clé
 * inconnue aussi, en nommant les clés permises.
 */
function verifierChangements(changements, permises, quoi, reservees = {}) {
  verifierObjet(changements, 'changements', 'parametres-invalides');
  if (!Object.keys(changements).length) echec('changements est vide : précisez au moins une propriété à modifier', 'parametres-invalides');
  for (const cle of Object.keys(changements)) {
    if (permises.includes(cle)) continue;
    const geste = reservees[cle];
    echec(geste
      ? `« ${cle} » ne se modifie pas par cette opération : ${geste}`
      : `« ${cle} » n'est pas une propriété ${quoi} que l'on modifie ainsi (seules ${permises.join(', ')})`, 'propriete-reservee');
  }
}

/** Position d'un élément désigné par son rang : un entier positif ou nul (sinon parametres-invalides). */
function verifierPosition(position, quoi) {
  if (!Number.isInteger(position) || position < 0) echec(`la position ${quoi} est un entier à partir de 0`, 'parametres-invalides');
}

/**
 * Désignation gardée (décision 14) : un élément désigné par sa position porte aussi le contenu attendu à cette
 * position ; si l'élément n'y est plus, ou s'il a changé, l'opération est refusée (position-perimee) au lieu de
 * viser à côté.
 */
function exigerAttendu(present, attendu, quoi, comparer = memeValeur) {
  if (present === undefined || !comparer(present, attendu)) {
    echec(`${quoi} a changé depuis que vous l'avez lu${present === undefined ? ' (il n\'y a plus rien à cette position)' : ''} : relisez-le, puis recommencez`, 'position-perimee');
  }
}

/**
 * Composant attendu : même type et mêmes propriétés propres, ses enfants exceptés (un composant ajouté ou retiré
 * dans une carte ne périme pas la carte : il se garde lui-même). Un texte se compare tel quel.
 */
function formeDuComposant(n) {
  if (!estNoeud(n)) return n;
  const [type] = Object.keys(n);
  const { slots, ...p } = n[type];
  if (Array.isArray(p.content)) delete p.content;
  return { [type]: p };
}
const memeComposant = (present, attendu) => memeValeur(formeDuComposant(present), formeDuComposant(attendu));

/** Composant attendu, s'il est donné, au pointeur de l'écran (ou au parent : « le conteneur »). */
function gardeComposant(doc, pointeurComposant, attendu, quoi) {
  if (attendu === undefined) return;
  let present;
  try {
    present = lirePointeur(doc, segmentsSurs(pointeurComposant));
  } catch {
    present = undefined;
  }
  exigerAttendu(present, attendu, quoi, memeComposant);
}

/** Contrainte de domaine, contrôlée contre le schéma (domain.schema.json, $defs/constraint). */
/** Sortes de contraintes prédéfinies, dans les mots de la fiche d'entité (section 6 de conception-edition-directe.md). */
const SORTES_CONTRAINTE = {
  after: 'après', before: 'avant', greaterThan: 'supérieur à', lessThan: 'inférieur à', between: 'entre',
  requiredIf: 'obligatoire sous condition', unique: 'unique', expr: 'expression',
};
/** Précisions d'une contrainte, nommées comme les champs du formulaire. */
const PRECISIONS_CONTRAINTE = {
  field: 'le champ contrôlé', than: 'le champ de comparaison', value: 'la valeur de comparaison', min: 'la borne basse',
  max: 'la borne haute', fields: 'les champs dont la combinaison doit être unique', message: 'le message affiché quand elle n\'est pas respectée',
  when: 'la condition', expr: 'l\'expression', description: 'la description',
};
const enListeOu = (v) => (v.length <= 1 ? v.join('') : `${v.slice(0, -1).join(', ')} et ${v.at(-1)}`);

/**
 * Refus d'une contrainte mal formée, dans les mots de l'opération (section 9) : jamais le vocabulaire du schéma.
 * Rend { message, champ } (champ : la précision en cause, pour que la surface dise le message sous lui).
 */
function refusDeContrainte(contrainte, erreurs) {
  const sorte = SORTES_CONTRAINTE[contrainte.rule];
  if (!sorte) return { message: `précisez la sorte de contrainte : ${enListeOu(Object.values(SORTES_CONTRAINTE).map((x) => `« ${x} »`))}`, champ: 'rule' };
  const quelle = `la contrainte « ${sorte} »`;
  const manquants = [...new Set(erreurs.filter((e) => e.keyword === 'required' && !e.instancePath).map((e) => e.params.missingProperty))];
  const comparaison = ['after', 'before', 'greaterThan', 'lessThan'].includes(contrainte.rule);
  if (comparaison && contrainte.than === undefined && contrainte.value === undefined) {
    const autres = manquants.filter((m) => m !== 'than' && m !== 'value').map((m) => PRECISIONS_CONTRAINTE[m] ?? m);
    return { message: `${quelle} n'est pas complète : précisez ${enListeOu([...autres, 'la valeur ou le champ de comparaison'])}`, champ: autres.length ? manquants.find((m) => m !== 'than' && m !== 'value') : 'value' };
  }
  if (manquants.length) {
    return { message: `${quelle} n'est pas complète : précisez ${enListeOu(manquants.map((m) => PRECISIONS_CONTRAINTE[m] ?? 'une précision attendue'))}`, champ: manquants[0] };
  }
  if (comparaison && contrainte.than !== undefined && contrainte.value !== undefined) {
    return { message: `${quelle} se compare à une valeur ou à un champ, pas aux deux : retirez l'un des deux`, champ: 'value' };
  }
  const inconnue = erreurs.find((e) => e.keyword === 'unevaluatedProperties' || e.keyword === 'additionalProperties');
  if (inconnue) return { message: `${quelle} porte une précision qu'elle ne connaît pas : retirez-la`, champ: inconnue.params?.unevaluatedProperty ?? inconnue.params?.additionalProperty ?? null };
  const e = erreurs.find((x) => x.instancePath) ?? erreurs[0];
  const cle = e?.instancePath ? e.instancePath.slice(1).split('/')[0] : null;
  const precision = PRECISIONS_CONTRAINTE[cle];
  if (cle === 'fields' && e.keyword === 'minItems') return { message: `${quelle} porte sur au moins deux champs`, champ: cle };
  if (cle === 'fields' && e.keyword === 'uniqueItems') return { message: `${quelle} cite deux fois le même champ`, champ: cle };
  if (['field', 'than', 'fields'].includes(cle)) return { message: `${quelle} : ${precision} doit désigner un champ de l'entité par son nom`, champ: cle };
  if (['value', 'min', 'max'].includes(cle)) return { message: `${quelle} : ${precision} doit être un nombre, une date ou un texte`, champ: cle };
  if (cle === 'when' || cle === 'expr') return { message: `${quelle} : ${precision} n'est pas une condition lisible`, champ: cle };
  if (cle === 'message' || cle === 'description') return { message: `${quelle} : ${precision} doit être un texte`, champ: cle };
  return { message: `${quelle} n'est pas valide : revoyez ses précisions`, champ: cle };
}

function verifierContrainte(contrainte) {
  verifierObjet(contrainte, 'la contrainte', 'contrainte-invalide');
  const r = validerSchema(ajvPartage(), 'https://fabrique.local/schemas/domain/v1.json#/$defs/constraint', contrainte);
  if (!r.valide) {
    const { message, champ } = refusDeContrainte(contrainte, r.erreurs ?? []);
    throw new ErreurEdition(message, { code: 'contrainte-invalide', ...(champ ? { champ } : {}) });
  }
}

/** Énumération d'un module local, en forme longue (une forme courte est réécrite, chaque valeur prenant son code pour libellé). */
function enumerationLongue(espace, module, nom) {
  const d = domaine(espace, module);
  const def = d.enums?.[nom];
  if (!def) echec(`la liste « ${nom} » n'existe pas dans le module « ${module} »`, 'enumeration-inconnue');
  if (Array.isArray(def)) d.enums[nom] = { values: def.map((code) => ({ code, label: code })) };
  return d.enums[nom];
}

/** Rôles du module désignés par « module:rôle » : un rôle d'un module local doit exister ; un module du catalogue déclaré suffit. */
function verifierRoleDeModule(espace, reference) {
  const m = /^([a-z][a-z0-9]*(?:-[a-z0-9]+)*):([a-z][A-Za-z0-9-]*)$/.exec(reference ?? '');
  if (!m) echec(`« ${reference} » doit désigner un rôle de module par « module:rôle » (ex. reservations:gestionnaire)`, 'role-inconnu');
  const [, module, role] = m;
  if (espace.fichiers.has(`modules/${module}/module.json`)) {
    if (!espace.fichiers.get(`modules/${module}/roles.json`)?.roles?.[role]) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`, 'role-inconnu');
    return;
  }
  const app = espace.fichiers.get('app.json');
  if (!(app?.modules?.catalog ?? []).some((c) => c?.name === module)) echec(`« ${module} » n'est ni un module local ni un module du catalogue déclaré par le projet`, 'role-inconnu');
}

/** Besoin du projet (requirements.json), créé au besoin. */
function besoin(espace, { creer = false } = {}) {
  if (!espace.fichiers.has('requirements.json')) {
    if (!creer) echec('le projet ne décrit pas son besoin (requirements.json absent)', 'exigence-inconnue');
    espace.fichiers.set('requirements.json', { $schema: SCHEMAS.requirements, requirements: [] });
  }
  const doc = espace.fichiers.get('requirements.json');
  doc.requirements ??= [];
  return doc;
}

function exigenceDe(espace, id) {
  const doc = besoin(espace);
  const e = doc.requirements.find((x) => x?.id === id);
  if (!e) echec(`l'exigence « ${id} » n'existe pas (${doc.requirements.map((x) => x?.id).join(', ') || 'aucune'})`, 'exigence-inconnue');
  return e;
}

/** Numéro d'exigence ou d'hypothèse : motif du schéma, unique dans le fichier (exigences et hypothèses ensemble). */
function verifierNumeroLibre(espace, id) {
  if (typeof id !== 'string' || !/^[A-Z][A-Za-z0-9-]*$/.test(id)) echec(`le numéro « ${id} » commence par une majuscule (ex. E12, H4)`, 'parametres-invalides');
  const doc = espace.fichiers.get('requirements.json');
  const pris = [...(doc?.requirements ?? []), ...(doc?.assumptions ?? [])].some((x) => x?.id === id);
  if (pris) echec(`le numéro « ${id} » est déjà pris par une exigence ou une hypothèse`, 'identifiant-pris');
}

/**
 * Élément « module:chemin » cité par une exigence (realizedBy) : forme du schéma, puis existence dans un module
 * local (entités, attributs, relations, listes, règles, rôles, écrans, événements, fonctionnalités, abonnements,
 * API, paramètres) ; un module du catalogue déclaré par le projet est admis tel quel (le validateur le vérifie).
 */
function verifierElementCite(espace, reference) {
  if (typeof reference !== 'string' || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*:(entities|enums|rules|roles|screens|events|features|subscriptions|api|settings)\.[^.\s]+(\.[^.\s]+)*$/.test(reference)) {
    echec(`« ${reference} » doit désigner un élément par « module:sorte.nom » (ex. conges:entities.DemandeConge, conges:rules.soldeSuffisant)`, 'reference-inconnue');
  }
  const i = reference.indexOf(':');
  const module = reference.slice(0, i);
  const [categorie, nom, ...reste] = reference.slice(i + 1).split('.');
  if (!espace.fichiers.has(`modules/${module}/module.json`)) {
    if ((espace.fichiers.get('app.json')?.modules?.catalog ?? []).some((c) => c?.name === module)) return;
    echec(`le module « ${module} » n'est pas un module du projet`, 'reference-inconnue');
  }
  const desc = espace.fichiers.get(`modules/${module}/module.json`);
  const dansFonctionnalites = (motif, lire) => fichiersDesFonctionnalites(espace, module, motif).some(([, , doc]) => lire(doc));
  const existe = {
    entities: () => {
      const e = espace.fichiers.get(`modules/${module}/domain.json`)?.entities?.[nom];
      if (!e) return false;
      if (reste.length === 2 && reste[0] === 'attributes') return Object.hasOwn(e.attributes ?? {}, reste[1]);
      if (reste.length === 2 && reste[0] === 'relations') return Object.hasOwn(e.relations ?? {}, reste[1]);
      return true;
    },
    enums: () => Object.hasOwn(espace.fichiers.get(`modules/${module}/domain.json`)?.enums ?? {}, nom),
    rules: () => dansFonctionnalites(/^rules\.json$/, (doc) => Object.hasOwn(doc?.rules ?? {}, nom)),
    roles: () => Object.hasOwn(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {}, nom),
    screens: () => fichiersDesFonctionnalites(espace, module, /^screens\/[^/]+\.json$/).some(([f]) => f.endsWith(`/screens/${nom}.json`)),
    events: () => Object.hasOwn(espace.fichiers.get(`modules/${module}/events.json`)?.events ?? {}, nom),
    features: () => (desc.features ?? []).includes(nom),
    subscriptions: () => dansFonctionnalites(/^subscriptions\.json$/, (doc) => (doc?.subscriptions ?? []).some((x) => x?.id === nom)),
    api: () => dansFonctionnalites(/^feature\.json$/, (doc) => (doc?.api ?? []).some((x) => x?.id === nom)),
    settings: () => Object.hasOwn(espace.fichiers.get(`modules/${module}/settings.json`)?.settings ?? {}, nom),
  }[categorie];
  if (!existe()) echec(`« ${reference} » ne désigne aucun élément du module « ${module} »`, 'reference-inconnue');
}

/** Scénario « module:id » cité par une exigence (verifiedBy) : il doit exister dans un module local. */
function verifierScenarioCite(espace, reference) {
  const m = /^([a-z][a-z0-9]*(?:-[a-z0-9]+)*):([a-z][a-z0-9]*(?:-[a-z0-9]+)*)$/.exec(reference ?? '');
  if (!m) echec(`« ${reference} » doit désigner un scénario par « module:identifiant » (ex. conges:demande-nominale)`, 'reference-inconnue');
  if (!espace.fichiers.has(`modules/${m[1]}/module.json`)) echec(`le module « ${m[1]} » n'est pas un module local du projet`, 'reference-inconnue');
  const existe = fichiersDesFonctionnalites(espace, m[1], /^scenarios\.json$/).some(([, , doc]) => (doc?.scenarios ?? []).some((s) => s?.id === m[2]));
  if (!existe) echec(`le scénario « ${m[2]} » n'existe pas dans le module « ${m[1]} »`, 'reference-inconnue');
}

/** Lien d'une exigence : exactement un élément (realizedBy) ou un scénario (verifiedBy). */
function lienDExigence({ element, scenario }) {
  if ((element === undefined) === (scenario === undefined)) echec('précisez soit un élément (element, ex. conges:entities.DemandeConge), soit un scénario (scenario, ex. conges:demande-nominale)', 'parametres-invalides');
  return element !== undefined ? { cle: 'realizedBy', valeur: element } : { cle: 'verifiedBy', valeur: scenario };
}

/** Étape d'un circuit d'approbation désignée par sa position et son libellé attendu. */
function etapeDe(espace, { module, fonctionnalite, circuit, position, libelle }) {
  const [, w] = workflowDe(espace, module, fonctionnalite);
  const c = w.approvals?.[circuit];
  if (!c) echec(`le circuit d'approbation « ${circuit} » n'existe pas (${Object.keys(w.approvals ?? {}).join(', ') || 'aucun'})`, 'circuit-inconnu');
  verifierPosition(position, 'de l\'étape');
  if (typeof libelle !== 'string') echec('précisez le libellé attendu de l\'étape à cette position (libelle)', 'parametres-invalides');
  const etape = (c.steps ?? [])[position];
  exigerAttendu(etape?.label, libelle, `l'étape n° ${position + 1} du circuit « ${c.label ?? circuit} » (attendue : « ${libelle} »)`);
  return { w, c, etape };
}

// ---------------------------------------------------------------- documents, ressources, jetons, approbation
// (docs/conception-documents.md, section 11 et étape 7 de la section 12)

const CAPACITE_DOCUMENTS = 'documents';

/** Les opérations qui écrivent un document, une autorisation, une production ou un spécimen demandent « documents ». */
function exigerDocuments(espace, quoi) {
  if (capaciteActive(manifeste(espace), CAPACITE_DOCUMENTS)) return;
  const label = CAPACITES_DU_NOYAU[CAPACITE_DOCUMENTS]?.label ?? CAPACITE_DOCUMENTS;
  echec(`${quoi} demande la capacité ${nommerCapacite(label, CAPACITE_DOCUMENTS)}, qui n'est pas activée : `
    + `activez-la d'abord, dans la même proposition (activerCapacite, capacité « ${CAPACITE_DOCUMENTS} »)`, 'capacite-non-activee');
}

const CAPACITE_SEQUENCES = 'sequences';
/** Refus d'une opération de numérotation sans la capacité « sequences » (désactivée par activations). */
function exigerSequences(espace, quoi) {
  if (capaciteActive(manifeste(espace), CAPACITE_SEQUENCES)) return;
  const label = CAPACITES_DU_NOYAU[CAPACITE_SEQUENCES]?.label ?? CAPACITE_SEQUENCES;
  echec(`${quoi} demande la capacité ${nommerCapacite(label, CAPACITE_SEQUENCES)}, qui n'est pas activée : `
    + `activez-la d'abord, dans la même proposition (activerCapacite, capacité « ${CAPACITE_SEQUENCES} »)`, 'capacite-non-activee');
}

/** Actions assign des workflows du module qui citent Entité.attribut : [« fonctionnalité / transition »]. */
function attributionsDe(espace, module, nomEntite, attribut) {
  return fichiersDesFonctionnalites(espace, module, /\.json$/)
    .filter(([, , doc]) => doc?.type === 'workflow' && doc.entity === nomEntite)
    .flatMap(([, fonctionnalite, doc]) => (doc.transitions ?? []).filter((t) => (t.onComplete ?? []).some((a) => a?.assign === attribut)).map((t) => `${fonctionnalite} / ${t.id}`));
}

const SCHEMA_DOCUMENTS = 'https://fabrique.local/schemas/documents/v1.json';
const SCHEMA_SIGNOFFS = 'https://fabrique.local/schemas/signoffs/v1.json';
const FICHIER_SIGNOFFS = 'signoffs.json';

/** documents.json d'un module (créé à la demande) : [chemin, document]. */
function documentsDuModule(espace, module, { creer = false } = {}) {
  const chemin = fichierModule(espace, module, 'documents.json');
  if (!espace.fichiers.has(chemin)) {
    if (!creer) echec(`le module « ${module} » ne déclare aucun document (documents.json)`, 'document-inconnu');
    espace.fichiers.set(chemin, { $schema: SCHEMA_DOCUMENTS, documents: {} });
  }
  return [chemin, espace.fichiers.get(chemin)];
}

function documentDe(espace, module, nom) {
  const [chemin, doc] = documentsDuModule(espace, module);
  const d = doc.documents?.[nom];
  if (!d) echec(`le document « ${nom} » n'existe pas dans le module « ${module} » (${Object.keys(doc.documents ?? {}).join(', ') || 'aucun'})`, 'document-inconnu');
  return { chemin, doc, d };
}

/** Gabarit cité par un document : « templates/<nom>.pdf », ressource du module déjà posée (deposerGabarit). */
function verifierGabarit(espace, module, gabarit) {
  if (typeof gabarit !== 'string' || !/^templates\/[^/\\:]+\.[pP][dD][fF]$/.test(gabarit)) {
    echec('le gabarit se cite par « templates/<nom>.pdf », ressource du module (ex. templates/bon-de-sortie.pdf)', 'parametres-invalides');
  }
  if (!(espace.ressources ?? new Map()).has(`modules/${module}/${gabarit}`)) {
    echec(`le gabarit « ${gabarit} » n'est pas dans le module « ${module} » : déposez-le d'abord (deposerGabarit)`, 'gabarit-introuvable');
  }
}

/** Registre des spécimens « Entité.attribut » : un attribut image renderOnly du module. */
function verifierRegistre(espace, module, specimens) {
  if (typeof specimens !== 'string' || !/^[A-Z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]*$/.test(specimens)) {
    echec('le registre des spécimens se cite par « Entité.attribut » (ex. Specimen.image)', 'parametres-invalides');
  }
  const [nomEntite, attribut] = specimens.split('.');
  const a = entite(espace, module, nomEntite).attributes?.[attribut];
  if (!a) echec(`« ${nomEntite} » n'a pas d'attribut « ${attribut} »`, 'membre-inconnu');
  if (!a.renderOnly) echec(`« ${specimens} » n'est pas réservé au rendu : réservez-le d'abord (reserverAuRendu)`, 'attribut-incompatible');
}

/** Source d'un champ de document : une forme de la liste fermée (documents.schema.json, $defs/source). */
function verifierSource(source) {
  verifierObjet(source, 'la source', 'parametres-invalides');
  const cles = Object.keys(source).sort().join(',');
  const forme = {
    value: () => typeof source.value === 'string' && /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)*$/.test(source.value),
    'options,value': () => typeof source.value === 'string' && source.options && typeof source.options === 'object' && !Array.isArray(source.options)
      && Object.keys(source.options).length > 0 && Object.values(source.options).every((x) => typeof x === 'string' && x),
    'show,step': () => typeof source.step === 'string' && /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(source.step) && ['by', 'at', 'outcome', 'signature'].includes(source.show),
    'show,transition': () => typeof source.transition === 'string' && ['by', 'at', 'signature'].includes(source.show),
    status: () => source.status === true,
    verification: () => source.verification === true,
  }[cles];
  if (!forme || !forme()) {
    echec('la source d\'un champ est { value: "chemin" } (et options), { step: "circuit.etape", show: by|at|outcome|signature }, '
      + '{ transition: "id", show: by|at|signature }, { status: true } ou { verification: true }', 'parametres-invalides');
  }
}

function verifierNomDeChamp(champ) {
  if (typeof champ !== 'string' || !champ || champ.length > 200) echec('le nom d\'un champ du gabarit est un texte non vide (tel que l\'inventaire le lit)', 'parametres-invalides');
}

/** Dossier du projet (où vivent les dépôts, .defar/depots/) : l'espace peut être la copie de travail du brouillon. */
function dossierDuProjet(espace) {
  if (espace.dossierProjet) return espace.dossierProjet;
  if (typeof espace.dossier !== 'string') echec('l\'espace n\'a pas de dossier : un dépôt ne peut pas y être mis en place', 'depot-introuvable');
  const m = /^(.*?)[\\/]\.defar[\\/]brouillon([\\/]|$)/.exec(espace.dossier);
  return m ? m[1] : espace.dossier;
}

/** Met un dépôt en place (placerDepot) ; un refus du dépôt devient un refus de l'opération, même code. */
function mettreEnPlace(espace, { depot, sorte, nom, module = null }) {
  if (typeof depot !== 'string' || !/^[0-9a-f]{64}$/.test(depot)) echec('le dépôt se cite par son empreinte (depot), rendue par le dépôt du fichier', 'parametres-invalides');
  if (typeof nom !== 'string' || !nom) echec('précisez le nom du fichier (nom)', 'parametres-invalides');
  if (SORTES_RESSOURCES_PAR_MODULE.has(sorte)) fichierModule(espace, module, 'module.json');
  const chemin = cheminDeLaSorte(sorte, nom, module);
  if (!chemin) echec(`emplacement non admis pour un ${sorte} : « ${nom} » (nom de fichier visible, sans dossier)`, 'emplacement-non-admis');
  try {
    placerDepot(espace, { depot, chemin, dossierProjet: dossierDuProjet(espace) });
  } catch (e) {
    if (e instanceof ErreurDepot) echec(e.message, e.code);
    throw e;
  }
  return chemin;
}
const SORTES_RESSOURCES_PAR_MODULE = new Set(['gabarit', 'fichier-d-essai', 'fichier-d-import']);

/** Lieux qui citent une ressource : le système de design, un document (gabarit), une ligne de jeu de données. */
function citationsDeRessource(espace, chemin) {
  const lieux = [];
  const ds = espace.fichiers.get('app.json')?.designSystem ?? {};
  if (ds.logo === chemin) lieux.push('le système de design (logo)');
  if (ds.font === chemin) lieux.push('le système de design (police)');
  const cite = (valeur, rel) => {
    if (Array.isArray(valeur)) return valeur.some((v) => cite(v, rel));
    if (!valeur || typeof valeur !== 'object') return false;
    if (typeof valeur.resource === 'string' && valeur.resource === rel) return true;
    return Object.values(valeur).some((v) => cite(v, rel));
  };
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/(documents\.json|data\/[^/]+\.json)$/.exec(f);
    if (m && m[2] === 'documents.json') {
      for (const [nom, d] of Object.entries(doc.documents ?? {})) if (`modules/${m[1]}/${d.template}` === chemin) lieux.push(`le document « ${nom} »`);
    } else if (m && cite(doc.rows, chemin.slice(`modules/${m[1]}/`.length))) lieux.push(`le jeu de données ${f}`);
  }
  if (cite(espace.fichiers.get('trial.json')?.data, chemin)) lieux.push('le jeu d\'essai (trial.json)');
  return lieux;
}

/** Couleur d'un jeton : #RRGGBB. */
const COULEUR = /^#[0-9A-Fa-f]{6}$/;

/** Lieux qui citent un document (hors sa définition) : production, scénarios, besoin. */
function usagesDuDocument(espace, module, nom) {
  const lieux = [];
  const qualifie = `${module}:${nom}`;
  for (const [f, doc] of espace.fichiers) {
    if (!f.startsWith(`modules/${module}/`) && !f.startsWith('modules/') && f !== 'requirements.json') continue;
    const mod = /^modules\/([^/]+)\//.exec(f)?.[1];
    const vise = (v) => typeof v === 'string' && (v === qualifie || (mod === module && v === nom));
    if (doc?.type === 'workflow') {
      for (const t of doc.transitions ?? []) for (const a of t.onComplete ?? []) if (vise(a?.produce?.document)) lieux.push(`la transition « ${t.id} » (production à la clôture)`);
    }
    if (/\/scenarios\.json$/.test(f)) {
      for (const sc of doc.scenarios ?? []) if ((sc.steps ?? []).some((e) => vise(e?.expect?.document?.name))) lieux.push(`le scénario « ${sc.id} »`);
    }
  }
  const besoin = espace.fichiers.get('requirements.json');
  for (const x of [...(besoin?.requirements ?? []), ...(besoin?.assumptions ?? [])]) {
    if ((x.realizedBy ?? []).includes(`${module}:documents.${nom}`)) lieux.push(`l'exigence ${x.id}`);
  }
  return lieux;
}

/** Étape de circuit désignée par sa position et son libellé (désignation gardée), dans un workflow de fonctionnalité. */
function etapeNommable(espace, { module, fonctionnalite, circuit, position, libelle }) {
  return etapeDe(espace, { module, fonctionnalite, circuit, position, libelle });
}

// ---------------------------------------------------------------- reprise de données (docs/conception-reprise.md, section 13)

const CAPACITE_IMPORT = 'import';
const SCHEMA_IMPORTS = 'https://fabrique.local/schemas/imports/v1.json';
const A_UN = new Set(['manyToOne', 'oneToOne']);
const NOM_DE_REPRISE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
/** Options de lecture d'une colonne posées par lierColonne (values a son opération, definirCorrespondanceDeValeurs). */
const FORMATS_DE_COLONNE = ['dateFormat', 'decimal', 'thousands', 'true', 'false', 'split'];

/** Les opérations qui écrivent une reprise, une autorisation ou un fichier d'import demandent « import » ; les retraits passent sans. */
function exigerImport(espace, quoi) {
  if (capaciteActive(manifeste(espace), CAPACITE_IMPORT)) return;
  const label = CAPACITES_DU_NOYAU[CAPACITE_IMPORT]?.label ?? CAPACITE_IMPORT;
  echec(`${quoi} demande la capacité ${nommerCapacite(label, CAPACITE_IMPORT)}, qui n'est pas activée : `
    + `activez-la d'abord, dans la même proposition (activerCapacite, capacité « ${CAPACITE_IMPORT} »)`, 'capacite-non-activee');
}

/** imports.json d'un module (créé à la demande) : [chemin, document]. */
function importsDuModule(espace, module, { creer = false } = {}) {
  const chemin = fichierModule(espace, module, 'imports.json');
  if (!espace.fichiers.has(chemin)) {
    if (!creer) echec(`le module « ${module} » ne déclare aucune reprise (imports.json)`, 'reprise-inconnue');
    espace.fichiers.set(chemin, { $schema: SCHEMA_IMPORTS, imports: {} });
  }
  return [chemin, espace.fichiers.get(chemin)];
}

function repriseDe(espace, module, nom) {
  const [chemin, doc] = importsDuModule(espace, module);
  const r = doc.imports?.[nom];
  if (!r) echec(`la reprise « ${nom} » n'existe pas dans le module « ${module} » (${Object.keys(doc.imports ?? {}).join(', ') || 'aucune'})`, 'reprise-inconnue');
  return { chemin, doc, r };
}

/** Fragment d'imports.schema.json ($defs/source, $defs/column…) : refus parametres-invalides avec le premier message. */
function verifierFragment(def, valeur, quoi) {
  const res = validerSchema(ajvPartage(), `${SCHEMA_IMPORTS}#/$defs/${def}`, valeur);
  if (!res.valide) echec(`${quoi} : ${res.erreurs[0]?.message ?? 'forme invalide'}`, 'parametres-invalides');
}

function verifierEntete(entete, quoi = 'la colonne') {
  if (typeof entete !== 'string' || !entete || entete.length > 200) echec(`${quoi} se désigne par le texte de son en-tête, tel que le fichier l'écrit (non vide, 200 caractères au plus)`, 'parametres-invalides');
}

/**
 * Entité visée par une reprise, vue du module `module` : une entité du module, ou « dépendance:Entité » d'une dépendance
 * déclarée qui l'exporte en write (lue dans le catalogue). Rend { nom, entite, moduleEntite, locale, lire }.
 */
function entiteDeReprise(espace, module, ref) {
  if (typeof ref !== 'string' || !/^([a-z][a-z0-9-]*:)?[A-Z][A-Za-z0-9]*$/.test(ref)) echec('l\'entité se cite par son nom (« Demande ») ou, pour une dépendance, par « module:Entité »', 'parametres-invalides');
  const lire = lecteurAvecCatalogue(espace);
  const [prefixe, nom] = ref.includes(':') ? ref.split(':') : [module, ref];
  if (prefixe === module) return { nom, entite: entite(espace, module, nom), moduleEntite: module, locale: true, lire };
  const desc = espace.fichiers.get(fichierModule(espace, module, 'module.json'));
  if (!(desc.dependsOn ?? []).some((d) => d?.module === prefixe)) echec(`le module « ${module} » ne déclare pas de dépendance vers « ${prefixe} » : ajoutez-la d'abord (ajouterDependance)`, 'entite-inconnue');
  const fournisseur = lire(`modules/${prefixe}/module.json`);
  const e = lire(`modules/${prefixe}/domain.json`)?.entities?.[nom];
  if (!fournisseur || !e) echec(`l'entité « ${ref} » n'est pas lisible dans le module « ${prefixe} »`, 'entite-inconnue');
  const niveau = fournisseur.exports?.entities?.[nom];
  if (!niveau) echec(`le module « ${prefixe} » n'exporte pas l'entité « ${nom} »`, 'entite-inconnue');
  if (niveau !== 'write') echec(`« ${ref} » est exportée en lecture seule par « ${prefixe} » (« ${niveau} ») : une reprise ne s'applique qu'à une entité que son module exporte en write`, 'entite-en-lecture');
  return { nom, entite: e, moduleEntite: prefixe, locale: false, lire };
}

/** Membres d'état de l'entité : Map membre → { codes, attente } (états du cycle, états de départ d'une transition à approbation). */
function etatsDeLEntite(visee) {
  const etats = new Map();
  const { lire, moduleEntite, nom } = visee;
  const desc = lire(`modules/${moduleEntite}/module.json`);
  const enums = lire(`modules/${moduleEntite}/domain.json`)?.enums ?? {};
  for (const f of desc?.features ?? []) {
    const w = lire(`modules/${moduleEntite}/features/${f}/workflow.json`);
    if (w?.type !== 'workflow' || typeof w.stateField !== 'string') continue;
    const [mod, n] = String(w.entity).includes(':') ? w.entity.split(':') : [moduleEntite, w.entity];
    if (mod !== moduleEntite || n !== nom) continue;
    const def = enums[visee.entite.attributes?.[w.stateField]?.enum];
    const codes = def ? codesEnum(def) : [];
    const d = etats.get(w.stateField) ?? { codes: new Set(), attente: new Set() };
    for (const c of codes) d.codes.add(c);
    for (const t of w.transitions ?? []) if (t?.approval) for (const x of [t.from].flat()) if (typeof x === 'string') d.attente.add(x);
    etats.set(w.stateField, d);
  }
  return etats;
}

/** Codes d'une énumération citée par un attribut (« Nom » du module de l'entité, ou « module:Nom »). */
function codesDeLEnumeration(visee, ref) {
  if (typeof ref !== 'string') return [];
  const [mod, n] = ref.includes(':') ? ref.split(':') : [visee.moduleEntite, ref];
  const def = visee.lire(`modules/${mod}/domain.json`)?.enums?.[n];
  return def ? codesEnum(def) : [];
}

/**
 * Nature d'un membre pour la reprise : { type } (text, integer, enum, state, relation, relations…) ou un refus codé
 * (membre-inconnu, membre-non-reprenable), comme typeDeLecture du validateur.
 */
function membreReprenable(visee, membre, etats = etatsDeLEntite(visee)) {
  if (typeof membre !== 'string' || !membre) echec('précisez le membre (attribut ou relation de l\'entité)', 'parametres-invalides');
  const a = visee.entite.attributes?.[membre];
  const r = visee.entite.relations?.[membre];
  if (!a && !r) echec(`« ${visee.nom} » n'a pas d'attribut ni de relation « ${membre} »`, 'membre-inconnu');
  if (a) {
    if (a.computed) echec(`« ${membre} » est un attribut calculé : il ne se reprend pas`, 'membre-non-reprenable');
    if (a.type === 'file' || a.type === 'image') echec(`« ${membre} » est un attribut de type ${a.type === 'file' ? 'fichier' : 'image'} : les pièces jointes de l'ancien outil ne se reprennent pas`, 'membre-non-reprenable');
    if (a.type === 'reference') return { type: 'relation' };
    if (etats.has(membre)) return { type: 'state', codes: [...etats.get(membre).codes] };
    if (a.type === 'enum') return { type: 'enum', codes: codesDeLEnumeration(visee, a.enum) };
    return { type: a.type };
  }
  if (r.composition) echec(`« ${membre} » est une composition : ses lignes se reprennent d'une seconde feuille (lierLignesDeComposition)`, 'membre-non-reprenable');
  return { type: A_UN.has(r.kind) ? 'relation' : 'relations', relation: r };
}

/** Comment un membre est repris : 'colonne' (et son en-tête), 'constante', ou null. */
function reprisPar(r, membre) {
  const entete = Object.keys(r.columns ?? {}).find((h) => r.columns[h]?.member === membre);
  if (entete !== undefined) return { ou: 'colonne', entete };
  if (Object.hasOwn(r.constants ?? {}, membre)) return { ou: 'constante' };
  return null;
}

/** Lieux d'une reprise qui citent un membre, hors de sa colonne ou de sa valeur fixe. */
function citationsDuMembre(r, membre) {
  const lieux = [];
  if ((r.match ?? []).includes(membre)) lieux.push('l\'identité des lignes (match)');
  if (Object.hasOwn(r.states ?? {}, membre)) lieux.push('les états admis (states)');
  if (r.openCircuits?.author === membre) lieux.push('l\'auteur des circuits ouverts');
  if ((r.exempt?.notInPast ?? []).includes(membre)) lieux.push('les exemptions (notInPast)');
  return lieux;
}

/** Problème d'une valeur fixe pour un membre de nature `t`, ou null (problemeDeConstante du validateur). */
function problemeDeValeurFixe(t, valeur) {
  if (t.type === 'enum' || t.type === 'state') return t.codes.includes(valeur) ? null : `« ${valeur} » n'est pas une valeur admise (${t.codes.join(', ')})`;
  if (t.type === 'boolean') return typeof valeur === 'boolean' ? null : 'un booléen est attendu';
  if (t.type === 'integer') return Number.isSafeInteger(valeur) ? null : 'un nombre entier est attendu';
  if (t.type === 'decimal' || t.type === 'amount') return typeof valeur === 'number' ? null : 'un nombre est attendu';
  if (t.type === 'relations') return 'une relation vers plusieurs ne se fixe pas en constante';
  if (t.type === 'relation') return typeof valeur === 'string' || typeof valeur === 'number' ? null : 'la clé de la cible est attendue';
  return typeof valeur === 'string' ? null : 'un texte est attendu';
}

/** Options de lecture d'une colonne (formats de lierColonne) : forme du schéma, liste fermée, options sans objet. */
function verifierFormatsDeColonne(t, formats, separateurCsv) {
  if (formats === undefined) return {};
  verifierObjet(formats, 'formats', 'parametres-invalides');
  for (const cle of Object.keys(formats)) {
    if (cle === 'values') echec('la table des valeurs se déclare par definirCorrespondanceDeValeurs', 'propriete-reservee');
    if (cle === 'member') echec('le membre se donne par le paramètre membre', 'propriete-reservee');
    if (!FORMATS_DE_COLONNE.includes(cle)) echec(`« ${cle} » n'est pas une option de lecture (seules ${FORMATS_DE_COLONNE.join(', ')})`, 'parametres-invalides');
  }
  verifierFragment('column', { member: 'x', ...formats }, 'formats');
  const sansObjet = [];
  if (formats.dateFormat !== undefined && !['date', 'datetime', 'relation', 'relations'].includes(t.type)) sansObjet.push('dateFormat ne vaut que pour une date, une date-heure ou une clé date');
  if ((formats.decimal !== undefined || formats.thousands !== undefined) && !['integer', 'decimal', 'amount', 'relation', 'relations'].includes(t.type)) sansObjet.push('les séparateurs de nombre ne valent que pour un nombre');
  if ((formats.true !== undefined || formats.false !== undefined) && t.type !== 'boolean') sansObjet.push('true et false ne valent que pour un booléen');
  if (formats.split !== undefined && t.type !== 'relations') sansObjet.push('split ne vaut que pour une relation vers plusieurs');
  const type = ['relation', 'relations'].includes(t.type) ? 'text' : ['enum', 'state'].includes(t.type) ? 'text' : t.type;
  const problemes = [...sansObjet, ...problemesDeFormats({ type: TYPES_CONVERTIBLES.includes(type) ? type : 'text', ...formats }, separateurCsv)];
  if (problemes.length) echec(`formats de lecture : ${problemes.join(' ; ')}`, 'format-invalide');
  return structuredClone(formats);
}

/** Rôle de module qui peut lancer une reprise : sans for, de portée all, sans filtre sur l'entité visée. Raisons du refus. */
function restrictionsDuRole(role, visee) {
  const raisons = [];
  if (role.for) raisons.push('il est réservé à une structure (for)');
  if (role.scope !== undefined && role.scope !== 'all') raisons.push(`sa portée n'est pas all (${typeof role.scope === 'string' ? role.scope : 'level'})`);
  const droits = visee?.locale ? role.entities?.[visee.nom] : null;
  if (droits && typeof droits === 'object' && droits.filter) raisons.push(`il porte un filtre sur « ${visee.nom} »`);
  return raisons;
}

/** Lieux qui citent une reprise (hors de sa définition et de la rubrique imports des rôles) : étapes de scénario, besoin. */
function usagesDeLaReprise(espace, module, nom) {
  const lieux = [];
  const qualifie = `${module}:${nom}`;
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/[^/]+\/scenarios\.json$/.exec(f);
    if (!m) continue;
    const vise = (v) => typeof v === 'string' && (v === qualifie || (m[1] === module && v === nom));
    for (const sc of doc.scenarios ?? []) if ((sc.steps ?? []).some((e) => vise(e?.import))) lieux.push(`le scénario « ${sc.id} »`);
  }
  const besoin = espace.fichiers.get('requirements.json');
  for (const x of [...(besoin?.requirements ?? []), ...(besoin?.assumptions ?? [])]) {
    if ((x.realizedBy ?? []).includes(`${module}:imports.${nom}`)) lieux.push(`l'exigence ${x.id}`);
  }
  return lieux;
}

/** Règles validation de l'entité, déclarées dans les rules.json du module. */
function reglesDeValidation(espace, module, nomEntite) {
  return fichiersDesFonctionnalites(espace, module, /^rules\.json$/)
    .flatMap(([, , doc]) => Object.entries(doc.rules ?? {}))
    .filter(([, def]) => def?.usage === 'validation' && def.entity === nomEntite).map(([n]) => n);
}

/** Retire une valeur d'une liste d'exempt ; nettoie les listes vides et exempt vide. */
function retirerDeLExemption(r, cle, valeur) {
  r.exempt[cle] = r.exempt[cle].filter((x) => x !== valeur);
  if (!r.exempt[cle].length) delete r.exempt[cle];
  if (!Object.keys(r.exempt).length) delete r.exempt;
}

/** Entité des lignes d'une composition (sa cible, dans le module de l'entité visée), lue comme l'entité visée. */
function cibleDeLaComposition(visee, rel) {
  const [mod, nom] = String(rel.target).includes(':') ? rel.target.split(':') : [visee.moduleEntite, rel.target];
  const e = visee.lire(`modules/${mod}/domain.json`)?.entities?.[nom];
  if (!e) echec(`la cible « ${rel.target} » de la composition n'est pas lisible`, 'entite-inconnue');
  return { nom, entite: e, moduleEntite: mod, locale: visee.locale, lire: visee.lire };
}

/**
 * Choix des surfaces de saisie d'une reprise (fiche du studio, src/studio/fiche-reprise.js), sans refus : l'entité
 * visée vue du module, ses membres avec leur nature pour la reprise (ou la raison qui les écarte), ses membres d'état
 * (codes et états d'attente), ses compositions et ses règles validation. Rend null si l'entité ne se lit pas.
 */
export function choixDeLaReprise(espace, module, ref) {
  let visee;
  try { visee = entiteDeReprise(espace, module, ref); } catch (e) { if (e instanceof ErreurEdition) return null; throw e; }
  const etats = etatsDeLEntite(visee);
  const membres = [];
  for (const [nom, d] of [...Object.entries(visee.entite.attributes ?? {}), ...Object.entries(visee.entite.relations ?? {})]) {
    const label = typeof d?.label === 'string' ? d.label : null;
    try {
      const t = membreReprenable(visee, nom, etats);
      membres.push({ nom, label, type: t.type, ...(t.codes ? { codes: t.codes } : {}) });
    } catch (e) {
      if (!(e instanceof ErreurEdition)) throw e;
      membres.push({ nom, label, reprenable: false, raison: e.message });
    }
  }
  const compositions = Object.entries(visee.entite.relations ?? {}).filter(([, r]) => r?.composition).map(([nom, r]) => {
    let membresDesLignes = [];
    try {
      const cible = cibleDeLaComposition(visee, r);
      const etatsCible = etatsDeLEntite(cible);
      membresDesLignes = [...Object.keys(cible.entite.attributes ?? {}), ...Object.keys(cible.entite.relations ?? {})].flatMap((m) => {
        try { const t = membreReprenable(cible, m, etatsCible); return [{ nom: m, type: t.type }]; } catch (e) { if (e instanceof ErreurEdition) return []; throw e; }
      });
    } catch (e) { if (!(e instanceof ErreurEdition)) throw e; }
    return { nom, cible: r.target, membres: membresDesLignes };
  });
  return {
    entite: { nom: visee.nom, module: visee.moduleEntite, locale: visee.locale },
    membres,
    etats: [...etats].map(([m, d]) => ({ membre: m, codes: [...d.codes], attente: [...d.attente] })),
    compositions,
    regles: visee.locale ? reglesDeValidation(espace, module, visee.nom) : [],
    formats: [...FORMATS_DE_COLONNE],
  };
}

const OPERATIONS = {
  ajouterEntite(espace, { module, entite: nom, definition }) {
    const d = domaine(espace, module);
    if (d.entities[nom]) echec(`l'entité « ${nom} » existe déjà dans le module « ${module} »`);
    d.entities[nom] = structuredClone(definition);
  },
  supprimerEntite(espace, { module, entite: nom }) {
    entite(espace, module, nom);
    delete domaine(espace, module).entities[nom];
  },
  ajouterAttribut(espace, { module, entite: nomEntite, attribut, definition }) {
    const e = entite(espace, module, nomEntite);
    if (estMembre(e, attribut)) echec(`« ${nomEntite} » a déjà un attribut ou une relation « ${attribut} »`);
    (e.attributes ??= {})[attribut] = structuredClone(definition);
  },
  modifierAttribut(espace, { module, entite: nomEntite, attribut, changements }) {
    const e = entite(espace, module, nomEntite);
    if (!e.attributes?.[attribut]) echec(`« ${nomEntite} » n'a pas d'attribut « ${attribut} »`);
    fusionner(e.attributes[attribut], changements);
  },
  supprimerAttribut(espace, { module, entite: nomEntite, attribut }) {
    const e = entite(espace, module, nomEntite);
    if (!e.attributes?.[attribut]) echec(`« ${nomEntite} » n'a pas d'attribut « ${attribut} »`);
    delete e.attributes[attribut];
  },
  ajouterRelation(espace, { module, entite: nomEntite, relation, definition }) {
    const e = entite(espace, module, nomEntite);
    if (estMembre(e, relation)) echec(`« ${nomEntite} » a déjà un attribut ou une relation « ${relation} »`);
    (e.relations ??= {})[relation] = structuredClone(definition);
  },
  supprimerRelation(espace, { module, entite: nomEntite, relation }) {
    const e = entite(espace, module, nomEntite);
    if (!e.relations?.[relation]) echec(`« ${nomEntite} » n'a pas de relation « ${relation} »`);
    delete e.relations[relation];
  },
  ajouterEnumeration(espace, { module, enumeration, label, valeurs }) {
    const d = domaine(espace, module);
    if (d.enums?.[enumeration]) echec(`l'énumération « ${enumeration} » existe déjà dans le module « ${module} »`);
    if (!Array.isArray(valeurs) || !valeurs.length) echec(`l'énumération « ${enumeration} » doit avoir au moins une valeur`);
    const codes = valeurs.map((v) => v.code);
    if (new Set(codes).size !== codes.length) echec(`l'énumération « ${enumeration} » a deux fois la même valeur`);
    (d.enums ??= {})[enumeration] = { ...(label ? { label } : {}), values: valeurs.map((v) => ({ code: v.code, label: v.label ?? v.code })) };
  },
  ajouterValeurEnumeration(espace, { module, enumeration, code, label }) {
    const def = domaine(espace, module).enums?.[enumeration];
    if (!def) echec(`l'énumération « ${enumeration} » n'existe pas dans le module « ${module} »`);
    const codes = Array.isArray(def) ? def : def.values.map((v) => v.code);
    if (codes.includes(code)) echec(`l'énumération « ${enumeration} » a déjà la valeur « ${code} »`);
    if (Array.isArray(def)) def.push(code);
    else def.values.push({ code, label: label ?? code });
  },
  accorderFonctionnalite(espace, { module, role, fonctionnalite }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`);
    const fonctionnalites = espace.fichiers.get(`modules/${module}/module.json`).features ?? [];
    if (!fonctionnalites.includes(fonctionnalite)) echec(`la fonctionnalité « ${fonctionnalite} » n'existe pas dans le module « ${module} »`);
    r.features ??= [];
    if (!r.features.includes(fonctionnalite)) r.features.push(fonctionnalite);
  },
  retirerFonctionnalite(espace, { module, role, fonctionnalite }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`);
    if (!(r.features ?? []).includes(fonctionnalite)) echec(`le rôle « ${role} » n'a pas accès à « ${fonctionnalite} »`);
    r.features = r.features.filter((f) => f !== fonctionnalite);
  },
  renommer(espace, cible) {
    const { genre, module, ancien, nouveau } = cible;
    if (ancien === nouveau) echec('le nouveau nom est identique à l\'ancien');
    fichierModule(espace, module, 'module.json');
    if (genre === 'entite') {
      const d = domaine(espace, module);
      if (!d.entities[ancien]) echec(`l'entité « ${ancien} » n'existe pas dans le module « ${module} »`);
      if (d.entities[nouveau]) echec(`l'entité « ${nouveau} » existe déjà dans le module « ${module} »`);
    } else if (genre === 'membre') {
      const e = entite(espace, module, cible.entite);
      if (!estMembre(e, ancien)) echec(`« ${cible.entite} » n'a pas d'attribut ni de relation « ${ancien} »`);
      if (estMembre(e, nouveau)) echec(`« ${cible.entite} » a déjà un attribut ou une relation « ${nouveau} »`);
    } else if (genre === 'role') {
      const r = roles(espace, module).roles;
      if (!r[ancien]) echec(`le rôle « ${ancien} » n'existe pas dans le module « ${module} »`);
      if (r[nouveau]) echec(`le rôle « ${nouveau} » existe déjà dans le module « ${module} »`);
    } else if (genre === 'regle') {
      const noms = [...espace.fichiers].filter(([f]) => f.startsWith(`modules/${module}/features/`) && f.endsWith('/rules.json'))
        .flatMap(([, doc]) => Object.keys(doc.rules ?? {}));
      if (!noms.includes(ancien)) echec(`la règle « ${ancien} » n'existe pas dans le module « ${module} »`);
      if (noms.includes(nouveau)) echec(`la règle « ${nouveau} » existe déjà dans le module « ${module} »`);
    } else if (genre === 'parametre') {
      // Paramètre applicatif : définition, droits write, export, lectures { setting }, scénarios et besoin
      // (REFERENCES_NOYAU) ; la trace des renommages garde la valeur en service (fabrication/renommages.js).
      parametreDe(espace, module, ancien);
      verifierNomParametre(nouveau);
      if (parametresDuModule(espace, module).settings[nouveau]) echec(`le paramètre « ${nouveau} » existe déjà dans le module « ${module} »`);
    } else if (genre === 'document') {
      // Document : sa clé, la rubrique documents des rôles, produce, signoffs.json, les constats des scénarios et le
      // besoin suivent (REFERENCES_NOYAU) ; le gabarit est une ressource, qui ne se renomme pas.
      documentDe(espace, module, ancien);
      verifierNom(nouveau, 'document');
      if (documentsDuModule(espace, module)[1].documents[nouveau]) echec(`le document « ${nouveau} » existe déjà dans le module « ${module} »`);
    } else if (genre === 'reprise') {
      // Reprise de données : sa clé, la rubrique imports des rôles, les étapes import des scénarios et le besoin suivent
      // (REFERENCES_NOYAU) ; la trace des renommages renomme son nom qualifié dans le journal des lots (spring-react).
      repriseDe(espace, module, ancien);
      if (typeof nouveau !== 'string' || !NOM_DE_REPRISE.test(nouveau)) echec(`le nom de reprise « ${nouveau} » doit être en minuscules, chiffres et tirets (ex. demandes)`, 'parametres-invalides');
      if (importsDuModule(espace, module)[1].imports[nouveau]) echec(`la reprise « ${nouveau} » existe déjà dans le module « ${module} »`, 'reprise-existante');
    } else {
      echec(`on ne sait pas encore renommer un élément de genre « ${genre} »`);
    }
    return { modifications: renommerDansEspace(espace, cible) };
  },
  // Création depuis rien : l'application, ses modules, leurs fonctionnalités, rôles et dépendances.
  creerApplication(espace, { nom, label, description, version = '0.1.0', cible = 'spring-react', langue = 'fr', fuseau, devise }) {
    if (espace.fichiers.has('app.json')) echec('le projet a déjà un manifeste app.json');
    verifierNom(nom, 'l\'application');
    const locale = { language: langue, ...(fuseau ? { timezone: fuseau } : {}), ...(devise ? { currency: devise } : {}) };
    espace.fichiers.set('app.json', {
      $schema: 'https://fabrique.local/schemas/app/v1.json',
      name: nom, label, ...(description ? { description } : {}), version,
      target: { generator: cible }, locale, modules: { local: [] },
    });
  },
  ajouterModule(espace, { module, label, description, version = '0.1.0' }) {
    const app = manifeste(espace);
    verifierNom(module, 'le module');
    if (espace.fichiers.has(`modules/${module}/module.json`) || (app.modules?.local ?? []).includes(module)) echec(`le module « ${module} » existe déjà`);
    if ((app.modules?.catalog ?? []).some((c) => c.name === module)) echec(`« ${module} » est déjà un module du catalogue du projet`);
    espace.fichiers.set(`modules/${module}/module.json`, {
      $schema: 'https://fabrique.local/schemas/module/v1.json', name: module, label, ...(description ? { description } : {}), version, features: [],
    });
    espace.fichiers.set(`modules/${module}/domain.json`, { $schema: 'https://fabrique.local/schemas/domain/v1.json', entities: {} });
    espace.fichiers.set(`modules/${module}/roles.json`, { $schema: 'https://fabrique.local/schemas/roles/v1.json', roles: {} });
    ((app.modules ??= {}).local ??= []).push(module);
  },
  ajouterDependance(espace, { module, dependance, version, utilise = [] }) {
    declarerDependance(espace, { module, dependance, version, utilise });
  },

  // ---- Capacités (docs/conception-capacites.md, section 9) : activer et désactiver, toujours par une ligne typée.
  // Pas de recherche des usages (une opération est synchrone, charger un projet ne l'est pas) : ceux qui
  // restent après une désactivation sortent en capacite-non-activee parmi les introduites de proposer.
  activerCapacite(espace, { capacite, module, version }) {
    const app = manifeste(espace);
    const visee = capaciteVisee(espace, capacite);
    const nom = nommerCapacite(visee.label, capacite);
    if (visee.origine === 'noyau' && (module !== undefined || version !== undefined)) {
      echec(`la capacité ${nom} est du noyau : elle s'active pour tout le projet, sans module ni version`, 'parametres-invalides');
    }
    if (capaciteActive(app, capacite)) {
      if (visee.origine === 'catalogue' && module !== undefined) {
        const desc = espace.fichiers.get(fichierModule(espace, module, 'module.json'));
        if (!(desc.dependsOn ?? []).some((d) => d?.module === capacite)) {
          const utilise = visee.descripteur.elementTypes.map((t) => `"elementTypes.${t}"`).join(', ');
          echec(`la capacité ${nom} est déjà activée (modules.catalog) : pour que le module « ${module} » s'en serve, ajoutez-lui la dépendance (ajouterDependance, module « ${module} », dependance « ${capacite} »${utilise ? `, utilise [${utilise}]` : ''})`, 'capacite-deja-active');
        }
      }
      const comment = visee.origine === 'catalogue' ? 'déclarée dans modules.catalog' : Object.hasOwn(app.activations ?? {}, capacite) ? 'activations d\'app.json' : 'par son niveau, « par défaut »';
      echec(`la capacité ${nom} est déjà activée (${comment})`, 'capacite-deja-active');
    }
    if (visee.origine === 'noyau') {
      refuserExigenceManquante(espace, app, capacite, visee);
      // Retire un false (capacité par défaut), ou écrit true (capacité au besoin).
      if (app.activations?.[capacite] === false && visee.level !== 'onDemand') {
        delete app.activations[capacite];
        if (!Object.keys(app.activations).length) delete app.activations;
      } else (app.activations ??= {})[capacite] = true;
      return;
    }
    const d = visee.descripteur;
    refuserDeclarationDeCapacite(espace, app, capacite, visee, version);
    if (module !== undefined) {
      // Le module visé s'en sert : dépendance avec les types fournis (uses), par le code d'ajouterDependance.
      declarerDependance(espace, { module, dependance: capacite, version, utilise: d.elementTypes.map((t) => `elementTypes.${t}`) }, { exigerNouveau: false });
    } else {
      ((app.modules ??= {}).catalog ??= []).push({ name: capacite, version });
    }
  },
  desactiverCapacite(espace, { capacite }) {
    const app = manifeste(espace);
    const visee = capaciteVisee(espace, capacite);
    const nom = nommerCapacite(visee.label, capacite);
    if (!capaciteActive(app, capacite)) {
      const comment = visee.origine === 'catalogue' ? 'son module n\'est pas déclaré dans modules.catalog' : Object.hasOwn(app.activations ?? {}, capacite) ? 'activations d\'app.json' : 'par son niveau, « au besoin »';
      echec(`la capacité ${nom} n'est pas activée (${comment})`, 'capacite-deja-inactive');
    }
    if (visee.origine === 'noyau') {
      (app.activations ??= {})[capacite] = false;
      return;
    }
    // Catalogue : retirer le module du manifeste et les dépendances des modules locaux qui le visent.
    app.modules.catalog = app.modules.catalog.filter((c) => c?.name !== capacite);
    if (!app.modules.catalog.length) delete app.modules.catalog;
    const dependancesRetirees = [];
    for (const local of app.modules?.local ?? []) {
      const desc = espace.fichiers.get(`modules/${local}/module.json`);
      if (!Array.isArray(desc?.dependsOn) || !desc.dependsOn.some((d) => d?.module === capacite)) continue;
      desc.dependsOn = desc.dependsOn.filter((d) => d?.module !== capacite);
      if (!desc.dependsOn.length) delete desc.dependsOn;
      dependancesRetirees.push(local);
    }
    return dependancesRetirees.length ? { dependancesRetirees } : undefined;
  },
  ajouterFonctionnalite(espace, { module, fonctionnalite, label, description }) {
    const desc = espace.fichiers.get(fichierModule(espace, module, 'module.json'));
    verifierNom(fonctionnalite, 'la fonctionnalité');
    if ((desc.features ?? []).includes(fonctionnalite)) echec(`la fonctionnalité « ${fonctionnalite} » existe déjà dans le module « ${module} »`);
    (desc.features ??= []).push(fonctionnalite);
    espace.fichiers.set(`modules/${module}/features/${fonctionnalite}/feature.json`, {
      $schema: 'https://fabrique.local/schemas/feature/v1.json', name: fonctionnalite, label, ...(description ? { description } : {}),
    });
  },
  ajouterRole(espace, { module, role, label, description, fonctionnalites = [], entites }) {
    const chemin = fichierModule(espace, module, 'roles.json');
    if (!espace.fichiers.has(chemin)) espace.fichiers.set(chemin, { $schema: 'https://fabrique.local/schemas/roles/v1.json', roles: {} });
    const doc = espace.fichiers.get(chemin);
    if (doc.roles[role]) echec(`le rôle « ${role} » existe déjà dans le module « ${module} »`);
    const existantes = espace.fichiers.get(`modules/${module}/module.json`).features ?? [];
    const inconnue = fonctionnalites.find((f) => !existantes.includes(f));
    if (inconnue) echec(`la fonctionnalité « ${inconnue} » n'existe pas dans le module « ${module} »`);
    doc.roles[role] = { label, ...(description ? { description } : {}), features: [...fonctionnalites], ...(entites ? { entities: structuredClone(entites) } : {}) };
  },
  exporter(espace, { module, genre, element, acces = 'read' }) {
    const desc = espace.fichiers.get(fichierModule(espace, module, 'module.json'));
    const cle = { entite: 'entities', role: 'roles', regle: 'rules', evenement: 'events', parametre: 'settings' }[genre];
    if (!cle) echec(`on ne sait pas exporter un élément de genre « ${genre} » (entite, role, regle, evenement, parametre)`);
    if (genre === 'parametre') parametreDe(espace, module, element);
    const exports = (desc.exports ??= {});
    if (cle === 'entities') {
      if (!['read', 'write'].includes(acces)) echec('l\'accès exporté à une entité vaut read ou write');
      if (exports.entities?.[element] === acces) echec(`« ${element} » est déjà exporté par « ${module} »`);
      (exports.entities ??= {})[element] = acces;
    } else {
      if ((exports[cle] ?? []).includes(element)) echec(`« ${element} » est déjà exporté par « ${module} »`);
      (exports[cle] ??= []).push(element);
    }
  },
  // ---- Paramètres applicatifs (docs/conception-parametres.md, section 10) : déclaration, droit write, suppression.
  ajouterParametre(espace, { module, parametre, definition }) {
    verifierNomParametre(parametre);
    verifierObjet(definition, 'la définition du paramètre', 'parametres-invalides');
    const doc = parametresDuModule(espace, module, { creer: true });
    if (doc.settings[parametre]) echec(`le paramètre « ${parametre} » existe déjà dans le module « ${module} »`, 'parametre-existant');
    doc.settings[parametre] = structuredClone(definition);
  },
  modifierParametre(espace, { module, parametre, changements }) {
    const def = parametreDe(espace, module, parametre);
    verifierObjet(changements, 'changements', 'parametres-invalides');
    fusionner(def, structuredClone(changements));
  },
  supprimerParametre(espace, { module, parametre }) {
    parametreDe(espace, module, parametre);
    // Refusée tant qu'une expression le lit (section 10) : l'analyste voit d'abord ce qui en dépend.
    const lectures = lecturesDuParametre(espace, module, parametre);
    if (lectures.length) {
      const lire = lecteurEspace(espace);
      const lieux = [...new Set(lectures.map((l) => decrireLieu(l.fichier, pointeur(...l.chemin), lire)))];
      echec(`le paramètre « ${parametre} » est encore lu par ${lectures.length > 1 ? `${lectures.length} expressions` : 'une expression'} (${lieux.join(' ; ')}) : `
        + 'retirez d\'abord ces lectures, ou remplacez-les par une valeur écrite', 'parametre-encore-lu');
    }
    const chemin = `modules/${module}/settings.json`;
    const doc = espace.fichiers.get(chemin);
    delete doc.settings[parametre];
    if (!Object.keys(doc.settings).length) espace.fichiers.delete(chemin);
    // Son droit write et son export n'ont plus d'objet : retirés avec lui ; une valeur posée par un scénario
    // ou un élément du besoin qui le cite restent, et sortent en anomalies de la proposition.
    const droitsRetires = [];
    for (const [nom, r] of Object.entries(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {})) {
      if (!r?.settings || !Object.hasOwn(r.settings, parametre)) continue;
      delete r.settings[parametre];
      if (!Object.keys(r.settings).length) delete r.settings;
      droitsRetires.push(nom);
    }
    const exports = espace.fichiers.get(`modules/${module}/module.json`).exports;
    const exporte = Array.isArray(exports?.settings) && exports.settings.includes(parametre);
    if (exporte) {
      exports.settings = exports.settings.filter((n) => n !== parametre);
      if (!exports.settings.length) delete exports.settings;
    }
    return droitsRetires.length || exporte ? { ...(droitsRetires.length ? { droitsRetires } : {}), ...(exporte ? { exportRetire: true } : {}) } : undefined;
  },
  accorderParametre(espace, { module, role, parametre }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`);
    parametreDe(espace, module, parametre);
    if (r.settings?.[parametre] === 'write') echec(`le rôle « ${role} » peut déjà modifier le paramètre « ${parametre} »`);
    (r.settings ??= {})[parametre] = 'write';
  },
  retirerParametre(espace, { module, role, parametre }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`);
    if (!r.settings || !Object.hasOwn(r.settings, parametre)) echec(`le rôle « ${role} » ne peut pas modifier le paramètre « ${parametre} »`);
    delete r.settings[parametre];
    if (!Object.keys(r.settings).length) delete r.settings;
  },
  // ---- Cloisonnement par structure (docs/conception-cloisonnement.md, section 9) : entité cloisonnée, portée et
  // condition de rattachement d'un rôle. Le chemin, le code de niveau, la clé de structure et l'obligation de
  // portée (décision 7) sont contrôlés par le validateur : ce qui manque sort en anomalies introduites.
  cloisonnerEntite(espace, { module, entite: nomEntite, chemin }) {
    const e = entite(espace, module, nomEntite);
    if (typeof chemin !== 'string' || !/^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)*$/.test(chemin)) {
      echec(`le chemin du cloisonnement « ${chemin} » doit nommer une relation vers-un (ex. structure) ou un chemin de telles relations (ex. demandeur.structure)`, 'parametres-invalides');
    }
    const premier = chemin.split('.')[0];
    const relation = e.relations?.[premier];
    if (!relation) echec(`« ${nomEntite} » n'a pas de relation « ${premier} » : le cloisonnement suit une relation vers-un vers la structure, ou un chemin de telles relations`, 'cloisonnement-chemin-invalide');
    if (!['manyToOne', 'oneToOne'].includes(relation.kind)) echec(`la relation « ${premier} » de « ${nomEntite} » désigne plusieurs enregistrements : le cloisonnement ne suit que des relations vers-un`, 'cloisonnement-chemin-invalide');
    exigerOrganisation(espace, `cloisonner « ${nomEntite} »`);
    if (e.behaviors?.dataScope === chemin) echec(`« ${nomEntite} » est déjà cloisonnée par « ${chemin} »`);
    (e.behaviors ??= {}).dataScope = chemin;
  },
  decloisonnerEntite(espace, { module, entite: nomEntite }) {
    const e = entite(espace, module, nomEntite);
    if (e.behaviors?.dataScope === undefined) echec(`« ${nomEntite} » n'est pas cloisonnée par structure`);
    delete e.behaviors.dataScope;
    if (!Object.keys(e.behaviors).length) delete e.behaviors;
  },
  definirPortee(espace, { module, role, portee }) {
    const doc = roles(espace, module);
    const r = doc.roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`);
    if (portee === null) {
      if (r.scope === undefined) echec(`le rôle « ${role} » n'a pas de portée`);
      delete r.scope;
      return;
    }
    verifierPortee(portee);
    exigerOrganisation(espace, `donner une portée au rôle « ${role} »`);
    if (JSON.stringify(r.scope) === JSON.stringify(portee)) echec(`le rôle « ${role} » a déjà cette portée`);
    ecrireDansLeRole(doc, role, 'scope', structuredClone(portee));
  },
  conditionnerRole(espace, { module, role, structure, includeDescendants }) {
    const doc = roles(espace, module);
    const r = doc.roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`);
    if (structure === null) {
      if (r.for === undefined) echec(`le rôle « ${role} » n'est réservé à aucune structure`);
      delete r.for;
      return;
    }
    if (typeof structure !== 'string' || !structure) echec('précisez la clé de la structure (ex. SITE-NORD), ou null pour retirer la condition', 'parametres-invalides');
    if (includeDescendants !== undefined && typeof includeDescendants !== 'boolean') echec('includeDescendants vaut true (les structures qui en dépendent comptent aussi) ou false', 'parametres-invalides');
    exigerOrganisation(espace, `réserver le rôle « ${role} » à une structure`);
    // includeDescendants est toujours écrit : son défaut (false) est un choix que l'analyste doit voir (décision 8).
    const condition = { structure, includeDescendants: includeDescendants ?? false };
    if (JSON.stringify(r.for) === JSON.stringify(condition)) echec(`le rôle « ${role} » est déjà réservé ainsi`);
    ecrireDansLeRole(doc, role, 'for', condition);
  },
  ajouterRoleApplication(espace, { role, label, description, inclut }) {
    const app = manifeste(espace);
    if (app.roles?.[role]) echec(`le rôle applicatif « ${role} » existe déjà`);
    if (!Array.isArray(inclut) || !inclut.length) echec(`le rôle applicatif « ${role} » doit inclure au moins un rôle de module (module:rôle)`);
    (app.roles ??= {})[role] = { label, ...(description ? { description } : {}), includes: [...inclut] };
  },

  // ---- Droits d'un rôle existant sur une entité : accès, exceptions par attribut, filtre, création…
  modifierDroits(espace, { module, role, entite: nomEntite, acces, attributs, filtre, creation, modification, suppression }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`);
    const e = entite(espace, module, nomEntite);
    const NIVEAUX = ['read', 'write', 'none'];
    if (acces !== undefined && !NIVEAUX.includes(acces)) echec('l\'accès vaut read (consultation), write (consultation, création, modification, suppression) ou none');
    const existant = r.entities?.[nomEntite];
    const d = typeof existant === 'string' ? { access: existant } : structuredClone(existant ?? {});
    if (acces !== undefined) d.access = acces;
    if (!d.access) echec(`le rôle « ${role} » n'a pas encore de droits sur « ${nomEntite} » : précisez l'accès (read, write ou none)`);
    if (attributs !== undefined) {
      verifierObjet(attributs, 'attributs');
      for (const [nom, niveau] of Object.entries(attributs)) {
        if (!estMembre(e, nom)) echec(`« ${nomEntite} » n'a pas d'attribut ni de relation « ${nom} »`);
        if (niveau === null) { if (d.attributes) delete d.attributes[nom]; continue; }
        if (!NIVEAUX.includes(niveau)) echec(`le droit sur « ${nom} » vaut read, write ou none`);
        (d.attributes ??= {})[nom] = niveau;
      }
      if (d.attributes && !Object.keys(d.attributes).length) delete d.attributes;
    }
    if (filtre !== undefined) {
      if (filtre === null) delete d.filter;
      else { verifierObjet(filtre, 'le filtre'); if (typeof filtre.rule !== 'string') echec('un filtre appelle une règle : { "rule": … }'); d.filter = structuredClone(filtre); }
    }
    for (const [cle, valeur] of [['create', creation], ['update', modification], ['delete', suppression]]) {
      if (valeur === undefined) continue;
      if (valeur === null || valeur === true) delete d[cle];
      else if (valeur === false) { if (d.access !== 'write') echec(`retirer ${{ create: 'la création', update: 'la modification', delete: 'la suppression' }[cle]} n'a de sens qu'avec l'accès write`); d[cle] = false; } else echec(`« ${cle} » vaut true, false ou null`);
    }
    if (d.access !== 'write') for (const cle of ['create', 'update', 'delete']) delete d[cle];
    const court = Object.keys(d).length === 1;
    (r.entities ??= {})[nomEntite] = court ? d.access : d;
  },
  retirerDroits(espace, { module, role, entite: nomEntite }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`);
    if (!r.entities?.[nomEntite]) echec(`le rôle « ${role} » n'a pas de droits déclarés sur « ${nomEntite} »`);
    delete r.entities[nomEntite];
    if (!Object.keys(r.entities).length) delete r.entities;
  },

  // ---- Écrans
  ajouterEcran(espace, { module, fonctionnalite, ecran, titre, gabarit = 'form', entite: nomEntite, description, contenu = [] }) {
    const dossier = dossierFonctionnalite(espace, module, fonctionnalite);
    verifierNom(ecran, 'l\'écran');
    const existant = fichiersDesFonctionnalites(espace, module, new RegExp(`^screens/${ecran}\\.json$`));
    if (existant.length) echec(`l'écran « ${ecran} » existe déjà dans le module « ${module} » (fonctionnalité « ${existant[0][1]} »)`);
    if (!Array.isArray(contenu)) echec('le contenu d\'un écran est une liste de composants');
    contenu.forEach((c) => { if (typeof c !== 'string') verifierNoeud(c); });
    if (nomEntite !== undefined) entite(espace, module, nomEntite);
    espace.fichiers.set(`${dossier}/screens/${ecran}.json`, {
      $schema: SCHEMAS.screen, id: ecran, title: titre, ...(description ? { description } : {}), template: gabarit,
      ...(nomEntite ? { entity: nomEntite } : {}), content: structuredClone(contenu),
    });
  },
  modifierEcran(espace, { module, ecran, changements }) {
    const doc = ecranDe(espace, module, ecran);
    verifierObjet(changements, 'changements');
    for (const cle of Object.keys(changements)) {
      if (!['title', 'description', 'template', 'entity'].includes(cle)) echec(`« ${cle} » ne se change pas ainsi : seuls title, description, template et entity (le contenu se modifie composant par composant)`);
    }
    if (changements.entity) entite(espace, module, changements.entity);
    if (changements.title === null || changements.template === null) echec('le titre et le gabarit d\'un écran sont obligatoires');
    fusionner(doc, structuredClone(changements));
  },
  ajouterComposant(espace, { module, ecran, parent = '', slot, position, composant, parentAttendu }) {
    const doc = ecranDe(espace, module, ecran);
    if (parent) gardeComposant(doc, parent, parentAttendu, `le conteneur visé (${parent}) de l'écran « ${ecran} »`);
    if (typeof composant !== 'string') verifierNoeud(composant);
    inserer(enfantsDe(doc, parent, slot, ecran), structuredClone(composant), position);
  },
  retirerComposant(espace, { module, ecran, composant, attendu }) {
    const doc = ecranDe(espace, module, ecran);
    gardeComposant(doc, composant, attendu, `le composant visé (${composant}) de l'écran « ${ecran} »`);
    const [liste, i] = composantDe(doc, composant, ecran);
    liste.splice(i, 1);
  },
  deplacerComposant(espace, { module, ecran, composant, parent = '', slot, position, attendu, parentAttendu }) {
    const doc = ecranDe(espace, module, ecran);
    gardeComposant(doc, composant, attendu, `le composant visé (${composant}) de l'écran « ${ecran} »`);
    if (parent) gardeComposant(doc, parent, parentAttendu, `le conteneur visé (${parent}) de l'écran « ${ecran} »`);
    const [liste, i] = composantDe(doc, composant, ecran);
    const noeud = liste[i];
    // On repère la destination avant de retirer le composant : un pointeur ne doit pas désigner le composant lui-même ni l'un de ses descendants.
    if (parent === composant || parent.startsWith(`${composant}/`)) echec('un composant ne se déplace pas à l\'intérieur de lui-même');
    const destination = enfantsDe(doc, parent, slot, ecran);
    liste.splice(i, 1);
    inserer(destination, noeud, position === undefined || position === null ? undefined : Math.min(position, destination.length));
  },
  modifierComposant(espace, { module, ecran, composant, changements, type, attendu }) {
    const doc = ecranDe(espace, module, ecran);
    gardeComposant(doc, composant, attendu, `le composant visé (${composant}) de l'écran « ${ecran} »`);
    const [liste, i] = composantDe(doc, composant, ecran);
    verifierObjet(changements ?? {}, 'changements');
    if (Object.hasOwn(changements ?? {}, 'content') && Array.isArray(changements.content)) echec('les composants enfants s\'ajoutent, se retirent et se déplacent un par un (ajouterComposant, retirerComposant, deplacerComposant)');
    const ancien = Object.keys(liste[i])[0];
    const proprietes = liste[i][ancien];
    fusionner(proprietes, structuredClone(changements ?? {}));
    if (type !== undefined && type !== ancien) liste[i] = { [type]: proprietes };
  },

  // ---- Workflow
  ajouterWorkflow(espace, { module, fonctionnalite, entite: nomEntite, attributEtat, initial, label, final = [], modifiables, fichier = 'workflow.json' }) {
    const dossier = dossierFonctionnalite(espace, module, fonctionnalite);
    if (!/^[a-z][a-z0-9-]*\.json$/.test(fichier) || ['feature.json', 'rules.json', 'scenarios.json', 'subscriptions.json'].includes(fichier)) echec(`« ${fichier} » ne peut pas nommer un workflow`);
    if ([...espace.fichiers].some(([f, doc]) => f.startsWith(`${dossier}/`) && doc?.type === 'workflow')) echec(`la fonctionnalité « ${fonctionnalite} » a déjà un workflow`);
    const w = { $schema: SCHEMAS.workflow, type: 'workflow', ...(label ? { label } : {}), entity: nomEntite, stateField: attributEtat, initial, ...(final.length ? { final: [...final] } : {}),
      ...(modifiables ? { editableStates: [...modifiables] } : {}), transitions: [] };
    const { def } = etatsDe(espace, module, w);
    const codes = codesEnum(def);
    for (const etat of [initial, ...final, ...(modifiables ?? [])]) if (!codes.includes(etat)) echec(`« ${etat} » n'est pas un état (valeur de l'énumération : ${codes.join(', ')})`);
    espace.fichiers.set(`${dossier}/${fichier}`, w);
  },
  ajouterEtat(espace, { module, fonctionnalite, code, label, final = false, modifiable = false }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    const { def, nom } = etatsDe(espace, module, w);
    if (codesEnum(def).includes(code)) echec(`l'état « ${code} » existe déjà (énumération « ${nom} »)`);
    if (Array.isArray(def)) def.push(code);
    else def.values.push({ code, label: label ?? code });
    if (final) (w.final ??= []).push(code);
    if (modifiable) (w.editableStates ??= []).push(code);
  },
  ajouterTransition(espace, { module, fonctionnalite, transition, position }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    verifierObjet(transition, 'la transition');
    if (typeof transition.id !== 'string') echec('une transition a un identifiant (id)');
    if ((w.transitions ?? []).some((t) => t.id === transition.id)) echec(`le workflow a déjà une transition « ${transition.id} »`);
    const codes = codesEnum(etatsDe(espace, module, w).def);
    for (const etat of [transition.to, ...[transition.from].flat()]) if (etat !== undefined && !codes.includes(etat)) echec(`« ${etat} » n'est pas un état du workflow (${codes.join(', ')}) : ajoutez-le d'abord (ajouterEtat)`);
    inserer((w.transitions ??= []), structuredClone(transition), position);
  },
  modifierTransition(espace, { module, fonctionnalite, transition, changements }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    const t = transitionDe(w, transition, fonctionnalite);
    verifierObjet(changements, 'changements');
    if (Object.hasOwn(changements, 'id')) echec('l\'identifiant d\'une transition ne se change pas ainsi');
    const codes = codesEnum(etatsDe(espace, module, w).def);
    for (const etat of [changements.to, ...[changements.from].flat()]) if (etat !== undefined && etat !== null && !codes.includes(etat)) echec(`« ${etat} » n'est pas un état du workflow (${codes.join(', ')})`);
    fusionner(t, structuredClone(changements));
  },
  ajouterEtapeApprobation(espace, { module, fonctionnalite, circuit, etape, position, nouveauCircuit }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    verifierObjet(etape, 'l\'étape');
    if (!etape.approver) echec('une étape d\'approbation désigne son approbateur (approver : { role } ou { rule })');
    let c = w.approvals?.[circuit];
    if (!c) {
      if (!nouveauCircuit) echec(`le circuit d'approbation « ${circuit} » n'existe pas (${Object.keys(w.approvals ?? {}).join(', ') || 'aucun'}) : décrivez-le par nouveauCircuit pour le créer`);
      verifierObjet(nouveauCircuit, 'nouveauCircuit');
      c = { ...structuredClone(nouveauCircuit), steps: [] };
      (w.approvals ??= {})[circuit] = c;
    } else if (nouveauCircuit) echec(`le circuit d'approbation « ${circuit} » existe déjà`);
    inserer((c.steps ??= []), structuredClone(etape), position);
  },

  // ---- Règles
  ajouterRegle(espace, { module, fonctionnalite, regle, definition }) {
    const dossier = dossierFonctionnalite(espace, module, fonctionnalite);
    if (!/^[a-z][A-Za-z0-9]*$/.test(regle ?? '')) echec(`le nom de la règle « ${regle} » doit être en camelCase (ex. soldeSuffisant)`);
    const existante = fichiersDesFonctionnalites(espace, module, /^rules\.json$/).find(([, , doc]) => Object.hasOwn(doc.rules ?? {}, regle));
    if (existante) echec(`la règle « ${regle} » existe déjà dans le module « ${module} » (fonctionnalité « ${existante[1]} »)`);
    verifierObjet(definition, 'la définition de la règle');
    const chemin = `${dossier}/rules.json`;
    if (!espace.fichiers.has(chemin)) espace.fichiers.set(chemin, { $schema: SCHEMAS.rules, rules: {} });
    (espace.fichiers.get(chemin).rules ??= {})[regle] = structuredClone(definition);
  },
  modifierRegle(espace, { module, regle, changements }) {
    const [, , doc] = regleDe(espace, module, regle);
    verifierObjet(changements, 'changements');
    fusionner(doc.rules[regle], structuredClone(changements));
  },

  // ---- Scénarios
  ajouterScenario(espace, { module, fonctionnalite, scenario, position }) {
    const dossier = dossierFonctionnalite(espace, module, fonctionnalite);
    verifierObjet(scenario, 'le scénario');
    verifierNom(scenario.id, 'scénario');
    if (!Array.isArray(scenario.steps) || !scenario.steps.length) echec('un scénario a au moins une étape (steps)');
    if (fichiersDesFonctionnalites(espace, module, /^scenarios\.json$/).some(([, , doc]) => (doc.scenarios ?? []).some((x) => x.id === scenario.id))) {
      echec(`le scénario « ${scenario.id} » existe déjà dans le module « ${module} »`);
    }
    const chemin = `${dossier}/scenarios.json`;
    if (!espace.fichiers.has(chemin)) espace.fichiers.set(chemin, { $schema: SCHEMAS.scenarios, scenarios: [] });
    inserer((espace.fichiers.get(chemin).scenarios ??= []), structuredClone(scenario), position);
  },
  ajouterEtape(espace, { module, scenario, etape, position }) {
    const s = scenarioDe(espace, module, scenario);
    verifierObjet(etape, 'l\'étape');
    inserer((s.steps ??= []), structuredClone(etape), position);
  },

  // ---- Données d'essai et de référence, personas
  ajouterEnregistrement(espace, { module, jeu, entite: nomEntite, sorte, valeurs }) {
    verifierObjet(valeurs, 'les valeurs');
    if (!module) {
      // Annuaire et données propres au jeu d'essai (trial.json) : entité qualifiée, de n'importe quel module du projet.
      if (!/^[a-z][a-z0-9-]*:[A-Z][A-Za-z0-9]*$/.test(nomEntite ?? '')) echec('sans module, l\'enregistrement va dans le jeu d\'essai : l\'entité est qualifiée par son module (ex. rh-socle:Agent)');
      if (sorte && sorte !== 'sample') echec('le jeu d\'essai ne reçoit que des données d\'essai');
      const t = essai(espace);
      const existant = (t.data ??= []).find((j) => j.entity === nomEntite);
      if (existant) existant.rows.push(structuredClone(valeurs));
      else t.data.push({ entity: nomEntite, rows: [structuredClone(valeurs)] });
      return;
    }
    fichierModule(espace, module, 'module.json');
    verifierNom(jeu, 'jeu de données');
    const chemin = `modules/${module}/data/${jeu}.json`;
    const doc = espace.fichiers.get(chemin);
    if (!doc) {
      if (!nomEntite) echec(`le jeu de données « ${jeu} » n'existe pas : précisez l'entité pour le créer`);
      entite(espace, module, nomEntite);
      if (sorte !== undefined && !['sample', 'seed'].includes(sorte)) echec('la sorte d\'un jeu de données vaut sample (données d\'essai) ou seed (données de référence livrées)');
      espace.fichiers.set(chemin, { $schema: SCHEMAS.data, entity: nomEntite, kind: sorte ?? 'sample', rows: [structuredClone(valeurs)] });
      return;
    }
    if (nomEntite && nomEntite !== doc.entity) echec(`le jeu de données « ${jeu} » porte sur « ${doc.entity} », pas sur « ${nomEntite} »`);
    if (sorte && sorte !== doc.kind) echec(`le jeu de données « ${jeu} » est de sorte « ${doc.kind} »`);
    (doc.rows ??= []).push(structuredClone(valeurs));
  },
  ajouterPersona(espace, { persona, label, login, roles: rolesApp = [] }) {
    verifierNom(persona, 'persona');
    const t = essai(espace);
    if (t.personas?.[persona]) echec(`le persona « ${persona} » existe déjà`);
    if (!Array.isArray(rolesApp)) echec('les rôles d\'un persona sont une liste de rôles applicatifs');
    const connus = Object.keys(espace.fichiers.get('app.json')?.roles ?? {});
    const inconnu = rolesApp.find((r) => !connus.includes(r));
    if (inconnu) echec(`« ${inconnu} » n'est pas un rôle applicatif du manifeste (${connus.join(', ') || 'aucun'})`);
    (t.personas ??= {})[persona] = { label, ...(login !== undefined ? { login } : {}), roles: [...rolesApp] };
  },
  modifierPersona(espace, { persona, changements }) {
    const p = espace.fichiers.get('trial.json')?.personas?.[persona];
    if (!p) echec(`le persona « ${persona} » n'existe pas`);
    verifierObjet(changements, 'changements');
    for (const cle of Object.keys(changements)) if (!['label', 'login', 'roles'].includes(cle)) echec(`« ${cle} » n'est pas une propriété d'un persona (label, login, roles)`);
    if (changements.label === null || changements.roles === null) echec('le libellé et les rôles d\'un persona sont obligatoires');
    if (changements.roles) {
      const connus = Object.keys(espace.fichiers.get('app.json')?.roles ?? {});
      const inconnu = changements.roles.find((r) => !connus.includes(r));
      if (inconnu) echec(`« ${inconnu} » n'est pas un rôle applicatif du manifeste (${connus.join(', ') || 'aucun'})`);
    }
    fusionner(p, structuredClone(changements));
  },
  definirHorloge(espace, { horloge }) {
    if (typeof horloge !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(horloge)) echec('l\'horloge du jeu d\'essai s\'écrit 2027-01-04T08:00');
    essai(espace).clock = horloge;
  },

  // ---- Notifications, menus, authentification
  ajouterNotification(espace, { module, notification, definition }) {
    const chemin = fichierModule(espace, module, 'notifications.json');
    verifierObjet(definition, 'la définition de la notification');
    if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(notification ?? '')) echec(`le nom de la notification « ${notification} » doit être en minuscules et tirets`);
    if (!espace.fichiers.has(chemin)) espace.fichiers.set(chemin, { $schema: SCHEMAS.notifications, notifications: {} });
    const doc = espace.fichiers.get(chemin);
    if (doc.notifications?.[notification]) echec(`la notification « ${notification} » existe déjà dans le module « ${module} »`);
    if (definition.entity) entite(espace, module, definition.entity);
    (doc.notifications ??= {})[notification] = structuredClone(definition);
  },
  ajouterEntreeMenu(espace, { module, fonctionnalite, entree, position }) {
    const dossier = dossierFonctionnalite(espace, module, fonctionnalite);
    verifierObjet(entree, 'l\'entrée de menu');
    verifierNom(entree.id, 'l\'entrée de menu');
    const prises = fichiersDesFonctionnalites(espace, module, /^feature\.json$/).flatMap(([, , doc]) => (doc.menu ?? []).map((m) => m.id));
    if (prises.includes(entree.id)) echec(`l'entrée de menu « ${entree.id} » existe déjà dans le module « ${module} »`);
    if (entree.screen) ecranDe(espace, module, entree.screen);
    inserer((espace.fichiers.get(`${dossier}/feature.json`).menu ??= []), structuredClone(entree), position);
  },
  ajouterGroupeMenu(espace, { groupe, icone, depuis, entrees, position }) {
    const app = manifeste(espace);
    if (!groupe) echec('un groupe du menu a un nom');
    const existant = (app.menu ?? []).find((g) => g.group === groupe);
    if (existant) {
      // Groupe existant : on y ajoute des entrées.
      if (depuis || !Array.isArray(entrees) || !entrees.length) echec(`le groupe « ${groupe} » existe déjà : seules des entrées (module:entrée) s'y ajoutent`);
      if (!existant.items) echec(`le groupe « ${groupe} » reprend tout un module : il ne reçoit pas d'entrées choisies`);
      for (const e of entrees) if (!existant.items.includes(e)) existant.items.push(e);
      return;
    }
    if (Boolean(depuis) === Boolean(entrees?.length)) echec('un groupe du menu reprend soit un module entier (depuis), soit des entrées choisies (entrees)');
    inserer((app.menu ??= []), { group: groupe, ...(icone ? { icon: icone } : {}), ...(depuis ? { from: depuis } : { items: [...entrees] }) }, position);
  },
  definirAuthentification(espace, { fournisseur, entite: entiteUtilisateurs, login, email, parametres }) {
    const app = manifeste(espace);
    if (!['keycloak', 'oidc', 'ldap', 'database'].includes(fournisseur)) echec('le fournisseur d\'identité vaut keycloak, oidc, ldap ou database');
    if (entiteUtilisateurs && !/^[a-z][a-z0-9-]*:[A-Z][A-Za-z0-9]*$/.test(entiteUtilisateurs)) echec('l\'entité des utilisateurs est qualifiée par son module (ex. rh-socle:Agent)');
    if (entiteUtilisateurs && !login) echec('précisez l\'attribut de connexion (login) de l\'entité des utilisateurs');
    app.auth = { provider: fournisseur, ...(parametres ? { params: structuredClone(parametres) } : {}), ...(entiteUtilisateurs ? { user: { entity: entiteUtilisateurs, login, ...(email ? { email } : {}) } } : {}) };
  },

  // ---- Besoin et traçabilité (requirements.json) : décisions de l'analyste sur les hypothèses du cadrage
  // Une hypothèse rejetée peut encore être confirmée (l'analyste revient sur sa décision) ; une hypothèse
  // confirmée ne se rejette plus : le modèle la met en œuvre, on le change par une proposition.
  confirmerHypothese(espace, { identifiant }) {
    const [, h] = hypotheseDe(espace, identifiant);
    if (h.status === 'confirmed') echec(`l'hypothèse ${identifiant} est déjà confirmée`);
    h.status = 'confirmed';
    delete h.rejectionReason;
  },
  rejeterHypothese(espace, { identifiant, motif }) {
    // L'hypothèse rejetée reste dans requirements.json (statut « rejected », motif), pour mémoire : le
    // validateur signale ce qui la met encore en œuvre (realizedBy, verifiedBy).
    const [, h] = hypotheseDe(espace, identifiant);
    if (h.status === 'confirmed') echec(`l'hypothèse ${identifiant} est confirmée : elle ne se rejette plus (modifiez le modèle par une proposition)`);
    if (h.status === 'rejected') echec(`l'hypothèse ${identifiant} est déjà rejetée`);
    if (motif !== undefined && (typeof motif !== 'string' || !motif.trim())) echec('le motif du rejet est un texte non vide');
    h.status = 'rejected';
    if (motif) h.rejectionReason = motif.trim();
    else delete h.rejectionReason;
  },

  // ---- Événements, abonnements, API d'une fonctionnalité, simulations (docs/conception-primitives.md, 14.3).
  // Chaque refus porte un code (ErreurEdition.code), testé un par un (tests/primitives-outillage.test.js).
  ajouterEvenement(espace, { module, evenement, label, description, entite: nomEntite, charge, version = 1, externe, livraison }) {
    const chemin = fichierModule(espace, module, 'events.json');
    if (typeof evenement !== 'string' || !/^[A-Z][A-Za-z0-9]*$/.test(evenement)) echec(`le nom de l'événement « ${evenement} » s'écrit en PascalCase, au passé (ex. DemandeValidee)`, 'nom-invalide');
    if (!espace.fichiers.has(chemin)) espace.fichiers.set(chemin, { $schema: SCHEMAS.events, events: {} });
    const doc = espace.fichiers.get(chemin);
    if (doc.events?.[evenement]) echec(`l'événement « ${evenement} » existe déjà dans le module « ${module} »`, 'evenement-existant');
    let e = null;
    if (nomEntite !== undefined) {
      e = domaine(espace, module).entities[nomEntite];
      if (!e) echec(`l'entité « ${nomEntite} » n'existe pas dans le module « ${module} »`, 'entite-inconnue');
    }
    if (charge !== undefined) {
      if (!charge || typeof charge !== 'object' || Array.isArray(charge)) echec('la charge utile est un objet { champ: { type, from?, required? } }', 'charge-invalide');
      for (const [champ, def] of Object.entries(charge)) {
        if (!/^[a-z][A-Za-z0-9]*$/.test(champ)) echec(`le champ « ${champ} » de la charge utile s'écrit en camelCase`, 'charge-invalide');
        if (!def || typeof def !== 'object' || typeof def.type !== 'string') echec(`le champ « ${champ} » de la charge utile a un type (text, date, enum…)`, 'charge-invalide');
        if (def.from !== undefined) {
          if (!e) echec(`le champ « ${champ} » est tiré de l'enregistrement (from) : l'événement doit être rattaché à une entité`, 'charge-invalide');
          if (!estMembre(e, def.from)) echec(`le champ « ${champ} » est tiré de « ${def.from} », qui n'est ni un attribut ni une relation de « ${nomEntite} »`, 'charge-invalide');
        }
      }
    }
    if (!Number.isInteger(version) || version < 1) echec('la version d\'un événement est un entier à partir de 1', 'charge-invalide');
    (doc.events ??= {})[evenement] = {
      ...(label ? { label } : {}), ...(description ? { description } : {}), version,
      ...(nomEntite !== undefined ? { entity: nomEntite } : {}), ...(externe !== undefined ? { external: externe } : {}),
      ...(charge !== undefined ? { payload: structuredClone(charge) } : {}), ...(livraison !== undefined ? { delivery: structuredClone(livraison) } : {}),
    };
  },
  ajouterAbonnement(espace, { module, fonctionnalite, abonnement, label, evenement, quand, reaction, position }) {
    const dossier = dossierFonctionnalite(espace, module, fonctionnalite);
    if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(abonnement ?? '')) echec(`l'identifiant de l'abonnement « ${abonnement} » s'écrit en minuscules et tirets (ex. declarer-absence-sirh)`, 'nom-invalide');
    const pris = fichiersDesFonctionnalites(espace, module, /^subscriptions\.json$/).flatMap(([, , d]) => (d.subscriptions ?? []).map((s) => s.id));
    if (pris.includes(abonnement)) echec(`l'abonnement « ${abonnement} » existe déjà dans le module « ${module} »`, 'abonnement-existant');
    // Événement écouté : du module (events.json), ou d'un module local dont il dépend (préfixé).
    if (typeof evenement !== 'string' || !/^([a-z][a-z0-9]*(-[a-z0-9]+)*:)?[A-Z][A-Za-z0-9]*$/.test(evenement)) echec(`l'événement écouté « ${evenement} » s'écrit Nom ou module:Nom`, 'evenement-inconnu');
    const [source, nomEvt] = evenement.includes(':') ? evenement.split(':') : [module, evenement];
    const evenementsSource = espace.fichiers.get(`modules/${source}/events.json`)?.events;
    const sourceLocale = espace.fichiers.has(`modules/${source}/module.json`);
    if (sourceLocale && !evenementsSource?.[nomEvt]) echec(`le module « ${source} » ne déclare pas l'événement « ${nomEvt} » (ajoutez-le d'abord : ajouterEvenement)`, 'evenement-inconnu');
    if (!sourceLocale && source === module) echec(`le module « ${module} » ne déclare pas l'événement « ${nomEvt} »`, 'evenement-inconnu');
    const sortes = ['notify', 'create', 'callApi', 'transition', 'callService', 'toImplement'];
    const cles = reaction && typeof reaction === 'object' && !Array.isArray(reaction) ? Object.keys(reaction) : [];
    if (cles.length !== 1 || !sortes.includes(cles[0])) echec(`la réaction est un objet à une seule clé parmi ${sortes.join(', ')}`, 'reaction-invalide');
    const [sorte] = cles;
    const valeur = reaction[sorte];
    if (sorte === 'callService') {
      if (!valeur || typeof valeur !== 'object' || typeof valeur.service !== 'string' || typeof valeur.operation !== 'string') echec('callService précise le service (élément de type service du module) et l\'opération de son contrat', 'reaction-invalide');
      const trouve = elementDuModule(espace, module, valeur.service);
      if (!trouve || trouve[2]?.type !== 'service') echec(`le module « ${module} » n'a pas de service « ${valeur.service} » (déclarez-le d'abord : service.declarerService)`, 'service-inconnu');
    }
    if (sorte === 'transition') {
      const entiteEvt = sourceLocale ? evenementsSource[nomEvt].entity : undefined;
      if (!entiteEvt || source !== module) echec('une réaction transition exige un événement du module rattaché à une entité', 'reaction-invalide');
      const transitions = fichiersDesFonctionnalites(espace, module, /\.json$/).filter(([, , d]) => d?.type === 'workflow' && d.entity === entiteEvt).flatMap(([, , d]) => d.transitions ?? []);
      const t = transitions.find((x) => x.id === valeur);
      if (!t) echec(`le workflow de « ${entiteEvt} » n'a pas de transition « ${valeur} »`, 'transition-inconnue');
      if (t.system !== true) echec(`la transition « ${valeur} » n'est pas réservée au système (system: true) : seul le système franchit une transition sur un événement`, 'transition-inconnue');
    }
    if (sorte === 'callApi') {
      const apis = fichiersDesFonctionnalites(espace, module, /^feature\.json$/).flatMap(([, , d]) => (d.api ?? []).map((a) => a.id));
      if (!apis.includes(valeur)) echec(`le module « ${module} » ne déclare pas d'API « ${valeur} » (ajoutez-la d'abord : ajouterApi)`, 'api-inconnue');
    }
    if (sorte === 'notify') {
      const modeles = espace.fichiers.get(`modules/${module}/notifications.json`)?.notifications ?? {};
      if (!valeur?.template || !modeles[valeur.template]) echec(`le module « ${module} » n'a pas de modèle de notification « ${valeur?.template} » (ajoutez-le d'abord : ajouterNotification)`, 'reaction-invalide');
    }
    const chemin = `${dossier}/subscriptions.json`;
    if (!espace.fichiers.has(chemin)) espace.fichiers.set(chemin, { $schema: SCHEMAS.subscriptions, subscriptions: [] });
    const abo = { id: abonnement, ...(label ? { label } : {}), event: evenement, ...(quand !== undefined ? { when: structuredClone(quand) } : {}), reaction: structuredClone(reaction) };
    inserer((espace.fichiers.get(chemin).subscriptions ??= []), abo, position);
  },
  ajouterApi(espace, { module, fonctionnalite, api, position }) {
    const dossier = dossierFonctionnalite(espace, module, fonctionnalite);
    verifierObjet(api, 'l\'API', 'api-invalide');
    if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(api.id ?? '')) echec(`l'identifiant de l'API « ${api.id} » s'écrit en minuscules et tirets (ex. ranger-reference-sirh)`, 'nom-invalide');
    const prises = fichiersDesFonctionnalites(espace, module, /^feature\.json$/).flatMap(([, , d]) => (d.api ?? []).map((a) => a.id));
    if (prises.includes(api.id)) echec(`l'API « ${api.id} » existe déjà dans le module « ${module} »`, 'api-existante');
    if (api.entity !== undefined) {
      const e = domaine(espace, module).entities[api.entity];
      if (!e) echec(`l'entité « ${api.entity} » n'existe pas dans le module « ${module} »`, 'entite-inconnue');
      for (const champ of api.fields ?? []) {
        if (!estMembre(e, champ)) echec(`« ${champ} » n'est ni un attribut ni une relation de « ${api.entity} »`, 'membre-inconnu');
      }
    }
    inserer((espace.fichiers.get(`${dossier}/feature.json`).api ??= []), structuredClone(api), position);
  },
  definirSimulation(espace, { module, service, operation, reponse }) {
    fichierModule(espace, module, 'module.json');
    const trouve = elementDuModule(espace, module, service ?? '');
    if (!trouve || trouve[2]?.type !== 'service') echec(`le module « ${module} » n'a pas de service « ${service} »`, 'service-inconnu');
    if (typeof operation !== 'string' || !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(operation)) echec(`« ${operation} » n'est pas un operationId`, 'simulation-invalide');
    if (['__proto__', 'constructor', 'prototype'].includes(operation)) echec(`« ${operation} » est un nom réservé de JavaScript : il ne peut pas servir d'operationId`, 'simulation-invalide');
    const valider = ajvPartage().getSchema(`${SCHEMAS.trial}#/$defs/simulation`);
    if (!valider(reponse)) echec('la réponse simulée vaut { status, body? }, { timeout: true } ou une liste de ces réponses', 'simulation-invalide');
    const services = (essai(espace).services ??= {});
    if (!Object.hasOwn(services, `${module}:${service}`)) services[`${module}:${service}`] = {};
    Object.defineProperty(services[`${module}:${service}`], operation, { value: structuredClone(reponse), enumerable: true, writable: true, configurable: true });
  },

  // ---- Liste fermée de l'édition directe (docs/conception-edition-directe.md, section 8 et décision 14) : 29 opérations
  // typées que les surfaces de saisie du studio envoient, comme l'assistant. Chacune porte ses refus codés ; un élément
  // désigné par sa position (contrainte, étape d'approbation) porte aussi le contenu attendu (position-perimee).
  modifierEntite(espace, { module, entite: nomEntite, changements }) {
    const e = entite(espace, module, nomEntite);
    verifierChangements(changements, ['label', 'description', 'display', 'referenceList', 'behaviors'], 'd\'une entité', {
      key: 'la clé métier change l\'identité des données : demandez-le à l\'assistant',
      attributes: 'un attribut s\'ajoute, se modifie et se supprime par ses opérations (ajouterAttribut, modifierAttribut, supprimerAttribut)',
      relations: 'une relation s\'ajoute, se modifie et se supprime par ses opérations (ajouterRelation, modifierRelation, supprimerRelation)',
      constraints: 'une contrainte s\'ajoute, se modifie et se retire par ses opérations (ajouterContrainte, modifierContrainte, retirerContrainte)',
    });
    const { behaviors, label, ...simples } = structuredClone(changements);
    if (behaviors !== undefined) {
      verifierObjet(behaviors, 'behaviors', 'parametres-invalides');
      for (const [cle, valeur] of Object.entries(behaviors)) {
        if (cle === 'dataScope') echec('le cloisonnement par structure (behaviors.dataScope) se pose par cloisonnerEntite et se retire par decloisonnerEntite', 'propriete-reservee');
        if (!['audit', 'softDelete', 'optimisticLock', 'history'].includes(cle)) echec(`« behaviors.${cle} » n'est pas un comportement d'entité (audit, softDelete, optimisticLock, history)`, 'propriete-reservee');
        if (valeur !== null && typeof valeur !== 'boolean') echec(`« behaviors.${cle} » vaut true, false ou null (retour au défaut)`, 'parametres-invalides');
      }
      fusionner((e.behaviors ??= {}), behaviors);
      if (!Object.keys(e.behaviors).length) delete e.behaviors;
    }
    if (label !== undefined) {
      if (label === null) delete e.label;
      else {
        verifierObjet(label, 'label', 'parametres-invalides');
        fusionner((e.label ??= {}), label);
      }
    }
    fusionner(e, simples);
  },
  modifierRelation(espace, { module, entite: nomEntite, relation, changements }) {
    const e = entite(espace, module, nomEntite);
    if (!e.relations?.[relation]) echec(`« ${nomEntite} » n'a pas de relation « ${relation} »`, 'relation-inconnue');
    verifierObjet(changements, 'changements', 'parametres-invalides');
    fusionner(e.relations[relation], structuredClone(changements));
  },
  ajouterContrainte(espace, { module, entite: nomEntite, contrainte, position }) {
    const e = entite(espace, module, nomEntite);
    verifierContrainte(contrainte);
    inserer((e.constraints ??= []), structuredClone(contrainte), position);
  },
  modifierContrainte(espace, { module, entite: nomEntite, position, attendue, changements }) {
    const e = entite(espace, module, nomEntite);
    verifierPosition(position, 'de la contrainte');
    exigerAttendu((e.constraints ?? [])[position], attendue, `la contrainte n° ${position + 1} de « ${nomEntite} »`);
    verifierObjet(changements, 'changements', 'parametres-invalides');
    const c = structuredClone(e.constraints[position]);
    fusionner(c, structuredClone(changements));
    verifierContrainte(c);
    e.constraints[position] = c;
  },
  retirerContrainte(espace, { module, entite: nomEntite, position, attendue }) {
    const e = entite(espace, module, nomEntite);
    verifierPosition(position, 'de la contrainte');
    exigerAttendu((e.constraints ?? [])[position], attendue, `la contrainte n° ${position + 1} de « ${nomEntite} »`);
    e.constraints.splice(position, 1);
    if (!e.constraints.length) delete e.constraints;
  },
  modifierEnumeration(espace, { module, enumeration, changements }) {
    verifierChangements(changements, ['label', 'description'], 'd\'une liste', {
      values: 'une valeur s\'ajoute par ajouterValeurEnumeration et son libellé se change par modifierValeurEnumeration ; un code ne se retire ni ne se renomme ici (chantier 8)',
    });
    fusionner(enumerationLongue(espace, module, enumeration), structuredClone(changements));
  },
  modifierValeurEnumeration(espace, { module, enumeration, code, label }) {
    if (typeof label !== 'string' || !label.trim()) echec('le libellé d\'une valeur est un texte non vide', 'parametres-invalides');
    const def = enumerationLongue(espace, module, enumeration);
    const v = def.values.find((x) => x.code === code);
    if (!v) echec(`la liste « ${enumeration} » n'a pas de valeur « ${code} » (${def.values.map((x) => x.code).join(', ')})`, 'valeur-inconnue');
    v.label = label;
  },
  supprimerEnumeration(espace, { module, enumeration }) {
    const d = domaine(espace, module);
    if (!d.enums?.[enumeration]) echec(`la liste « ${enumeration} » n'existe pas dans le module « ${module} »`, 'enumeration-inconnue');
    // Tant qu'un attribut (donc un cycle de vie, dont l'attribut d'état est une liste) ou un paramètre s'en sert, elle reste.
    const usages = [];
    for (const m of espace.fichiers.get('app.json')?.modules?.local ?? []) {
      const nom = m === module ? enumeration : `${module}:${enumeration}`;
      for (const [nomE, e] of Object.entries(espace.fichiers.get(`modules/${m}/domain.json`)?.entities ?? {})) {
        for (const [nomA, a] of Object.entries(e?.attributes ?? {})) if (a?.enum === nom) usages.push(`l'attribut « ${a.label ?? nomA} » de « ${e.label?.singular ?? nomE} »`);
      }
      for (const [nomP, p] of Object.entries(espace.fichiers.get(`modules/${m}/settings.json`)?.settings ?? {})) if (p?.enum === nom) usages.push(`le paramètre « ${p.label ?? nomP} »`);
    }
    if (usages.length) echec(`la liste « ${d.enums[enumeration].label ?? enumeration} » sert encore à ${usages.join(', ')} : changez d'abord leur type`, 'enumeration-utilisee');
    delete d.enums[enumeration];
    if (!Object.keys(d.enums).length) delete d.enums;
  },
  modifierCycle(espace, { module, fonctionnalite, changements }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    verifierChangements(changements, ['label', 'description', 'initial'], 'd\'un cycle de vie', {
      transitions: 'une transition s\'ajoute, se modifie et se supprime par ses opérations (ajouterTransition, modifierTransition, supprimerTransition)',
      approvals: 'un circuit d\'approbation se modifie par ses opérations (modifierCircuit, ajouterEtapeApprobation…)',
      final: 'un état devient final par modifierEtat (final)',
      editableStates: 'un état devient modifiable par modifierEtat (modifiable)',
    });
    if (changements.initial === null) echec('l\'état initial d\'un cycle de vie est obligatoire', 'parametres-invalides');
    if (changements.initial !== undefined) {
      const codes = codesEnum(etatsDe(espace, module, w).def);
      if (!codes.includes(changements.initial)) echec(`« ${changements.initial} » n'est pas un état du cycle de vie (${codes.join(', ')})`, 'etat-inconnu');
    }
    fusionner(w, structuredClone(changements));
  },
  modifierEtat(espace, { module, fonctionnalite, code, changements }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    const { nom } = etatsDe(espace, module, w);
    if (!codesEnum(domaine(espace, module).enums[nom]).includes(code)) echec(`« ${code} » n'est pas un état du cycle de vie (liste « ${nom} »)`, 'etat-inconnu');
    verifierChangements(changements, ['label', 'final', 'modifiable'], 'd\'un état', { code: 'le code d\'un état ne se renomme pas ici (chantier 8)' });
    for (const cle of ['final', 'modifiable']) if (changements[cle] !== undefined && typeof changements[cle] !== 'boolean') echec(`« ${cle} » vaut true ou false`, 'parametres-invalides');
    if (changements.label !== undefined) {
      if (typeof changements.label !== 'string' || !changements.label.trim()) echec('le libellé d\'un état est un texte non vide', 'parametres-invalides');
      enumerationLongue(espace, module, nom).values.find((v) => v.code === code).label = changements.label;
    }
    for (const [cle, liste] of [['final', 'final'], ['modifiable', 'editableStates']]) {
      if (changements[cle] === undefined) continue;
      const avec = (w[liste] ?? []).includes(code);
      if (changements[cle] && !avec) (w[liste] ??= []).push(code);
      if (!changements[cle] && avec) {
        w[liste] = w[liste].filter((c) => c !== code);
        if (!w[liste].length) delete w[liste];
      }
    }
  },
  supprimerTransition(espace, { module, fonctionnalite, transition }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    transitionDe(w, transition, fonctionnalite);
    w.transitions = w.transitions.filter((t) => t.id !== transition);
  },
  modifierCircuit(espace, { module, fonctionnalite, circuit, changements }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    const c = w.approvals?.[circuit];
    if (!c) echec(`le circuit d'approbation « ${circuit} » n'existe pas (${Object.keys(w.approvals ?? {}).join(', ') || 'aucun'})`, 'circuit-inconnu');
    verifierChangements(changements, ['label', 'mode', 'quorum', 'onReject', 'onNoApprover', 'delegation', 'allowSelfApproval'], 'd\'un circuit d\'approbation', {
      steps: 'une étape s\'ajoute, se modifie, se retire et se déplace par ses opérations (ajouterEtapeApprobation, modifierEtapeApprobation, retirerEtapeApprobation, deplacerEtapeApprobation)',
    });
    fusionner(c, structuredClone(changements));
  },
  modifierEtapeApprobation(espace, { module, fonctionnalite, circuit, position, libelle, changements }) {
    const { etape } = etapeDe(espace, { module, fonctionnalite, circuit, position, libelle });
    verifierChangements(changements, ['label', 'approver', 'when', 'timeout', 'onTimeout', 'escalateTo'], 'd\'une étape d\'approbation');
    if (changements.label === null || changements.approver === null) echec('le libellé et l\'approbateur d\'une étape sont obligatoires', 'parametres-invalides');
    fusionner(etape, structuredClone(changements));
  },
  retirerEtapeApprobation(espace, { module, fonctionnalite, circuit, position, libelle }) {
    const { w, c } = etapeDe(espace, { module, fonctionnalite, circuit, position, libelle });
    if (c.steps.length === 1) {
      const citee = (w.transitions ?? []).filter((t) => t.approval === circuit).map((t) => `« ${t.label ?? t.id} »`);
      echec(`c'est la dernière étape du circuit « ${c.label ?? circuit} » : ${citee.length
        ? `retirez le circuit de la transition qui le cite (${citee.join(', ')}), puis supprimez le circuit`
        : 'supprimez plutôt le circuit'}`, 'derniere-etape');
    }
    c.steps.splice(position, 1);
  },
  deplacerEtapeApprobation(espace, { module, fonctionnalite, circuit, position, libelle, nouvellePosition }) {
    const { c } = etapeDe(espace, { module, fonctionnalite, circuit, position, libelle });
    if (!Number.isInteger(nouvellePosition) || nouvellePosition < 0 || nouvellePosition >= c.steps.length) {
      echec(`nouvelle position ${nouvellePosition} hors du circuit (0 à ${c.steps.length - 1})`, 'position-invalide');
    }
    if (nouvellePosition === position) echec('l\'étape est déjà à cette position', 'parametres-invalides');
    const [etape] = c.steps.splice(position, 1);
    c.steps.splice(nouvellePosition, 0, etape);
  },
  supprimerCircuit(espace, { module, fonctionnalite, circuit }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    const c = w.approvals?.[circuit];
    if (!c) echec(`le circuit d'approbation « ${circuit} » n'existe pas (${Object.keys(w.approvals ?? {}).join(', ') || 'aucun'})`, 'circuit-inconnu');
    const citee = (w.transitions ?? []).filter((t) => t.approval === circuit).map((t) => `« ${t.label ?? t.id} »`);
    if (citee.length) echec(`le circuit « ${c.label ?? circuit} » est cité par ${citee.length > 1 ? 'les transitions' : 'la transition'} ${citee.join(', ')} : retirez-l'en d'abord (modifierTransition, approval à null)`, 'circuit-utilise');
    delete w.approvals[circuit];
    if (!Object.keys(w.approvals).length) delete w.approvals;
  },
  modifierRole(espace, { module, role, changements }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`, 'role-inconnu');
    verifierChangements(changements, ['label', 'description'], 'd\'un rôle', {
      features: 'l\'accès à une fonctionnalité s\'accorde et se retire par accorderFonctionnalite et retirerFonctionnalite',
      entities: 'les droits sur une entité se modifient par modifierDroits et retirerDroits',
      settings: 'le droit sur un paramètre s\'accorde et se retire par accorderParametre et retirerParametre',
      scope: 'la portée se définit par definirPortee',
      for: 'la condition de rattachement se pose par conditionnerRole',
    });
    if (changements.label === null) echec('le libellé d\'un rôle est obligatoire', 'parametres-invalides');
    fusionner(r, structuredClone(changements));
  },
  supprimerRole(espace, { module, role }) {
    const doc = roles(espace, module);
    if (!doc.roles[role]) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`, 'role-inconnu');
    delete doc.roles[role];
  },
  modifierRoleApplication(espace, { role, changements, inclure = [], retirer = [] }) {
    const app = manifeste(espace);
    const r = app.roles?.[role];
    if (!r) echec(`le rôle applicatif « ${role} » n'existe pas (${Object.keys(app.roles ?? {}).join(', ') || 'aucun'})`, 'role-applicatif-inconnu');
    if (!Array.isArray(inclure) || !Array.isArray(retirer)) echec('inclure et retirer sont des listes de rôles de module (module:rôle)', 'parametres-invalides');
    if (changements === undefined && !inclure.length && !retirer.length) echec('précisez ce qui change : changements (label, description), inclure ou retirer', 'parametres-invalides');
    if (changements !== undefined) {
      verifierChangements(changements, ['label', 'description'], 'd\'un rôle applicatif', { includes: 'un rôle de module s\'inclut ou se retire par inclure et retirer' });
      if (changements.label === null) echec('le libellé d\'un rôle applicatif est obligatoire', 'parametres-invalides');
      fusionner(r, structuredClone(changements));
    }
    for (const x of retirer) {
      if (!(r.includes ?? []).includes(x)) echec(`le rôle applicatif « ${role} » n'inclut pas « ${x} »`, 'role-non-inclus');
      r.includes = r.includes.filter((y) => y !== x);
    }
    for (const x of inclure) {
      verifierRoleDeModule(espace, x);
      if (!(r.includes ??= []).includes(x)) r.includes.push(x);
    }
  },
  supprimerRoleApplication(espace, { role }) {
    const app = manifeste(espace);
    if (!app.roles?.[role]) echec(`le rôle applicatif « ${role} » n'existe pas (${Object.keys(app.roles ?? {}).join(', ') || 'aucun'})`, 'role-applicatif-inconnu');
    delete app.roles[role];
    if (!Object.keys(app.roles).length) delete app.roles;
  },
  modifierFonctionnalite(espace, { module, fonctionnalite, changements }) {
    const doc = espace.fichiers.get(`${dossierFonctionnalite(espace, module, fonctionnalite)}/feature.json`);
    if (!doc) echec(`la fonctionnalité « ${fonctionnalite} » n'a pas de feature.json`, 'fonctionnalite-inconnue');
    verifierChangements(changements, ['label', 'description'], 'd\'une fonctionnalité', {
      name: 'le nom d\'une fonctionnalité ne se change pas encore (renommage hors champ)',
      menu: 'une entrée de menu s\'ajoute par ajouterEntreeMenu',
      api: 'une API s\'ajoute par ajouterApi',
    });
    if (changements.label === null) echec('le libellé d\'une fonctionnalité est obligatoire', 'parametres-invalides');
    fusionner(doc, structuredClone(changements));
  },
  supprimerEcran(espace, { module, ecran }) {
    ecranDe(espace, module, ecran);
    const [[chemin]] = fichiersDesFonctionnalites(espace, module, new RegExp(`^screens/${ecran.replace(/[^a-z0-9-]/g, '')}\\.json$`));
    espace.fichiers.delete(chemin);
  },
  supprimerRegle(espace, { module, regle }) {
    const [chemin, , doc] = regleDe(espace, module, regle);
    delete doc.rules[regle];
    // rules.json demande au moins une règle : vide, le fichier est retiré.
    if (!Object.keys(doc.rules).length) espace.fichiers.delete(chemin);
  },
  modifierVersionCatalogue(espace, { dependance, version }) {
    const app = manifeste(espace);
    const declare = (app.modules?.catalog ?? []).find((c) => c?.name === dependance);
    if (!declare) echec(`« ${dependance} » n'est pas un module du catalogue déclaré par le projet (modules.catalog : ${(app.modules?.catalog ?? []).map((c) => c?.name).join(', ') || 'aucun'})`, 'module-inconnu');
    if (typeof version !== 'string' || !version.trim()) echec(`la version est obligatoire pour « ${dependance} », module du catalogue`, 'version-obligatoire');
    const d = lireCatalogueDisponible(espace.catalogue)[dependance];
    const contrainte = contrainteProposee(d?.version);
    if (d?.version && !respecte(d.version, version)) echec(`la contrainte « ${version} » n'admet pas la version de « ${dependance} » disponible au catalogue (${d.version})${contrainte ? ` : prenez « ${contrainte} »` : ''}`, 'version-non-satisfaite');
    if (declare.version === version) echec(`« ${dependance} » est déjà déclaré en « ${version} »`, 'parametres-invalides');
    declare.version = version;
    // La contrainte est écrite partout où elle figure : le dependsOn de chaque module local qui la porte.
    const modules = [];
    for (const local of app.modules?.local ?? []) {
      const dep = (espace.fichiers.get(`modules/${local}/module.json`)?.dependsOn ?? []).find((x) => x?.module === dependance);
      if (dep?.version === undefined) continue;
      dep.version = version;
      modules.push(local);
    }
    return modules.length ? { modules } : undefined;
  },
  ajouterExigence(espace, { identifiant, texte, note, position }) {
    verifierNumeroLibre(espace, identifiant);
    if (typeof texte !== 'string' || !texte.trim()) echec('le texte d\'une exigence est une phrase du besoin, non vide', 'parametres-invalides');
    if (note !== undefined && typeof note !== 'string') echec('la note est un texte', 'parametres-invalides');
    inserer(besoin(espace, { creer: true }).requirements, { id: identifiant, text: texte, ...(note ? { note } : {}) }, position);
  },
  modifierExigence(espace, { identifiant, changements }) {
    const e = exigenceDe(espace, identifiant);
    verifierChangements(changements, ['text', 'note'], 'd\'une exigence', {
      id: 'le numéro d\'une exigence ne change pas',
      realizedBy: 'un élément se lie et se délie par lierExigence et delierExigence',
      verifiedBy: 'un scénario se lie et se délie par lierExigence et delierExigence',
    });
    if (changements.text === null || (changements.text !== undefined && (typeof changements.text !== 'string' || !changements.text.trim()))) echec('le texte d\'une exigence est une phrase non vide', 'parametres-invalides');
    fusionner(e, structuredClone(changements));
  },
  lierExigence(espace, { identifiant, element, scenario }) {
    const e = exigenceDe(espace, identifiant);
    const { cle, valeur } = lienDExigence({ element, scenario });
    if (cle === 'realizedBy') verifierElementCite(espace, valeur);
    else verifierScenarioCite(espace, valeur);
    if ((e[cle] ?? []).includes(valeur)) echec(`l'exigence ${identifiant} est déjà liée à « ${valeur} »`, 'deja-lie');
    (e[cle] ??= []).push(valeur);
  },
  delierExigence(espace, { identifiant, element, scenario }) {
    const e = exigenceDe(espace, identifiant);
    const { cle, valeur } = lienDExigence({ element, scenario });
    if (!(e[cle] ?? []).includes(valeur)) echec(`l'exigence ${identifiant} n'est pas liée à « ${valeur} »`, 'lien-inconnu');
    e[cle] = e[cle].filter((x) => x !== valeur);
    if (!e[cle].length) delete e[cle];
  },
  ajouterHypothese(espace, { identifiant, texte, origine = 'analyst' }) {
    verifierNumeroLibre(espace, identifiant);
    if (typeof texte !== 'string' || !texte.trim()) echec('le texte d\'une hypothèse est une phrase non vide', 'parametres-invalides');
    if (!['analyst', 'assistant'].includes(origine)) echec('l\'origine d\'une hypothèse vaut analyst (l\'analyste) ou assistant', 'parametres-invalides');
    // Toujours « à confirmer » : confirmer ou rejeter reste une décision à part (confirmerHypothese, rejeterHypothese).
    (besoin(espace, { creer: true }).assumptions ??= []).push({ id: identifiant, text: texte, origin: origine, status: 'toConfirm' });
  },

  // ---- Documents, ressources, jetons et approbation (docs/conception-documents.md, section 11)
  nommerEtape(espace, { module, fonctionnalite, circuit, position, libelle, nom }) {
    const { w, c, etape } = etapeNommable(espace, { module, fonctionnalite, circuit, position, libelle });
    if (nom !== null && (typeof nom !== 'string' || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(nom))) {
      echec('le nom d\'une étape est en minuscules, chiffres et tirets (ex. chef, visa-magasin) ; null le retire', 'parametres-invalides');
    }
    if ((etape.name ?? null) === nom) echec(nom === null ? 'l\'étape n\'a pas de nom' : `l'étape s'appelle déjà « ${nom} »`, 'parametres-invalides');
    if (nom !== null && (c.steps ?? []).some((x, i) => i !== position && x.name === nom)) echec(`le circuit « ${c.label ?? circuit} » a déjà une étape « ${nom} »`, 'etape-en-double');
    // Les étapes ne se renomment pas avant le chantier 8 (décision 20) : l'historique garde le nom écrit au moment de
    // l'acte (step), et la source « step » d'un document le retrouve par égalité ; un nom changé perdrait les
    // décisions déjà consignées. Seuls restent « nommer une étape sans nom » et « retirer un nom que rien ne cite ».
    if (etape.name && nom !== null) {
      echec(`l'étape s'appelle déjà « ${etape.name} » : les étapes ne se renomment pas avant le chantier 8 (l'historique garde le nom écrit au moment de chaque décision)`, 'etape-nommee');
    }
    if (etape.name) {
      const cite = `${circuit}.${etape.name}`;
      const documents = espace.fichiers.get(`modules/${module}/documents.json`)?.documents ?? {};
      const citants = Object.entries(documents).filter(([, d]) => d.entity === w.entity && Object.values(d.fields ?? {}).some((x) => x.step === cite)).map(([n]) => n);
      if (citants.length) echec(`l'étape « ${cite} » est citée par ${citants.map((n) => `le document « ${n} »`).join(', ')} : déliez d'abord ces champs (les étapes ne se renomment pas encore)`, 'etape-citee');
    }
    if (nom === null) delete etape.name;
    else {
      // name juste avant label, comme dans les fichiers écrits à la main.
      const copie = { name: nom, ...Object.fromEntries(Object.entries(etape).filter(([k]) => k !== 'name')) };
      for (const k of Object.keys(etape)) delete etape[k];
      Object.assign(etape, copie);
    }
  },
  ajouterDocument(espace, { module, document: nom, label, description, entite: nomEntite, gabarit, specimens }) {
    exigerDocuments(espace, 'Un document');
    if (typeof nom !== 'string' || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(nom)) echec(`le nom de document « ${nom} » doit être en minuscules, chiffres et tirets (ex. bon-de-sortie)`, 'parametres-invalides');
    if (typeof label !== 'string' || !label.trim()) echec('le libellé d\'un document est un texte non vide', 'parametres-invalides');
    entite(espace, module, nomEntite);
    verifierGabarit(espace, module, gabarit);
    if (specimens !== undefined) verifierRegistre(espace, module, specimens);
    const [, doc] = documentsDuModule(espace, module, { creer: true });
    if (doc.documents[nom]) echec(`le module « ${module} » a déjà un document « ${nom} »`, 'document-existant');
    doc.documents[nom] = { label, ...(description ? { description } : {}), entity: nomEntite, template: gabarit, ...(specimens ? { specimens } : {}), fields: {} };
  },
  modifierDocument(espace, { module, document: nom, changements }) {
    const { d } = documentDe(espace, module, nom);
    verifierChangements(changements, ['label', 'description', 'template', 'specimens'], 'd\'un document', {
      entity: 'un document ne change pas d\'entité : supprimez-le puis ajoutez-en un autre',
      fields: 'un champ se lie par lierChampDeDocument et se délie par delierChampDeDocument',
      blank: 'un champ se laisse vide par laisserChampVide',
    });
    if (changements.label === null || (changements.label !== undefined && (typeof changements.label !== 'string' || !changements.label.trim()))) echec('le libellé d\'un document est un texte non vide', 'parametres-invalides');
    if (changements.template === null) echec('un document a toujours un gabarit : déposez-en un autre (deposerGabarit) puis citez-le', 'parametres-invalides');
    if (changements.template !== undefined) verifierGabarit(espace, module, changements.template);
    if (changements.specimens) { exigerDocuments(espace, 'Un registre de spécimens'); verifierRegistre(espace, module, changements.specimens); }
    fusionner(d, structuredClone(changements));
  },
  supprimerDocument(espace, { module, document: nom }) {
    const { chemin, doc } = documentDe(espace, module, nom);
    const usages = usagesDuDocument(espace, module, nom);
    if (usages.length) echec(`le document « ${nom} » est encore utilisé par ${usages.join(', ')} : retirez d'abord ces usages`, 'document-utilise');
    delete doc.documents[nom];
    if (!Object.keys(doc.documents).length) espace.fichiers.delete(chemin);
    // Ce qui n'existe que pour lui part avec lui : les autorisations des rôles et son approbation.
    const r = espace.fichiers.get(`modules/${module}/roles.json`);
    for (const role of Object.values(r?.roles ?? {})) {
      if (!Array.isArray(role.documents)) continue;
      role.documents = role.documents.filter((x) => x !== nom);
      if (!role.documents.length) delete role.documents;
    }
    const approbations = espace.fichiers.get(FICHIER_SIGNOFFS);
    if (approbations?.documents?.[`${module}:${nom}`]) {
      delete approbations.documents[`${module}:${nom}`];
      if (!Object.keys(approbations.documents).length) espace.fichiers.delete(FICHIER_SIGNOFFS);
    }
  },
  lierChampDeDocument(espace, { module, document: nom, champ, source }) {
    exigerDocuments(espace, 'Un champ de document');
    const { d } = documentDe(espace, module, nom);
    verifierNomDeChamp(champ);
    verifierSource(source);
    (d.fields ??= {})[champ] = structuredClone(source);
    if (Array.isArray(d.blank)) {
      d.blank = d.blank.filter((x) => x !== champ);
      if (!d.blank.length) delete d.blank;
    }
  },
  delierChampDeDocument(espace, { module, document: nom, champ }) {
    const { d } = documentDe(espace, module, nom);
    verifierNomDeChamp(champ);
    if (!Object.hasOwn(d.fields ?? {}, champ)) echec(`le champ « ${champ} » du document « ${nom} » n'est pas lié`, 'champ-non-lie');
    delete d.fields[champ];
  },
  laisserChampVide(espace, { module, document: nom, champ }) {
    // Écrit le document (blank) comme lierChampDeDocument : demande « documents » ; délier, un retrait, passe sans.
    exigerDocuments(espace, 'Un champ de document');
    const { d } = documentDe(espace, module, nom);
    verifierNomDeChamp(champ);
    if ((d.blank ?? []).includes(champ)) echec(`le champ « ${champ} » est déjà laissé vide`, 'deja-vide');
    if (d.fields) delete d.fields[champ];
    (d.blank ??= []).push(champ);
  },
  produireALaCloture(espace, { module, fonctionnalite, transition, document: nom, attribut }) {
    exigerDocuments(espace, 'Produire un document');
    const [, w] = workflowDe(espace, module, fonctionnalite);
    const t = transitionDe(w, transition, fonctionnalite);
    const { d } = documentDe(espace, module, nom);
    if (d.entity !== w.entity) echec(`le document « ${nom} » remplit « ${d.entity} », pas « ${w.entity} » (l'entité du cycle de vie)`, 'parametres-invalides');
    const a = entite(espace, module, w.entity).attributes?.[attribut];
    if (!a) echec(`« ${w.entity} » n'a pas d'attribut « ${attribut} » où joindre le document`, 'membre-inconnu');
    if (a.type !== 'file') echec(`« ${w.entity}.${attribut} » n'est pas un attribut de type fichier : le document figé y est joint`, 'attribut-incompatible');
    if ((t.onComplete ?? []).some((x) => x?.produce?.document === nom)) echec(`la transition « ${transition} » produit déjà « ${nom} »`, 'deja-produit');
    (t.onComplete ??= []).push({ produce: { document: nom, attachTo: attribut } });
  },
  retirerProductionALaCloture(espace, { module, fonctionnalite, transition, document: nom }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    const t = transitionDe(w, transition, fonctionnalite);
    const i = (t.onComplete ?? []).findIndex((x) => x?.produce?.document === nom);
    if (i < 0) echec(`la transition « ${transition} » ne produit pas « ${nom} »`, 'production-inconnue');
    t.onComplete.splice(i, 1);
    if (!t.onComplete.length) delete t.onComplete;
  },
  autoriserDocument(espace, { module, role, document: nom }) {
    exigerDocuments(espace, 'Autoriser un document');
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`, 'role-inconnu');
    documentDe(espace, module, nom);
    if ((r.documents ?? []).includes(nom)) echec(`le rôle « ${role} » obtient déjà « ${nom} »`, 'deja-autorise');
    (r.documents ??= []).push(nom);
  },
  retirerAutorisationDeDocument(espace, { module, role, document: nom }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`, 'role-inconnu');
    if (!(r.documents ?? []).includes(nom)) echec(`le rôle « ${role} » n'obtient pas « ${nom} »`, 'autorisation-inconnue');
    r.documents = r.documents.filter((x) => x !== nom);
    if (!r.documents.length) delete r.documents;
  },
  reserverAuRendu(espace, { module, entite: nomEntite, attribut, titulaire }) {
    exigerDocuments(espace, 'Un spécimen de signature');
    const e = entite(espace, module, nomEntite);
    const a = e.attributes?.[attribut];
    if (!a) echec(`« ${nomEntite} » n'a pas d'attribut « ${attribut} »`, 'membre-inconnu');
    if (a.type !== 'image') echec(`« ${nomEntite}.${attribut} » n'est pas une image : seul un attribut image devient un spécimen de signature`, 'attribut-incompatible');
    if (a.renderOnly) echec(`« ${nomEntite}.${attribut} » est déjà réservé au rendu`, 'deja-reserve');
    if (!Object.hasOwn(e.relations ?? {}, titulaire)) echec(`« ${nomEntite} » n'a pas de relation « ${titulaire} » vers le titulaire du spécimen`, 'membre-inconnu');
    a.renderOnly = { holder: titulaire };
  },
  leverReserveAuRendu(espace, { module, entite: nomEntite, attribut }) {
    const a = entite(espace, module, nomEntite).attributes?.[attribut];
    if (!a) echec(`« ${nomEntite} » n'a pas d'attribut « ${attribut} »`, 'membre-inconnu');
    if (!a.renderOnly) echec(`« ${nomEntite}.${attribut} » n'est pas réservé au rendu`, 'reserve-inconnue');
    const registre = `${nomEntite}.${attribut}`;
    const citants = Object.entries(espace.fichiers.get(`modules/${module}/documents.json`)?.documents ?? {}).filter(([, d]) => d.specimens === registre).map(([n]) => n);
    if (citants.length) echec(`« ${registre} » est le registre des spécimens de ${citants.map((n) => `« ${n} »`).join(', ')} : changez d'abord leur registre`, 'specimen-utilise');
    delete a.renderOnly;
  },
  // Références séquentielles (docs/conception-documents.md, sections 5 et 11 ; étape 8).
  definirReferenceSequentielle(espace, { module, entite: nomEntite, attribut, format }) {
    exigerSequences(espace, 'Une référence séquentielle');
    const e = entite(espace, module, nomEntite);
    const a = e.attributes?.[attribut];
    if (!a) echec(`« ${nomEntite} » n'a pas d'attribut « ${attribut} »`, 'membre-inconnu');
    if (a.type !== 'text') echec(`« ${nomEntite}.${attribut} » n'est pas un texte : une référence séquentielle est servie comme un texte`, 'attribut-incompatible');
    const empeche = [
      e.key === attribut && 'la clé métier de l\'entité',
      a.required && 'obligatoire (retirez required)',
      a.default !== undefined && 'doté d\'une valeur par défaut',
      a.computed !== undefined && 'calculé',
      // Le numéro attribué est validé comme toute valeur : un motif ou une longueur maximale le feraient refuser.
      a.pattern !== undefined && 'contraint par un motif (retirez pattern : le moteur écrit la valeur au format)',
      a.maxLength !== undefined && 'borné en longueur (retirez maxLength : le compteur n\'est jamais tronqué)',
    ].filter(Boolean);
    if (empeche.length) echec(`« ${nomEntite}.${attribut} » ne peut pas devenir une référence séquentielle : il est ${empeche.join(', ')}`, 'attribut-incompatible');
    const ecrivains = Object.entries(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {}).filter(([, r]) => r?.entities?.[nomEntite]?.attributes?.[attribut] === 'write').map(([n]) => n);
    if (ecrivains.length) echec(`« ${nomEntite}.${attribut} » est écrit par ${ecrivains.map((n) => `« ${n} »`).join(', ')} : seul le moteur écrit un numéro ; accordez read d'abord`, 'attribut-incompatible');
    // Transitions qui exigeraient ou écriraient l'attribut (requires, action set) : seul le moteur l'écrit.
    const ecritures = fichiersDesFonctionnalites(espace, module, /\.json$/)
      .filter(([, , doc]) => doc?.type === 'workflow' && doc.entity === nomEntite)
      .flatMap(([, fonctionnalite, doc]) => (doc.transitions ?? []).flatMap((t) => [
        (t.requires ?? []).includes(attribut) && `« ${fonctionnalite} / ${t.id} » l'exige (requires)`,
        (t.onComplete ?? []).some((x) => x?.set?.field === attribut) && `« ${fonctionnalite} / ${t.id} » l'écrit (set)`,
      ].filter(Boolean)));
    if (ecritures.length) echec(`« ${nomEntite}.${attribut} » ne peut pas devenir une référence séquentielle : ${ecritures.join(', ')} ; seul le moteur écrit un numéro, retirez d'abord ces écritures`, 'attribut-incompatible');
    const { probleme } = analyserFormat(format);
    if (probleme) echec(`format « ${format} » : ${probleme} (exemple : « DS-{year}-{n:4} »)`, 'format-invalide');
    if (a.sequence?.format === format) echec(`« ${nomEntite}.${attribut} » est déjà numéroté au format « ${format} »`, 'deja-defini');
    a.sequence = { format };
  },
  retirerReferenceSequentielle(espace, { module, entite: nomEntite, attribut }) {
    const a = entite(espace, module, nomEntite).attributes?.[attribut];
    if (!a) echec(`« ${nomEntite} » n'a pas d'attribut « ${attribut} »`, 'membre-inconnu');
    if (!a.sequence) echec(`« ${nomEntite}.${attribut} » n'est pas une référence séquentielle`, 'reference-sequentielle-inconnue');
    const lieux = attributionsDe(espace, module, nomEntite, attribut);
    if (lieux.length) echec(`« ${nomEntite}.${attribut} » est attribué par ${lieux.map((l) => `« ${l} »`).join(', ')} : retirez d'abord l'attribution (retirerAttributionDeReference)`, 'reference-attribuee');
    delete a.sequence;
  },
  attribuerReference(espace, { module, fonctionnalite, transition, attribut }) {
    exigerSequences(espace, 'Attribuer une référence');
    const [, w] = workflowDe(espace, module, fonctionnalite);
    const t = transitionDe(w, transition, fonctionnalite);
    const a = entite(espace, module, w.entity).attributes?.[attribut];
    if (!a) echec(`« ${w.entity} » n'a pas d'attribut « ${attribut} »`, 'membre-inconnu');
    if (!a.sequence) echec(`« ${w.entity}.${attribut} » n'est pas une référence séquentielle : définissez-la d'abord (definirReferenceSequentielle)`, 'attribut-incompatible');
    if ((t.onComplete ?? []).some((x) => x?.assign === attribut)) echec(`la transition « ${transition} » attribue déjà « ${attribut} »`, 'deja-attribue');
    // En tête des actions : le numéro est posé avant un document produit ou un événement émis par la même transition.
    (t.onComplete ??= []).unshift({ assign: attribut });
  },
  retirerAttributionDeReference(espace, { module, fonctionnalite, transition, attribut }) {
    const [, w] = workflowDe(espace, module, fonctionnalite);
    const t = transitionDe(w, transition, fonctionnalite);
    const i = (t.onComplete ?? []).findIndex((x) => x?.assign === attribut);
    if (i < 0) echec(`la transition « ${transition} » n'attribue pas « ${attribut} »`, 'attribution-inconnue');
    t.onComplete.splice(i, 1);
    if (!t.onComplete.length) delete t.onComplete;
  },
  deposerGabarit(espace, { module, depot, nom }) {
    exigerDocuments(espace, 'Un gabarit');
    mettreEnPlace(espace, { depot, sorte: 'gabarit', nom, module });
  },
  deposerLogo(espace, { depot, nom }) {
    const chemin = mettreEnPlace(espace, { depot, sorte: 'logo', nom });
    (manifeste(espace).designSystem ??= {}).logo = chemin;
  },
  deposerPolice(espace, { depot, nom }) {
    const chemin = mettreEnPlace(espace, { depot, sorte: 'police', nom });
    (manifeste(espace).designSystem ??= {}).font = chemin;
  },
  deposerFichierDEssai(espace, { module, depot, nom }) {
    mettreEnPlace(espace, { depot, sorte: 'fichier-d-essai', nom, module });
  },
  retirerRessource(espace, { chemin }) {
    if (typeof chemin !== 'string' || !sorteDeRessource(chemin)) echec(`« ${chemin} » n'est pas un emplacement de ressource`, 'emplacement-non-admis');
    if (!(espace.ressources ?? new Map()).has(chemin)) echec(`la ressource « ${chemin} » n'existe pas`, 'ressource-inconnue');
    const lieux = citationsDeRessource(espace, chemin);
    if (lieux.length) echec(`la ressource « ${chemin} » est encore citée par ${lieux.join(', ')}`, 'ressource-citee');
    espace.ressources.delete(chemin);
  },
  modifierSystemeDeDesign(espace, { changements }) {
    // logo et font : null retire la seule citation (le fichier reste, signalé ressource-orpheline jusqu'à
    // retirerRessource) ; une valeur se pose par deposerLogo ou deposerPolice, jamais ici.
    const retraits = changements && typeof changements === 'object' && !Array.isArray(changements)
      ? ['logo', 'font'].filter((k) => Object.hasOwn(changements, k) && changements[k] === null) : [];
    verifierChangements(changements, ['primaryColor', 'secondaryColor', ...retraits], 'du système de design', {
      logo: 'le logo se dépose par deposerLogo (null retire le logo)',
      font: 'la police se dépose par deposerPolice (null revient à la police par défaut, DejaVu Sans)',
      theme: 'le thème relève du chantier 16 (thème et design des cibles)',
    });
    for (const [cle, v] of Object.entries(changements)) {
      if (retraits.includes(cle)) {
        if (manifeste(espace).designSystem?.[cle] === undefined) echec(cle === 'logo' ? 'le thème n\'a pas de logo' : 'le thème n\'a pas de police déclarée', 'parametres-invalides');
        continue;
      }
      if (v !== null && (typeof v !== 'string' || !COULEUR.test(v))) echec(`« ${cle} » est une couleur #RRGGBB (ex. #0B3D6E) ; null la retire`, 'parametres-invalides');
    }
    const app = manifeste(espace);
    const ds = (app.designSystem ??= {});
    fusionner(ds, structuredClone(changements));
    if (!Object.keys(ds).length) delete app.designSystem;
  },
  approuverDocument(espace, { document: refDoc, scenario, enregistrement, persona, valeurs, empreintes, par, instant }) {
    exigerDocuments(espace, 'Approuver un document');
    if (typeof refDoc !== 'string' || !refDoc.includes(':')) echec('le document se cite par « module:nom »', 'parametres-invalides');
    const [module, nom] = refDoc.split(':');
    documentDe(espace, module, nom);
    if (typeof scenario !== 'string' || !scenario.includes(':')) echec('le scénario se cite par « module:identifiant »', 'parametres-invalides');
    const [moduleScenario, idScenario] = scenario.split(':');
    const sc = fichiersDesFonctionnalites(espace, moduleScenario, /^scenarios\.json$/).flatMap(([, , doc]) => doc.scenarios ?? []).find((x) => x.id === idScenario);
    if (!sc) echec(`le scénario « ${idScenario} » n'existe pas dans le module « ${moduleScenario} »`, 'scenario-inconnu');
    if (sc.holdout) echec(`le scénario « ${scenario} » est tenu à l'écart : il ne sert pas à approuver un rendu`, 'scenario-tenu-a-l-ecart');
    if (!(sc.steps ?? []).some((e) => e?.create && e.name === enregistrement)) echec(`le scénario « ${scenario} » ne nomme aucun enregistrement « ${enregistrement} » (name d'une étape create)`, 'parametres-invalides');
    if (!espace.fichiers.get('trial.json')?.personas?.[persona]) echec(`le persona « ${persona} » n'existe pas`, 'parametres-invalides');
    verifierObjet(valeurs, 'les valeurs canoniques', 'parametres-invalides');
    verifierObjet(empreintes, 'les empreintes', 'parametres-invalides');
    if (typeof par !== 'string' || !par.trim()) echec('l\'approbation porte le nom de l\'analyste qui approuve (par)', 'parametres-invalides');
    if (typeof instant !== 'string' || Number.isNaN(Date.parse(instant))) echec('l\'approbation porte son instant (ISO 8601)', 'parametres-invalides');
    if (!espace.fichiers.has(FICHIER_SIGNOFFS)) espace.fichiers.set(FICHIER_SIGNOFFS, { $schema: SCHEMA_SIGNOFFS, documents: {} });
    const doc = espace.fichiers.get(FICHIER_SIGNOFFS);
    (doc.documents ??= {})[refDoc] = {
      scenario, record: enregistrement, persona,
      template: empreintes.template, element: empreintes.element, font: empreintes.font ?? null,
      values: structuredClone(valeurs), by: par.trim(), at: instant,
    };
  },

  // ---- Reprise de données (docs/conception-reprise.md, section 13 ; étape 5) : dix-neuf opérations, liste fermée.
  // Une reprise naît avec une première colonne (columns a au moins une entrée, imports.schema.json) ; la dernière ne se
  // délie pas (derniere-colonne), comme la dernière étape d'un circuit.
  ajouterReprise(espace, { module, reprise: nom, label, description, entite: ref, source, colonne, membre }) {
    exigerImport(espace, 'Une reprise');
    if (typeof nom !== 'string' || !NOM_DE_REPRISE.test(nom)) echec(`le nom de reprise « ${nom} » doit être en minuscules, chiffres et tirets (ex. demandes)`, 'parametres-invalides');
    if (typeof label !== 'string' || !label.trim()) echec('le libellé d\'une reprise est un texte non vide', 'parametres-invalides');
    if (description !== undefined && typeof description !== 'string') echec('la description d\'une reprise est un texte', 'parametres-invalides');
    const visee = entiteDeReprise(espace, module, ref);
    verifierObjet(source, 'la source', 'parametres-invalides');
    verifierFragment('source', source, 'la source');
    verifierEntete(colonne, 'la première colonne');
    membreReprenable(visee, membre);
    const [, doc] = importsDuModule(espace, module, { creer: true });
    if (doc.imports[nom]) echec(`le module « ${module} » a déjà une reprise « ${nom} »`, 'reprise-existante');
    doc.imports[nom] = { label, ...(description ? { description } : {}), entity: ref, source: structuredClone(source), columns: { [colonne]: { member: membre } } };
  },
  modifierReprise(espace, { module, reprise: nom, changements }) {
    const { r } = repriseDe(espace, module, nom);
    verifierChangements(changements, ['label', 'description', 'source', 'match', 'onExisting'], 'd\'une reprise', {
      entity: 'une reprise ne change pas d\'entité : supprimez-la puis ajoutez-en une autre',
      columns: 'une colonne se lie par lierColonne et se délie par delierColonne',
      constants: 'une valeur fixe se pose par fixerValeur et se retire par retirerValeurFixe',
      states: 'un état s\'admet par admettreEtat et se retire par retirerEtat',
      openCircuits: 'les circuits s\'ouvrent par ouvrirCircuitsALaReprise',
      exempt: 'une exemption se déclare par exempterDeControle et se lève par leverExemption',
      lines: 'une composition se lie par lierLignesDeComposition',
    });
    const c = changements;
    if (c.label === null || (c.label !== undefined && (typeof c.label !== 'string' || !c.label.trim()))) echec('le libellé d\'une reprise est un texte non vide', 'parametres-invalides');
    if (c.description !== undefined && c.description !== null && typeof c.description !== 'string') echec('la description d\'une reprise est un texte (null la retire)', 'parametres-invalides');
    if (c.source === null) echec('une reprise a toujours une source (csv ou xlsx)', 'parametres-invalides');
    if (c.source !== undefined) {
      verifierObjet(c.source, 'la source', 'parametres-invalides');
      verifierFragment('source', c.source, 'la source');
      if (r.lines && c.source.format !== 'xlsx') echec('la reprise lit ses lignes de composition d\'une seconde feuille : sa source reste un xlsx (délier d\'abord la composition, delierLignesDeComposition)', 'lignes-sur-csv');
    }
    if (c.onExisting !== undefined && c.onExisting !== null && !['reject', 'update'].includes(c.onExisting)) echec('onExisting vaut reject (refuser une ligne qui existe déjà, par défaut) ou update (la modifier)', 'parametres-invalides');
    if (c.match !== undefined && c.match !== null) {
      if (!Array.isArray(c.match) || !c.match.length || new Set(c.match).size !== c.match.length) echec('l\'identité est une liste de membres distincts (null revient à la clé métier)', 'parametres-invalides');
      const visee = entiteDeReprise(espace, module, r.entity);
      for (const m of c.match) if (!Object.hasOwn(visee.entite.attributes ?? {}, m) && !Object.hasOwn(visee.entite.relations ?? {}, m)) echec(`« ${visee.nom} » n'a pas d'attribut ni de relation « ${m} »`, 'membre-inconnu');
    }
    if (c.match === null && r.lines && !entiteDeReprise(espace, module, r.entity).entite.key) echec('la composition désigne son parent par l\'identité : elle reste déclarée tant que des lignes sont liées', 'parametres-invalides');
    fusionner(r, structuredClone(c));
  },
  supprimerReprise(espace, { module, reprise: nom }) {
    const { chemin, doc } = repriseDe(espace, module, nom);
    const usages = usagesDeLaReprise(espace, module, nom);
    if (usages.length) echec(`la reprise « ${nom} » est encore utilisée par ${usages.join(', ')} : retirez d'abord ces usages`, 'reprise-utilisee');
    delete doc.imports[nom];
    if (!Object.keys(doc.imports).length) espace.fichiers.delete(chemin);
    // Ce qui n'existe que pour elle part avec elle : la rubrique imports des rôles du module.
    for (const role of Object.values(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {})) {
      if (!Array.isArray(role.imports)) continue;
      role.imports = role.imports.filter((x) => x !== nom);
      if (!role.imports.length) delete role.imports;
    }
  },
  lierColonne(espace, { module, reprise: nom, colonne, membre, formats }) {
    exigerImport(espace, 'Une colonne de reprise');
    const { r } = repriseDe(espace, module, nom);
    verifierEntete(colonne);
    const visee = entiteDeReprise(espace, module, r.entity);
    const t = membreReprenable(visee, membre);
    const deja = reprisPar(r, membre);
    if (deja?.ou === 'colonne' && deja.entete !== colonne) echec(`« ${membre} » est déjà repris par la colonne « ${deja.entete} »`, 'membre-deja-repris');
    if (deja?.ou === 'constante') echec(`« ${membre} » a une valeur fixe : retirez-la d'abord (retirerValeurFixe)`, 'membre-deja-repris');
    const options = verifierFormatsDeColonne(t, formats, r.source?.format === 'csv' ? (r.source.separator ?? ';') : null);
    const avant = r.columns?.[colonne];
    // La table des valeurs reste quand la colonne garde son membre ; elle se refait par definirCorrespondanceDeValeurs.
    const values = avant?.member === membre && avant.values ? { values: avant.values } : {};
    (r.columns ??= {})[colonne] = { member: membre, ...options, ...values };
  },
  delierColonne(espace, { module, reprise: nom, colonne }) {
    const { r } = repriseDe(espace, module, nom);
    verifierEntete(colonne);
    const c = r.columns?.[colonne];
    if (!c) echec(`la reprise « ${nom} » n'a pas de colonne « ${colonne} »`, 'colonne-inconnue');
    if (Object.keys(r.columns).length === 1) echec(`« ${colonne} » est la dernière colonne de la reprise « ${nom} » : une reprise lit au moins une colonne (supprimez plutôt la reprise)`, 'derniere-colonne');
    const lieux = citationsDuMembre(r, c.member);
    if (r.lines?.parent === colonne) lieux.push('la colonne parent des lignes de composition');
    if (lieux.length) echec(`la colonne « ${colonne} » (« ${c.member} ») est citée par ${lieux.join(', ')} : retirez d'abord ces citations`, 'colonne-citee');
    delete r.columns[colonne];
  },
  definirCorrespondanceDeValeurs(espace, { module, reprise: nom, colonne, valeurs }) {
    const { r } = repriseDe(espace, module, nom);
    verifierEntete(colonne);
    const c = r.columns?.[colonne];
    if (!c) echec(`la reprise « ${nom} » n'a pas de colonne « ${colonne} »`, 'colonne-inconnue');
    if (valeurs === null) {
      if (!c.values) echec(`la colonne « ${colonne} » n'a pas de table des valeurs`, 'parametres-invalides');
      delete c.values;
      return;
    }
    exigerImport(espace, 'Une table des valeurs');
    verifierObjet(valeurs, 'la table des valeurs (texte du fichier → code)', 'parametres-invalides');
    if (!Object.keys(valeurs).length) echec('la table des valeurs a au moins une entrée (null la retire)', 'parametres-invalides');
    const t = membreReprenable(entiteDeReprise(espace, module, r.entity), c.member);
    if (t.type !== 'enum' && t.type !== 'state') echec(`« ${c.member} » n'est ni une énumération ni un état : une table des valeurs ne vaut que pour eux`, 'membre-incompatible');
    for (const [texte, code] of Object.entries(valeurs)) {
      if (!texte) echec('un texte du fichier est non vide', 'parametres-invalides');
      if (!t.codes.includes(code)) echec(`« ${code} » (pour « ${texte} ») n'est pas une valeur de « ${c.member} » (${t.codes.join(', ')})`, 'code-inconnu');
    }
    c.values = structuredClone(valeurs);
  },
  fixerValeur(espace, { module, reprise: nom, membre, valeur }) {
    exigerImport(espace, 'Une valeur fixe');
    const { r } = repriseDe(espace, module, nom);
    const t = membreReprenable(entiteDeReprise(espace, module, r.entity), membre);
    const deja = reprisPar(r, membre);
    if (deja?.ou === 'colonne') echec(`« ${membre} » est repris par la colonne « ${deja.entete} » : déliez-la d'abord (delierColonne)`, 'membre-deja-repris');
    if (!['string', 'number', 'boolean'].includes(typeof valeur)) echec('une valeur fixe est un texte, un nombre ou un booléen', 'parametres-invalides');
    const probleme = problemeDeValeurFixe(t, valeur);
    if (probleme) echec(`« ${membre} » : ${probleme}`, t.type === 'enum' || t.type === 'state' ? 'code-inconnu' : 'valeur-invalide');
    (r.constants ??= {})[membre] = valeur;
  },
  retirerValeurFixe(espace, { module, reprise: nom, membre }) {
    const { r } = repriseDe(espace, module, nom);
    if (!Object.hasOwn(r.constants ?? {}, membre)) echec(`la reprise « ${nom} » ne fixe pas « ${membre} »`, 'valeur-fixe-inconnue');
    const lieux = citationsDuMembre(r, membre);
    if (lieux.length) echec(`« ${membre} » est cité par ${lieux.join(', ')} : retirez d'abord ces citations`, 'valeur-fixe-citee');
    delete r.constants[membre];
    if (!Object.keys(r.constants).length) delete r.constants;
  },
  admettreEtat(espace, { module, reprise: nom, membre, etat }) {
    exigerImport(espace, 'Un état admis');
    const { r } = repriseDe(espace, module, nom);
    const visee = entiteDeReprise(espace, module, r.entity);
    const etats = etatsDeLEntite(visee);
    if (!etats.has(membre)) echec(`« ${membre} » n'est pas le membre d'état d'un cycle de vie de « ${visee.nom} »`, 'membre-incompatible');
    if (!reprisPar(r, membre)) echec(`« ${membre} » n'est repris ni en colonne ni en constante : liez d'abord sa colonne (lierColonne)`, 'membre-non-repris');
    const { codes, attente } = etats.get(membre);
    if (!codes.has(etat)) echec(`« ${etat} » n'est pas un état du cycle de vie (${[...codes].join(', ')})`, 'etat-inconnu');
    if ((r.states?.[membre] ?? []).includes(etat)) echec(`« ${etat} » est déjà admis`, 'deja-admis');
    if (attente.has(etat) && !r.openCircuits) echec(`« ${etat} » est l'état de départ d'une transition à approbation : ouvrez d'abord les circuits à la reprise, avec leur auteur (ouvrirCircuitsALaReprise)`, 'etat-d-attente');
    ((r.states ??= {})[membre] ??= []).push(etat);
  },
  retirerEtat(espace, { module, reprise: nom, membre, etat }) {
    const { r } = repriseDe(espace, module, nom);
    const admis = r.states?.[membre] ?? [];
    if (!admis.includes(etat)) echec(`« ${etat} » n'est pas admis pour « ${membre} »`, 'etat-non-admis');
    if (admis.length === 1 && reprisPar(r, membre)) echec(`« ${etat} » est le dernier état admis de « ${membre} », encore repris : déliez d'abord sa colonne ou sa valeur fixe`, 'dernier-etat');
    r.states[membre] = admis.filter((x) => x !== etat);
    if (!r.states[membre].length) delete r.states[membre];
    if (!Object.keys(r.states).length) delete r.states;
  },
  ouvrirCircuitsALaReprise(espace, { module, reprise: nom, auteur }) {
    exigerImport(espace, 'Ouvrir les circuits à la reprise');
    const { r } = repriseDe(espace, module, nom);
    const visee = entiteDeReprise(espace, module, r.entity);
    const relation = visee.entite.relations?.[auteur];
    const utilisateurs = manifeste(espace).auth?.user?.entity ?? null;
    const cible = relation ? (String(relation.target).includes(':') ? relation.target : `${visee.moduleEntite}:${relation.target}`) : null;
    if (!relation) echec(`« ${auteur} » n'est pas une relation de « ${visee.nom} »`, 'auteur-invalide');
    if (!A_UN.has(relation.kind) || !utilisateurs || cible !== utilisateurs) echec(`« ${auteur} » ne mène pas à un enregistrement de l'entité des utilisateurs (${utilisateurs ?? 'auth.user absent'})`, 'auteur-invalide');
    if (relation.required !== true) echec(`« ${auteur} » est facultative dans « ${visee.nom} » : l'auteur d'un circuit ouvert, écarté de ses approbateurs, est une relation obligatoire`, 'auteur-invalide');
    if (!reprisPar(r, auteur)) echec(`« ${auteur} » n'est repris ni en colonne ni en constante : l'auteur d'un circuit ouvert vient du fichier`, 'membre-non-repris');
    if (r.openCircuits?.author === auteur) echec(`les circuits s'ouvrent déjà avec « ${auteur} » pour auteur`, 'deja-ouvert');
    r.openCircuits = { author: auteur };
  },
  nePasOuvrirCircuitsALaReprise(espace, { module, reprise: nom }) {
    const { r } = repriseDe(espace, module, nom);
    if (!r.openCircuits) echec(`la reprise « ${nom} » n'ouvre pas de circuits`, 'circuits-non-ouverts');
    const visee = entiteDeReprise(espace, module, r.entity);
    const attente = [...etatsDeLEntite(visee)].flatMap(([membre, { attente: a }]) => (r.states?.[membre] ?? []).filter((c) => a.has(c)));
    if (attente.length) echec(`${attente.map((c) => `« ${c} »`).join(', ')} : état d'attente admis, dont les circuits s'ouvrent à la reprise ; retirez-le d'abord (retirerEtat)`, 'etat-d-attente');
    delete r.openCircuits;
  },
  exempterDeControle(espace, { module, reprise: nom, membre, regle }) {
    exigerImport(espace, 'Une exemption');
    if ((membre === undefined) === (regle === undefined)) echec('une exemption porte sur un membre (notInPast) ou sur une règle validation, l\'un ou l\'autre', 'parametres-invalides');
    const { r } = repriseDe(espace, module, nom);
    const visee = entiteDeReprise(espace, module, r.entity);
    if (!visee.locale) echec(`« ${r.entity} » est l'entité d'une dépendance : aucune exemption n'est admise, tous les contrôles du module fournisseur s'appliquent`, 'exemption-sur-dependance');
    if (membre !== undefined) {
      const a = visee.entite.attributes?.[membre];
      if (!a && !visee.entite.relations?.[membre]) echec(`« ${visee.nom} » n'a pas d'attribut ni de relation « ${membre} »`, 'membre-inconnu');
      if (!a?.notInPast) echec(`« ${membre} » ne porte pas notInPast : l'exemption est sans objet`, 'exemption-sans-objet');
      if (!reprisPar(r, membre)) echec(`« ${membre} » n'est repris ni en colonne ni en constante : l'exemption est sans objet`, 'membre-non-repris');
      if ((r.exempt?.notInPast ?? []).includes(membre)) echec(`« ${membre} » est déjà exempté de notInPast`, 'deja-exempte');
      ((r.exempt ??= {}).notInPast ??= []).push(membre);
      return;
    }
    regleDe(espace, module, regle);
    if (!reglesDeValidation(espace, module, visee.nom).includes(regle)) echec(`« ${regle} » n'est pas une règle validation de « ${visee.nom} »`, 'exemption-sans-objet');
    if ((r.exempt?.rules ?? []).includes(regle)) echec(`la règle « ${regle} » est déjà exemptée`, 'deja-exempte');
    ((r.exempt ??= {}).rules ??= []).push(regle);
  },
  leverExemption(espace, { module, reprise: nom, membre, regle }) {
    if ((membre === undefined) === (regle === undefined)) echec('une exemption se désigne par son membre ou par sa règle, l\'un ou l\'autre', 'parametres-invalides');
    const { r } = repriseDe(espace, module, nom);
    const [cle, valeur] = membre !== undefined ? ['notInPast', membre] : ['rules', regle];
    if (!(r.exempt?.[cle] ?? []).includes(valeur)) echec(`la reprise « ${nom} » n'exempte pas « ${valeur} »`, 'exemption-inconnue');
    retirerDeLExemption(r, cle, valeur);
  },
  lierLignesDeComposition(espace, { module, reprise: nom, relation, feuille, parent, colonnes, ligneDEntete }) {
    exigerImport(espace, 'Des lignes de composition');
    const { r } = repriseDe(espace, module, nom);
    if (r.source?.format !== 'xlsx') echec('une composition se reprend d\'une seconde feuille : seule une source xlsx a des lignes de composition', 'lignes-sur-csv');
    const visee = entiteDeReprise(espace, module, r.entity);
    const rel = visee.entite.relations?.[relation];
    if (!rel) echec(`« ${visee.nom} » n'a pas de relation « ${relation} »`, 'membre-inconnu');
    if (!rel.composition) echec(`« ${relation} » n'est pas une composition de « ${visee.nom} »`, 'membre-incompatible');
    if (typeof feuille !== 'string' || !feuille) echec('précisez la feuille des lignes (son nom dans le classeur)', 'parametres-invalides');
    if (ligneDEntete !== undefined && (!Number.isInteger(ligneDEntete) || ligneDEntete < 1 || ligneDEntete > 1000)) echec('la ligne d\'en-tête est un numéro de 1 à 1000', 'parametres-invalides');
    verifierEntete(parent, 'la colonne parent');
    if (!r.columns?.[parent]) echec(`la colonne parent « ${parent} » n'est pas une colonne de la première feuille : elle porte l'identité du parent`, 'colonne-inconnue');
    verifierObjet(colonnes, 'colonnes (en-tête → membre de la ligne)', 'parametres-invalides');
    if (!Object.keys(colonnes).length) echec('les lignes lisent au moins une colonne', 'parametres-invalides');
    const enfant = cibleDeLaComposition(visee, rel);
    const etats = etatsDeLEntite(enfant);
    const vus = new Set();
    const lues = {};
    for (const [entete, m] of Object.entries(colonnes)) {
      verifierEntete(entete);
      if (entete === parent) echec(`« ${entete} » est la colonne parent : elle ne se lie à aucun membre de la ligne`, 'parametres-invalides');
      membreReprenable(enfant, m, etats);
      if (m === rel.inverse) echec(`« ${m} » est la relation vers le parent : la ligne de la première feuille la remplit`, 'membre-non-reprenable');
      if (vus.has(m)) echec(`« ${m} » est repris par deux colonnes`, 'membre-deja-repris');
      vus.add(m);
      lues[entete] = { member: m };
    }
    r.lines = { relation, entity: rel.target, sheet: feuille, ...(ligneDEntete !== undefined ? { headerRow: ligneDEntete } : {}), parent, columns: lues };
  },
  delierLignesDeComposition(espace, { module, reprise: nom }) {
    const { r } = repriseDe(espace, module, nom);
    if (!r.lines) echec(`la reprise « ${nom} » ne lie pas de lignes de composition`, 'lignes-non-liees');
    delete r.lines;
  },
  autoriserReprise(espace, { module, role, reprise: nom }) {
    exigerImport(espace, 'Autoriser une reprise');
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`, 'role-inconnu');
    const { r: reprise } = repriseDe(espace, module, nom);
    const raisons = restrictionsDuRole(r, entiteDeReprise(espace, module, reprise.entity));
    if (raisons.length) echec(`le rôle « ${role} » ne peut pas lancer une reprise : ${raisons.join(', ')} (un rôle de reprise est sans for, de portée all et sans filtre sur l'entité visée)`, 'role-restreint');
    if ((r.imports ?? []).includes(nom)) echec(`le rôle « ${role} » lance déjà « ${nom} »`, 'deja-autorise');
    (r.imports ??= []).push(nom);
  },
  retirerAutorisationDeReprise(espace, { module, role, reprise: nom }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`, 'role-inconnu');
    if (!(r.imports ?? []).includes(nom)) echec(`le rôle « ${role} » ne lance pas « ${nom} »`, 'autorisation-inconnue');
    r.imports = r.imports.filter((x) => x !== nom);
    if (!r.imports.length) delete r.imports;
  },
  deposerFichierDImport(espace, { module, depot, nom }) {
    exigerImport(espace, 'Un fichier d\'import d\'essai');
    mettreEnPlace(espace, { depot, sorte: 'fichier-d-import', nom, module });
  },

  // ---- Migration des éléments d'un type vers sa version courante (section 15) : tracée, comme un renommage.
  migrerElements(espace, { module, type }) {
    return migrerElementsDuType(espace, tableDesTypes(espace.catalogue), { module, type });
  },

  // Opérations génériques, pour ce qui n'a pas d'opération typée (cas rares : préférer les opérations typées).
  // Elles n'écrivent pas elementTypes d'un module.json : il désigne du code exécuté par l'outillage (section 6.4
  // de docs/conception-primitives.md) ; ni activations d'app.json, ni un module du catalogue porteur d'un bloc
  // activation dans modules.catalog : activerCapacite et desactiverCapacite (docs/conception-capacites.md, section 9).
  ajouter(espace, { fichier, chemin, valeur }) {
    refuserApprobationGenerique(fichier);
    if (!cheminDeProjetValide(fichier)) echec(`« ${fichier} » n'est pas un fichier de métadonnées du projet (chemin relatif, sans « .. » ni dossier caché, extension .json)`);
    refuserTypesDElements(espace, fichier, chemin, valeur);
    avecGardeDesCapacites(espace, fichier, () => {
      if (!espace.fichiers.has(fichier)) {
        if (chemin !== '') echec(`le fichier « ${fichier} » n'existe pas`);
        espace.fichiers.set(fichier, structuredClone(valeur));
        return;
      }
      ajouter(espace.fichiers.get(fichier), segments(chemin), structuredClone(valeur));
    });
  },
  remplacer(espace, { fichier, chemin, valeur }) {
    refuserApprobationGenerique(fichier);
    if (!espace.fichiers.has(fichier)) echec(`le fichier « ${fichier} » n'existe pas`);
    refuserTypesDElements(espace, fichier, chemin, valeur);
    avecGardeDesCapacites(espace, fichier, () => {
      if (chemin === '') espace.fichiers.set(fichier, structuredClone(valeur));
      else remplacer(espace.fichiers.get(fichier), segments(chemin), structuredClone(valeur));
    });
  },
  supprimer(espace, { fichier, chemin }) {
    refuserApprobationGenerique(fichier);
    if (!espace.fichiers.has(fichier)) echec(`le fichier « ${fichier} » n'existe pas`);
    avecGardeDesCapacites(espace, fichier, () => {
      if (chemin === '') espace.fichiers.delete(fichier);
      else supprimer(espace.fichiers.get(fichier), segments(chemin));
    });
  },
};

/** Noms des opérations disponibles. */
export const NOMS_OPERATIONS = Object.keys(OPERATIONS);

/**
 * Applique des opérations sur une copie de l'espace, dans l'ordre. Tout ou rien : à la première
 * opération impossible, une ErreurEdition est levée (avec l'indice de l'opération) et rien n'est gardé.
 * Renvoie { espace, journal } ; le journal garde chaque opération et, pour un renommage, la liste
 * des modifications faites.
 */
export function appliquerOperations(espace, operations) {
  const copie = clonerEspace(espace);
  const journal = [];
  const table = tableDesTypes(copie.catalogue);
  operations.forEach((operation, indice) => {
    try {
      // Opérations du noyau, puis opérations apportées par les types du catalogue (« job.planifier »), résolues
      // dans l'état cumulé de la proposition (dépendance déclarée du module visé).
      const noyau = Object.hasOwn(OPERATIONS, operation?.op ?? '');
      const deType = noyau ? null : operationDeType(table, copie, operation);
      const appliquer = deType ? (esp, op) => appliquerOperationDeType(esp, deType, op, table) : noyau ? OPERATIONS[operation.op] : null;
      if (!appliquer) throw new ErreurEdition(`opération inconnue : « ${operation?.op} »`, { code: 'operation-inconnue' });
      journal.push({ operation, ...(appliquer(copie, operation) ?? {}) });
    } catch (e) {
      throw new ErreurEdition(e.message, { operation, indice, code: e.code, champ: e.champ });
    }
  });
  return { espace: copie, journal };
}

const cleAnomalie = (a) => `${a.gravite}|${a.code}|${a.fichier}|${a.chemin}|${a.message}`;

/**
 * Prépare une proposition : applique les opérations sur une copie, valide avant et après, et calcule
 * les changements (comparaison sémantique, résumés en français) et les anomalies introduites ou corrigées.
 * L'espace d'origine n'est pas modifié ; c'est à l'appelant d'accepter (garder `espace`) ou non.
 */
export async function proposer(espace, operations) {
  const { espace: apres, journal } = appliquerOperations(espace, operations);
  const [avantValidation, apresValidation] = await Promise.all([validerEspace(espace), validerEspace(apres)]);
  const avantCles = new Set(avantValidation.anomalies.map(cleAnomalie));
  const apresCles = new Set(apresValidation.anomalies.map(cleAnomalie));
  return {
    espace: apres,
    journal,
    changements: comparer(espace, apres, { journal }),
    valide: apresValidation.valide,
    anomalies: apresValidation.anomalies,
    introduites: apresValidation.anomalies.filter((a) => !avantCles.has(cleAnomalie(a))),
    corrigees: avantValidation.anomalies.filter((a) => !apresCles.has(cleAnomalie(a))),
  };
}
