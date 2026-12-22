// Notifications de l'utilisateur dans l'application : cloche avec compteur, liste, marquage comme
// lue, ouverture de l'enregistrement concerné.
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { Alert, Badge, Button, Empty, Pagination, Popover, Segmented, Spin } from 'antd';
import { BellOutlined, CheckOutlined } from '@ant-design/icons';
import { estErreurApi } from '../api/client';
import type { MetaApplication, Notification } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';
import { ecransDeLEntite } from '../modele/modele';
import { PageDErreur, sorteDe } from '../ecrans/Erreurs';
import { cles } from '../outils';

const RAFRAICHISSEMENT = 30_000;

/** Adresse de l'enregistrement concerné par une notification, ou null s'il n'y a rien à ouvrir. */
export function adresseDeNotification(meta: MetaApplication, n: Pick<Notification, 'entity' | 'record' | 'screen'>): string | null {
  if (!n.record) return null;
  const ecran = n.screen && meta.screens[n.screen] ? n.screen : n.entity ? ecransDeLEntite(meta, n.entity)[0] : undefined;
  return ecran ? adresses.enregistrement(ecran, n.record) : null;
}

function useMarquage() {
  const { api } = useSocle();
  const { cle } = useApplication();
  const memoire = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.marquerLue(id),
    onSettled: () => memoire.invalidateQueries({ queryKey: [cle, 'donnees', 'notifications'] }),
  });
}

function Element({ n, compact, fermer }: { n: Notification; compact?: boolean; fermer?: () => void }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  const naviguer = useNavigate();
  const marquage = useMarquage();
  const adresse = adresseDeNotification(meta, n);
  const ouvrir = () => {
    if (!n.read) marquage.mutate(n.id);
    fermer?.();
    if (adresse) void naviguer(adresse);
  };
  return (
    <li className={`df-notification${n.read ? '' : ' df-notification-non-lue'}`}>
      <div className="df-notification-texte">
        <div className="df-notification-sujet">
          {n.read ? null : <span className="df-point" aria-label="Non lue" role="img" />}
          {adresse ? <button type="button" className="df-lien" onClick={ouvrir}>{n.subject || n.label}</button> : <span>{n.subject || n.label}</span>}
        </div>
        {n.body && !compact ? <p className="df-notification-corps">{n.body}</p> : null}
        <span className="df-discret">{formaterInstant(n.at, region.fuseau)}</span>
      </div>
      {n.read ? null : (
        <Button type="text" size="small" icon={<CheckOutlined aria-hidden />} loading={marquage.isPending} onClick={() => marquage.mutate(n.id)} aria-label={`Marquer comme lue : ${n.subject || n.label}`}>
          {compact ? null : 'Marquer comme lue'}
        </Button>
      )}
    </li>
  );
}

