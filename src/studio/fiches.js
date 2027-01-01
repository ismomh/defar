// Fiche d'un élément du modèle (GET /api/modele/element, docs/conception-studio-echelle.md, décisions 5 et 9,
// sections 6 et 7) : ce que les vues du groupe « Modèle » montrent d'un seul élément, calculé par les fonctions
// de vues.js restreintes à cet élément, avec « Utilisé par » (index src/utilisations.js) et l'empreinte complète.
// Seule la fiche porte son adresse : les éléments qu'elle cite (Utilisé par,
// relations entrantes, rôles…) donnent sorte, module et nom, et le client en calcule l'adresse (adresses.js), comme
// pour l'index. Rien n'est inventé : un élément introuvable est refusé ; les scénarios tenus à l'écart ne sont jamais
// lus, et le jeu d'essai ne l'est que par ses propres fiches (`jeuEssai`, `donnees`, fiche-application.js).
import { lecteurEspace, libelles } from '../lieux.js';
import { libelleParDefaut } from '../resolution.js';
import { complementsDeLAutomatisme, ficheDeLaReaction, ficheDuNumero, numerosDuModule } from './fiche-automatisme.js';
import { lecturesDuParametre, resoudre } from '../references.js';
import { contenuElement, empreinteDocument } from '../empreintes.js';
import { lecteurAvecCatalogue, libellesDesStructures, organisationDuProjet, texteChemin, texteCourtCondition, texteCourtPortee } from '../phrases-cloisonnement.js';
import { automatismes, diagrammesWorkflows, fichesEntites, reglesDeLEntite } from './vues.js';
import { lireExpression, REPLI_EXPRESSION } from '../maquettes/lecture.js';
import { rendusEcrans } from './vues-ecrans.js';
import { matriceDesRolesApplicatifs, vuesDroits } from './vues-droits.js';
import { adresseDe } from './adresses.js';
import { champsDunMessage, personnesDeLObjet } from './messages.js';
import { ElementInconnu } from './modele.js';
import { capaciteActive } from '../capacites.js';
import { entitesSuivies } from '../validateur-execution.js';
import { ficheDuDocument } from './fiche-document.js';
import { ficheDeLaReprise, fichiersDEssai } from './fiche-reprise.js';
import { ficheDuScenario } from './fiche-scenario.js';
import { entreesDeMenu, ficheDeLApplication, ficheDesDonnees, ficheDuJeuDEssai } from './fiche-application.js';
import { ajoutsDeLEcran, bibliothequeDuModule, cheminsDeLEcran, cheminsDeLEnTete, composantsDeLEcran, ecransDuCycle, membresDeLEntite, objetsACircuit, regleAppelee, responsablesDe } from './fiches-saisie.js';

// `enumeration` (liste de valeurs) : ajoutée au chantier 13, étape 6 (docs/conception-edition-directe.md, section 6) ;
// sa fiche s'ouvre depuis l'attribut qui l'utilise et par la recherche, et porte l'empreinte qui garde ses saisies.
export const SORTES_FICHE = ['module', 'fonctionnalite', 'entite', 'cycle', 'transition', 'ecran', 'role', 'roleApplicatif', 'droits', 'droitsApplication', 'automatisme', 'parametre', 'regle', 'enumeration', 'document', 'reprise', 'scenario', 'application', 'jeuEssai', 'donnees', 'numero', 'reaction'];
const NOM = /^[A-Za-z0-9_-]{1,120}$/;
const ACCES = { write: 'Écriture', read: 'Lecture', none: 'Aucun accès' };
const SANS_MODULE = new Set(['roleApplicatif', 'droitsApplication', 'application', 'jeuEssai']);
const AVEC_FONCTIONNALITE = new Set(['cycle', 'transition', 'ecran', 'automatisme', 'scenario', 'reaction']);

/** Élément désigné par la requête (sorte, module, nom, fonctionnalite, cycle), contrôlé. */
export function elementDemande(q) {
  const get = (k) => (typeof q.get === 'function' ? q.get(k) : q[k]) ?? null;
  const sorte = get('sorte');
  if (!SORTES_FICHE.includes(sorte)) throw new ElementInconnu(`sorte d'élément inconnue : ${String(sorte)} (attendu : ${SORTES_FICHE.join(', ')})`);
  const e = { sorte };
  const exiger = (cle) => {
    const v = get(cle);
    if (typeof v !== 'string' || !NOM.test(v)) throw new ElementInconnu(`élément demandé : « ${cle} » manquant ou illisible`);
    e[cle] = v;
  };
  if (!SANS_MODULE.has(sorte)) exiger('module');
  if (sorte === 'droitsApplication' || sorte === 'application' || sorte === 'jeuEssai') { e.nom = sorte === 'jeuEssai' ? 'essai' : 'application'; return e; }
  if (sorte !== 'droits' && sorte !== 'module') exiger('nom');
  if (sorte === 'module') e.nom = e.module;
  if (AVEC_FONCTIONNALITE.has(sorte)) exiger('fonctionnalite');
  if (sorte === 'transition') exiger('cycle');
  if (sorte === 'numero') exiger('entite');
  if (sorte === 'regle' && get('fonctionnalite')) exiger('fonctionnalite');
  return e;
}

/** Libellé d'un élément qui en cite un autre (ligne de « Utilisé par »). */
function libelleSource(espace, L, s) {
  const lire = (f) => espace.fichiers.get(f);
  switch (s.sorte) {
    case 'entite': return L.entite(s.module, s.nom);
    case 'ecran': { const d = lire(`modules/${s.module}/features/${s.fonctionnalite}/screens/${s.nom}.json`); return typeof d?.title === 'string' ? d.title : s.nom; }
    case 'cycle': case 'automatisme': return lire(`modules/${s.module}/features/${s.fonctionnalite}/${s.nom}.json`)?.label ?? s.nom;
    case 'regle': return lire(`modules/${s.module}/features/${s.fonctionnalite}/rules.json`)?.rules?.[s.nom]?.label ?? s.nom;
    case 'role': return L.role(s.module, s.nom);
    case 'roleApplicatif': return lire('app.json')?.roles?.[s.nom]?.label ?? s.nom;
    case 'fonctionnalite': return L.fonctionnalite(s.module, s.nom);
    case 'module': return L.module(s.module);
    case 'evenement': return L.evenement(s.module, s.nom);
    case 'notification': return L.notification(s.module, s.nom);
    case 'parametre': return L.parametre(s.module, s.nom);
    case 'abonnement': return lire(`modules/${s.module}/features/${s.fonctionnalite}/subscriptions.json`)?.subscriptions?.find((a) => a?.id === s.nom)?.label ?? s.nom;
    case 'scenario': return lire(`modules/${s.module}/features/${s.fonctionnalite}/scenarios.json`)?.scenarios?.find((x) => x?.id === s.nom)?.label ?? s.nom;
    case 'jeuEssai': return 'Jeu d\'essai';
    case 'document': return lire(`modules/${s.module}/documents.json`)?.documents?.[s.nom]?.label ?? s.nom;
    case 'reprise': return lire(`modules/${s.module}/imports.json`)?.imports?.[s.nom]?.label ?? s.nom;
    case 'approbation': return 'Approbation du rendu (signoffs.json)';
    case 'application': return 'Application';
    default: return s.nom ?? s.sorte;
  }
}

