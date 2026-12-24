// « Suppressions et exports » d'une entité suivie (docs/client-web.md ; maquette UX-J) : ce qui a quitté la liste,
// et ce qui en est sorti. Ouvert depuis le menu « … » de la liste, aux seuls rôles qui lisent toute l'entité.
import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams } from 'react-router';
import { Alert, Button, Pagination, Select, Skeleton, Table } from 'antd';
import { estErreurApi } from '../api/client';
import type { EntreeDeModification, MetaApplication, Reference } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';
import { ecransDeLEntite } from '../modele/modele';
import type { Regionalisation } from '../modele/valeurs';
import { cles } from '../outils';
import { retourVersLaListe } from '../rendu/etatDeListe';
import { useMedia } from '../theme/apparence';
import { PageDErreur } from './Erreurs';
import { texteDuJournal } from './Modifications';

const TAILLE = 50;
const TOUTES = 'deleted,exported';
const FORMATS: Record<string, string> = { xlsx: 'Export Excel', csv: 'Export CSV' };

/** Sorte, objet et détail d'une ligne de la page. */
export function decrireUneSortie(meta: MetaApplication, e: EntreeDeModification, region: Regionalisation): { sorte: string; quoi: string; detail: string } {
  if (e.kind === 'exported') {
    const filtres = e.filters?.length ? `filtré par ${e.filters.map((f) => f.label).join(', ')}` : '';
    const portee = [filtres, e.search ? 'avec une recherche' : ''].filter(Boolean).join(', ');
    return { sorte: FORMATS[e.format ?? ''] ?? 'Export', quoi: e.screenLabel ?? e.screen ?? '', detail: `${e.lines ?? 0} ligne${(e.lines ?? 0) > 1 ? 's' : ''}${filtres ? ` ; ${portee}` : portee ? `, ${portee}` : ', sans filtre'}` };
  }
  const valeurs = (e.values ?? []).filter((v) => !v.concealed && v.before !== null && v.before !== undefined)
    .map((v) => `${v.label} : ${texteDuJournal(meta, e.entity, v.name, v.before, region)}`);
  const cle = e.record?.key !== null && e.record?.key !== undefined && String(e.record.key) !== e.record.label ? String(e.record.key) : '';
  return { sorte: 'Suppression', quoi: e.record?.label ?? 'Élément sans nom', detail: [cle, ...valeurs].filter(Boolean).join(' · ') };
}

