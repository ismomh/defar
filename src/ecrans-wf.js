// Aller-retour entre les écrans du modèle et l'éditeur de wf (docs/ecrans-wf.md).
//
// Export : les écrans d'un module local, tels qu'ils sont écrits (field, bind, transition, roles…), forment
// une application wf (app.json) accompagnée du vocabulaire d'extension de defar (src/wf-extensions.json,
// copié en defar.extensions.json). Chaque écran porte un lookup calculé depuis le domaine du modèle résolu
// (libellé, obligatoire, lecture seule, type, options, composant de repli), relatif à son entité : wf rend
// ainsi un field comme le ferait la plateforme, et l'éditeur visuel garde le JSON d'origine.
//
// Import : une application wf modifiée dans l'éditeur réécrit le titre et le contenu des écrans changés, par
// l'opération « remplacer » de src/edition.js, puis le projet est validé avant toute écriture. Sans
// modification, rien n'est écrit (aucune perte). L'import passe par l'écriture commune
// (docs/conception-edition-directe.md, décision 5 et section 11) : une session sous le verrou du projet, qui écrit
// dans le brouillon (ouvert d'office s'il n'y en a pas), comme une proposition de source « ecrans-wf » (éditeur de
// wireframes) acceptée aussitôt, et donc une étape du brouillon ; une erreur introduite est toujours refusée.
// L'export lit le brouillon ouvert, s'il y en a un : c'est l'état sur lequel l'import écrira.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lireTexte, transaction } from './ecriture.js';
import { empreinteDocument } from './empreintes.js';
import { chargerProjet } from './projet.js';
import { verifierProjet } from './validateur.js';
import { resoudreProjet } from './resolution.js';
import { ouvrirEspace } from './espace.js';
import { ouvrirSession } from './assistant/outils.js';
import { brouillonOuvert, dossierBrouillon } from './assistant/brouillon.js';
import { proposer } from './edition.js';
import { elementDeListe } from './maquettes/html.js';
import { libelleDEtape } from './delais.js';
import { REGISTRE } from './maquettes/index.js';
import { analyserColonne, libelleColonne, listeDe } from './agregats.js';

/** Vocabulaire d'extension de defar pour wf (copié en defar.extensions.json à côté de chaque app.json). */
export const VOCABULAIRE = JSON.parse(readFileSync(new URL('./wf-extensions.json', import.meta.url), 'utf8'));
export const FICHIER_VOCABULAIRE = 'defar.extensions.json';

const RE_ECRAN = /^modules\/([^/]+)\/features\/([^/]+)\/screens\/([^/]+)\.json$/;

/** Erreur de l'aller-retour (message destiné à l'analyste) ; anomalies du projet s'il y en a. */
export class ErreurEcransWf extends Error {
  constructor(message, anomalies = []) {
    super(message);
    this.name = 'ErreurEcransWf';
    this.anomalies = anomalies;
  }
}

// ---- Lookup : ce que wf doit savoir d'un chemin pour rendre ses gabarits ---------------------------------

const TYPES_SAISIE = {
  integer: 'number', decimal: 'number', date: 'date', datetime: 'datetime-local', time: 'time',
  email: 'email', phone: 'tel', url: 'url', file: 'file',
};

function membresDuChemin(modele, refEntite, chemin) {
  const membres = [];
  let e = modele.entities[refEntite];
  for (const seg of String(chemin).split('.')) {
    const m = e?.members?.[seg];
    if (!m) return null;
    membres.push(m);
    e = m.kind === 'relation' ? modele.entities[m.target] : null;
  }
  return membres;
}

/**
 * Entrée du lookup d'un chemin : libellé, caractère obligatoire, lecture seule, type de saisie, options
 * (libellés de l'énumération, échappés pour une liste de wf), composant de repli (as), lignes, aide.
 */