/** Lignes de « Utilisé par », dans l'ordre des sortes, avec libellé et adresse. */
function lignesUtilisePar(espace, index, element, options) {
  const L = libelles(lecteurEspace(espace));
  const ORDRE = ['ecran', 'cycle', 'regle', 'role', 'roleApplicatif', 'entite', 'automatisme', 'abonnement', 'evenement', 'notification', 'parametre', 'document', 'reprise', 'fonctionnalite', 'module', 'application', 'exigence', 'hypothese', 'scenario', 'approbation', 'donnees', 'jeuEssai', 'provenance'];
  const rang = (s) => { const i = ORDRE.indexOf(s); return i < 0 ? ORDRE.length : i; };
  return index.pour(element, options)
    .map(({ source, causes, via, transitions }) => ({ ...source, label: libelleSource(espace, L, source), causes, ...(via ? { via: via.map((v) => ({ ...v, label: L.regle(v.module, v.nom) })) } : {}), ...(transitions ? { transitions } : {}) }))
    .sort((a, b) => (rang(a.sorte) - rang(b.sorte)) || String(a.label).localeCompare(String(b.label), 'fr'));
}

/**
 * Relations d'autres entités (modules locaux) qui visent l'entité, groupées par entité qui les porte :
 * [{ module, entite, label, relations: [{ nom, label }] }].
 */
function relationsEntrantes(espace, module, nom) {
  const L = libelles(lecteurEspace(espace));
  const parEntite = new Map();
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/domain\.json$/.exec(f)?.[1];
    if (!m) continue;
    for (const [e, def] of Object.entries(doc?.entities ?? {})) {
      for (const [r, d] of Object.entries(def?.relations ?? {})) {
        if (typeof d?.target !== 'string') continue;
        const t = resoudre(d.target, m);
        if (t.module !== module || t.nom !== nom) continue;
        const cle = `${m}|${e}`;
        if (!parEntite.has(cle)) parEntite.set(cle, { module: m, entite: e, label: L.entite(m, e), relations: [] });
        parEntite.get(cle).relations.push({ nom: r, label: d.label ?? r });
      }
    }
  }
  return [...parEntite.values()];
}

/**
 * « Utilisé par » d'une entité, sans les entités qui ne la citent que par une relation : elles sont déjà dans
 * ses relations entrantes (la fiche ne dit pas deux fois la même chose).
 */
function sansRelationsEntrantes(lignes, entrantes) {
  const porteuses = new Set(entrantes.map((x) => `${x.module}|${x.entite}`));
  return lignes.filter((l) => !(l.sorte === 'entite' && porteuses.has(`${l.module}|${l.nom}`) && l.causes.every((c) => c === 'entite')));
}

/** Entité visée par une relation, pour en faire un lien : { module, entite }, ou null. */
function cibleDe(target, module) {
  if (typeof target !== 'string') return null;
  const t = resoudre(target, module);
  return { module: t.module, entite: t.nom };
}

/** Accès des rôles de module à une entité (roles.json de son module), hors « aucun accès ». */
function accesALEntite(espace, module, nom) {
  const roles = espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {};
  return Object.entries(roles).map(([r, d]) => {
    const x = d?.entities?.[nom];
    const acces = typeof x === 'string' ? x : x?.access ?? 'none';
    return { role: r, label: d?.label ?? r, acces: ACCES[acces] ?? acces };
  }).filter((x) => x.acces !== ACCES.none);
}

/** Fonctionnalité dont le rules.json déclare la règle (les règles sont nommées par module), ou null. */
function fonctionnaliteDeLaRegle(lire, module, nom) {
  return (lire(`modules/${module}/module.json`)?.features ?? []).find((x) => lire(`modules/${module}/features/${x}/rules.json`)?.rules?.[nom]) ?? null;
}

/** Élément demandé bien formé, mais absent du modèle (404). */
export class ElementIntrouvable extends ElementInconnu {
  constructor(message) { super(message); this.name = 'ElementIntrouvable'; }
}
const introuvable = (message) => { throw new ElementIntrouvable(message); };

/**
 * Fiche d'un élément. `index` : index des utilisations de l'espace (indexDesUtilisations). Rend
 * { sorte, module?, fonctionnalite?, nom, label, adresse, …contenu de la sorte, utilisePar, empreinte,
 * empreinteElement }.
 * - `empreinte` : SHA-256 de la fiche servie (avec `empreinteElement`). Une fiche montre aussi ce que d'autres
 *   fichiers disent de l'élément (« Utilisé par », relations entrantes, accès des rôles, rendu d'un écran avec
 *   les libellés du domaine) : c'est cette empreinte qui dit si la fiche ouverte est périmée (le serveur la sert
 *   aussi en ETag, et répond 304 à une demande qui la porte déjà).
 * - `empreinteElement` : SHA-256 du contenu propre de l'élément (empreinteElement de src/empreintes.js, celle
 *   de l'index en 12 caractères) ; elle servira au 13 à savoir qu'une saisie part d'un état dépassé.
 */
export function ficheElement(espace, element, { index, modele = null }) {
  const fiche = calculerFiche(espace, element, { index, modele });
  // `catalogue` ne dit « lu dans le catalogue » que d'un objet : la page « Application » en fait la liste de ses modules.
  const contenu = fiche.catalogue && element.sorte === 'entite' ? fiche.contenuCatalogue : contenuElement(espace, element);
  delete fiche.contenuCatalogue;
  const empreinteElement = contenu == null ? null : empreinteDocument(contenu);
  // L'empreinte de la fiche couvre celle de l'élément : un contenu changé sans effet sur ce que la fiche montre (les
  // rôles d'app.json pour la page « Application ») la ferait dire « inchangée », et la saisie suivante serait refusée.
  return { ...fiche, empreinte: empreinteDocument({ ...fiche, empreinteElement }), empreinteElement };
}

/** Module décrit par le projet : module.json, ou à défaut un fichier sous son dossier (module incomplet). */
const moduleLocal = (espace, module) => espace.fichiers.has(`modules/${module}/module.json`) || [...espace.fichiers.keys()].some((f) => f.startsWith(`modules/${module}/`));

