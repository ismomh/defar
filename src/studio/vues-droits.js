// Vue métier « droits » d'un changement (docs/studio.md, revue d'une proposition) : pour chaque module
// dont les rôles ou les fonctionnalités changent, la matrice rôles × fonctionnalités (roles.json), et pour
// chaque entité dont les droits changent, une ligne par rôle : accès, opérations permises, filtre des
// données, attributs masqués et autres exceptions. Chaque case porte sa valeur avant et après ; les cases
// changées sont marquées. Calculé par la plateforme à partir des deux versions des fichiers.
import { lecteurEspace, libelles } from '../lieux.js';
import { entitesSuivies } from '../validateur-execution.js';
import { libelleParDefaut } from '../resolution.js';
import { lecteurAvecCatalogue, libellesDesStructures, texteCourtCondition, texteCourtPortee } from '../phrases-cloisonnement.js';

/** Forme canonique (clés triées) : deux droits identiques écrits dans un autre ordre sont égaux. */
const canonique = (v) => (Array.isArray(v) ? v.map(canonique)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonique(v[k])])) : v);
const egal = (a, b) => JSON.stringify(canonique(a)) === JSON.stringify(canonique(b));
const ACCES = { write: 'Écriture', read: 'Lecture', none: 'Aucun accès' };
const OPERATIONS = [['create', 'création'], ['update', 'modification'], ['delete', 'suppression']];
const COLONNES = ['acces', 'operations', 'filtre', 'masques', 'exceptions', 'modifications'];

const roles = (espace, module) => espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {};
const fonctionnalitesDuModule = (espace, module) => espace.fichiers.get(`modules/${module}/module.json`)?.features ?? [];
const modulesDe = (espace) => [...espace.fichiers.keys()].map((f) => /^modules\/([^/]+)\/module\.json$/.exec(f)?.[1]).filter(Boolean);

/** Union ordonnée : l'ordre de l'après, puis ce qui a disparu. */
const union = (apres, avant) => [...apres, ...avant.filter((x) => !apres.includes(x))];

function marque(avant, apres) {
  if (avant === undefined) return 'ajout';
  if (apres === undefined) return 'suppression';
  return egal(avant, apres) ? null : 'modification';
}

/** Droits d'un rôle sur une entité, forme courte ou longue, ramenés à une forme unique. */
function normaliser(d) {
  if (d === undefined || d === null) return { access: 'none' };
  if (typeof d === 'string') return { access: d };
  return d;
}

/** Libellé d'un membre de l'entité, d'après le domaine de la version. */
function libelleMembre(lire, module, entite, nom) {
  const def = lire(`modules/${module}/domain.json`)?.entities?.[entite];
  const m = def?.attributes?.[nom] ?? def?.relations?.[nom];
  return m?.label ?? libelleParDefaut(nom);
}

/** Description du filtre de rôle : sa description, sinon la règle et ses paramètres. */
function texteFiltre(L, module, filtre) {
  if (!filtre) return 'Toutes';
  if (typeof filtre.description === 'string' && filtre.description) return filtre.description;
  if (filtre.rule === 'expr') return 'Expression';
  const params = Object.entries(filtre).filter(([k]) => !['rule', 'description'].includes(k)).map(([k, v]) => `${k} : ${typeof v === 'string' ? v : JSON.stringify(v)}`);
  return `Règle « ${L.regle(module, String(filtre.rule))} »${params.length ? ` (${params.join(', ')})` : ''}`;
}

/** Cases lisibles d'une ligne rôle × entité : { acces, operations, filtre, masques, exceptions } (textes), et les valeurs brutes pour comparer. */
/** Valeurs brutes d'une ligne rôle × entité, ce qui compte pour l'exécution : de quoi comparer deux versions. */
function brutDe(d) {
  const n = normaliser(d);
  const sans = n.access === 'none';
  const exceptions = Object.entries(n.attributes ?? {});
  return {
    acces: n.access,
    operations: n.access === 'write' ? OPERATIONS.filter(([k]) => n[k] !== false).map(([k]) => k) : [],
    filtre: sans ? null : n.filter ?? null,
    masques: sans ? [] : exceptions.filter(([, v]) => v === 'none').map(([k]) => k).sort(),
    exceptions: sans ? [] : exceptions.filter(([, v]) => v !== 'none').sort(([a], [b]) => (a < b ? -1 : 1)),
    modifications: !sans && n.history === true,
  };
}

