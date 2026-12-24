// « Mes tâches » : les étapes d'approbation qui attendent l'utilisateur. Une tâche ouvre
// l'enregistrement dans l'écran indiqué, où se trouvent les boutons de décision.
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Alert, App, Button, Checkbox, Empty, Pagination, Table, Tag, Tooltip } from 'antd';
import { estErreurApi } from '../api/client';
import type { Enregistrement, MetaApplication, Reference, Tache } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';
import { compter, DOSSIERS_AU_PLUS, parPaquets, repartir, transitionsGroupees, type ActionGroupee } from '../modele/actionsGroupees';
import { ecransDeLEntite } from '../modele/modele';
import { cles } from '../outils';
import { ActionsGroupees } from '../rendu/ActionsGroupees';
import { useSelection } from '../rendu/selection';
import { anciennete, useAujourdhui } from '../rendu/aujourdhui';
import { BandeauDesRemplacements } from './BandeauDesRemplacements';
import { useMedia } from '../theme/apparence';

/** Adresse où traiter une tâche : l'écran indiqué par le serveur, à défaut un formulaire de l'entité. */
export function adresseDeTache(meta: MetaApplication, tache: Pick<Tache, 'entity' | 'record' | 'screen'>): string | null {
  const ecran = tache.screen && meta.screens[tache.screen] ? tache.screen : ecransDeLEntite(meta, tache.entity)[0];
  return ecran ? adresses.enregistrement(ecran, tache.record.id) : null;
}

/** Décisions d'une tâche que l'analyste permet sur plusieurs dossiers : l'accord, puis le refus. */
export function decisionsGroupees(meta: MetaApplication, t: Pick<Tache, 'entity' | 'transition' | 'reject'>): ReturnType<typeof transitionsGroupees> {
  const permises = transitionsGroupees(meta, t.entity);
  return [t.transition, t.reject].flatMap((id) => permises.filter(({ transition }) => transition.id === id));
}

const INDIVIDUELLE = 'Cette décision se prend dossier par dossier';

/** Dossiers cochés de « Mes tâches » : ils peuvent être de plusieurs objets, donc un bouton par décision et par objet. */
function useDossiersCoches(taches: Tache[], enCartes: boolean) {
  const { api } = useSocle();
  const { meta } = useApplication();
  const { message } = App.useApp();
  const [demandees, setDemandees] = useState(false);
  const [occupee, suivre] = useState(false);
  const selection = useSelection('taches', taches, () => { message.info(`${DOSSIERS_AU_PLUS} tâches au plus : traitez-les, puis continuez`); });
  const groupables = taches.filter((t) => decisionsGroupees(meta, t).length > 0);
  const permis = groupables.length > 0 || selection.dossiers.length > 0;
  const cases = permis && (!enCartes || demandees);

  const parAction = new Map<string, ActionGroupee>();
  for (const t of selection.dossiers) {
    for (const { transition, workflow } of decisionsGroupees(meta, t)) {
      const cle = `${t.entity}|${transition.id}`;
      const a = parAction.get(cle) ?? { cle, entite: t.entity, transition, definitive: workflow.final.includes(transition.to), possibles: [], laisses: [] };
      // Attendue deux fois sur le même dossier (en son nom et en remplacement) : une seule décision part.
      if (!a.possibles.some((d) => d.id === t.record.id)) a.possibles.push({ id: t.record.id, nom: t.record._display });
      parAction.set(cle, a);
    }
  }
  const lireLesDossiers = async (entite: Reference, ids: string[]): Promise<Enregistrement[]> => (
    await Promise.all(parPaquets(ids).map((paquet) => api.lister(entite, { page: 1, size: DOSSIERS_AU_PLUS, filter: { in: [{ var: 'id' }, paquet] } })))
  ).flatMap((p) => p.items);
  const tachesDe = (entite: Reference, ids: string[]) => selection.dossiers.filter((t) => t.entity === entite && ids.includes(t.record.id)).map((t) => t.id);

  return {
    permis, cases, occupee, suivre, selection, groupables,
    actions: [...parAction.values()].sort((a, b) => Number(a.transition.reject ?? false) - Number(b.transition.reject ?? false)),
    montrer: () => { if (cases) selection.vider(); setDemandees(!demandees); },
    // Une tâche ne dit ni la version ni les droits du dossier : on les lit au moment de confirmer.
    preparer: async (a: ActionGroupee): Promise<ActionGroupee> => {
      const lus = await lireLesDossiers(a.entite, a.possibles.map((d) => d.id));
      const caches = a.possibles.filter((d) => !lus.some((e) => e.id === d.id)).map((d) => ({ ...d, motif: "Ce dossier ne vous est plus visible" }));
      const { possibles, laisses } = repartir(lus, a.transition.id);
      return { ...a, possibles, laisses: [...laisses, ...caches] };
    },
    fait: (a: ActionGroupee, id: string) => selection.retirer(tachesDe(a.entite, [id])),
    finir: async (a: ActionGroupee, ids: string[]) => {
      if (ids.length === 0) return;
      try {
        // Une tâche décidée par quelqu'un d'autre n'est plus là : elle ne reste pas cochée.
        const restantes = await api.taches({ page: 1, size: DOSSIERS_AU_PLUS });
        if (restantes.total <= DOSSIERS_AU_PLUS) selection.actualiser(tachesDe(a.entite, ids), restantes.items);
      } catch { /* tâches injoignables : ce qui était coché le reste */ }
    },
  };
}

