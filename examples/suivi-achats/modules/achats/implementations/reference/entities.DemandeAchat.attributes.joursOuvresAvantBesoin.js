// Attribut calculé achats:DemandeAchat.joursOuvresAvantBesoin — « Nombre de jours ouvrés (du lundi au
// vendredi) entre aujourd'hui et la date du besoin : aujourd'hui ne compte pas, la date du besoin compte
// si elle est ouvrée. Zéro si la date du besoin est aujourd'hui ou passée ; vide si elle n'est pas
// renseignée. »
const JOUR = 24 * 3600 * 1000;
const enJours = (date) => Math.round(Date.parse(`${date}T00:00:00Z`) / JOUR);

export default function joursOuvresAvantBesoin({ enregistrement: demande, aujourdhui }) {
  if (!demande.dateBesoin) return null;
  const debut = enJours(aujourdhui);
  const fin = enJours(demande.dateBesoin);
  let ouvres = 0;
  for (let jour = debut + 1; jour <= fin; jour += 1) {
    // Le 1er janvier 1970 (jour 0) est un jeudi : 0 = dimanche, 6 = samedi.
    const jourDeSemaine = (((jour + 4) % 7) + 7) % 7;
    if (jourDeSemaine !== 0 && jourDeSemaine !== 6) ouvres += 1;
  }
  return ouvres;
}
