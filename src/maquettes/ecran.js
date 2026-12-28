// Traduction d'un écran résolu, vu par un persona, en nœuds wf ordinaires, avec les données du jeu
// d'essai. Les ajouts de la plateforme (field, bind, transition, operation, roles, screen, entity,
// relation, filter, sort, search, filters, when) disparaissent : ils deviennent des composants wf
// remplis (champs, tableaux, boutons, liens) et des annotations.
//
// Module pur : les données arrivent par ctx.source (lectures synchrones de l'API du moteur) et les liens
// par ctx.liens (le plan des pages). Rien n'est écrit ici.
import { arobaseDeLien, cellule, echapper, elementDeListe, etiqueter } from './html.js';
import { reperer } from './reperes.js';
import { libelleDeRegle, libelleDeRoleModule, lireExpression } from './lecture.js';
import { dureeEnClair } from '../delais.js';
import { analyserTri, estAgrege, listeDe } from '../agregats.js';
import { fenetre, ordonnerLignes, requeteCalendrier, valeurDuChemin as valeurServie } from '../calendrier.js';

/** Attributs propres à la plateforme, retirés des composants wf. */
export const AJOUTS_PLATEFORME = ['bind', 'transition', 'operation', 'roles', 'screen', 'entity', 'relation', 'filter', 'sort', 'search', 'filters', 'views', 'when', 'group', 'measure', 'source', 'limit', 'from', 'to', 'lane', 'color'];

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const TAILLE_LISTE = 20;

/** Libellé d'une opération de bouton, pour les annotations. */
const OPERATIONS = { create: 'créer', save: 'enregistrer', delete: 'supprimer', cancel: 'annuler', export: 'exporter', print: 'imprimer' };

/**
 * Nom et corps normalisés d'un nœud objet.
 * @returns {[string, object] | null}
 */
export function decomposer(n) {
  if (!estObjet(n)) return null;
  const cles = Object.keys(n);
  if (cles.length !== 1) return null;
  const nom = cles[0].replace(/^wf-/, '');
  let corps = n[cles[0]];
  if (typeof corps === 'string' || Array.isArray(corps)) corps = { content: corps };
  else if (!estObjet(corps)) corps = {};
  return [nom, corps];
}

/** Parcourt tous les nœuds objets d'un contenu (content et slots). */
export function parcourir(contenu, visiter, parents = []) {
  const liste = Array.isArray(contenu) ? contenu : [contenu];
  for (const n of liste) {
    const d = decomposer(n);
    if (!d) continue;
    visiter(d[0], d[1], parents);
    const sous = [...parents, d];
    if (d[1].content !== undefined) parcourir(d[1].content, visiter, sous);
    for (const c of Object.values(d[1].slots ?? {})) parcourir(c, visiter, sous);
  }
}

/** Écrans cibles d'un écran (attribut screen de ses composants). */
export function ecransCites(ecran) {
  const cites = [];
  parcourir(ecran.content, (_nom, corps) => { if (typeof corps.screen === 'string' && !cites.includes(corps.screen)) cites.push(corps.screen); });
  return cites;
}

/**
 * Traduit le contenu d'un écran.
 * @param {object} ctx contexte de la page :
 *   meta (/api/meta/app du persona), modele (modèle résolu), ecran (écran servi au persona),
 *   enr (enregistrement affiché, valeurs par défaut avec _nouveau, ou null), format, registre (wf),
 *   source { lister, lire, lies, conditions }, liens { enregistrement, ecran, nouveau, selection, retour },
 *   notes { marquer(titre, detail) → n, ajouter(titre, detail) }, avertir(message)
 * @returns {Array} nœuds wf
 */
export function traduireEcran(ctx) {
  const { ecran } = ctx;
  const etat = { ...ctx, modales: modalesDeTransition(ecran.content), dansModale: false, dansEntete: false };
  etat.conditions = evaluerConditions(etat);
  const contenu = traduire(ecran.content, etat);
  const enTete = enTeteDeFiche(ctx);
  if (!enTete.length || !Array.isArray(contenu)) return contenu;
  const titre = contenu.findIndex((n) => estObjet(n) && n.heading);
  return [...contenu.slice(0, titre + 1), ...enTete, ...contenu.slice(titre + 1)];
}

/** En-tête déclaré d'une fiche (header), sous son titre : référence, marques et sous-titre, puis valeurs mises en avant. */
function enTeteDeFiche(ctx) {
  const { ecran, enr } = ctx;
  if (!ecran.header || !enr || enr._nouveau) return [];
  const lire = (chemin) => {
    const membres = membresDuChemin(ctx, ecran.entity, chemin);
    if (!membres) return null;
    const v = valeurDuChemin(ctx, enr, chemin, membres);
    const membre = membres.at(-1);
    const ecrit = v === null || v === '' ? '' : texte(ctx, v, membre);
    return ecrit ? { v, ecrit: echapper(ecrit), libelle: echapper(membre.label ?? membre.name) } : null;
  };
  const lus = (chemins) => (chemins ?? []).map(lire).filter(Boolean);
  const { reference, marks, subtitle, values } = ecran.header;
  const phrase = [...lus(reference ? [reference] : []).map((x) => x.ecrit), ...lus(marks).filter((x) => x.v === true).map((x) => `<strong>${x.libelle}</strong>`), ...lus(subtitle).map((x) => x.ecrit)];
  const valeurs = lus(values);
  return [
    ...(phrase.length ? [`<p>${phrase.join(' · ')}</p>`] : []),
    ...(valeurs.length ? [{ row: { content: valeurs.map((x) => `<span><small>${x.libelle}</small><br><strong>${x.ecrit}</strong></span>`) } }] : []),
  ];
}

/**
 * Modales fermées (prototype) : identifiant de chacune (wf l'exige pour les ouvrir), et transition → modale
 * qui contient son bouton, pour que le bouton de la page ouvre la modale.
 */
function modalesDeTransition(contenu) {
  const parTransition = new Map();
  const parCorps = new Map();
  parcourir(contenu, (nom, corps) => {
    if (nom !== 'modal' || !corps.closed) return;
    const id = corps.id ?? `modale-${parCorps.size + 1}`;
    parCorps.set(corps, id);
    parcourir(corps.content ?? [], (nom2, c2) => { if (nom2 === 'button' && c2.transition && !parTransition.has(c2.transition)) parTransition.set(c2.transition, id); });
    for (const c of Object.values(corps.slots ?? {})) {
      parcourir(c, (nom2, c2) => { if (nom2 === 'button' && c2.transition && !parTransition.has(c2.transition)) parTransition.set(c2.transition, id); });
    }
  });
  return { parTransition, parCorps };
}

/** Conditions d'affichage (when) évaluées par le serveur pour l'enregistrement affiché. */
function evaluerConditions(ctx) {
  let cite = false;
  parcourir(ctx.ecran.content, (_n, corps) => { if (corps.when) cite = true; });
  if (!cite) return {};
  const corps = ctx.enr && !ctx.enr._nouveau ? { id: ctx.enr.id } : valeursSaisies(ctx.enr);
  return ctx.source.conditions(ctx.ecran, corps) ?? {};
}

