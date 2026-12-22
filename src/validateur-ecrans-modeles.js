// Validateur des modèles d'écran calendrier et assistant (docs/validateur.md ; docs/metamodele.md,
// « Calendrier » et « Assistant »). Codes : calendrier-absent, calendrier-composant, calendrier-sans-entite,
// periode-invalide, couloir-invalide, couleur-invalide, vue-invalide, calendrier-illisible, valeur-ignoree,
// assistant-structure, assistant-etape-roles, champ-hors-etape, assistant-action-mal-placee,
// assistant-sans-fin, assistant-membre-absent, assistant-transition-initiale.
import { pointeur } from './anomalies.js';
import { listeDe, parcourirChemin, problemeRegroupement } from './agregats.js';
import { accesProjet, verifierLisibilite } from './validateur-agregats.js';

/** Ajouts de la plateforme propres au calendrier. */
export const ATTRIBUTS_CALENDRIER = Object.freeze(['from', 'to', 'lane', 'color']);
/** Ajouts et attributs refusés sur un calendrier. */
const INTERDITS_CALENDRIER = Object.freeze(['group', 'measure', 'limit', 'sort', 'search', 'relation', 'operation']);
/** Attributs de maquette, ignorés à l'exécution. */
const MAQUETTE_CALENDRIER = Object.freeze(['date', 'today', 'lanes', 'series']);
export const VUES_CALENDRIER = Object.freeze(['month', 'week', 'list']);
export const ETAPES_MIN = 2;
export const ETAPES_MAX = 10;

const nomCourt = (nom) => (nom.startsWith('wf-') ? nom.slice(3) : nom);
const corpsObjet = (corps) => corps !== null && typeof corps === 'object' && !Array.isArray(corps);

/** Nœuds d'un contenu : [{ nom, corps, chemin, slot }] dans l'ordre, sans descendre (enfants directs). */
function enfants(contenu, chemin) {
  const sortie = [];
  const liste = Array.isArray(contenu) ? contenu.map((n, i) => [n, [...chemin, i]]) : [[contenu, chemin]];
  for (const [n, c] of liste) {
    if (n === null || typeof n !== 'object' || Array.isArray(n)) continue;
    const [nom] = Object.keys(n);
    sortie.push({ nom: nomCourt(nom), corps: n[nom], chemin: [...c, nom] });
  }
  return sortie;
}

/**
 * Parcourt un contenu d'écran. visiteur(nom, corps, chemin, parents) ; parents : [{ nom, corps, slot }]
 * du plus proche au plus lointain (slot : nom du slot quand le nœud y est placé).
 */
export function parcourirEcran(contenu, visiteur, chemin = ['content'], parents = []) {
  for (const { nom, corps, chemin: c } of enfants(contenu, chemin)) {
    visiteur(nom, corps, c, parents);
    if (Array.isArray(corps)) { parcourirEcran(corps, visiteur, c, [{ nom, corps, slot: null }, ...parents]); continue; }
    if (!corpsObjet(corps)) continue;
    if (corps.content !== undefined) parcourirEcran(corps.content, visiteur, [...c, 'content'], [{ nom, corps, slot: null }, ...parents]);
    for (const [slot, sc] of Object.entries(corps.slots ?? {})) parcourirEcran(sc, visiteur, [...c, 'slots', slot], [{ nom, corps, slot }, ...parents]);
  }
}

/** Étapes d'un assistant : [{ corps, chemin, numero }]. */
export function etapesDe(corpsWizard, cheminWizard = []) {
  if (!corpsObjet(corpsWizard)) return Array.isArray(corpsWizard) ? enfants(corpsWizard, cheminWizard).filter((e) => e.nom === 'step').map((e, i) => ({ ...e, numero: i + 1 })) : [];
  return enfants(corpsWizard.content ?? [], [...cheminWizard, 'content']).filter((e) => e.nom === 'step').map((e, i) => ({ ...e, numero: i + 1 }));
}