export function entreeDeLookup(modele, refEntite, chemin) {
  const membres = membresDuChemin(modele, refEntite, chemin);
  if (!membres) return null;
  const [m] = membres;
  const final = membres.at(-1);
  const cible = membres.length > 1 ? modele.entities[membres.at(-2).target] : null;
  const label = membres.length === 1 || cible?.display === final.name
    ? m.label ?? m.name
    : membres.map((x) => x.label ?? x.name).join(' › ');
  const entree = { label };
  if (membres.length === 1 && m.required) entree.required = true;
  if (membres.length > 1 || m.readOnly || m.computed || m.state) entree.readonly = true;
  if (final.kind === 'relation') {
    if (final.relation === 'manyToOne' || final.relation === 'oneToOne') entree.as = 'select';
    else if (final.relation === 'manyToMany') entree.as = 'input';
    else entree.as = 'placeholder';
  } else if (final.type === 'enum') {
    entree.as = 'select';
    entree.options = (modele.enums[final.enum]?.values ?? []).map((v) => elementDeListe(v.label ?? v.code));
  } else if (final.type === 'boolean') {
    entree.as = 'switch';
  } else if (final.type === 'image') {
    entree.as = 'placeholder';
  } else {
    entree.as = 'input';
    if (TYPES_SAISIE[final.type]) entree.type = TYPES_SAISIE[final.type];
    if (final.multiline) entree.rows = 3;
  }
  if (membres.length === 1 && m.description) entree.hint = m.description;
  return entree;
}

/** Chemins bind d'un contenu d'écran, avec l'entité à laquelle ils se rapportent (celle du composant ou de l'écran). */
function cheminsLies(modele, contenu, refEntite, sortie = []) {
  const visiter = (n, ref) => {
    if (Array.isArray(n)) { n.forEach((x) => visiter(x, ref)); return; }
    if (!n || typeof n !== 'object') return;
    const [nom] = Object.keys(n);
    const corps = n[nom];
    if (Array.isArray(corps)) { visiter(corps, ref); return; }
    if (!corps || typeof corps !== 'object') return;
    let local = ref;
    if (typeof corps.entity === 'string') local = modele.entities[corps.entity] ? corps.entity : null;
    else if (typeof corps.relation === 'string' && ref) local = modele.entities[ref]?.members?.[corps.relation]?.target ?? null;
    if (corps.bind !== undefined && local) for (const b of [corps.bind].flat()) sortie.push([local, b]);
    // Calendrier : début, fin, ligne et couleur sont des chemins de l'entité du composant.
    for (const a of ['from', 'to', 'lane', 'color']) if (typeof corps[a] === 'string' && local) sortie.push([local, corps[a]]);
    visiter(corps.content, ref);
    for (const s of Object.values(corps.slots ?? {})) visiter(s, ref);
  };
  visiter(contenu, refEntite);
  return sortie;
}

/** Colonnes d'agrégat d'un contenu d'écran (group, measure), avec l'entité du composant. */
function colonnesAgregees(modele, contenu, refEntite, sortie = []) {
  const visiter = (n, ref) => {
    if (Array.isArray(n)) { n.forEach((x) => visiter(x, ref)); return; }
    if (!n || typeof n !== 'object') return;
    const [nom] = Object.keys(n);
    const corps = n[nom];
    if (Array.isArray(corps)) { visiter(corps, ref); return; }
    if (!corps || typeof corps !== 'object') return;
    const local = typeof corps.entity === 'string' ? (modele.entities[corps.entity] ? corps.entity : null) : ref;
    if (corps.measure !== undefined && local) {
      for (const g of listeDe(corps.group)) sortie.push([local, g, 'group', corps.source]);
      for (const m of listeDe(corps.measure)) sortie.push([local, m, 'measure', corps.source]);
    }
    visiter(corps.content, ref);
    for (const s of Object.values(corps.slots ?? {})) visiter(s, ref);
  };
  visiter(contenu, refEntite);
  return sortie;
}

/** Libellé neutre d'une colonne d'agrégat (« Jours ouvrés (total) »), d'après le domaine. */
function libelleAgrege(modele, ref, texte, sorte, source) {
  const col = analyserColonne(texte, sorte);
  if (!col) return null;
  if (!col.chemin) return libelleColonne(col);
  const etape = libelleDEtape(source, col.chemin);
  if (etape) return libelleColonne(col, etape);
  const membres = membresDuChemin(modele, ref, col.chemin);
  return membres ? libelleColonne(col, membres.at(-1).label ?? membres.at(-1).name) : null;
}

/**
 * Lookup d'un écran du modèle résolu : tous les membres de son entité, puis les chemins liés par ses
 * composants (relatifs à l'entité du composant quand il en désigne une) ; à clé égale, l'entité de l'écran l'emporte.
 */
