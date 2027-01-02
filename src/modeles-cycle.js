// Modèles de cycle de vie (docs/conception-generer-depuis-un-objet.md, G3 à G8) : une forme de cycle à réemployer, sans
// rien qui cite un projet. Fonctions pures : lire les modèles d'un projet et de son organisation, les contrôler, en tirer
// un d'un cycle existant. Les appliquer à un objet est le travail de src/generation-objet.js. Un modèle est copié, jamais
// lié : aucune trace n'en reste dans le cycle créé.
import { readFileSync } from 'node:fs';
import { pointeur } from './anomalies.js';
import { libelleParDefaut, nomDeChamp, nomEnTirets } from './noms.js';
import { resoudre } from './references.js';
import { ajvPartage, valider } from './schemas.js';

export const FICHIER_MODELES = 'lifecycle-templates.json';
export const SCHEMA_MODELES = 'https://fabrique.local/schemas/lifecycle-templates/v1.json';
/** Modèles fournis au départ de toute organisation (G8). */
export const MODELES_FOURNIS = Object.freeze(JSON.parse(readFileSync(new URL('./modeles-de-cycle.json', import.meta.url), 'utf8')).templates);
/** Types d'un renseignement exigé qu'un modèle sait recréer sur un autre objet. */
const TYPES = new Set(['text', 'integer', 'decimal', 'amount', 'date', 'datetime', 'time', 'boolean', 'email', 'phone', 'url']);

const guillemets = (t) => `« ${t} »`;

/** Ce que le schéma ne voit pas dans un modèle bien formé : [{ chemin, message }]. */
export function problemesDuModele(m) {
  const problemes = [];
  const signaler = (chemin, message) => problemes.push({ chemin, message });
  const uniques = (liste, cle, quoi) => {
    const vus = new Set();
    (m[liste] ?? []).forEach((x, i) => {
      if (vus.has(x[cle])) signaler([liste, i, cle], `${guillemets(x[cle])} nomme déjà ${quoi} de ce modèle`);
      vus.add(x[cle]);
    });
    return vus;
  };
  const etats = uniques('states', 'code', 'un état');
  const acteurs = uniques('actors', 'id', 'un rôle');
  const champs = uniques('fields', 'name', 'un renseignement');
  const boutons = uniques('transitions', 'id', 'un bouton');
  const circuits = uniques('approvals', 'id', 'un circuit');
  const connu = (ensemble, v, chemin, quoi) => { if (v !== undefined && !ensemble.has(v)) signaler(chemin, `${guillemets(v)} n'est pas ${quoi} de ce modèle`); };
  const finals = new Set(m.states.filter((e) => e.final).map((e) => e.code));
  if (m.states[0].final) signaler(['states', 0, 'final'], 'l\'état de départ ne peut pas être un état de fin');
  m.transitions.forEach((t, i) => {
    t.from.forEach((e, j) => {
      connu(etats, e, ['transitions', i, 'from', j], 'un état');
      if (finals.has(e)) signaler(['transitions', i, 'from', j], `aucun bouton ne part de l'état de fin ${guillemets(e)}`);
    });
    connu(etats, t.to, ['transitions', i, 'to'], 'un état');
    connu(circuits, t.approval, ['transitions', i, 'approval'], 'un circuit');
    if (t.approval && t.actors) signaler(['transitions', i, 'actors'], 'un bouton soumis à un circuit appartient à ses approbateurs : il ne nomme pas de rôle');
    (t.actors ?? []).forEach((a, j) => connu(acteurs, a, ['transitions', i, 'actors', j], 'un rôle'));
    (t.requires ?? []).forEach((c, j) => connu(champs, c, ['transitions', i, 'requires', j], 'un renseignement'));
  });
  (m.approvals ?? []).forEach((c, i) => {
    connu(boutons, c.onReject, ['approvals', i, 'onReject'], 'un bouton');
    c.steps.forEach((e, j) => connu(acteurs, e.actor, ['approvals', i, 'steps', j, 'actor'], 'un rôle'));
  });
  return problemes;
}