/** L'entité est-elle cloisonnée par structure, par elle-même ou par l'objet qui la contient ? */
function estCloisonnee(domaine, entite, vues = new Set()) {
  if (vues.has(entite)) return false;
  vues.add(entite);
  const entites = domaine?.entities ?? {};
  return Boolean(entites[entite]?.behaviors?.dataScope) || Object.entries(entites)
    .some(([nom, e]) => Object.values(e?.relations ?? {}).some((r) => r?.composition && r.target === entite) && estCloisonnee(domaine, nom, vues));
}

/**
 * Ce que lit du journal un rôle qui en a le droit : les suppressions et les exports aussi, s'il voit tout l'objet
 * (sans filtre, sur toutes les structures ; rolesSansLimite de src/execution/journal.js).
 */
function texteModifications(lire, module, entite, n, portee) {
  if (n.access === 'none') return '—';
  if (n.history !== true) return 'Non';
  return !n.filter && (portee === 'all' || !estCloisonnee(lire(`modules/${module}/domain.json`), entite)) ? 'Oui, avec les suppressions et les exports' : 'Oui, pour ce qu\'il voit';
}

function cases(lire, L, module, entite, d, portee, suivie) {
  const n = normaliser(d);
  const sans = n.access === 'none';
  const brut = brutDe(d);
  const membre = (k) => libelleMembre(lire, module, entite, k);
  const texte = {
    acces: ACCES[n.access] ?? String(n.access),
    operations: n.access === 'write'
      ? (brut.operations.length ? OPERATIONS.filter(([k]) => brut.operations.includes(k)).map(([, t]) => t).join(', ') : 'aucune (lecture seule)')
      : '—',
    filtre: sans ? '—' : texteFiltre(L, module, n.filter),
    masques: brut.masques.length ? brut.masques.map(membre).join(', ') : '—',
    exceptions: brut.exceptions.length ? brut.exceptions.map(([k, v]) => `${membre(k)} : ${(ACCES[v] ?? v).toLowerCase()}`).join(', ') : '—',
    ...(suivie ? { modifications: texteModifications(lire, module, entite, n, portee) } : {}),
  };
  return { brut, texte };
}

/**
 * Matrice rôles × fonctionnalités d'un module, avant et après. Quand un rôle du module, avant ou après, porte une
 * portée (scope) ou une condition de rattachement (for), la matrice a `avecPortee` et chaque ligne sa `portee`
 * (texte court avant et après, marque) et sa `reserve` (« réservé à … », avant et après, marque) :
 * docs/conception-cloisonnement.md, section 9 « Comparaison et studio ».
 */
