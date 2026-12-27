// Vue métier « écran » d'un changement (docs/studio.md, revue d'une proposition) : chaque écran touché,
// rendu avec les composants de wf avant et après, les composants ajoutés, modifiés, déplacés ou retirés
// entourés d'une pastille numérotée (wf-marker) que détaille la liste des changements.
//
// L'écran est rendu tel qu'il est écrit, sans moteur ni jeu d'essai : les ajouts de la plateforme
// (field, bind, transition, roles…) deviennent des composants wf ordinaires d'après le domaine de la même
// version du modèle (libellé, saisie, obligatoire, liste de valeurs) ; tableaux, listes et graphiques
// montrent les rangées fictives de wf. Le rendu ne dépend pas de la validité du modèle.
//
// Sûreté : le texte du modèle (écrit par l'analyste ou proposé par l'IA) n'entre jamais tel quel dans le
// HTML : les chaînes sont échappées, seuls les composants et attributs du registre de wf sont gardés, sans
// lien, style, identifiant ni ouverture de fenêtre. Tout est calculé par la plateforme, jamais par l'IA.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { marquesEcran } from '../comparaison.js';
import { lecteurEspace, libelles } from '../lieux.js';
import { libelleDEtape } from '../delais.js';
import { analyserColonne, libelleColonne, listeDe } from '../agregats.js';
import { libelleParDefaut } from '../resolution.js';
import { cellule, echapper, elementDeListe, etiqueter, serialiser } from '../maquettes/html.js';
import { AJOUTS_PLATEFORME, decomposer } from '../maquettes/ecran.js';
import { avecReperes, reperer } from '../maquettes/reperes.js';
import { rendreAvecReperes } from './wf-statique.js';
import { ajouterConditions, lecteurEtiquettes } from './etiquettes.js';

const REGISTRE = JSON.parse(readFileSync(new URL('../wf-registre.json', import.meta.url), 'utf8'));
const RE_ECRAN = /^modules\/([^/]+)\/features\/([^/]+)\/screens\/([^/]+)\.json$/;
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Attributs jamais recopiés d'un écran vers le rendu : liens, style, identifiants, ouverture de fenêtres. */
const ECARTES = new Set(['id', 'class', 'style', 'href', 'target', 'opens', 'closes', 'slot', 'lang', 'hidden', 'link']);
/**
 * Attributs que wf lit comme une liste d'entrées « Libellé@lien » (barre de navigation, fil d'Ariane, menu,
 * onglets…) : écrits en chaîne, leurs liens sont neutralisés (« @ » → « \@ », que wf affiche comme un @).
 */
const LISTES = new Set(['items', 'options', 'columns', 'steps', 'series']);
const sansLiens = (v) => String(v).replace(/(?<!\\)@/g, '\\@');
const TYPES_SAISIE = {
  integer: 'number', decimal: 'number', amount: 'number', date: 'date', datetime: 'datetime-local', time: 'time',
  email: 'email', phone: 'tel', url: 'url', file: 'file',
};
const NATURES = { ajout: 'Ajouté', modification: 'Modifié', suppression: 'Retiré', deplacement: 'Déplacé' };

/** Membres traversés par un chemin (salle.nom) depuis une entité, dans les fichiers d'une version : [{ nom, def, relation, module }] ou null. */
function membresDuChemin(L, module, entite, chemin) {
  const membres = [];
  let courant = L.definitionEntite(module, entite);
  for (const seg of String(chemin).split('.')) {
    const attr = courant.def?.attributes?.[seg];
    const rel = courant.def?.relations?.[seg];
    if (!attr && !rel) return null;
    membres.push({ nom: seg, def: attr ?? rel, relation: Boolean(rel), module: courant.module });
    courant = rel ? L.definitionEntite(courant.module, rel.target) : { def: null };
  }
  return membres;
}

const libelleMembre = (m) => m.def.label ?? libelleParDefaut(m.nom);