/** Message du premier défaut d'un modèle (forme ou cohérence), ou null s'il est bon. `nom` : sa clé. */
export function defautDuModele(nom, definition) {
  const r = valider(ajvPartage(), 'lifecycle-templates', { templates: { [nom]: definition } });
  if (!r.valide) return `${r.erreurs[0].instancePath || r.erreurs[0].chemin || '/'} : ${r.erreurs[0].message}`;
  return problemesDuModele(definition)[0]?.message ?? null;
}

/** Contrôle de lifecycle-templates.json par le validateur du projet (sa forme est déjà jugée au chargement). */
export function verifierModelesDeCycle(v) {
  const { document, fichier } = v.projet.modelesDeCycle ?? {};
  if (!document) return;
  if (document.hidden) v.erreur('modele-de-cycle-invalide', fichier, '/hidden', 'seule l\'organisation choisit les modèles fournis qu\'elle ne propose pas : « hidden » n\'a pas de sens dans un projet');
  for (const [nom, m] of Object.entries(document.templates)) {
    for (const p of problemesDuModele(m)) v.erreur('modele-de-cycle-invalide', fichier, pointeur('templates', nom, ...p.chemin), `modèle de cycle ${guillemets(m.label)} : ${p.message}`);
  }
}

/**
 * Modèles proposés dans un projet : les siens, puis ceux de l'organisation (`organisation` : le document de son fichier, ou
 * null). À nom égal, celui du projet l'emporte ; un modèle de l'organisation l'emporte sur celui fourni de même nom.
 * Rend [{ nom, niveau: 'projet' | 'organisation', fourni?, definition }].
 */
export function modelesProposes(espace, organisation = null) {
  const projet = espace?.fichiers.get(FICHIER_MODELES)?.templates ?? {};
  const propres = organisation?.templates ?? {};
  const caches = new Set(organisation?.hidden ?? []);
  const ligne = (niveau) => ([nom, definition]) => ({ nom, niveau, definition });
  return [
    ...Object.entries(projet).map(ligne('projet')),
    ...[...Object.entries(propres).map(ligne('organisation')), ...Object.entries(MODELES_FOURNIS).filter(([n]) => !Object.hasOwn(propres, n) && !caches.has(n)).map(([nom, definition]) => ({ nom, niveau: 'organisation', fourni: true, definition }))]
      .filter((m) => !Object.hasOwn(projet, m.nom)),
  ];
}

/** Cycle de vie d'une fonctionnalité, ou null. */
export const cycleDe = (espace, module, fonctionnalite) => [...espace.fichiers].find(([f, d]) => f.startsWith(`modules/${module}/features/${fonctionnalite}/`) && d?.type === 'workflow')?.[1] ?? null;

/**
 * Modèle tiré d'un cycle (G5, G6). Rend { definition, laisses } : `laisses` nomme ce qui n'est pas repris parce que cela
 * cite le projet (conditions, messages, champs liés à un autre objet…). Null si le cycle n'existe pas.
 */
