// Ce qu'une personne lit après avoir déclenché une transition. Qui envoie une demande apprend qu'elle attend un accord ; seule
// la personne qui décide une étape lit que son accord, ou son refus, est enregistré (décision DA-50).
import type { Acteur, Enregistrement, TransitionDeWorkflow } from '../api/types';

/** La transition se décide-t-elle dans un circuit ? Le serveur n'en permet une soumise à approbation qu'à qui est attendu. */
export const estUneDecision = (transition: TransitionDeWorkflow | undefined, avant?: Enregistrement | null): boolean =>
  Boolean(transition?.approval) || (transition?.reject === true && avant?._approval?.canDecide === true);

/** L'acte vient-il d'ouvrir un circuit, sans en être une décision ? */
export const enAttenteDApprobation = (transition: TransitionDeWorkflow | undefined, apres: Enregistrement, avant?: Enregistrement | null): boolean =>
  Boolean(apres._approval) && !estUneDecision(transition, avant);

export function texteDIssue({ nom, transition, avant = null, apres, pour = null }: {
  nom: string;
  transition: TransitionDeWorkflow | undefined;
  avant?: Enregistrement | null;
  apres: Enregistrement;
  /** Personne que l'utilisateur remplaçait en décidant. */
  pour?: Acteur | null;
}): string {
  if (enAttenteDApprobation(transition, apres, avant)) return `${nom} : action enregistrée, demande envoyée et en attente d'approbation`;
  if (!estUneDecision(transition, avant)) return `${nom} : action enregistrée`;
  const remplace = pour ? `, en remplacement de ${pour.label}` : '';
  if (transition!.reject) return `${nom} : votre refus est enregistré${remplace}`;
  // Un circuit clos ici est servi `null` ; absent, l'enregistrement n'est plus lisible et l'on ne sait pas ce qui reste.
  return apres._approval === null ? `${nom} : action enregistrée, votre accord était le dernier attendu${remplace}` : `${nom} : votre accord est enregistré${remplace}`;
}

/** Suite de « enregistré pour 3 demandes », quand tout ou partie attend maintenant un accord. */
export const suiteEnAttente = (attendent: number, faits: number): string => (!attendent ? '' : attendent === faits ? ", en attente d'approbation" : `, dont ${attendent} en attente d'approbation`);
