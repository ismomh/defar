// Page « Reprise de données » (docs/conception-reprise.md, décision 12 ; docs/client-web.md, « Reprise de
// données ») : hors de toute fonctionnalité, ouverte à qui a au moins une reprise permise (imports de
// /api/meta/session). Elle liste les reprises permises et l'état de la fenêtre, reçoit un fichier, montre le
// compte rendu du contrôle à blanc, puis propose « Appliquer » quand il n'a aucun refus, avec le même fichier.
// Elle montre le journal des lots de chaque reprise.
import { useEffect, useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Collapse, Empty, Popconfirm, Segmented, Skeleton, Table, Tag } from 'antd';
import { estErreurApi } from '../api/client';
import type { CompteRenduDeLot, FiltreDuCompteRendu, IssueDeLigne, LigneDeLot, LotDeReprise, Reprise } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { PageDErreur } from '../ecrans/Erreurs';
import { formaterInstant } from '../formats/dates';
import { applicable, fichiersAcceptes, libelleDuStatut, phraseDuLot, texteDeLaFenetre, texteDeLaLigne, texteDesComptes } from '../modele/reprise';
import { cles } from '../outils';

const ISSUES: Record<IssueDeLigne, string> = { created: 'Créée', updated: 'Mise à jour', unchanged: 'Inchangée', rejected: 'Refusée' };
const FILTRES: { value: FiltreDuCompteRendu; label: string }[] = [
  { value: 'rejected', label: 'Refusées' },
  { value: 'warnings', label: 'Avertissements' },
  { value: 'all', label: 'Toutes' },
];
const TAILLE_DU_COMPTE_RENDU = 50;
const TAILLE_DU_JOURNAL = 10;

export function PageReprise() {
  const { api, region } = useSocle();
  const { cle, meta, session } = useApplication();
  const nom = meta.app.label ?? meta.app.name;
  useEffect(() => { document.title = `Reprise de données — ${nom}`; }, [nom]);
  const permise = session.imports === true;
  const lecture = useQuery({ queryKey: cles.reprises(cle), queryFn: ({ signal }) => api.reprises(signal), enabled: permise });
  // Sans reprise permise, la page n'existe pas pour l'utilisateur (le serveur refuserait chaque route).
  if (!permise) return <PageDErreur sorte="introuvable" />;

  const fenetre = lecture.data?.window;
  const reprises = lecture.data?.items ?? [];
  return (
    <div className="df-ecran df-reprise" aria-busy={lecture.isFetching ? 'true' : undefined}>
      <div className="df-titre df-titre-1">
        <div className="df-titre-textes">
          <h1>Reprise de données</h1>
          <p className="df-sous-titre">
            Données d'un ancien outil reprises depuis un fichier : chaque fichier est d'abord contrôlé à blanc, sans rien écrire ; un lot sans refus s'applique ensuite, tout ou rien.
          </p>
        </div>
      </div>
      {fenetre ? (
        <Alert className="df-reprise-fenetre" data-ouverte={String(fenetre.open)} type={fenetre.open ? 'info' : 'warning'} showIcon title={texteDeLaFenetre(fenetre, region.fuseau)} />
      ) : null}
      {lecture.isError ? (
        <Alert type="error" showIcon title="Les reprises n'ont pas pu être lues" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />
      ) : lecture.isPending ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : reprises.length === 0 ? (
        <Empty className="df-vide-bloc" description="Aucune reprise ne vous est permise." />
      ) : (
        reprises.map((r) => <CarteDeReprise key={r.id} r={r} ouverte={fenetre?.open ?? false} />)
      )}
    </div>
  );
}