export function lookupDeLEcran(modele, ecran) {
  const bind = {};
  const ajouter = (ref, chemin) => {
    if (Object.hasOwn(bind, chemin)) return;
    const e = entreeDeLookup(modele, ref, chemin);
    if (e) bind[chemin] = e;
  };
  if (ecran.entity) for (const nom of Object.keys(modele.entities[ecran.entity]?.members ?? {})) ajouter(ecran.entity, nom);
  for (const [ref, chemin] of cheminsLies(modele, ecran.content, ecran.entity ?? null)) ajouter(ref, chemin);
  // Colonnes d'agrégat : un libellé chacune (lookup.group["agent.structure"], lookup.measure["sum:joursOuvres"]).
  const agreges = { group: {}, measure: {} };
  for (const [ref, texte, sorte, source] of colonnesAgregees(modele, ecran.content, ecran.entity ?? null)) {
    if (Object.hasOwn(agreges[sorte], texte)) continue;
    const label = libelleAgrege(modele, ref, texte, sorte, source);
    if (label) agreges[sorte][texte] = { label };
  }
  const lookup = {};
  if (Object.keys(bind).length) lookup.bind = bind;
  for (const sorte of ['group', 'measure']) if (Object.keys(agreges[sorte]).length) lookup[sorte] = agreges[sorte];
  return Object.keys(lookup).length ? lookup : undefined;
}

// ---- Export ---------------------------------------------------------------------------------------------

/** Charge, valide et résout un projet ; lève ErreurEcransWf s'il est invalide. */
async function modeleDe(dossier, catalogue) {
  const projet = await chargerProjet(dossier, { catalogue });
  const { valide, anomalies } = verifierProjet(projet);
  if (!valide) throw new ErreurEcransWf(`le projet est invalide : ${anomalies.filter((a) => a.gravite === 'erreur').length} erreur(s)`, anomalies);
  return resoudreProjet(projet).modele;
}

/** Écrans d'un module local de l'espace : id → { fichier, feature, document }, dans l'ordre des fonctionnalités du module. */
function ecransDuModule(espace, module) {
  const features = espace.fichiers.get(`modules/${module}/module.json`)?.features ?? [];
  const ecrans = new Map();
  const trouves = [...espace.fichiers.keys()].map((f) => [f, RE_ECRAN.exec(f)]).filter(([, r]) => r && r[1] === module);
  const rang = (f) => { const i = features.indexOf(f); return i < 0 ? features.length : i; };
  trouves.sort(([a, ra], [b, rb]) => rang(ra[2]) - rang(rb[2]) || (a < b ? -1 : a > b ? 1 : 0));
  for (const [fichier, r] of trouves) if (!ecrans.has(r[3])) ecrans.set(r[3], { fichier, feature: r[2], document: espace.fichiers.get(fichier) });
  return ecrans;
}

const modulesLocaux = (espace) => [...espace.fichiers.keys()].map((f) => /^modules\/([^/]+)\/module\.json$/.exec(f)?.[1]).filter(Boolean).sort();

/** Application wf d'un module : un écran wf par écran du modèle, groupés par fonctionnalité dans le menu. */
function applicationDuModule(espace, modele, module) {
  const ecrans = ecransDuModule(espace, module);
  const menu = new Map(); // écran → entrée de menu (première qui l'ouvre)
  for (const f of Object.values(modele.features)) {
    if (f.module !== module) continue;
    for (const e of f.menu ?? []) {
      const id = e.screen.split(':').pop();
      if (!menu.has(id)) menu.set(id, e);
    }
  }
  const screens = [];
  for (const [id, { feature, document }] of ecrans) {
    const resolu = modele.screens[`${module}:${id}`];
    const entree = menu.get(id);
    const lookup = resolu ? lookupDeLEcran(modele, resolu) : undefined;
    screens.push({
      file: `${id}.html`,
      title: document.title,
      ...(entree && entree.label !== document.title ? { label: entree.label } : {}),
      ...(entree?.icon ? { icon: entree.icon } : {}),
      group: modele.features[`${module}:${feature}`]?.label ?? feature,
      ...(lookup ? { lookup } : {}),
      content: structuredClone(document.content),
    });
  }
  const app = modele.app;
  // Icônes que wf ne dessine pas (docs/icones.md) : déclarées, pour que son contrôle ne les dise pas inconnues.
  const icones = Object.keys(modele.icons ?? {}).filter((nom) => !REGISTRE.icones.includes(nom));
  return {
    extensions: [FICHIER_VOCABULAIRE],
    app: {
      name: `${app.label ?? app.name} — ${modele.modules[module]?.label ?? module}`,
      icon: 'home',
      theme: 'sketch',
      lib: 'cdn',
      ...(icones.length ? { icons: icones } : {}),
    },
    screens,
  };
}