/** Membres liés par un contenu : premier segment de chaque bind, relation de chaque tableau. */
export function membresLies(contenu) {
  const lies = [];
  const ajouter = (nom) => { if (nom && !lies.includes(nom)) lies.push(nom); };
  parcourirEcran(contenu, (nom, corps) => {
    if (!corpsObjet(corps)) return;
    if (corps.relation !== undefined) ajouter(corps.relation);
    else if (corps.bind !== undefined && corps.entity === undefined) for (const b of listeDe(corps.bind)) ajouter(String(b).split('.')[0]);
  });
  return lies;
}

/**
 * Membres qu'un écran de création doit faire saisir : obligatoires, sans valeur par défaut, et que l'application ne
 * remplit pas : [{ nom, label }]. Partagé avec la création d'un écran dans le studio (src/gabarits-ecran.js).
 */
export function membresObligatoires(entite) {
  const attributs = Object.entries(entite?.attributes ?? {})
    // Un booléen obligatoire vaut faux par défaut.
    .filter(([, a]) => a.required && !a.readOnly && !a.computed && a.default === undefined && a.type !== 'boolean');
  const relations = Object.entries(entite?.relations ?? {})
    .filter(([, r]) => r.required && !r.readOnly && r.default === undefined && !r.composition && (r.kind === 'manyToOne' || r.kind === 'oneToOne'));
  return [...attributs, ...relations].map(([nom, m]) => ({ nom, label: m.label }));
}

/** Bouton qui écrit : operation save ou delete, ou transition. */
const ecrit = (corps) => corpsObjet(corps) && (corps.transition !== undefined || corps.operation === 'save' || corps.operation === 'delete');

// ---------------------------------------------------------------- calendrier (composant)

/**
 * Contrôles d'un composant liés au calendrier : ajouts from, to, lane, color hors d'un calendrier, et
 * pour un calendrier, sa place, ses attributs, sa période, ses lignes, sa couleur et leur lisibilité.
 */
