// Panneau du circuit d'approbation en cours sur un enregistrement (_approval) : étapes, statuts,
// approbateurs attendus, qui a décidé et quand.
import { Card, Steps } from 'antd';
import { FlagFilled, WarningFilled } from '@ant-design/icons';
import type { Approbation, EtapeDApprobation, StatutDEtape } from '../api/types';
import { useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';
import { anciennete, useAujourdhui } from '../rendu/aujourdhui';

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

/** « Votre décision est attendue » : en tête de la fiche, avant le circuit, pour la seule personne qui peut décider. */
export function BandeauDeDecision({ approbation }: { approbation: Approbation }) {
  const { region } = useSocle();
  const aujourdhui = useAujourdhui();
  const etape = approbation.canDecide ? approbation.steps.find((e) => e.status === 'pending') : undefined;
  if (!approbation.canDecide) return null;
  const faites = approbation.steps.filter((e) => e.status === 'approved' || e.status === 'skipped').length;
  return (
    <section className="df-decision" aria-label="Votre décision est attendue">
      <span className="df-decision-repere"><FlagFilled aria-hidden /></span>
      <div className="df-decision-textes">
        <strong>Votre décision est attendue</strong>
        {etape ? (
          <p>
            Étape qui vous attend : <strong>{etape.label}</strong> · {anciennete(etape.since ?? approbation.since, aujourdhui, region.fuseau)}
          </p>
        ) : null}
        {etape?.dueAt ? (
          <p className={etape.late ? 'df-decision-retard' : undefined}>
            {etape.late ? <WarningFilled aria-hidden /> : null}{etape.late ? 'En retard : échéance dépassée le ' : 'À décider avant le '}{formaterInstant(etape.dueAt, region.fuseau)}
          </p>
        ) : null}
      </div>
      <span className="df-decision-avancement">{faites} étape{faites > 1 ? 's' : ''} sur {approbation.steps.length}</span>
    </section>
  );
}

/** Le circuit et ses étapes. `enColonne` : à droite d'une fiche en pleine page, les étapes l'une sous l'autre. */
export function PanneauDApprobation({ approbation, enColonne = false }: { approbation: Approbation; enColonne?: boolean }) {
  const { region } = useSocle();
  const courante = approbation.steps.findIndex((e) => e.status === 'pending');
  return (
    <Card className="df-approbation" size="small" title={<>Circuit d'approbation <span className="df-carte-sous-titre">{approbation.label}</span></>}>
      <p className="df-discret df-approbation-depuis">« {approbation.transitionLabel} » demandé le {formaterInstant(approbation.since, region.fuseau)}</p>
      {approbation.declaredAuthor ? (
        <p className="df-approbation-auteur">
          Ouvert par la reprise de données. Auteur d'origine déclaré par le fichier : {approbation.declaredAuthor.label}, qui ne peut pas approuver cette demande.
        </p>
      ) : null}
      <Steps
        size="small"
        orientation={enColonne ? 'vertical' : 'horizontal'}
        current={courante === -1 ? approbation.steps.length : courante}
        items={approbation.steps.map((e) => ({ title: e.label, status: STATUTS[e.status]?.etat ?? 'wait', content: detailDEtape(e, region.fuseau) }))}
      />
    </Card>
  );
}