/**
 * Exporte les écrans des modules locaux d'un projet (valide), sans rien écrire : pour chaque module,
 * <module>/app.json et <module>/defar.extensions.json.
 * @param {{ dossier: string, catalogue?: string, modules?: string[] }} options modules : à exporter (tous les modules locaux par défaut)
 * @returns {Promise<{ fichiers: Array<{ chemin, contenu }>, applications: Array<{ module, application }> }>}
 */
/** Dossier où travaille l'analyste : la copie du brouillon ouvert, sinon le projet. */
export const dossierDeTravail = (dossier) => (brouillonOuvert(dossier) ? dossierBrouillon(dossier) : dossier);

export async function exporterEcrans({ dossier, catalogue, modules: voulus = [] } = {}) {
  const travail = dossierDeTravail(dossier);
  const modele = await modeleDe(travail, catalogue);
  const espace = ouvrirEspace(travail, { catalogue });
  const locaux = modulesLocaux(espace);
  const inconnus = voulus.filter((m) => !locaux.includes(m));
  if (inconnus.length) throw new ErreurEcransWf(`module local inconnu : ${inconnus.join(', ')} (modules locaux : ${locaux.join(', ')})`);
  const fichiers = [];
  const applications = [];
  const traces = [];
  for (const module of locaux.filter((m) => !voulus.length || voulus.includes(m))) {
    const application = applicationDuModule(espace, modele, module);
    if (!application.screens.length) continue;
    applications.push({ module, application });
    traces.push({ module, ecrans: empreintesExportees(espace, module) });
    fichiers.push({ chemin: `${module}/app.json`, contenu: `${JSON.stringify(application, null, 2)}\n` });
    fichiers.push({ chemin: `${module}/${FICHIER_VOCABULAIRE}`, contenu: `${JSON.stringify(VOCABULAIRE, null, 2)}\n` });
  }
  return { fichiers, applications, traces };
}

// ---- Trace de l'export (relecture de l'étape 9 du chantier 13) -------------------------------------------
// L'import réécrit le contenu entier d'un écran : une retouche faite dans le studio (ou par l'assistant) entre l'export
// et l'import serait défaite sans un mot. L'export note donc, pour chaque écran, l'empreinte de l'écran exporté et
// celle de ce qu'il a donné à wf (titre et contenu) dans <projet>/.defar/ecrans-wf/<module>.json ; l'application wf
// n'a pas de place pour la porter (son schéma refuse toute clé inconnue). À l'import, un écran que wf n'a pas changé
// est gardé tel qu'il est ; un écran changé dans wf et aussi depuis l'export fait refuser l'import.

export const FORMAT_TRACE = 'defar-export-wf/1';
const cheminTrace = (dossier, module) => join(dossier, '.defar', 'ecrans-wf', `${module}.json`);
/** Empreinte de ce que l'export donne à wf pour un écran : son titre et son contenu. */
const empreinteDonnee = (title, content) => empreinteDocument({ title, content });

/** Empreintes des écrans d'un module, telles que l'export les note : { id: { ecran, exporte } }. */
function empreintesExportees(espace, module) {
  return Object.fromEntries([...ecransDuModule(espace, module)].map(([id, { document }]) => [id, { ecran: empreinteDocument(document), exporte: empreinteDonnee(document.title, document.content) }]));
}

/** Trace de l'export d'un module (null si aucun export n'est noté). */
export function lireTraceExport(dossier, module) {
  const texte = lireTexte(cheminTrace(dossier, module));
  if (!texte) return null;
  try { return JSON.parse(texte); } catch { return null; }
}

/**
 * Note l'export (`traces` d'exporterEcrans) dans <projet>/.defar/ecrans-wf/, sous le verrou du projet : la base à
 * laquelle l'import comparera chaque écran. `ecrans` : les écrans à noter (les autres de la trace sont gardés).
 */
export function noterExport(dossier, traces, { ecrivain = 'import de wf', date = new Date().toISOString() } = {}) {
  return transaction(dossier, (tx) => {
    for (const { module, ecrans } of traces) {
      const avant = lireTraceExport(dossier, module);
      tx.ecrireJson(cheminTrace(dossier, module), { format: FORMAT_TRACE, module, date, ecrans: { ...(avant?.ecrans ?? {}), ...ecrans } });
    }
  }, { ecrivain });
}

