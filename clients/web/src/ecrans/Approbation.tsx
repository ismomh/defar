// Panneau du circuit d'approbation en cours sur un enregistrement (_approval) : étapes, statuts,
// approbateurs attendus, qui a décidé et quand.
import { Card, Steps, Tag } from 'antd';
import type { Approbation, EtapeDApprobation, StatutDEtape } from '../api/types';
import { useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';

const STATUTS: Record<StatutDEtape, { etat: 'wait' | 'process' | 'finish' | 'error'; libelle: string }> = {
  waiting: { etat: 'wait', libelle: 'À venir' },
  pending: { etat: 'process', libelle: 'En attente de décision' },
  approved: { etat: 'finish', libelle: 'Approuvée' },
  skipped: { etat: 'wait', libelle: 'Non requise' },
  rejected: { etat: 'error', libelle: 'Rejetée' },
  cancelled: { etat: 'wait', libelle: 'Annulée' },
};

/** Ce qu'on sait d'une étape, en une phrase. */
export function detailDEtape(etape: EtapeDApprobation, fuseau: string): string {
  const quand = (instant: string | undefined) => (instant ? formaterInstant(instant, fuseau) : '');
  switch (etape.status) {
    case 'approved':
    case 'rejected': {
      const verbe = etape.status === 'approved' ? 'Approuvée' : 'Rejetée';
      return `${verbe}${etape.by ? ` par ${etape.by.label}` : ''}${etape.at ? ` le ${quand(etape.at)}` : ''}`;
    }
    case 'pending': {
      const noms = (etape.approvers ?? []).map((a) => a.label).join(', ');
      const depuis = etape.since ? `, depuis le ${quand(etape.since)}` : '';
      // Liste servie mais vide : personne ne peut décider, l'étape est bloquée. Mieux vaut le dire.
      if (Array.isArray(etape.approvers) && etape.approvers.length === 0) return `Bloquée : aucun approbateur ne peut décider${depuis}`;
      return `${noms ? `En attente de ${noms}` : 'En attente de décision'}${depuis}`;
    }
    default:
      return STATUTS[etape.status]?.libelle ?? '';
  }
}

export function PanneauDApprobation({ approbation }: { approbation: Approbation }) {
  const { region } = useSocle();
  const courante = approbation.steps.findIndex((e) => e.status === 'pending');
  const attendue = approbation.canDecide ? approbation.steps[courante] : undefined;
  return (
    <Card className="df-approbation" size="small" title={<>Circuit d'approbation <span className="df-carte-sous-titre">{approbation.label}</span></>} extra={approbation.canDecide ? <Tag color="gold">Votre décision est attendue</Tag> : null}>
      <p className="df-discret df-approbation-depuis">« {approbation.transitionLabel} » demandé le {formaterInstant(approbation.since, region.fuseau)}</p>
      {attendue ? (
        <p className="df-approbation-etape">Étape qui vous attend : <strong>{attendue.label}</strong>{attendue.dueAt ? `, à décider avant le ${formaterInstant(attendue.dueAt, region.fuseau)}` : ''}</p>
      ) : null}
      {approbation.declaredAuthor ? (
        <p className="df-approbation-auteur">
          Ouvert par la reprise de données. Auteur d'origine déclaré par le fichier : {approbation.declaredAuthor.label}, qui ne peut pas approuver cette demande.
        </p>
      ) : null}
      <Steps
        size="small"
        current={courante === -1 ? approbation.steps.length : courante}
        items={approbation.steps.map((e) => ({ title: e.label, status: STATUTS[e.status]?.etat ?? 'wait', content: detailDEtape(e, region.fuseau) }))}
      />
    </Card>
  );
}
