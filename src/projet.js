// Chargement d'un dossier de projet (app.json, modules locaux, modules du catalogue)
// avec validation de chaque fichier contre son JSON Schema.
import * as disque from 'node:fs';
import { join, relative } from 'node:path';
import { ajvPartage, valider } from './schemas.js';
import { chargerTypesFournis } from './types.js';
import { pointeur } from './anomalies.js';
import { lireRessources } from './ressources.js';

/**
 * Charge un projet.
 * @param {string} dossier dossier du projet (contient app.json)
 * @param {{ catalogue?: string, fs?: object }} options catalogue : dossier du catalogue, un sous-dossier
 *   par module ; fs : système de fichiers (existsSync, readFileSync, readdirSync, statSync, lstatSync facultatif), par défaut
 *   le disque — l'espace de travail du studio en fournit un en mémoire (voir espace.js).
 * @returns {{ dossier, app, trial, requirements, signoffs, icons, modules: Map<string, ModuleCharge>, catalogueFourni: boolean, catalogueDisponible, anomalies: Anomalie[] }}
 *   catalogueDisponible : descripteurs des modules présents dans le dossier du catalogue, déclarés ou non
 *   ({ nom → { version, label, activation (bloc activation ou null), elementTypes: [types] } }, vide sans
 *   catalogue) : ce qui est disponible pour le projet (capacités activables, docs/conception-capacites.md) ;
 *   trial : { document (null si invalide), fichier } pour trial.json, ou null s'il est absent ;
 *   requirements : de même pour requirements.json (besoin et traçabilité) ;
 *   signoffs : de même pour signoffs.json (approbations des documents) ;
 *   icons : de même pour icons.json (icônes propres au projet) ;
 *   ressources : Map chemin relatif → { octets, empreinte, type, format, taille } des fichiers non JSON du projet
 *   (src/ressources.js), contrôlés par le validateur (codes ressource-*).
 *
 * ModuleCharge = { nom, origine: 'local' | 'catalogue', module, domain, roles, events, settings, documents, imports, notifications, data, features, fichiers, valide }
 *   settings : contenu de settings.json (paramètres applicatifs), de même (parametresPresents) ;
 *   documents : contenu de documents.json (documents d'un enregistrement), de même (documentsPresents) ;
 *   imports : contenu de imports.json (reprises de données), de même (reprisesPresentes) ;
 *   notifications : contenu de notifications.json, de même (notificationsPresentes) ;
 *   data : Map nom → { document (null si invalide), fichier } pour chaque jeu de données de data/ ;
 *   roles : contenu de roles.json, ou null s'il est absent ou invalide (rolesPresents indique sa présence) ;
 *   events : contenu de events.json, de même (evenementsPresents) ;
 *   features : Map nom → { document (null si invalide), fichier, screens: Map id → { document, fichier },
 *     rules, subscriptions, scenarios : { document (null si invalide), fichier } ou null,
 *     elements: Map nom de fichier → { document (null si illisible), fichier } } ; les éléments typés (workflow.json…)
 *     ne sont validés qu'à la vérification, une fois leur type résolu ;
 *   dossier : dossier du module sur le disque ; types : types d'éléments fournis (voir types.js) ;
 *   annexes : { chemin relatif → texte } des fichiers JSON du module hors métadonnées (contrats des services).
 * `module` vaut null quand les métadonnées ne sont pas disponibles (catalogue non fourni ou fichier absent).
 */
