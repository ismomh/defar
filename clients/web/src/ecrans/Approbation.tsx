// Panneau du circuit d'approbation en cours sur un enregistrement (_approval) : étapes, statuts,
// approbateurs attendus, qui a décidé et quand.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Card, Steps } from 'antd';
import { FlagFilled, WarningFilled } from '@ant-design/icons';
import type { Acteur, Approbation, EtapeDApprobation, StatutDEtape, TransitionDeWorkflow } from '../api/types';
import { Link } from 'react-router';
import { adresses, useSocle } from '../contexte';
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

/**
 * À quelle étape la personne est attendue, et à la place de qui (docs/conception-remplacements.md, D9) : son nom propre
 * l'emporte sur un remplacement. null si le circuit n'attend pas sa décision.
 */
export function titreDe(approbation: Approbation, login: string | null): { etape: EtapeDApprobation; pour: Acteur | null } | null {
  if (!approbation.canDecide) return null;
  const attendues = approbation.steps.filter((e) => e.status === 'pending');
  const enPropre = attendues.find((e) => e.approvers?.some((a) => a.login === login));
  if (enPropre) return { etape: enPropre, pour: null };
  for (const etape of attendues) {
    const absent = etape.approvers?.find((a) => a.replacedBy?.some((r) => r.login === login));
    if (absent) return { etape, pour: absent };
  }
  return attendues[0] ? { etape: attendues[0], pour: null } : null;
}

/**
 * Ce qu'une action vient de faire, à la suite de son nom. Un accord se dit à qui décide une étape ; qui dépose une
 * demande ouvre le circuit : on lui dit qui doit décider, pas qu'il a donné son accord.
 */
export function bilanDe(transition: string, avant: Approbation | null, apres: Approbation | null): string {
  if (!apres) return 'action enregistrée';
  if (avant?.transition === transition) return 'votre accord est enregistré';
  if (avant) return 'action enregistrée';
  const attendus = [...new Set(apres.steps.filter((e) => e.status === 'pending').flatMap((e) => (e.approvers?.length ? e.approvers.map((a) => a.label) : [e.label])))];
  return attendus.length ? `c'est fait. Décision attendue de ${attendus.slice(0, 3).join(', ')}${attendus.length > 3 ? '…' : ''}` : 'action enregistrée';
}

/**
 * La personne est attendue en son nom, mais elle a déjà décidé une étape de ce tour en remplacement : une autre doit
 * décider (D9). Rend la personne qu'elle remplaçait, ou null.
 */
export function dejaDecideePour(approbation: Approbation, login: string | null): Acteur | null {
  if (approbation.canDecide || !login) return null;
  if (!approbation.steps.some((e) => e.status === 'pending' && e.approvers?.some((a) => a.login === login))) return null;
  return approbation.steps.find((e) => e.by?.login === login && e.onBehalfOf)?.onBehalfOf ?? null;
}

/** À qui s'adresser quand une personne attendue est absente : « Remplaçant : … », avec le nom de l'absent s'ils sont plusieurs. */
export function remplacantsDEtape(etape: EtapeDApprobation): string[] {
  const attendus = etape.status === 'pending' ? etape.approvers ?? [] : [];
  return attendus.filter((a) => a.replacedBy?.length).map((a) => {
    const noms = a.replacedBy!.map((r) => r.label).join(', ');
    return `Remplaçant${a.replacedBy!.length > 1 ? 's' : ''}${attendus.length > 1 ? ` de ${a.label}` : ''} : ${noms}`;
  });
}

/** Ce qu'on sait d'une étape, en une phrase. */
export function detailDEtape(etape: EtapeDApprobation, fuseau: string): string {
  const quand = (instant: string | undefined) => (instant ? formaterInstant(instant, fuseau) : '');
  switch (etape.status) {
    case 'approved':
    case 'rejected': {
      const verbe = etape.status === 'approved' ? 'Approuvée' : 'Rejetée';
      return `${verbe}${etape.by ? ` par ${etape.by.label}` : ''}${etape.onBehalfOf ? `, en remplacement de ${etape.onBehalfOf.label}` : ''}${etape.at ? `${etape.onBehalfOf ? ',' : ''} le ${quand(etape.at)}` : ''}`;
    }
    case 'pending': {
      const noms = (etape.approvers ?? []).map((a) => a.label).join(', ');
      const depuis = etape.since ? `, depuis le ${quand(etape.since)}` : '';
      // Liste servie mais vide : personne ne peut décider, l'étape est bloquée. Mieux vaut le dire.
      if (Array.isArray(etape.approvers) && etape.approvers.length === 0) return `Bloquée : aucun approbateur ne peut décider${depuis}`;
      return `${noms ? `En attente de ${noms}` : 'En attente de décision'}${depuis}`;
    }
    case 'waiting':
      return etape.expected === false ? 'Pas nécessaire ici' : STATUTS.waiting.libelle;
    default:
      return STATUTS[etape.status]?.libelle ?? '';
  }
}

/**
 * Décisions qu'un remplaçant peut prendre et que l'écran ne lui offre pas : le remplacement ne donne pas les écrans de la
 * personne absente (D1), et le sien peut n'avoir ni l'accord ni le refus.
 */
