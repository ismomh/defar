// Index du modèle et recherche (docs/conception-studio-echelle.md, décisions 4 et 5, section 6) : la liste des
// éléments du modèle actuel (projet ou brouillon ouvert), chacun avec sa sorte, son module, sa fonctionnalité,
// son nom, son libellé et une empreinte courte, sans adresse (elle se calcule, src/studio/adresses.js) ; les
// compteurs du menu s'en déduisent. La recherche parcourt en plus les membres, les transitions et les règles.
// Tout vient des fichiers du modèle : rien n'est inventé, le jeu d'essai et les scénarios ne sont pas lus.
export { normaliser } from './mots.js';
import { resumerProjet } from '../assistant/outils.js';
import { empreinteEspace } from '../assistant/propositions.js';
import { empreinteCourte, empreinteDocument } from '../empreintes.js';
import { adresseDe } from './adresses.js';
import { normaliser } from './mots.js';
import { numerosDuModule } from './fiche-automatisme.js';
import { resoudre } from '../references.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';

const EST_FICHIER_FONCTIONNALITE = /^[^/]+\.json$/;
const RESERVES = /^(feature|rules|actions|scenarios|subscriptions)\.json$/;
const court = (doc) => empreinteCourte(empreinteDocument(doc));
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/**
 * Éléments du modèle, dans l'ordre des vues d'aujourd'hui : pour chaque module (ordre des fichiers), le module,
 * ses fonctionnalités, ses entités, ses cycles de vie, ses automatismes, ses rôles, ses écrans et ses paramètres ;
 * puis les rôles applicatifs (app.json). Chaque élément : { sorte, module, fonctionnalite?, nom, label, empreinte },
 * plus ce que la vue d'ensemble lit (nombre d'états d'un cycle de vie, type d'un automatisme, fonctionnalités d'un
 * rôle, listes de valeurs d'un module). Un module et une fonctionnalité, simples conteneurs dans l'index, n'y ont
 * pas d'empreinte (leur fiche porte l'empreinte complète), pour tenir la cible de taille (section 4).
 */
