// Actions métier en phrases (docs/conception-actions-metier.md ; docs/execution.md, « Actions ») : une action part
// d'une fiche, en cherche d'autres, vérifie, crée, modifie, fait avancer ou supprime. Elle s'exécute dans la transaction
// de ce qui la lance : en entier, ou pas du tout. Elle écrit au nom de l'application, sans regarder les droits de la
// personne (A7), mais par les mêmes chemins qu'elle : contrôles des objets, historique, journal des modifications.
import { estVrai } from '../evaluation.js';
import { ACTIONS_EN_CHAINE_MAX, FICHES_MAX, enValeur, lierCondition, lireEtape } from '../actions.js';
import { auChemin } from './commun.js';
import { Probleme } from './probleme.js';
import * as flux from './workflow.js';

const CODE = 'action-refused';
const refuser = (message) => { throw new Probleme(409, CODE, message); };

const nomDuChamp = (moteur, ref, chemin) => {
  const label = moteur.modele.entities[ref]?.members[String(chemin).split('.')[0]]?.label;
  return label ? `« ${label} » : ` : '';
};

/** Ce que la personne lit quand une écriture de l'action est refusée : jamais une donnée d'une fiche qu'elle ne verrait pas (A7). */
function raisonLisible(moteur, e, etape) {
  if (e.code === 'validation') {
    // Le message d'un contrôle est écrit par l'analyste ; ceux qui citent la valeur refusée se disent sans elle.
    const sansValeur = { unique: 'cette valeur est déjà utilisée', format: 'cette valeur n\'est pas admise' };
    const dire = (x) => (sansValeur[x.code] ? `${nomDuChamp(moteur, etape?.ref, x.path)}${sansValeur[x.code]}` : x.message);
    return [...new Set(e.errors.map(dire))].join(' ; ');
  }
  if (e.code === 'in-use') return 'une fiche à supprimer est encore utilisée ailleurs';
  if (e.code === 'transition-not-available') {
    const t = etape?.transition ? moteur.transitions.get(etape.ref)?.get(etape.transition)?.t : null;
    return t ? `« ${t.label} » n'est pas possible dans l'état actuel de la fiche visée` : 'une fiche visée n\'est pas dans l\'état attendu';
  }
  return 'une fiche visée ne peut pas être changée';
}

/** Une fiche de plus touchée par l'action en cours ; au-delà de la borne, tout est refusé. Sans effet hors d'une action. */
export function compter(moteur) {
  const enCours = moteur.actionEnCours;
  if (!enCours) return;
  enCours.compte.fiches += 1;
  if (enCours.compte.fiches > FICHES_MAX) refuser(`« ${enCours.action.label} » toucherait plus de ${FICHES_MAX} fiches : rien n'est enregistré`);
}

/**
 * Exécute fn en signalant que la fiche id est en train d'être enregistrée : une action ne peut ni la faire avancer, ni la
 * supprimer. ecrire : reçoit les changements d'une action sur cette fiche, quand ils font partie de la transition en cours.
 */
export function pendant(moteur, id, ecrire, fn) {
  const precedent = moteur.enregistrements.get(id);
  moteur.enregistrements.set(id, { ecrire });
  try {
    return fn();
  } finally {
    if (precedent) moteur.enregistrements.set(id, precedent); else moteur.enregistrements.delete(id);
  }
}

/** Lance l'action ref sur la fiche { entity, record }. personne : la session de qui a fait le geste, null pour l'application. */
export function lancer(moteur, ref, { entity, record, personne = null }) {
  const action = moteur.modele.actions?.[ref];
  if (!action) throw new Error(`action inconnue : ${ref}`);
  if (!record || action.entity !== entity) throw new Error(`l'action « ${ref} » part d'une fiche « ${action.entity} »`);
  const dessus = moteur.actionEnCours;
  const rang = (dessus?.rang ?? 0) + 1;
  if (rang > ACTIONS_EN_CHAINE_MAX) refuser(`« ${action.label} » : trop d'actions s'enchaînent`);
  const origine = moteur.origineDuSysteme;
  const auteur = dessus ? dessus.auteur : personne && !personne.systeme ? personne : null;
  const enCours = { action, rang, auteur, compte: dessus?.compte ?? { fiches: 0 }, depart: { ref: entity, id: record }, trouvees: new Map() };
  moteur.actionEnCours = enCours;
  moteur.origineDuSysteme = { source: 'action', action: ref, actionLabel: action.label };
  let cours = null;
  try {
    moteur.magasin.transaction(() => {
      for (const etape of action.steps) {
        const { sorte, corps } = lireEtape(etape);
        cours = { ref: corps.entity, transition: corps.transition };
        if (FAIRE[sorte](moteur, enCours, corps) === ARRET) break;
      }
    });
  } catch (e) {
    if (!(e instanceof Probleme) || e.code === CODE) throw e;
    const refus = new Probleme(409, CODE, `« ${action.label} » n'a pas pu se faire : ${raisonLisible(moteur, e, cours)}`);
    refus.cause = e;
    throw refus;
  } finally {
    moteur.actionEnCours = dessus ?? null;
    moteur.origineDuSysteme = origine;
  }
}

// ---------------------------------------------------------------- lecture

const ARRET = Symbol('arrêt');

/**
 * Ce que lisent « self » et « found » : les fiches dans leur état du moment ; null si l'une a disparu. La fiche de départ
 * se lit encore quand elle vient d'être supprimée en gardant sa trace (softDelete) : l'action part alors de sa suppression.
 */