function calculerFiche(espace, element, { index, modele = null }) {
  const { sorte, module, nom, fonctionnalite, cycle, entite } = element;
  const lire = lecteurEspace(espace);
  const L = libelles(lire);
  const local = moduleLocal(espace, module);
  const contenu = contenuElement(espace, element);
  const entete = (label, extra = {}) => ({ sorte, ...(module ? { module } : {}), ...(fonctionnalite ? { fonctionnalite } : {}), ...(cycle ? { cycle } : {}), ...(entite ? { entite } : {}), nom: element.nom ?? module, label, adresse: adresseDe(element), ...extra });
  // Une règle citée est indexée par son nom dans le module : sa fonctionnalité ne sert qu'à la lire.
  const cite = sorte === 'regle' ? { sorte, module, nom } : element;
  const utilisePar = (options) => lignesUtilisePar(espace, index, cite, options);

  if (sorte === 'droitsApplication') {
    // Matrice transverse des rôles applicatifs (décision 8, forme 8a) : sans élément choisi, la vue « Droits ».
    return { ...entete('Qui fait quoi : rôles applicatifs', { nom: 'application' }), ...matriceDesRolesApplicatifs(espace), rolesDisponibles: rolesDisponibles(espace, []) };
  }
  // Page « Application », jeu d'essai et données d'un objet (qui peut être celui d'un module du catalogue).
  if (sorte === 'application') return { ...entete('Application'), ...ficheDeLApplication(espace) };
  if (sorte === 'jeuEssai') return { ...entete('Jeu d\'essai'), ...ficheDuJeuDEssai(espace) };
  if (sorte === 'donnees') {
    const donnees = ficheDesDonnees(espace, module, nom);
    if (!donnees) introuvable(`l'objet « ${nom} » n'existe pas dans le module « ${module} »`);
    return { ...entete(donnees.label), ...donnees };
  }
  if (sorte !== 'roleApplicatif' && !local) {
    // Élément d'un module du catalogue : seule une entité a une fiche, lue dans le catalogue, en lecture.
    const lc = lecteurAvecCatalogue(espace);
    const def = sorte === 'entite' ? lc(`modules/${module}/domain.json`)?.entities?.[nom] : undefined;
    if (!def) introuvable(`le module « ${module} » n'existe pas dans le projet${sorte === 'entite' ? ' ni dans le catalogue' : ''}`);
    const Lc = libelles(lc);
    const entrantes = relationsEntrantes(espace, module, nom);
    return {
      sorte, module, nom, label: def.label?.singular ?? nom, adresse: adresseDe(element), catalogue: true, contenuCatalogue: def,
      attributs: Object.entries(def.attributes ?? {}).map(([n, d]) => ({ nom: n, label: d?.label ?? libelleParDefaut(n), type: d?.type ?? null })),
      relations: Object.entries(def.relations ?? {}).map(([n, d]) => ({ nom: n, label: d?.label ?? libelleParDefaut(n), vers: Lc.entite(module, String(d?.target ?? '')), cible: cibleDe(d?.target, module) })),
      relationsEntrantes: entrantes,
      utilisePar: sansRelationsEntrantes(utilisePar({ membres: true }), entrantes),
    };
  }
  // Une fonctionnalité sans feature.json (dossier absent de module.json) a une fiche minimale, comme un module
  // sans module.json : l'index la liste, le validateur la signale.
  const orpheline = sorte === 'fonctionnalite' && contenu == null && [...espace.fichiers.keys()].some((f) => f.startsWith(`modules/${module}/features/${nom}/`));
  // Un module qui n'a encore aucun rôle a sa matrice, vide : c'est d'elle que s'ajoute le premier.
  const sansRole = sorte === 'droits' && contenu == null && espace.fichiers.has(`modules/${module}/module.json`);
  if (contenu == null && sorte !== 'module' && !orpheline && !sansRole) introuvable(`${sorte === 'droits' ? `le module « ${module} » n'a pas de rôles` : `l'élément ${sorte} « ${nom} » n'existe pas${module ? ` dans le module « ${module} »` : ''}`}`);

  switch (sorte) {
    case 'module': {
      const d = contenu && typeof contenu === 'object' ? contenu : {};
      return {
        ...entete(L.module(module)),
        ...(contenu == null ? { incomplet: 'sans module.json' } : {}),
        description: d.description ?? null,
        version: d.version ?? null,
        dependances: (d.dependsOn ?? []).map((x) => ({ module: x.module, version: x.version ?? null })),
        exports: d.exports ?? {},
        fonctionnalites: (d.features ?? []).map((f) => ({ nom: f, label: L.fonctionnalite(module, f) })),
        // Listes de valeurs du module (fiche « enumeration », chantier 13).
        enumerations: listesDuModule(espace, module),
        // Résumé du module dans la vue « Automatismes » (sans élément choisi) : la phrase de chaque traitement
        // planifié ou service externe, et les réactions aux événements des cycles de vie du module.
        ...automatismesDuModule(espace, module),
        // Gabarits déposés dans le module (docs/conception-documents.md, étape 7) : la vue « Documents » en crée un
        // document ; la clé n'est là que s'il y en a.
        ...gabaritsDuModule(espace, module),
        // Fichiers d'import d'essai déposés dans le module (docs/conception-reprise.md, étape 5) : leurs seuls noms ;
        // un fichier tenu à l'écart n'y paraît pas (la fiche est lue aussi par l'assistant).
        ...fichiersDImportDuModule(espace, module),
        utilisePar: utilisePar(),
      };
    }
    case 'fonctionnalite': {
      const ecrans = [...espace.fichiers.keys()].filter((f) => f.startsWith(`modules/${module}/features/${nom}/screens/`)).map((f) => f.split('/').at(-1).slice(0, -5));
      return {
        ...entete(L.fonctionnalite(module, nom)),
        ...(orpheline ? { incomplet: 'sans feature.json' } : {}),
        description: contenu?.description ?? null,
        ecrans: ecrans.map((e) => { const d = lire(`modules/${module}/features/${nom}/screens/${e}.json`); return { nom: e, label: d?.title ?? e, modele: d?.template ?? null }; }),
        // Ses règles nommées (rules.json), chacune avec son usage : la vue « Fonctionnalités et règles » les liste.
        regles: Object.entries(lire(`modules/${module}/features/${nom}/rules.json`)?.rules ?? {}).map(([r, d]) => ({ nom: r, label: d?.label ?? r, usage: d?.usage ?? null })),
        // Saisie (chantier 13, étape 7, section 6) : son cycle de vie, ou, s'il n'en a pas, les attributs de type liste
        // des objets du module qui peuvent en porter l'état (création du cycle depuis la fonctionnalité).
        ...cycleDeLaFonctionnalite(espace, module, nom),
        // Saisie (chantier 13, étape 8) : de quoi créer une règle (objets du module et leurs champs, règles de la
        // bibliothèque, rôles du module).
        ...choixDesRegles(espace, module),
        // Ses entrées de menu, avec les groupes du menu de l'application qui les montrent.
        menu: (contenu?.menu ?? []).map((e) => ({ ...e, groupes: entreesDeMenu(espace).find((x) => x.cle === `${module}:${e.id}`)?.groupes ?? [] })),
        entreesDuModule: entreesDeMenu(espace).filter((x) => x.module === module).map((x) => x.cle.split(':')[1]),
        groupesDuMenu: (lire('app.json')?.menu ?? []).filter((g) => g.items).map((g) => g.group),
        // Ses scénarios ordinaires : un scénario tenu à l'écart n'y paraît pas (la fiche est lue aussi par l'assistant).
        scenarios: (lire(`modules/${module}/features/${nom}/scenarios.json`)?.scenarios ?? []).filter((x) => typeof x?.id === 'string' && !x.holdout).map((x) => ({ nom: x.id, label: x.label ?? x.id })),
        utilisePar: utilisePar(),
      };
    }
    case 'entite': {
      const [fiche] = fichesEntites(espace, espace, [], { tout: true, filtre: (m, n) => m === module && n === nom });
      const { module: _m, entite: _e, label, nature, proprietes, ...reste } = fiche;
      const cycles = [...espace.fichiers].filter(([f, d]) => f.startsWith(`modules/${module}/features/`) && d?.type === 'workflow' && resoudre(String(d.entity ?? ''), module).nom === nom && resoudre(String(d.entity ?? ''), module).module === module)
        .map(([f, d]) => { const [, , , fct, x] = f.split('/'); return { fonctionnalite: fct, nom: x.slice(0, -5), label: d.label ?? fct }; });
      const entrantes = relationsEntrantes(espace, module, nom);
      return {
        ...entete(label),
        ...reste,
        attributs: reste.attributs.map(sansMarques),
        relations: reste.relations.map((r) => ({ ...sansMarques(r), cible: cibleDe(contenu.relations?.[r.nom]?.target, module) })),
        regles: fiche.regles ?? reglesDeLEntite(espace, module, nom),
        relationsEntrantes: entrantes,
        cycles,
        acces: accesALEntite(espace, module, nom),
        ...suiviDe(espace, module, nom),
        ...cloisonnementDe(espace, module, nom),
        // Surfaces de saisie (chantier 13, étape 6, section 6) : la définition telle qu'elle est écrite, d'où les
        // formulaires tirent leurs valeurs (jamais montrée telle quelle), et les listes de valeurs du module.
        definition: contenu,
        // Les valeurs des seules listes que prennent ses attributs (choix de la valeur par défaut).
        listes: listesDuModule(espace, module).map(({ nom: n, label: l }) => ({
          nom: n, label: l,
          ...(Object.values(contenu?.attributes ?? {}).some((a) => a?.type === 'enum' && a.enum === n) ? { valeurs: valeursDeLaListe(espace.fichiers.get(`modules/${module}/domain.json`)?.enums?.[n]) } : {}),
        })),
        utilisePar: sansRelationsEntrantes(utilisePar({ membres: true }), entrantes),
      };
    }
    case 'cycle':
    case 'transition': {
      const fichier = `modules/${module}/features/${fonctionnalite}/${sorte === 'cycle' ? nom : cycle}.json`;
      // Gardes et conditions d'étape en phrase, sur le modèle résolu de l'aperçu partagé (section 9).
      const [w] = diagrammesWorkflows(espace, espace, [], { tout: true, filtre: (f) => f === fichier, modeles: { avant: modele, apres: modele } }).map(({ avant, ...x }) => x);
      if (sorte === 'cycle') {
        const { fichier: _f, module: _m, fonctionnalite: _fct, label, nature, etatsAjoutes, etatsRetires, autres, ...reste } = w;
        // « Utilisé par » d'un cycle : ce qui le cite, et les écrans dont un bouton déclenche une de ses transitions
        // (chaque ligne nomme les transitions citées, par leur libellé).
        const libelleTransition = new Map(reste.transitions.map((t) => [t.id, t.label ?? t.id]));
        const lignes = utilisePar({ transitions: true }).map((l) => (l.transitions ? { ...l, transitions: l.transitions.map((id) => ({ nom: id, label: libelleTransition.get(id) ?? id })) } : l));
        // Surfaces de saisie (chantier 13, étape 7, section 6) : la définition telle qu'elle est écrite (jamais montrée
        // telle quelle), les champs de l'objet (champs exigés), les rôles et les règles nommées du module (conditions,
        // approbateurs) ; les choix des formulaires s'en tirent.
        return { ...entete(label), ...reste, transitions: reste.transitions.map(sansMarques), ...choixDuCycle(espace, module, contenu), utilisePar: lignes };
      }
      const t = w.transitions.find((x) => x.id === nom);
      return { ...entete(t.label, { cycleLabel: w.label }), ...sansMarques(t), utilisePar: utilisePar() };
    }
    case 'ecran': {
      const fichier = `modules/${module}/features/${fonctionnalite}/screens/${nom}.json`;
      const [e] = rendusEcrans(espace, espace, [], { tout: true, reperes: true, filtre: (f) => f === fichier });
      const { fichier: _f, module: _m, fonctionnalite: _fct, ecran: _e, titre, nature, avant: _av, apres: _ap, composants: _c, proprietes, ...reste } = e;
      const composants = composantsDeLEcran(espace, module, contenu);
      // Surfaces de saisie (chantier 13, étape 8, section 7) : titre et description écrits, composants (pointeur,
      // composant attendu, libellé, rôles, condition), chemins qu'un champ peut lier, rôles et règles de condition du
      // module, et de quoi créer une règle depuis la condition d'un composant.
      const ent = typeof contenu.entity === 'string' ? resoudre(contenu.entity, module) : null;
      return {
        ...entete(titre), ...reste,
        titreEcrit: typeof contenu.title === 'string' ? contenu.title : null,
        description: typeof contenu.description === 'string' ? contenu.description : null,
        composants,
        ajouts: ajoutsDeLEcran(espace, module, contenu),
        circuits: objetsACircuit(espace, module),
        chemins: cheminsDeLEcran(espace, module, contenu.entity),
        ...(contenu.template === 'form' && ent ? { enTete: { actuel: contenu.header ?? null, chemins: cheminsDeLEnTete(espace, module, contenu.entity, contenu.header) } } : {}),
        rolesModule: rolesDuModule(espace, module),
        reglesCondition: reglesDuModule(espace, module).filter((r) => r.usage === 'condition'),
        // Vues d'une liste : les règles de filtre qu'un onglet peut appliquer.
        ...(composants.some((c) => c.liste) ? { reglesFiltre: reglesDuModule(espace, module).filter((r) => r.usage === 'filter') } : {}),
        // Créer une règle depuis la condition d'un composant : ses choix se lisent sur la fiche de la fonctionnalité.
        ...(ent && ent.module === module ? { entiteLocale: ent.nom } : {}),
        utilisePar: utilisePar(),
      };
    }
    case 'role': {
      const lc = lecteurAvecCatalogue(espace);
      const entites = Object.entries(contenu.entities ?? {}).map(([e, x]) => {
        const acces = typeof x === 'string' ? x : x?.access ?? 'none';
        // Filtre par une règle nommée : son libellé et de quoi en faire un lien (sa fonctionnalité).
        const regle = x && typeof x === 'object' && typeof x.filter?.rule === 'string' && x.filter.rule !== 'expr' && !x.filter.rule.includes(':') ? x.filter.rule : null;
        const fRegle = regle ? fonctionnaliteDeLaRegle(lire, module, regle) : null;
        return { entite: e, label: L.entite(module, e), acces: ACCES[acces] ?? acces, ...(x && typeof x === 'object' && x.filter ? { filtre: x.filter.description ?? (x.filter.rule === 'expr' ? 'Expression' : `Règle « ${L.regle(module, String(x.filter.rule))} »`) } : {}), ...(regle && fRegle ? { filtreRegle: { module, fonctionnalite: fRegle, nom: regle, label: L.regle(module, regle) } } : {}) };
      });
      // Accès par entité tels que les dit la matrice d'un module (opérations, données visibles, attributs masqués,
      // autres exceptions) : la ligne de ce rôle dans chaque table (section 7, « Un rôle de module choisi »).
      const [d] = vuesDroits(espace, espace, { tout: true, filtre: (m) => m === module });
      const detail = new Map((d?.entites ?? []).map((x) => [x.entite, x.lignes.find((l) => l.role === nom)?.apres]).filter(([, t]) => t));
      return {
        ...entete(contenu.label ?? nom),
        description: contenu.description ?? null,
        fonctionnalites: (contenu.features ?? []).map((f) => ({ nom: f, label: L.fonctionnalite(module, f) })),
        entites: entites.map((x) => { const t = detail.get(x.entite); return t ? { ...x, operations: t.operations, filtre: t.filtre, masques: t.masques, exceptions: t.exceptions, ...(t.modifications ? { modifications: t.modifications } : {}) } : x; }),
        ...(contenu.scope !== undefined ? { portee: texteCourtPortee(contenu.scope, lc) } : {}),
        ...(contenu.for !== undefined ? { reserve: texteCourtCondition(contenu.for, libellesDesStructures(espace)), reserveStructure: String(contenu.for?.structure) } : {}),
        ...(contenu.settings && Object.keys(contenu.settings).length ? { parametres: Object.keys(contenu.settings).map((p) => ({ nom: p, label: L.parametre(module, p) })) } : {}),
        // Surfaces de saisie (chantier 13, étape 7) : la définition du rôle, et les choix de ses formulaires
        // (fonctionnalités, paramètres, objets et leurs champs, règles de filtre du module, organisation).
        definition: contenu,
        ...choixDesDroits(espace, module),
        utilisePar: utilisePar(),
      };
    }
    case 'roleApplicatif': {
      const lc = lecteurAvecCatalogue(espace);
      let libellesS = null;
      const structuresLibelles = () => (libellesS ??= libellesDesStructures(espace));
      const Lc = libelles(lc);
      return {
        ...entete(contenu.label ?? nom),
        description: contenu.description ?? null,
        roles: (contenu.includes ?? []).filter((x) => typeof x === 'string' && x.includes(':')).map((x) => {
          const r = resoudre(x, null);
          const def = lc(`modules/${r.module}/roles.json`)?.roles?.[r.nom];
          const label = Lc.role(r.module, r.nom);
          const portee = def?.scope !== undefined ? texteCourtPortee(def.scope, lc) : null;
          const reserve = def?.for !== undefined ? texteCourtCondition(def.for, structuresLibelles()) : null;
          return {
            module: r.module, nom: r.nom, label, ...(lire(`modules/${r.module}/module.json`) ? {} : { catalogue: true }),
            ...(portee ? { portee } : {}),
            ...(reserve ? { reserve } : {}),
            // En phrase (section 7) : « Demandeur du site Nord : réservé à SITE-NORD et en dessous » ; aucune portée
            // n'est résumée pour le rôle applicatif.
            phrase: `${label} : ${[reserve, portee && portee.charAt(0).toLowerCase() + portee.slice(1)].filter(Boolean).join(' ; ') || 'sans condition de rattachement ni portée'}`,
          };
        }),
        // Sa colonne de la matrice transverse : les fonctionnalités auxquelles il donne accès, par module, avec les
        // rôles de module qui les donnent.
        fonctionnalites: colonneDuRoleApplicatif(espace, nom),
        // Surfaces de saisie (chantier 13, étape 7) : la définition, et les rôles de module qu'il peut réunir.
        definition: contenu,
        rolesDisponibles: rolesDisponibles(espace, contenu.includes),
        utilisePar: [],
      };
    }
    case 'droits': {
      const [d] = vuesDroits(espace, espace, { tout: true, vides: true, filtre: (m) => m === module });
      if (!d) introuvable(`le module « ${module} » n'a pas de rôles`);
      // Surfaces de saisie (chantier 13, étape 7) : chaque ligne porte la portée écrite et les paramètres du rôle.
      const defs = contenu?.roles ?? {};
      const lignes = d.fonctionnalites.lignes.map((l) => ({ ...l, ...(defs[l.role]?.scope !== undefined ? { scope: defs[l.role].scope } : {}), ...(Object.keys(defs[l.role]?.settings ?? {}).length ? { reglages: Object.keys(defs[l.role].settings) } : {}) }));
      // Les droits écrits de chaque rôle sur chaque objet (définition des rôles) : la surface d'un accès en part.
      // Surfaces de saisie (chantier 13, étape 7) : la matrice ne porte que ce que ses cases montrent (portée et
      // paramètres de chaque ligne, paramètres du module, organisation si elle est activée) ; l'accès d'un rôle à un
      // objet se saisit sur la fiche du rôle, que la page lit quand la surface s'ouvre (taille de la fiche, cible
      // de 22 Ko de la section 4 du chantier 14).
      const org = organisationPourSaisie(espace);
      return {
        ...entete(d.label, { nom: module }), fonctionnalites: { ...d.fonctionnalites, lignes }, entites: d.entites, saisissable: Boolean(contenu) || sansRole,
        parametresModule: parametresDuModule(lecteurEspace(espace), module),
        organisation: org?.active ? org : null,
      };
    }
    case 'automatisme': {
      const fichier = `modules/${module}/features/${fonctionnalite}/${nom}.json`;
      const { elements } = automatismes(espace, espace, [], { tout: true, filtre: (f) => f === fichier });
      const { fichier: _f, module: _m, fonctionnalite: _fct, nom: _n, label, nature, details, ...reste } = elements[0];
      return { ...entete(label), ...reste, definition: contenu, ...complementsDeLAutomatisme(espace, element, contenu), utilisePar: utilisePar() };
    }
    case 'numero': case 'reaction': {
      const f = sorte === 'numero' ? ficheDuNumero(espace, element) : ficheDeLaReaction(espace, element);
      const { label, ...reste } = f;
      // Un numéro est un champ de l'objet, une réaction un abonnement : c'est ce que l'index connaît d'eux.
      const connu = sorte === 'numero' ? { sorte: 'membre', module, entite, nom } : { ...element, sorte: 'abonnement' };
      return { ...entete(label), ...reste, utilisePar: lignesUtilisePar(espace, index, connu) };
    }
    case 'parametre': {
      const roles = Object.entries(lire(`modules/${module}/roles.json`)?.roles ?? {}).filter(([, d]) => d?.settings?.[nom] !== undefined).map(([r, d]) => ({ role: r, label: d?.label ?? r }));
      const { label, description, type, default: defaut, min, max, unit, enum: valeurs } = contenu;
      return {
        ...entete(label ?? nom),
        description: description ?? null, type: type ?? null, defaut: defaut ?? null,
        ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}), ...(unit ? { unite: unit } : {}), ...(valeurs ? { valeurs } : {}),
        modifiablePar: roles,
        lectures: lecturesDuParametre(espace, module, nom).length,
        // Surfaces de saisie (chantier 13, étape 7) : la définition, les rôles du module (droit de le modifier) et,
        // pour une liste, ses valeurs (valeur par défaut).
        definition: contenu,
        rolesModule: Object.entries(lire(`modules/${module}/roles.json`)?.roles ?? {}).map(([r, d]) => ({ nom: r, label: d?.label ?? r })),
        ...(typeof valeurs === 'string' ? { valeursListe: valeursDeLaListe(lire(`modules/${module}/domain.json`)?.enums?.[valeurs]) } : {}),
        utilisePar: utilisePar(),
      };
    }
    case 'regle': {
      const f = fonctionnalite ?? fonctionnaliteDeLaRegle(lire, module, nom);
      const ent = typeof contenu.entity === 'string' ? resoudre(contenu.entity, module) : null;
      return {
        ...entete(contenu.label ?? nom, { fonctionnalite: f, adresse: adresseDe({ ...element, fonctionnalite: f }), ...(f ? { fonctionnaliteLabel: L.fonctionnalite(module, f) } : {}) }),
        ...(ent ? { cible: { module: ent.module, entite: ent.nom, label: L.entite(ent.module, ent.nom) } } : {}),
        usage: contenu.usage ?? null,
        description: contenu.description ?? null,
        entite: typeof contenu.entity === 'string' ? contenu.entity : null,
        niveau: contenu.toImplement ? 'à implémenter' : contenu.rule ? 'prédéfinie' : 'expression',
        // Ce que dit l'expression, en phrase (lireExpression sur le modèle résolu ; repli s'il ne se résout pas).
        ...(contenu.expr !== undefined ? { phrase: modele ? lireExpression(contenu.expr, { modele, entite: ent ? `${ent.module}:${ent.nom}` : null, module, repli: REPLI_EXPRESSION }) : REPLI_EXPRESSION } : {}),
        // Surfaces de saisie (chantier 13, étape 8) : la définition, la règle de bibliothèque appelée et ses paramètres,
        // les champs de son objet (paramètres, phrase guidée) et les rôles du module (paramètre « rôle »).
        definition: contenu,
        ...(typeof contenu.rule === 'string' ? { appelee: regleAppelee(espace, module, contenu.rule) } : {}),
        membres: ent && ent.module === module ? membresDeLEntite(espace, module, ent.nom) : [],
        rolesModule: rolesDuModule(espace, module),
        utilisePar: utilisePar(),
      };
    }
    case 'document': {
      // Fiche d'un document (docs/conception-documents.md, étape 7) : inventaire du gabarit, correspondance en
      // phrases, rôles, productions, spécimens, approbation écrite ; l'aperçu et ses choix sont servis à part.
      const label = typeof contenu.label === 'string' ? contenu.label : nom;
      return { ...entete(label), ...ficheDuDocument(espace, module, nom, contenu), utilisePar: utilisePar() };
    }
    case 'reprise': {
      // Fiche d'une reprise (docs/conception-reprise.md, étape 5, maquette UX-R2) : déclaration en phrases et choix
      // de ses surfaces ; les fichiers d'essai et le compte rendu sont servis à part (GET /api/reprises/essai).
      const label = typeof contenu.label === 'string' ? contenu.label : nom;
      return { ...entete(label), ...ficheDeLaReprise(espace, module, nom, contenu), utilisePar: utilisePar() };
    }
    case 'scenario': {
      // Fiche d'un scénario (docs/conception-ecrans-scenarios.md, section 6) : lu en phrases ; l'état de son dernier
      // passage est servi à part (GET /api/scenarios/passage), pour la seule page du studio.
      return { ...entete(contenu.label ?? nom, { fonctionnaliteLabel: L.fonctionnalite(module, fonctionnalite) }), ...ficheDuScenario(espace, module, contenu) };
    }
    case 'enumeration': {
      const longue = contenu && typeof contenu === 'object' && !Array.isArray(contenu);
      const valeurs = valeursDeLaListe(contenu);
      return {
        ...entete(longue && typeof contenu.label === 'string' ? contenu.label : nom),
        description: longue ? contenu.description ?? null : null,
        // Forme courte (liste de codes) : modifier un libellé la réécrit en forme longue (écart de l'étape 4).
        forme: longue ? 'longue' : 'courte',
        valeurs,
        utilisePar: utilisationsDeLaListe(espace, module, nom),
      };
    }
    default:
      return introuvable(`sorte d'élément inconnue : ${sorte}`);
  }
}

