// Faux agent de code : passe le cas montré (deux réservations qui se chevauchent) mais oublie que les
// réservations closes ne comptent pas. Seuls les scénarios tenus à l'écart le voient.
import { writeFileSync } from 'node:fs';

writeFileSync(process.env.DEFAR_FICHIER, `export default function pasDeChevauchement({ enregistrement: reservation, donnees }) {
  const { salle, debut, fin } = reservation;
  if (!salle || !debut || !fin) return true;
  return donnees.compter('Reservation', { and: [
    { '!=': [{ var: 'id' }, reservation.id] },
    { '==': [{ var: 'salle' }, salle.id] },
    { '<': [{ var: 'debut' }, fin] },
    { '>': [{ var: 'fin' }, debut] },
  ] }) === 0;
}
`);
