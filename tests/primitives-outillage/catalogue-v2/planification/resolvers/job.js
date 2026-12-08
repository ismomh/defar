// Traducteur du type « job », version 2 (démonstration de migration, tests de defar) : une périodicité
// quotidienne s'écrit { daily: { at } }. Sinon identique à la version 1 (examples/catalogue/planification).
// Fonction pure et synchrone : même entrée, même sortie ; l'élément et le contexte ne sont pas modifiés.
// Les références sont qualifiées par ctx ; fingerprint et origin sont ajoutés par la résolution.

const JOURS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** Périodicité source → périodicité résolue (frequency daily | weekly | monthly | interval). */
export function periodicite(schedule) {
  if (schedule.daily !== undefined) return { frequency: 'daily', at: schedule.daily.at };
  if (schedule.weekly) return { frequency: 'weekly', day: JOURS.indexOf(schedule.weekly.day) + 1, at: schedule.weekly.at };
  if (schedule.monthly) {
    return { frequency: 'monthly', day: schedule.monthly.day === 'last' ? -1 : schedule.monthly.day, at: schedule.monthly.at };
  }
  return { frequency: 'interval', every: schedule.every };
}

export default function traduireJob(job, ctx) {
  const minuteur = {
    id: ctx.id,
    module: ctx.module,
    feature: ctx.feature,
    label: job.label,
    ...(job.description === undefined ? {} : { description: job.description }),
    schedule: periodicite(job.schedule),
    emit: ctx.qualifier(job.emit),
    ...(job.forEach ? { forEach: { entity: ctx.qualifier(job.forEach.entity), filter: ctx.qualifierRegle(job.forEach.filter) } } : {}),
  };
  return { timers: [minuteur] };
}
