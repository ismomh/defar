// « Mes tâches » : les étapes d'approbation qui attendent l'utilisateur. Une tâche ouvre
// l'enregistrement dans l'écran indiqué, où se trouvent les boutons de décision.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Alert, Button, Empty, Table, Tag } from 'antd';
import { estErreurApi } from '../api/client';
import type { MetaApplication, Tache } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';
import { ecransDeLEntite } from '../modele/modele';
import { cles } from '../outils';

/** Adresse où traiter une tâche : l'écran indiqué par le serveur, à défaut un formulaire de l'entité. */
export function adresseDeTache(meta: MetaApplication, tache: Pick<Tache, 'entity' | 'record' | 'screen'>): string | null {
  const ecran = tache.screen && meta.screens[tache.screen] ? tache.screen : ecransDeLEntite(meta, tache.entity)[0];
  return ecran ? adresses.enregistrement(ecran, tache.record.id) : null;
}

export function PageTaches() {
  const { api, region } = useSocle();
  const { cle, meta } = useApplication();
  const naviguer = useNavigate();
  const [page, setPage] = useState(1);
  const taille = 20;
  const lecture = useQuery({ queryKey: cles.taches(cle, page), queryFn: ({ signal }) => api.taches({ page, size: taille }, signal) });
  document.title = `Mes tâches — ${meta.app.label ?? meta.app.name}`;
  return (
    <div className="df-ecran">
      <div className="df-titre df-titre-1">
        <div className="df-titre-textes"><h1>Mes tâches</h1><p className="df-sous-titre">Les demandes qui attendent votre décision, les plus anciennes d'abord</p></div>
      </div>
      {lecture.isError ? (
        <Alert type="error" showIcon title="Les tâches n'ont pas pu être lues" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />
      ) : (
        <div className="df-tableau"><Table<Tache>
          rowKey="id"
          size="middle"
          loading={lecture.isPending}
          dataSource={lecture.data?.items ?? []}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: lecture.isPending ? ' ' : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Aucune tâche en attente" /> }}
          pagination={{ current: page, pageSize: taille, total: lecture.data?.total ?? 0, hideOnSinglePage: true, showSizeChanger: false, onChange: setPage }}
          columns={[
            {
              key: 'objet',
              title: 'Demande',
              render: (_, t) => {
                const adresse = adresseDeTache(meta, t);
                return adresse ? <Link className="df-lien-de-ligne" to={adresse}>{t.record._display}</Link> : t.record._display;
              },
            },
            { key: 'entite', title: 'Nature', render: (_, t) => meta.entities[t.entity]?.label.singular ?? '' },
            { key: 'etape', title: 'Étape', dataIndex: 'step' },
            { key: 'action', title: 'Décision attendue', render: (_, t) => t.transitionLabel },
            { key: 'depuis', title: 'En attente depuis', render: (_, t) => <>{formaterInstant(t.since, region.fuseau)}{t.late ? <Tag className="df-retard" color="red">En retard</Tag> : null}</> },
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
        /></div>
      )}
    </div>
  );
}