// ---- Import ---------------------------------------------------------------------------------------------

/** Égalité de deux valeurs JSON, sans tenir compte de l'ordre des clés d'un objet. */
export function egauxJson(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => egauxJson(x, b[i]));
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && egauxJson(a[k], b[k]));
}

/** Module local dont l'application wf décrit les écrans : celui qui les a tous (sinon --module). */
function moduleDeLApplication(espace, application, module) {
  const locaux = modulesLocaux(espace);
  if (module) {
    if (!locaux.includes(module)) throw new ErreurEcransWf(`module local inconnu : ${module} (modules locaux : ${locaux.join(', ')})`);
    return module;
  }
  const ids = application.screens.map((s) => idDeFichier(s.file));
  const candidats = locaux.filter((m) => { const e = ecransDuModule(espace, m); return ids.every((id) => e.has(id)); });
  if (candidats.length === 1) return candidats[0];
  if (!candidats.length) throw new ErreurEcransWf(`aucun module local ne contient tous les écrans de l'application (${ids.join(', ')}) : préciser --module`);
  throw new ErreurEcransWf(`plusieurs modules contiennent ces écrans (${candidats.join(', ')}) : préciser --module`);
}

function idDeFichier(fichier) {
  const m = /^([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\.html$/.exec(String(fichier ?? ''));
  if (!m) throw new ErreurEcransWf(`fichier d'écran inattendu « ${fichier} » : l'export nomme chaque écran <id>.html`);
  return m[1];
}

/**
 * Importe une application wf modifiée dans l'éditeur : le titre et le contenu des écrans changés sont
 * réécrits (opération « remplacer » de src/edition.js), l'état est validé, puis les fichiers sont écrits (sauf
 * essai) dans le brouillon, ouvert d'office s'il n'y en a pas, par une section d'écriture sous le verrou du projet :
 * une proposition de source « ecrans-wf » acceptée aussitôt, qui fait une étape du brouillon. Une erreur introduite
 * est toujours refusée (rien n'est écrit) : elle naît de la mise en page, que seul l'éditeur corrige. Le reste de
 * l'écran (id, template, entity, description) ne vient pas de wf et n'est pas touché ; menu, groupe, icône et
 * lookup se décident dans le modèle (avertissement s'ils ont changé).
 * @param {{ dossier, catalogue?, application: object, module?: string, ecrire?: boolean }} options
 * @returns {Promise<{ module, operations, ecrits: string[], avertissements: string[], changements, anomalies, introduites, brouillon?, etape?, proposition? }>}
 */
export async function importerEcrans({ dossier, catalogue, application, module = null, ecrire = true } = {}) {
  if (!application || typeof application !== 'object' || !Array.isArray(application.screens)) {
    throw new ErreurEcransWf('application wf attendue : objet { app, screens }');
  }
  if (!ecrire) return calculerImport(ouvrirEspace(dossierDeTravail(dossier), { catalogue }), { catalogue, application, module, dossierProjet: dossier });
  const session = ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'ecrans-wf' });
  return session.section(async ({ proposer: enregistrer, accepter }) => {
    const espace = session.actualiser();
    const r = await calculerImport(espace, { catalogue, application, module, dossierProjet: dossier });
    if (!r.operations.length) return r;
    const entree = {
      demande: `Écrans du module « ${r.module} » modifiés dans l'éditeur de wireframes`,
      perimetre: [{ module: r.module }],
      operations: r.operations.map((op) => ({ ...op, pourquoi: 'mise en page modifiée dans l\'éditeur de wireframes' })),
    };
    const p = await enregistrer(entree, { source: 'ecrans-wf' });
    const a = await accepter(p.id, null, { brouillon: true });
    // Les écrans importés deviennent la base du prochain import du même fichier wf (mise en page poursuivie).
    const copie = ouvrirEspace(dossierDeTravail(dossier), { catalogue });
    const ecrans = ecransDuModule(copie, r.module);
    noterExport(dossier, [{ module: r.module, ecrans: Object.fromEntries(r.importes.filter((id) => ecrans.has(id)).map((id) => {
      const s = application.screens.find((x) => idDeFichier(x.file) === id);
      return [id, { ecran: empreinteDocument(ecrans.get(id).document), exporte: empreinteDonnee(s.title, s.content) }];
    })) }]);
    return { ...r, ecrits: a.ecrits, proposition: p.id, brouillon: a.brouillon ?? null, etape: a.etape ?? null };
  });
}

