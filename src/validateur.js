// Validateur global : cohérence entre les fichiers d'un projet (section 9 de la spec).
// Chaque fichier a déjà été validé contre son JSON Schema au chargement ; seuls les modules
// valides sont examinés ici, pour ne pas produire d'erreurs en cascade.
import { verifierCourriels } from './validateur-courriels.js';
import { verifierEnTete } from './validateur-en-tete.js';
import { tableauAExporter } from './tableaux-exportes.js';
import { chargerProjet } from './projet.js';
import { pointeur } from './anomalies.js';
import { parcourirExpression, OPERATEURS_PLATEFORME } from './operateurs.js';
import { verifierMesure, verifierVariableMesuree, verifierUnites, verifierCyclesDeMesures, estIdentifiant } from './validateur-mesures.js';
import { respecte, compatibles } from './versions.js';
import { readFileSync } from 'node:fs';
import { iconeConnue } from './icones/index.js';
import { defautDeLIcone, iconesDuContenu, PREFIXE_DU_PROJET } from './icones/dessin.js';
import { ajvPartage, valider } from './schemas.js';
import { validateurCharge, traducteurCharge } from './types.js';
import { contexteDeTraduction, lecteurDAnnexes, messageDe, reecritures, traduireElement, versionDeLElement } from './primitives.js';
import { verifierAppelSortant, verifierAbonnementsProduits, verifierCyclesDAppels, verifierSimulations, noterPrimitives } from './validateur-primitives.js';
import { REGLES_PLATEFORME, USAGES_EXPRESSION } from './regles.js';
import {
  verifierIdentite, verifierOperateursDeSession, verifierDomaineExecution, verifierAppelNotification, noterNotificationUtilisee, verifierNotifications,
  indexerDonnees, verifierDonnees, verifierEssai, verifierScenarios, verifierCompletude, entitesSuivies,
} from './validateur-execution.js';
import { verifierBesoin } from './validateur-besoin.js';
import { verifierModelesDeCycle } from './modeles-cycle.js';
import { verifierCapacites, messageDependanceAbsente, messageTypeInconnu } from './validateur-capacites.js';
import { libelleDEtape } from './delais.js';
import { verifierAgregat, verifierIdsComposants } from './validateur-agregats.js';
import { verifierCalendrier, verifierModeleEcran } from './validateur-ecrans-modeles.js';
import { verifierParametres, resoudreParametre, verifierTypesDesParametres } from './validateur-parametres.js';
import { verifierOrganisation, verifierRolesReserves, verifierCloisonnement } from './validateur-organisation.js';
import { verifierEssaiDuCloisonnement } from './validateur-essai-cloisonnement.js';
import { verifierRessources, verifierSystemeDeDesign } from './validateur-ressources.js';
import { verifierDocuments, verifierDocumentsApresModules, noterProduction } from './validateur-documents.js';
import { verifierReprises } from './validateur-reprises.js';
import { verifierRemplacements } from './validateur-remplacements.js';
import { verifierActions, verifierActionsApresModules, noterLancement, verifierReactionAction } from './validateur-actions.js';
import { verifierNumerotation, noterAttribution } from './validateur-numerotation.js';
import { verifierFiltres, problemeDuChampUtilisateur, problemeDePersonne, estUtilisateurCourant } from './validateur-filtres.js';

/** Le fuseau est-il connu de la base IANA (celle d'ICU, embarquée par Node), avec sa casse exacte ? */
function fuseauConnu(fuseau) {
  try {
    // Intl ignore la casse (africa/dakar), pas les socles (ZoneId.of en Java) : la casse doit être exacte.
    const resolu = new Intl.DateTimeFormat('fr', { timeZone: fuseau }).resolvedOptions().timeZone;
    return resolu === fuseau || resolu.toLowerCase() !== fuseau.toLowerCase();
  } catch {
    return false;
  }
}

const REGISTRE_WF = JSON.parse(readFileSync(new URL('./wf-registre.json', import.meta.url), 'utf8'));
// Icônes connues de wf (registre importé de wf, depuis la 0.8.0) ; registre sans liste : pas de contrôle.
const ICONES_WF = new Set(REGISTRE_WF.icones ?? []);
export const ATTRIBUTS_PLATEFORME = new Set(['bind', 'transition', 'operation', 'roles', 'screen', 'entity', 'relation', 'filter', 'sort', 'search', 'filters', 'views', 'when', 'group', 'measure', 'source', 'limit', 'from', 'to', 'lane', 'color']);
/** Attributs propres à un tableau ou à une liste ; open existe aussi dans wf, avec un autre sens, sur d'autres composants. */
export const ATTRIBUTS_LISTE = new Set(['open']);
const COMPOSANTS_LISTE = new Set(['wf-table', 'wf-list']);
const OUVERTURES = ['side', 'split', 'center', 'page'];
/** Attributs du composant field, propre à la plateforme (le reste se déduit du domaine). */
export const ATTRIBUTS_FIELD = new Set(['bind', 'roles', 'when', 'label', 'hint', 'placeholder', 'rows', 'disabled']);
/** Composants dont bind peut être une liste (une colonne par chemin). */
const COMPOSANTS_A_COLONNES = new Set(['wf-table', 'wf-list', 'wf-calendar']);

/** Charge puis vérifie un projet. Renvoie { valide, anomalies, releve }. */
export async function validerProjet(dossier, options = {}) {
  return verifierProjet(await chargerProjet(dossier, options));
}

/**
 * Vérifie un projet déjà chargé (voir chargerProjet). Renvoie { valide, anomalies, releve } : le relevé
 * des capacités (docs/conception-capacites.md, décision 4 ; voir releverCapacites) n'est pas une anomalie.
 */
export function verifierProjet(projet) {
  const anomalies = [...projet.anomalies];
  let releve = { capacites: [], differees: [] };
  if (projet.app) {
    const verification = new Verification(projet, anomalies);
    verification.executer();
    releve = verification.releve;
    // Jeu d'essai du cloisonnement (jeu-essai-insuffisant) : sur un projet sans autre erreur, résolu.
    if (!anomalies.some((a) => a.gravite === 'erreur') && verification.donnees?.complet) anomalies.push(...verifierEssaiDuCloisonnement(projet));
  }
  return { valide: !anomalies.some((a) => a.gravite === 'erreur'), anomalies, releve };
}

const CATEGORIES_EXPORTS = { entities: 'entities', enums: 'enums', roles: 'roles', rules: 'rules', api: 'api', events: 'events', settings: 'settings' };

class Verification {
  constructor(projet, anomalies) {
    this.projet = projet;
    this.app = projet.app;
    this.modules = projet.modules;
    this.anomalies = anomalies;
    this.etats = new Map(); // nom du module → résultats intermédiaires (écrans, règles, transitions)
  }

  /** Résultats intermédiaires propres à cette vérification, sans rien écrire dans le projet chargé. */
  etat(m) {
    if (!this.etats.has(m.nom)) this.etats.set(m.nom, {});
    return this.etats.get(m.nom);
  }

  erreur(code, fichier, chemin, message) {
    this.anomalies.push({ gravite: 'erreur', code, fichier, chemin, message });
  }

  avertissement(code, fichier, chemin, message) {
    this.anomalies.push({ gravite: 'avertissement', code, fichier, chemin, message });
  }

  /** Module dont les métadonnées sont chargées et valides, sinon null. */
  examinable(nom) {
    const m = this.modules.get(nom);
    return m && m.module && m.valide ? m : null;
  }

  executer() {
    this.verifierManifeste();
    verifierIdentite(this);
    indexerDonnees(this);
    for (const m of this.modules.values()) {
      if (!this.examinable(m.nom)) continue;
      this.courant = m; // module dont on vérifie les fichiers (appels de règles dans les expressions)
      this.verifierRegles(m);
      this.verifierDescripteur(m);
      this.verifierDomaine(m);
      verifierDomaineExecution(this, m);
      this.verifierElements(m);
      this.verifierEvenements(m);
      this.verifierAbonnements(m);
      this.verifierEvenementsEmis(m);
      verifierNotifications(this, m);
      this.verifierFonctionnalites(m);
      this.verifierRoles(m);
      verifierDocuments(this, m);
      verifierReprises(this, m);
      verifierRemplacements(this, m);
      verifierNumerotation(this, m);
      verifierActions(this, m);
      verifierParametres(this, m);
      verifierFiltres(this, m);
      verifierCyclesDeMesures(this, m);
      this.verifierEcrans(m);
      verifierDonnees(this, m);
      verifierScenarios(this, m);
      this.verifierReglesInutilisees(m);
      verifierCompletude(this, m);
    }
    verifierOrganisation(this);
    verifierEssai(this);
    verifierSimulations(this);
    verifierBesoin(this);
    verifierModelesDeCycle(this);
    this.releve = verifierCapacites(this);
    verifierRolesReserves(this);
    verifierCloisonnement(this);
    verifierDocumentsApresModules(this);
    verifierCourriels(this);
    this.verifierCycles();
    verifierCyclesDAppels(this);
    verifierActionsApresModules(this);
    verifierSystemeDeDesign(this);
    verifierRessources(this);
    const nonVerifies = [...this.modules.values()].filter((m) => m.origine === 'catalogue' && !m.module).map((m) => m.nom);
    if (!this.projet.catalogueFourni && nonVerifies.length) {
      this.avertissement('catalogue-non-verifie', 'app.json', '/modules/catalog',
        `métadonnées du catalogue non fournies : les références vers ${nonVerifies.join(', ')} ne sont vérifiées qu'en partie`);
    }
  }

  // ---------------------------------------------------------------- manifeste

  verifierManifeste() {
    const { app } = this;
    // Fuseau de l'application : référence des échéances des minuteurs et des dates « aujourd'hui » ; un nom
    // de la bonne forme mais inconnu de la base IANA ferait échouer le socle au démarrage.
    const fuseau = app.locale?.timezone;
    if (typeof fuseau === 'string' && !fuseauConnu(fuseau)) {
      this.erreur('fuseau-inconnu', 'app.json', '/locale/timezone', `le fuseau « ${fuseau} » n'existe pas dans la base des fuseaux IANA (ex. Africa/Dakar, Europe/Paris)`);
    }
    const locaux = new Set(app.modules.local ?? []);
    (app.modules.catalog ?? []).forEach(({ name, version }, i) => {
      const chemin = pointeur('modules', 'catalog', i);
      if (locaux.has(name)) {
        this.erreur('module-en-double', 'app.json', chemin, `« ${name} » est déclaré à la fois comme module local et comme module du catalogue`);
      }
      const m = this.examinable(name);
      if (m && m.origine === 'catalogue' && !respecte(m.module.version, version)) {
        this.erreur('version-incompatible', 'app.json', pointeur('modules', 'catalog', i, 'version'),
          `la version ${m.module.version} de « ${name} » disponible au catalogue ne respecte pas la contrainte ${version}`);
      }
    });
    const vus = new Set();
    (app.modules.catalog ?? []).forEach(({ name }, i) => {
      if (vus.has(name)) this.erreur('module-en-double', 'app.json', pointeur('modules', 'catalog', i), `« ${name} » est déclaré deux fois dans le catalogue`);
      vus.add(name);
    });

    for (const [nomRole, role] of Object.entries(app.roles ?? {})) {
      role.includes.forEach((ref, i) => {
        const chemin = pointeur('roles', nomRole, 'includes', i);
        const [nomModule, nom] = ref.split(':');
        if (!this.connu(nomModule, chemin)) return;
        const m = this.examinable(nomModule);
        if (m && !(m.module.exports?.roles ?? []).includes(nom)) {
          this.erreur('role-non-exporte', 'app.json', chemin, `le module « ${nomModule} » n'exporte pas de rôle « ${nom} »`);
        }
      });
    }

    this.verifierIconesDuProjet();
    (app.menu ?? []).forEach((groupe, i) => {
      this.verifierIcone(groupe.icon, 'app.json', pointeur('menu', i, 'icon'));
      if (groupe.from) this.connu(groupe.from, pointeur('menu', i, 'from'));
      (groupe.items ?? []).forEach((ref, j) => {
        const chemin = pointeur('menu', i, 'items', j);
        const [nomModule, entree] = ref.split(':');
        if (!this.connu(nomModule, chemin)) return;
        const entrees = this.entreesDeMenu(nomModule);
        if (entrees && !entrees.has(entree)) {
          this.erreur('entree-menu-inconnue', 'app.json', chemin, `le module « ${nomModule} » ne propose pas d'entrée de menu « ${entree} »`);
        }
      });
    });

    for (const [nomModule, operations] of Object.entries(app.customizations ?? {})) {
      const chemin = pointeur('customizations', nomModule);
      if (!this.connu(nomModule, chemin)) continue;
      const m = this.modules.get(nomModule);
      if (m.origine === 'local') {
        this.erreur('personnalisation-module-local', 'app.json', chemin,
          `« ${nomModule} » est un module local : il se modifie directement, sans personnalisation`);
        continue;
      }
      if (!this.examinable(nomModule)) continue;
      const points = m.module.extensionPoints ?? {};
      for (const [operation, elements] of Object.entries(operations)) {
        elements.forEach((element, i) => {
          const permis = [points[element] ?? []].flat();
          if (!permis.includes(operation)) {
            this.erreur('hors-point-extension', 'app.json', pointeur('customizations', nomModule, operation, i),
              `« ${operation} » sur ${element} n'est pas un point d'extension déclaré par « ${nomModule} »`
              + (permis.length ? ` (permis : ${permis.join(', ')})` : ''));
          }
        });
      }
    }
  }