export function PageTaches() {
  const { api, region } = useSocle();
  const { cle, meta } = useApplication();
  const naviguer = useNavigate();
  const aujourdhui = useAujourdhui();
  const [page, setPage] = useState(1);
  const taille = 20;
  const lecture = useQuery({ queryKey: cles.taches(cle, page), queryFn: ({ signal }) => api.taches({ page, size: taille }, signal) });
  const enCartes = useMedia('(max-width: 719px)');
  const taches = lecture.data?.items ?? [];
  // Colonnes facultatives : seulement si une tâche de la page a de quoi les remplir.
  const avecStructure = taches.some((t) => t.structure);
  const avecEcheance = taches.some((t) => t.dueAt);
  const pagination = { current: page, pageSize: taille, total: lecture.data?.total ?? 0, hideOnSinglePage: true, showSizeChanger: false, onChange: setPage };
  const videe = lecture.data !== undefined && taches.length === 0 && lecture.data.total > 0 && page > 1;
  useEffect(() => { if (videe) setPage(Math.max(1, Math.ceil(lecture.data!.total / taille))); }, [lecture.data, videe]);
  const choix = useDossiersCoches(taches, enCartes);
  const caseDe = (t: Tache): ReactNode => {
    const possible = choix.groupables.includes(t);
    const coche = <Checkbox className="df-case-de-ligne" checked={choix.selection.a(t.id)} disabled={!possible || choix.occupee} aria-label={`Sélectionner ${t.record._display}`} aria-description={possible ? undefined : INDIVIDUELLE} onChange={(e) => choix.selection.basculer(t, choix.groupables, (e.nativeEvent as MouseEvent).shiftKey === true)} />;
    return possible ? coche : <Tooltip title={INDIVIDUELLE}><span tabIndex={0}>{coche}</span></Tooltip>;
  };
  const cochees = choix.groupables.filter((t) => choix.selection.a(t.id)).length;
  const toutes = cochees > 0 && cochees === choix.groupables.length;
  const classe = (t: Tache) => (choix.selection.a(t.id) ? 'df-ligne-cochee' : '');
  const nature = (t: Tache) => meta.entities[t.entity]?.label.singular ?? '';
  const titre = (t: Tache) => {
    const adresse = adresseDeTache(meta, t);
    return adresse ? <Link className="df-lien-de-ligne" to={adresse}>{t.record._display}</Link> : <>{t.record._display}<div className="df-discret">Aucun écran de votre profil ne montre cette demande.</div></>;
  };
  const echeance = (t: Tache) => (t.dueAt ? <>{formaterInstant(t.dueAt, region.fuseau)}{t.late ? <div><Tag color="red">En retard</Tag></div> : null}</> : null);
  const depuis = (t: Tache) => <>{formaterInstant(t.since, region.fuseau)}<div className="df-discret">{anciennete(t.since, aujourdhui, region.fuseau)}</div></>;
  const etape = (t: Tache) => <>{t.step}{t.onBehalfOf ? <div className="df-discret">En remplacement de {t.onBehalfOf.label}</div> : null}</>;
  document.title = `Mes tâches — ${meta.app.label ?? meta.app.name}`;
  return (
    <div className="df-ecran">
      <div className="df-titre df-titre-1">
        <div className="df-titre-textes"><h1>Mes tâches</h1><p className="df-sous-titre">Les demandes qui attendent votre décision, les plus anciennes d'abord</p></div>
      </div>
      <BandeauDesRemplacements />
      {lecture.isError ? (
        <Alert type="error" showIcon title="Les tâches n'ont pas pu être lues" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />
      ) : (
        <>
        {enCartes && choix.permis ? <div className="df-barre-de-taches"><Button aria-pressed={choix.cases} onClick={choix.montrer}>{choix.cases ? 'Terminer' : 'Sélectionner'}</Button></div> : null}
        <div className="df-tableau">{enCartes && taches.length > 0 ? (
          <>
            <ul className="df-cartes">
              {taches.map((t) => (
                <li key={t.id} className={classe(t)}>
                  <div className="df-carte-de-ligne-tete">{choix.cases ? caseDe(t) : null}<div className="df-carte-de-ligne-nom">{titre(t)}</div></div>
                  <dl>
                    <div><dt>Nature</dt><dd>{nature(t)}</dd></div>
                    {t.structure ? <div><dt>Structure</dt><dd>{t.structure._display}</dd></div> : null}
                    <div><dt>Étape qui vous attend</dt><dd>{etape(t)}</dd></div>
                    <div><dt>Décision attendue</dt><dd>{t.transitionLabel}</dd></div>
                    <div><dt>En attente depuis</dt><dd>{depuis(t)}</dd></div>
                    {t.dueAt ? <div><dt>Échéance</dt><dd>{echeance(t)}</dd></div> : null}
                  </dl>
                </li>
              ))}
            </ul>
            <Pagination className="df-liste-pages" size="small" {...pagination} />
          </>
        ) : (
          <Table<Tache>
            rowKey="id"
            size="middle"
            loading={lecture.isPending}
            dataSource={taches}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: lecture.isPending ? ' ' : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Aucune tâche en attente" /> }}
            pagination={pagination}
            rowClassName={classe}
            columns={[
              ...(choix.cases ? [{
                key: 'cases',
                title: <Checkbox checked={toutes} indeterminate={cochees > 0 && !toutes} disabled={choix.occupee} aria-label="Sélectionner les tâches affichées" onChange={() => choix.selection.poser(choix.groupables, !toutes)} />,
                width: 40,
                className: 'df-colonne-de-cases',
                render: (_: unknown, t: Tache) => caseDe(t),
              }] : []),
              { key: 'objet', title: 'Demande', render: (_, t) => <>{titre(t)}<div className="df-discret">{nature(t)}</div></> },
              ...(avecStructure ? [{ key: 'structure', title: 'Structure', render: (_: unknown, t: Tache) => t.structure?._display ?? '' }] : []),
              { key: 'etape', title: 'Étape qui vous attend', render: (_, t) => etape(t) },
              { key: 'action', title: 'Décision attendue', render: (_, t) => t.transitionLabel },
              { key: 'depuis', title: 'En attente depuis', render: (_, t) => depuis(t) },
              ...(avecEcheance ? [{ key: 'echeance', title: 'Échéance', render: (_: unknown, t: Tache) => echeance(t) }] : []),
              {
                key: 'ouvrir',
                title: <span className="df-masque">Ouvrir</span>,
                align: 'right',
                render: (_, t) => {
                  const adresse = adresseDeTache(meta, t);
                  return adresse ? <Button size="small" onClick={() => void naviguer(adresse)} aria-label={`Traiter : ${t.record._display}`}>Traiter</Button> : null;
                },
              },
            ]}
          />
        )}</div>
        <ActionsGroupees
          nombre={choix.selection.dossiers.length}
          actions={choix.actions}
          libelle={(a) => `${a.transition.label}${a.transition.requires?.length ? '…' : ''} · ${compter(meta, a.entite, a.possibles.length)}`}
          preparer={choix.preparer}
          vider={choix.selection.vider}
          fait={choix.fait}
          finir={choix.finir}
          suivre={choix.suivre}
          gardee={false}
        />
        </>
      )}
    </div>
  );
}