function valeursSaisies(enr) {
  if (!enr) return {};
  const sortie = {};
  for (const [k, v] of Object.entries(enr)) {
    if (k.startsWith('_')) continue;
    sortie[k] = estObjet(v) && v.id ? v.id : v;
  }
  return sortie;
}

function traduire(contenu, ctx) {
  if (contenu === undefined || contenu === null) return contenu;
  if (typeof contenu === 'string') return contenu;
  if (!Array.isArray(contenu)) return traduireNoeud(contenu, ctx);
  // Un tableau ou une liste liés suivis d'un état vide de l'écran (wf-empty) : l'état vide de l'écran
  // remplace celui du tableau quand il n'y a aucune ligne, et disparaît quand il y en a.
  const sortie = [];
  for (let i = 0; i < contenu.length; i += 1) {
    const n = contenu[i];
    if (Array.isArray(n)) { sortie.push(n); continue; }
    const d = decomposer(n);
    const suivant = decomposer(contenu[i + 1]);
    if (d && ['table', 'list'].includes(d[0]) && d[1].bind && suivant?.[0] === 'empty') {
      const suivi = {};
      const t = traduireNoeud(n, { ...ctx, suivi, videFourni: true });
      if (t !== null && t !== undefined) sortie.push(t);
      if (suivi.lignes > 0) {
        ctx.notes.ajouter(`État vide « ${String(suivant[1].title ?? '').replace(/<[^>]*>/g, '')} »`, 'affiché seulement quand le tableau qui le précède n\'a aucune ligne — ici masqué');
        i += 1;
      }
      continue;
    }
    const t = traduireNoeud(n, ctx);
    if (t !== null && t !== undefined) sortie.push(t);
  }
  return sortie;
}

function traduireNoeud(n, ctx) {
  if (typeof n === 'string' || typeof n === 'number') return n;
  const d = decomposer(n);
  // Studio : le repère du composant (son pointeur dans l'écran), s'il en porte un, passe à ce qu'il devient.
  return d ? reperer(d[1], traduireComposant(d, ctx)) : null;
}

function traduireComposant([nom, corps], ctx) {

  // Aperçu du studio (option `etiquettes` des pages, docs/conception-studio-echelle.md, section 9) : un composant
  // réservé ou conditionné porte son étiquette au lieu d'une note ; masqué par sa condition, il est compté.
  if (ctx.etiquettes && (Array.isArray(corps.roles) || corps.when)) {
    const { etiquettes, conditions } = ctx.etiquettes(corps, ctx.ecran.module);
    if (corps.when) {
      const ref = corps.when.includes(':') ? corps.when : `${ctx.ecran.module}:${corps.when}`;
      if (!ctx.conditions[ref]) {
        ctx.masques.condition += 1;
        ctx.legende.push(...conditions.filter((c) => c.sorte === 'when').map((c) => ({ ...c, masque: true })));
        return null;
      }
    }
    ctx.legende.push(...conditions);
    const rendu = traduireNoeud({ [nom]: { ...corps, roles: undefined, when: undefined } }, ctx);
    return rendu ? etiqueter(nom, rendu, etiquettes) : null;
  }

  if (Array.isArray(corps.roles)) {
    const roles = corps.roles.map((r) => libelleDeRoleModule(ctx.modele, r.includes(':') ? r : `${ctx.ecran.module}:${r}`));
    ctx.notes.ajouter(`${nomLisible(nom, corps)} réservé`, `visible pour : ${roles.join(', ')}`);
  }
  if (corps.when) {
    const ref = corps.when.includes(':') ? corps.when : `${ctx.ecran.module}:${corps.when}`;
    const vrai = Boolean(ctx.conditions[ref]);
    const regle = ctx.modele.rules?.[ref];
    const detail = `affiché seulement si « ${libelleDeRegle(ctx.modele, ref)} »${regle?.message ? ` (${regle.message})` : ''} — ici : ${vrai ? 'vraie, affiché' : 'fausse, masqué'}`;
    if (!vrai) {
      ctx.notes.ajouter(nomLisible(nom, corps), detail);
      return null;
    }
    const nm = ctx.notes.marquer(nomLisible(nom, corps), detail);
    const rendu = traduireNoeud({ [nom]: { ...corps, when: undefined } }, ctx);
    return rendu ? { marker: { n: nm, content: [rendu] } } : null;
  }

  if (nom === 'breadcrumb') {
    const items = Array.isArray(corps.items) ? corps.items.join(' › ') : String(corps.items ?? '').split('|').join(' › ');
    ctx.notes.ajouter('Fil d\'Ariane de l\'écran', `« ${items.replace(/@[^ ›]*/g, '')} » : remplacé par celui de la navigation des maquettes, en haut de la page`);
    return null;
  }
  if (nom === 'toast' && corps.floating) {
    // Notification flottante : dessinée à sa place dans la page, pour ne pas masquer la barre du haut.
    const nm = ctx.notes.marquer(`Notification passagère${corps.title ? ` « ${String(corps.title).replace(/<[^>]*>/g, '')} »` : ''}`, 'affichée un instant en haut à droite après l\'action ; dessinée ici dans la page');
    return { marker: { n: nm, content: [generique('toast', { ...corps, floating: undefined }, ctx)] } };
  }
  if (nom === 'stepper' && ctx.enr) return etapesDuWorkflow(corps, ctx);
  if (nom === 'card' && ctx.ecran.template === 'masterDetail' && !ctx.enr && contientChamp(corps)) return carteSansSelection(corps, ctx);
  if (nom === 'field') return champ(corps, ctx);
  if (['table', 'kpi', 'chart'].includes(nom) && estAgrege(corps)) return agregat(nom, corps, ctx);
  if (nom === 'calendar' && corps.from) return calendrier(corps, ctx);
  if (nom === 'wizard') return assistant(corps, ctx);
  if ((nom === 'table' || nom === 'list') && corps.bind) return tableau(nom, corps, ctx);
  if (nom === 'kpi' && corps.entity && corps.value === undefined) return indicateur(corps, ctx);
  if (nom === 'button' && (corps.transition || corps.operation || corps.screen)) return bouton(corps, ctx);
  if (corps.bind) return composantLie(nom, corps, ctx);
  if (nom === 'heading') return generique(nom, corps, { ...ctx, dansEntete: true });
  if (nom === 'modal') return generique(nom, corps, { ...ctx, dansModale: true });

  const tag = nom.includes('-') ? nom : `wf-${nom}`;
  if (!ctx.registre.composants[tag]) {
    ctx.avertir(`écran ${ctx.ecran.id} : composant <${tag}> sans équivalent dans wf, remplacé par une zone réservée`);
    return { placeholder: { kind: 'text', lines: 2, label: `Composant ${tag} (propre au projet)` } };
  }
  return generique(nom, corps, ctx);
}

/** Le contenu d'un composant contient-il un champ (field) ? */
function contientChamp(corps) {
  let trouve = false;
  parcourir([...[].concat(corps.content ?? [])], (n) => { if (n === 'field') trouve = true; });
  return trouve;
}

