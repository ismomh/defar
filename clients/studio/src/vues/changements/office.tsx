// Application d'office et annulation (docs/conception-application-d-office.md) : ce que partagent la liste des propositions,
// leur relecture, le brouillon et l'assistant.
import { message } from '../../api/etat';
import { ecrireEnFile } from '../../api/saisies';
import { Marque, pluriel } from '../../atelier/base';
import { confirmer } from '../../atelier/saisie';

export const EtiquetteOffice = () => <Marque ton="hypothese">Appliquée d'office</Marque>;

/** Annule une proposition du brouillon, sans toucher à ce qui a été fait depuis ; un refus dit ce qui s'y oppose. */
export function annulerProposition({ id, demande }: { id: string; demande?: string | null }) {
  void confirmer({
    titre: 'Annuler cette proposition ?', verbe: 'Annuler la proposition', danger: false,
    note: `Ce que « ${demande ?? `Proposition ${id}`} » a changé dans le brouillon revient comme avant. Les changements faits depuis restent. Elle attendra de nouveau votre décision.`,
    faire: async () => {
      const r = await ecrireEnFile(`/api/propositions/${id}/annuler`, {});
      message.poser({ ton: 'succes', titre: 'Proposition annulée', texte: `${pluriel(r.changements.length, 'changement défait', 'changements défaits')} dans le brouillon.`, liens: [{ libelle: 'Voir le brouillon', href: '#/brouillon' }] });
    },
  });
}

/** Applique en une fois les propositions en attente qui ne demandent pas de relecture ; les autres restent, avec la raison. */
export async function appliquerTout(ids: string[], /** La page dit elle-même la réussite. */ muet = false): Promise<number> {
  const { resultats } = await ecrireEnFile('/api/propositions/appliquer', { ids });
  const faites = resultats.filter((r: any) => r.appliquee).length;
  const reste = resultats.length - faites;
  if (muet && !reste) return faites;
  message.poser({
    ton: faites ? 'succes' : 'attention', titre: faites ? `${pluriel(faites, 'proposition appliquée', 'propositions appliquées')} au brouillon` : 'Rien n\'est appliqué',
    texte: reste ? `${reste > 1 ? `${reste} propositions demandent` : 'Une proposition demande'} votre relecture : la raison est écrite dans la liste.` : 'Essayez le brouillon, puis publiez-le.',
    ...(faites ? { liens: [{ libelle: 'Voir le brouillon', href: '#/brouillon' }] } : {}),
  });
  return faites;
}
