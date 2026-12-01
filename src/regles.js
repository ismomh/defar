// Règles prédéfinies fournies par la plateforme elle-même. Elles ne demandent aucune source de
// données (identité de l'utilisateur, rôles du module). Les règles qui s'appuient sur une source
// (hiérarchie, structures… : managerOf, sameStructureAs) sont fournies et exportées par des modules
// du catalogue, comme rh-socle.

/** Usages qui produisent un booléen ou une valeur : appelables dans une expression JSON Logic. */
export const USAGES_EXPRESSION = new Set(['validation', 'computation', 'condition', 'filter']);

export const REGLES_PLATEFORME = {
  currentUser: {
    usage: 'filter',
    description: "Le champ désigne l'utilisateur connecté.",
    params: { field: { required: true, field: true, description: "Attribut ou relation de l'entité qui désigne un agent" } },
  },
  roleMembers: {
    usage: 'approver',
    description: "Les utilisateurs qui ont un rôle du module.",
    params: { role: { required: true, description: 'Rôle du module' } },
  },
};