/** Panneau de détail d'un maître-détail sans ligne à sélectionner : état vide plutôt que des champs vides. */
function carteSansSelection(corps, ctx) {
  const e = ctx.meta.entities[ctx.ecran.entity];
  const pluriel = e?.label?.plural ?? e?.name ?? 'enregistrements';
  ctx.notes.ajouter(nomLisible('card', corps), `détail de la ligne choisie dans le tableau ; le jeu d'essai n'a rien à y montrer pour ce persona (${pluriel} : aucune ligne)`);
  return generique('card', { ...corps, slots: undefined, content: [{ empty: { icon: 'inbox', title: 'Aucune sélection', content: 'Le détail de la ligne choisie s\'affiche ici.' } }] }, ctx);
}

/**
 * wf-stepper dont les étapes sont les libellés des états du workflow de l'entité : l'étape en cours devient
 * l'état de l'enregistrement affiché (l'écran donne une valeur fixe).
 */
function etapesDuWorkflow(corps, ctx) {
  const etapes = Array.isArray(corps.steps) ? corps.steps.map(String) : String(corps.steps ?? '').split('|');
  const wf = ctx.meta.workflows.find((w) => w.entity === ctx.ecran.entity);
  const membre = wf ? ctx.meta.entities[ctx.ecran.entity]?.members?.[wf.stateField] : null;
  if (!membre) return generique('stepper', corps, ctx);
  const code = ctx.enr[wf.stateField] ?? (ctx.enr._nouveau ? wf.initial : null);
  const libelles = (ctx.meta.enums[membre.enum]?.values ?? []).map((v) => v.label ?? v.code);
  if (!etapes.length || !etapes.every((x) => libelles.includes(x)) || !code) return generique('stepper', corps, ctx);
  const libelle = texte(ctx, code, membre);
  const rang = etapes.indexOf(libelle);
  if (rang < 0) {
    ctx.notes.ajouter('Étapes', `l'état « ${libelle} » de l'enregistrement ne figure pas parmi les étapes affichées`);
    return generique('stepper', corps, ctx);
  }
  ctx.notes.ajouter('Étapes', `étape en cours d'après l'état de l'enregistrement (« ${libelle} »)`);
  return generique('stepper', { ...corps, current: rang + 1 }, ctx);
}

function nomLisible(nom, corps) {
  const texte = typeof corps.content === 'string' ? corps.content : corps.label ?? corps.title;
  const noms = { button: 'Bouton', alert: 'Alerte', card: 'Carte', table: 'Tableau', field: 'Champ', tab: 'Onglet', kpi: 'Indicateur', chart: 'Graphique', note: 'Note', calendar: 'Calendrier', wizard: 'Assistant', step: 'Étape' };
  return `${noms[nom] ?? nom}${texte ? ` « ${String(texte).replace(/<[^>]*>/g, '')} »` : ''}`;
}

/** Composant wf ordinaire : attributs connus de wf recopiés, contenu et slots traduits. */
function generique(nom, corps, ctx, ajouts = {}) {
  const tag = nom.includes('-') ? nom : `wf-${nom}`;
  const def = ctx.registre.composants[tag];
  const connus = new Set([...(def?.attributs ?? []), ...ctx.registre.attributsGlobaux]);
  const sortie = {};
  for (const [k, v] of Object.entries(corps)) {
    if (k === 'content' || k === 'slots' || AJOUTS_PLATEFORME.includes(k) || v === undefined) continue;
    if (k === 'open' && (nom === 'table' || nom === 'list')) continue; // mode d'ouverture proposé, sans rendu propre
    if (def && !connus.has(k) && !/^(data|aria)-/.test(k)) {
      ctx.avertir(`écran ${ctx.ecran.id} : attribut « ${k} » inconnu de <${tag}>, ignoré`);
      continue;
    }
    sortie[k] = v;
  }
  Object.assign(sortie, ajouts);
  if (nom === 'modal' && ctx.modales.parCorps.has(corps)) sortie.id = ctx.modales.parCorps.get(corps);
  if (corps.slots) {
    const slots = {};
    for (const [s, c] of Object.entries(corps.slots)) {
      const t = traduire(c, ctx);
      if (!Array.isArray(t) || t.length) slots[s] = t;
    }
    if (Object.keys(slots).length) sortie.slots = slots;
  }
  if (corps.content !== undefined) sortie.content = traduire(corps.content, ctx);
  return { [nom]: sortie };
}

// ---- Données -------------------------------------------------------------------------------------

/** Entité servie au persona (référence qualifiée), ou null. */
function entite(ctx, ref) {
  if (!ref) return null;
  const q = ref.includes(':') ? ref : `${ctx.ecran.module}:${ref}`;
  return ctx.meta.entities[q] ? { ref: q, ...ctx.meta.entities[q] } : null;
}

/** Membres traversés par un chemin, tant que le persona peut les lire. */
function membresDuChemin(ctx, refEntite, chemin) {
  const membres = [];
  let e = ctx.meta.entities[refEntite];
  for (const seg of chemin.split('.')) {
    const m = e?.members?.[seg];
    if (!m) return null;
    membres.push(m);
    e = m.kind === 'relation' ? ctx.meta.entities[m.target] : null;
  }
  return membres;
}

/** Valeur d'un chemin dans un enregistrement (les valeurs des chemins demandés par fields sont dans l'objet lié). */
export function valeurDuChemin(ctx, enr, chemin, membres) {
  const segs = chemin.split('.');
  let v = enr?.[segs[0]];
  for (let i = 1; i < segs.length; i += 1) {
    if (!estObjet(v)) return null;
    if (v[segs[i]] !== undefined) { v = v[segs[i]]; continue; }
    // Valeur absente de l'objet lié : on lit l'enregistrement lié, si le persona le peut ; sinon le champ reste
    // vide (jamais le libellé d'affichage de l'enregistrement lié, qui n'est pas la valeur du champ).
    const cible = membres?.[i - 1]?.target;
    const lu = cible && v.id ? ctx.source.lire(cible, v.id) : null;
    v = lu ? lu[segs[i]] : null;
  }
  return v ?? null;
}

/**
 * Libellés des colonnes d'un tableau. Une colonne de chemin dit l'objet lié seul quand elle en montre l'affichage
 * (salle.nom, nom affichant la salle : « Salle »), sinon le chemin entier, comme un champ (agent.matricule :
 * « Agent › Matricule ») : jamais « Agent » au-dessus d'un matricule.
 */
export function libellesColonnes(ctx, colonnes) {
  return colonnes.map((c) => {
    const m = c.membres;
    if (m.length < 2) return m[0].label ?? m[0].name;
    const affichage = ctx.meta.entities?.[m.at(-2).target]?.display;
    return affichage === m.at(-1).name ? (m[0].label ?? m[0].name) : m.map((x) => x.label ?? x.name).join(' › ');
  });
}

/** Texte formaté d'une valeur. */
const texte = (ctx, v, membre) => ctx.format.valeur(v, membre);

/** Variante de pastille pour un état du workflow. */
function varianteEtat(ctx, refEntite, code, enApprobation) {
  if (enApprobation) return 'warning';
  const wf = ctx.meta.workflows.find((w) => w.entity === refEntite);
  if (!wf) return 'neutral';
  if (code === wf.initial) return 'neutral';
  if (wf.final?.includes(code)) return 'neutral';
  return 'info';
}

