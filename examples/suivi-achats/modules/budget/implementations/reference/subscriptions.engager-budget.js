// Réaction budget:engager-budget à l'événement achats:DemandeApprouvee — « Créer un engagement du
// montant de la demande approuvée (même objet, lié à la demande quand l'événement la désigne) sur la
// ligne budgétaire de l'exercice ouvert dont les dates contiennent aujourd'hui, pour la catégorie de la
// demande et la structure du demandeur. Si cette structure n'a pas de ligne pour la catégorie, prendre
// la ligne de la structure parente la plus proche qui en a une. Une demande qui a déjà un engagement
// n'est pas engagée une seconde fois. Sans exercice ouvert ou sans ligne budgétaire, l'engagement est
// impossible : la réaction échoue. »
// charge : { objet, demandeur, structure, categorie, montant, urgence } ; evenement.record : la demande.
export default function engagerBudget({ charge, evenement, donnees, aujourdhui }) {
  const demande = evenement.record ?? null;
  if (demande && donnees.compter('Engagement', { '==': [{ var: 'demande' }, demande] }) > 0) return;

  const [exercice] = donnees.chercher('Exercice', {
    and: [{ '==': [{ var: 'ouvert' }, true] }, { '<=': [{ var: 'debut' }, aujourdhui] }, { '>=': [{ var: 'fin' }, aujourdhui] }],
  });
  if (!exercice) throw new Error(`aucun exercice ouvert au ${aujourdhui} : la demande « ${charge.objet} » ne peut pas être engagée`);

  const vues = new Set();
  let [structure] = donnees.chercher('rh-socle:Structure', { '==': [{ var: 'code' }, charge.structure] });
  let ligne = null;
  while (structure && !vues.has(structure.id) && !ligne) {
    vues.add(structure.id);
    [ligne = null] = donnees.chercher('LigneBudgetaire', {
      and: [
        { '==': [{ var: 'exercice' }, exercice.id] },
        { '==': [{ var: 'structure' }, structure.id] },
        { '==': [{ var: 'categorie.code' }, charge.categorie] },
      ],
    });
    structure = structure.parent;
  }
  if (!ligne) throw new Error(`aucune ligne budgétaire ${exercice.annee} pour la catégorie ${charge.categorie} et la structure ${charge.structure}`);

  donnees.creer('Engagement', { objet: charge.objet, montant: charge.montant, ligne: ligne.id, demande });
}