export function decisionsSansBouton(approbation: Approbation, login: string | null, transitions: TransitionDeWorkflow[], permises: readonly string[], placees: ReadonlySet<string>): TransitionDeWorkflow[] {
  if (!titreDe(approbation, login)?.pour) return [];
  const accord = transitions.filter((t) => t.id === approbation.transition);
  return [...accord, ...transitions.filter((t) => t.reject)].filter((t) => permises.includes(t.id) && !placees.has(t.id));
}

/** « Votre décision est attendue » : en tête de la fiche, avant le circuit, pour la seule personne qui peut décider. */
export function BandeauDeDecision({ approbation, login, actions }: { approbation: Approbation; login: string | null; actions?: ReactNode }) {
  const { region } = useSocle();
  const aujourdhui = useAujourdhui();
  const { etape, pour } = titreDe(approbation, login) ?? { etape: undefined, pour: null };
  const deja = dejaDecideePour(approbation, login);
  if (deja) {
    return (
      <section className="df-decision is-bloquee" aria-label="Une autre personne doit décider">
        <span className="df-decision-repere"><WarningFilled aria-hidden /></span>
        <div className="df-decision-textes">
          <strong>Une autre personne doit décider cette étape</strong>
          <p>Vous avez déjà décidé une étape de cette demande en remplacement de {deja.label}.</p>
          <Link className="df-decision-lien" to={adresses.nommerUnRemplacant}>Nommer un remplaçant</Link>
        </div>
      </section>
    );
  }
  if (!approbation.canDecide) return null;
  // Une étape dont cette demande n'a pas besoin ne compte pas dans le chemin qui reste.
  const faites = approbation.steps.filter((e) => e.status === 'approved' || e.status === 'skipped').length;
  const enTout = approbation.steps.filter((e) => e.expected !== false).length;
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
        {pour ? <p className="df-decision-remplacement">Vous décidez <strong>en remplacement de {pour.label}</strong>. La décision sera enregistrée à votre nom.</p> : null}
        {actions ? <div className="df-actions df-decision-action">{actions}</div> : null}
        {etape?.dueAt ? (
          <p className={etape.late ? 'df-decision-retard' : undefined}>
            {etape.late ? <WarningFilled aria-hidden /> : null}{etape.late ? 'En retard : échéance dépassée le ' : 'À décider avant le '}{formaterInstant(etape.dueAt, region.fuseau)}
          </p>
        ) : null}
      </div>
      <span className="df-decision-avancement">{faites} étape{faites > 1 ? 's' : ''} sur {enTout}</span>
    </section>
  );
}

/** En dessous, le nom d'une étape et de qui décide se coupe. */
const LARGEUR_D_UNE_ETAPE = 190;

/** Le circuit et ses étapes. `enColonne` : à droite d'une fiche en pleine page, les étapes l'une sous l'autre. */
export function PanneauDApprobation({ approbation, login, enColonne = false }: { approbation: Approbation; login: string | null; enColonne?: boolean }) {
  const { region } = useSocle();
  const titre = titreDe(approbation, login);
  const detail = (e: EtapeDApprobation) => {
    // Le remplaçant lit sa propre place dans le circuit ; les autres, à qui s'adresser.
    if (titre?.pour && titre.etape === e) return `Étape qui vous attend, en remplacement de ${titre.pour.label}${e.since ? `, depuis le ${formaterInstant(e.since, region.fuseau)}` : ''}`;
    return <>{detailDEtape(e, region.fuseau)}{remplacantsDEtape(e).map((r) => <span key={r} className="df-etape-remplacant">{r}</span>)}</>;
  };
  // Dans une fiche étroite, à côté de sa liste, des étapes de front couperaient leurs mots : elles se lisent de haut en bas.
  const cadre = useRef<HTMLDivElement>(null);
  const [etroit, setEtroit] = useState(false);
  const nombre = approbation.steps.length;
  useLayoutEffect(() => {
    const c = cadre.current;
    if (!c) return undefined;
    const mesurer = () => { if (c.clientWidth) setEtroit(c.clientWidth < nombre * LARGEUR_D_UNE_ETAPE); };
    mesurer();
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(c);
    return () => observateur.disconnect();
  }, [nombre]);
  const courante = approbation.steps.findIndex((e) => e.status === 'pending');
  return (
    <Card className="df-approbation" size="small" title={<>Circuit d'approbation <span className="df-carte-sous-titre">{approbation.label}</span></>}>
      <p className="df-discret df-approbation-depuis">« {approbation.transitionLabel} » demandé le {formaterInstant(approbation.since, region.fuseau)}</p>
      {approbation.declaredAuthor ? (
        <p className="df-approbation-auteur">
          Ouvert par la reprise de données. Auteur d'origine déclaré par le fichier : {approbation.declaredAuthor.label}, qui ne peut pas approuver cette demande.
        </p>
      ) : null}
      <div ref={cadre}>
        <Steps
          size="small"
          responsive={false}
          orientation={enColonne || etroit ? 'vertical' : 'horizontal'}
          current={courante === -1 ? approbation.steps.length : courante}
          items={approbation.steps.map((e) => ({ title: e.label, status: STATUTS[e.status]?.etat ?? 'wait', content: detail(e) }))}
        />
      </div>
    </Card>
  );
}