function contexte(moteur, enCours) {
  const vivante = ({ ref, id }, supprimee = false) => {
    const enr = moteur.magasin.lire(ref, id);
    return enr && (supprimee || !enr._deleted) ? moteur.vue(ref, enr) : null;
  };
  return { depart: vivante(enCours.depart, true), trouvees: Object.fromEntries([...enCours.trouvees].map(([nom, x]) => [nom, vivante(x)])) };
}

/** Fiches vivantes d'un objet qui remplissent la condition, dans l'ordre de leur création. retenir : restriction de plus. */
function chercher(moteur, enCours, ref, where, retenir = () => true) {
  const ctx = contexte(moteur, enCours);
  const condition = lierCondition(where, (op, nom) => auChemin(op === 'self' ? ctx.depart : ctx.trouvees, nom));
  return moteur.magasin.tous(ref).filter((x) => !x._deleted && retenir(x) && estVrai(moteur.evaluer(condition, moteur.vue(ref, x))));
}

/** Même recherche pour une structure, sinon pour celle du dessus, jusqu'à la racine ; une structure vide ne trouve rien. */
function chercherVersLeHaut(moteur, enCours, ref, where, { field, from }) {
  const { entity, parent } = moteur.modele.organization;
  const vues = new Set();
  let structure = enValeur(auChemin(contexte(moteur, enCours).depart, from));
  while (structure && !vues.has(structure)) {
    vues.add(structure);
    const ici = structure;
    const trouvees = chercher(moteur, enCours, ref, where, (x) => x[field] === ici);
    if (trouvees.length) return trouvees;
    structure = moteur.magasin.lire(entity, structure)?.[parent] ?? null;
  }
  return [];
}

/** Fiches visées par une étape : [{ ref, id }], relevées avant d'écrire. */
function visees(moteur, enCours, corps) {
  if (corps.on === undefined) return chercher(moteur, enCours, corps.entity, corps.where).map((x) => ({ ref: corps.entity, id: x.id }));
  const fiche = corps.on === 'self' ? enCours.depart : enCours.trouvees.get(corps.on);
  return fiche ? [fiche] : [];
}

/** Valeurs à écrire ; donnees : ce que lit « var ». */
function valeurs(moteur, enCours, set, donnees) {
  const ctx = contexte(moteur, enCours);
  return Object.fromEntries(Object.entries(set ?? {}).map(([nom, expr]) => [nom, enValeur(moteur.evaluer(expr, donnees ?? ctx.depart, undefined, undefined, ctx))]));
}

const suite = (issue) => (issue === 'stop' ? ARRET : refuser(issue.refuse));

/** La fiche, relue ; absente (supprimée par une étape précédente), elle n'est plus à changer. */
const relire = (moteur, { ref, id }) => {
  const enr = moteur.magasin.lire(ref, id);
  return enr && !enr._deleted ? enr : null;
};

const exigerLibre = (moteur, id) => {
  if (moteur.enregistrements.has(id)) refuser(`« ${moteur.actionEnCours.action.label} » ne peut ni faire avancer ni supprimer la fiche qui est en train d'être enregistrée`);
};

// ---------------------------------------------------------------- étapes

const FAIRE = {
  check(moteur, enCours, corps) {
    if (corps.exists !== undefined) return chercher(moteur, enCours, corps.exists, corps.where).length ? suite(corps.then) : null;
    const ctx = contexte(moteur, enCours);
    return estVrai(moteur.evaluer(corps.if, ctx.depart, undefined, undefined, ctx)) ? suite(corps.then) : null;
  },
  find(moteur, enCours, corps) {
    const { entity, as, where, upward, orElse } = corps;
    const trouvees = upward ? chercherVersLeHaut(moteur, enCours, entity, where, upward) : chercher(moteur, enCours, entity, where);
    if (!trouvees.length) return suite(orElse);
    if (trouvees.length > 1) {
      const { singular, plural } = moteur.modele.entities[entity].label;
      refuser(`« ${enCours.action.label} » cherche ${singular.toLowerCase()} et en trouve ${trouvees.length} : impossible de choisir parmi ces ${plural.toLowerCase()}`);
    }
    enCours.trouvees.set(as, { ref: entity, id: trouvees[0].id });
    return null;
  },
  create(moteur, enCours, { entity, set }) {
    moteur.creer(moteur.SYSTEME, entity, valeurs(moteur, enCours, set), { interne: true });
  },
  update(moteur, enCours, corps) {
    for (const fiche of visees(moteur, enCours, corps)) {
      const enr = relire(moteur, fiche);
      if (!enr) continue;
      const nouvelles = valeurs(moteur, enCours, corps.set, moteur.vue(fiche.ref, enr));
      const ecrire = moteur.enregistrements.get(fiche.id)?.ecrire;
      if (ecrire) {
        compter(moteur);
        ecrire(moteur.normaliser(fiche.ref, nouvelles, { id: fiche.id, confiance: true }));
      } else moteur.modifier(moteur.SYSTEME, fiche.ref, fiche.id, nouvelles, { interne: true });
    }
  },
  advance(moteur, enCours, corps) {
    for (const fiche of visees(moteur, enCours, corps)) {
      const enr = relire(moteur, fiche);
      if (!enr) continue;
      exigerLibre(moteur, fiche.id);
      compter(moteur);
      flux.franchirSansLivrer(moteur, moteur.SYSTEME, fiche.ref, fiche.id, corps.transition, { values: valeurs(moteur, enCours, corps.set, moteur.vue(fiche.ref, enr)) });
    }
  },
  delete(moteur, enCours, corps) {
    for (const fiche of visees(moteur, enCours, corps)) {
      if (!relire(moteur, fiche)) continue;
      exigerLibre(moteur, fiche.id);
      moteur.supprimer(moteur.SYSTEME, fiche.ref, fiche.id);
    }
  },
};
