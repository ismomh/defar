// Écrans touchés par un changement (docs/conception-studio-echelle.md, décision 9 et section 8) : les écrans
// modifiés (leur fichier change), puis les écrans touchés indirectement, rapportés aux éléments modifiés par l'index
// « où est utilisé » (src/utilisations.js) et groupés par cause : un champ modifié affiché, un objet modifié montré,
// une transition modifiée déclenchée, une règle modifiée citée par `when` ou `filter` (et, par le second saut, les
// membres de son expression), un rôle modifié qui réserve un composant, un lien vers un écran modifié.
//
// Calculé sur les fichiers, sans exécuter le modèle : l'aperçu (apercu.js) le reprend pour dire, persona par persona,
// ce qu'il voit, et la revue exportée pour montrer chaque écran une fois.
import { comparer } from '../comparaison.js';
import { libelles, lecteurEspace } from '../lieux.js';
import { cleElement, elementVise, indexDesUtilisations, segmentsDuPointeur } from '../utilisations.js';

const RE_ECRAN = /^modules\/([^/]+)\/features\/([^/]+)\/screens\/([^/]+)\.json$/;

/**
 * Causes, dans l'ordre où elles se rangent : un écran touché pour plusieurs causes n'apparaît qu'une fois, dans le
 * groupe de la première (sa ligne dit toutes ses causes). `groupe` : phrase du groupe, au pluriel et au singulier.
 */
export const CAUSES = [
  { cause: 'champ', groupe: ['affichent un champ modifié', 'affiche un champ modifié'] },
  { cause: 'objet', groupe: ['affichent un objet modifié', 'affiche un objet modifié'] },
  { cause: 'transition', groupe: ['déclenchent une transition modifiée', 'déclenche une transition modifiée'] },
  { cause: 'condition', groupe: ['dépendent d\'une règle modifiée', 'dépend d\'une règle modifiée'] },
  { cause: 'role', groupe: ['sont réservés en partie à un rôle modifié', 'est réservé en partie à un rôle modifié'] },
  { cause: 'lien', groupe: ['mènent à un écran modifié', 'mène à un écran modifié'] },
  { cause: 'autre', groupe: ['citent un autre élément modifié', 'cite un autre élément modifié'] },
];
const RANG = new Map(CAUSES.map((c, i) => [c.cause, i]));

/** Phrase d'un groupe : « 24 écrans affichent un objet modifié », « 1 écran affiche un champ modifié ». */
export const phraseDuGroupe = (cause, n) => {
  const c = CAUSES[RANG.get(cause) ?? CAUSES.length - 1];
  return `${n} écran${n > 1 ? 's' : ''} ${c.groupe[n > 1 ? 0 : 1]}`;
};

/** Cause d'une citation d'un élément modifié par un écran. */
function causeDe(element, u) {
  if (u.via) return 'condition';
  switch (element.sorte) {
    case 'membre': return 'champ';
    case 'entite': return 'objet';
    case 'transition': return 'transition';
    case 'regle': return 'condition';
    case 'role': return 'role';
    case 'ecran': return 'lien';
    default: return 'autre';
  }
}

/** Ce qu'un élément modifié est, en clair, pour la ligne d'un écran (« champ « Agent » de Demande d'accès »). */
function decrireElement(espace, e) {
  const lire = lecteurEspace(espace);
  const L = libelles(lire);
  switch (e.sorte) {
    case 'membre': return `champ « ${L.membre(e.module, e.entite, e.nom)} » (${L.entite(e.module, e.entite)})`;
    case 'entite': return `objet « ${L.entite(e.module, e.nom)} »`;
    case 'transition': {
      const t = lire(`modules/${e.module}/features/${e.fonctionnalite}/${e.cycle}.json`)?.transitions?.[e.nom];
      return `transition « ${t?.label ?? e.nom} »`;
    }
    case 'regle': return `règle « ${L.regle(e.module, e.nom, e.fonctionnalite ? [e.fonctionnalite] : [])} »`;
    case 'role': return `rôle « ${L.role(e.module, e.nom)} »`;
    case 'parametre': return `paramètre « ${L.parametre(e.module, e.nom)} »`;
    case 'ecran': return `écran « ${lire(`modules/${e.module}/features/${e.fonctionnalite}/screens/${e.nom}.json`)?.title ?? e.nom} »`;
    default: return `${e.nom ?? e.module}`;
  }
}

