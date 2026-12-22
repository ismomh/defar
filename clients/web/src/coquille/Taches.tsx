// « Mes tâches » : les étapes d'approbation qui attendent l'utilisateur. Une tâche ouvre
// l'enregistrement dans l'écran indiqué, où se trouvent les boutons de décision.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Alert, Button, Empty, Pagination, Table, Tag } from 'antd';
import { estErreurApi } from '../api/client';
import type { MetaApplication, Tache } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';
import { ecransDeLEntite } from '../modele/modele';
import { cles } from '../outils';
import { anciennete, useAujourdhui } from '../rendu/aujourdhui';
import { BandeauDesRemplacements } from './BandeauDesRemplacements';
import { useMedia } from '../theme/apparence';

/** Adresse où traiter une tâche : l'écran indiqué par le serveur, à défaut un formulaire de l'entité. */
export function adresseDeTache(meta: MetaApplication, tache: Pick<Tache, 'entity' | 'record' | 'screen'>): string | null {
  const ecran = tache.screen && meta.screens[tache.screen] ? tache.screen : ecransDeLEntite(meta, tache.entity)[0];
  return ecran ? adresses.enregistrement(ecran, tache.record.id) : null;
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
  const nature = (t: Tache) => meta.entities[t.entity]?.label.singular ?? '';
  const titre = (t: Tache) => {
    const adresse = adresseDeTache(meta, t);
    return adresse ? <Link className="df-lien-de-ligne" to={adresse}>{t.record._display}</Link> : <>{t.record._display}<div className="df-discret">Aucun écran de votre profil ne montre cette demande.</div></>;
  };
  const echeance = (t: Tache) => (t.dueAt ? <>{formaterInstant(t.dueAt, region.fuseau)}{t.late ? <div><Tag color="red">En retard</Tag></div> : null}</> : null);
  const depuis = (t: Tache) => <span title={formaterInstant(t.since, region.fuseau)}>{formaterInstant(t.since, region.fuseau)}<span className="df-discret"> · {anciennete(t.since, aujourdhui, region.fuseau)}</span></span>;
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
        <div className="df-tableau">{enCartes && taches.length > 0 ? (
          <>
            <ul className="df-cartes">
              {taches.map((t) => (
                <li key={t.id}>
                  <div className="df-carte-de-ligne-tete">{titre(t)}</div>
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
            columns={[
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
      )}
    </div>
  );
}