function CarteDeReprise({ r, ouverte }: { r: Reprise; ouverte: boolean }) {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const { message } = App.useApp();
  const memoire = useQueryClient();
  const titre = useId();
  const champ = useId();
  const [fichier, setFichier] = useState<File | null>(null);
  // Lot montré : celui du dernier contrôle de ce fichier, ou un lot du journal ouvert par « Voir ».
  const [lot, setLot] = useState<CompteRenduDeLot | null>(null);
  const [lotDuFichier, setLotDuFichier] = useState(false);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<'controle' | 'application' | null>(null);
  const entite = meta.entities[r.entity]?.label.plural ?? r.entity;

  const choisir = (f: File | null) => {
    setFichier(f);
    // Un lot est attaché à son fichier : un autre fichier se contrôle de nouveau.
    setLot(null);
    setLotDuFichier(false);
    setProbleme(null);
  };

  const relireLeJournal = () => memoire.invalidateQueries({ queryKey: [cle, 'donnees', 'reprises', 'lots', r.id] });

  const controler = async () => {
    if (!fichier || occupe) return;
    setOccupe('controle');
    setProbleme(null);
    try {
      const resultat = await api.controlerReprise(r.id, fichier);
      setLot(resultat);
      setLotDuFichier(true);
      void relireLeJournal();
    } catch (e) {
      setLot(null);
      setProbleme(estErreurApi(e) ? e.detail : "Une erreur inattendue s'est produite.");
    } finally {
      setOccupe(null);
    }
  };

  const appliquer = async () => {
    if (!fichier || !lot || occupe) return;
    setOccupe('application');
    setProbleme(null);
    try {
      const resultat = await api.appliquerReprise(r.id, lot.id, fichier);
      setLot(resultat);
      // Tout ce qui a été lu peut avoir changé : enregistrements, listes, compteurs.
      void memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
      void message.success(`Lot appliqué : ${texteDesComptes(resultat.counts)}.`);
    } catch (e) {
      if (estErreurApi(e) && e.code === 'import-rejected' && e.probleme.run) {
        // Rejugé à l'application, le lot a des refus : rien n'est écrit, le nouveau compte rendu le dit.
        setLot(e.probleme.run);
        void relireLeJournal();
      } else {
        setProbleme(estErreurApi(e) ? e.detail : "Une erreur inattendue s'est produite.");
      }
    } finally {
      setOccupe(null);
    }
  };

  const voir = async (id: string) => {
    setProbleme(null);
    try {
      setLot(await api.lotDeReprise(r.id, id));
      setLotDuFichier(false);
    } catch (e) {
      setProbleme(estErreurApi(e) ? e.detail : "Une erreur inattendue s'est produite.");
    }
  };

  const peutAppliquer = ouverte && fichier !== null && lot !== null && applicable(lot);
  return (
    <Card
      className="df-carte df-reprise-carte"
      data-reprise={r.id}
      role="region"
      aria-labelledby={titre}
      title={<h2 id={titre} className="df-parametre-titre">{r.label}</h2>}
      extra={<Tag className="df-parametre-etat">{r.source.format === 'csv' ? 'CSV' : 'Classeur xlsx'}</Tag>}
    >
      {r.description ? <p className="df-texte df-parametre-description">{r.description}</p> : null}
      <p className="df-discret">Enregistrements repris : {entite}.</p>
      {ouverte ? (
        <div className="df-reprise-envoi">
          <label htmlFor={champ}>Fichier à reprendre</label>
          <input id={champ} type="file" accept={fichiersAcceptes(r)} onChange={(e) => choisir(e.target.files?.[0] ?? null)} />
          <div className="df-actions">
            <Button type="primary" data-operation="check" disabled={!fichier} aria-busy={occupe === 'controle' ? 'true' : undefined} onClick={() => void controler()}>
              Contrôler
            </Button>
            <Popconfirm
              title="Appliquer le lot ?"
              description="Tout le fichier est rejugé et écrit, ou rien s'il a un refus. Les enregistrements repris n'émettent aucun événement."
              okText="Appliquer"
              cancelText="Annuler"
              onConfirm={() => void appliquer()}
              disabled={!peutAppliquer}
            >
              <Button data-operation="apply" disabled={!peutAppliquer} aria-busy={occupe === 'application' ? 'true' : undefined}>Appliquer</Button>
            </Popconfirm>
          </div>
          {lot && !lotDuFichier && lot.status === 'checked' && fichier === null ? <p className="df-discret">Pour appliquer ce lot, choisissez le fichier qui a été contrôlé.</p> : null}
        </div>
      ) : null}
      {probleme ? <Alert className="df-reprise-probleme" type="error" showIcon title="Le fichier n'a pas été traité" description={probleme} /> : null}
      {lot ? <CompteRendu r={r} lot={lot} /> : null}
      <JournalDesLots r={r} voir={(id) => void voir(id)} />
    </Card>
  );
}