export function elementsDuModele(espace) {
  const r = resumerProjet(espace);
  const lire = (f) => espace.fichiers.get(f);
  const elements = [];
  for (const [module, m] of Object.entries(r.modules)) {
    const descripteur = lire(`modules/${module}/module.json`);
    // Listes de valeurs par leur libellé (« Statut d'une demande »), comme la vue d'ensemble les montre.
    const enums = lire(`modules/${module}/domain.json`)?.enums ?? {};
    const listes = m.enumerations.map((n) => (typeof enums[n]?.label === 'string' ? enums[n].label : n));
    elements.push({ sorte: 'module', module, nom: module, label: descripteur?.label ?? module, ...(listes.length ? { enumerations: listes } : {}) });
    const fonctionnalites = Object.entries(m.fonctionnalites);
    for (const [f] of fonctionnalites) {
      const doc = lire(`modules/${module}/features/${f}/feature.json`);
      elements.push({ sorte: 'fonctionnalite', module, nom: f, label: doc?.label ?? f });
    }
    const domaine = lire(`modules/${module}/domain.json`);
    for (const [nom, d] of Object.entries(m.entites)) {
      elements.push({ sorte: 'entite', module, nom, label: d.label, empreinte: court(domaine?.entities?.[nom]) });
    }
    const fichiersTypes = fonctionnalites.flatMap(([f, d]) => d.fichiers.filter((x) => EST_FICHIER_FONCTIONNALITE.test(x)).map((x) => [f, x, lire(`modules/${module}/features/${f}/${x}`)]));
    for (const [f, x, w] of fichiersTypes) {
      if (w?.type !== 'workflow') continue;
      const etats = new Set([w.initial, ...[].concat(w.final ?? []), ...(w.transitions ?? []).flatMap((t) => [...[].concat(t.from ?? []), t.to])].filter(Boolean)).size;
      elements.push({ sorte: 'cycle', module, fonctionnalite: f, nom: x.slice(0, -5), label: w.label ?? f, etats, empreinte: court(w) });
    }
    for (const [f, x, d] of fichiersTypes) {
      if (RESERVES.test(x) || typeof d?.type !== 'string' || d.type === 'workflow') continue;
      elements.push({ sorte: 'automatisme', module, fonctionnalite: f, nom: x.slice(0, -5), label: d.label ?? x.slice(0, -5), type: d.type, empreinte: court(d) });
    }
    // Réactions aux événements (messages, transitions, appels) : elles agissent d'elles-mêmes, comme un traitement.
    for (const [f, x, d] of fichiersTypes) {
      if (x !== 'subscriptions.json') continue;
      for (const a of d?.subscriptions ?? []) if (typeof a?.id === 'string') elements.push({ sorte: 'reaction', module, fonctionnalite: f, nom: a.id, label: a.label ?? a.id, empreinte: court(a) });
    }
    const roles = lire(`modules/${module}/roles.json`)?.roles ?? {};
    for (const [nom, d] of Object.entries(m.roles)) {
      elements.push({ sorte: 'role', module, nom, label: d.label, fonctionnalites: d.fonctionnalites, empreinte: court(roles[nom]) });
    }
    for (const [f, d] of fonctionnalites) {
      for (const x of d.fichiers.filter((y) => /^screens\/[^/]+\.json$/.test(y))) {
        const doc = lire(`modules/${module}/features/${f}/${x}`);
        if (doc === null) continue; // fichier « null » : signalé par le validateur, sans fiche
        const nom = x.slice(8, -5);
        elements.push({ sorte: 'ecran', module, fonctionnalite: f, nom, label: typeof doc?.title === 'string' ? doc.title : nom, empreinte: court(doc) });
      }
    }
    for (const [nom, d] of Object.entries(lire(`modules/${module}/settings.json`)?.settings ?? {})) {
      if (!estObjet(d)) continue; // définition illisible : signalée par le validateur, sans fiche
      elements.push({ sorte: 'parametre', module, nom, label: d?.label ?? nom, empreinte: court(d) });
    }
    // Numéros automatiques (maquette UX-L5) : un attribut numéroté, montré dans la vue « Automatismes ».
    for (const { entite, nom, label, exemple } of numerosDuModule(espace, module)) {
      elements.push({ sorte: 'numero', module, entite, nom, label, exemple, empreinte: court(domaine?.entities?.[entite]?.attributes?.[nom]) });
    }
    // Documents d'un enregistrement (docs/conception-documents.md, étape 7) : seulement s'il en déclare.
    for (const [nom, d] of Object.entries(lire(`modules/${module}/documents.json`)?.documents ?? {})) {
      if (!estObjet(d)) continue;
      elements.push({ sorte: 'document', module, nom, label: typeof d.label === 'string' ? d.label : nom, empreinte: court(d) });
    }
    // Reprises de données (docs/conception-reprise.md, étape 5) : seulement s'il en déclare.
    for (const [nom, r] of Object.entries(lire(`modules/${module}/imports.json`)?.imports ?? {})) {
      if (!estObjet(r)) continue;
      elements.push({ sorte: 'reprise', module, nom, label: typeof r.label === 'string' ? r.label : nom, empreinte: court(r) });
    }
  }
  for (const [nom, d] of Object.entries(lire('app.json')?.roles ?? {})) {
    if (!estObjet(d)) continue;
    elements.push({ sorte: 'roleApplicatif', nom, label: d?.label ?? nom, empreinte: court(d) });
  }
  return elements;
}

/** Scénarios du modèle, tenus à l'écart compris : [{ sorte, module, fonctionnalite, nom, label, tenu? }]. Pour la page seule. */
export function scenariosDuModele(espace) {
  const sortie = [];
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/([^/]+)\/scenarios\.json$/.exec(f);
    for (const s of (m && doc?.scenarios) || []) if (typeof s?.id === 'string') sortie.push({ sorte: 'scenario', module: m[1], fonctionnalite: m[2], nom: s.id, label: s.label ?? s.id, ...(s.holdout ? { tenu: true } : {}) });
  }
  return sortie;
}