/** Cellule HTML d'une valeur de tableau (état du workflow en pastille). */
function celluleDe(ctx, refEntite, enr, chemin, membres, { insecable = false } = {}) {
  const v = valeurDuChemin(ctx, enr, chemin, membres);
  const m = membres.at(-1);
  if (membres.length === 1 && m.state && v) {
    return `<wf-badge variant="${varianteEtat(ctx, refEntite, v, Boolean(enr._approval))}">${cellule(texte(ctx, v, m))}</wf-badge>`;
  }
  const t = texte(ctx, v, m);
  // Codes (« 2027-LOG-MOB »), dates et instants : pas de coupure de ligne au milieu dans une colonne étroite.
  if (insecable && t && t.length <= 30 && (!/\s/.test(t) || ['date', 'datetime', 'time'].includes(m.type))) {
    return `<span style="white-space: nowrap">${cellule(t)}</span>`;
  }
  return cellule(t);
}

/** Options d'une liste de choix (énumération ou enregistrements cibles), la valeur courante en premier marquée « * ». */
function optionsDe(ctx, membre, valeur, { lectureSeule = false } = {}) {
  if (membre.kind === 'attribute' && membre.type === 'enum') {
    const valeurs = ctx.meta.enums[membre.enum]?.values ?? [];
    const liste = lectureSeule ? valeurs.filter((x) => x.code === valeur) : valeurs;
    return liste.map((x) => `${x.code === valeur ? '*' : ''}${elementDeListe(x.label ?? x.code)}`);
  }
  const courant = estObjet(valeur) ? valeur : null;
  const options = [];
  if (!lectureSeule && ctx.meta.entities[membre.target]) {
    const page = ctx.source.lister(membre.target, { size: 30 });
    for (const x of page?.items ?? []) options.push({ id: x.id, label: x._display ?? x.id });
  }
  if (courant && !options.some((o) => o.id === courant.id)) options.unshift({ id: courant.id, label: courant._display ?? courant.id });
  return options.map((o) => `${courant && o.id === courant.id ? '*' : ''}${elementDeListe(o.label)}`);
}

// ---- Champs -----------------------------------------------------------------------------------------

/** Le persona peut-il modifier l'enregistrement affiché ? */
function modifiable(ctx) {
  const { enr } = ctx;
  if (!enr) return false;
  const e = ctx.meta.entities[ctx.ecran.entity];
  return enr._nouveau ? Boolean(e?.create) : Boolean(enr._allowed?.update);
}

function champ(corps, ctx) {
  const chemin = corps.bind;
  const refEntite = ctx.ecran.entity;
  const membres = refEntite ? membresDuChemin(ctx, refEntite, chemin) : null;
  if (!membres) {
    ctx.notes.ajouter(`Champ « ${chemin} »`, 'non lisible pour ce persona : absent de son écran');
    return null;
  }
  const m = membres[0];
  const final = membres.at(-1);
  const valeur = ctx.enr ? valeurDuChemin(ctx, ctx.enr, chemin, membres) : null;
  const lectureSeule = membres.length > 1 || m.access !== 'write' || !modifiable(ctx);
  const label = corps.label ?? (membres.length > 1 ? `${m.label} › ${final.label}` : m.label);
  const commun = {
    label,
    required: m.required && membres.length === 1 ? true : undefined,
    hint: corps.hint ?? m.help ?? m.description,
  };
  // Champ non modifiable : readonly (valeur lisible, cadre en tirets) sur wf-input et wf-select ; disabled sur wf-switch.
  const desactive = lectureSeule ? true : undefined;

  if (final.state && membres.length === 1) {
    const libelle = texte(ctx, valeur, final);
    if (ctx.dansEntete) return libelle ? { badge: { variant: varianteEtat(ctx, refEntite, valeur, Boolean(ctx.enr?._approval)), content: cellule(libelle) } } : null;
    return { select: { ...commun, readonly: true, options: optionsDe(ctx, final, valeur, { lectureSeule: true }) } };
  }
  if (final.kind === 'relation') {
    if (final.composition || final.relation === 'oneToMany') return lignesLiees(ctx, final, { label });
    if (final.relation === 'manyToMany') {
      return { input: { ...commun, readonly: desactive, value: texte(ctx, valeur, final), placeholder: lectureSeule ? undefined : 'Choisir…' } };
    }
    return { select: { ...commun, readonly: desactive, placeholder: lectureSeule ? undefined : 'Choisir…', options: optionsDe(ctx, final, valeur, { lectureSeule }) } };
  }
  const brut = texte(ctx, valeur, final);
  switch (final.type) {
    case 'boolean': return { switch: { label, checked: valeur ? true : undefined, disabled: desactive } };
    case 'enum': return { select: { ...commun, readonly: desactive, placeholder: lectureSeule ? undefined : 'Choisir…', options: optionsDe(ctx, final, valeur, { lectureSeule }) } };
    case 'image':
      return { placeholder: { kind: 'image', height: 120, label: `${label} : ${brut || 'aucune image'}` } };
    case 'file':
      return { input: { ...commun, readonly: desactive, value: brut, placeholder: 'Aucun fichier', hint: commun.hint ?? indicationFichier(final) } };
    default: break;
  }
  const types = { integer: 'number', decimal: 'number', email: 'email', phone: 'tel', url: 'url' };
  const indications = { date: 'jj/mm/aaaa', datetime: 'jj/mm/aaaa hh:mm', time: 'hh:mm' };
  const valeurAffichee = ['integer', 'decimal'].includes(final.type) && typeof valeur === 'number' ? String(valeur) : brut;
  const multiligne = final.multiline || corps.rows;
  return {
    input: {
      ...commun,
      type: types[final.type],
      rows: multiligne ? Number(corps.rows ?? 3) : undefined,
      placeholder: corps.placeholder ?? indications[final.type],
      value: valeurAffichee || undefined,
      readonly: desactive,
    },
  };
}

function indicationFichier(m) {
  const parts = [];
  if (m.accept) parts.push(m.accept.map((t) => t.split('/').pop().toUpperCase()).join(', '));
  if (m.maxSize) parts.push(`${m.maxSize} au plus`);
  return parts.length ? parts.join(' — ') : undefined;
}

/** Composant wf quelconque relié à un attribut (input, radio, avatar, badge…) : sa valeur vient de l'enregistrement. */
function composantLie(nom, corps, ctx) {
  const chemin = Array.isArray(corps.bind) ? corps.bind[0] : corps.bind;
  const membres = ctx.ecran.entity ? membresDuChemin(ctx, ctx.ecran.entity, chemin) : null;
  if (!membres) {
    ctx.notes.ajouter(`${nomLisible(nom, corps)} (${chemin})`, 'non lisible pour ce persona : absent de son écran');
    return null;
  }
  const m = membres.at(-1);
  const valeur = ctx.enr ? valeurDuChemin(ctx, ctx.enr, chemin, membres) : null;
  const lectureSeule = membres.length > 1 || membres[0].access !== 'write' || !modifiable(ctx);
  const t = texte(ctx, valeur, m);
  const ajouts = {};
  const def = ctx.registre.composants[`wf-${nom}`]?.attributs ?? [];
  if (def.includes('label') && corps.label === undefined) ajouts.label = membres[0].label;
  if (['radio', 'select'].includes(nom)) ajouts.options = optionsDe(ctx, m, valeur, { lectureSeule: false });
  else if (nom === 'segmented') ajouts.items = optionsDe(ctx, m, valeur, { lectureSeule: false });
  else if (['checkbox', 'switch'].includes(nom)) ajouts.checked = valeur ? true : undefined;
  else if (nom === 'avatar') ajouts.name = t || undefined;
  else if (def.includes('value')) ajouts.value = (['integer', 'decimal'].includes(m.type) && typeof valeur === 'number') ? String(valeur) : t || undefined;
  else return generique(nom, { ...corps, content: cellule(t) }, ctx);
  if (lectureSeule) {
    if (def.includes('readonly')) ajouts.readonly = true;
    else if (def.includes('disabled')) ajouts.disabled = true;
  }
  if (def.includes('required') && membres[0].required) ajouts.required = true;
  return generique(nom, corps, ctx, ajouts);
}

