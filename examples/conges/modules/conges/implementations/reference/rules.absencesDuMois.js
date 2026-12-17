// Règle conges:rules.absencesDuMois (filtre de DemandeConge) — demandes VALIDEE dont la période chevauche
// le mois civil en cours : date de début au plus tard le dernier jour du mois et date de fin au plus tôt
// le premier jour du mois (bornes incluses).

// Deux chiffres, pour écrire une date AAAA-MM-JJ.
const deuxChiffres = (n) => String(n).padStart(2, '0');

export default function absencesDuMois({ aujourdhui }) {
  // « aujourdhui » est déjà la date du jour dans le fuseau de l'application, selon son horloge :
  // on en tire le mois en cours sans jamais consulter l'horloge du système.
  const [annee, mois] = String(aujourdhui ?? '').slice(0, 10).split('-').map(Number);
  if (!annee || !mois) return false;

  // Le jour 0 du mois suivant est le dernier jour du mois en cours (calcul en UTC, sans effet de fuseau).
  const dernierJour = new Date(Date.UTC(annee, mois, 0)).getUTCDate();
  const premier = `${annee}-${deuxChiffres(mois)}-01`;
  const dernier = `${annee}-${deuxChiffres(mois)}-${deuxChiffres(dernierJour)}`;

  // Dates AAAA-MM-JJ : l'ordre des chaînes est celui des dates.
  return {
    and: [
      { '==': [{ var: 'statut' }, 'VALIDEE'] },
      { '<=': [{ var: 'dateDebut' }, dernier] },
      { '>=': [{ var: 'dateFin' }, premier] },
    ],
  };
}