/**
 * Index du modèle (GET /api/modele/index) : { cible, brouillon, empreinte (de l'espace), modules, rolesApplicatifs,
 * entitesCatalogue? } ; entitesCatalogue (entitesDuCatalogue), présente seulement si une relation vise le catalogue,
 * n'entre ni dans les compteurs ni dans elementsDeLIndex. `scenarios` : leur nombre ; leur liste est servie à part, avec
 * l'état de leur dernier passage (GET /api/scenarios), pour que l'index garde sa taille.
 * Les éléments y sont rangés par module, puis par fonctionnalité pour ceux qui en ont une : la sorte se lit à la
 * liste qui porte l'élément, le module et la fonctionnalité à son rang, ce qui allège l'index de leurs
 * répétitions. Chaque élément garde son nom, son libellé et son empreinte courte ; elementsDeLIndex le remet à plat.
 *   modules: [{ nom, label, enumerations?, entites: [{ nom, label, empreinte }],
 *     roles: [{ nom, label, empreinte, fonctionnalites: [rangs dans fonctionnalites] }], parametres?: [{ nom, label, empreinte }],
 *     numeros?: [{ entite, nom, label, exemple, empreinte }], documents?: [{ nom, label, empreinte }], reprises?: [{ nom, label, empreinte }],
 *     fonctionnalites: [{ nom, label, cycles?: [{ nom, label, empreinte, etats }],
 *       automatismes?: [{ nom, label, empreinte, type }], reactions?: [{ nom, label, empreinte }], ecrans: [{ nom, label, empreinte }] }] }]
 */
export function indexDuModele(espace, { cible = 'projet', brouillon = null, elements = elementsDuModele(espace) } = {}) {
  const modules = new Map();
  const rolesApplicatifs = [];
  const sans = (e, ...cles) => Object.fromEntries(Object.entries(e).filter(([k]) => !['sorte', 'module', 'fonctionnalite', ...cles].includes(k)));
  for (const e of elements) {
    if (e.sorte === 'roleApplicatif') { rolesApplicatifs.push(sans(e)); continue; }
    if (e.sorte === 'module') { modules.set(e.module, { ...sans(e), entites: [], roles: [], fonctionnalites: [] }); continue; }
    const m = modules.get(e.module);
    if (e.sorte === 'fonctionnalite') { m.fonctionnalites.push({ ...sans(e), ecrans: [] }); continue; }
    if (e.sorte === 'entite') m.entites.push(sans(e));
    else if (e.sorte === 'role') m.roles.push(sans(e));
    else if (e.sorte === 'parametre') (m.parametres ??= []).push(sans(e));
    else if (e.sorte === 'numero') (m.numeros ??= []).push(sans(e));
    else if (e.sorte === 'document') (m.documents ??= []).push(sans(e));
    else if (e.sorte === 'reprise') (m.reprises ??= []).push(sans(e));
    else {
      const f = m.fonctionnalites.find((x) => x.nom === e.fonctionnalite);
      const liste = { cycle: 'cycles', automatisme: 'automatismes', reaction: 'reactions', ecran: 'ecrans' }[e.sorte];
      (f[liste] ??= []).push(sans(e));
    }
  }
  // Fonctionnalités d'un rôle : leur rang dans la liste des fonctionnalités du module (un nom inconnu, dans un projet
  // incohérent, est gardé tel quel).
  for (const m of modules.values()) {
    const rangs = new Map(m.fonctionnalites.map((f, i) => [f.nom, i]));
    for (const r of m.roles) r.fonctionnalites = (r.fonctionnalites ?? []).map((f) => rangs.get(f) ?? f);
  }
  const catalogue = entitesDuCatalogue(espace, elements);
  return { cible, brouillon, empreinte: empreinteEspace(espace), modules: [...modules.values()], rolesApplicatifs, scenarios: scenariosDuModele(espace).length, ...(catalogue.length ? { entitesCatalogue: catalogue } : {}) };
}