  /** Identifiants des entrées de menu d'un module, ou null si on ne peut pas les connaître toutes. */
  entreesDeMenu(nomModule) {
    const m = this.examinable(nomModule);
    if (!m) return null;
    const entrees = new Set();
    for (const nom of m.module.features ?? []) {
      const f = m.features.get(nom);
      if (!f?.document) return null;
      for (const e of f.document.menu ?? []) entrees.add(e.id);
    }
    return entrees;
  }

  /** Le module est-il déclaré dans le manifeste ? Signale une erreur sinon. */
  connu(nomModule, chemin, fichier = 'app.json') {
    if (this.modules.has(nomModule)) return true;
    this.erreur('module-inconnu', fichier, chemin, `le module « ${nomModule} » n'est déclaré ni en local ni dans le catalogue du manifeste`);
    return false;
  }

  // ---------------------------------------------------------------- descripteur de module

  verifierDescripteur(m) {
    const { module, fichiers } = m;
    const fichier = fichiers.module;

    (module.dependsOn ?? []).forEach((dep, i) => {
      const chemin = pointeur('dependsOn', i);
      if (dep.module === m.nom) {
        this.erreur('dependance-sur-soi', fichier, pointeur('dependsOn', i, 'module'), 'un module ne peut pas dépendre de lui-même');
        return;
      }
      if (!this.modules.has(dep.module)) {
        this.erreur('dependance-absente-du-manifeste', fichier, pointeur('dependsOn', i, 'module'),
          `« ${dep.module} » n'est pas déclaré dans le manifeste du projet${messageDependanceAbsente(this.projet, dep.module)}`);
        return;
      }
      if (m.origine === 'catalogue' && !dep.version) {
        this.erreur('version-dependance-obligatoire', fichier, chemin,
          `un module du catalogue doit préciser la version de sa dépendance « ${dep.module} »`);
      }
      const cible = this.modules.get(dep.module);
      if (dep.version) this.verifierVersionDependance(dep, cible, fichier, pointeur('dependsOn', i, 'version'));
      const exploitable = this.examinable(dep.module);
      if (exploitable) {
        (dep.uses ?? []).forEach((element, j) => {
          if (!this.estExporte(exploitable, element)) {
            this.erreur('element-non-exporte', fichier, pointeur('dependsOn', i, 'uses', j),
              `le module « ${dep.module} » n'exporte pas ${element}`);
          }
        });
      }
    });

    // generators : obsolète (un socle exécute le modèle, un type se traduit en primitives).
    for (const [type, def] of Object.entries(module.elementTypes ?? {})) {
      if (def.generators !== undefined) {
        this.avertissement('generators-obsolete', fichier, pointeur('elementTypes', type, 'generators'),
          `« generators » est obsolète et sans effet : le socle d'une cible exécute le modèle résolu ; le retirer`);
      }
    }

    const domaine = m.domain ?? { entities: {} };
    for (const [nom, acces] of Object.entries(module.exports?.entities ?? {})) {
      const chemin = pointeur('exports', 'entities', nom);
      if (!domaine.entities[nom]) {
        this.erreur('reference-inconnue', fichier, chemin, `l'entité exportée « ${nom} » (${acces}) n'existe pas dans le domaine`);
      }
    }
    (module.exports?.enums ?? []).forEach((nom, i) => {
      if (!domaine.enums?.[nom]) this.erreur('reference-inconnue', fichier, pointeur('exports', 'enums', i), `l'énumération exportée « ${nom} » n'existe pas dans le domaine`);
    });

    for (const element of Object.keys(module.extensionPoints ?? {})) {
      const [categorie, nom, sousElement] = element.split('.');
      const chemin = pointeur('extensionPoints', element);
      if (categorie === 'entities') {
        const entite = domaine.entities[nom];
        if (!entite) this.erreur('reference-inconnue', fichier, chemin, `point d'extension sur une entité inconnue : « ${nom} »`);
        else if (sousElement && !['attributes', 'relations', 'constraints'].includes(sousElement) && !this.membre(entite, sousElement)) {
          this.erreur('reference-inconnue', fichier, chemin, `point d'extension sur un élément inconnu de « ${nom} » : « ${sousElement} »`);
        }
      } else if (categorie === 'enums' && !domaine.enums?.[nom]) {
        this.erreur('reference-inconnue', fichier, chemin, `point d'extension sur une énumération inconnue : « ${nom} »`);
      } else if (categorie === 'rules' && this.regles(m) && !this.regles(m).has(nom)) {
        this.erreur('reference-inconnue', fichier, chemin, `point d'extension sur une règle inconnue : « ${nom} »`);
      } else if (categorie === 'screens' && this.ecrans(m) && !this.ecrans(m).has(nom)) {
        this.erreur('reference-inconnue', fichier, chemin, `point d'extension sur un écran inconnu : « ${nom} »`);
      } else if (categorie === 'features' && !(module.features ?? []).includes(nom)) {
        this.erreur('reference-inconnue', fichier, chemin, `point d'extension sur une fonctionnalité inconnue : « ${nom} »`);
      }
    }
  }

  verifierVersionDependance(dep, cible, fichier, chemin) {
    if (cible.module) {
      if (!respecte(cible.module.version, dep.version)) {
        this.erreur('version-incompatible', fichier, chemin,
          `« ${dep.module} » est en version ${cible.module.version}, hors de la contrainte ${dep.version}`);
      }
      return;
    }
    const contrainteManifeste = (this.app.modules.catalog ?? []).find((c) => c.name === dep.module)?.version;
    if (contrainteManifeste && !compatibles(dep.version, contrainteManifeste)) {
      this.erreur('version-incompatible', fichier, chemin,
        `la contrainte ${dep.version} sur « ${dep.module} » est incompatible avec celle du manifeste (${contrainteManifeste})`);
    }
  }

  /** L'élément (« entities.Agent », « elementTypes.workflow »…) est-il mis à disposition par le module ? */
  estExporte(m, element) {
    const [categorie, nom] = element.split('.');
    const exports = m.module.exports ?? {};
    if (categorie === 'elementTypes') return Boolean(m.module.elementTypes?.[nom]);
    if (categorie === 'entities') return Object.hasOwn(exports.entities ?? {}, nom);
    const cle = CATEGORIES_EXPORTS[categorie];
    return Boolean(cle && (exports[cle] ?? []).includes(nom));
  }

  // ---------------------------------------------------------------- domaine

  membre(entite, nom) {
    return Object.hasOwn(entite.attributes ?? {}, nom) || Object.hasOwn(entite.relations ?? {}, nom);
  }

  /**
   * Résout une référence d'entité (« Salle » ou « rh-socle:Agent ») depuis le module m.
   * Renvoie { entite, nom, locale } si elle est trouvée (entite peut valoir null quand le domaine
   * du module cible n'est pas disponible), ou null après avoir signalé l'erreur.
   */
  resoudreEntite(m, ref, fichier, chemin) {
    const [prefixe, nomSeul] = ref.includes(':') ? ref.split(':') : [null, ref];
    if (!prefixe || prefixe === m.nom) {
      const entite = m.domain.entities[nomSeul];
      if (!entite) {
        this.erreur('reference-inconnue', fichier, chemin, `l'entité « ${nomSeul} » n'existe pas dans le module « ${m.nom} »`);
        return null;
      }
      return { entite, nom: nomSeul, locale: true };
    }
    const dep = (m.module.dependsOn ?? []).find((d) => d.module === prefixe);
    if (!dep) {
      this.erreur('dependance-non-declaree', fichier, chemin,
        `« ${ref} » : le module « ${m.nom} » ne déclare pas de dépendance vers « ${prefixe} » dans module.json`);
      return null;
    }
    if (dep.uses && !dep.uses.includes(`entities.${nomSeul}`)) {
      this.avertissement('absent-de-uses', fichier, chemin, `« ${ref} » est utilisé mais entities.${nomSeul} ne figure pas dans uses de la dépendance`);
    }
    const cible = this.examinable(prefixe);
    if (!cible) return { entite: null, nom: nomSeul, locale: false };
    if (!Object.hasOwn(cible.module.exports?.entities ?? {}, nomSeul)) {
      this.erreur('entite-non-exportee', fichier, chemin, `le module « ${prefixe} » n'exporte pas l'entité « ${nomSeul} »`);
      return null;
    }
    return { entite: cible.domain?.entities?.[nomSeul] ?? null, nom: nomSeul, locale: false };
  }