export function verifierCalendrier(v, nom, corps, chemin, ctx, local) {
  const { fichier } = ctx;
  if (nom !== 'calendar') {
    for (const a of ATTRIBUTS_CALENDRIER) {
      if (corps[a] !== undefined) v.erreur('calendrier-composant', fichier, pointeur(...chemin, a), `« ${a} » ne s'applique qu'à un calendrier (calendar), pas à « ${nom} »`);
    }
    if (nom === 'wizard' && corps.current !== undefined) {
      v.avertissement('valeur-ignoree', fichier, pointeur(...chemin, 'current'), 'current est ignoré : à l\'exécution, l\'assistant s\'ouvre sur la première étape (attribut de maquette)');
    }
    return;
  }
  if (!['calendar', 'dashboard'].includes(ctx.template)) {
    v.erreur('calendrier-composant', fichier, pointeur(...chemin), `un calendrier se place dans un écran calendar ou dashboard, pas dans un écran ${ctx.template}`);
  }
  for (const a of INTERDITS_CALENDRIER) {
    if (corps[a] !== undefined) {
      const raison = {
        sort: 'les éléments sont rangés par leur début (from)',
        search: 'pas de recherche dans un calendrier : proposez des filtres (filters)',
        relation: 'un calendrier porte sur une entité (entity), pas sur une relation de l\'enregistrement',
        operation: 'un calendrier ne déclenche pas d\'opération',
      }[a] ?? 'un calendrier n\'est pas un agrégat';
      v.erreur('calendrier-composant', fichier, pointeur(...chemin, a), `« ${a} » ne s'applique pas à un calendrier : ${raison}`);
    }
  }
  if (Array.isArray(corps.bind) && corps.bind.length > 3) {
    v.erreur('calendrier-composant', fichier, pointeur(...chemin, 'bind'), `le texte d'un élément de calendrier joint de 1 à 3 valeurs (bind), pas ${corps.bind.length}`);
  }
  if (corps.view !== undefined && !VUES_CALENDRIER.includes(corps.view)) {
    v.erreur('vue-invalide', fichier, pointeur(...chemin, 'view'), `vue « ${corps.view} » inconnue : month (défaut), week ou list`);
  }
  for (const a of MAQUETTE_CALENDRIER) {
    if (corps[a] !== undefined) v.avertissement('valeur-ignoree', fichier, pointeur(...chemin, a), `${a} est ignoré : attribut de maquette, l'exécution calcule la période, les lignes et les couleurs`);
  }
  if (local.sansEntite || (!local.nomEntite && corps.entity === undefined)) {
    v.erreur('calendrier-sans-entite', fichier, pointeur(...chemin), 'un calendrier porte sur une entité : attribut entity, ou entité de l\'écran');
    return;
  }
  if (!local.entite) return;
  const acces = accesProjet(v);
  const depart = { m: local.m, entite: local.entite };

  // Période : attributs directs date ou date-heure, du même type.
  const types = {};
  for (const a of ['from', 'to']) {
    const valeur = corps[a];
    if (typeof valeur !== 'string') continue;
    const ptr = pointeur(...chemin, a);
    if (valeur.includes('.')) {
      v.erreur('periode-invalide', fichier, ptr, `${a} « ${valeur} » : la période d'un élément se lit sur un attribut direct de « ${local.nomEntite} », pas à travers une relation`);
      continue;
    }
    const m = acces.membre(depart, valeur);
    if (!m) { v.erreur('reference-inconnue', fichier, ptr, `« ${valeur} » n'est ni un attribut ni une relation de « ${local.nomEntite} » (${a})`); continue; }
    if (m.kind !== 'attribute' || (m.type !== 'date' && m.type !== 'datetime')) {
      v.erreur('periode-invalide', fichier, ptr, `${a} « ${valeur} » : la période d'un élément se lit sur une date ou une date-heure, « ${m.label} » n'en est pas une`);
      continue;
    }
    types[a] = m.type;
  }
  if (corps.to !== undefined && corps.to === corps.from) {
    v.erreur('periode-invalide', fichier, pointeur(...chemin, 'to'), `to « ${corps.to} » : la fin est un autre attribut que le début`);
  } else if (types.from && types.to && types.from !== types.to) {
    v.erreur('periode-invalide', fichier, pointeur(...chemin, 'to'), `to « ${corps.to} » est ${types.to === 'date' ? 'une date' : 'une date-heure'}, from « ${corps.from} » ${types.from === 'date' ? 'une date' : 'une date-heure'} : début et fin sont du même type`);
  }

  // Lignes et couleur : chemins à travers des relations vers un seul enregistrement.
  const verifierChemin = (a, controle) => {
    const valeur = corps[a];
    if (typeof valeur !== 'string') return;
    const ptr = pointeur(...chemin, a);
    const { dernier, probleme } = parcourirChemin(valeur, depart, local.nomEntite, acces);
    if (probleme) { v.erreur(probleme.code, fichier, ptr, `${probleme.message} (${a} « ${valeur} »)`); return; }
    if (dernier) controle(dernier, ptr, valeur);
  };
  verifierChemin('lane', (m, ptr, valeur) => {
    const temps = m.kind === 'attribute' && (m.type === 'date' || m.type === 'datetime');
    const p = temps
      ? `lane « ${valeur} » : les jours sont déjà en colonnes, une date ne fait pas les lignes d'un planning`
      : problemeRegroupement({ cle: valeur, chemin: valeur, granularite: null }, m);
    if (p) v.erreur('couloir-invalide', fichier, ptr, p.replace(/^regroupement « ([^»]+) »/, 'lane « $1 »'));
  });
  verifierChemin('color', (m, ptr, valeur) => {
    if (m.kind !== 'attribute' || m.type !== 'enum') v.erreur('couleur-invalide', fichier, ptr, `color « ${valeur} » : la couleur suit une énumération (rang de la valeur dans sa déclaration), « ${m.label} » n'en est pas une`);
  });

  // Lisibilité : from et to lisibles partout, lane lisible par au moins un rôle.
  const periode = ['from', 'to'].filter((a) => typeof corps[a] === 'string' && types[a]).map((a) => corps[a]);
  const signale = verifierLisibilite(v, ctx, local, new Set(periode), chemin, {
    code: 'calendrier-illisible',
    attribut: 'from',
    message: (attribut, role, groupe) => `« ${attribut} » n'est pas lisible par le rôle « ${role} »${groupe !== role ? ` (rôle applicatif « ${groupe} »)` : ''} : ce calendrier ne lui sera pas montré`,
  });
  if (!signale && typeof corps.lane === 'string' && local.m === ctx.m) {
    verifierLisibilite(v, ctx, local, new Set([corps.lane.split('.')[0]]), chemin, {
      code: 'calendrier-illisible',
      attribut: 'lane',
      unSuffit: true,
      message: (attribut, role, groupe) => `« ${attribut} » n'est lisible par aucun rôle de « ${groupe} » : ce calendrier ne lui sera pas montré`,
    });
  }
}

