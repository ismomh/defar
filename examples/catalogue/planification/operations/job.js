// Opérations typées du type « job » (module planification) et son résumé en phrase.
// Chargées par l'outillage de defar comme le validateur et le traducteur (docs/types-elements.md,
// « Opérations et migrations ») ; exposées à l'assistant sous les noms job.planifier et
// job.modifierPlanification. Fonctions pures : `appliquer(element, params, ctx)` reçoit des copies gelées
// (element vaut null à la création) et rend le nouvel élément ; les refus passent par ctx.erreur(code, message).
// Le noyau pose le $schema, contrôle le résultat par le schéma du type et l'écrit dans une proposition tracée.

const JOURS = {
  monday: 'lundi', tuesday: 'mardi', wednesday: 'mercredi', thursday: 'jeudi', friday: 'vendredi', saturday: 'samedi', sunday: 'dimanche',
};

const PERIODICITE = {
  type: 'object',
  description: 'Périodicité, une seule clé : { "daily": "02:00" }, { "weekly": { "day": "monday", "at": "07:00" } }, { "monthly": { "day": 1 | "last", "at": "06:00" } } ou { "every": "PT15M" } (heure locale du fuseau de l\'application)',
};
const POUR_CHAQUE = {
  type: 'object',
  description: 'Un événement par enregistrement : entité du module et règle filter du module qui retient les enregistrements (ex. { "entite": "DemandeConge", "filtre": "brouillonsPerimes" }) ; sans pourChaque, un seul événement, sans entité',
  properties: { entite: { type: 'string' }, filtre: { type: 'string' } },
  required: ['entite', 'filtre'],
};

const minuscule = (texte) => (texte ? texte.charAt(0).toLowerCase() + texte.slice(1) : texte);
const libelleEntite = (e, nom) => (typeof e?.label === 'string' ? e.label : e?.label?.singular) ?? nom;

/** Contrôle les références d'un job avant de le rendre : événement, entité, règle, cohérence des trois. */
function verifier(job, ctx) {
  const evenement = ctx.evenements[job.emit];
  if (!evenement) ctx.erreur('evenement-inconnu', `le module « ${ctx.module} » ne déclare pas l'événement « ${job.emit} » : ajoutez-le d'abord (ajouterEvenement)`);
  if (job.forEach) {
    const { entity, filter } = job.forEach;
    if (!ctx.domaine.entities?.[entity]) ctx.erreur('entite-inconnue', `l'entité « ${entity} » n'existe pas dans le module « ${ctx.module} »`);
    const regle = ctx.regles[filter];
    if (!regle) ctx.erreur('regle-inconnue', `le module « ${ctx.module} » n'a pas de règle « ${filter} » : ajoutez-la d'abord (ajouterRegle, usage filter)`);
    if (regle.usage !== 'filter' || (regle.entity && regle.entity !== entity)) {
      ctx.erreur('regle-inconnue', `la règle « ${filter} » doit être une règle filter portant sur « ${entity} »`);
    }
    if (evenement.entity !== entity) {
      ctx.erreur('evenement-incoherent', `l'événement « ${job.emit} » ${evenement.entity ? `concerne « ${evenement.entity} »` : 'n\'a pas d\'entité'} ; un traitement sur chaque « ${entity} » émet un événement de « ${entity} »`);
    }
  } else if (evenement.entity) {
    ctx.erreur('evenement-incoherent', `l'événement « ${job.emit} » concerne « ${evenement.entity} » : sans pourChaque, le traitement émet un événement sans entité`);
  }
  return job;
}

function construire({ label, description, periodicite, evenement, pourChaque }) {
  return {
    type: 'job',
    label,
    ...(description ? { description } : {}),
    schedule: periodicite,
    emit: evenement,
    ...(pourChaque ? { forEach: { entity: pourChaque.entite, filter: pourChaque.filtre } } : {}),
  };
}