/** Éléments à plat d'un index (inverse de indexDuModele) : [{ sorte, module?, fonctionnalite?, nom, label, … }]. */
export function elementsDeLIndex(index) {
  const sortie = [];
  for (const { entites, roles, parametres, numeros, documents, reprises, fonctionnalites, ...m } of index?.modules ?? []) {
    const module = m.nom;
    sortie.push({ sorte: 'module', module, ...m });
    for (const { cycles, automatismes, reactions, ecrans, ...f } of fonctionnalites) sortie.push({ sorte: 'fonctionnalite', module, ...f });
    for (const e of entites) sortie.push({ sorte: 'entite', module, ...e });
    for (const f of fonctionnalites) for (const e of f.cycles ?? []) sortie.push({ sorte: 'cycle', module, fonctionnalite: f.nom, ...e });
    for (const f of fonctionnalites) for (const e of f.automatismes ?? []) sortie.push({ sorte: 'automatisme', module, fonctionnalite: f.nom, ...e });
    for (const f of fonctionnalites) for (const e of f.reactions ?? []) sortie.push({ sorte: 'reaction', module, fonctionnalite: f.nom, ...e });
    for (const e of roles) sortie.push({ sorte: 'role', module, ...e, fonctionnalites: (e.fonctionnalites ?? []).map((f) => (typeof f === 'number' ? fonctionnalites[f]?.nom : f)) });
    for (const f of fonctionnalites) for (const e of f.ecrans ?? []) sortie.push({ sorte: 'ecran', module, fonctionnalite: f.nom, ...e });
    for (const e of parametres ?? []) sortie.push({ sorte: 'parametre', module, ...e });
    for (const e of numeros ?? []) sortie.push({ sorte: 'numero', module, ...e });
    for (const e of documents ?? []) sortie.push({ sorte: 'document', module, ...e });
    for (const e of reprises ?? []) sortie.push({ sorte: 'reprise', module, ...e });
  }
  for (const e of index?.rolesApplicatifs ?? []) sortie.push({ sorte: 'roleApplicatif', ...e });
  return sortie;
}

/** Compteurs par module, déduits des éléments (GET /api/projet ; le menu les déduit de même de l'index). */
export function compteursParModule(elements) {
  const parModule = new Map();
  for (const e of elements) {
    if (e.sorte === 'module') parModule.set(e.module, { module: e.module, entites: 0, fonctionnalites: 0, cycles: 0, ecrans: 0, roles: 0, automatismes: 0, parametres: 0 });
  }
  const champ = { entite: 'entites', fonctionnalite: 'fonctionnalites', cycle: 'cycles', ecran: 'ecrans', role: 'roles', automatisme: 'automatismes', parametre: 'parametres' };
  for (const e of elements) if (champ[e.sorte] && parModule.has(e.module)) parModule.get(e.module)[champ[e.sorte]] += 1;
  return [...parModule.values()];
}

// ---- Recherche (décision 4) --------------------------------------------------------------------------------

/**
 * Ordre des groupes de résultats, et leur libellé. Les membres viennent en dernier : nombreux et souvent homonymes
 * d'une entité à l'autre (« Agent traitant », champ de trente objets), ils ne doivent pas cacher les écrans, les
 * cycles ni les rôles.
 */
export const SORTES_RECHERCHE = [
  ['entite', 'Objets gérés'], ['ecran', 'Écrans'], ['cycle', 'Cycles de vie'], ['transition', 'Transitions'], ['circuit', 'Circuits d\'approbation'],
  ['roleApplicatif', 'Rôles applicatifs'], ['role', 'Rôles de module'], ['regle', 'Règles'], ['automatisme', 'Automatismes'], ['numero', 'Numéros automatiques'], ['reaction', 'Réactions aux événements'],
  ['parametre', 'Paramètres'], ['document', 'Documents'], ['reprise', 'Reprises de données'], ['scenario', 'Scénarios'], ['structure', 'Structures'], ['fonctionnalite', 'Fonctionnalités'], ['module', 'Modules'], ['enumeration', 'Listes de valeurs'], ['exigence', 'Exigences'], ['hypothese', 'Hypothèses'], ['membre', 'Attributs et relations'],
];
/** Résultats montrés par sorte quand la recherche porte sur toutes les sortes ; « et N autres » relance sur une sorte. */
export const PAR_SORTE = 6;


/**
 * Entités du catalogue que vise une relation d'une entité du projet (rh-socle:Agent), dans l'ordre où les relations
 * les citent : [{ module, nom, label }]. Elles ont une fiche en lecture et une adresse ; la colonne « Objets gérés »
 * les montre sous un groupe par module du catalogue, et la recherche les trouve.
 */