/** Libellé d'un chemin : « Salle » pour salle.nom quand nom est l'affichage de la salle, sinon « Salle › Capacité ». */
function libelleChemin(L, module, entite, chemin) {
  const membres = membresDuChemin(L, module, entite, chemin);
  if (!membres) return String(chemin);
  if (membres.length === 1) return libelleMembre(membres[0]);
  const avantDernier = membres.at(-2);
  const cible = L.definitionEntite(avantDernier.module, avantDernier.def.target).def;
  return cible?.display === membres.at(-1).nom ? libelleMembre(membres[0]) : membres.map(libelleMembre).join(' › ');
}

/** Valeurs d'une énumération (tableau de codes ou { values }) en éléments de liste wf. */
function optionsEnumeration(lire, module, nom) {
  const [m, n] = String(nom).includes(':') ? String(nom).split(':') : [module, nom];
  const e = lire(`modules/${m}/domain.json`)?.enums?.[n];
  const valeurs = Array.isArray(e) ? e.map((c) => ({ code: c })) : (e?.values ?? []);
  return valeurs.map((v) => elementDeListe(v.label ?? v.code));
}

/** Composant wf d'un champ du modèle (field), d'après le domaine : nœud wf. */
function champ(corps, ctx) {
  const { L, lire, module } = ctx;
  const chemin = typeof corps.bind === 'string' ? corps.bind : '';
  const membres = ctx.entite ? membresDuChemin(L, module, ctx.entite, chemin) : null;
  const label = typeof corps.label === 'string' ? corps.label : ctx.entite ? libelleChemin(L, module, ctx.entite, chemin) : chemin;
  if (!membres) return { input: { label: `${label} (attribut inconnu)`, readonly: true } };
  const final = membres.at(-1);
  const d = final.def;
  const attrs = { label };
  if (membres.length === 1 && d.required) attrs.required = true;
  if (membres.length > 1 || d.readOnly || d.computed) attrs.readonly = true;
  if (corps.disabled === true) attrs.disabled = true;
  const aide = typeof corps.hint === 'string' ? corps.hint : membres.length === 1 ? d.help : undefined;
  let nom = 'input';
  if (final.relation) {
    if (d.kind === 'oneToMany') return { placeholder: { label } };
    if (d.kind !== 'manyToMany') nom = 'select';
  } else if (d.type === 'enum') {
    nom = 'select';
    attrs.options = optionsEnumeration(lire, final.module, d.enum);
  } else if (d.type === 'reference') nom = 'select';
  else if (d.type === 'boolean') nom = 'switch';
  else if (d.type === 'image') return { placeholder: { kind: 'image', label } };
  else {
    if (TYPES_SAISIE[d.type]) attrs.type = TYPES_SAISIE[d.type];
    if (d.multiline) attrs.rows = Number(corps.rows) > 0 ? Number(corps.rows) : 3;
  }
  if (typeof corps.placeholder === 'string' && nom === 'input') attrs.placeholder = corps.placeholder;
  if (typeof aide === 'string' && aide && nom !== 'switch') attrs.hint = aide;
  if (nom === 'switch') delete attrs.required;
  return { [nom]: attrs };
}

/** Entité à laquelle se rapporte un composant : son entity, la cible de sa relation, sinon celle du parent. */
function entiteLocale(corps, ctx) {
  if (typeof corps.entity === 'string') return corps.entity;
  if (typeof corps.relation === 'string' && ctx.entite) {
    return ctx.L.definitionEntite(ctx.module, ctx.entite).def?.relations?.[corps.relation]?.target ?? null;
  }
  return ctx.entite;
}

/** Libellés des colonnes d'un composant agrégé (regroupements puis mesures). */
function libellesAgreges(corps, ctx, entite) {
  const libelle = (texte, sorte) => {
    const col = analyserColonne(texte, sorte);
    if (!col) return String(texte);
    return libelleColonne(col, libelleDEtape(corps.source, col.chemin) ?? (col.chemin && entite ? libelleChemin(ctx.L, ctx.module, entite, col.chemin) : undefined));
  };
  return [...listeDe(corps.group).map((g) => libelle(g, 'group')), ...listeDe(corps.measure).map((m) => libelle(m, 'measure'))];
}

