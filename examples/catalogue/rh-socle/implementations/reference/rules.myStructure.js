// Règle rh-socle:myStructure (filter) — « La structure désignée par le champ est celle de l'utilisateur
// connecté, exactement : ni ses structures filles, ni sa structure parente. »
// params.field : relation qui désigne une structure. Rend l'expression du filtre, ou false (rien n'est
// visible) quand l'utilisateur n'est rattaché à aucune structure.
export default function myStructure({ params, utilisateur }) {
  const structure = utilisateur?.structure;
  if (!structure) return false;
  return { '==': [{ var: params.field }, structure.id] };
}