function matrice(avant, apres, module, La, Lb) {
  const ra = roles(avant, module);
  const rb = roles(apres, module);
  const fa = fonctionnalitesDuModule(avant, module);
  const fb = fonctionnalitesDuModule(apres, module);
  // Fonctionnalités citées par un rôle sans être déclarées (projet incohérent) : montrées aussi.
  const citees = (r) => Object.values(r).flatMap((x) => x?.features ?? []);
  const colonnesNoms = union(union(fb, citees(rb).filter((f) => !fb.includes(f))), union(fa, citees(ra).filter((f) => !fa.includes(f))));
  const colonnes = colonnesNoms.map((f) => ({
    nom: f,
    label: fb.includes(f) ? Lb.fonctionnalite(module, f) : La.fonctionnalite(module, f),
    marque: fa.includes(f) && !fb.includes(f) ? 'suppression' : !fa.includes(f) && fb.includes(f) && avant.fichiers.has(`modules/${module}/module.json`) ? 'ajout' : null,
  }));
  const avecPortee = [...Object.values(ra), ...Object.values(rb)].some((x) => x?.scope !== undefined || x?.for !== undefined);
  // Paramètres applicatifs (docs/conception-parametres.md:169 ; docs/conception-studio-echelle.md, section 7) : la
  // colonne « Paramètres » dit ceux que chaque rôle peut modifier (rubrique settings de roles.json), seulement quand
  // un rôle du module, avant ou après, en a.
  const reglages = (x) => Object.keys(x?.settings && typeof x.settings === 'object' ? x.settings : {});
  const avecParametres = [...Object.values(ra), ...Object.values(rb)].some((x) => reglages(x).length);
  // Reprises de données (docs/conception-reprise.md, étape 5) : la colonne « Reprises » dit celles que chaque rôle peut
  // lancer (rubrique imports de roles.json), seulement quand un rôle du module, avant ou après, en a.
  const reprisesDe = (x) => (Array.isArray(x?.imports) ? x.imports : []);
  const avecReprises = [...Object.values(ra), ...Object.values(rb)].some((x) => reprisesDe(x).length);
  // Gestion des remplacements d'approbateurs (rubrique replacements), de même.
  const avecRemplacements = [...Object.values(ra), ...Object.values(rb)].some((x) => x?.replacements);
  const libelleReprise = (esp, n) => esp.fichiers.get(`modules/${module}/imports.json`)?.imports?.[n]?.label ?? n;
  const [lireA, lireB] = avecPortee ? [lecteurAvecCatalogue(avant), lecteurAvecCatalogue(apres)] : [];
  // Libellés des structures du jeu d'essai : « réservé à « Site Nord » » plutôt que la clé (la clé reste en info-bulle).
  const [structA, structB] = avecPortee ? [libellesDesStructures(avant), libellesDesStructures(apres)] : [];
  const lignes = union(Object.keys(rb), Object.keys(ra)).map((r) => {
    const a = ra[r];
    const b = rb[r];
    const ligne = {
      role: r,
      label: b?.label ?? a?.label ?? r,
      marque: a === undefined ? 'ajout' : b === undefined ? 'suppression' : (a?.label !== b?.label ? 'modification' : null),
      cases: colonnesNoms.map((f) => {
        const x = Boolean(a?.features?.includes(f));
        const y = Boolean(b?.features?.includes(f));
        return { avant: x, apres: y, marque: x === y ? null : (y ? 'accorde' : 'retire') };
      }),
    };
    if (avecPortee) {
      const changement = (x, y) => (a === undefined || b === undefined || egal(x, y) ? null : 'modification');
      ligne.portee = { avant: a ? texteCourtPortee(a.scope, lireA) : null, apres: b ? texteCourtPortee(b.scope, lireB) : null, marque: changement(a?.scope, b?.scope) };
      ligne.reserve = { avant: a ? texteCourtCondition(a.for, structA) : null, apres: b ? texteCourtCondition(b.for, structB) : null, marque: changement(a?.for, b?.for), ...(b?.for?.structure !== undefined ? { cle: String(b.for.structure) } : {}) };
    }
    if (avecParametres) {
      const texte = (x, Lx) => (x ? reglages(x).map((p) => Lx.parametre(module, p)).join(', ') || null : null);
      ligne.parametres = { avant: texte(a, La), apres: texte(b, Lb), marque: a === undefined || b === undefined || egal(reglages(a).sort(), reglages(b).sort()) ? null : 'modification' };
    }
    if (avecReprises) {
      const texte = (x, esp) => (x ? reprisesDe(x).map((n) => libelleReprise(esp, n)).join(', ') || null : null);
      ligne.reprises = { avant: texte(a, avant), apres: texte(b, apres), marque: a === undefined || b === undefined || egal([...reprisesDe(a)].sort(), [...reprisesDe(b)].sort()) ? null : 'modification' };
    }
    if (avecRemplacements) {
      const texte = (x) => (x?.replacements ? 'Oui' : null);
      ligne.remplacements = { avant: texte(a), apres: texte(b), marque: a === undefined || b === undefined || texte(a) === texte(b) ? null : 'modification' };
    }
    return ligne;
  });
  return { colonnes, lignes, ...(avecPortee ? { avecPortee } : {}), ...(avecParametres ? { avecParametres } : {}), ...(avecReprises ? { avecReprises } : {}), ...(avecRemplacements ? { avecRemplacements } : {}) };
}