// ---- Tableaux et listes -----------------------------------------------------------------------------

/** Lignes d'une relation de l'enregistrement (composition ou oneToMany) en tableau. */
function lignesLiees(ctx, membre, { label }) {
  const cible = ctx.meta.entities[membre.target];
  if (!cible) return null;
  const colonnes = Object.entries(cible.members).filter(([, x]) => x.kind === 'attribute' || (x.kind === 'relation' && ['manyToOne', 'oneToOne'].includes(x.relation))).slice(0, 6);
  const corps = { bind: colonnes.map(([n]) => n), relation: membre.name, empty: `Aucun élément (${label})` };
  return { card: { title: label, content: [tableau('table', corps, ctx)].filter(Boolean) } };
}

function tableau(nom, corps, ctx) {
  const parent = ctx.ecran.entity ? ctx.meta.entities[ctx.ecran.entity] : null;
  let refEntite;
  let relation = null;
  if (corps.relation) {
    relation = parent?.members?.[corps.relation];
    if (!relation) {
      ctx.notes.ajouter(`Tableau « ${corps.relation} »`, 'relation non lisible pour ce persona : tableau absent');
      return null;
    }
    refEntite = relation.target;
  } else refEntite = entite(ctx, corps.entity ?? ctx.ecran.entity)?.ref;
  const e = refEntite ? ctx.meta.entities[refEntite] : null;
  if (!e) {
    ctx.notes.ajouter(nomLisible(nom, corps), `entité ${corps.entity ?? ''} non lisible pour ce persona : composant absent`);
    return null;
  }
  const chemins = (Array.isArray(corps.bind) ? corps.bind : [corps.bind]);
  const colonnes = chemins.map((c) => ({ chemin: c, membres: membresDuChemin(ctx, refEntite, c) })).filter((c) => c.membres);
  const masquees = chemins.filter((c) => !colonnes.some((x) => x.chemin === c));

  // Lignes : celles que le persona voit, avec le filtre et le tri du tableau.
  let lignes = [];
  let total = 0;
  const champs = colonnes.map((c) => c.chemin).join(',');
  if (relation) {
    if (!ctx.enr || ctx.enr._nouveau) lignes = [];
    else if (Array.isArray(ctx.enr[relation.name])) lignes = ctx.enr[relation.name];
    else {
      const page = ctx.source.lies(ctx.ecran.entity, ctx.enr.id, relation.name, { size: TAILLE_LISTE, sort: corps.sort?.join(','), fields: champs });
      lignes = page?.items ?? [];
      total = page?.total ?? lignes.length;
    }
    total = total || lignes.length;
  } else {
    const parametres = { size: TAILLE_LISTE, fields: champs };
    // Une liste à vues s'ouvre sur la première : son filtre s'ajoute, son tri remplace celui du composant.
    const vue = corps.views?.[0];
    const regles = [];
    if (!corps.entity || refEntite === ctx.ecran.entity) parametres.screen = `${ctx.ecran.module}:${ctx.ecran.id}`;
    else {
      if (corps.filter) regles.push(corps.filter);
      if (corps.sort) parametres.sort = corps.sort.join(',');
    }
    if (vue?.filter) regles.push(vue.filter);
    if (vue?.sort) parametres.sort = vue.sort.join(',');
    const appels = regles.map((r) => ({ rule: r.includes(':') ? r : `${ctx.ecran.module}:${r}` }));
    if (appels.length) parametres.filter = JSON.stringify(appels.length > 1 ? { and: appels } : appels[0]);
    const page = ctx.source.lister(refEntite, parametres);
    lignes = page?.items ?? [];
    total = page?.total ?? 0;
  }

  // Annotation : d'où viennent les lignes.
  const detail = [];
  if (corps.filter) detail.push(`filtre « ${libelleDeRegle(ctx.modele, corps.filter.includes(':') ? corps.filter : `${ctx.ecran.module}:${corps.filter}`)} »`);
  if (corps.views) detail.push(`vues en onglets : ${corps.views.map((v) => `« ${v.label} »`).join(', ')} (la première est montrée)`);
  const portee = porteeDuPersona(ctx, refEntite);
  if (portee.length) detail.push(`périmètre du persona : ${portee.join(' ; ')}`);
  if (corps.sort) detail.push(`tri : ${corps.sort.map((s) => (s.startsWith('-') ? `${libelle(ctx, refEntite, s.slice(1))} décroissant` : libelle(ctx, refEntite, s))).join(', ')}`);
  if (corps.search) detail.push(`recherche dans : ${corps.search.map((s) => libelle(ctx, refEntite, s)).join(', ')}`);
  if (masquees.length) detail.push(`colonnes non lisibles par ce persona : ${masquees.join(', ')}`);
  detail.push(`${total} enregistrement${total > 1 ? 's' : ''} dans le jeu d'essai`);
  if (total > lignes.length) detail.push(`${lignes.length} premiers affichés`);
  if (ctx.suivi) ctx.suivi.lignes = lignes.length;
  const titreNote = `${nom === 'list' ? 'Liste' : 'Tableau'} — ${e.label?.plural ?? e.name}`;

  // Lien de chaque ligne : écran cible (attribut screen), ou sélection dans un maître-détail.
  const cibleEcran = corps.screen ? (corps.screen.includes(':') ? corps.screen : `${ctx.ecran.module}:${corps.screen}`) : null;
  const lienDe = (ligne) => {
    if (!ligne.id || relation?.composition) return null;
    if (cibleEcran) return ctx.liens.enregistrement(cibleEcran, refEntite, ligne.id);
    if (ctx.ecran.template === 'masterDetail' && refEntite === ctx.ecran.entity && !relation) return ctx.liens.selection(ligne.id);
    return null;
  };

  const sortie = [];
  // Vues de la liste : des onglets, figés sur la première.
  if (corps.views) sortie.push({ tabs: { items: corps.views.map((v, i) => `${i === 0 ? '*' : ''}${elementDeListe(v.label)}`), label: 'Vues de la liste' } });
  const barre = barreDeRecherche(ctx, refEntite, corps);
  if (barre) sortie.push(barre);

  if (nom === 'list') {
    if (!lignes.length) {
      if (!ctx.videFourni) sortie.push({ empty: { icon: corps.icon, title: corps.empty ?? 'Aucun élément' } });
    } else {
      const libelles = libellesColonnes(ctx, colonnes);
      const lignesListe = lignes.map((l) => {
        // Valeurs secondaires précédées de leur libellé (« Évaluation interne : 5 » plutôt que « 5 »).
        const cellules = colonnes.slice(0, 3).map((c, i) => {
          const h = celluleDe(ctx, refEntite, l, c.chemin, c.membres);
          return i === 0 || !h || h.startsWith('<wf-badge') ? h : `${cellule(libelles[i])} : ${h}`;
        });
        const lien = lienDe(l);
        if (lien) cellules[0] = `${cellules[0] || cellule(l._display)}@${lien}`;
        return cellules.join(' | ');
      });
      sortie.push(generique('list', { ...corps, content: lignesListe }, ctx));
    }
  } else {
    const rangs = lignes.map((l) => {
      const cellules = colonnes.map((c) => celluleDe(ctx, refEntite, l, c.chemin, c.membres, { insecable: true }));
      const lien = lienDe(l);
      const choisi = ctx.selection && l.id === ctx.selection;
      // Lien de rangée de wf (link="1") : la première cellule « Libellé@lien » rend la rangée entière cliquable ;
      // * en tête de ligne = rangée sélectionnée (maître-détail).
      if (lien && cellules.length) cellules[0] = `${cellules[0] || cellule(l._display)}@${lien}`;
      if (choisi && cellules.length) cellules[0] = `*${cellules[0]}`;
      return cellules;
    });
    const attrs = {
      columns: libellesColonnes(ctx, colonnes).map((l) => elementDeListe(l)),
      link: rangs.some((r) => r.length && arobaseDeLien(r[0]) > 0) ? '1' : undefined,
      empty: rangs.length ? undefined : corps.empty ?? 'Aucun élément',
      // Pagination de wf (« 1–n sur total », boutons de pages) seulement s'il y a plus d'une page.
      total: corps.paged && total > rangs.length ? String(total) : undefined,
      paged: corps.paged && total > rangs.length ? true : undefined,
    };
    // Le contenu d'un wf-table : une ligne de texte par rangée (listes de cellules HTML).
    const t = generique('table', { ...corps, content: undefined, paged: undefined }, ctx, attrs);
    if (rangs.length) t.table.content = rangs;
    sortie.push(t);
  }
  if (!sortie.length) {
    ctx.notes.ajouter(titreNote, detail.join(' ; '));
    return null;
  }
  return { marker: { n: ctx.notes.marquer(titreNote, detail.join(' ; ')), content: sortie } };
}

