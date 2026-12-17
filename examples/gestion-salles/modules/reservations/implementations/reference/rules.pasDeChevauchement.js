// Règle reservations:pasDeChevauchement (validation de Reservation) — « Une salle ne peut pas être
// réservée deux fois sur des créneaux qui se chevauchent. Deux créneaux qui se suivent (l'un finit
// quand l'autre commence) ne se chevauchent pas. Les réservations rejetées ou annulées ne comptent
// pas ; les brouillons comptent. »
const CLOSES = ['REJETEE', 'ANNULEE'];

export default function pasDeChevauchement({ enregistrement: reservation, donnees }) {
  const { salle, debut, fin } = reservation;
  // Rien à comparer tant que le créneau n'est pas complet ; une réservation close n'occupe plus la salle.
  if (!salle || !debut || !fin || CLOSES.includes(reservation.statut)) return true;
  const enConflit = donnees.compter('Reservation', {
    and: [
      { '!=': [{ var: 'id' }, reservation.id] },
      { '==': [{ var: 'salle' }, salle.id] },
      { '!': { in: [{ var: 'statut' }, CLOSES] } },
      { '<': [{ var: 'debut' }, fin] },
      { '>': [{ var: 'fin' }, debut] },
    ],
  });
  return enConflit === 0;
}