/**
 * Éléments que touche un changement : celui que désigne chaque lieu changé (membre, transition, règle, rôle, écran,
 * entité…), et pour un membre son entité aussi (un écran de l'entité montre un objet modifié). Lu dans l'espace où
 * l'élément existe : après pour un ajout ou une modification, avant pour une suppression.
 */
function elementsModifies(avant, apres, changements) {
  const vus = new Map();
  const noter = (e, cote) => {
    if (!e) return;
    const cle = `${cote}|${cleElement(e)}`;
    if (!vus.has(cle)) vus.set(cle, { element: e, cote });
  };
  for (const c of changements) {
    const cote = c.nature === 'suppression' ? 'avant' : 'apres';
    const e = elementVise(cote === 'avant' ? avant : apres, c.fichier, c.chemin);
    if (!e) continue;
    noter(e, cote);
    if (e.sorte === 'membre') noter({ sorte: 'entite', module: e.module, nom: e.entite }, cote);
  }
  return [...vus.values()];
}

/** Rôles (non qualifiés, et le module de l'écran) des nœuds traversés par un pointeur dans un écran, écran compris. */
function rolesSurLeChemin(doc, chemin) {
  const listes = [];
  let n = doc;
  const noter = (x) => { if (x && typeof x === 'object' && !Array.isArray(x) && Array.isArray(x.roles)) listes.push(x.roles); };
  noter(n);
  for (const seg of segmentsDuPointeur(chemin)) {
    if (n === null || typeof n !== 'object') break;
    n = n[seg];
    noter(n);
  }
  // Pointeur qui s'arrête sur un nœud wf (objet à une clé, « { alert: { roles } } ») : ses rôles comptent aussi.
  if (n && typeof n === 'object' && !Array.isArray(n) && Object.keys(n).length === 1) noter(Object.values(n)[0]);
  return listes;
}

/**
 * Écrans touchés entre deux espaces.
 * @param {object} avant espace avant le changement
 * @param {object} apres espace après
 * @param {{ changements?: Array, index?: { avant?, apres? } }} options changements de comparer(avant, apres) (sinon
 *   calculés) ; index des utilisations de chaque espace (sinon calculés)
 * @returns {{ directs: Array<{ fichier, module, fonctionnalite, ecran, nature }>, indirects: Array<{ fichier, module,
 *   fonctionnalite, ecran, cause, causes: Array<{ cause, element, texte, lieux: string[][] }> }> }} lieux : pour chaque
 *   citation, les listes de rôles des composants traversés (vide : l'écran le montre à tous ceux qui le voient)
 */