export function entitesDuCatalogue(espace, elements) {
  const lire = (f) => espace.fichiers.get(f);
  const locaux = new Set(elements.filter((e) => e.sorte === 'module').map((e) => e.module));
  const duCatalogue = new Map();
  const lc = lecteurAvecCatalogue(espace);
  for (const e of elements) {
    if (e.sorte !== 'entite') continue;
    for (const d of Object.values(lire(`modules/${e.module}/domain.json`)?.entities?.[e.nom]?.relations ?? {})) {
      if (typeof d?.target !== 'string') continue;
      const t = resoudre(d.target, e.module);
      const cle = `${t.module}|${t.nom}`;
      if (locaux.has(t.module) || duCatalogue.has(cle)) continue;
      const vise = lc(`modules/${t.module}/domain.json`)?.entities?.[t.nom];
      if (estObjet(vise)) duCatalogue.set(cle, { module: t.module, nom: t.nom, label: vise.label?.singular ?? t.nom });
    }
  }
  return [...duCatalogue.values()];
}

/**
 * Ce dans quoi cherche la recherche : les éléments de l'index, plus les membres, les transitions, les règles, et
 * les entités du catalogue que vise une relation d'une entité du projet (rh-socle:Agent), qui ont une fiche en
 * lecture et une adresse (`catalogue: true`).
 */
export function candidats(espace, elements) {
  const lire = (f) => espace.fichiers.get(f);
  const libelleFct = new Map(elements.filter((e) => e.sorte === 'fonctionnalite').map((e) => [`${e.module}|${e.nom}`, e.label]));
  const liste = elements.map(({ sorte, module, fonctionnalite, nom, label }) => ({ sorte, module, fonctionnalite, nom, label, ...(sorte === 'cycle' && libelleFct.has(`${module}|${fonctionnalite}`) ? { fonctionnaliteLabel: libelleFct.get(`${module}|${fonctionnalite}`) } : {}) }));
  for (const e of elements) {
    if (e.sorte === 'module') {
      // Listes de valeurs du module (fiche « enumeration », chantier 13, étape 6).
      for (const [nom, d] of Object.entries(lire(`modules/${e.module}/domain.json`)?.enums ?? {})) liste.push({ sorte: 'enumeration', module: e.module, nom, label: d && !Array.isArray(d) && typeof d.label === 'string' ? d.label : nom });
    } else if (e.sorte === 'entite') {
      const def = lire(`modules/${e.module}/domain.json`)?.entities?.[e.nom];
      for (const cle of ['attributes', 'relations']) {
        for (const [nom, d] of Object.entries(def?.[cle] ?? {})) liste.push({ sorte: 'membre', module: e.module, entite: e.nom, entiteLabel: e.label, nom, label: d?.label ?? nom, ...(cle === 'relations' ? { relation: true } : {}) });
      }
    } else if (e.sorte === 'cycle') {
      const w = lire(`modules/${e.module}/features/${e.fonctionnalite}/${e.nom}.json`);
      for (const t of w?.transitions ?? []) if (typeof t?.id === 'string') liste.push({ sorte: 'transition', module: e.module, fonctionnalite: e.fonctionnalite, cycle: e.nom, cycleLabel: e.label, nom: t.id, label: t.label ?? t.id });
      for (const [nom, a] of Object.entries(w?.approvals ?? {})) liste.push({ sorte: 'circuit', module: e.module, fonctionnalite: e.fonctionnalite, cycle: e.nom, cycleLabel: e.label, nom, label: a?.label ?? nom });
    } else if (e.sorte === 'fonctionnalite') {
      for (const [nom, r] of Object.entries(lire(`modules/${e.module}/features/${e.nom}/rules.json`)?.rules ?? {})) liste.push({ sorte: 'regle', module: e.module, fonctionnalite: e.nom, fonctionnaliteLabel: e.label, nom, label: r?.label ?? nom });
    }
  }
  // Le besoin se cherche par ses mots ; le numéro sert de nom.
  const doc = lire('requirements.json');
  const phrases = (l, sorte) => (l ?? []).filter((x) => typeof x?.id === 'string' && typeof x.text === 'string').map((x) => ({ sorte, nom: x.id, label: x.text }));
  liste.push(...phrases(doc?.requirements, 'exigence'), ...phrases(doc?.assumptions, 'hypothese'));
  return [...liste, ...scenariosDuModele(espace), ...entitesDuCatalogue(espace, elements).map((x) => ({ sorte: 'entite', ...x, catalogue: true }))];
}