/** Cloche de la barre du haut : compteur des non lues et aperçu des dernières. */
export function Cloche() {
  const { api } = useSocle();
  const { cle } = useApplication();
  const [ouverte, setOuverte] = useState(false);
  const compte = useQuery({ queryKey: cles.nombreDeNotifications(cle), queryFn: ({ signal }) => api.nombreDeNotifications(signal), refetchInterval: RAFRAICHISSEMENT });
  const dernieres = useQuery({ queryKey: cles.notifications(cle, 1, false), queryFn: ({ signal }) => api.notifications({ page: 1, size: 5 }, signal), enabled: ouverte });
  const contenu = (
    <div className="df-cloche">
      {dernieres.isPending ? <div className="df-attente"><Spin /></div> : null}
      {dernieres.isError ? <Alert type="error" title="Les notifications n'ont pas pu être lues" /> : null}
      {dernieres.data?.items.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Aucune notification" /> : null}
      <ul className="df-notifications">{dernieres.data?.items.map((n) => <Element key={n.id} n={n} compact fermer={() => setOuverte(false)} />)}</ul>
      <div className="df-cloche-pied"><Link to={adresses.notifications} onClick={() => setOuverte(false)}>Toutes les notifications</Link></div>
    </div>
  );
  return (
    <Popover trigger="click" placement="bottomRight" open={ouverte} onOpenChange={setOuverte} title="Notifications" content={contenu}>
      <Badge count={compte.data ?? 0} size="small" offset={[-4, 4]}>
        <Button type="text" className="df-entete-bouton" icon={<BellOutlined aria-hidden />} aria-label={`Notifications : ${compte.data ?? 0} non lue${(compte.data ?? 0) > 1 ? 's' : ''}`} />
      </Badge>
    </Popover>
  );
}

export function PageNotifications() {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const [page, setPage] = useState(1);
  const [nonLues, setNonLues] = useState(false);
  const taille = 20;
  const lecture = useQuery({ queryKey: cles.notifications(cle, page, nonLues), queryFn: ({ signal }) => api.notifications({ page, size: taille, unread: nonLues }, signal) });
  document.title = `Notifications — ${meta.app.label ?? meta.app.name}`;
  return (
    <div className="df-ecran">
      <div className="df-titre df-titre-1">
        <div className="df-titre-textes"><h1>Notifications</h1><p className="df-sous-titre">Ce que l'application vous a signalé</p></div>
        <div className="df-titre-actions">
          <Segmented aria-label="Notifications affichées" options={[{ value: 'toutes', label: 'Toutes' }, { value: 'nonLues', label: 'Non lues' }]} value={nonLues ? 'nonLues' : 'toutes'} onChange={(v) => { setNonLues(v === 'nonLues'); setPage(1); }} />
        </div>
      </div>
      {lecture.isPending ? <div className="df-attente"><Spin /></div> : null}
      {lecture.isError ? <Alert type="error" showIcon title="Les notifications n'ont pas pu être lues" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} /> : null}
      {lecture.data?.items.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={nonLues ? 'Aucune notification non lue' : 'Aucune notification'} /> : null}
      <ul className="df-notifications df-notifications-page">{lecture.data?.items.map((n) => <Element key={n.id} n={n} />)}</ul>
      {lecture.data && lecture.data.total > taille ? <Pagination current={page} pageSize={taille} total={lecture.data.total} showSizeChanger={false} onChange={setPage} /> : null}
    </div>
  );
}

/**
 * Adresse que porte un courriel (docs/conception-courriels.md, C4) : la notification est marquée lue, puis
 * l'enregistrement s'ouvre dans l'écran que ses droits donnent à la personne, comme un clic sur la cloche. Sans
 * enregistrement à ouvrir, la notification s'affiche seule.
 */
export function PageDUneNotification() {
  const { id = '' } = useParams();
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const lecture = useQuery({ queryKey: cles.notification(cle, id), queryFn: ({ signal }) => api.notification(id, signal), retry: false });
  const { mutate: marquer } = useMarquage();
  const marquee = useRef<string | null>(null);
  const n = lecture.data;
  useEffect(() => {
    if (!n || n.read || marquee.current === n.id) return;
    marquee.current = n.id;
    marquer(n.id);
  }, [n, marquer]);
  if (lecture.isPending) return <div className="df-attente"><Spin /></div>;
  if (lecture.isError) {
    const sorte = sorteDe(lecture.error);
    return <PageDErreur sorte={sorte} detail={sorte === 'introuvable' ? "Cette notification n'existe pas, ou elle s'adresse à une autre personne." : undefined} reessayer={sorte === 'panne' ? () => void lecture.refetch() : undefined} />;
  }
  const adresse = adresseDeNotification(meta, lecture.data);
  if (adresse) return <Navigate to={adresse} replace />;
  return (
    <div className="df-ecran">
      <div className="df-titre df-titre-1"><div className="df-titre-textes"><h1>Notification</h1></div></div>
      <ul className="df-notifications df-notifications-page"><Element n={lecture.data} /></ul>
    </div>
  );
}
