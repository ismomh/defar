// Vérification des références d'un élément « job » (module planification).
// Appelé par le validateur de defar après la validation contre schemas/job.schema.json, avec un
// contexte qui donne accès au module consommateur (voir docs/types-elements.md dans defar).
// La périodicité est entièrement contrôlée par le schéma (vocabulaire fermé).

const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** Nom de l'élément : nom de son fichier, sans dossier ni .json. */
export function nomElement(fichier) {
  return String(fichier).split(/[\\/]/).pop().replace(/\.json$/, '');
}

export default function verifierJob(job, ctx) {
  // Le nom du fichier identifie le minuteur, donc la clé de son état persistant.
  const nom = nomElement(ctx.fichier);
  if (!KEBAB.test(nom)) {
    ctx.erreur('nom-d-element-invalide', [],
      `le nom du fichier « ${nom}.json » doit être en kebab-case (ex. classement-nocturne.json) : il identifie le traitement planifié et son état`);
  }

  // Entité et règle de forEach.
  let entite = null;
  if (job.forEach) {
    entite = ctx.verifierEntite(job.forEach.entity, ['forEach', 'entity']) ? job.forEach.entity : null;
    ctx.verifierRegle(job.forEach.filter, ['forEach', 'filter'], { usage: 'filter', entity: entite ?? undefined });
  }

  // Événement émis : déclaré dans events.json (l'émission est consignée pour evenement-jamais-emis),
  // rattaché à l'entité de forEach, ou à aucune entité sans forEach.
  const declare = ctx.verifierEvenement(job.emit, ['emit']);
  const def = declare && typeof ctx.evenement === 'function' ? ctx.evenement(job.emit) : null;
  const entiteConnue = !job.forEach || entite; // entité de forEach inconnue : déjà signalée
  if (def && entiteConnue) {
    const attendue = job.forEach ? job.forEach.entity : null;
    const portee = def.entity ?? null;
    if (portee !== attendue) {
      let message;
      if (!attendue) message = `l'événement « ${job.emit} » concerne « ${portee} » ; sans forEach, le traitement émet un événement sans entité (ou ajouter forEach)`;
      else if (!portee) message = `l'événement « ${job.emit} » n'a pas d'entité ; un traitement sur chaque « ${attendue} » émet un événement de « ${attendue} »`;
      else message = `l'événement « ${job.emit} » concerne « ${portee} » ; un traitement sur chaque « ${attendue} » émet un événement de « ${attendue} »`;
      ctx.erreur('evenement-de-minuteur-invalide', ['emit'], message);
    }
  }
  return {};
}