function libelle(ctx, refEntite, chemin) {
  const membres = membresDuChemin(ctx, refEntite, chemin);
  return membres ? membres.map((m) => m.label).join(' › ') : chemin;
}

/**
 * Filtres de données des rôles du persona sur une entité (droits sur les données). Le persona voit l'union
 * de ce que voient ses rôles : un rôle sans filtre lui donne tout, et rien n'est alors à signaler.
 */
function porteeDuPersona(ctx, refEntite) {
  const sortie = [];
  for (const r of ctx.rolesModule ?? []) {
    const droits = ctx.modele.moduleRoles?.[r]?.entities?.[refEntite];
    if (!droits) continue;
    if (!droits.filter) return [];
    const f = droits.filter;
    let quoi;
    if (f.rule === 'currentUser' && f.with?.field) quoi = `ceux dont « ${libelle(ctx, refEntite, f.with.field)} » est l'utilisateur connecté`;
    else if (f.rule) quoi = `règle « ${libelleDeRegle(ctx.modele, f.rule)} »`;
    else if (f.expr) quoi = lireExpression(f.expr, { modele: ctx.modele, entite: refEntite });
    else quoi = f.description ?? 'filtre propre au rôle';
    if (f.toImplement) quoi = `${f.description ?? quoi} (partie à implémenter)`;
    else if (f.description && !quoi.includes(f.description)) quoi = `${f.description} (${quoi})`;
    sortie.push(`${ctx.modele.moduleRoles[r].label ?? r.split(':').pop()} : ${quoi}`);
  }
  return sortie.length > 1 ? [`union de — ${sortie.join(' ; ')}`] : sortie;
}

/** Zone de recherche et filtres proposés au-dessus d'un tableau (attributs search et filters). */
function barreDeRecherche(ctx, refEntite, corps) {
  const contenu = [];
  if (corps.search) {
    const libelles = corps.search.map((s) => libelle(ctx, refEntite, s));
    const indication = `Rechercher (${libelles.join(', ')})`;
    contenu.push({ input: { type: 'search', placeholder: indication.length <= 26 ? indication : 'Rechercher…' } });
  }
  for (const f of corps.filters ?? []) {
    const membres = membresDuChemin(ctx, refEntite, f);
    if (!membres) continue;
    const m = membres.at(-1);
    let options;
    if (m.kind === 'attribute' && m.type === 'boolean') options = ['Oui', 'Non'];
    else if (m.kind === 'attribute' && m.type === 'enum') options = optionsDe(ctx, m, null);
    else if (m.kind === 'relation') options = optionsDe(ctx, m, null);
    else continue;
    contenu.push({ select: { label: m.label, placeholder: 'Tous', options } });
  }
  return contenu.length ? { row: { content: contenu } } : null;
}

/** Indicateur chiffré : nombre d'enregistrements que le persona voit avec le filtre de l'indicateur. */
function indicateur(corps, ctx) {
  const e = entite(ctx, corps.entity);
  if (!e) {
    ctx.notes.ajouter(nomLisible('kpi', corps), 'entité non lisible pour ce persona : indicateur absent');
    return null;
  }
  const parametres = { size: 1 };
  const regle = corps.filter ? (corps.filter.includes(':') ? corps.filter : `${ctx.ecran.module}:${corps.filter}`) : null;
  if (regle) parametres.filter = JSON.stringify({ rule: regle });
  const page = ctx.source.lister(e.ref, parametres);
  const valeur = page ? ctx.format.nombre(page.total) : '—';
  ctx.notes.cumuler('Indicateurs (nombre d\'enregistrements que voit le persona)', `${corps.label ?? ''} : ${e.label?.plural ?? e.name}${regle ? `, filtre « ${libelleDeRegle(ctx.modele, regle)} »` : ''}`);
  return generique('kpi', corps, ctx, { value: valeur });
}

/**
 * Composant agrégé (group, measure : tableau, indicateur, graphique) rempli par GET …/aggregate au nom du
 * persona, comme le client web. Les groupes vides s'affichent « (vide) ».
 */