// ---------------------------------------------------------------- écran (structure)

/** Workflows du module pour une entité : [{ initial, transitions: [{ id, from: [], approval }] }]. */
function workflowsDe(m, nomEntite) {
  const sortie = [];
  for (const f of m.features.values()) {
    for (const { document: doc } of f.elements?.values() ?? []) {
      if (doc?.type !== 'workflow' || doc.entity !== nomEntite) continue;
      sortie.push({ initial: doc.initial, transitions: (doc.transitions ?? []).map((t) => ({ id: t.id, from: listeDe(t.from), approval: t.approval })) });
    }
  }
  return sortie;
}

/** Contrôles d'un écran entier : présence du composant principal, structure d'un assistant. */
export function verifierModeleEcran(v, ecran, fichier, ctx) {
  const calendriers = [];
  const assistants = [];
  const etapesHors = [];
  parcourirEcran(ecran.content, (nom, corps, chemin, parents) => {
    if (nom === 'calendar') calendriers.push(chemin);
    if (nom === 'wizard') assistants.push({ corps, chemin });
    if (nom === 'step' && parents[0]?.nom !== 'wizard') etapesHors.push(chemin);
    if (nom === 'step' && parents[0]?.nom === 'wizard' && parents[0].slot) etapesHors.push(chemin);
  });

  if (ecran.template === 'calendar' && calendriers.length !== 1) {
    v.erreur('calendrier-absent', fichier, calendriers.length ? pointeur(...calendriers[1]) : '/content',
      calendriers.length ? `un écran calendar contient exactement un calendrier, il en a ${calendriers.length}` : 'un écran calendar contient un composant calendar : son calendrier principal');
  }

  for (const c of etapesHors) v.erreur('assistant-structure', fichier, pointeur(...c), 'une étape (step) est toujours un enfant direct d\'un assistant (wizard)');
  if (ecran.template !== 'wizard') {
    for (const a of assistants) v.erreur('assistant-structure', fichier, pointeur(...a.chemin), `un assistant (wizard) est le composant principal d'un écran wizard, pas d'un écran ${ecran.template}`);
    return;
  }
  if (assistants.length !== 1) {
    v.erreur('assistant-structure', fichier, assistants.length ? pointeur(...assistants[1].chemin) : '/content',
      assistants.length ? `un écran wizard contient exactement un assistant, il en a ${assistants.length}` : 'un écran wizard contient un composant wizard, dont les étapes (step) découpent la saisie');
    if (!assistants.length) return;
  }
  const [{ corps: wizard, chemin: cheminWizard }] = assistants;
  const contenu = corpsObjet(wizard) ? wizard.content ?? [] : wizard;
  const directs = enfants(contenu ?? [], corpsObjet(wizard) ? [...cheminWizard, 'content'] : cheminWizard);
  for (const autre of directs.filter((e) => e.nom !== 'step')) {
    v.erreur('assistant-structure', fichier, pointeur(...autre.chemin), `un assistant ne contient que des étapes (step), pas « ${autre.nom} »`);
  }
  if (Array.isArray(contenu) && contenu.some((n) => typeof n === 'string')) {
    v.erreur('assistant-structure', fichier, pointeur(...cheminWizard), 'un assistant ne contient que des étapes (step), pas de texte');
  }
  const etapes = directs.filter((e) => e.nom === 'step');
  if (etapes.length < ETAPES_MIN || etapes.length > ETAPES_MAX) {
    v.erreur('assistant-structure', fichier, pointeur(...cheminWizard), `un assistant a de ${ETAPES_MIN} à ${ETAPES_MAX} étapes, pas ${etapes.length}`);
  }
  for (const e of etapes) {
    const c = corpsObjet(e.corps) ? e.corps : {};
    if (typeof c.label !== 'string' || !c.label.trim()) v.erreur('assistant-structure', fichier, pointeur(...e.chemin), 'une étape porte un nom (label), affiché dans l\'indicateur d\'étapes');
    const sonContenu = corpsObjet(e.corps) ? e.corps.content : e.corps;
    if (sonContenu === undefined || sonContenu === null || (Array.isArray(sonContenu) && !sonContenu.length) || sonContenu === '') {
      v.erreur('assistant-structure', fichier, pointeur(...e.chemin), `l'étape « ${c.label ?? '?'} » n'a pas de contenu`);
    }
    if (c.roles !== undefined) {
      v.erreur('assistant-etape-roles', fichier, pointeur(...e.chemin, 'roles'), 'roles ne s\'applique pas à une étape : les numéros d\'étape sont les mêmes pour tous (réservez plutôt les composants de l\'étape)');
    }
  }

  // Composants hors des étapes, boutons qui écrivent hors du slot actions.
  const actions = corpsObjet(wizard) ? wizard.slots?.actions : undefined;
  parcourirEcran(ecran.content, (nom, corps, chemin, parents) => {
    if (!corpsObjet(corps)) return;
    const dansEtape = parents.some((p) => p.nom === 'step');
    const dansActions = parents[0]?.nom === 'wizard' && parents[0].slot === 'actions' && parents[0].corps === wizard;
    if (!dansEtape && !dansActions && (corps.relation !== undefined || (corps.bind !== undefined && corps.entity === undefined))) {
      v.erreur('champ-hors-etape', fichier, pointeur(...chemin), `« ${nom} » est lié au domaine hors des étapes : il serait affiché à chaque étape et fausserait la validation par étape (placez-le dans une étape)`);
    }
    if (nom === 'button' && ecrit(corps) && !dansActions) {
      v.erreur('assistant-action-mal-placee', fichier, pointeur(...chemin), 'dans un assistant, un bouton qui écrit (save, delete, transition) se place dans le slot actions de l\'assistant');
    }
    if (nom === 'button' && dansActions && corps.operation === 'delete') {
      v.erreur('assistant-action-mal-placee', fichier, pointeur(...chemin, 'operation'), 'un assistant ne supprime pas : retirez le bouton delete de ses actions');
    }
  });
  const fins = enfants(actions ?? [], [...cheminWizard, 'slots', 'actions']).filter((e) => e.nom === 'button' && corpsObjet(e.corps) && (e.corps.operation === 'save' || e.corps.transition !== undefined));
  if (!fins.length) {
    v.erreur('assistant-sans-fin', fichier, pointeur(...cheminWizard), 'un assistant se termine par un bouton save ou transition dans son slot actions : sans lui, rien ne serait enregistré');
  }

  // Avertissements : membre obligatoire jamais saisi, transition qui ne sert pas à la création.
  const entite = ctx.entite;
  if (!entite) return;
  const toujours = new Set(etapes.filter((e) => !(corpsObjet(e.corps) && e.corps.when !== undefined)).flatMap((e) => membresLies(corpsObjet(e.corps) ? e.corps.content : e.corps)));
  for (const { nom, label } of membresObligatoires(entite)) {
    if (toujours.has(nom)) continue;
    v.avertissement('assistant-membre-absent', fichier, pointeur(...cheminWizard),
      `« ${label ?? nom} » est obligatoire et n'est saisi dans aucune étape toujours affichée : la création par cet assistant pourrait échouer`);
  }
  const workflows = workflowsDe(ctx.m, ctx.nomEntite);
  for (const fin of fins) {
    const id = fin.corps.transition;
    if (id === undefined) continue;
    for (const w of workflows) {
      const t = w.transitions.find((x) => x.id === id);
      if (!t) continue;
      if (t.approval) {
        v.avertissement('assistant-transition-initiale', fichier, pointeur(...fin.chemin, 'transition'), `« ${id} » passe par une approbation : elle ne peut pas partir d'un enregistrement qui vient d'être créé, ce bouton ne servira pas à la création`);
      } else if (w.initial !== undefined && !t.from.includes(w.initial)) {
        v.avertissement('assistant-transition-initiale', fichier, pointeur(...fin.chemin, 'transition'), `« ${id} » ne part pas de l'état initial « ${w.initial} » : ce bouton ne servira pas à la création`);
      }
    }
  }
}
