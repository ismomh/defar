// Règle rh-socle:sameStructureAs (filter) — « L'agent désigné par le champ appartient à la structure
// de l'utilisateur connecté. »
// params.field : attribut ou relation qui désigne un agent. Rend l'expression du filtre, ou false
// (rien n'est visible) quand l'utilisateur n'est rattaché à aucune structure.
export default function sameStructureAs({ params, utilisateur }) {
  const structure = utilisateur?.structure;
  if (!structure) return false;
  return { '==': [{ var: `${params.field}.structure` }, structure.id] };
}