  verifierDomaine(m) {
    const fichier = m.fichiers.domain;
    const enums = m.domain.enums ?? {};
    for (const [nomEntite, entite] of Object.entries(m.domain.entities)) {
      const base = ['entities', nomEntite];

      if (entite.display && !this.membre(entite, entite.display)) {
        this.erreur('reference-inconnue', fichier, pointeur(...base, 'display'),
          `l'attribut d'affichage « ${entite.display} » n'existe pas dans « ${nomEntite} »`);
      } else if (entite.display) {
        // Les socles affichent un attribut, enregistré ou calculé, mais ni une relation ni un fichier :
        // l'enregistrement serait alors désigné par « <libellé> <fin de l'identifiant> ».
        const attribut = entite.attributes?.[entite.display];
        if (!attribut) {
          this.avertissement('affichage-non-servi', fichier, pointeur(...base, 'display'),
            `« ${entite.display} » est une relation : aucune cible ne sait l'afficher, « ${nomEntite} » serait désigné par son libellé et la fin de son identifiant ; choisissez un attribut (au besoin calculé, ex. le nom de la cible)`);
        } else if (attribut.type === 'file' || attribut.type === 'image') {
          this.avertissement('affichage-non-servi', fichier, pointeur(...base, 'display'),
            `« ${entite.display} » est un fichier : aucune cible ne sait l'afficher, « ${nomEntite} » serait désigné par son libellé et la fin de son identifiant ; choisissez un attribut de texte, de nombre ou de date`);
        }
      }

      for (const nom of Object.keys(entite.relations ?? {})) {
        if (Object.hasOwn(entite.attributes, nom)) {
          this.erreur('nom-en-double', fichier, pointeur(...base, 'relations', nom), `« ${nom} » est à la fois un attribut et une relation de « ${nomEntite} »`);
        }
      }

      for (const [nom, attribut] of Object.entries(entite.attributes)) {
        const chemin = [...base, 'attributes', nom];
        if (attribut.type === 'enum') {
          const definition = enums[attribut.enum];
          if (!definition) {
            this.erreur('reference-inconnue', fichier, pointeur(...chemin, 'enum'), `l'énumération « ${attribut.enum} » n'existe pas`);
          } else if (attribut.default !== undefined) {
            const codes = Array.isArray(definition) ? definition : definition.values.map((v) => v.code);
            if (!codes.includes(attribut.default)) {
              this.erreur('valeur-hors-enumeration', fichier, pointeur(...chemin, 'default'),
                `« ${attribut.default} » n'est pas une valeur de l'énumération « ${attribut.enum} »`);
            }
          }
        }
        if (attribut.type === 'reference') {
          const cible = this.resoudreEntite(m, attribut.reference, fichier, pointeur(...chemin, 'reference'));
          if (cible?.entite && !cible.entite.referenceList) {
            this.erreur('pas-une-liste-de-reference', fichier, pointeur(...chemin, 'reference'),
              `« ${attribut.reference} » n'est pas une liste de référence (referenceList)`);
          }
        }
        if (attribut.computed?.expr !== undefined) {
          this.verifierExpression(entite, nomEntite, attribut.computed.expr, fichier, [...chemin, 'computed', 'expr']);
        }
      }

      for (const [nom, relation] of Object.entries(entite.relations ?? {})) {
        const chemin = [...base, 'relations', nom];
        const cible = this.resoudreEntite(m, relation.target, fichier, pointeur(...chemin, 'target'));
        if (!cible || !relation.inverse) continue;
        if (!cible.locale) {
          this.erreur('inverse-inter-modules', fichier, pointeur(...chemin, 'inverse'),
            `une relation vers un autre module ne peut pas déclarer d'inverse : ce serait modifier l'entité « ${relation.target} »`);
          continue;
        }
        const inverse = cible.entite.relations?.[relation.inverse];
        if (!inverse) {
          this.erreur('reference-inconnue', fichier, pointeur(...chemin, 'inverse'),
            `la relation inverse « ${relation.inverse} » n'existe pas dans « ${cible.nom} »`);
        } else if (inverse.target !== nomEntite && inverse.target !== `${m.nom}:${nomEntite}`) {
          // Une cible inexistante est déjà signalée sur la relation inverse elle-même.
          if (m.domain.entities[inverse.target.replace(`${m.nom}:`, '')] || inverse.target.includes(':')) {
            this.erreur('inverse-incoherente', fichier, pointeur(...chemin, 'inverse'),
              `la relation « ${cible.nom}.${relation.inverse} » pointe vers « ${inverse.target} » et non vers « ${nomEntite} »`);
          }
        } else if (inverse.inverse && inverse.inverse !== nom && entite.relations[inverse.inverse]) {
          // Si l'inverse déclaré en face n'existe pas, l'erreur est signalée de l'autre côté.
          this.erreur('inverse-incoherente', fichier, pointeur(...chemin, 'inverse'),
            `« ${cible.nom}.${relation.inverse} » déclare « ${inverse.inverse} » comme inverse, et non « ${nom} »`);
        }
      }

      (entite.constraints ?? []).forEach((contrainte, i) => {
        const chemin = [...base, 'constraints', i];
        for (const cle of ['field', 'than']) {
          if (contrainte[cle] && !this.membre(entite, contrainte[cle])) {
            this.erreur('reference-inconnue', fichier, pointeur(...chemin, cle), `« ${contrainte[cle]} » n'est ni un attribut ni une relation de « ${nomEntite} »`);
          }
        }
        if (contrainte.expr !== undefined) this.verifierExpression(entite, nomEntite, contrainte.expr, fichier, [...chemin, 'expr']);
        if (contrainte.when !== undefined) this.verifierExpression(entite, nomEntite, contrainte.when, fichier, [...chemin, 'when']);
        // Condition d'une contrainte « obligatoire si » sur un attribut de liste : la valeur est un code de la liste
        // (relecture de l'étape 9 du chantier 13 : un libellé tapé à la place du code ne déclenchait jamais).
        if (contrainte.rule === 'requiredIf') this.verifierValeurDeListe(m, entite, contrainte.when, fichier, [...chemin, 'when']);
      });

      // Cloisonnement (docs/conception-cloisonnement.md, section 9) : chaque segment du chemin est un membre ;
      // la forme du chemin (relations vers-un jusqu'à l'organisation) est vérifiée par verifierCloisonnement.
      const inconnu = entite.behaviors?.dataScope ? this.segmentInconnu(m, entite, nomEntite, entite.behaviors.dataScope) : null;
      if (inconnu) this.erreur('reference-inconnue', fichier, pointeur(...base, 'behaviors', 'dataScope'), `le cloisonnement porte sur « ${entite.behaviors.dataScope} » : ${inconnu}`);
    }
  }