function agregat(nom, corps, ctx) {
  const e = entite(ctx, corps.entity ?? ctx.ecran.entity);
  const titre = nomLisible(nom, corps);
  if (!e) {
    ctx.notes.ajouter(titre, 'entité non lisible pour ce persona : composant absent');
    return null;
  }
  const regle = corps.filter ? (corps.filter.includes(':') ? corps.filter : `${ctx.ecran.module}:${corps.filter}`) : null;
  const joindre = (v) => (v === undefined ? undefined : listeDe(v).join(','));
  const parametres = { source: corps.source, group: joindre(corps.group), measure: joindre(corps.measure), sort: joindre(corps.sort), limit: corps.limit };
  if (regle) parametres.filter = JSON.stringify({ rule: regle });
  const reponse = ctx.source.agreger(e.ref, parametres);
  const rangees = reponse?.rows ?? [];
  const colonnes = reponse?.columns ?? [];
  const groupes = colonnes.filter((c) => c.kind === 'group');
  const mesures = colonnes.filter((c) => c.kind === 'measure');
  const valeurDe = (c, v) => {
    if (v === null || v === undefined) return c.kind === 'group' ? '(vide)' : '—';
    if (c.granularity === 'day') return ctx.format.date(v);
    if (c.granularity === 'month') return `${String(v).slice(5, 7)}/${String(v).slice(0, 4)}`;
    if (c.granularity) return String(v);
    if (c.unit === 'hours') return dureeEnClair(v);
    if (c.type === 'relation') return ctx.format.valeur(v, { kind: 'relation' });
    return ctx.format.valeur(v, { kind: 'attribute', type: c.type, enum: c.enum, currency: c.currency });
  };

  // Annotation : ce que calcule le composant.
  const detail = [];
  if (groupes.length) detail.push(`regroupé par ${groupes.map((c) => c.label).join(', puis ')}`);
  detail.push(`${mesures.length > 1 ? 'mesures' : 'mesure'} : ${mesures.map((c) => c.label).join(', ')}`);
  if (regle) detail.push(`filtre « ${libelleDeRegle(ctx.modele, regle)} »`);
  const portee = porteeDuPersona(ctx, e.ref);
  if (portee.length) detail.push(`périmètre du persona : ${portee.join(' ; ')}`);
  if (corps.sort) {
    const lib = (cle) => colonnes.find((c) => c.key === cle)?.label ?? cle;
    detail.push(`tri : ${corps.sort.map((t) => { const { cle, sens } = analyserTri(t); return sens < 0 ? `${lib(cle)} décroissant` : lib(cle); }).join(', ')}`);
  }
  if (groupes.length) detail.push(`${reponse?.total ?? 0} groupe${(reponse?.total ?? 0) > 1 ? 's' : ''} dans le jeu d'essai${reponse?.truncated ? `, ${rangees.length} premiers affichés` : ''}`);

  if (nom === 'kpi') {
    const c = mesures[0];
    const valeur = c && rangees[0] ? valeurDe(c, rangees[0][c.key]) : '—';
    ctx.notes.cumuler('Indicateurs (calculés sur les enregistrements que voit le persona)', `${corps.label ?? ''} : ${c?.label ?? ''} des ${e.label?.plural ?? e.name}${regle ? `, filtre « ${libelleDeRegle(ctx.modele, regle)} »` : ''}`);
    return generique('kpi', corps, ctx, { value: valeur });
  }
  const titreNote = `${nom === 'chart' ? 'Graphique' : 'Tableau'} agrégé — ${e.label?.plural ?? e.name}`;
  let noeud;
  if (nom === 'table') {
    const entetes = Array.isArray(corps.columns) && corps.columns.length === colonnes.length ? corps.columns : colonnes.map((c) => c.label);
    const rangs = rangees.map((r) => colonnes.map((c) => cellule(valeurDe(c, r[c.key]))));
    noeud = generique('table', { ...corps, content: undefined, columns: undefined }, ctx, {
      columns: entetes.map(elementDeListe),
      empty: rangs.length ? undefined : corps.empty ?? 'Aucun élément',
    });
    if (rangs.length) noeud.table.content = rangs;
  } else {
    const m = mesures[0];
    const nombre = (v) => (typeof v === 'number' ? v : Number(v) || 0);
    let contenu;
    let series;
    if (groupes.length < 2) {
      contenu = rangees.map((r) => [cellule(valeurDe(groupes[0], r[groupes[0].key])), nombre(r[m.key])]);
    } else {
      // Deux regroupements : une catégorie par valeur du premier, une série par valeur du second.
      const [g1, g2] = groupes;
      const cles = new Map();
      const noms = new Map();
      for (const r of rangees) {
        const a = valeurDe(g1, r[g1.key]);
        const b = valeurDe(g2, r[g2.key]);
        if (!cles.has(a)) cles.set(a, new Map());
        if (!noms.has(b)) noms.set(b, true);
        cles.get(a).set(b, nombre(r[m.key]));
      }
      series = [...noms.keys()];
      contenu = [...cles.entries()].map(([a, vals]) => [cellule(a), ...series.map((b) => vals.get(b) ?? 0)]);
    }
    noeud = generique('chart', { ...corps, content: undefined }, ctx, {
      series: series ? series.map(elementDeListe) : corps.series,
      empty: contenu.length ? undefined : corps.empty ?? 'Aucune donnée',
    });
    if (contenu.length) noeud.chart.content = contenu;
  }
  const sortie = [];
  const barre = barreDeRecherche(ctx, e.ref, corps);
  if (barre) sortie.push(barre);
  sortie.push(noeud);
  return { marker: { n: ctx.notes.marquer(titreNote, detail.join(' ; ')), content: sortie } };
}

// ---- Calendrier et assistant ------------------------------------------------------------------------