/** Gabarits (ressources sous templates/) d'un module : { gabarits: [{ nom, chemin, cite }] }, ou rien. */
function gabaritsDuModule(espace, module) {
  const prefixe = `modules/${module}/templates/`;
  const cites = new Set(Object.values(espace.fichiers.get(`modules/${module}/documents.json`)?.documents ?? {}).map((d) => d?.template));
  const gabarits = [...(espace.ressources ?? new Map()).keys()].filter((c) => c.startsWith(prefixe)).sort()
    .map((chemin) => { const nom = chemin.slice(`modules/${module}/`.length); return { nom, chemin, cite: cites.has(nom) }; });
  return gabarits.length ? { gabarits } : {};
}

/** Fichiers d'import d'essai d'un module, hors fichiers tenus à l'écart : { fichiersDImport: [{ nom, cite }] }, ou rien. */
function fichiersDImportDuModule(espace, module) {
  const cites = new Set(Object.keys(espace.fichiers.get(`modules/${module}/imports.json`)?.imports ?? {})
    .flatMap((n) => fichiersDEssai(espace, module, n).filter((f) => f.cite).map((f) => f.nom)));
  const visibles = fichiersDEssai(espace, module, null).filter((f) => !f.tenu).map(({ nom }) => ({ nom, cite: cites.has(nom) }));
  return visibles.length ? { fichiersDImport: visibles } : {};
}