/** Vrai si un nœud (ou un de ses descendants) est marqué. */
function contientMarque(n, ctx) {
  if (Array.isArray(n)) return n.some((x) => contientMarque(x, ctx));
  if (!estObjet(n)) return false;
  if (ctx.marques.has(n)) return true;
  const d = decomposer(n);
  if (!d) return false;
  return contientMarque(d[1].content, ctx) || Object.values(d[1].slots ?? {}).some((s) => contientMarque(s, ctx));
}

/** Contenu (chaîne, nœud, liste, rangées) → nœuds wf ; les chaînes du modèle deviennent du texte échappé. */
function traduireContenu(contenu, ctx, { rangees = false } = {}) {
  if (contenu === undefined || contenu === null) return undefined;
  if (typeof contenu === 'string' || typeof contenu === 'number') return echapper(contenu);
  if (!Array.isArray(contenu)) return traduireNoeud(contenu, ctx);
  return contenu.flatMap((n) => {
    if (Array.isArray(n)) return rangees ? [n.map((c) => cellule(c))] : [];
    if (typeof n === 'string' || typeof n === 'number') return [echapper(n)];
    const t = traduireNoeud(n, ctx);
    return t ? [t] : [];
  });
}

/** Un nœud du modèle → nœud wf (avec son repère, et sa pastille s'il est marqué), ou null. */
function traduireNoeud(n, ctx) {
  const d = decomposer(n);
  return d ? reperer(d[1], traduireComposant(n, d, ctx)) : null;
}

