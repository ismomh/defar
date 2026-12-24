// Panneau « Historique » d'un enregistrement dont l'entité a un cycle de vie (docs/client-web.md,
// « Historique ») : les actes du cycle de vie (création, transitions, décisions d'étape, clôtures de
// circuit), avec les libellés et les personnes figés au moment de l'acte. Le journal est lu à
// l'ouverture du panneau, pas avec l'enregistrement. À qui lit aussi les modifications de l'enregistrement
// (clé changes de l'entité), un second onglet les montre (Modifications.tsx, maquette UX-J).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Collapse, Empty, Pagination, Skeleton, Tabs } from 'antd';
import { estErreurApi } from '../api/client';
import type { EntreeDHistorique, MetaApplication, Reference } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { texteDeValeur, type Regionalisation } from '../modele/valeurs';
import { cles } from '../outils';
import { CorpsDEntree, JournalDesModifications, personneEtQualite } from './Modifications';

export const TAILLE_DE_L_HISTORIQUE = 50;

const ISSUES_D_ETAPE: Record<string, string> = { approved: 'approuvée', rejected: 'rejetée', skipped: 'passée (non requise)' };
const ISSUES_DE_CIRCUIT: Record<string, string> = { approved: 'approuvé', rejected: 'rejeté', cancelled: 'annulé' };

/**
 * Phrase d'une entrée, avec ses libellés figés. Une clôture porte le libellé de son circuit ; à défaut (entrée
 * reconstituée qui ne l'aurait pas), on le prend dans les entrées d'étape du même tour (run) de la page.
 */
export function phraseDeLEntree(entree: EntreeDHistorique, voisines: readonly EntreeDHistorique[] = []): string {
  switch (entree.kind) {
    case 'created':
      // Création par une reprise de données : la reprise et l'état écrit (sans transition).
      if (entree.source === 'import') return `Créée par reprise « ${entree.importLabel ?? entree.import ?? ''} »${entree.toLabel ?? entree.to ? ` : état ${entree.toLabel ?? entree.to}` : ''}`;
      return 'Création';
    case 'transition':
      return `« ${entree.transitionLabel ?? entree.transition} » : ${entree.fromLabel ?? entree.from} → ${entree.toLabel ?? entree.to}`;
    case 'migrated':
      return `Mise à jour de l'application : l'état « ${entree.fromLabel ?? entree.from} » devient « ${entree.toLabel ?? entree.to} »`;
    case 'step': {
      const circuit = entree.circuitLabel ? ` (${entree.circuitLabel})` : '';
      return `Étape « ${entree.stepLabel ?? entree.step ?? `n° ${entree.rank}`} »${circuit} ${ISSUES_D_ETAPE[entree.outcome ?? ''] ?? entree.outcome ?? ''}`.trim();
    }
    case 'closed': {
      const libelle = entree.circuitLabel ?? voisines.find((e) => e.kind === 'step' && e.run === entree.run && e.circuitLabel)?.circuitLabel;
      const nom = libelle ? `« ${libelle} »` : '';
      const issue = ISSUES_DE_CIRCUIT[entree.outcome ?? ''] ?? entree.outcome ?? '';
      if (entree.closedBy === 'deleted') return `Circuit ${nom} annulé : l'enregistrement est supprimé`.replace('  ', ' ');
      if (entree.closedBy === 'update') return `Circuit ${nom} annulé : l'application a été mise à jour`.replace('  ', ' ');
      return `Circuit ${nom} clos : ${issue}`.replace('  ', ' ');
    }
    default:
      return String((entree as { kind?: unknown }).kind ?? '');
  }
}

/** Valeurs lisibles d'une entrée (attributs exigés d'une transition, valeurs d'un accord), « Libellé : valeur ». */
export function valeursDeLEntree(meta: MetaApplication, entite: Reference, entree: EntreeDHistorique, region: Regionalisation): string[] {
  const membres = meta.entities[entite]?.members ?? {};
  return Object.entries(entree.values ?? {})
    .map(([nom, v]) => {
      const membre = membres[nom] ?? null;
      const texte = texteDeValeur(meta, membre, v, region);
      return texte === '' ? null : `${membre?.label ?? nom} : ${texte}`;
    })
    .filter((x): x is string => x !== null);
}