/** Automatismes d'un module en une phrase chacun, et ses réactions aux événements (vide : rien). */
function automatismesDuModule(espace, module) {
  const { elements, reactions } = automatismes(espace, espace, [], { tout: true, filtre: (f) => f.startsWith(`modules/${module}/`) });
  const r = reactions.filter((x) => x.module === module);
  return {
    ...(elements.length ? { automatismes: elements.map(({ fonctionnalite, nom, label, typeLabel, phrase }) => ({ fonctionnalite, nom, label, typeLabel, phrase })) } : {}),
    ...(numerosDuModule(espace, module).length ? { numeros: numerosDuModule(espace, module) } : {}),
    ...(r.length ? { reactions: r.map(({ fonctionnalite, id, label, phrase }) => ({ fonctionnalite, id, label, phrase })) } : {}),
  };
}

/** Listes de valeurs (énumérations) d'un module local : [{ nom, label, valeurs (nombre) }]. */
/** Valeurs d'une liste de valeurs, forme courte (codes) ou longue : [{ code, label }]. */
function valeursDeLaListe(d) {
  return Array.isArray(d) ? d.map((c) => ({ code: String(c), label: String(c) })) : (d?.values ?? []).map((v) => ({ code: v?.code, label: v?.label ?? v?.code }));
}