function traduireComposant(n, [nom, corps], ctx) {
  const entite = entiteLocale(corps, ctx);
  const sous = { ...ctx, entite };
  let rendu;
  if (nom === 'field') rendu = champ(corps, sous);
  else {
    const balise = `wf-${nom}`;
    const def = REGISTRE.composants[balise];
    if (!def) rendu = { placeholder: { label: `Composant ${elementDeListe(nom)}` } };
    else {
      const connus = new Set([...def.attributs, ...REGISTRE.attributsGlobaux]);
      const attrs = {};
      for (const [k, v] of Object.entries(corps)) {
        if (k === 'content' || k === 'slots' || ECARTES.has(k) || AJOUTS_PLATEFORME.includes(k) || !connus.has(k)) continue;
        if (typeof v === 'string' && LISTES.has(k)) attrs[k] = sansLiens(v);
        else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') attrs[k] = v;
        else if (Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number')) attrs[k] = v.map((x) => elementDeListe(x));
      }
      let cible = nom;
      // Une fenêtre fermée (prototype) serait invisible : elle se montre comme une carte.
      if ((nom === 'modal' || nom === 'drawer') && attrs.closed) {
        cible = 'card';
        // La carte ne garde que les attributs qu'elle connaît (side, width… du tiroir ne la concernent pas).
        const carte = new Set([...REGISTRE.composants['wf-card'].attributs, ...REGISTRE.attributsGlobaux]);
        for (const k of Object.keys(attrs)) if (!carte.has(k)) delete attrs[k];
        attrs.title = `${attrs.title ?? 'Fenêtre'} (fenêtre)`;
      }
      // Repli des ajouts de la plateforme sur les attributs de wf (comme le vocabulaire src/wf-extensions.json).
      const membre = (chemin) => libelleChemin(ctx.L, ctx.module, entite, chemin);
      if (corps.measure !== undefined) {
        const cols = libellesAgreges(corps, ctx, entite).map((x) => elementDeListe(x));
        if (nom === 'table' && attrs.columns === undefined) attrs.columns = cols;
        if ((nom === 'chart' || nom === 'kpi') && attrs.label === undefined) attrs.label = cols.at(-1);
      } else if (corps.bind !== undefined && entite) {
        const binds = listeDe(corps.bind).filter((b) => typeof b === 'string');
        if ((nom === 'table') && attrs.columns === undefined) attrs.columns = binds.map((b) => elementDeListe(membre(b)));
        if (['select', 'input', 'checkbox', 'switch', 'radio'].includes(nom) && attrs.label === undefined && binds[0]) attrs.label = membre(binds[0]);
        if (nom === 'avatar' && attrs.name === undefined && binds[0]) attrs.name = membre(binds[0]);
        if (['select', 'radio'].includes(nom) && attrs.options === undefined && binds[0]) {
          const m = membresDuChemin(ctx.L, ctx.module, entite, binds[0])?.at(-1);
          if (m?.def?.type === 'enum') attrs.options = optionsEnumeration(ctx.lire, m.module, m.def.enum);
        }
      }
      if (nom === 'kpi' && attrs.value === undefined) attrs.value = '…';
      const corpsWf = { ...attrs };
      const rangees = nom === 'table' || nom === 'list' || nom === 'timeline' || nom === 'chart';
      // Onglets : celui qui contient un changement est ouvert (les autres se referment).
      if (nom === 'tab' && ctx.ongletOuvert) {
        if (ctx.ongletOuvert === n) corpsWf.active = true;
        else delete corpsWf.active;
      }
      const ouvert = nom === 'tabs' && Array.isArray(corps.content) ? corps.content.find((t) => decomposer(t)?.[0] === 'tab' && contientMarque(t, ctx)) : undefined;
      const sousOnglets = { ...sous, ongletOuvert: ouvert ?? null };
      const c = traduireContenu(corps.content, sousOnglets, { rangees });
      if (c !== undefined && !(Array.isArray(c) && !c.length)) {
        corpsWf.content = c;
      }
      const slots = {};
      for (const [s, v] of Object.entries(estObjet(corps.slots) ? corps.slots : {})) {
        const t = traduireContenu(v, { ...sous, ongletOuvert: null });
        if (t === undefined) continue;
        if (def.slots.includes(s) && cible === nom) slots[s] = t;
        else corpsWf.content = [...listeDe(corpsWf.content), ...listeDe(t)];
      }
      if (Object.keys(slots).length) corpsWf.slots = slots;
      rendu = { [cible]: corpsWf };
    }
  }
  // Étiquettes « Réservé à » et « Affiché sous condition » (décision 11) : sur le composant, sous sa pastille.
  if (ctx.etiquettes && (corps.roles !== undefined || corps.when !== undefined)) {
    const { etiquettes, conditions } = ctx.etiquettes(corps, ctx.module);
    rendu = etiqueter(nom, rendu, etiquettes);
    ajouterConditions(ctx.conditions, conditions);
  }
  const marque = ctx.marques.get(n);
  if (!marque) return rendu;
  return { marker: { n: marque.n, title: marque.titre, class: `studio-marque studio-marque-${marque.nature}`, content: [rendu] } };
}

/**
 * Lecture des fichiers d'une version : ceux de l'espace, et le domaine d'un module du catalogue (entités
 * citées par « rh-socle:Agent ») quand l'espace connaît son catalogue.
 */
function lecteur(espace) {
  const cache = new Map();
  return (fichier) => {
    if (espace.fichiers.has(fichier)) return espace.fichiers.get(fichier);
    const m = /^modules\/([^/]+)\/domain\.json$/.exec(fichier);
    if (!m || !espace.catalogue || m[1].startsWith('.')) return undefined;
    if (!cache.has(m[1])) {
      const chemin = join(espace.catalogue, m[1], 'domain.json');
      let doc;
      try { doc = existsSync(chemin) ? JSON.parse(readFileSync(chemin, 'utf8')) : undefined; } catch { doc = undefined; }
      cache.set(m[1], doc);
    }
    return cache.get(m[1]);
  };
}

/**
 * HTML wf d'une version d'un écran, avec ses pastilles et ses étiquettes. marques : Map nœud → { n, nature, titre }.
 * Rend aussi les conditions de l'écran (rôles et règles de `when`, chacune une fois) pour la légende liée.
 */
function rendreEcran(espace, fichier, doc, marques, reperes = false, statique = reperes) {
  const [, module, , id] = RE_ECRAN.exec(fichier);
  const lire = lecteur(espace);
  const conditions = [];
  const ctx = { L: libelles(lire), lire, module, entite: typeof doc.entity === 'string' ? doc.entity : null, marques, ongletOuvert: null, etiquettes: lecteurEtiquettes(lire), conditions };
  const source = Array.isArray(doc.content) ? doc.content : listeDe(doc.content);
  const contenu = traduireContenu(reperes ? avecReperes(source) : source, ctx) ?? [];
  const problemes = [];
  const html = serialiser({ device: { type: 'desktop', url: `${module}/${id}`, content: contenu } }, { registre: REGISTRE, signaler: (p) => problemes.push(p) });
  return { html, problemes, conditions, ...(statique ? { rendu: rendreAvecReperes(contenu) } : {}) };
}

/** Résumés des changements portant sur l'écran lui-même (titre, entité, rôles…). */
const proprietesEcran = (changements, fichier) => changements.filter((c) => c.fichier === fichier && c.chemin === '').map((c) => c.resume);

/**
 * Écrans touchés entre deux espaces : pour chacun, le rendu wf avant et après (HTML sûr), les composants
 * concernés numérotés comme leurs pastilles, et les changements de l'écran lui-même. Avec `tout` (vues de
 * l'état seul), tous les écrans, sans marque ; chacun dit aussi son entité et son modèle d'écran. Avec `statique`,
 * chacun porte aussi ses deux versions en HTML simple (`statique` : { avant, apres }), pour la fenêtre isolée du
 * nouveau client.
 */
export function rendusEcrans(avant, apres, changements = [], { tout = false, filtre = null, reperes = false, statique = false } = {}) {
  const fichiers = [...new Set([...avant.fichiers.keys(), ...apres.fichiers.keys()])].filter((f) => RE_ECRAN.test(f) && (!filtre || filtre(f))).sort();
  const resultats = [];
  for (const fichier of fichiers) {
    const a = avant.fichiers.get(fichier);
    const b = apres.fichiers.get(fichier);
    const identiques = egal(a, b);
    if (identiques && !tout) continue;
    const [, module, fonctionnalite, ecran] = RE_ECRAN.exec(fichier);
    const nature = identiques ? null : a === undefined ? 'ajout' : b === undefined ? 'suppression' : 'modification';
    const marquesAvant = new Map();
    const marquesApres = new Map();
    const composants = [];
    if (nature === 'modification' && estObjet(a) && estObjet(b)) {
      for (const m of marquesEcran(apres, fichier, a, b)) {
        const n = composants.length + 1;
        const titre = `${NATURES[m.nature]} : ${m.resume}`;
        composants.push({ n, nature: m.nature, resume: m.resume });
        if (m.avant && !marquesAvant.has(m.avant)) marquesAvant.set(m.avant, { n, nature: m.nature, titre });
        if (m.apres && !marquesApres.has(m.apres)) marquesApres.set(m.apres, { n, nature: m.nature, titre });
      }
    }
    const ra = estObjet(a) && !identiques ? rendreEcran(avant, fichier, a, marquesAvant, reperes, reperes || statique) : null;
    const rb = estObjet(b) ? rendreEcran(apres, fichier, b, marquesApres, reperes, reperes || statique) : null;
    const L = libelles(lecteurEspace(b ? apres : avant));
    resultats.push({
      fichier,
      module,
      fonctionnalite,
      fonctionnaliteLabel: L.fonctionnalite(module, fonctionnalite),
      ecran,
      titre: (b ?? a)?.title ?? ecran,
      ...(tout ? { entite: typeof (b ?? a)?.entity === 'string' ? (b ?? a).entity : null, modele: typeof (b ?? a)?.template === 'string' ? (b ?? a).template : null } : {}),
      nature,
      avant: ra?.html ?? null,
      apres: rb?.html ?? null,
      ...(rb?.rendu && !statique ? { rendu: rb.rendu } : {}),
      ...(statique ? { statique: { avant: ra?.rendu ?? null, apres: rb?.rendu ?? null } } : {}),
      composants,
      // Conditions de l'écran (après, sinon avant) : légende liée sous le rendu, hors de la fenêtre inerte.
      conditions: (rb ?? ra)?.conditions ?? [],
      proprietes: nature === 'modification' ? proprietesEcran(changements, fichier) : [],
      ...((ra?.problemes.length || rb?.problemes.length) ? { problemes: [...new Set([...(ra?.problemes ?? []), ...(rb?.problemes ?? [])])] } : {}),
    });
  }
  return resultats;
}