export async function chargerProjet(dossier, { catalogue, fs = disque } = {}) {
  const { existsSync, readFileSync, readdirSync, statSync } = fs;
  const lstatSync = fs.lstatSync ?? statSync; // sans lstatSync (espace en mémoire) : aucun lien possible
  const ajv = ajvPartage();
  const anomalies = [];
  // lus : chaque fichier JSON lu, par son chemin affiché (index « où est utilisé » du validateur : spécimens lus hors du rendu).
  const projet = { dossier, app: null, trial: null, requirements: null, signoffs: null, icons: null, modules: new Map(), catalogueFourni: Boolean(catalogue), catalogueDisponible: {}, anomalies, ressources: new Map(), lus: new Map(), catalogue };

  const lire = (chemin, schema, affiche) => {
    let document;
    try {
      document = JSON.parse(readFileSync(chemin, 'utf8'));
      projet.lus.set(affiche, document);
    } catch (e) {
      anomalies.push({ gravite: 'erreur', code: 'json-illisible', fichier: affiche, chemin: '', message: `JSON illisible : ${e.message}` });
      return { document: null, valide: false };
    }
    const { valide, erreurs } = valider(ajv, schema, document);
    for (const e of erreurs) {
      anomalies.push({ gravite: 'erreur', code: 'schema', fichier: affiche, chemin: e.instancePath, message: e.message });
    }
    return { document, valide };
  };

  const cheminApp = join(dossier, 'app.json');
  if (!existsSync(cheminApp)) {
    anomalies.push({ gravite: 'erreur', code: 'fichier-introuvable', fichier: 'app.json', chemin: '', message: 'manifeste app.json introuvable' });
    return projet;
  }
  const app = lire(cheminApp, 'app', 'app.json');
  if (!app.valide) return projet; // Sans manifeste valide, impossible d'aller plus loin.
  projet.app = app.document;
  // Ressources (fichiers non JSON sous templates/, assets/, data/files/, imports/ : src/ressources.js), lues en octets.
  projet.ressources = lireRessources(dossier, fs);

  // Jeu d'essai du projet (personas, horloge) : facultatif.
  const cheminEssai = join(dossier, 'trial.json');
  if (existsSync(cheminEssai)) {
    const essai = lire(cheminEssai, 'trial', 'trial.json');
    projet.trial = { document: essai.valide ? essai.document : null, fichier: 'trial.json' };
  }

  // Besoin et traçabilité (exigences, hypothèses) : facultatif.
  const cheminBesoin = join(dossier, 'requirements.json');
  if (existsSync(cheminBesoin)) {
    const besoin = lire(cheminBesoin, 'requirements', 'requirements.json');
    projet.requirements = { document: besoin.valide ? besoin.document : null, fichier: 'requirements.json' };
  }

  // Approbations des documents (docs/conception-documents.md, décision 9) : facultatif.
  const cheminApprobations = join(dossier, 'signoffs.json');
  if (existsSync(cheminApprobations)) {
    const approbations = lire(cheminApprobations, 'signoffs', 'signoffs.json');
    projet.signoffs = { document: approbations.valide ? approbations.document : null, fichier: 'signoffs.json' };
  }

  // Icônes propres au projet (docs/icones.md) : facultatif.
  const cheminIcones = join(dossier, 'icons.json');
  if (existsSync(cheminIcones)) {
    const icones = lire(cheminIcones, 'icons', 'icons.json');
    projet.icons = { document: icones.valide ? icones.document : null, fichier: 'icons.json' };
  }

  // Renommages (docs/conception-mise-a-jour.md, M2) : lus par les cibles (src/fabrication/renommages.js) ; ici, leur seul format.
  const cheminRenommages = join(dossier, 'renames.json');
  if (existsSync(cheminRenommages)) lire(cheminRenommages, 'renames', 'renames.json');

  // Modèles de cycle de vie du projet (docs/conception-generer-depuis-un-objet.md, G7) : facultatif, hors du modèle résolu.
  const cheminModeles = join(dossier, 'lifecycle-templates.json');
  if (existsSync(cheminModeles)) {
    const modeles = lire(cheminModeles, 'lifecycle-templates', 'lifecycle-templates.json');
    projet.modelesDeCycle = { document: modeles.valide ? modeles.document : null, fichier: 'lifecycle-templates.json' };
  }

  const chargerModule = (nom, origine, dossierModule, affiche, cheminDansApp) => {
    const fichiers = { module: `${affiche}/module.json`, domain: `${affiche}/domain.json`, roles: `${affiche}/roles.json`, events: `${affiche}/events.json` };
    fichiers.notifications = `${affiche}/notifications.json`;
    fichiers.settings = `${affiche}/settings.json`;
    fichiers.documents = `${affiche}/documents.json`;
    fichiers.imports = `${affiche}/imports.json`;
    const charge = {
      nom, origine, module: null, domain: null, roles: null, events: null, settings: null, documents: null, imports: null, notifications: null, data: new Map(),
      features: new Map(), fichiers, valide: false, dossier: null, affiche,
    };
    if (!projet.modules.has(nom)) projet.modules.set(nom, charge);
    if (!dossierModule) return;

    const cheminModule = join(dossierModule, 'module.json');
    if (!existsSync(cheminModule)) {
      anomalies.push({
        gravite: 'erreur',
        code: origine === 'local' ? 'module-introuvable' : 'module-catalogue-introuvable',
        fichier: 'app.json',
        chemin: cheminDansApp,
        message: `module « ${nom} » introuvable : ${fichiers.module} n'existe pas`,
      });
      return;
    }
    charge.dossier = dossierModule;
    const module = lire(cheminModule, 'module', fichiers.module);
    const cheminDomaine = join(dossierModule, 'domain.json');
    const domain = existsSync(cheminDomaine) ? lire(cheminDomaine, 'domain', fichiers.domain) : { document: { entities: {} }, valide: true };
    charge.module = module.document;
    charge.domain = domain.document;
    charge.valide = module.valide && domain.valide;

    // roles.json et feature.json : un fichier invalide est écarté (null) sans bloquer le reste du module.
    const cheminRoles = join(dossierModule, 'roles.json');
    if (existsSync(cheminRoles)) {
      const roles = lire(cheminRoles, 'roles', fichiers.roles);
      charge.roles = roles.valide ? roles.document : null;
      charge.rolesPresents = true;
    }
    const cheminEvenements = join(dossierModule, 'events.json');
    if (existsSync(cheminEvenements)) {
      const evenements = lire(cheminEvenements, 'events', fichiers.events);
      charge.events = evenements.valide ? evenements.document : null;
      charge.evenementsPresents = true;
    }
    // Paramètres applicatifs (docs/conception-parametres.md) : facultatif.
    const cheminParametres = join(dossierModule, 'settings.json');
    if (existsSync(cheminParametres)) {
      const parametres = lire(cheminParametres, 'settings', fichiers.settings);
      charge.settings = parametres.valide ? parametres.document : null;
      charge.parametresPresents = true;
    }
    // Documents d'un enregistrement (docs/conception-documents.md, section 6) : facultatif.
    const cheminDocuments = join(dossierModule, 'documents.json');
    if (existsSync(cheminDocuments)) {
      const documents = lire(cheminDocuments, 'documents', fichiers.documents);
      charge.documents = documents.valide ? documents.document : null;
      charge.documentsPresents = true;
    }
    // Reprises de données (docs/conception-reprise.md, section 5) : facultatif.
    const cheminReprises = join(dossierModule, 'imports.json');
    if (existsSync(cheminReprises)) {
      const reprises = lire(cheminReprises, 'imports', fichiers.imports);
      charge.imports = reprises.valide ? reprises.document : null;
      charge.reprisesPresentes = true;
    }

    // Renommages d'un module du catalogue (docs/conception-mise-a-jour.md, M2), lus par src/fabrication/renommages.js : ici,
    // leur format et leur module. Ceux d'un module local sont dans le renames.json du projet.
    const cheminDesRenommages = join(dossierModule, 'renames.json');
    if (origine === 'catalogue' && existsSync(cheminDesRenommages)) {
      const fichier = `${affiche}/renames.json`;
      const trace = lire(cheminDesRenommages, 'renames', fichier);
      if (trace.valide) trace.document.renames.forEach((r, i) => {
        if (r.module !== nom) anomalies.push({ gravite: 'erreur', code: 'renommage-d-un-autre-module', fichier, chemin: pointeur('renames', i, 'module'), message: `le module « ${nom} » du catalogue ne peut tracer que ses propres renommages, pas ceux de « ${r.module} »` });
      });
    }

    const cheminNotifications = join(dossierModule, 'notifications.json');
    if (existsSync(cheminNotifications)) {
      const notifications = lire(cheminNotifications, 'notifications', fichiers.notifications);
      charge.notifications = notifications.valide ? notifications.document : null;
      charge.notificationsPresentes = true;
    }
    // Jeux de données (data/<nom>.json) : de référence (seed) ou d'essai (sample).
    const dossierDonnees = join(dossierModule, 'data');
    if (existsSync(dossierDonnees)) {
      for (const nomFichier of readdirSync(dossierDonnees).filter((n) => n.endsWith('.json')).sort()) {
        const fichierDonnees = `${affiche}/data/${nomFichier}`;
        const jeu = lire(join(dossierDonnees, nomFichier), 'data', fichierDonnees);
        charge.data.set(nomFichier.slice(0, -'.json'.length), { document: jeu.valide ? jeu.document : null, fichier: fichierDonnees });
      }
    }

    // Fichiers annexes (JSON hors des métadonnées : le contrat d'un service, contracts/…), lus une fois
    // pour que le contexte des validateurs et des traducteurs les offre sans accès au disque.
    // Les liens symboliques sont ignorés (un lien cassé, en boucle ou vers l'extérieur du module ne
    // fait ni planter le chargement ni lire hors du module) ; un dossier ou un fichier illisible aussi :
    // le contrat qui y manquerait est alors signalé par le validateur du type (contrat-illisible).
    const ANNEXES_EXCLUES = new Set(['module.json', 'domain.json', 'roles.json', 'events.json', 'settings.json', 'documents.json', 'imports.json', 'notifications.json', 'renames.json', 'features', 'data', 'implementations', 'templates', 'imports']);
    const lireAnnexes = (rep, prefixe) => {
      let noms;
      try {
        noms = readdirSync(rep).sort();
      } catch {
        return;
      }
      for (const nomFichier of noms) {
        if (nomFichier.startsWith('.') || (!prefixe && ANNEXES_EXCLUES.has(nomFichier))) continue;
        const chemin = join(rep, nomFichier);
        let info;
        try {
          info = lstatSync(chemin);
        } catch {
          continue;
        }
        if (info.isSymbolicLink?.()) continue;
        if (info.isDirectory()) lireAnnexes(chemin, `${prefixe}${nomFichier}/`);
        else if (nomFichier.endsWith('.json')) {
          try {
            charge.annexes[`${prefixe}${nomFichier}`] = readFileSync(chemin, 'utf8');
          } catch { /* illisible : ignoré */ }
        }
      }
    };
    charge.annexes = {};
    lireAnnexes(dossierModule, '');

    if (!module.valide) return;
    if (module.document.name !== nom) {
      anomalies.push({
        gravite: 'erreur', code: 'nom-module-incoherent', fichier: fichiers.module, chemin: '/name',
        message: `le module s'appelle « ${module.document.name} » mais il est référencé sous le nom « ${nom} »`,
      });
    }

    const declarees = module.document.features ?? [];
    declarees.forEach((feature, i) => {
      const affichee = `${affiche}/features/${feature}/feature.json`;
      const chemin = join(dossierModule, 'features', feature, 'feature.json');
      if (!existsSync(chemin)) {
        anomalies.push({
          gravite: 'erreur', code: 'fonctionnalite-introuvable', fichier: fichiers.module, chemin: pointeur('features', i),
          message: `fonctionnalité « ${feature} » introuvable : ${affichee} n'existe pas`,
        });
        return;
      }
      const lu = lire(chemin, 'feature', affichee);
      const screens = new Map();
      const elements = new Map();
      const entree = { document: lu.valide ? lu.document : null, fichier: affichee, screens, elements, rules: null, actions: null, subscriptions: null, scenarios: null };
      charge.features.set(feature, entree);
      // Règles de gestion (fichier du noyau).
      const cheminRegles = join(dossierModule, 'features', feature, 'rules.json');
      if (existsSync(cheminRegles)) {
        const fichierRegles = `${affiche}/features/${feature}/rules.json`;
        const regles = lire(cheminRegles, 'rules', fichierRegles);
        entree.rules = { document: regles.valide ? regles.document : null, fichier: fichierRegles };
      }
      // Actions métier en phrases (fichier du noyau ; docs/conception-actions-metier.md).
      const cheminActions = join(dossierModule, 'features', feature, 'actions.json');
      if (existsSync(cheminActions)) {
        const fichierActions = `${affiche}/features/${feature}/actions.json`;
        const actions = lire(cheminActions, 'actions', fichierActions);
        entree.actions = { document: actions.valide ? actions.document : null, fichier: fichierActions };
      }
      // Abonnements aux événements (fichier du noyau).
      const cheminAbonnements = join(dossierModule, 'features', feature, 'subscriptions.json');
      if (existsSync(cheminAbonnements)) {
        const fichierAbonnements = `${affiche}/features/${feature}/subscriptions.json`;
        const abonnements = lire(cheminAbonnements, 'subscriptions', fichierAbonnements);
        entree.subscriptions = { document: abonnements.valide ? abonnements.document : null, fichier: fichierAbonnements };
      }
      // Scénarios d'acceptation (fichier du noyau).
      const cheminScenarios = join(dossierModule, 'features', feature, 'scenarios.json');
      if (existsSync(cheminScenarios)) {
        const fichierScenarios = `${affiche}/features/${feature}/scenarios.json`;
        const scenarios = lire(cheminScenarios, 'scenarios', fichierScenarios);
        entree.scenarios = { document: scenarios.valide ? scenarios.document : null, fichier: fichierScenarios };
      }
      // Éléments typés : tout autre fichier JSON du dossier (workflow.json…).
      const FICHIERS_DU_NOYAU = new Set(['feature.json', 'rules.json', 'actions.json', 'subscriptions.json', 'scenarios.json']);
      for (const nomFichier of readdirSync(join(dossierModule, 'features', feature)).filter((n) => n.endsWith('.json') && !FICHIERS_DU_NOYAU.has(n)).sort()) {
        const fichierElement = `${affiche}/features/${feature}/${nomFichier}`;
        try {
          const document = JSON.parse(readFileSync(join(dossierModule, 'features', feature, nomFichier), 'utf8'));
          // Lu comme les autres fichiers : l'index « où est utilisé » du validateur voit les citations d'un élément typé
          // (set, garde when, emit d'une transition…), dont celles d'un spécimen (specimen-lu-hors-rendu).
          projet.lus.set(fichierElement, document);
          elements.set(nomFichier, { document, fichier: fichierElement });
        } catch (e) {
          anomalies.push({ gravite: 'erreur', code: 'json-illisible', fichier: fichierElement, chemin: '', message: `JSON illisible : ${e.message}` });
          elements.set(nomFichier, { document: null, fichier: fichierElement });
        }
      }
      const dossierEcrans = join(dossierModule, 'features', feature, 'screens');
      if (existsSync(dossierEcrans)) {
        for (const nomFichier of readdirSync(dossierEcrans).filter((n) => n.endsWith('.json')).sort()) {
          const fichierEcran = `${affiche}/features/${feature}/screens/${nomFichier}`;
          const ecran = lire(join(dossierEcrans, nomFichier), 'screen', fichierEcran);
          const id = nomFichier.slice(0, -'.json'.length);
          screens.set(id, { document: ecran.valide ? ecran.document : null, fichier: fichierEcran });
          if (ecran.valide && ecran.document.id !== id) {
            anomalies.push({
              gravite: 'erreur', code: 'nom-ecran-incoherent', fichier: fichierEcran, chemin: '/id',
              message: `l'écran s'appelle « ${ecran.document.id} » mais son fichier est « ${nomFichier} »`,
            });
          }
        }
      }
      if (lu.valide && lu.document.name !== feature) {
        anomalies.push({
          gravite: 'erreur', code: 'nom-fonctionnalite-incoherent', fichier: affichee, chemin: '/name',
          message: `la fonctionnalité s'appelle « ${lu.document.name} » mais son dossier est « ${feature} »`,
        });
      }
    });
    const dossierFeatures = join(dossierModule, 'features');
    if (existsSync(dossierFeatures)) {
      for (const f of readdirSync(dossierFeatures)) {
        if (statSync(join(dossierFeatures, f)).isDirectory() && !declarees.includes(f)) {
          anomalies.push({
            gravite: 'avertissement', code: 'fonctionnalite-non-declaree', fichier: fichiers.module, chemin: '/features',
            message: `le dossier features/${f} n'est pas déclaré dans features du module`,
          });
        }
      }
    }
  };

  const locaux = projet.app.modules.local ?? [];
  locaux.forEach((nom, i) => {
    chargerModule(nom, 'local', join(dossier, 'modules', nom), `modules/${nom}`, pointeur('modules', 'local', i));
  });

  const dossierModules = join(dossier, 'modules');
  if (existsSync(dossierModules)) {
    for (const nom of readdirSync(dossierModules)) {
      if (statSync(join(dossierModules, nom)).isDirectory() && !locaux.includes(nom)) {
        anomalies.push({
          gravite: 'avertissement', code: 'module-non-declare', fichier: 'app.json', chemin: '/modules/local',
          message: `le dossier modules/${nom} n'est pas déclaré dans modules.local du manifeste`,
        });
      }
    }
  }

  (projet.app.modules.catalog ?? []).forEach(({ name }, i) => {
    const dossierModule = catalogue ? join(catalogue, name) : null;
    const affiche = catalogue ? relative(dossier, join(catalogue, name)) : `catalogue/${name}`;
    chargerModule(name, 'catalogue', dossierModule, affiche, pointeur('modules', 'catalog', i));
  });

  projet.catalogueDisponible = lireCatalogueDisponible(catalogue, fs, ajv);
  await chargerTypesFournis(projet, fs);
  return projet;
}