function listesDuModule(espace, module) {
  return Object.entries(espace.fichiers.get(`modules/${module}/domain.json`)?.enums ?? {}).map(([n, d]) => ({
    nom: n,
    label: d && !Array.isArray(d) && typeof d.label === 'string' ? d.label : n,
    valeurs: Array.isArray(d) ? d.length : (d?.values ?? []).length,
  }));
}

/**
 * « Utilisé par » d'une liste de valeurs : les objets dont un attribut la prend pour type, les paramètres qui la
 * prennent pour valeurs, et les cycles de vie dont l'attribut d'état est l'un de ces attributs (l'index « où est
 * utilisé » ne suit pas les listes : leur nom ne se renomme pas). Même forme que les autres lignes, avec la cause
 * `liste` (attribut) ou `liste-parametre`, et les attributs qui la portent.
 */
function utilisationsDeLaListe(espace, module, nom) {
  const L = libelles(lecteurEspace(espace));
  const lignes = [];
  for (const m of espace.fichiers.get('app.json')?.modules?.local ?? []) {
    const vise = m === module ? nom : `${module}:${nom}`;
    const attributsParEntite = new Map();
    for (const [e, def] of Object.entries(espace.fichiers.get(`modules/${m}/domain.json`)?.entities ?? {})) {
      const attributs = Object.entries(def?.attributes ?? {}).filter(([, a]) => a?.enum === vise).map(([a, d]) => ({ nom: a, label: d?.label ?? libelleParDefaut(a) }));
      if (attributs.length) {
        attributsParEntite.set(e, attributs.map((a) => a.nom));
        lignes.push({ sorte: 'entite', module: m, nom: e, label: L.entite(m, e), causes: ['liste'], attributs });
      }
    }
    for (const [f, d] of espace.fichiers) {
      if (!f.startsWith(`modules/${m}/features/`) || d?.type !== 'workflow') continue;
      const ent = resoudre(String(d.entity ?? ''), m);
      if (ent.module !== m || !(attributsParEntite.get(ent.nom) ?? []).includes(d.stateField)) continue;
      const [, , , fct, x] = f.split('/');
      lignes.push({ sorte: 'cycle', module: m, fonctionnalite: fct, nom: x.slice(0, -5), label: d.label ?? fct, causes: ['etats'] });
    }
    for (const [p, d] of Object.entries(espace.fichiers.get(`modules/${m}/settings.json`)?.settings ?? {})) {
      if (d?.enum === vise) lignes.push({ sorte: 'parametre', module: m, nom: p, label: d?.label ?? p, causes: ['liste-parametre'] });
    }
  }
  return lignes;
}

/** Une ligne d'une vue de l'état seul : sans les marques de changement, toujours vides. */
function sansMarques({ marque, details, nature, ...reste }) {
  return reste;
}

/** Colonne d'un rôle applicatif dans la matrice transverse : [{ module, label, catalogue?, fonctionnalites: [{ nom, label, roles: [{ nom, label }] }] }]. */
function colonneDuRoleApplicatif(espace, nom) {
  const m = matriceDesRolesApplicatifs(espace);
  const i = m.colonnes.findIndex((c) => c.nom === nom);
  if (i < 0) return [];
  return m.modules.map((x) => ({
    module: x.module, label: x.label, ...(x.catalogue ? { catalogue: true } : {}),
    fonctionnalites: x.fonctionnalites.filter((f) => f.cases[i].length).map((f) => ({ nom: f.nom, label: f.label, roles: f.cases[i].map((r) => x.roles[r]) })),
  })).filter((x) => x.fonctionnalites.length);
}

/**
 * Chemin du cloisonnement d'une entité (docs/conception-studio-echelle.md, section 10 ; docs/conception-cloisonnement.md,
 * décision 6) : { cloisonnement: { phrase, chemin, etapes: [{ module, entite, label, membre, membreLabel }],
 * organisation: { module, entite, label } | null, herite?: { module, entite, label, relation, relationLabel },
 * roles: [{ role, label, acces, portee }] } }, ou {} si l'entité n'est pas cloisonnée. L'enfant d'une composition
 * d'une entité cloisonnée l'est d'office par <inverse>.<chemin du parent>, de proche en proche (comme src/resolution.js).
 */