  /**
   * Condition simple { "==" | "!=": [{ var: attribut }, valeur] } sur un attribut de liste locale du module : la
   * valeur doit être un code de cette liste (erreur `valeur-de-liste-inconnue`).
   */
  verifierValeurDeListe(m, entite, when, fichier, base) {
    const [op] = when && typeof when === 'object' && !Array.isArray(when) ? Object.keys(when) : [];
    const args = op ? when[op] : null;
    if (!['==', '!='].includes(op) || !Array.isArray(args) || typeof args[0]?.var !== 'string' || typeof args[1] !== 'string') return;
    const attribut = entite.attributes?.[args[0].var];
    const liste = attribut?.type === 'enum' && typeof attribut.enum === 'string' && !attribut.enum.includes(':') ? m.domain?.enums?.[attribut.enum] : null;
    const codes = Array.isArray(liste?.values) ? liste.values.map((v) => (typeof v === 'string' ? v : v?.code)) : null;
    if (!codes || codes.includes(args[1])) return;
    const parLibelle = liste.values.find((v) => typeof v === 'object' && v?.label === args[1]);
    this.erreur('valeur-de-liste-inconnue', fichier, pointeur(...base, op, 1),
      `« ${args[1]} » n'est pas une valeur de la liste « ${attribut.enum} » (${codes.join(', ')})${parLibelle ? ` : c'est le libellé de « ${parLibelle.code} »` : ''} ; la condition ne serait jamais vraie`);
  }

  /**
   * Expression JSON Logic évaluée sur une entité (entite peut valoir null) ; `params` liste des
   * variables supplémentaires (paramètres d'une règle).
   */
  /**
   * Vérifie une expression écrite dans le module courant ; var y lit entite, ou un paramètre (params).
   * action (validateur-actions.js) : l'expression est dans une action. module : celui de l'entité ; sansVariable : ce qu'il
   * faut écrire à la place de var, s'il ne lit rien ; lire(genre, nom) : problème d'une lecture de self ou de found.
   */
  verifierExpression(entite, nomEntite, expr, fichier, base, { params = [], nature = 'paramètre de la règle', variablesInconnues = false, filtreDeRole = false, action = null } = {}) {
    verifierOperateursDeSession(this, this.courant, expr, fichier, base);
    verifierUnites(this, expr, fichier, base);
    // Une condition écrite comme un texte ou un nombre est vraie pour tout le monde, sans que rien ne le dise.
    if (base.at(-1) === 'when' && (expr === null || typeof expr !== 'object')) {
      const regle = typeof expr === 'string' && this.courant && this.regles(this.courant)?.has(expr);
      this.erreur('condition-constante', fichier, pointeur(...base), regle
        ? `cette condition est le texte « ${expr} », toujours vrai : pour appliquer la règle, écrire { "rule": "${expr}" }`
        : `cette condition vaut toujours ${JSON.stringify(expr)} : elle ne dépend d'aucune donnée`);
    }
    parcourirExpression(expr, (type, chemin, details) => {
      const ptr = pointeur(...base, ...chemin);
      if (type === 'regle') {
        this.verifierAppelRegle(this.courant, details.ref, fichier, ptr, {
          usages: USAGES_EXPRESSION, params: details.params, entite: details.mesuree?.replace(`${this.courant.nom}:`, '') ?? nomEntite,
        });
        return;
      }
      if (type === 'mesure') {
        if (this.courant) verifierMesure(this, this.courant, details, fichier, ptr);
        return;
      }
      if (type === 'variable-de-depart' || type === 'variable-trouvee') {
        const probleme = action.lire(type, details.nom);
        if (probleme) this.erreur('reference-inconnue', fichier, ptr, probleme);
        return;
      }
      if (type === 'variable' && action?.sansVariable) {
        this.erreur('reference-inconnue', fichier, ptr, `« var » ne lit aucune fiche ici (« ${details.nom} ») : ${action.sansVariable}`);
        return;
      }
      if (type === 'variable-mesuree') {
        if (this.courant) verifierVariableMesuree(this, this.courant, details, fichier, ptr, params);
        return;
      }
      if (type === 'parametre') {
        // Dans un filtre de rôle, tout paramètre est refusé (parametre-applicatif-dans-les-droits) : ni son
        // existence ni sa nature ne sont jugées, pour une seule anomalie.
        if (this.courant && !filtreDeRole) resoudreParametre(this, this.courant, details.ref, fichier, ptr);
        return;
      }
      if (type === 'operateur-inconnu') {
        this.erreur('operateur-inconnu', fichier, ptr,
          `l'opérateur « ${details.op} » n'existe ni dans JSON Logic ni dans la bibliothèque de la plateforme (${Object.keys(OPERATEURS_PLATEFORME).join(', ')}) ; sinon, utiliser toImplement`);
      } else if (type === 'arite') {
        this.erreur('arite-operateur', fichier, ptr, details.message ?? `« ${details.op} » attend ${details.attendu} argument(s), ${details.obtenu} fourni(s)`);
      } else if (type === 'variable' && !variablesInconnues) {
        const racine = details.nom.split('.')[0];
        if ((details.soi || action) && entite && estIdentifiant(details.nom)) return;
        // « self » ne lit que l'enregistrement, jamais un paramètre de la règle.
        const parametre = !details.soi && params.includes(racine);
        if (!parametre && !(entite && this.membre(entite, racine))) {
          this.erreur('reference-inconnue', fichier, ptr, entite
            ? `la variable « ${details.nom} » ne correspond à aucun attribut ni relation de « ${nomEntite} »${params.length ? ` ni à un paramètre (${params.join(', ')})` : ''}`
            : `la variable « ${details.nom} » ne correspond à aucun ${nature}${params.length ? ` (${params.join(', ')})` : ''}`);
        } else if (entite && !parametre && details.nom.includes('.') && this.courant) {
          // Variable qui traverse des relations (salle.capacite) : chaque étape doit exister.
          const probleme = this.problemeDeChemin(action?.module ?? this.courant, entite, nomEntite, details.nom);
          if (probleme) this.erreur('reference-inconnue', fichier, ptr, `${probleme} (variable « ${details.nom} »)`);
        }
      }
    }, [], false, null, Boolean(action));
    if (!filtreDeRole) verifierTypesDesParametres(this, this.courant, entite, expr, fichier, base, { params });
  }

  // ---------------------------------------------------------------- fonctionnalités

  verifierFonctionnalites(m) {
    const entites = m.domain.entities;
    const menus = new Map();
    const apis = new Map();
    for (const { document: feature, fichier } of m.features.values()) {
      if (!feature) continue;
      (feature.menu ?? []).forEach((entree, i) => {
        this.verifierIcone(entree.icon, fichier, pointeur('menu', i, 'icon'));
        const ecrans = this.ecrans(m);
        if (ecrans && !ecrans.has(entree.screen)) {
          this.erreur('ecran-introuvable', fichier, pointeur('menu', i, 'screen'),
            `l'écran « ${entree.screen} » n'existe dans aucune fonctionnalité du module (fichier screens/${entree.screen}.json)`);
        }
        const chemin = pointeur('menu', i, 'id');
        if (menus.has(entree.id)) {
          this.erreur('entree-menu-en-double', fichier, chemin, `l'entrée de menu « ${entree.id} » est déjà déclarée par la fonctionnalité « ${menus.get(entree.id)} »`);
        } else {
          menus.set(entree.id, feature.name);
        }
      });
      (feature.api ?? []).forEach((api, i) => {
        const base = ['api', i];
        if (apis.has(api.id)) {
          this.erreur('api-en-double', fichier, pointeur(...base, 'id'), `l'API « ${api.id} » est déjà déclarée par la fonctionnalité « ${apis.get(api.id)} »`);
        } else {
          apis.set(api.id, feature.name);
        }
        if (!api.entity) return;
        const entite = entites[api.entity];
        if (!entite) {
          this.erreur('reference-inconnue', fichier, pointeur(...base, 'entity'), `l'entité « ${api.entity} » n'existe pas dans le module « ${m.nom} »`);
          return;
        }
        if (api.transition) this.verifierTransition(m, api.entity, api.transition, fichier, pointeur(...base, 'transition'));
        if (api.filter) this.verifierAppelRegle(m, api.filter, fichier, pointeur(...base, 'filter'), { usages: new Set(['filter']), entite: api.entity });
        (api.sort ?? []).forEach((tri, j) => {
          const probleme = this.problemeDeChemin(m, entite, api.entity, tri.replace(/^-/, ''));
          if (probleme) this.erreur('reference-inconnue', fichier, pointeur(...base, 'sort', j), `${probleme} (sort « ${tri} »)`);
        });
        (api.fields ?? []).forEach((champ, j) => {
          if (!this.membre(entite, champ)) {
            this.erreur('reference-inconnue', fichier, pointeur(...base, 'fields', j), `« ${champ} » n'est ni un attribut ni une relation de « ${api.entity} »`);
          }
        });
      });
    }
    const toutesLues = [...m.features.values()].every((f) => f.document);
    if (toutesLues) {
      (m.module.exports?.api ?? []).forEach((id, i) => {
        if (!apis.has(id)) this.erreur('reference-inconnue', m.fichiers.module, pointeur('exports', 'api', i), `l'API exportée « ${id} » n'est déclarée par aucune fonctionnalité`);
      });
    }
  }

  // ---------------------------------------------------------------- rôles

  verifierRoles(m) {
    const fichier = m.fichiers.roles;
    const exportes = m.module.exports?.roles ?? [];
    if (m.rolesPresents && !m.roles) return; // roles.json invalide : déjà signalé par le schéma.
    const roles = m.roles?.roles ?? {};
    exportes.forEach((nom, i) => {
      if (!roles[nom]) {
        this.erreur('role-non-declare', m.fichiers.module, pointeur('exports', 'roles', i),
          `le rôle exporté « ${nom} » n'est pas déclaré dans roles.json`);
      }
    });
    if (!m.roles) return;

    const fonctionnalites = m.module.features ?? [];
    const accordees = new Set();
    const NIVEAU = { none: 0, read: 1, write: 2 };
    for (const [nomRole, role] of Object.entries(roles)) {
      (role.features ?? []).forEach((f, i) => {
        accordees.add(f);
        if (!fonctionnalites.includes(f)) {
          this.erreur('reference-inconnue', fichier, pointeur('roles', nomRole, 'features', i), `la fonctionnalité « ${f} » n'est pas déclarée dans module.json`);
        }
      });
      for (const [nomEntite, droits] of Object.entries(role.entities ?? {})) {
        const base = ['roles', nomRole, 'entities', nomEntite];
        const entite = m.domain.entities[nomEntite];
        if (!entite) {
          this.erreur('reference-inconnue', fichier, pointeur(...base), `l'entité « ${nomEntite} » n'existe pas dans le module « ${m.nom} »`);
          continue;
        }
        if (typeof droits === 'string') continue;
        for (const [membre, acces] of Object.entries(droits.attributes ?? {})) {
          const chemin = pointeur(...base, 'attributes', membre);
          if (!this.membre(entite, membre)) {
            this.erreur('reference-inconnue', fichier, chemin, `« ${membre} » n'est ni un attribut ni une relation de « ${nomEntite} »`);
          } else if (NIVEAU[acces] > NIVEAU[droits.access]) {
            this.erreur('droit-attribut-incoherent', fichier, chemin,
              `l'accès « ${acces} » sur « ${membre} » dépasse celui de l'entité (« ${droits.access} »)`);
          }
        }
        if (droits.history && (droits.access === 'none' || !entitesSuivies(m.domain).has(nomEntite))) {
          this.avertissement('journal-sans-effet', fichier, pointeur(...base, 'history'), droits.access === 'none'
            ? `le rôle « ${nomRole} » lit les modifications de « ${nomEntite} » sans avoir accès à ses enregistrements : il n'en verra aucune`
            : `les modifications de « ${nomEntite} » ne sont pas suivies (behaviors.history) : le rôle « ${nomRole} » n'aura rien à lire`);
        }
        const filtre = droits.filter;
        if (filtre?.expr !== undefined) this.verifierExpression(entite, nomEntite, filtre.expr, fichier, [...base, 'filter', 'expr'], { filtreDeRole: true });
        if (filtre && filtre.rule !== 'expr' && filtre.rule !== 'toImplement') {
          const { rule, description, ...params } = filtre;
          this.verifierAppelRegle(m, rule, fichier, pointeur(...base, 'filter', 'rule'), {
            usages: new Set(['filter', 'condition']), params, entite: nomEntite, cheminParams: [...base, 'filter'],
          });
        }
      }
    }
    fonctionnalites.forEach((f, i) => {
      if (!accordees.has(f)) {
        this.avertissement('fonctionnalite-sans-role', m.fichiers.module, pointeur('features', i),
          `aucun rôle de roles.json n'a accès à la fonctionnalité « ${f} » : elle sera inaccessible`);
      }
    });
  }

  // ---------------------------------------------------------------- éléments typés

  /**
   * Éléments typés des fonctionnalités (workflow.json…) : résolution du type auprès des dépendances,
   * version de l'élément, validation contre le schéma fourni, appel du validateur du type avec un
   * contexte, puis du traducteur (primitives, vérifiées comme si l'analyste les avait écrites).
   * Renseigne etat(m).transitions (entité → Set d'identifiants), etat(m).transitionsCompletes,
   * etat(m).workflows (documents des workflows de business-lifecycle, pour les émissions des transitions)
   * et etat(m).primitives (voir validateur-primitives.js).
   */
  verifierElements(m) {
    const etat = this.etat(m);
    etat.transitions = new Map();
    etat.transitionsCompletes = true;
    etat.workflows = [];
    etat.primitives = { timers: [], services: new Map(), subscriptions: [], complet: true };
    const origines = new Map(); // « entité:transition » → fichier qui la déclare
    for (const [nomFeature, f] of m.features) {
      for (const [nomFichier, { document: element, fichier }] of f.elements ?? new Map()) {
        if (!element) { etat.transitionsCompletes = false; etat.primitives.complet = false; continue; }
        if (typeof element.type !== 'string') {
          this.erreur('type-element-manquant', fichier, '/type', "un élément de fonctionnalité doit déclarer son type (ex. « type »: « workflow »)");
          etat.transitionsCompletes = false;
          etat.primitives.complet = false;
          continue;
        }
        const resolu = this.resoudreType(m, element.type, fichier, { avecModule: true });
        const fournisseur = resolu?.type;
        if (!fournisseur) { etat.transitionsCompletes = false; etat.primitives.complet = false; continue; }
        const version = versionDeLElement(element, fournisseur);
        if (version.code) {
          this.erreur(version.code, fichier, element.$schema === undefined ? '' : '/$schema', version.message);
          etat.transitionsCompletes = false;
          etat.primitives.complet = false;
          continue;
        }
        const { valide, erreurs } = valider(ajvPartage(), fournisseur.schemaId, element);
        for (const e of erreurs) this.erreur('schema', fichier, e.instancePath, e.message);
        if (!valide) { etat.transitionsCompletes = false; etat.primitives.complet = false; continue; }
        if (resolu.module === 'business-lifecycle' && element.type === 'workflow') etat.workflows.push({ document: element, fichier });
        const erreursAvant = this.anomalies.filter((a) => a.gravite === 'erreur' && a.fichier === fichier).length;
        const verifier = fournisseur.validateur && validateurCharge(fournisseur.validateur);
        if (verifier) {
          let resultat;
          try {
            resultat = verifier(element, this.contexteElement(m, fichier)) ?? {};
          } catch (e) {
            this.erreur('validateur-en-echec', fichier, '', `le validateur du type « ${element.type} » a échoué : ${messageDe(e)}`);
            etat.transitionsCompletes = false;
            etat.primitives.complet = false;
            continue;
          }
          if (resultat.incomplet) etat.transitionsCompletes = false;
          for (const t of resultat.transitions ?? []) {
            const cle = `${t.entity}:${t.id}`;
            if (origines.has(cle) && origines.get(cle) !== fichier) {
              this.erreur('transition-en-double', fichier, pointeur(...(t.chemin ?? [])), `la transition « ${t.id} » de « ${t.entity} » est déjà déclarée dans ${origines.get(cle)}`);
              continue;
            }
            origines.set(cle, fichier);
            if (!etat.transitions.has(t.entity)) etat.transitions.set(t.entity, new Set());
            etat.transitions.get(t.entity).add(t.id);
          }
        }
        const traduire = fournisseur.traducteur && traducteurCharge(fournisseur.traducteur);
        if (!traduire) continue;
        // Le traducteur ne s'appelle que sur un élément sans erreur : sinon ses erreurs sont déjà signalées.
        if (this.anomalies.filter((a) => a.gravite === 'erreur' && a.fichier === fichier).length > erreursAvant) { etat.primitives.complet = false; continue; }
        const ecritures = (this.ecritures ??= reecritures(this.projet));
        const traduction = traduireElement(traduire, element, (lus) => contexteDeTraduction({
          charge: m, feature: nomFeature, fichier: nomFichier, version: fournisseur.version, ecritures, lus,
        }));
        if (traduction.probleme) {
          this.erreur(traduction.probleme.code, fichier, '', `type « ${resolu.module}:${element.type} » : ${traduction.probleme.message}`);
          etat.primitives.complet = false;
          continue;
        }
        noterPrimitives(this, m, traduction.sortie, fichier);
      }
    }
    this.verifierEtapesAmbigues(etat.workflows);
  }

  /**
   * Étapes nommées (business-lifecycle 2.3.0) : une étape se désigne par <circuit>.<nom>, et les circuits sont
   * rangés par workflow. Un nom de circuit porté par deux workflows de la même entité rend la désignation ambiguë
   * dès qu'un de ces circuits nomme ses étapes (etape-ambigue ; docs/conception-documents.md, décision 3), que
   * l'entité ait un document ou non : plus strict que la décision 3, le refus n'aura pas à être étendu à l'étape 4,
   * sauf pour exiger le nom d'une étape citée par un document.
   */
  verifierEtapesAmbigues(workflows) {
    const vus = new Map(); // « entité:circuit » → { fichier, nomme }
    for (const { document: w, fichier } of workflows) {
      for (const [id, circuit] of Object.entries(w.approvals ?? {})) {
        const cle = `${w.entity}:${id}`;
        const nomme = (circuit.steps ?? []).some((s) => s.name !== undefined);
        const avant = vus.get(cle);
        if (!avant) { vus.set(cle, { fichier, nomme }); continue; }
        if (avant.fichier !== fichier && (nomme || avant.nomme)) {
          this.erreur('etape-ambigue', fichier, pointeur('approvals', id),
            `le circuit « ${id} » est aussi déclaré par un autre workflow de « ${w.entity} » (${avant.fichier}) : ses étapes nommées ne se désignent pas sans ambiguïté par « ${id}.<nom> »`);
        }
      }
    }
  }

  /** Module qui fournit le type parmi les dépendances de m, ou null (erreur signalée si on peut conclure). */
  resoudreType(m, type, fichier, { avecModule = false } = {}) {
    const candidats = [];
    let inconnu = false;
    for (const dep of m.module.dependsOn ?? []) {
      const cible = this.examinable(dep.module);
      if (!cible) { inconnu = true; continue; }
      if (cible.module.elementTypes?.[type]) candidats.push({ dep, cible });
    }
    if (candidats.length > 1) {
      this.erreur('type-element-ambigu', fichier, '/type', `le type « ${type} » est fourni par plusieurs dépendances : ${candidats.map((c) => c.dep.module).join(', ')}`);
      return null;
    }
    if (!candidats.length) {
      if (!inconnu) this.erreur('type-element-inconnu', fichier, '/type', `aucune dépendance du module « ${m.nom} » ne fournit le type « ${type} »${messageTypeInconnu(this, m, type)}`);
      return null;
    }
    const [{ dep, cible }] = candidats;
    if (dep.uses && !dep.uses.includes(`elementTypes.${type}`)) {
      this.avertissement('absent-de-uses', fichier, '/type', `le type « ${type} » vient de « ${dep.module} » mais elementTypes.${type} ne figure pas dans uses de la dépendance`);
    }
    const fourni = cible.types?.[type] ?? null; // null : schéma ou code défectueux, déjà signalé
    return avecModule ? { module: cible.nom, type: fourni } : fourni;
  }

  /** Contexte offert au validateur d'un type d'élément (voir docs/types-elements.md). */
  contexteElement(m, fichier) {
    const entites = m.domain.entities;
    const ptr = (chemin) => pointeur(...chemin);
    return {
      fichier,
      module: m.nom,
      entite: (nom) => entites[nom] ?? null,
      enumeration: (nom) => {
        const def = m.domain.enums?.[nom];
        if (!def) return null;
        return Array.isArray(def) ? [...def] : def.values.map((v) => v.code);
      },
      verifierEntite: (nom, chemin) => {
        if (entites[nom]) return entites[nom];
        this.erreur('reference-inconnue', fichier, ptr(chemin), `l'entité « ${nom} » n'existe pas dans le module « ${m.nom} »`);
        return null;
      },
      verifierMembre: (nomEntite, nom, chemin) => {
        const entite = entites[nomEntite];
        if (!entite || this.membre(entite, nom)) return Boolean(entite);
        this.erreur('reference-inconnue', fichier, ptr(chemin), `« ${nom} » n'est ni un attribut ni une relation de « ${nomEntite} »`);
        return false;
      },
      // Relation de l'entité vers une seule personne, l'entité des utilisateurs (excludeApprovers, business-lifecycle 2.6.0).
      verifierPersonne: (nomEntite, nom, chemin, { code, usage }) => {
        const entite = entites[nomEntite];
        if (!entite) return false;
        if (!this.membre(entite, nom)) {
          this.erreur('reference-inconnue', fichier, ptr(chemin), `« ${nom} » n'est ni un attribut ni une relation de « ${nomEntite} »`);
          return false;
        }
        const probleme = problemeDePersonne(this, m, nomEntite, nom);
        if (probleme) this.erreur(code, fichier, ptr(chemin), `${probleme} : ${usage}`);
        return !probleme;
      },
      verifierRole: (role, chemin) => {
        if (m.rolesPresents && !m.roles) return true; // roles.json invalide : déjà signalé
        if (m.roles?.roles?.[role]) return true;
        this.erreur('reference-inconnue', fichier, ptr(chemin), `le rôle « ${role} » n'est pas déclaré dans roles.json`);
        return false;
      },
      verifierExpression: (nomEntite, expr, chemin) => {
        const entite = entites[nomEntite];
        if (entite) this.verifierExpression(entite, nomEntite, expr, fichier, chemin);
      },
      verifierRegle: (ref, chemin, attentes = {}) => Boolean(this.verifierAppelRegle(m, ref, fichier, ptr(chemin), {
        usages: attentes.usage ? new Set([attentes.usage]) : null,
        params: Object.fromEntries((attentes.params ?? []).map((p) => [p, null])),
        entite: attentes.entity ?? null,
      })),
      verifierEvenement: (nom, chemin, { entity } = {}) => this.verifierEmission(m, nom, fichier, ptr(chemin), entity),
      evenement: (nom) => {
        const def = m.events?.events?.[nom];
        return def ? structuredClone(def) : null;
      },
      lireFichier: lecteurDAnnexes(m),
      verifierNotification: (id, chemin, { entity } = {}) => verifierAppelNotification(this, m, id, fichier, ptr(chemin), { entity }),
      // Action produce (business-lifecycle 2.4.0) : notée ici, vérifiée avec documents.json (validateur-documents.js).
      verifierProduction: (produce, chemin, { entity } = {}) => noterProduction(this, m, fichier, produce, chemin, { entity }),
      // Action assign (business-lifecycle 2.5.0) : notée ici, vérifiée avec le domaine (validateur-numerotation.js).
      verifierAttribution: (assign, chemin, { entity } = {}) => noterAttribution(this, m, fichier, assign, chemin, { entity }),
      // Action run (business-lifecycle 2.9.0) : notée ici, vérifiée avec actions.json (validateur-actions.js).
      verifierLancement: (run, chemin, { entity } = {}) => noterLancement(this, m, { run, fichier, chemin: ptr(chemin), entite: `${m.nom}:${entity}`, transition: true }),
      erreur: (code, chemin, message) => this.erreur(code, fichier, ptr(chemin), message),
      avertissement: (code, chemin, message) => this.avertissement(code, fichier, ptr(chemin), message),
    };
  }

  // ---------------------------------------------------------------- événements

  /** Émission d'un événement du module (action emit d'un workflow…). */
  verifierEmission(m, nom, fichier, chemin, entite) {
    const etat = this.etat(m);
    (etat.emis ??= new Set()).add(nom);
    if (m.evenementsPresents && !m.events) return true; // events.json invalide : déjà signalé
    const def = m.events?.events?.[nom];
    if (!def) {
      this.erreur('evenement-inconnu', fichier, chemin, `l'événement « ${nom} » n'est pas déclaré dans events.json du module`);
      return false;
    }
    if (entite && !def.entity) {
      this.erreur('entite-evenement-incoherente', fichier, chemin, `l'événement « ${nom} » n'a pas d'entité : il ne peut pas être émis pour « ${entite} »`);
      return false;
    }
    if (entite && m.domain.entities[def.entity] && def.entity !== entite) {
      this.erreur('entite-evenement-incoherente', fichier, chemin, `l'événement « ${nom} » concerne « ${def.entity} », pas « ${entite} »`);
      return false;
    }
    return true;
  }

  verifierEvenements(m) {
    const fichier = m.fichiers.events;
    if (m.evenementsPresents && !m.events) return;
    const evenements = m.events?.events ?? {};
    for (const [nom, def] of Object.entries(evenements)) {
      const base = ['events', nom];
      if (def.entity === undefined) continue; // événement sans entité (minuteur sans forEach) : ni from, ni lifecycle (schéma)
      const entite = m.domain.entities[def.entity];
      if (!entite) {
        this.erreur('reference-inconnue', fichier, pointeur(...base, 'entity'), `l'entité « ${def.entity} » n'existe pas dans le module « ${m.nom} »`);
        continue;
      }
      for (const [champ, f] of Object.entries(def.payload ?? {})) {
        if (!f.from) continue;
        const chemin = pointeur(...base, 'payload', champ, 'from');
        const avant = this.anomalies.length;
        this.verifierBind({ m, fichier, entite, nomEntite: def.entity }, f.from, chemin);
        const attribut = this.anomalies.length === avant && !f.from.includes('.') ? entite.attributes[f.from] : null;
        if (attribut && attribut.type !== f.type) {
          this.avertissement('type-incoherent', fichier, chemin, `« ${f.from} » est de type ${attribut.type}, le champ « ${champ} » de type ${f.type}`);
        }
      }
      (def.lifecycle?.fields ?? []).forEach((membre, i) => {
        if (!this.membre(entite, membre)) {
          this.erreur('reference-inconnue', fichier, pointeur(...base, 'lifecycle', 'fields', i), `« ${membre} » n'est ni un attribut ni une relation de « ${def.entity} »`);
        }
      });
    }
    (m.module.exports?.events ?? []).forEach((nom, i) => {
      if (!evenements[nom]) {
        this.erreur('reference-inconnue', m.fichiers.module, pointeur('exports', 'events', i), `l'événement exporté « ${nom} » n'est pas déclaré dans events.json`);
      }
    });
  }

  /**
   * Un événement jamais émis ne sert à rien (on ne conclut que si tous les éléments ont été vérifiés). Appelé
   * après les abonnements, dont les appels sortants émettent leurs événements de résultat.
   */
  verifierEvenementsEmis(m) {
    if (m.evenementsPresents && !m.events) return;
    const fichier = m.fichiers.events;
    const evenements = m.events?.events ?? {};
    if (this.etat(m).transitionsCompletes && this.etat(m).primitives?.complet !== false) {
      const emis = this.etat(m).emis ?? new Set();
      for (const [nom, def] of Object.entries(evenements)) {
        if (!def.lifecycle && !emis.has(nom)) {
          this.avertissement('evenement-jamais-emis', fichier, pointeur('events', nom),
            `l'événement « ${nom} » n'est émis ni par un workflow (emit), ni par le cycle de vie de son entité (lifecycle), ni par un minuteur, ni par le résultat d'un appel`);
        }
      }
    }
  }

  /**
   * Événement écouté : du module, ou préfixé et exporté par une dépendance. Renvoie sa définition,
   * undefined si elle n'est pas disponible (catalogue absent), ou null après avoir signalé l'erreur.
   * sansUses : ne pas rappeler que l'événement manque dans uses (l'abonnement le signale déjà).
   */
  resoudreEvenement(m, ref, fichier, chemin, { sansUses = false } = {}) {
    const [prefixe, nom] = ref.includes(':') ? ref.split(':') : [m.nom, ref];
    if (prefixe === m.nom) {
      if (m.evenementsPresents && !m.events) return undefined;
      const def = m.events?.events?.[nom];
      if (!def) this.erreur('evenement-inconnu', fichier, chemin, `l'événement « ${nom} » n'est pas déclaré dans events.json du module`);
      return def ?? null;
    }
    const dep = (m.module.dependsOn ?? []).find((d) => d.module === prefixe);
    if (!dep) {
      this.erreur('dependance-non-declaree', fichier, chemin, `« ${ref} » : le module « ${m.nom} » ne déclare pas de dépendance vers « ${prefixe} »`);
      return null;
    }
    if (!sansUses && dep.uses && !dep.uses.includes(`events.${nom}`)) {
      this.avertissement('absent-de-uses', fichier, chemin, `« ${ref} » est écouté mais events.${nom} ne figure pas dans uses de la dépendance`);
    }
    const cible = this.examinable(prefixe);
    if (!cible) return undefined;
    if (!(cible.module.exports?.events ?? []).includes(nom)) {
      this.erreur('evenement-non-exporte', fichier, chemin, `le module « ${prefixe} » n'exporte pas d'événement « ${nom} »`);
      return null;
    }
    return cible.events?.events?.[nom];
  }

  verifierAbonnements(m) {
    const ids = new Map();
    const apis = new Map();
    for (const f of m.features.values()) for (const a of f.document?.api ?? []) apis.set(a.id, a);
    for (const [nomFeature, f] of m.features) {
      const doc = f.subscriptions?.document;
      if (!doc) continue;
      const fichier = f.subscriptions.fichier;
      doc.subscriptions.forEach((abonnement, i) => {
        const base = ['subscriptions', i];
        if (ids.has(abonnement.id)) {
          this.erreur('abonnement-en-double', fichier, pointeur(...base, 'id'), `l'abonnement « ${abonnement.id} » est déjà déclaré dans la fonctionnalité « ${ids.get(abonnement.id)} »`);
        } else {
          ids.set(abonnement.id, nomFeature);
        }
        this.verifierAbonnement(m, abonnement, fichier, base, apis);
      });
    }
    verifierAbonnementsProduits(this, m, apis);
  }

  /**
   * Un abonnement, dans la forme écrite par l'analyste (noms du module sans préfixe) : événement écouté,
   * condition, réaction (notification, création, API, transition, appel sortant) et leurs expressions.
   * Sert aussi aux abonnements produits par un traducteur, une fois ramenés à cette forme
   * (verifierAbonnementsProduits, sansUses : la dépendance a été vérifiée sur l'élément).
   */
  verifierAbonnement(m, abonnement, fichier, base, apis, { sansUses = false } = {}) {
    const modele = abonnement.reaction?.notify?.template;
    if (modele) noterNotificationUtilisee(this, m, modele);
    const def = this.resoudreEvenement(m, abonnement.event, fichier, pointeur(...base, 'event'), { sansUses });
    if (def === null) return;
    // Modèle de notification : il doit porter sur l'événement écouté.
    if (modele) verifierAppelNotification(this, m, modele, fichier, pointeur(...base, 'reaction', 'notify', 'template'), def ? { event: abonnement.event } : {});
    // Variables des expressions : champs de la charge utile (non vérifiées si l'événement est inconnu).
    const options = def ? { params: Object.keys(def.payload ?? {}), nature: `champ de la charge utile de « ${abonnement.event} »` } : { variablesInconnues: true };
    const expression = (expr, chemin) => this.verifierExpression(null, null, expr, fichier, chemin, options);
    if (abonnement.when !== undefined) expression(abonnement.when, [...base, 'when']);
    const { reaction } = abonnement;
    const cheminReaction = [...base, 'reaction'];
    if (reaction.notify) {
      const { to } = reaction.notify;
      if (to && typeof to === 'object' && !Array.isArray(to) && Object.keys(to).length === 1 && 'role' in to) {
        if (!(m.rolesPresents && !m.roles) && !Object.hasOwn(m.roles?.roles ?? {}, to.role)) {
          this.erreur('reference-inconnue', fichier, pointeur(...cheminReaction, 'notify', 'to', 'role'), `le rôle « ${to.role} » n'est pas déclaré dans roles.json`);
        }
      } else {
        expression(to, [...cheminReaction, 'notify', 'to']);
      }
    }
    if (reaction.create) {
      const entite = Object.hasOwn(m.domain.entities, reaction.create.entity) ? m.domain.entities[reaction.create.entity] : undefined;
      if (!entite) {
        this.erreur('reference-inconnue', fichier, pointeur(...cheminReaction, 'create', 'entity'), `l'entité « ${reaction.create.entity} » n'existe pas dans le module « ${m.nom} »`);
      } else {
        for (const [membre, valeur] of Object.entries(reaction.create.set)) {
          if (!this.membre(entite, membre)) {
            this.erreur('reference-inconnue', fichier, pointeur(...cheminReaction, 'create', 'set', membre), `« ${membre} » n'est ni un attribut ni une relation de « ${reaction.create.entity} »`);
          }
          expression(valeur, [...cheminReaction, 'create', 'set', membre]);
        }
      }
    }
    if (reaction.callApi && [...m.features.values()].every((x) => x.document) && !apis.has(reaction.callApi)) {
      this.erreur('reference-inconnue', fichier, pointeur(...cheminReaction, 'callApi'), `l'API « ${reaction.callApi} » n'est déclarée par aucune fonctionnalité du module`);
    }
    // API create ou update appelée sur un événement : elle n'écrit, parmi ses champs, que ceux de la charge utile
    // de même nom. Un champ hors de la charge ne serait jamais écrit, en silence (relecture de l'étape 8 : un
    // attribut renommé sans le champ de charge homonyme).
    const api = reaction.callApi ? apis.get(reaction.callApi) : null;
    // (Une API update sur un événement sans entité est déjà refusée plus bas : reaction-sans-enregistrement.)
    if (def && ['create', 'update'].includes(api?.operation) && Array.isArray(api.fields) && (api.operation === 'create' || def.entity)) {
      for (const champ of api.fields.filter((c) => !Object.hasOwn(def.payload ?? {}, c))) {
        this.erreur('champ-hors-charge', fichier, pointeur(...cheminReaction, 'callApi'),
          `l'API « ${reaction.callApi} » (${api.operation}) écrit « ${champ} », qui n'est pas un champ de la charge utile de « ${abonnement.event} » : appelée sur cet événement, elle ne l'écrirait jamais (champs de la charge : ${Object.keys(def.payload ?? {}).join(', ') || 'aucun'})`);
      }
    }
    // Réactions qui agissent sur l'enregistrement de l'événement (record) : il faut un événement rattaché à une entité.
    const operationApi = reaction.callApi ? apis.get(reaction.callApi)?.operation : null;
    if (def && !def.entity && (reaction.transition !== undefined || ['update', 'transition'].includes(operationApi))) {
      const cle = reaction.transition !== undefined ? 'transition' : 'callApi';
      this.erreur('reaction-sans-enregistrement', fichier, pointeur(...cheminReaction, cle),
        `l'événement « ${abonnement.event} » n'a pas d'entité : ${cle === 'transition' ? 'une transition' : `l'API « ${reaction.callApi} » (${operationApi})`} porte sur l'enregistrement de l'événement, qui n'existe pas`);
    } else if (def?.entity && reaction.transition !== undefined) {
      const [prefixe] = abonnement.event.includes(':') ? abonnement.event.split(':') : [m.nom];
      if (prefixe !== m.nom) {
        this.erreur('transition-inconnue', fichier, pointeur(...cheminReaction, 'transition'),
          `« ${abonnement.event} » concerne une entité du module « ${prefixe} » : une réaction transition franchit une transition d'un workflow du module « ${m.nom} »`);
      } else {
        this.verifierTransition(m, def.entity, reaction.transition, fichier, pointeur(...cheminReaction, 'transition'));
      }
    }
    verifierReactionAction(this, m, abonnement, def, fichier, base);
    if (reaction.callService) {
      // Paramètres : une expression par paramètre, évaluée sur la charge utile, comme create.set (section 8.3).
      for (const [nom, valeur] of Object.entries(reaction.callService.with ?? {})) expression(valeur, [...cheminReaction, 'callService', 'with', nom]);
      verifierAppelSortant(this, m, abonnement, def, fichier, cheminReaction);
    }
  }

  // ---------------------------------------------------------------- règles

  /** Règles nommées du module (nom → { def, fichier, feature }), ou null si une fonctionnalité manque. */
  regles(m) {
    if (this.etat(m).regles !== undefined) return this.etat(m).regles;
    const regles = new Map();
    for (const nom of m.module.features ?? []) {
      const f = m.features.get(nom);
      if (!f || (f.rules && !f.rules.document)) { this.etat(m).regles = null; return null; }
      for (const [nomRegle, def] of Object.entries(f.rules?.document?.rules ?? {})) {
        if (!regles.has(nomRegle)) regles.set(nomRegle, { def, fichier: f.rules.fichier, feature: nom });
      }
    }
    this.etat(m).regles = regles;
    return regles;
  }

  /**
   * Résout une référence de règle depuis le module m : règle du module, de la plateforme, ou
   * exportée par une dépendance (« module:nom »). Renvoie { def, origine } (def null si les
   * métadonnées de la dépendance manquent), ou null après avoir signalé l'erreur.
   */
  resoudreRegle(m, ref, fichier, chemin) {
    const [prefixe, nom] = ref.includes(':') ? ref.split(':') : [null, ref];
    if (!prefixe || prefixe === m.nom) {
      const locale = this.regles(m)?.get(nom);
      if (locale) {
        (this.etat(m).reglesAppelees ??= new Set()).add(nom);
        return { def: locale.def, origine: 'local' };
      }
      if (!prefixe && REGLES_PLATEFORME[nom]) return { def: REGLES_PLATEFORME[nom], origine: 'plateforme' };
      if (!this.regles(m)) return { def: null, origine: 'local' }; // fonctionnalité manquante : on ne conclut pas
      this.erreur('regle-inconnue', fichier, chemin,
        `la règle « ${ref} » n'existe ni dans les rules.json du module ni dans la bibliothèque de la plateforme (${Object.keys(REGLES_PLATEFORME).join(', ')})`);
      return null;
    }
    const dep = (m.module.dependsOn ?? []).find((d) => d.module === prefixe);
    if (!dep) {
      this.erreur('dependance-non-declaree', fichier, chemin, `« ${ref} » : le module « ${m.nom} » ne déclare pas de dépendance vers « ${prefixe} »`);
      return null;
    }
    if (dep.uses && !dep.uses.includes(`rules.${nom}`)) {
      this.avertissement('absent-de-uses', fichier, chemin, `« ${ref} » est utilisée mais rules.${nom} ne figure pas dans uses de la dépendance`);
    }
    const cible = this.examinable(prefixe);
    if (!cible) return { def: null, origine: 'dependance' };
    if (!(cible.module.exports?.rules ?? []).includes(nom)) {
      this.erreur('regle-non-exportee', fichier, chemin, `le module « ${prefixe} » n'exporte pas de règle « ${nom} »`);
      return null;
    }
    return { def: this.regles(cible)?.get(nom)?.def ?? null, origine: 'dependance' };
  }

  /**
   * Vérifie un appel de règle : existence, usage compatible avec l'endroit de l'appel, paramètres
   * déclarés et obligatoires fournis, entité compatible. `params` : objet nom → valeur (null si la
   * valeur n'est pas à vérifier). Les valeurs des paramètres « field » doivent nommer un attribut ou
   * une relation de l'entité de l'appel.
   */
  verifierAppelRegle(m, ref, fichier, chemin, { usages = null, params = {}, entite = null, cheminParams = null } = {}) {
    const resolue = this.resoudreRegle(m, ref, fichier, chemin);
    if (!resolue?.def) return resolue;
    const { def, origine } = resolue;
    if (usages && !usages.has(def.usage)) {
      this.erreur('usage-regle-incompatible', fichier, chemin,
        `la règle « ${ref} » est de type « ${def.usage} » ; ici, il faut une règle de type ${[...usages].map((u) => `« ${u} »`).join(' ou ')}`);
    }
    if (origine === 'local' && def.entity && m.domain.entities[def.entity] && entite && def.entity !== entite) {
      this.erreur('entite-regle-incompatible', fichier, chemin, `la règle « ${ref} » porte sur « ${def.entity} », pas sur « ${entite} »`);
    }
    const declares = def.params ?? {};
    const cheminDe = (nom) => (cheminParams ? pointeur(...cheminParams, nom) : chemin);
    for (const [nom, valeur] of Object.entries(params)) {
      if (!declares[nom]) {
        this.erreur('parametre-inconnu', fichier, cheminDe(nom), `la règle « ${ref} » n'a pas de paramètre « ${nom} »${Object.keys(declares).length ? ` (paramètres : ${Object.keys(declares).join(', ')})` : ''}`);
      } else if (declares[nom].field && typeof valeur === 'string' && entite) {
        const def2 = this.courant?.domain.entities[entite] ?? m.domain.entities[entite];
        if (def2 && !this.membre(def2, valeur)) {
          this.erreur('reference-inconnue', fichier, cheminDe(nom), `« ${valeur} » n'est ni un attribut ni une relation de « ${entite} »`);
        } else if (def2 && estUtilisateurCourant(def)) {
          const probleme = problemeDuChampUtilisateur(this, this.courant ?? m, entite, valeur);
          if (probleme) this.erreur(probleme.code, fichier, cheminDe(nom), probleme.message);
        }
      }
    }
    for (const [nom, p] of Object.entries(declares)) {
      if (p.required && !Object.hasOwn(params, nom)) {
        this.erreur('parametre-manquant', fichier, chemin, `la règle « ${ref} » attend le paramètre « ${nom} »`);
      }
    }
    return resolue;
  }

  /** Règles de rules.json : entité, niveau (appel, expression), noms uniques, exports, cycles. */
  verifierRegles(m) {
    const vues = new Map();
    const appels = new Map(); // règle → règles locales appelées (détection des cycles)
    for (const [nomFeature, f] of m.features) {
      const doc = f.rules?.document;
      if (!doc) continue;
      for (const [nom, def] of Object.entries(doc.rules)) {
        const base = ['rules', nom];
        if (vues.has(nom)) {
          this.erreur('regle-en-double', f.rules.fichier, pointeur(...base), `la règle « ${nom} » est déjà déclarée dans la fonctionnalité « ${vues.get(nom)} »`);
          continue;
        }
        vues.set(nom, nomFeature);
        let entite = null;
        if (def.entity) {
          entite = m.domain.entities[def.entity];
          if (!entite) {
            this.erreur('reference-inconnue', f.rules.fichier, pointeur(...base, 'entity'), `l'entité « ${def.entity} » n'existe pas dans le module « ${m.nom} »`);
            continue;
          }
        }
        const params = Object.keys(def.params ?? {});
        const appelees = new Set();
        appels.set(nom, appelees);
        const courant = this.courant;
        // Les appels internes sont collectés pour détecter les cycles.
        const noter = (ref) => { if (!ref.includes(':') || ref.startsWith(`${m.nom}:`)) appelees.add(ref.replace(`${m.nom}:`, '')); };
        if (def.rule) {
          noter(def.rule);
          const booleens = new Set(['validation', 'condition', 'filter']);
          const usages = booleens.has(def.usage) ? booleens : new Set([def.usage]);
          this.verifierAppelRegle(m, def.rule, f.rules.fichier, pointeur(...base, 'rule'), {
            usages, params: def.with ?? {}, entite: def.entity ?? null, cheminParams: [...base, 'with'],
          });
          for (const [p, valeur] of Object.entries(def.with ?? {})) {
            this.verifierExpression(entite, def.entity, valeur, f.rules.fichier, [...base, 'with', p], { params });
          }
        }
        if (def.expr !== undefined) {
          parcourirExpression(def.expr, (type, _c, d) => { if (type === 'regle') noter(d.ref); });
          this.verifierExpression(entite, def.entity, def.expr, f.rules.fichier, [...base, 'expr'], { params });
        }
        this.courant = courant;
      }
    }
    this.verifierCyclesRegles(m, appels);

    const regles = this.regles(m);
    if (regles) {
      (m.module.exports?.rules ?? []).forEach((nom, i) => {
        if (!regles.has(nom)) this.erreur('reference-inconnue', m.fichiers.module, pointeur('exports', 'rules', i), `la règle exportée « ${nom} » n'est déclarée dans aucun rules.json du module`);
      });
    }
  }

  /**
   * Une règle du module que rien n'applique est sans effet. Une règle de validation portant sur une
   * entité s'applique d'office (à chaque création ou modification) ; les autres doivent être appelées.
   * Les règles exportées ou ouvertes à la surcharge peuvent servir ailleurs : elles sont ignorées.
   */
  verifierReglesInutilisees(m) {
    const regles = this.regles(m);
    if (!regles || !this.etat(m).transitionsCompletes) return; // un élément non vérifié pourrait l'appeler
    const appelees = this.etat(m).reglesAppelees ?? new Set();
    const exportees = new Set(m.module.exports?.rules ?? []);
    for (const [nom, { def, fichier }] of regles) {
      if (def.usage === 'validation' && def.entity) continue;
      if (appelees.has(nom) || exportees.has(nom) || m.module.extensionPoints?.[`rules.${nom}`]) continue;
      this.avertissement('regle-jamais-appliquee', fichier, pointeur('rules', nom),
        def.usage === 'validation'
          ? `la règle de validation « ${nom} » ne déclare pas d'entité et n'est appelée nulle part : elle ne s'applique jamais`
          : `la règle « ${nom} » n'est appelée nulle part (workflow, rôles, expressions, autres règles) : elle est sans effet`);
    }
  }

  verifierCyclesRegles(m, appels) {
    const etat = new Map();
    const pile = [];
    const visiter = (nom) => {
      etat.set(nom, 1);
      pile.push(nom);
      for (const suivante of appels.get(nom) ?? []) {
        if (!appels.has(suivante)) continue;
        if (etat.get(suivante) === 1) {
          const cycle = [...pile.slice(pile.indexOf(suivante)), suivante];
          const { fichier } = this.regles(m)?.get(suivante) ?? {};
          this.erreur('cycle-regles', fichier ?? m.fichiers.module, pointeur('rules', suivante), `les règles s'appellent en boucle : ${cycle.join(' → ')}`);
        } else if (!etat.get(suivante)) {
          visiter(suivante);
        }
      }
      pile.pop();
      etat.set(nom, 2);
    };
    for (const nom of appels.keys()) if (!etat.get(nom)) visiter(nom);
  }

  /** La transition est-elle déclarée par un élément du module pour cette entité ? */
  verifierTransition(m, nomEntite, transition, fichier, chemin) {
    if (!this.etat(m).transitionsCompletes) return; // un élément n'a pas pu être vérifié : on ne conclut pas
    if (!this.etat(m).transitions.get(nomEntite)?.has(transition)) {
      const connues = [...(this.etat(m).transitions.get(nomEntite) ?? [])];
      this.erreur('transition-inconnue', fichier, chemin,
        `aucun workflow du module ne déclare de transition « ${transition} » pour « ${nomEntite} »`
        + (connues.length ? ` (transitions : ${connues.join(', ')})` : ''));
    }
  }

  // ---------------------------------------------------------------- écrans

  /** Écrans du module (id → { document, fichier, feature }), ou null si une fonctionnalité manque. */
  ecrans(m) {
    if (this.etat(m).ecrans !== undefined) return this.etat(m).ecrans;
    const ecrans = new Map();
    for (const nom of m.module.features ?? []) {
      const f = m.features.get(nom);
      if (!f) { this.etat(m).ecrans = null; return null; }
      for (const [id, e] of f.screens ?? []) if (!ecrans.has(id)) ecrans.set(id, { ...e, feature: nom });
    }
    this.etat(m).ecrans = ecrans;
    return ecrans;
  }

  /** Icône (menu, composant, entrée d'une liste) absente de la bibliothèque et des icônes du projet (docs/icones.md). */
  verifierIcone(icone, fichier, chemin) {
    if (typeof icone !== 'string' || !icone || ICONES_WF.has(icone) || iconeConnue(icone, this.projet.icons?.document?.icons)) return;
    this.avertissement('icone-inconnue', fichier, chemin, icone.startsWith(PREFIXE_DU_PROJET)
      ? `l'icône « ${icone} » n'est pas dans les icônes du projet (icons.json) : elle ne s'affichera pas`
      : `l'icône « ${icone} » n'existe pas dans la bibliothèque : elle s'affichera comme un carré en pointillés`);
  }

  /** Icônes du projet (icons.json) : ce que le schéma ne sait pas mesurer, la taille et l'emboîtement d'un dessin. */
  verifierIconesDuProjet() {
    const { document, fichier } = this.projet.icons ?? {};
    for (const [nom, icone] of Object.entries(document?.icons ?? {})) {
      const defaut = defautDeLIcone(icone);
      if (defaut) this.erreur('icone-invalide', fichier, pointeur('icons', nom), `l'icône « ${icone.label} » ${defaut}`);
    }
  }

  verifierEcrans(m) {
    const vus = new Map();
    for (const [nomFeature, f] of m.features) {
      for (const [id, { document: ecran, fichier }] of f.screens ?? []) {
        if (vus.has(id)) {
          this.erreur('ecran-en-double', fichier, '/id', `l'écran « ${id} » existe déjà dans la fonctionnalité « ${vus.get(id)} »`);
          continue;
        }
        vus.set(id, nomFeature);
        if (!ecran) continue;
        let entite = null;
        if (ecran.entity) {
          entite = m.domain.entities[ecran.entity];
          if (!entite) this.erreur('reference-inconnue', fichier, '/entity', `l'entité « ${ecran.entity} » n'existe pas dans le module « ${m.nom} »`);
        }
        const contexte = { m, fichier, feature: nomFeature, entite, nomEntite: ecran.entity, ecranSansEntite: !ecran.entity, template: ecran.template, contenu: ecran.content };
        verifierIdsComposants(this, ecran.content, fichier);
        this.parcourirContenu(ecran.content, ['content'], contexte);
        for (const { nom: icone, chemin } of iconesDuContenu(ecran.content)) this.verifierIcone(icone, fichier, pointeur(...chemin));
        verifierModeleEcran(this, ecran, fichier, contexte);
        verifierEnTete(this, m, ecran, fichier);
      }
    }
  }

  parcourirContenu(contenu, chemin, ctx) {
    if (Array.isArray(contenu)) {
      contenu.forEach((n, i) => this.parcourirContenu(n, [...chemin, i], ctx));
      return;
    }
    if (contenu === null || typeof contenu !== 'object') return;
    const [nom] = Object.keys(contenu);
    this.verifierComposant(nom, contenu[nom], [...chemin, nom], ctx);
  }

  verifierComposant(nom, corps, chemin, ctx) {
    const { fichier } = ctx;
    const nomWf = nom.startsWith('wf-') ? nom : `wf-${nom}`;
    const wf = REGISTRE_WF.composants[nomWf];
    if (nom !== 'field' && !wf) {
      if (nom.includes('-') && !nom.startsWith('wf-')) {
        this.avertissement('composant-de-projet', fichier, pointeur(...chemin),
          `« ${nom} » n'est pas un composant wf ${REGISTRE_WF.version} : composant de projet, non vérifié`);
      } else {
        this.erreur('composant-inconnu', fichier, pointeur(...chemin), `« ${nom} » n'est ni un composant wf ${REGISTRE_WF.version} ni field`);
      }
      return;
    }
    if (Array.isArray(corps)) { this.parcourirContenu(corps, chemin, ctx); return; }
    if (corps === null || typeof corps !== 'object') return;

    for (const attribut of Object.keys(corps)) {
      if (attribut === 'content' || attribut === 'slots') continue;
      const connu = nom === 'field'
        ? ATTRIBUTS_FIELD.has(attribut)
        : ATTRIBUTS_PLATEFORME.has(attribut) || (ATTRIBUTS_LISTE.has(attribut) && COMPOSANTS_LISTE.has(nomWf)) || wf.attributs.includes(attribut)
          || REGISTRE_WF.attributsGlobaux.includes(attribut) || /^(data|aria)-/.test(attribut);
      if (!connu) {
        this.avertissement('attribut-inconnu', fichier, pointeur(...chemin, attribut),
          nom === 'field' ? `attribut « ${attribut} » non prévu pour field` : `attribut « ${attribut} » inconnu de ${nomWf} (wf ${REGISTRE_WF.version})`);
      }
    }
    if (wf && wf.slots.length) {
      for (const slot of Object.keys(corps.slots ?? {})) {
        if (!wf.slots.includes(slot)) this.avertissement('attribut-inconnu', fichier, pointeur(...chemin, 'slots', slot), `slot « ${slot} » inconnu de ${nomWf} (slots : ${wf.slots.join(', ')})`);
      }
    }

    // Entité à laquelle se rapportent les liaisons du composant : la sienne (entity, relation) ou celle de l'écran.
    const local = this.entiteDuComposant(corps, chemin, ctx);
    if (corps.bind !== undefined) {
      const liste = Array.isArray(corps.bind);
      if (liste && !COMPOSANTS_A_COLONNES.has(nomWf)) {
        this.erreur('bind-multiple', fichier, pointeur(...chemin, 'bind'), `seuls un tableau, une liste ou un calendrier acceptent plusieurs bind ; « ${nom} » n'en prend qu'un`);
      } else if (local.sansEntite) {
        this.erreur('bind-sans-entite', fichier, pointeur(...chemin, 'bind'), "bind impossible : l'écran ne déclare pas d'entité");
      } else if (local.entite) {
        const chemins = liste ? corps.bind : [corps.bind];
        chemins.forEach((b, i) => this.verifierBind(local, b, pointeur(...chemin, 'bind', ...(liste ? [i] : []))));
      }
    }
    const triVerifie = nom !== 'field' && verifierAgregat(this, nom, nomWf, corps, chemin, ctx, local);
    if (nom !== 'field') verifierCalendrier(this, nomWf.slice(3), corps, chemin, ctx, local);
    this.verifierAjoutsEcran(corps, chemin, ctx, local, triVerifie);
    this.verifierVues(nomWf, corps, chemin, ctx, local);
    if (COMPOSANTS_LISTE.has(nomWf)) this.verifierOuverture(corps, chemin, ctx, local);

    if (corps.transition && ctx.entite) this.verifierTransition(ctx.m, ctx.nomEntite, corps.transition, fichier, pointeur(...chemin, 'transition'));

    (corps.roles ?? []).forEach((role, i) => {
      const ptr = pointeur(...chemin, 'roles', i);
      const roles = ctx.m.roles?.roles;
      if (!roles) return;
      if (!roles[role]) {
        this.erreur('reference-inconnue', fichier, ptr, `le rôle « ${role} » n'est pas déclaré dans roles.json`);
      } else if (!(roles[role].features ?? []).includes(ctx.feature)) {
        this.avertissement('role-sans-acces', fichier, ptr, `le rôle « ${role} » n'a pas accès à la fonctionnalité « ${ctx.feature} » : il ne verra jamais cet écran`);
      }
    });

    if (corps.content !== undefined) this.parcourirContenu(corps.content, [...chemin, 'content'], ctx);
    for (const [slot, contenu] of Object.entries(corps.slots ?? {})) this.parcourirContenu(contenu, [...chemin, 'slots', slot], ctx);
  }

  /**
   * Entité à laquelle se rapportent bind, sort, search et filters d'un composant : celle que désigne
   * son attribut entity (tableau de bord), la cible de sa relation, sinon celle de l'écran.
   */
  entiteDuComposant(corps, chemin, ctx) {
    const { m, fichier } = ctx;
    if (corps.entity !== undefined) {
      const entite = m.domain.entities[corps.entity] ?? null;
      if (!entite) this.erreur('reference-inconnue', fichier, pointeur(...chemin, 'entity'), `l'entité « ${corps.entity} » n'existe pas dans le module « ${m.nom} »`);
      return { m, fichier, entite, nomEntite: corps.entity, sansEntite: false };
    }
    if (corps.relation !== undefined && ctx.entite) {
      const relation = ctx.entite.relations?.[corps.relation];
      if (!relation) {
        this.erreur('reference-inconnue', fichier, pointeur(...chemin, 'relation'), `« ${corps.relation} » n'est pas une relation de « ${ctx.nomEntite} »`);
        return { m, fichier, entite: null, nomEntite: null, sansEntite: false };
      }
      if (relation.kind !== 'oneToMany' && relation.kind !== 'manyToMany') {
        this.erreur('relation-invalide', fichier, pointeur(...chemin, 'relation'), `« ${corps.relation} » mène à un seul élément : un tableau affiche une relation vers plusieurs éléments`);
      }
      const [prefixe, nomCible] = relation.target.includes(':') ? relation.target.split(':') : [m.nom, relation.target];
      const cible = prefixe === m.nom ? m : this.examinable(prefixe);
      return { m: cible ?? m, fichier, entite: cible?.domain?.entities?.[nomCible] ?? null, nomEntite: relation.target, sansEntite: false };
    }
    return { m, fichier, entite: ctx.entite, nomEntite: ctx.nomEntite, sansEntite: ctx.ecranSansEntite };
  }

  /** Ajouts de la plateforme qui précisent l'exécution : navigation, requête d'un tableau, condition d'affichage. */
  verifierAjoutsEcran(corps, chemin, ctx, local, triVerifie = false) {
    const { m, fichier } = ctx;
    // Bouton d'export (docs/conception-rapports.md, décision R1) : target désigne un tableau de l'écran ; sans target,
    // il exporte le tableau principal, qui doit exister.
    if (corps.operation === 'export' && !tableauAExporter(ctx.contenu, corps.target)) {
      if (corps.target !== undefined) this.erreur('export-sans-tableau', fichier, pointeur(...chemin, 'target'), `« ${corps.target} » n'est l'id d'aucun tableau exportable de l'écran (une liste ou une synthèse, sans relation)`);
      else this.avertissement('export-sans-tableau', fichier, pointeur(...chemin, 'operation'), "l'écran n'a pas de tableau à exporter (une liste ou une synthèse, sans relation) : le bouton ne fera rien");
    }
    if (corps.screen !== undefined) {
      const ecrans = this.ecrans(m);
      if (ecrans && !ecrans.has(corps.screen)) {
        this.erreur('ecran-introuvable', fichier, pointeur(...chemin, 'screen'), `l'écran « ${corps.screen} » n'existe dans aucune fonctionnalité du module (fichier screens/${corps.screen}.json)`);
      }
    }
    const entiteRegle = local.m === m ? local.nomEntite : null;
    if (corps.filter !== undefined) this.verifierAppelRegle(m, corps.filter, fichier, pointeur(...chemin, 'filter'), { usages: new Set(['filter']), entite: entiteRegle });
    if (corps.when !== undefined) this.verifierAppelRegle(m, corps.when, fichier, pointeur(...chemin, 'when'), { usages: new Set(['condition']), entite: ctx.nomEntite ?? null });
    // Sans entité, une seule anomalie par composant (celle du bind s'il y en a un).
    let sansEntiteSignale = corps.bind !== undefined && Boolean(local.sansEntite);
    for (const attribut of ['sort', 'search', 'filters']) {
      if (attribut === 'sort' && triVerifie) continue;
      (corps[attribut] ?? []).forEach((valeur, i) => {
        const ptr = pointeur(...chemin, attribut, i);
        if (local.sansEntite) {
          if (!sansEntiteSignale) this.erreur('bind-sans-entite', fichier, ptr, `${attribut} impossible : ni l'écran ni le composant ne déclarent d'entité`);
          sansEntiteSignale = true;
          return;
        }
        if (!local.entite) return;
        if (attribut === 'filters' && libelleDEtape(corps.source, valeur) !== undefined) return;
        const probleme = this.problemeDeChemin(local.m, local.entite, local.nomEntite, attribut === 'sort' ? valeur.replace(/^-/, '') : valeur);
        if (probleme) this.erreur('reference-inconnue', fichier, ptr, `${probleme} (${attribut} « ${valeur} »)`);
      });
    }
  }

  /** Vues d'une liste (docs/conception-vues-et-ouverture.md, section 3). */
  verifierVues(nomWf, corps, chemin, ctx, local) {
    if (!Array.isArray(corps.views)) return;
    const { m, fichier } = ctx;
    const ici = pointeur(...chemin, 'views');
    const refus = !COMPOSANTS_LISTE.has(nomWf) || !Array.isArray(corps.bind) ? 'des vues vont sur un tableau ou une liste reliés aux données (bind)'
      : corps.relation !== undefined ? "les lignes liées d'une fiche (relation) n'ont pas de vues"
        : ![undefined, false, 'false'].includes(corps.selectable) ? "un tableau où l'on choisit une ligne (selectable) n'a pas de vues"
          : null;
    if (refus) { this.erreur('vues-sans-liste', fichier, ici, refus); return; }
    const noms = new Set();
    corps.views.forEach((vue, i) => {
      if (noms.has(vue.name)) this.erreur('vue-en-double', fichier, pointeur(...chemin, 'views', i, 'name'), `la vue « ${vue.name} » est déjà déclarée dans cette liste`);
      noms.add(vue.name);
      if (vue.filter !== undefined) {
        this.verifierAppelRegle(m, vue.filter, fichier, pointeur(...chemin, 'views', i, 'filter'), { usages: new Set(['filter']), entite: local.m === m ? local.nomEntite : null });
      }
      if (!local.entite) return;
      (vue.sort ?? []).forEach((tri, j) => {
        const probleme = this.problemeDeChemin(local.m, local.entite, local.nomEntite, tri.replace(/^-/, ''));
        if (probleme) this.erreur('reference-inconnue', fichier, pointeur(...chemin, 'views', i, 'sort', j), `${probleme} (sort « ${tri} »)`);
      });
    });
  }

  /** Mode d'ouverture proposé (open) : sans fiche à ouvrir, il ne ferait rien. */
  verifierOuverture(corps, chemin, ctx, local) {
    if (corps.open === undefined) return;
    const ptr = pointeur(...chemin, 'open');
    if (!OUVERTURES.includes(corps.open)) {
      this.erreur('ouverture-invalide', ctx.fichier, ptr, `« ${corps.open} » n'est pas une ouverture : ${OUVERTURES.join(', ')}`);
      return;
    }
    const ecran = corps.screen === undefined ? null : this.ecrans(ctx.m)?.get(corps.screen)?.document;
    if (corps.screen !== undefined && !ecran) return; // écran introuvable, déjà signalé
    const sansFiche = !Array.isArray(corps.bind) || corps.relation !== undefined || ![undefined, false, 'false'].includes(corps.selectable);
    if (sansFiche || (ecran && (ecran.template !== 'form' || ecran.entity !== local.nomEntite))) {
      this.erreur('ouverture-sans-fiche', ctx.fichier, ptr, "open n'a d'effet que si la ligne ouvre la fiche de l'enregistrement : un écran form de la même entité, ou la fiche générée");
    }
  }

  /**
   * Premier segment inconnu d'un chemin de relations (« beneficiaire.structure ») depuis une entité : sa
   * description, ou null. Le parcours s'arrête, sans rien dire, sur un attribut ou une entité introuvable
   * (déjà signalée) : il ne juge que l'existence des membres.
   */
  segmentInconnu(m, entiteDepart, nomDepart, chemin) {
    let entite = entiteDepart;
    let nomEntite = nomDepart;
    let module = m;
    for (const segment of chemin.split('.')) {
      if (!entite) return null;
      if (!this.membre(entite, segment)) return `« ${segment} » n'est ni un attribut ni une relation de « ${nomEntite} »`;
      const cible = entite.relations?.[segment]?.target;
      if (!cible) return null;
      const [prefixe, nomCible] = cible.includes(':') ? cible.split(':') : [module.nom, cible];
      if (prefixe !== module.nom) module = this.examinable(prefixe);
      entite = module?.domain?.entities?.[nomCible];
      nomEntite = cible;
    }
    return null;
  }

  /** Vérifie un chemin « attribut » ou « relation.….attribut » depuis l'entité de l'écran. */
  verifierBind(ctx, chemin, ptr) {
    const probleme = this.problemeDeChemin(ctx.m, ctx.entite, ctx.nomEntite, chemin);
    if (probleme) this.erreur('reference-inconnue', ctx.fichier, ptr, `${probleme} (bind « ${chemin} »)`);
  }

  /**
   * Chemin « attribut » ou « relation.….attribut » depuis une entité : renvoie la description du
   * problème, ou null s'il est valide (ou invérifiable : cible d'une relation introuvable, déjà signalée).
   */
  problemeDeChemin(m, entiteDepart, nomDepart, chemin) {
    let entite = entiteDepart;
    let nomEntite = nomDepart;
    let module = m;
    const segments = chemin.split('.');
    for (const [i, segment] of segments.entries()) {
      if (!this.membre(entite, segment)) return `« ${segment} » n'est ni un attribut ni une relation de « ${nomEntite} »`;
      if (i === segments.length - 1) return null;
      // Un attribut de type reference se traverse comme une relation vers un seul élément.
      const attribut = entite.attributes?.[segment];
      const cible = entite.relations?.[segment]?.target ?? (attribut?.type === 'reference' ? attribut.reference : null);
      if (!cible) return `« ${segment} » est un attribut de « ${nomEntite} » : le chemin « ${chemin} » ne peut pas aller plus loin`;
      const [prefixe, nomCible] = cible.includes(':') ? cible.split(':') : [module.nom, cible];
      if (prefixe !== module.nom) module = this.examinable(prefixe);
      entite = module?.domain?.entities?.[nomCible];
      nomEntite = cible;
      if (!entite) return null;
    }
    return null;
  }

  // ---------------------------------------------------------------- cycles

  verifierCycles() {
    const etat = new Map(); // undefined : non visité, 1 : en cours, 2 : terminé
    const pile = [];
    const signales = new Set();
    const visiter = (nom) => {
      etat.set(nom, 1);
      pile.push(nom);
      const m = this.examinable(nom);
      for (const dep of m?.module.dependsOn ?? []) {
        if (dep.module === nom || !this.modules.has(dep.module)) continue;
        if (etat.get(dep.module) === 1) {
          const cycle = [...pile.slice(pile.indexOf(dep.module)), dep.module];
          const cle = [...cycle].slice(0, -1).sort().join(',');
          if (!signales.has(cle)) {
            signales.add(cle);
            this.erreur('cycle-dependances', m.fichiers.module, '/dependsOn', `cycle de dépendances entre modules : ${cycle.join(' → ')}`);
          }
        } else if (!etat.get(dep.module)) {
          visiter(dep.module);
        }
      }
      pile.pop();
      etat.set(nom, 2);
    };
    for (const nom of this.modules.keys()) if (!etat.get(nom)) visiter(nom);
  }
}
