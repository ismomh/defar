// Règle achats:lignesSansDoublon (validation de DemandeAchat) — « Deux lignes d'une même demande ne
// portent pas la même désignation. La comparaison ne tient compte ni de la casse, ni des espaces en
// début, en fin ou répétés (« Ramette  A4 » et « ramette a4 » sont la même désignation). Une demande
// sans ligne est valide. »
const normaliser = (designation) => String(designation ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr');

export default function lignesSansDoublon({ enregistrement: demande }) {
  const vues = new Set();
  for (const ligne of demande.lignes ?? []) {
    const designation = normaliser(ligne.designation);
    if (vues.has(designation)) return false;
    vues.add(designation);
  }
  return true;
}