/** Lignes rôle × entité, avant et après, pour une entité dont les droits changent. */
function droitsEntite(avant, apres, module, entite, La, Lb) {
  const ra = roles(avant, module);
  const rb = roles(apres, module);
  const lireA = lecteurEspace(avant);
  const lireB = lecteurEspace(apres);
  // Colonne « Lit les modifications » : seulement pour un objet suivi, avant ou après (ou un droit écrit d'avance).
  const suivie = [avant, apres].some((x) => entitesSuivies(x.fichiers.get(`modules/${module}/domain.json`)).has(entite))
    || [ra, rb].some((x) => Object.values(x).some((r) => normaliser(r?.entities?.[entite]).history === true));
  const lignes = union(Object.keys(rb), Object.keys(ra)).map((r) => {
    const da = ra[r] ? ra[r].entities?.[entite] : undefined;
    const db = rb[r] ? rb[r].entities?.[entite] : undefined;
    const ca = cases(lireA, La, module, entite, da, ra[r]?.scope, suivie);
    const cb = cases(lireB, Lb, module, entite, db, rb[r]?.scope, suivie);
    const changees = COLONNES.filter((k) => !egal(ca.brut[k], cb.brut[k]));
    return {
      role: r,
      label: rb[r]?.label ?? ra[r]?.label ?? r,
      marque: ra[r] === undefined ? 'ajout' : rb[r] === undefined ? 'suppression' : (changees.length ? 'modification' : null),
      avant: ra[r] ? ca.texte : null,
      apres: rb[r] ? cb.texte : null,
      changees,
    };
  });
  const defA = avant.fichiers.get(`modules/${module}/domain.json`)?.entities?.[entite];
  const defB = apres.fichiers.get(`modules/${module}/domain.json`)?.entities?.[entite];
  return {
    module,
    entite,
    label: defB?.label?.singular ?? defA?.label?.singular ?? entite,
    nature: marque(defA, defB) === 'ajout' ? 'ajout' : marque(defA, defB) === 'suppression' ? 'suppression' : null,
    ...(suivie ? { suivie } : {}),
    lignes,
  };
}

/**
 * Droits touchés entre deux espaces : un élément par module dont roles.json ou la liste des fonctionnalités
 * change. Rien quand le changement ne touche aucun droit. Avec `tout` (vues de l'état seul), chaque module
 * qui a des rôles, avec sa matrice entière et une table par entité du domaine (niveaux d'accès de chaque rôle).
 * `filtre(module)` restreint à certains modules (droits d'un module, docs/conception-studio-echelle.md, section 6).
 */
export function vuesDroits(avant, apres, { tout = false, filtre = null, vides = false } = {}) {
  const La = libelles(lecteurEspace(avant));
  const Lb = libelles(lecteurEspace(apres));
  const resultats = [];
  for (const module of union(modulesDe(apres), modulesDe(avant))) {
    if (filtre && !filtre(module)) continue;
    const fichier = `modules/${module}/roles.json`;
    const rolesChanges = !egal(avant.fichiers.get(fichier), apres.fichiers.get(fichier));
    const fonctionnalitesChangent = !egal(fonctionnalitesDuModule(avant, module), fonctionnalitesDuModule(apres, module));
    if (!tout && !rolesChanges && !fonctionnalitesChangent) continue;
    const ra = roles(avant, module);
    const rb = roles(apres, module);
    // `vides` : la matrice d'un module sans rôle est rendue aussi (sa fiche offre d'ajouter le premier).
    if (tout && !vides && !Object.keys(rb).length) continue;
    const entitesDuDomaine = tout ? Object.keys(apres.fichiers.get(`modules/${module}/domain.json`)?.entities ?? {}) : [];
    const entitesCitees = union(entitesDuDomaine, union(
      [...new Set(Object.values(rb).flatMap((r) => Object.keys(r?.entities ?? {})))],
      [...new Set(Object.values(ra).flatMap((r) => Object.keys(r?.entities ?? {})))],
    ));
    const entites = entitesCitees
      .filter((e) => tout || union(Object.keys(rb), Object.keys(ra)).some((r) => !egal(brutDe(ra[r]?.entities?.[e]), brutDe(rb[r]?.entities?.[e]))))
      .map((e) => droitsEntite(avant, apres, module, e, La, Lb));
    const m = matrice(avant, apres, module, La, Lb);
    const matriceChange = m.colonnes.some((c) => c.marque) || m.lignes.some((l) => l.marque || l.cases.some((c) => c.marque) || l.portee?.marque || l.reserve?.marque || l.parametres?.marque || l.reprises?.marque);
    if (!tout && !matriceChange && !entites.length) continue;
    resultats.push({
      module,
      label: Lb.module(module),
      fichier,
      fonctionnalites: matriceChange || tout ? m : null,
      entites,
    });
  }
  return resultats;
}

// ---- Matrice des rôles applicatifs (docs/conception-studio-echelle.md, décision 8, forme 8a, section 7) --------

