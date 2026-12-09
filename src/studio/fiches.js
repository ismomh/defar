// Fiche d'un élément du modèle (GET /api/modele/element, docs/conception-studio-echelle.md, décisions 5 et 9,
// sections 6 et 7) : ce que les vues du groupe « Modèle » montrent d'un seul élément, calculé par les fonctions
// de vues.js restreintes à cet élément, avec « Utilisé par » (index src/utilisations.js) et l'empreinte complète.
// Seul un écran porte un rendu HTML. Seule la fiche porte son adresse : les éléments qu'elle cite (Utilisé par,
// relations entrantes, rôles…) donnent sorte, module et nom, et le client en calcule l'adresse (adresses.js), comme
// pour l'index. Rien n'est inventé : un élément introuvable est refusé ; le jeu d'essai et
// les scénarios tenus à l'écart ne sont jamais lus.
import { lecteurEspace, libelles } from '../lieux.js';
import { libelleParDefaut } from '../resolution.js';
import { lecturesDuParametre, resoudre } from '../references.js';
import { contenuElement, empreinteDocument } from '../empreintes.js';
import { lecteurAvecCatalogue, libellesDesStructures, organisationDuProjet, texteChemin, texteCourtCondition, texteCourtPortee } from '../phrases-cloisonnement.js';
import { automatismes, diagrammesWorkflows, fichesEntites, reglesDeLEntite } from './vues.js';
import { lireExpression, REPLI_EXPRESSION } from '../maquettes/lecture.js';
import { rendusEcrans } from './vues-ecrans.js';
import { matriceDesRolesApplicatifs, vuesDroits } from './vues-droits.js';
import { adresseDe } from './adresses.js';
import { ElementInconnu } from './modele.js';

export const SORTES_FICHE = ['module', 'fonctionnalite', 'entite', 'cycle', 'transition', 'ecran', 'role', 'roleApplicatif', 'droits', 'droitsApplication', 'automatisme', 'parametre', 'regle'];
const NOM = /^[A-Za-z0-9_-]{1,120}$/;
const ACCES = { write: 'Écriture', read: 'Lecture', none: 'Aucun accès' };
const SANS_MODULE = new Set(['roleApplicatif', 'droitsApplication']);
const AVEC_FONCTIONNALITE = new Set(['cycle', 'transition', 'ecran', 'automatisme']);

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
  if (sorte === 'droitsApplication') { e.nom = 'application'; return e; }
  if (sorte !== 'droits' && sorte !== 'module') exiger('nom');
  if (sorte === 'module') e.nom = e.module;
  if (AVEC_FONCTIONNALITE.has(sorte)) exiger('fonctionnalite');
  if (sorte === 'transition') exiger('cycle');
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
    case 'application': return 'Application';
    default: return s.nom ?? s.sorte;
  }
}

/** Lignes de « Utilisé par », dans l'ordre des sortes, avec libellé et adresse. */
function lignesUtilisePar(espace, index, element, options) {
  const L = libelles(lecteurEspace(espace));
  const ORDRE = ['ecran', 'cycle', 'regle', 'role', 'roleApplicatif', 'entite', 'automatisme', 'abonnement', 'evenement', 'notification', 'parametre', 'fonctionnalite', 'module', 'application', 'exigence', 'hypothese', 'scenario', 'donnees', 'jeuEssai', 'provenance'];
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
 * - `empreinte` : SHA-256 de la fiche servie (sans ses deux empreintes). Une fiche montre aussi ce que d'autres
 *   fichiers disent de l'élément (« Utilisé par », relations entrantes, accès des rôles, rendu d'un écran avec
 *   les libellés du domaine) : c'est cette empreinte qui dit si la fiche ouverte est périmée (le serveur la sert
 *   aussi en ETag, et répond 304 à une demande qui la porte déjà).
 * - `empreinteElement` : SHA-256 du contenu propre de l'élément (empreinteElement de src/empreintes.js, celle
 *   de l'index en 12 caractères) ; elle servira au 13 à savoir qu'une saisie part d'un état dépassé.
 */
export function ficheElement(espace, element, { index, modele = null }) {
  const fiche = calculerFiche(espace, element, { index, modele });
  const contenu = fiche.catalogue ? fiche.contenuCatalogue : contenuElement(espace, element);
  delete fiche.contenuCatalogue;
  return { ...fiche, empreinte: empreinteDocument(fiche), empreinteElement: contenu == null ? null : empreinteDocument(contenu) };
}

/** Module décrit par le projet : module.json, ou à défaut un fichier sous son dossier (module incomplet). */
const moduleLocal = (espace, module) => espace.fichiers.has(`modules/${module}/module.json`) || [...espace.fichiers.keys()].some((f) => f.startsWith(`modules/${module}/`));