/** Compte rendu d'un lot : phrase, colonnes ignorées, puis les lignes par issue, paginées. */
function CompteRendu({ r, lot }: { r: Reprise; lot: CompteRenduDeLot }) {
  const { api } = useSocle();
  const { cle } = useApplication();
  const [filtre, setFiltre] = useState<FiltreDuCompteRendu>(lot.counts.rejected > 0 || !lot.counts.warnings ? 'rejected' : 'warnings');
  const [page, setPage] = useState(1);
  useEffect(() => { setFiltre(lot.counts.rejected > 0 || !lot.counts.warnings ? 'rejected' : 'warnings'); setPage(1); }, [lot]);
  // Les lignes se lisent par page et par issue ; l'état du lot fait relire après une application.
  const lecture = useQuery({
    queryKey: [...cles.lotDeReprise(cle, r.id, lot.id, filtre, page), lot.status, lot.counts.rejected],
    queryFn: ({ signal }) => api.lotDeReprise(r.id, lot.id, { outcome: filtre, page, size: TAILLE_DU_COMPTE_RENDU }, signal),
  });
  const donnees = lecture.data;
  const type = lot.status === 'applied' ? 'success' : lot.counts.rejected > 0 ? 'error' : 'info';
  return (
    <section className="df-reprise-compte-rendu" data-lot={lot.id} data-statut={lot.status} aria-label="Compte rendu du lot">
      <Alert type={type} showIcon title={phraseDuLot(lot)} />
      {lot.ignoredColumns.length ? <p className="df-discret">Colonnes ignorées : {lot.ignoredColumns.join(', ')}.</p> : null}
      <Segmented<FiltreDuCompteRendu> options={FILTRES} value={filtre} onChange={(v) => { setFiltre(v); setPage(1); }} aria-label="Lignes montrées" />
      <div className="df-tableau">
        <Table<LigneDeLot>
          rowKey={(l) => `${l.sheet ?? ''}|${l.line}`}
          size="small"
          loading={lecture.isPending}
          dataSource={donnees?.items ?? []}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={filtre === 'rejected' ? 'Aucune ligne refusée.' : filtre === 'warnings' ? 'Aucun avertissement.' : 'Aucune ligne.'} /> }}
          pagination={{ current: page, pageSize: TAILLE_DU_COMPTE_RENDU, total: donnees?.total ?? 0, hideOnSinglePage: true, showSizeChanger: false, onChange: setPage }}
          columns={[
            { key: 'ligne', title: 'Ligne du fichier', render: (_, l) => texteDeLaLigne(l) },
            { key: 'issue', title: 'Issue', render: (_, l) => <span data-issue={l.outcome}>{ISSUES[l.outcome]}</span> },
            {
              key: 'erreurs',
              title: 'Motifs',
              render: (_, l) => (l.errors.length ? (
                <ul className="df-reprise-erreurs">
                  {l.errors.map((x, i) => (
                    <li key={i} data-code={x.code}>
                      {x.warning ? <Tag color="gold">Avertissement</Tag> : null}
                      {x.column ? <strong>{x.column} : </strong> : null}
                      {x.message}
                    </li>
                  ))}
                </ul>
              ) : '—'),
            },
          ]}
        />
      </div>
    </section>
  );
}

/** Journal des lots de la reprise, le plus récent d'abord, chargé à l'ouverture. */
function JournalDesLots({ r, voir }: { r: Reprise; voir: (id: string) => void }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <Collapse
      className="df-reprise-journal"
      ghost
      size="small"
      activeKey={ouvert ? ['journal'] : []}
      onChange={(c) => setOuvert((Array.isArray(c) ? c : [c]).includes('journal'))}
      items={[{ key: 'journal', label: 'Journal des lots', children: ouvert ? <TableDesLots r={r} voir={voir} /> : null }]}
    />
  );
}

function TableDesLots({ r, voir }: { r: Reprise; voir: (id: string) => void }) {
  const { api, region } = useSocle();
  const { cle } = useApplication();
  const [page, setPage] = useState(1);
  const lecture = useQuery({
    queryKey: cles.lotsDeReprise(cle, r.id, page),
    queryFn: ({ signal }) => api.lotsDeReprise(r.id, { page, size: TAILLE_DU_JOURNAL }, signal),
  });
  if (lecture.isError) {
    return <Alert type="error" showIcon title="Le journal n'a pas pu être lu" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />;
  }
  return (
    <div className="df-tableau">
      <Table<LotDeReprise>
        rowKey="id"
        size="small"
        loading={lecture.isPending}
        dataSource={lecture.data?.items ?? []}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: lecture.isPending ? ' ' : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Aucun lot : ce fichier n'a jamais été contrôlé." /> }}
        pagination={{ current: page, pageSize: TAILLE_DU_JOURNAL, total: lecture.data?.total ?? 0, hideOnSinglePage: true, showSizeChanger: false, onChange: setPage }}
        columns={[
          { key: 'quand', title: 'Quand', render: (_, l) => formaterInstant(l.appliedAt ?? l.checkedAt, region.fuseau) },
          { key: 'par', title: 'Par', render: (_, l) => l.by.label },
          { key: 'etat', title: 'État', render: (_, l) => <span data-statut={l.status}>{libelleDuStatut(l.status)}</span> },
          { key: 'comptes', title: 'Lignes', render: (_, l) => texteDesComptes(l.counts) },
          { key: 'voir', title: '', render: (_, l) => <Button size="small" type="link" onClick={() => voir(l.id)}>Voir le compte rendu</Button> },
        ]}
      />
    </div>
  );
}