/** Instant servi → « AAAA-MM-JJTHH:MM » en heure locale de l'application (contenu de wf-calendar). */
function heureLocale(ctx, v) {
  const t = Date.parse(v);
  if (Number.isNaN(t)) return String(v);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: ctx.format.fuseau, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/**
 * Calendrier (from, to, lane, color) rempli comme le client web : la liste filtrée de l'entité sur la période
 * affichée autour du jour de l'horloge du jeu d'essai (src/calendrier.js, docs/contrat-api.md, « Calendrier »),
 * une ligne par valeur de lane présente, une couleur par valeur de l'énumération color.
 */
function calendrier(corps, ctx) {
  const e = entite(ctx, corps.entity ?? ctx.ecran.entity);
  const titre = nomLisible('calendar', corps);
  if (!e) {
    ctx.notes.ajouter(titre, 'entité non lisible pour ce persona : calendrier absent');
    return null;
  }
  const regle = corps.filter ? (corps.filter.includes(':') ? corps.filter : `${ctx.ecran.module}:${corps.filter}`) : null;
  const vue = corps.view ?? 'month';
  const jour = ctx.source.aujourdhui?.() ?? null;
  const periode = jour ? fenetre(vue, jour) : null;
  const membres = e.members ?? {};
  let items = [];
  let total = 0;
  if (periode) {
    const r = requeteCalendrier({ ...corps, filter: regle ?? undefined }, membres, periode);
    const page = ctx.source.lister(e.ref, { size: r.size, sort: r.sort, fields: r.fields.join(','), filter: JSON.stringify(r.filter) });
    items = page?.items ?? [];
    total = page?.total ?? items.length;
  }
  const mDebut = membres[corps.from];
  const date = mDebut?.type === 'date';
  const borne = (v) => (v === null || v === undefined || v === '' ? '' : date ? String(v).slice(0, 10) : heureLocale(ctx, v));
  const textes = corps.bind === undefined ? [] : [].concat(corps.bind);
  const membresLigne = typeof corps.lane === 'string' ? membresDuChemin(ctx, e.ref, corps.lane) : null;
  const mLigne = membresLigne?.at(-1) ?? null;
  const NON_RENSEIGNE = 'Non renseigné';
  const libelleLigne = (v) => {
    if (v === null || v === undefined || v === '') return NON_RENSEIGNE;
    if (estObjet(v)) return String(v._display ?? v.id);
    return texte(ctx, v, mLigne ?? {}) || String(v);
  };
  const mCouleur = typeof corps.color === 'string' ? membres[corps.color] : null;
  const codes = mCouleur?.type === 'enum' ? (ctx.meta.enums[mCouleur.enum]?.values ?? []) : [];
  const cibleEcran = corps.screen ? (corps.screen.includes(':') ? corps.screen : `${ctx.ecran.module}:${corps.screen}`) : null;

  let lignes = null;
  if (mLigne) {
    const specMembre = { kind: mLigne.kind, type: mLigne.type, enum: mLigne.type === 'enum' ? (ctx.meta.enums[mLigne.enum]?.values ?? []).map((x) => x.code) : undefined };
    lignes = ordonnerLignes(specMembre, items.map((x) => valeurServie(x, corps.lane))).map(libelleLigne);
  }
  const contenu = items.map((x) => {
    const libelleTexte = textes.length
      ? textes.map((c) => { const ms = membresDuChemin(ctx, e.ref, c); return ms ? texte(ctx, valeurServie(x, c), ms.at(-1)) : ''; }).filter(Boolean).join(' — ')
      : '';
    let libelleElement = cellule(libelleTexte || x._display || x.id);
    const lien = cibleEcran && x.id ? ctx.liens.enregistrement(cibleEcran, e.ref, x.id) : null;
    if (lien) libelleElement = `${libelleElement}@${lien}`;
    const cellules = [borne(x[corps.from]), corps.to ? borne(x[corps.to]) : '', libelleElement];
    if (lignes) cellules.push(cellule(libelleLigne(valeurServie(x, corps.lane))));
    if (codes.length) cellules.push(cellule(codes.find((c) => c.code === x[corps.color])?.label ?? ''));
    return cellules;
  });

  const detail = [];
  if (periode) detail.push(`${vue === 'week' ? 'semaine' : 'mois'} du ${ctx.format.date(periode.debut)} au ${ctx.format.date(periode.fin)}, autour du jour de l'horloge du jeu d'essai`);
  if (regle) detail.push(`filtre « ${libelleDeRegle(ctx.modele, regle)} »`);
  const portee = porteeDuPersona(ctx, e.ref);
  if (portee.length) detail.push(`périmètre du persona : ${portee.join(' ; ')}`);
  if (mLigne) detail.push(`une ligne par valeur de « ${libelle(ctx, e.ref, corps.lane)} » présente sur la période, « ${NON_RENSEIGNE} » en dernier`);
  if (codes.length) detail.push(`couleur selon « ${mCouleur.label ?? corps.color} »`);
  detail.push(`${total} élément${total > 1 ? 's' : ''} sur la période${total > items.length ? `, ${items.length} premiers affichés` : ''}`);
  if (corps.screen) detail.push('chaque élément ouvre son enregistrement');

  const noeud = generique('calendar', { ...corps, content: undefined }, ctx, {
    view: vue,
    date: jour ?? undefined,
    today: jour ?? undefined,
    lanes: lignes ? lignes.map(elementDeListe) : undefined,
    series: codes.length ? codes.map((c) => elementDeListe(c.label ?? c.code)) : undefined,
    empty: contenu.length ? undefined : corps.empty ?? 'Aucun élément sur la période',
  });
  if (contenu.length) noeud.calendar.content = contenu;
  const sortie = [];
  const barre = barreDeRecherche(ctx, e.ref, corps);
  if (barre) sortie.push(barre);
  sortie.push(noeud);
  return { marker: { n: ctx.notes.marquer(`Calendrier — ${e.label?.plural ?? e.name}`, detail.join(' ; ')), content: sortie } };
}

/** Assistant (wizard) : la première étape affichée ; les étapes masquées par leur condition disparaissent. */
function assistant(corps, ctx) {
  const etapes = [].concat(corps.content ?? []).filter((n) => decomposer(n)?.[0] === 'step').length;
  ctx.notes.ajouter(nomLisible('wizard', corps), `${etapes} étape${etapes > 1 ? 's' : ''} ; « Suivant » valide l'étape à blanc (POST /api/screens/…/validate?step=n) et n'avance que sans erreur ; à la dernière étape, les boutons d'action remplacent « Suivant » ; rien n'est enregistré avant`);
  return generique('wizard', corps, ctx, { current: 1 });
}

// ---- Boutons ----------------------------------------------------------------------------------------

function bouton(corps, ctx) {
  const libelleBouton = typeof corps.content === 'string' ? corps.content.replace(/<[^>]*>/g, '') : corps.operation ?? corps.transition;
  const { enr } = ctx;
  const ajouts = {};
  if (corps.transition) {
    // Sur un enregistrement neuf : transitions possibles à la création (_allowed de GET …/defaults).
    const permise = Boolean(enr && enr._allowed?.transitions?.includes(corps.transition));
    if (!permise) {
      ctx.cachees?.push(libelleBouton);
      return null;
    }
    if (!ctx.dansModale && ctx.modales.parTransition.has(corps.transition)) ajouts.opens = ctx.modales.parTransition.get(corps.transition);
  } else if (corps.operation) {
    const e = ctx.meta.entities[ctx.ecran.entity];
    const op = corps.operation;
    let visible = true;
    if (op === 'create') visible = Boolean(ctx.meta.entities[cibleCreation(ctx, corps)?.entity ?? ctx.ecran.entity]?.create);
    if (op === 'save') visible = Boolean(enr && (enr._nouveau ? e?.create : enr._allowed?.update));
    if (op === 'delete') visible = Boolean(enr && !enr._nouveau && enr._allowed?.delete);
    if (!visible) {
      ctx.cachees?.push(libelleBouton);
      return null;
    }
    if (op === 'create') {
      const cible = cibleCreation(ctx, corps);
      const lien = cible ? ctx.liens.nouveau(cible.ref) : null;
      if (lien) ajouts.href = lien;
    } else if (op === 'cancel' && !ctx.dansModale && ctx.liens.retour) ajouts.href = ctx.liens.retour;
    if (op !== 'cancel' || !ctx.dansModale) ctx.notes.ajouter(`Bouton « ${libelleBouton} »`, `opération : ${OPERATIONS[op] ?? op}`);
  }
  if (corps.screen && !corps.operation && !corps.transition) {
    const ref = corps.screen.includes(':') ? corps.screen : `${ctx.ecran.module}:${corps.screen}`;
    const lien = ctx.liens.ecran(ref, enr);
    if (lien) ajouts.href = lien;
  }
  return generique('button', corps, ctx, ajouts);
}

/** Écran de formulaire où créer : celui du bouton (screen), sinon le premier formulaire visible de l'entité. */
function cibleCreation(ctx, corps) {
  const refs = [];
  if (corps.screen) refs.push(corps.screen.includes(':') ? corps.screen : `${ctx.ecran.module}:${corps.screen}`);
  for (const [ref, s] of Object.entries(ctx.meta.screens)) if (s.template === 'form' && s.entity === ctx.ecran.entity) refs.push(ref);
  for (const ref of refs) {
    const s = ctx.meta.screens[ref];
    if (s && s.template === 'form') return { ref, entity: s.entity };
  }
  return null;
}
