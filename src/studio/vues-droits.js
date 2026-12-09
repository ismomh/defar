// Vue métier « droits » d'un changement (docs/studio.md, revue d'une proposition) : pour chaque module
// dont les rôles ou les fonctionnalités changent, la matrice rôles × fonctionnalités (roles.json), et pour
// chaque entité dont les droits changent, une ligne par rôle : accès, opérations permises, filtre des
// données, attributs masqués et autres exceptions. Chaque case porte sa valeur avant et après ; les cases
// changées sont marquées. Calculé par la plateforme à partir des deux versions des fichiers.
import { lecteurEspace, libelles } from '../lieux.js';
import { libelleParDefaut } from '../resolution.js';
import { lecteurAvecCatalogue, texteCourtCondition, texteCourtPortee } from '../phrases-cloisonnement.js';

/** Forme canonique (clés triées) : deux droits identiques écrits dans un autre ordre sont égaux. */
const canonique = (v) => (Array.isArray(v) ? v.map(canonique)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonique(v[k])])) : v);
const egal = (a, b) => JSON.stringify(canonique(a)) === JSON.stringify(canonique(b));
const ACCES = { write: 'Écriture', read: 'Lecture', none: 'Aucun accès' };
const OPERATIONS = [['create', 'création'], ['update', 'modification'], ['delete', 'suppression']];
const COLONNES = ['acces', 'operations', 'filtre', 'masques', 'exceptions'];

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
  };
}

function cases(lire, L, module, entite, d) {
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
  const [lireA, lireB] = avecPortee ? [lecteurAvecCatalogue(avant), lecteurAvecCatalogue(apres)] : [];
  const lignes = union(Object.keys(rb), Object.keys(ra)).map((r) => {
    const a = ra[r];
    const b = rb[r];
    const ligne = {
      role: r,
      label: b?.label ?? a?.label ?? r,
      marque: a === undefined ? 'ajout' : b === undefined ? 'suppression' : (a.label !== b.label ? 'modification' : null),
      cases: colonnesNoms.map((f) => {
        const x = Boolean(a?.features?.includes(f));
        const y = Boolean(b?.features?.includes(f));
        return { avant: x, apres: y, marque: x === y ? null : (y ? 'accorde' : 'retire') };
      }),
    };
    if (avecPortee) {
      const changement = (x, y) => (a === undefined || b === undefined || egal(x, y) ? null : 'modification');
      ligne.portee = { avant: a ? texteCourtPortee(a.scope, lireA) : null, apres: b ? texteCourtPortee(b.scope, lireB) : null, marque: changement(a?.scope, b?.scope) };
      ligne.reserve = { avant: a ? texteCourtCondition(a.for) : null, apres: b ? texteCourtCondition(b.for) : null, marque: changement(a?.for, b?.for) };
    }
    return ligne;
  });
  return { colonnes, lignes, ...(avecPortee ? { avecPortee } : {}) };
}

/** Lignes rôle × entité, avant et après, pour une entité dont les droits changent. */
function droitsEntite(avant, apres, module, entite, La, Lb) {
  const ra = roles(avant, module);
  const rb = roles(apres, module);
  const lireA = lecteurEspace(avant);
  const lireB = lecteurEspace(apres);
  const lignes = union(Object.keys(rb), Object.keys(ra)).map((r) => {
    const da = ra[r] ? ra[r].entities?.[entite] : undefined;
    const db = rb[r] ? rb[r].entities?.[entite] : undefined;
    const ca = cases(lireA, La, module, entite, da);
    const cb = cases(lireB, Lb, module, entite, db);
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
    lignes,
  };
}

/**
 * Droits touchés entre deux espaces : un élément par module dont roles.json ou la liste des fonctionnalités
 * change. Rien quand le changement ne touche aucun droit. Avec `tout` (vues de l'état seul), chaque module
 * qui a des rôles, avec sa matrice entière et une table par entité du domaine (niveaux d'accès de chaque rôle).
 */
export function vuesDroits(avant, apres, { tout = false } = {}) {
  const La = libelles(lecteurEspace(avant));
  const Lb = libelles(lecteurEspace(apres));
  const resultats = [];
  for (const module of union(modulesDe(apres), modulesDe(avant))) {
    const fichier = `modules/${module}/roles.json`;
    const rolesChanges = !egal(avant.fichiers.get(fichier), apres.fichiers.get(fichier));
    const fonctionnalitesChangent = !egal(fonctionnalitesDuModule(avant, module), fonctionnalitesDuModule(apres, module));
    if (!tout && !rolesChanges && !fonctionnalitesChangent) continue;
    const ra = roles(avant, module);
    const rb = roles(apres, module);
    if (tout && !Object.keys(rb).length) continue;
    const entitesDuDomaine = tout ? Object.keys(apres.fichiers.get(`modules/${module}/domain.json`)?.entities ?? {}) : [];
    const entitesCitees = union(entitesDuDomaine, union(
      [...new Set(Object.values(rb).flatMap((r) => Object.keys(r?.entities ?? {})))],
      [...new Set(Object.values(ra).flatMap((r) => Object.keys(r?.entities ?? {})))],
    ));
    const entites = entitesCitees
      .filter((e) => tout || union(Object.keys(rb), Object.keys(ra)).some((r) => !egal(brutDe(ra[r]?.entities?.[e]), brutDe(rb[r]?.entities?.[e]))))
      .map((e) => droitsEntite(avant, apres, module, e, La, Lb));
    const m = matrice(avant, apres, module, La, Lb);
    const matriceChange = m.colonnes.some((c) => c.marque) || m.lignes.some((l) => l.marque || l.cases.some((c) => c.marque) || l.portee?.marque || l.reserve?.marque);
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
