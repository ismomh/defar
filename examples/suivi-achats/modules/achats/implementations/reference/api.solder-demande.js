// API achats:solder-demande (opération à implémenter) — « Solde la demande désignée par son
// identifiant : si elle est commandée, elle passe à l'état « Reçue » ; dans tout autre état, ou si la
// demande n'existe pas, rien ne change. Rend l'identifiant reçu, le statut de la demande après l'appel
// (vide si elle n'existe pas) et « soldee » (vrai si l'appel l'a fait passer à « Reçue »). »
// entree : { demande } ; sortie : { demande, statut, soldee }.
export default function solderDemande({ entree, donnees }) {
  const identifiant = typeof entree?.demande === 'string' ? entree.demande : null;
  const demande = identifiant ? donnees.lire('DemandeAchat', identifiant) : null;
  if (!demande) return { demande: identifiant, statut: null, soldee: false };
  if (demande.statut !== 'COMMANDEE') return { demande: identifiant, statut: demande.statut, soldee: false };
  const apres = donnees.transition('DemandeAchat', identifiant, 'recevoir');
  return { demande: identifiant, statut: apres.statut, soldee: true };
}