function calculerFiche(espace, element, { index, modele = null }) {
  const { sorte, module, nom, fonctionnalite, cycle } = element;
  const lire = lecteurEspace(espace);
  const L = libelles(lire);
  const local = moduleLocal(espace, module);
  const contenu = contenuElement(espace, element);
  const entete = (label, extra = {}) => ({ sorte, ...(module ? { module } : {}), ...(fonctionnalite ? { fonctionnalite } : {}), ...(cycle ? { cycle } : {}), nom: element.nom ?? module, label, adresse: adresseDe(element), ...extra });
  // Une règle citée est indexée par son nom dans le module : sa fonctionnalité ne sert qu'à la lire.
  const cite = sorte === 'regle' ? { sorte, module, nom } : element;
  const utilisePar = (options) => lignesUtilisePar(espace, index, cite, options);

  if (sorte === 'droitsApplication') {
    // Matrice transverse des rôles applicatifs (décision 8, forme 8a) : sans élément choisi, la vue « Droits ».
    return { ...entete('Qui fait quoi : rôles applicatifs', { nom: 'application' }), ...matriceDesRolesApplicatifs(espace) };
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
  if (contenu == null && sorte !== 'module' && !orpheline) introuvable(`${sorte === 'droits' ? `le module « ${module} » n'a pas de rôles` : `l'élément ${sorte} « ${nom} » n'existe pas${module ? ` dans le module « ${module} »` : ''}`}`);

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
        // Résumé du module dans la vue « Automatismes » (sans élément choisi) : la phrase de chaque traitement
        // planifié ou service externe, et les réactions aux événements des cycles de vie du module.
        ...automatismesDuModule(espace, module),
        utilisePar: utilisePar(),
      };
    }
    case 'fonctionnalite': {
      const ecrans = [...espace.fichiers.keys()].filter((f) => f.startsWith(`modules/${module}/features/${nom}/screens/`)).map((f) => f.split('/').at(-1).slice(0, -5));
      return {
        ...entete(L.fonctionnalite(module, nom)),
        ...(orpheline ? { incomplet: 'sans feature.json' } : {}),
        description: contenu?.description ?? null,
        ecrans: ecrans.map((e) => ({ nom: e, label: lire(`modules/${module}/features/${nom}/screens/${e}.json`)?.title ?? e })),
        // Ses règles nommées (rules.json), chacune avec son usage : la vue « Fonctionnalités et règles » les liste.
        regles: Object.entries(lire(`modules/${module}/features/${nom}/rules.json`)?.rules ?? {}).map(([r, d]) => ({ nom: r, label: d?.label ?? r, usage: d?.usage ?? null })),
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
        ...cloisonnementDe(espace, module, nom),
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
        return { ...entete(label), ...reste, transitions: reste.transitions.map(sansMarques), utilisePar: lignes };
      }
      const t = w.transitions.find((x) => x.id === nom);
      return { ...entete(t.label, { cycleLabel: w.label }), ...sansMarques(t), utilisePar: utilisePar() };
    }
    case 'ecran': {
      const fichier = `modules/${module}/features/${fonctionnalite}/screens/${nom}.json`;
      const [e] = rendusEcrans(espace, espace, [], { tout: true, filtre: (f) => f === fichier });
      const { fichier: _f, module: _m, fonctionnalite: _fct, ecran: _e, titre, nature, avant, apres, composants, proprietes, ...reste } = e;
      return { ...entete(titre), ...reste, html: apres, utilisePar: utilisePar() };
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
        entites: entites.map((x) => { const t = detail.get(x.entite); return t ? { ...x, operations: t.operations, filtre: t.filtre, masques: t.masques, exceptions: t.exceptions } : x; }),
        ...(contenu.scope !== undefined ? { portee: texteCourtPortee(contenu.scope, lc) } : {}),
        ...(contenu.for !== undefined ? { reserve: texteCourtCondition(contenu.for, libellesDesStructures(espace)), reserveStructure: String(contenu.for?.structure) } : {}),
        ...(contenu.settings && Object.keys(contenu.settings).length ? { parametres: Object.keys(contenu.settings).map((p) => ({ nom: p, label: L.parametre(module, p) })) } : {}),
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
        utilisePar: [],
      };
    }
    case 'droits': {
      const [d] = vuesDroits(espace, espace, { tout: true, filtre: (m) => m === module });
      if (!d) introuvable(`le module « ${module} » n'a pas de rôles`);
      return { ...entete(d.label, { nom: module }), fonctionnalites: d.fonctionnalites, entites: d.entites };
    }
    case 'automatisme': {
      const fichier = `modules/${module}/features/${fonctionnalite}/${nom}.json`;
      const { elements } = automatismes(espace, espace, [], { tout: true, filtre: (f) => f === fichier });
      const { fichier: _f, module: _m, fonctionnalite: _fct, nom: _n, label, nature, details, ...reste } = elements[0];
      return { ...entete(label), ...reste, utilisePar: utilisePar() };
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
        utilisePar: utilisePar(),
      };
    }
    default:
      return introuvable(`sorte d'élément inconnue : ${sorte}`);
  }
}

/** Automatismes d'un module en une phrase chacun, et ses réactions aux événements (vide : rien). */
function automatismesDuModule(espace, module) {
  const { elements, reactions } = automatismes(espace, espace, [], { tout: true, filtre: (f) => f.startsWith(`modules/${module}/`) });
  const r = reactions.filter((x) => x.module === module);
  return {
    ...(elements.length ? { automatismes: elements.map(({ fonctionnalite, nom, label, typeLabel, phrase }) => ({ fonctionnalite, nom, label, typeLabel, phrase })) } : {}),
    ...(r.length ? { reactions: r.map(({ fonctionnalite, id, label, phrase }) => ({ fonctionnalite, id, label, phrase })) } : {}),
  };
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