function cloisonnementDe(espace, module, nom) {
  const lc = lecteurAvecCatalogue(espace);
  const L = libelles(lc);
  const entiteDe = (m, e) => lc(`modules/${m}/domain.json`)?.entities?.[e];
  // Chemin propre, ou hérité du parent d'une composition (même module), de proche en proche.
  const cheminDe = (e, vus = new Set()) => {
    const def = entiteDe(module, e);
    if (typeof def?.behaviors?.dataScope === 'string') return { chemin: def.behaviors.dataScope };
    if (vus.has(e)) return null;
    vus.add(e);
    for (const [parent, p] of Object.entries(lc(`modules/${module}/domain.json`)?.entities ?? {})) {
      for (const [rel, d] of Object.entries(p?.relations ?? {})) {
        if (!d?.composition || typeof d.inverse !== 'string' || resoudre(String(d.target ?? ''), module).nom !== e || resoudre(String(d.target ?? ''), module).module !== module) continue;
        const du = cheminDe(parent, vus);
        if (du) return { chemin: `${d.inverse}.${du.chemin}`, herite: { module, entite: parent, label: L.entite(module, parent), relation: rel, relationLabel: d.label ?? rel } };
      }
    }
    return null;
  };
  const c = cheminDe(nom);
  if (!c) return {};
  // Étapes : chaque relation du chemin, de l'entité jusqu'à celle de l'organisation.
  const etapes = [];
  let m = module;
  let e = nom;
  for (const seg of c.chemin.split('.')) {
    const rel = entiteDe(m, e)?.relations?.[seg];
    etapes.push({ module: m, entite: e, label: L.entite(m, e), membre: seg, membreLabel: rel?.label ?? L.membre(m, e, seg) });
    if (typeof rel?.target !== 'string') { m = null; break; }
    const t = resoudre(rel.target, m);
    [m, e] = [t.module, t.nom];
  }
  const org = organisationDuProjet(lc);
  const organisation = m ? { module: m, entite: e, label: L.entite(m, e), ...(org && org.module === m && org.bloc.entity === e ? {} : { attendue: org ? `${org.module}:${org.bloc.entity}` : null }) } : null;
  // Rôles qui la lisent ou l'écrivent, avec leur portée ; l'enfant d'une composition se lit par son parent : ce
  // sont alors les rôles du parent (`parLeParent`).
  const directs = accesALEntite(espace, module, nom);
  const parLeParent = !directs.length && c.herite ? accesALEntite(espace, module, c.herite.entite) : [];
  const roles = (directs.length ? directs : parLeParent).map((x) => {
    const def = espace.fichiers.get(`modules/${module}/roles.json`)?.roles?.[x.role];
    return { ...x, portee: def?.scope !== undefined ? texteCourtPortee(def.scope, lc) : null, ...(parLeParent.length ? { parLeParent: true } : {}) };
  });
  return {
    cloisonnement: {
      phrase: `Cloisonnée par structure, suivant ${texteChemin(lc, module, nom, c.chemin)}${c.herite ? `, comme ${L.entite(module, c.herite.entite)} dont elle fait partie` : ''} : chaque rôle n'en voit que ce que sa portée couvre.`,
      chemin: c.chemin,
      etapes,
      organisation,
      ...(c.herite ? { herite: c.herite } : {}),
      roles,
    },
  };
}

// ---- Choix des surfaces de saisie (chantier 13, étape 7 ; docs/conception-edition-directe.md, section 6) ---------

/** Règles nommées d'un module local : [{ nom, label, usage, entite? }]. */
function reglesDuModule(espace, module) {
  const lire = lecteurEspace(espace);
  return (lire(`modules/${module}/module.json`)?.features ?? []).flatMap((f) => Object.entries(lire(`modules/${module}/features/${f}/rules.json`)?.rules ?? {})
    .map(([nom, d]) => ({ nom, label: d?.label ?? nom, usage: d?.usage ?? null, ...(typeof d?.entity === 'string' ? { entite: d.entity } : {}) })));
}

/** Rôles d'un module local : [{ nom, label }]. */
const rolesDuModule = (espace, module) => Object.entries(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {}).map(([nom, d]) => ({ nom, label: d?.label ?? nom }));


/** Champs de la fiche d'un cycle : membres de son objet, rôles et règles du module. */
function choixDuCycle(espace, module, w) {
  const ent = typeof w?.entity === 'string' ? resoudre(w.entity, module) : null;
  const def = ent ? lecteurAvecCatalogue(espace)(`modules/${ent.module}/domain.json`)?.entities?.[ent.nom] : null;
  const personnes = ent ? personnesDeLObjet(espace, ent.module, ent.nom) : [];
  const local = ent?.module === module;
  return {
    definition: w,
    // Écrans de saisie de l'objet : où poser le bouton d'une transition ; responsables que le catalogue sait trouver.
    ecrans: local ? ecransDuCycle(espace, module, ent.nom) : [],
    responsables: local ? responsablesDe(espace, module, ent.nom, personnes) : [],
    membres: [...Object.entries(def?.attributes ?? {}), ...Object.entries(def?.relations ?? {})].map(([nom, d]) => ({ nom, label: d?.label ?? libelleParDefaut(nom) })),
    // Relations vers une seule personne : celles qu'un circuit peut écarter de ses approbateurs (excludeApprovers).
    personnes,
    // Messages que ses transitions envoient, avec ce qu'ils peuvent citer.
    messages: messagesDuCycle(espace, module, w),
    champsDeMessage: local ? champsDunMessage(espace, module, ent.nom) : [],
    messagesPris: Object.keys(espace.fichiers.get(`modules/${module}/notifications.json`)?.notifications ?? {}),
    rolesModule: rolesDuModule(espace, module),
    // Les seules règles qui portent sur l'objet du cycle, ou sur aucun objet (relecture de l'étape 9 du chantier 13,
    // remarque 3) : une règle d'un autre objet ne désignerait jamais l'approbateur (entite-regle-incompatible).
    reglesModule: reglesDuModule(espace, module).filter((r) => (r.usage === 'condition' || r.usage === 'approver')
      && (!r.entite || !ent || (resoudre(r.entite, module).module === ent.module && resoudre(r.entite, module).nom === ent.nom))),
  };
}

/** Messages cités par les transitions d'un cycle : { nom: { objet, texte, partage, attendu (par un scénario) } }. */
function messagesDuCycle(espace, module, w) {
  const cites = (w?.transitions ?? []).flatMap((t) => (t.onComplete ?? []).map((a) => a?.notify?.template).filter(Boolean));
  const tous = espace.fichiers.get(`modules/${module}/notifications.json`)?.notifications ?? {};
  // Cité par un autre cycle ou par une réaction : le changer vaut pour eux, et le retirer d'ici ne le supprime pas.
  const ailleurs = [...espace.fichiers].filter(([f, d]) => d !== w && f.startsWith(`modules/${module}/features/`) && /\/(workflow|subscriptions)\.json$/.test(f)).map(([, d]) => JSON.stringify(d));
  const attendus = [...espace.fichiers].filter(([f]) => f.startsWith(`modules/${module}/`) && f.endsWith('/scenarios.json')).map(([, d]) => JSON.stringify(d));
  return Object.fromEntries([...new Set(cites)].filter((n) => tous[n]).map((n) => [n, { objet: tous[n].subject ?? '', texte: tous[n].body ?? '', partage: cites.filter((x) => x === n).length > 1 || ailleurs.some((t) => t.includes(`"template":"${n}"`)), attendu: attendus.some((t) => t.includes(`"${n}"`)) }]));
}

/**
 * Cycle de vie d'une fonctionnalité : { cycle: { nom, label } } s'il existe ; sinon les attributs de type liste des
 * objets du module, avec leurs états, d'où un cycle se crée : { attributsEtat: [{ entite, entiteLabel, attribut,
 * label, etats }] }.
 */
