// Opérations d'édition typées sur un espace de travail (voir docs/edition.md). Les opérations sont des
// objets JSON sérialisables : ce sont elles que produisent les vues du studio, les correctifs rapides
// et l'assistant IA (sous forme d'appels d'outils). Elles ne s'appliquent qu'aux modules locaux.
import { cheminDeProjetValide, clonerEspace, validerEspace } from './espace.js';
import { lecturesDuParametre, renommerDansEspace } from './references.js';
import { segments, lire as lirePointeur, ajouter, remplacer, supprimer } from './pointeurs.js';
import { comparer } from './comparaison.js';
import { decrireLieu, estNoeud, lecteurEspace, proprietesNoeud } from './lieux.js';
import { pointeur } from './anomalies.js';
import { ajvPartage } from './schemas.js';
import { appliquerOperationDeType, elementDuModule, migrerElementsDuType, operationDeType, tableDesTypes } from './operations-types.js';
import { CAPACITES_DU_NOYAU, NOTIONS_DU_COEUR, capaciteActive, contrainteProposee } from './capacites.js';
import { lireCatalogueDisponible } from './projet.js';
import { respecte } from './versions.js';

/** Erreur levée quand une opération ne peut pas s'appliquer ; le message est destiné à l'analyste. */
/**
 * Erreur levée quand une opération ne peut pas s'appliquer ; le message est destiné à l'analyste. `code`
 * (facultatif) identifie le motif pour les opérations qui en déclarent (événements, abonnements, API,
 * simulations, opérations des types, migrations : docs/edition.md).
 */
export class ErreurEdition extends Error {
  constructor(message, { operation, indice, code } = {}) {
    super(message);
    this.name = 'ErreurEdition';
    this.operation = operation;
    this.indice = indice;
    if (code) this.code = code;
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
  if (!e) echec(`l'entité « ${nom} » n'existe pas dans le module « ${module} »`);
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
  if (!doc) echec(`le module « ${module} » n'a pas de roles.json`);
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
  if (!trouves.length) echec(`l'écran « ${ecran} » n'existe pas dans le module « ${module} »`);
  return trouves[0][2];
}

/** Composant d'un écran désigné par un pointeur JSON (« /content/1/card/content/0 ») : [liste qui le contient, indice]. */
function composantDe(doc, pointeurComposant, ecran) {
  const s = segmentsSurs(pointeurComposant);
  if (!s.length) echec('le chemin d\'un composant ne peut pas être vide (c\'est l\'écran lui-même)');
  const liste = lirePointeur(doc, s.slice(0, -1));
  const i = Number(s.at(-1));
  if (!Array.isArray(liste) || !Number.isInteger(i) || !estNoeud(liste[i])) echec(`aucun composant en « ${pointeurComposant} » dans l'écran « ${ecran} »`);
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
  if (!trouves.length) echec(`la fonctionnalité « ${fonctionnalite} » n'a pas de workflow (ajouterWorkflow)`);
  return trouves[0];
}

function transitionDe(w, id, fonctionnalite) {
  const t = (w.transitions ?? []).find((x) => x.id === id);
  if (!t) echec(`le workflow de « ${fonctionnalite} » n'a pas de transition « ${id} » (${(w.transitions ?? []).map((x) => x.id).join(', ') || 'aucune'})`);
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
  if (!trouve) echec(`la règle « ${regle} » n'existe pas dans le module « ${module} »`);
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
  if (!h) echec(`l'hypothèse « ${id} » n'existe pas (${liste.map((x) => x.id).join(', ') || 'aucune'})`);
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
  ajouterComposant(espace, { module, ecran, parent = '', slot, position, composant }) {
    const doc = ecranDe(espace, module, ecran);
    if (typeof composant !== 'string') verifierNoeud(composant);
    inserer(enfantsDe(doc, parent, slot, ecran), structuredClone(composant), position);
  },
  retirerComposant(espace, { module, ecran, composant }) {
    const doc = ecranDe(espace, module, ecran);
    const [liste, i] = composantDe(doc, composant, ecran);
    liste.splice(i, 1);
  },
  deplacerComposant(espace, { module, ecran, composant, parent = '', slot, position }) {
    const doc = ecranDe(espace, module, ecran);
    const [liste, i] = composantDe(doc, composant, ecran);
    const noeud = liste[i];
    // On repère la destination avant de retirer le composant : un pointeur ne doit pas désigner le composant lui-même ni l'un de ses descendants.
    if (parent === composant || parent.startsWith(`${composant}/`)) echec('un composant ne se déplace pas à l\'intérieur de lui-même');
    const destination = enfantsDe(doc, parent, slot, ecran);
    liste.splice(i, 1);
    inserer(destination, noeud, position === undefined || position === null ? undefined : Math.min(position, destination.length));
  },
  modifierComposant(espace, { module, ecran, composant, changements, type }) {
    const doc = ecranDe(espace, module, ecran);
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

  // ---- Migration des éléments d'un type vers sa version courante (section 15) : tracée, comme un renommage.
  migrerElements(espace, { module, type }) {
    return migrerElementsDuType(espace, tableDesTypes(espace.catalogue), { module, type });
  },

  // Opérations génériques, pour ce qui n'a pas d'opération typée (cas rares : préférer les opérations typées).
  // Elles n'écrivent pas elementTypes d'un module.json : il désigne du code exécuté par l'outillage (section 6.4
  // de docs/conception-primitives.md) ; ni activations d'app.json, ni un module du catalogue porteur d'un bloc
  // activation dans modules.catalog : activerCapacite et desactiverCapacite (docs/conception-capacites.md, section 9).
  ajouter(espace, { fichier, chemin, valeur }) {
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
    if (!espace.fichiers.has(fichier)) echec(`le fichier « ${fichier} » n'existe pas`);
    refuserTypesDElements(espace, fichier, chemin, valeur);
    avecGardeDesCapacites(espace, fichier, () => {
      if (chemin === '') espace.fichiers.set(fichier, structuredClone(valeur));
      else remplacer(espace.fichiers.get(fichier), segments(chemin), structuredClone(valeur));
    });
  },
  supprimer(espace, { fichier, chemin }) {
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
      throw new ErreurEdition(e.message, { operation, indice, code: e.code });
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