/** « Chaque nuit à 02:00 (heure de Dakar) », « Chaque lundi à 07:00 », « Toutes les 15 minutes ». */
export function phraseHoraire(schedule, fuseau) {
  const lieu = fuseau ? ` (heure de ${fuseau.split('/').pop().replaceAll('_', ' ')})` : '';
  if (schedule.daily) {
    const heure = Number(schedule.daily.slice(0, 2));
    return `${heure < 6 || heure >= 22 ? 'Chaque nuit' : 'Chaque jour'} à ${schedule.daily}${lieu}`;
  }
  if (schedule.weekly) return `Chaque ${JOURS[schedule.weekly.day] ?? schedule.weekly.day} à ${schedule.weekly.at}${lieu}`;
  if (schedule.monthly) {
    const { day, at } = schedule.monthly;
    return `${day === 'last' ? 'Le dernier jour' : `Le ${day === 1 ? '1er' : day}`} de chaque mois à ${at}${lieu}`;
  }
  if (schedule.every) {
    const [, n, unite] = /^PT(\d+)([MH])$/.exec(schedule.every) ?? [];
    if (!n) return `Tous les ${schedule.every}`;
    if (unite === 'H') return Number(n) === 1 ? 'Toutes les heures' : `Toutes les ${n} heures`;
    return `Toutes les ${n} minutes`;
  }
  return 'À intervalles réguliers';
}

export default {
  planifier: {
    label: 'Planifier un traitement',
    description: 'Crée un traitement planifié (job) : à chaque échéance, émet un événement du module, une fois ou une fois par enregistrement retenu par une règle filter ; les abonnements à cet événement font le travail.',
    cree: true,
    parametres: {
      label: { type: 'string', description: 'Ce que fait le traitement, en quelques mots (ex. Classer les brouillons périmés)' },
      description: { type: 'string', description: 'Description pour l\'analyste' },
      periodicite: PERIODICITE,
      evenement: { type: 'string', description: 'Événement du module émis à chaque échéance (déclaré par ajouterEvenement)' },
      pourChaque: POUR_CHAQUE,
    },
    obligatoires: ['label', 'periodicite', 'evenement'],
    appliquer(element, params, ctx) {
      return verifier(construire(params), ctx);
    },
  },

  modifierPlanification: {
    label: 'Modifier un traitement planifié',
    description: 'Change la périodicité, l\'événement émis, les enregistrements concernés ou le libellé d\'un traitement planifié ; pourChaque: null revient à un seul événement sans entité.',
    parametres: {
      changements: {
        type: 'object',
        description: 'Ce qui change : label, description, periodicite, evenement, pourChaque (null le retire) ; description: null la retire',
        properties: { label: { type: 'string' }, description: { type: ['string', 'null'] }, periodicite: PERIODICITE, evenement: { type: 'string' }, pourChaque: { ...POUR_CHAQUE, type: ['object', 'null'] } },
        minProperties: 1,
      },
    },
    obligatoires: ['changements'],
    appliquer(element, { changements }, ctx) {
      const actuel = {
        label: element.label, description: element.description, periodicite: element.schedule, evenement: element.emit,
        pourChaque: element.forEach ? { entite: element.forEach.entity, filtre: element.forEach.filter } : null,
      };
      const suivant = { ...actuel };
      for (const [cle, valeur] of Object.entries(changements)) suivant[cle] = valeur;
      return verifier(construire(suivant), ctx);
    },
  },

  /**
   * Phrase de l'analyste (docs/conception-primitives.md, section 9.4) : échéance, enregistrements concernés,
   * puis ce que font les abonnements à l'événement émis (ctx.reactions, recomposées par le noyau).
   */
  resumer(job, ctx) {
    const quand = phraseHoraire(job.schedule, ctx.fuseau);
    const reactions = ctx.reactions(job.emit);
    const evenement = ctx.evenements[job.emit];
    const suite = reactions.length ? reactions.join(' ; ') : `« ${evenement?.label ?? job.emit} » est émis, mais aucun abonnement ne le reçoit`;
    if (!job.forEach) return `${quand} : ${suite}.`;
    const entite = minuscule(libelleEntite(ctx.domaine.entities?.[job.forEach.entity], job.forEach.entity));
    const regle = ctx.regles[job.forEach.filter];
    // « parmi les brouillons périmés » quand la règle nomme des fiches, au pluriel ; sinon sa phrase, telle quelle.
    const parmi = regle?.label ? (/^(?!mes |ses |les |des |nos |vos |plus |moins |pas |dans )[^\s]+[sx](\s|$)/i.test(regle.label) ? `parmi les ${minuscule(regle.label)}` : `qui remplit « ${regle.label} »`) : `retenue par la règle « ${job.forEach.filter} »`;
    return `${quand}, pour chaque ${entite} ${parmi} : ${suite}.`;
  },
};
