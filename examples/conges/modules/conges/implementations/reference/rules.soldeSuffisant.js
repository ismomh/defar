// Règle conges:rules.soldeSuffisant (validation de DemandeConge) — une demande de congé annuel ni refusée
// ni annulée ne doit pas faire passer sous zéro le solde de l'agent pour l'année de sa date de début.
// Total contrôlé : jours ouvrés de la demande + ceux des autres demandes ANNUEL du même agent, même année
// de début, à l'état SOUMISE ou VALIDEE. Respectée si ce total ne dépasse pas les droits (0 sans solde).

// Les jours ouvrés d'une demande, ou null s'ils sont vides.
function jours(demande) {
  const valeur = demande?.joursOuvres;
  return typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null;
}

// Identifiant d'une relation, qu'elle soit fournie comme enregistrement ou comme simple identifiant.
function identifiant(relation) {
  return relation && typeof relation === 'object' ? relation.id : relation;
}

export default function soldeSuffisant({ enregistrement, donnees }) {
  if (!enregistrement || enregistrement.type !== 'ANNUEL') return true; // maladie, exceptionnel : jamais contrôlés
  if (['REFUSEE', 'ANNULEE'].includes(enregistrement.statut)) return true;
  // Jours vides (dates manquantes ou incohérentes) : d'autres contrôles refusent la demande.
  const joursDemande = jours(enregistrement);
  if (joursDemande === null || !enregistrement.dateDebut) return true;

  const agentId = identifiant(enregistrement.agent);
  // Sans agent, impossible de retrouver un solde : les droits valent 0.
  const annee = Number(String(enregistrement.dateDebut).slice(0, 4));

  let droits = 0;
  let joursAutres = 0;
  if (agentId != null) {
    const duMemeAgent = { '==': [{ var: 'agent.id' }, agentId] };
    const [solde] = donnees.chercher('SoldeConge', { and: [duMemeAgent, { '==': [{ var: 'annee' }, annee] }] });
    if (solde && typeof solde.droits === 'number') droits = solde.droits;

    // Comparaison de dates AAAA-MM-JJ par chaînes : l'année de la date de début seule compte, une demande
    // à cheval sur deux années est donc entièrement rattachée à l'année de son début.
    const autres = donnees.chercher('DemandeConge', {
      and: [
        duMemeAgent,
        { '==': [{ var: 'type' }, 'ANNUEL'] },
        { in: [{ var: 'statut' }, ['SOUMISE', 'VALIDEE']] },
        { '>=': [{ var: 'dateDebut' }, `${annee}-01-01`] },
        { '<=': [{ var: 'dateDebut' }, `${annee}-12-31`] },
      ],
    });
    for (const autre of autres) {
      // La demande elle-même (déjà enregistrée) est comptée une seule fois, avec ses valeurs en cours.
      if (enregistrement.id != null && autre.id === enregistrement.id) continue;
      joursAutres += jours(autre) ?? 0;
    }
  }

  return joursDemande + joursAutres <= droits;
}
