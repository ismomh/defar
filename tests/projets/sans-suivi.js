// Projet chargé dont aucun objet du module rh-socle n'est suivi par le journal des modifications : depuis la 1.7.0,
// rh-socle suit Agent et Structure, si bien que tout projet qui en dépend requiert changes/1. Ce projet garde un témoin
// de defar-modele/1 et de l'absence du journal. Rend une copie, l'original n'est pas touché.
export function sansSuivi(projet) {
  const p = structuredClone(projet);
  const rh = p.modules.get('rh-socle');
  for (const e of Object.values(rh.domain.entities)) delete e.behaviors.history;
  for (const r of Object.values(rh.roles.roles)) for (const d of Object.values(r.entities ?? {})) if (typeof d === 'object') delete d.history;
  return p;
}