/**
 * Recherche sur les noms et libellés (GET /api/modele/recherche?q=[&sorte=]), et sur les `structures` du jeu d'essai
 * qu'on lui passe ([{ cle, libelle, niveauLabel }]). Un résultat est d'autant plus proche que son nom ou son libellé
 * est égal au texte cherché, puis commence par lui (ou un mot du libellé), puis le contient.
 * - Sans `sorte` : au plus `parSorte` résultats par sorte, les plus proches, et au plus `limite` en tout ; chaque
 *   groupe dit combien sa sorte en compte (`nombre`), si bien qu'un mot fréquent dans les attributs ne cache plus
 *   les écrans ni les cycles. Les groupes suivent SORTES_RECHERCHE, sauf qu'un groupe qui porte un résultat dont le
 *   libellé est le texte cherché passe devant : le premier résultat montré est celui qu'ouvre Entrée.
 * - Avec `sorte` : les résultats de cette sorte seule, au plus `limite` (« et N autres » d'un groupe).
 * Chaque résultat porte son module et son adresse (null pour une sorte sans vue). Rend { q, sorte?, total (avant les
 * limites), resultats, groupes: [{ sorte, libelle, nombre, montres }] }.
 */
export function chercher(espace, elements, q, { limite = 50, parSorte = PAR_SORTE, sorte = null, structures = [] } = {}) {
  const texte = normaliser(q);
  const vide = { q: String(q ?? ''), ...(sorte ? { sorte } : {}), total: 0, resultats: [], groupes: [] };
  if (!texte) return vide;
  const rang = (c) => {
    const n = normaliser(c.nom);
    const l = normaliser(c.label);
    if (l === texte) return 0;
    if (n === texte) return 1;
    if (n.startsWith(texte) || l.startsWith(texte) || l.split(/[ '’-]/).some((m) => m.startsWith(texte))) return 2;
    return n.includes(texte) || l.includes(texte) ? 3 : -1;
  };
  // Structures du jeu d'essai (décision 12), quand le modèle s'en sert : cherchées par leur clé et leur libellé.
  const deLEssai = structures.map((x) => ({ sorte: 'structure', nom: x.cle, label: x.libelle, ...(x.niveauLabel ? { niveauLabel: x.niveauLabel } : {}) }));
  const trouves = [...candidats(espace, elements), ...deLEssai].filter((c) => !sorte || c.sorte === sorte).map((c, i) => ({ c, r: rang(c), i })).filter((x) => x.r >= 0)
    .sort((a, b) => (a.r - b.r) || (a.i - b.i));
  const parGroupe = new Map();
  for (const x of trouves) {
    if (!parGroupe.has(x.c.sorte)) parGroupe.set(x.c.sorte, []);
    parGroupe.get(x.c.sorte).push(x);
  }
  const quota = sorte ? limite : parSorte;
  const ordre = SORTES_RECHERCHE.map(([s]) => s).filter((s) => parGroupe.has(s));
  const exact = (s) => parGroupe.get(s).some((x) => x.r === 0);
  const groupesRanges = [...ordre.filter(exact), ...ordre.filter((s) => !exact(s))];
  // Les plus proches de chaque sorte, puis au plus `limite` en tout : on retire les moins proches, jamais une sorte entière.
  let gardes = groupesRanges.flatMap((s) => parGroupe.get(s).slice(0, quota));
  if (gardes.length > limite) {
    const premiers = new Set(groupesRanges.map((g) => parGroupe.get(g)[0]));
    const retenus = new Set([...gardes].sort((a, b) => (premiers.has(b) - premiers.has(a)) || (a.r - b.r) || (a.i - b.i)).slice(0, limite));
    gardes = gardes.filter((x) => retenus.has(x));
  }
  const resultats = gardes.map(({ c }) => ({ ...c, adresse: adresseDe(c) }));
  const libelles = new Map(SORTES_RECHERCHE);
  const groupes = groupesRanges.map((s) => ({ sorte: s, libelle: libelles.get(s), nombre: parGroupe.get(s).length, montres: resultats.filter((x) => x.sorte === s).length })).filter((g) => g.montres);
  return { q: String(q), ...(sorte ? { sorte } : {}), total: trouves.length, resultats, groupes };
}