export function PanneauDHistorique({ entite, id, version, ouvertDOffice = false }: { entite: Reference; id: string; version?: number; ouvertDOffice?: boolean }) {
  const [ouvert, setOuvert] = useState(ouvertDOffice);
  return (
    <Collapse
      className="df-historique"
      size="small"
      activeKey={ouvert ? ['historique'] : []}
      onChange={(cles) => setOuvert((Array.isArray(cles) ? cles : [cles]).includes('historique'))}
      items={[{ key: 'historique', label: 'Historique', children: ouvert ? <JournalDeLEnregistrement entite={entite} id={id} version={version} /> : null }]}
    />
  );
}

/**
 * Suivi d'un enregistrement dont la personne lit les modifications : onglets « Historique » (s'il a un cycle de vie)
 * et « Modifications ». replie : fermé au départ, quand le panneau précède la fiche (maître-détail, assistant).
 */
export function PanneauDeSuivi({ entite, id, version, avecHistorique, replie = false }: { entite: Reference; id: string; version?: number; avecHistorique: boolean; replie?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  const onglets = (
    <Tabs
      className="df-suivi-onglets"
      destroyOnHidden
      items={[
        ...(avecHistorique ? [{ key: 'historique', label: 'Historique', children: <div className="df-suivi-corps"><JournalDeLEnregistrement entite={entite} id={id} version={version} /></div> }] : []),
        { key: 'modifications', label: 'Modifications', children: <div className="df-suivi-corps"><JournalDesModifications entite={entite} id={id} version={version} /></div> },
      ]}
    />
  );
  if (!replie) return <section className="df-historique df-suivi" aria-label={avecHistorique ? 'Historique et modifications' : 'Modifications'}>{onglets}</section>;
  return (
    <Collapse
      className="df-historique"
      size="small"
      activeKey={ouvert ? ['suivi'] : []}
      onChange={(cles) => setOuvert((Array.isArray(cles) ? cles : [cles]).includes('suivi'))}
      items={[{ key: 'suivi', label: avecHistorique ? 'Historique et modifications' : 'Modifications', children: ouvert ? onglets : null }]}
    />
  );
}

function JournalDeLEnregistrement({ entite, id, version }: { entite: Reference; id: string; version?: number }) {
  const { api, region } = useSocle();
  const { cle, meta } = useApplication();
  const [page, setPage] = useState(1);
  const lecture = useQuery({
    // La version de l'enregistrement relit le journal après une transition ou une décision.
    queryKey: [...cles.historique(cle, entite, id, page), version ?? null],
    queryFn: ({ signal }) => api.historique(entite, id, { page, size: TAILLE_DE_L_HISTORIQUE }, signal),
    retry: false,
  });
  if (lecture.isError) {
    return <Alert type="error" showIcon title="L'historique n'a pas pu être lu" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />;
  }
  if (lecture.isPending) return <Skeleton active paragraph={{ rows: 3 }} title={false} />;
  const { items, total } = lecture.data;
  if (!items.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Aucun acte consigné : l'enregistrement a été chargé avec ses données." />;
  return (
    <>
      <ol className="df-historique-liste">
        {items.map((entree, i) => {
          const valeurs = valeursDeLEntree(meta, entite, entree, region);
          return (
            <li key={`${page}-${i}`} className="df-historique-entree" data-kind={entree.kind} data-outcome={entree.outcome}>
              <CorpsDEntree quoi={phraseDeLEntree(entree, items)} quand={entree.at} qualite={personneEtQualite(entree)}>
                {valeurs.length ? <ul className="df-historique-valeurs">{valeurs.map((v) => <li key={v}>{v}</li>)}</ul> : null}
              </CorpsDEntree>
            </li>
          );
        })}
      </ol>
      <Pagination size="small" current={page} pageSize={TAILLE_DE_L_HISTORIQUE} total={total} hideOnSinglePage showSizeChanger={false} onChange={setPage} />
    </>
  );
}