export function ecransTouchesParCause(avant, apres, { changements = null, index = {} } = {}) {
  const ch = changements ?? comparer(avant, apres);
  const directs = [];
  const fichiersDirects = new Set();
  for (const f of [...new Set([...avant.fichiers.keys(), ...apres.fichiers.keys()])].sort()) {
    const m = RE_ECRAN.exec(f);
    if (!m) continue;
    const a = avant.fichiers.get(f);
    const b = apres.fichiers.get(f);
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    fichiersDirects.add(f);
    const nature = a === undefined ? 'ajout' : b === undefined ? 'suppression' : 'modification';
    // Rôles des composants traversés par chaque changement de l'écran (lus dans l'écran d'après, d'avant pour une
    // suppression) : l'aperçu choisit d'office un persona qui voit ce qui change.
    const lieux = nature === 'modification'
      ? ch.filter((c) => c.fichier === f).map((c) => rolesSurLeChemin(c.nature === 'suppression' ? a : b, c.chemin))
      : [];
    directs.push({ fichier: f, module: m[1], fonctionnalite: m[2], ecran: m[3], nature, lieux });
  }
  const modifies = elementsModifies(avant, apres, ch);
  const idx = {};
  const indexDe = (cote) => (idx[cote] ??= index[cote] ?? indexDesUtilisations(cote === 'avant' ? avant : apres));

  const parEcran = new Map(); // fichier → { …, causes: Map(cle → cause) }
  for (const { element, cote } of modifies) {
    const espace = cote === 'avant' ? avant : apres;
    const brutes = indexDe(cote).utilisations.get(cleElement(element)) ?? [];
    for (const u of brutes) {
      if (u.source.sorte !== 'ecran' || !RE_ECRAN.test(u.fichier) || fichiersDirects.has(u.fichier)) continue;
      // Un écran retiré n'est pas touché indirectement ; un écran lu dans l'espace d'avant est rapporté à son fichier d'après.
      if (!apres.fichiers.has(u.fichier)) continue;
      const [, module, fonctionnalite, ecran] = RE_ECRAN.exec(u.fichier);
      if (!parEcran.has(u.fichier)) parEcran.set(u.fichier, { fichier: u.fichier, module, fonctionnalite, ecran, causes: new Map() });
      const cause = causeDe(element, u);
      // Un élément une fois par écran, sous sa première cause (citée directement plutôt que par une règle).
      const cle = cleElement(element);
      const e = parEcran.get(u.fichier);
      const deja = e.causes.get(cle);
      if (!deja || RANG.get(cause) < RANG.get(deja.cause)) {
        const via = u.via ? ` (par la règle « ${libelles(lecteurEspace(espace)).regle(u.via.module, u.via.nom)} »)` : '';
        e.causes.set(cle, { cause, element, texte: `${decrireElement(espace, element)}${via}`, lieux: deja?.lieux ?? [] });
      }
      // Rôles des composants traversés, lus dans l'écran d'après (un écran indirect ne change pas).
      e.causes.get(cle).lieux.push(rolesSurLeChemin(apres.fichiers.get(u.fichier), u.chemin));
    }
  }
  const indirects = [...parEcran.values()].map((e) => {
    const causes = [...e.causes.values()].sort((a, b) => RANG.get(a.cause) - RANG.get(b.cause));
    return { ...e, cause: causes[0].cause, causes };
  }).sort((a, b) => RANG.get(a.cause) - RANG.get(b.cause) || a.fichier.localeCompare(b.fichier));
  return { directs, indirects };
}

/**
 * Vrai si un écran indirect ne montre aucun des éléments touchés à un persona : chaque citation passe par un
 * composant réservé à des rôles qu'il n'a pas. rolesDuPersona : rôles de module qualifiés (« module:rôle »).
 */
export function neMontrePas(indirect, rolesDuPersona) {
  const montre = montreLeLieu(indirect.module, rolesDuPersona);
  return indirect.causes.every((c) => c.lieux.length && c.lieux.every((listes) => !montre(listes)));
}

/** (listes de rôles des composants traversés) → vrai si chacun admet l'un des rôles du persona. */
function montreLeLieu(module, rolesDuPersona) {
  const roles = new Set(rolesDuPersona ?? []);
  const qualifier = (r) => (String(r).includes(':') ? String(r) : `${module}:${r}`);
  return (listes) => listes.every((l) => l.some((r) => roles.has(qualifier(r))));
}

/**
 * Vrai si un persona voit au moins un des changements d'un écran modifié : aucun lieu connu (écran ajouté, ou
 * changement hors des composants), ou un changement hors de tout composant réservé à des rôles qu'il n'a pas.
 */
export function montreUnChangement(direct, rolesDuPersona) {
  if (!direct.lieux?.length) return true;
  return direct.lieux.some(montreLeLieu(direct.module, rolesDuPersona));
}
