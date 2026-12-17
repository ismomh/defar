// Règle rh-socle:managerOf (approver) — « Responsable de la structure de l'agent ; si l'agent est
// lui-même responsable, celui de la structure parente. »
// params.of : l'agent dont on cherche le responsable. Rend un agent, ou null s'il n'en a pas.
export default function managerOf({ params }) {
  const agent = params.of;
  if (!agent) return null;
  const vues = new Set();
  for (let structure = agent.structure; structure && !vues.has(structure.id); structure = structure.parent) {
    vues.add(structure.id);
    const responsable = structure.responsable;
    if (responsable && responsable.id !== agent.id) return responsable;
  }
  return null;
}