/** Opérations de l'import sur un état, validées : une erreur introduite fait refuser l'import. Rien n'est écrit. */
async function calculerImport(espace, { catalogue, application, module, dossierProjet = null }) {
  const nomModule = moduleDeLApplication(espace, application, module);
  const ecrans = ecransDuModule(espace, nomModule);
  const trace = dossierProjet ? lireTraceExport(dossierProjet, nomModule) : null;
  const importes = [];
  const changesDepuis = [];
  const modele = await modeleDe(espace.dossier, catalogue);
  const reference = new Map(applicationDuModule(espace, modele, nomModule).screens.map((s) => [s.file, s]));
  const operations = [];
  const avertissements = [];
  const vus = new Set();
  for (const [i, s] of application.screens.entries()) {
    const id = idDeFichier(s.file);
    if (vus.has(id)) throw new ErreurEcransWf(`l'écran « ${id} » figure deux fois dans l'application wf`);
    vus.add(id);
    const ecran = ecrans.get(id);
    if (!ecran) throw new ErreurEcransWf(`screens[${i}] : l'écran « ${id} » n'existe pas dans le module « ${nomModule} » ; un nouvel écran se crée dans defar (fonctionnalité, template, entité) avant d'être dessiné dans wf`);
    if (typeof s.title !== 'string' || !s.title) throw new ErreurEcransWf(`screens[${i}] (${id}) : titre manquant`);
    const ops = [];
    if (s.title !== ecran.document.title) ops.push({ op: 'remplacer', fichier: ecran.fichier, chemin: '/title', valeur: s.title });
    if (!egauxJson(s.content, ecran.document.content)) ops.push({ op: 'remplacer', fichier: ecran.fichier, chemin: '/content', valeur: s.content });
    const note = trace?.ecrans?.[id];
    if (ops.length && note) {
      // wf n'a pas touché à cet écran : il reste tel qu'il est (une retouche faite depuis l'export est gardée).
      if (empreinteDonnee(s.title, s.content) === note.exporte) ops.length = 0;
      // Changé dans wf et aussi depuis l'export : l'import le défairait.
      else if (empreinteDocument(ecran.document) !== note.ecran) changesDepuis.push(ecran.document.title || id);
    } else if (ops.length && dossierProjet) {
      avertissements.push(`${id} : aucun export de cet écran n'est noté (fichier exporté par une version antérieure) ; il est remplacé sans contrôle des retouches faites depuis l'export`);
    }
    if (ops.length) importes.push(id);
    operations.push(...ops);
    const ref = reference.get(s.file);
    for (const cle of ['label', 'icon', 'group', 'menu', 'crumbs', 'lookup', 'theme']) {
      if (!egauxJson(s[cle], ref?.[cle])) avertissements.push(`${id} : « ${cle} » modifié dans wf, ignoré (il se décide dans le modèle : feature.json pour le menu, domain.json pour le lookup)`);
    }
  }
  for (const id of ecrans.keys()) if (!vus.has(id)) avertissements.push(`${id} : absent de l'application wf, l'écran n'est pas supprimé (la suppression se fait dans defar)`);
  if (changesDepuis.length) {
    const noms = changesDepuis.map((t) => `« ${t} »`).join(', ');
    throw new ErreurEcransWf(`${noms} ${changesDepuis.length > 1 ? 'ont' : 'a'} été modifié${changesDepuis.length > 1 ? 's' : ''} depuis l'export (dans le studio ou par l'assistant), et aussi dans wf : l'import défairait ces retouches. Rien n'est écrit : réexportez ${changesDepuis.length > 1 ? 'ces écrans' : 'cet écran'} et reprenez la mise en page dans wf.`);
  }
  if (!operations.length) return { module: nomModule, operations, ecrits: [], avertissements, changements: [], anomalies: [], introduites: [], importes };

  const p = await proposer(espace, operations);
  const erreurs = p.introduites.filter((a) => a.gravite === 'erreur');
  if (erreurs.length) throw new ErreurEcransWf(`les écrans importés rendraient le projet invalide : ${erreurs.length} erreur(s), rien n'est écrit`, p.introduites);
  return { module: nomModule, operations, ecrits: [], avertissements, changements: p.changements, anomalies: p.anomalies, introduites: p.introduites, importes };
}
