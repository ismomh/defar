// Attribut calculé conges:DemandeConge.joursOuvres — nombre de jours ouvrés de la période, bornes comprises :
// jours du lundi au vendredi qui ne sont pas des jours fériés (JourFerie). Vide si une date manque ou si la
// date de fin précède la date de début.
const UN_JOUR = 24 * 60 * 60 * 1000;

// Une date AAAA-MM-JJ convertie en instant à minuit UTC : on travaille en UTC pour que le passage
// d'un jour au suivant ne soit jamais faussé par un changement d'heure.
function enInstant(date) {
  const [annee, mois, jour] = String(date).slice(0, 10).split('-').map(Number);
  return Date.UTC(annee, mois - 1, jour);
}

export default function joursOuvres({ enregistrement, donnees }) {
  const debut = enregistrement?.dateDebut;
  const fin = enregistrement?.dateFin;
  if (!debut || !fin) return null;
  const premier = enInstant(debut);
  const dernier = enInstant(fin);
  if (Number.isNaN(premier) || Number.isNaN(dernier) || dernier < premier) return null;

  // Jours fériés lus au moment du calcul, limités à la période (qui peut couvrir deux années).
  const feries = donnees.chercher('JourFerie', {
    and: [
      { '>=': [{ var: 'date' }, String(debut).slice(0, 10)] },
      { '<=': [{ var: 'date' }, String(fin).slice(0, 10)] },
    ],
  });
  const datesFeriees = new Set(feries.map((ferie) => enInstant(ferie.date)));

  let total = 0;
  for (let instant = premier; instant <= dernier; instant += UN_JOUR) {
    const jourSemaine = new Date(instant).getUTCDay(); // 0 = dimanche, 6 = samedi
    const ouvrable = jourSemaine !== 0 && jourSemaine !== 6;
    // Un férié tombant un week-end n'est pas compté deux fois : le week-end est déjà exclu.
    if (ouvrable && !datesFeriees.has(instant)) total += 1;
  }
  return total;
}