/**
 * Descripteurs des modules du dossier du catalogue (un sous-dossier par module, avec son module.json),
 * comme resumerCatalogue de l'assistant : seule la lecture des module.json, sans code. Un module.json
 * illisible ou invalide est ignoré ici : un module non déclaré n'est pas l'affaire du projet, et celui
 * qui l'est est signalé par son chargement. Synchrone : les opérations d'édition (activerCapacite, garde
 * des opérations génériques) et la comparaison la lisent aussi, sur le disque par défaut.
 * @returns {{ [nom: string]: { version, label, activation, elementTypes: string[] } }} vide sans catalogue
 */
export function lireCatalogueDisponible(catalogue, fs = disque, ajv = ajvPartage()) {
  const disponibles = {};
  if (!catalogue || !fs.existsSync(catalogue)) return disponibles;
  let noms;
  try {
    noms = fs.readdirSync(catalogue).sort();
  } catch {
    return disponibles;
  }
  for (const nom of noms) {
    if (nom.startsWith('.')) continue;
    const chemin = join(catalogue, nom, 'module.json');
    let module;
    try {
      if (!fs.existsSync(chemin)) continue;
      module = JSON.parse(fs.readFileSync(chemin, 'utf8'));
    } catch {
      continue;
    }
    if (!valider(ajv, 'module', module).valide || module.name !== nom) continue;
    disponibles[nom] = {
      version: module.version ?? null, label: module.label ?? null,
      activation: module.activation ? structuredClone(module.activation) : null,
      elementTypes: Object.keys(module.elementTypes ?? {}),
    };
  }
  return disponibles;
}
