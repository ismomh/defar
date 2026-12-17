// Migration du type « job » de la version 1 à la version 2 (démonstration, tests de defar ;
// docs/conception-primitives.md, section 15) : une périodicité quotidienne « daily: "02:00" » devient
// « daily: { at: "02:00" } ». Fonction pure : elle reçoit une copie gelée de l'élément et rend le nouvel
// élément ; l'outillage pose le $schema de la version 2 et contrôle le résultat par son schéma.
export default function migrerJobVersion2(job) {
  if (typeof job.schedule?.daily !== 'string') return job;
  return { ...job, schedule: { daily: { at: job.schedule.daily } } };
}