export function PageDesSorties() {
  const { module = '', entite: nom = '' } = useParams();
  const { cle, meta } = useApplication();
  const entite: Reference = `${module}:${nom}`;
  const definition = meta.entities[entite];
  const { state } = useLocation();
  const naviguer = useNavigate();
  const { api, region } = useSocle();
  const enCartes = useMedia('(max-width: 719px)');
  const [{ kind, page }, setLecture] = useState({ kind: TOUTES, page: 1 });
  const admise = definition?.entityChanges === true;
  const lecture = useQuery({
    queryKey: cles.sorties(cle, entite, { kind, page }),
    queryFn: ({ signal }) => api.sorties(entite, { kind, page, size: TAILLE, order: 'desc' }, signal),
    placeholderData: keepPreviousData,
    enabled: admise,
    retry: false,
  });
  const titre = `${definition?.label.plural ?? ''} : suppressions et exports`;
  const application = meta.app.label ?? meta.app.name;
  useEffect(() => { if (admise) document.title = `${titre} — ${application}`; }, [admise, application, titre]);
  if (!admise) return <PageDErreur sorte="introuvable" detail="Cette page n'existe pas, ou votre profil n'y donne pas accès." />;

  const depuis = (state as { depuis?: unknown } | null)?.depuis;
  const liste = typeof depuis === 'string' && meta.screens[depuis] ? depuis : ecransDeLEntite(meta, entite).find((ref) => meta.screens[ref]?.template === 'list');
  const revenir = () => { const r = retourVersLaListe(cle, liste!); void naviguer(r.adresse, { state: r.etat }); };

  const decrite = (e: EntreeDeModification) => decrireUneSortie(meta, e, region);
  const etiquette = (e: EntreeDeModification) => <span className={`df-sortie-sorte ${e.kind === 'deleted' ? 'is-suppression' : 'is-export'}`}>{decrite(e).sorte}</span>;
  const quoi = (e: EntreeDeModification) => { const d = decrite(e); return <><strong>{d.quoi}</strong>{d.detail ? <div className="df-discret">{d.detail}</div> : null}</>; };
  const par = (e: EntreeDeModification) => <>{e.by.label}{e.roles?.length ? <div className="df-discret">{e.roles.map((r) => r.label).join(', ')}</div> : null}</>;
  const quand = (e: EntreeDeModification) => <time dateTime={e.at}>{formaterInstant(e.at, region.fuseau)}</time>;
  const lignes = lecture.data?.items.map((e, i) => ({ ...e, rang: `${page}-${i}` })) ?? [];
  return (
    <div className="df-ecran" data-sorties={entite}>
      <div className="df-titre">
        <div className="df-titre-textes">
          <h1>{titre}</h1>
          <p className="df-sous-titre">Ce qui a quitté la liste, et ce qui en est sorti, depuis que le suivi est en place.</p>
        </div>
        {liste ? <div className="df-titre-actions"><Button onClick={revenir}>Retour à la liste</Button></div> : null}
      </div>
      <div className="df-tableau">
        <div className="df-journal-outils">
          <label><span>Montrer</span><Select aria-label="Montrer" value={kind} popupMatchSelectWidth={false} options={[{ value: TOUTES, label: 'Tout' }, { value: 'deleted', label: 'Les suppressions' }, { value: 'exported', label: 'Les exports' }]} onChange={(v: string) => setLecture({ kind: v, page: 1 })} /></label>
          <span className="df-journal-compte" role="status">{lecture.data ? `${lecture.data.total} entrée${lecture.data.total > 1 ? 's' : ''}` : ''}</span>
        </div>
        {lecture.isError ? <Alert type="error" showIcon title="Le journal n'a pas pu être lu" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />
          : lecture.isPending ? <Skeleton active paragraph={{ rows: 4 }} title={false} />
            : lignes.length === 0 ? <p className="df-journal-vide">{kind === 'exported' ? 'Aucun export consigné.' : kind === 'deleted' ? 'Aucune suppression consignée.' : 'Aucune suppression ni export consignés.'}</p>
              : enCartes ? (
                <ul className="df-cartes">
                  {lignes.map((e) => (
                    <li key={e.rang} data-sortie={e.kind}>
                      <div>{etiquette(e)}</div>
                      <div>{quoi(e)}</div>
                      <dl><div><dt>Par</dt><dd>{par(e)}</dd></div><div><dt>Quand</dt><dd>{quand(e)}</dd></div></dl>
                    </li>
                  ))}
                </ul>
              ) : (
                <Table
                  rowKey="rang"
                  size="middle"
                  dataSource={lignes}
                  pagination={false}
                  onRow={(e) => ({ 'data-sortie': e.kind }) as React.HTMLAttributes<HTMLElement>}
                  columns={[
                    { key: 'sorte', title: 'Sorte', width: 140, render: (_, e) => etiquette(e) },
                    { key: 'quoi', title: 'Quoi', render: (_, e) => quoi(e) },
                    { key: 'par', title: 'Par', render: (_, e) => par(e) },
                    { key: 'quand', title: 'Quand', width: 160, render: (_, e) => quand(e) },
                  ]}
                />
              )}
        <Pagination className="df-journal-pages" size="small" current={page} pageSize={TAILLE} total={lecture.data?.total ?? 0} hideOnSinglePage showSizeChanger={false} onChange={(p) => setLecture((l) => ({ ...l, page: p }))} />
      </div>
    </div>
  );
}
