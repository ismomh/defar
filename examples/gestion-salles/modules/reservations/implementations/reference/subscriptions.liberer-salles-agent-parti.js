// Réaction reservations:liberer-salles-agent-parti à l'événement rh-socle:AgentParti — « Annuler les
// réservations soumises ou validées dont l'agent est le demandeur et qui n'ont pas encore commencé,
// et supprimer ses brouillons. Les réservations déjà commencées ou closes ne changent pas. »
// charge : { matricule, structure }.
export default function libererSallesAgentParti({ charge, donnees }) {
  const duDemandeur = { '==': [{ var: 'demandeur.matricule' }, charge.matricule] };
  const brouillons = donnees.chercher('Reservation', { and: [duDemandeur, { '==': [{ var: 'statut' }, 'BROUILLON'] }] });
  for (const reservation of brouillons) donnees.supprimer('Reservation', reservation.id);
  const aVenir = donnees.chercher('Reservation', {
    and: [duDemandeur, { in: [{ var: 'statut' }, ['SOUMISE', 'VALIDEE']] }, { '>': [{ var: 'debut' }, { now: [] }] }],
  });
  for (const reservation of aVenir) donnees.transition('Reservation', reservation.id, 'annuler');
}