/**
 * Matrice transverse « qui fait quoi » de l'état seul : les rôles applicatifs (app.json) en colonnes, les
 * fonctionnalités en lignes, groupées par module ; une case dit l'accès et les rôles de module qui le donnent
 * (ceux que le rôle applicatif inclut et qui accordent la fonctionnalité). Ni portée ni paramètres : ce sont des
 * propriétés d'un rôle de module, et un rôle applicatif en réunit plusieurs.
 * Modules : les modules locaux, dans l'ordre de l'index du modèle (celui de la colonne d'objet et du menu), puis
 * les modules du catalogue dont un rôle applicatif inclut
 * un rôle (lus dans le catalogue, `catalogue: true`). Rend
 *   { colonnes: [{ nom, label }], modules: [{ module, label, catalogue?, roles: [{ nom, label }],
 *     fonctionnalites: [{ nom, label, cases: [[rangs dans roles]] }] }], sansRoleApplicatif: [{ module, nom, label }] }
 * Les rangs d'une case renvoient aux rôles du module (liste réduite aux rôles qu'une case cite).
 */
export function matriceDesRolesApplicatifs(espace) {
  const lire = lecteurAvecCatalogue(espace);
  const L = libelles(lire);
  const app = espace.fichiers.get('app.json') ?? {};
  const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const rolesApp = Object.entries(estObjet(app.roles) ? app.roles : {}).filter(([, d]) => estObjet(d));
  const colonnes = rolesApp.map(([nom, d]) => ({ nom, label: typeof d.label === 'string' ? d.label : nom }));
  // Rôles de module que chaque rôle applicatif inclut : module → Set des rôles, par colonne.
  const inclus = rolesApp.map(([, d]) => {
    const parModule = new Map();
    for (const x of Array.isArray(d.includes) ? d.includes : []) {
      if (typeof x !== 'string' || !x.includes(':')) continue;
      const i = x.indexOf(':');
      const [m, r] = [x.slice(0, i), x.slice(i + 1)];
      if (!parModule.has(m)) parModule.set(m, new Set());
      parModule.get(m).add(r);
    }
    return parModule;
  });
  // Un seul ordre des modules dans tout le studio : celui de l'index (elementsDuModele), qui suit l'espace.
  const ordonnes = modulesDe(espace);
  const locaux = ordonnes;
  const catalogue = [...new Set(inclus.flatMap((p) => [...p.keys()]))].filter((m) => !locaux.includes(m) && lire(`modules/${m}/module.json`));
  const modules = [];
  const cites = new Set();
  for (const module of [...ordonnes, ...catalogue]) {
    const deCatalogue = !locaux.includes(module);
    const roles = lire(`modules/${module}/roles.json`)?.roles ?? {};
    const fcts = lire(`modules/${module}/module.json`)?.features ?? [];
    const rangs = new Map();
    const listeRoles = [];
    const rang = (r) => {
      if (!rangs.has(r)) { rangs.set(r, listeRoles.length); listeRoles.push({ nom: r, label: L.role(module, r) }); }
      return rangs.get(r);
    };
    const fonctionnalites = fcts.filter((f) => typeof f === 'string').map((f) => ({
      nom: f,
      label: L.fonctionnalite(module, f),
      cases: inclus.map((p) => [...(p.get(module) ?? [])].filter((r) => Array.isArray(roles[r]?.features) && roles[r].features.includes(f)).map((r) => { cites.add(`${module}:${r}`); return rang(r); })),
    }));
    if (deCatalogue && !fonctionnalites.some((x) => x.cases.some((c) => c.length))) continue;
    modules.push({ module, label: deCatalogue ? `${L.module(module)} (catalogue)` : L.module(module), ...(deCatalogue ? { catalogue: true } : {}), roles: listeRoles, fonctionnalites });
  }
  // Rôles de module qu'aucun rôle applicatif n'inclut (ou qui n'accordent aucune fonctionnalité) : nommés, pour que
  // rien ne soit caché par la vue transverse.
  const sansRoleApplicatif = ordonnes.flatMap((module) => Object.keys(lire(`modules/${module}/roles.json`)?.roles ?? {})
    .filter((r) => !cites.has(`${module}:${r}`) && !inclus.some((p) => p.get(module)?.has(r)))
    .map((r) => ({ module, nom: r, label: L.role(module, r) })));
  return { colonnes, modules, sansRoleApplicatif };
}