export function modeleDuCycle(espace, { module, fonctionnalite }) {
  const w = cycleDe(espace, module, fonctionnalite);
  if (!w) return null;
  const domaine = espace.fichiers.get(`modules/${module}/domain.json`) ?? {};
  const roles = espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {};
  const entite = domaine.entities?.[w.entity] ?? {};
  const laisses = [];
  const laisser = (t) => { if (!laisses.includes(t)) laisses.push(t); };

  // Rôles : celui qui a le premier bouton d'abord. Un approbateur désigné par une règle ou nommé devient une place.
  const acteurs = new Map();
  const place = (cle, label) => {
    if (!acteurs.has(cle)) acteurs.set(cle, { id: nomEnTirets(label, [...acteurs.values()].map((a) => a.id)), label });
    return acteurs.get(cle).id;
  };
  const duRole = (r) => { const n = resoudre(String(r), module).nom; return place(`role ${n}`, roles[n]?.label ?? n); };
  const transitions = (w.transitions ?? []).filter((t) => {
    if (t.system) laisser(`le passage automatique ${guillemets(t.label ?? t.id)}`);
    return !t.system;
  });
  const depart = transitions.filter((t) => [t.from].flat().includes(w.initial));
  // Qui remplit la fiche tient la première place, même s'il n'a pas de bouton : le rôle qui ne voit que les siennes.
  const createur = Object.entries(roles).find(([, r]) => r?.entities?.[w.entity]?.access === 'write' && r.entities[w.entity].filter?.rule === 'currentUser');
  if (createur) duRole(createur[0]);
  for (const t of [...depart, ...transitions]) for (const r of t.roles ?? []) duRole(r);

  const champs = new Map();
  const champ = (nom) => {
    const a = entite.attributes?.[nom];
    if (!a || !TYPES.has(a.type) || a.computed || a.sequence) { laisser(`le champ exigé ${guillemets(a?.label ?? entite.relations?.[nom]?.label ?? nom)}, lié à cet objet`); return null; }
    const label = a.label ?? libelleParDefaut(nom);
    if (!champs.has(nom)) champs.set(nom, { name: nomDeChamp(label, [...champs.values()].map((c) => c.name)), label, type: a.type, ...(a.multiline ? { multiline: true } : {}), ...(a.maxLength ? { maxLength: a.maxLength } : {}) });
    return champs.get(nom).name;
  };

  const boutons = transitions.map((t) => {
    if (t.when) laisser(`la condition du bouton ${guillemets(t.label ?? t.id)}`);
    for (const a of t.onComplete ?? []) laisser(a.notify ? 'les messages envoyés' : a.emit ? 'les événements émis' : a.produce ? 'les documents produits' : a.assign ? 'les numéros attribués' : a.run ? 'les actions lancées' : 'les champs remplis par un bouton');
    const requires = (t.requires ?? []).map(champ).filter(Boolean);
    return {
      id: t.id, label: t.label ?? t.id, from: [t.from].flat(), to: t.to,
      ...(t.roles?.length && !t.approval ? { actors: [...new Set(t.roles.map(duRole))] } : {}), ...(requires.length ? { requires } : {}),
      ...(t.approval ? { approval: t.approval } : {}), ...(t.bulk ? { bulk: true } : {}),
    };
  });
  const circuits = Object.entries(w.approvals ?? {}).map(([id, c]) => {
    if (c.excludeApprovers?.length || c.delegation) laisser(`les personnes écartées ou remplacées du circuit ${guillemets(c.label ?? id)}`);
    return {
      id, label: c.label ?? id, ...(c.mode ? { mode: c.mode } : {}), ...(c.quorum ? { quorum: c.quorum } : {}),
      ...(boutons.some((b) => b.id === c.onReject) ? { onReject: c.onReject } : {}), ...(c.onNoApprover ? { onNoApprover: c.onNoApprover } : {}), ...(c.allowSelfApproval ? { allowSelfApproval: true } : {}),
      steps: c.steps.map((e) => {
        if (e.when) laisser(`la condition de l'étape ${guillemets(e.label)}`);
        if (e.timeout) laisser(`le délai de l'étape ${guillemets(e.label)}`);
        return { label: e.label, actor: e.approver.role ? duRole(e.approver.role) : place(JSON.stringify(e.approver), e.label) };
      }),
    };
  });
  const valeurs = domaine.enums?.[resoudre(String(entite.attributes?.[w.stateField]?.enum), module).nom];
  const codes = (Array.isArray(valeurs) ? valeurs : valeurs?.values ?? []).map((v) => (typeof v === 'string' ? { code: v, label: v } : { code: v.code, label: v.label ?? v.code }));
  const modifiables = w.editableStates ?? [w.initial];
  const etats = [...codes.filter((e) => e.code === w.initial), ...codes.filter((e) => e.code !== w.initial)]
    .map((e) => ({ ...e, ...((w.final ?? []).includes(e.code) ? { final: true } : {}), ...(modifiables.includes(e.code) ? { editable: true } : {}) }));
  if (!acteurs.size) place('personne', 'Utilisateur');
  return {
    definition: {
      label: w.label ?? 'Cycle de vie', actors: [...acteurs.values()], states: etats, ...(champs.size ? { fields: [...champs.values()] } : {}),
      transitions: boutons, ...(circuits.length ? { approvals: circuits } : {}),
    },
    laisses,
  };
}