function cycleDeLaFonctionnalite(espace, module, nom) {
  const dossier = `modules/${module}/features/${nom}/`;
  const w = [...espace.fichiers].find(([f, d]) => f.startsWith(dossier) && !f.slice(dossier.length).includes('/') && d?.type === 'workflow');
  if (w) return { cycle: { nom: w[0].slice(dossier.length, -5), label: w[1].label ?? nom } };
  const domaine = espace.fichiers.get(`modules/${module}/domain.json`);
  const attributsEtat = Object.entries(domaine?.entities ?? {}).flatMap(([e, d]) => Object.entries(d?.attributes ?? {})
    .filter(([, a]) => a?.type === 'enum' && typeof a.enum === 'string' && !a.enum.includes(':') && domaine.enums?.[a.enum])
    .map(([a, x]) => ({ entite: e, entiteLabel: d?.label?.singular ?? e, attribut: a, label: x.label ?? libelleParDefaut(a), etats: valeursDeLaListe(domaine.enums[x.enum]).map((v) => v.code) })));
  return { attributsEtat };
}

/**
 * Organisation du projet pour les choix d'une portée et d'une condition de rattachement : { active (capacité
 * organization), niveaux: [{ code, label }], structures: [{ cle, libelle }] }, ou null si aucun module ne déclare
 * d'organisation.
 */
function organisationPourSaisie(espace) {
  const lc = lecteurAvecCatalogue(espace);
  const org = organisationDuProjet(lc);
  if (!org) return null;
  const app = espace.fichiers.get('app.json') ?? {};
  // Sans la capacité, portée et condition ne se saisissent pas : la fiche le dit, sans les listes.
  if (!capaciteActive(app, 'organization')) return { active: false };
  const active = true;
  const ent = lc(`modules/${org.module}/domain.json`)?.entities?.[org.bloc.entity];
  const liste = ent?.attributes?.[org.bloc.level]?.enum;
  const valeurs = typeof liste === 'string' ? valeursDeLaListe(lc(`modules/${org.module}/domain.json`)?.enums?.[liste]) : [];
  const structures = [...libellesDesStructures(espace)].map(([cle, libelle]) => ({ cle, libelle }));
  return { active, niveaux: valeurs.map((v) => ({ code: v.code, label: v.label })), structures };
}

const parametresDuModule = (lire, module) => Object.entries(lire(`modules/${module}/settings.json`)?.settings ?? {}).map(([nom, d]) => ({ nom, label: d?.label ?? nom }));

/** Un circuit d'approbation du module admet-il qu'un approbateur absent soit remplacé (delegation) ? */
const remplacementsAdmis = (espace, module) => [...espace.fichiers].some(([f, d]) => f.startsWith(`modules/${module}/features/`)
  && d?.type === 'workflow' && Object.values(d.approvals ?? {}).some((c) => c?.delegation));

/**
 * Suivi d'un objet par le journal des modifications (docs/conception-journal-probant.md, J2) : { suivie, parent?, lecteurs? },
 * `parent` l'objet suivi qui le contient, `lecteurs` le nombre de rôles qui ont le droit de lire ses modifications.
 */
function suiviDe(espace, module, nom) {
  const domaine = espace.fichiers.get(`modules/${module}/domain.json`);
  const suivies = entitesSuivies(domaine);
  const lecteurs = Object.values(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {}).filter((r) => r?.entities?.[nom]?.history === true).length;
  if (!suivies.has(nom) && !lecteurs) return {};
  const parent = Object.entries(domaine?.entities ?? {}).find(([p, e]) => p !== nom && suivies.has(p) && Object.values(e?.relations ?? {}).some((r) => r?.composition && r.target === nom));
  return { suivi: { suivie: suivies.has(nom), ...(parent ? { parent: { nom: parent[0], label: parent[1].label?.singular ?? parent[0] } } : {}), ...(lecteurs ? { lecteurs } : {}) } };
}

/** Choix des surfaces des droits d'un module : fonctionnalités, paramètres, objets et leurs champs, filtres, organisation. */
function choixDesDroits(espace, module) {
  const lire = lecteurEspace(espace);
  const L = libelles(lire);
  const domaine = lire(`modules/${module}/domain.json`);
  const suivies = entitesSuivies(domaine);
  return {
    fonctionnalitesModule: (lire(`modules/${module}/module.json`)?.features ?? []).map((f) => ({ nom: f, label: L.fonctionnalite(module, f) })),
    parametresModule: parametresDuModule(lire, module),
    remplacementsAdmis: remplacementsAdmis(espace, module),
    entitesModule: Object.entries(domaine?.entities ?? {}).map(([nom, d]) => ({
      nom, label: d?.label?.singular ?? nom, ...(suivies.has(nom) ? { suivie: true } : {}),
      membres: [...Object.entries(d?.attributes ?? {}), ...Object.entries(d?.relations ?? {})].map(([m, x]) => ({ nom: m, label: x?.label ?? libelleParDefaut(m) })),
    })),
    reglesFiltre: reglesDuModule(espace, module).filter((r) => r.usage === 'filter'),
    organisation: organisationPourSaisie(espace),
  };
}

/** Objets d'un module local et leurs champs, avec leur type : [{ nom, label, membres: [{ nom, label, type, valeurs? }] }]. */
function entitesDuModule(espace, module, domaine = espace.fichiers.get(`modules/${module}/domain.json`)) {
  return Object.entries(domaine?.entities ?? {}).map(([nom, d]) => ({ nom, label: d?.label?.singular ?? nom, membres: membresDeLEntite(espace, module, nom) }));
}

/**
 * Choix pour créer une règle (étape 8) : objets du module et leurs champs typés, bibliothèque, rôles. Seule la fiche
 * d'une fonctionnalité les porte : une règle créée depuis une condition (cycle, composant d'écran, accès d'un rôle)
 * va dans une fonctionnalité, dont la page lit la fiche à l'ouverture du formulaire (taille des autres fiches).
 */
function choixDesRegles(espace, module) {
  return { entitesModule: entitesDuModule(espace, module), bibliotheque: bibliothequeDuModule(espace, module), rolesModule: rolesDuModule(espace, module) };
}

/**
 * Rôles de module qu'un rôle applicatif peut réunir : ceux des modules locaux, puis ceux que les modules du catalogue
 * déclarés par le projet exportent, et ceux qu'il réunit déjà (pour pouvoir les retirer) : [{ module, moduleLabel, nom, label, cle (module:rôle), aExporter?, catalogue? }].
 * `aExporter` : le module ne l'exporte pas encore, le réunir l'exporte dans la même saisie.
 */
function rolesDisponibles(espace, inclus = []) {
  const lc = lecteurAvecCatalogue(espace);
  const L = libelles(lc);
  const locaux = (espace.fichiers.get('app.json')?.modules?.local ?? []).flatMap((m) => rolesDuModule(espace, m).map((r) => ({ module: m, moduleLabel: L.module(m), nom: r.nom, label: r.label, cle: `${m}:${r.nom}`, ...((espace.fichiers.get(`modules/${m}/module.json`)?.exports?.roles ?? []).includes(r.nom) ? {} : { aExporter: true }) })));
  const vus = new Set(locaux.map((r) => r.cle));
  const offerts = (espace.fichiers.get('app.json')?.modules?.catalog ?? []).flatMap((c) => (lc(`modules/${c?.name}/module.json`)?.exports?.roles ?? []).map((r) => `${c.name}:${r}`));
  const autres = [...new Set([...offerts, ...(inclus ?? [])])].filter((x) => typeof x === 'string' && x.includes(':') && !vus.has(x)).map((x) => {
    const r = resoudre(x, null);
    return { module: r.module, moduleLabel: L.module(r.module), nom: r.nom, label: L.role(r.module, r.nom), cle: x, catalogue: true };
  });
  return [...locaux, ...autres];
}
