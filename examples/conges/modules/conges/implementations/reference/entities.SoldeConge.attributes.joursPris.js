// Attribut calculé conges:SoldeConge.joursPris — somme des jours ouvrés des demandes de congé annuel
// (type ANNUEL) de l'agent, à l'état VALIDEE, dont la date de début tombe dans l'année du solde.
// Une demande aux jours ouvrés vides compte pour zéro ; zéro s'il n'y a aucune demande.

// Identifiant d'une relation, qu'elle soit fournie comme enregistrement ou comme simple identifiant.
function identifiant(relation) {
  return relation && typeof relation === 'object' ? relation.id : relation;
}

export default function joursPris({ enregistrement, donnees }) {
  const agentId = identifiant(enregistrement?.agent);
  const annee = Number(enregistrement?.annee);
  // Sans agent ni année, aucune demande ne peut être rattachée au solde.
  if (agentId == null || !Number.isInteger(annee)) return 0;

  // Dates AAAA-MM-JJ comparées comme chaînes : seule l'année de la date de début compte, si bien qu'une
  // demande à cheval sur deux années est entièrement rattachée à l'année de son début.
  const demandes = donnees.chercher('DemandeConge', {
    and: [
      { '==': [{ var: 'agent.id' }, agentId] },
      { '==': [{ var: 'type' }, 'ANNUEL'] },
      { '==': [{ var: 'statut' }, 'VALIDEE'] },
      { '>=': [{ var: 'dateDebut' }, `${annee}-01-01`] },
      { '<=': [{ var: 'dateDebut' }, `${annee}-12-31`] },
    ],
  });

  let total = 0;
  for (const demande of demandes) {
    const jours = demande.joursOuvres;
    // Jours ouvrés vides (dates manquantes ou incohérentes) : la demande compte pour zéro.
    if (typeof jours === 'number' && Number.isFinite(jours)) total += jours;
  }
  return total;
}
