// Page générique « Reprise de données » (docs/conception-reprise.md, section 0 ; maquette UX-R1 validée par Ismaël
// le 17 décembre 2026 avec corrections ; docs/client-web.md, « Reprise de données ») : liste des reprises dans
// l'ordre conseillé, page d'une reprise (format attendu, dépôt, journal), compte rendu d'un lot et application
// confirmée sur le même fichier, dont l'empreinte est vérifiée dans le navigateur. Aucune valeur de cellule
// n'est jamais montrée : le serveur n'en sert pas.
import { useEffect, useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { Alert, Button, Card, Empty, Modal, Result, Segmented, Select, Skeleton, Table, Tag, Upload } from 'antd';
import { CheckCircleOutlined, InboxOutlined } from '@ant-design/icons';
import { estErreurApi, type ErreurApi } from '../api/client';
import type { FenetreDeReprise, LigneDeLot, LotDeReprise, MetaApplication, RemarqueDeLigne, Reprise } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';
import { ecransDeLEntite } from '../modele/modele';
import {
  contenuAttendu, empreinte, ISSUES, ISSUES_APPLIQUEES, LIMITE_LIGNES, LIMITE_OCTETS, libelleEncodage, libelleSeparateur, lignesDuLot, nombre, ordreConseille,
  pasUnCsv, phraseDesComptes, phraseDExemption, phraseDuFormat, pluriel, statutDuLot, taille, titreDuRefus,
} from '../modele/reprise';
import { cles, telecharger } from '../outils';

const TONS: Record<string, string | undefined> = { succes: 'success', avert: 'warning', erreur: 'error', neutre: undefined };
const TAILLE_DES_LIGNES = 200;

/** Liste des reprises de la session et fenêtre ; partagée par les trois pages. */
function useReprises() {
  const { api } = useSocle();
  const { cle, session } = useApplication();
  return useQuery({ queryKey: cles.reprises(cle), queryFn: ({ signal }) => api.reprises(signal), enabled: session.imports !== undefined, retry: false });
}

function useTitre(titre: string) {
  const { meta } = useApplication();
  const nom = meta.app.label ?? meta.app.name;
  useEffect(() => { document.title = `${titre} — ${nom}`; }, [titre, nom]);
}

/** Accès refusé : la session ne cite aucune reprise (entrée absente du menu, page ouverte par un lien). */
function AccesRefuse() {
  return (
    <Result
      className="df-erreur-de-page df-reprise-refusee"
      status="403"
      title={<h1 className="df-reprise-refusee-titre">Vous n'avez pas accès à la reprise de données</h1>}
      subTitle="Cette page est réservée aux personnes habilitées à reprendre les données de l'ancien outil. Si vous pensez devoir y accéder, adressez-vous à votre administrateur."
      extra={<Link to={adresses.accueil}><Button type="primary">Retour à l'accueil</Button></Link>}
    />
  );
}

function Chargement() {
  return <div className="df-ecran" aria-busy="true"><Skeleton active paragraph={{ rows: 8 }} /></div>;
}

function ErreurDeLecture({ erreur, reessayer }: { erreur: unknown; reessayer: () => void }) {
  return <Alert type="error" showIcon title="La reprise de données n'a pas pu être lue" description={estErreurApi(erreur) ? erreur.detail : undefined} action={<Button size="small" onClick={reessayer}>Réessayer</Button>} />;
}

/** Bandeau de la fenêtre : ouverte jusqu'au…, ou fermée ; avec le motif de l'exploitant. */
function BandeauDeFenetre({ fenetre }: { fenetre: FenetreDeReprise }) {
  const { region } = useSocle();
  const jusqua = fenetre.until ? formaterInstant(fenetre.until, region.fuseau) : null;
  if (fenetre.open) {
    return (
      <Alert
        className="df-reprise-fenetre"
        type="info"
        showIcon
        title={jusqua ? `La reprise est ouverte jusqu'au ${jusqua}` : 'La reprise est ouverte'}
        description={<>{fenetre.reason ? <>Motif : {fenetre.reason}. </> : null}Ensuite, le journal et les comptes rendus resteront lisibles, mais aucun fichier ne pourra plus être déposé.</>}
      />
    );
  }
  return (
    <Alert
      className="df-reprise-fenetre"
      type="warning"
      showIcon
      title={jusqua ? `La reprise est fermée depuis le ${jusqua}` : 'La reprise est fermée'}
      description={<>{fenetre.reason ? <>Motif de l'ouverture : {fenetre.reason}. </> : null}Le journal et les comptes rendus restent lisibles ; aucun fichier ne peut plus être déposé. Pour rouvrir la reprise, adressez-vous à l'exploitant.</>}
    />
  );
}

// ---------------------------------------------------------------- liste des reprises

export function PageDesReprises() {
  const { region } = useSocle();
  const { meta, session } = useApplication();
  useTitre('Reprise de données');
  const lecture = useReprises();
  if (session.imports === undefined) return <AccesRefuse />;
  if (lecture.isError) return estErreurApi(lecture.error) && lecture.error.status === 403 ? <AccesRefuse /> : <ErreurDeLecture erreur={lecture.error} reessayer={() => void lecture.refetch()} />;
  if (lecture.isPending) return <Chargement />;
  const { window: fenetre, items } = lecture.data;
  if (!items.length) return <AccesRefuse />;
  const ordre = ordreConseille(items);
  return (
    <div className="df-ecran df-reprises">
      <div className="df-titre df-titre-1">
        <div className="df-titre-textes">
          <h1>Reprise de données</h1>
          <p className="df-sous-titre">Reprenez les données de l'ancien outil depuis un fichier CSV. Chaque fichier est d'abord contrôlé sans rien écrire. Il ne s'applique que si aucune ligne n'est refusée, et alors tout est écrit, ou rien.</p>
        </div>
      </div>
      <BandeauDeFenetre fenetre={fenetre} />
      <section aria-labelledby="df-reprises-ordre" className="df-reprises-ordre">
        <div className="df-titre">
          <h2 id="df-reprises-ordre">Reprises, dans l'ordre conseillé</h2>
          <span className="df-discret">{fenetre.open ? "Faites-les dans cet ordre : une reprise peut citer ce qu'une reprise précédente a créé." : 'Consultation seule : la reprise est fermée.'}</span>
        </div>
        <ol className="df-reprises-liste">
          {ordre.map((r, i) => {
            const prealables = r.after.map((a) => items.find((x) => x.id === a)).filter((x): x is Reprise => Boolean(x));
            return (
              <li key={r.id} className="df-reprise-carte" data-reprise={r.id}>
                <span className={`df-reprise-rang${r.lastApplied ? ' is-faite' : ''}`} aria-hidden="true">{i + 1}</span>
                <div className="df-reprise-corps">
                  <div className="df-reprise-ligne">
                    <h3><span className="df-masque">Étape {i + 1} : </span>{r.label}</h3>
                    {r.lastApplied ? <Tag color="success" icon={<CheckCircleOutlined aria-hidden />}>Appliquée</Tag> : <Tag>Pas encore faite</Tag>}
                  </div>
                  {r.description ? <p className="df-texte">{r.description}</p> : null}
                  {prealables.length ? (
                    <p className="df-reprise-prealable">
                      À faire après : {prealables.map((p, n) => (
                        <span key={p.id}>{n ? ', ' : ''}{p.label}{p.lastApplied ? `, faite le ${formaterInstant(p.lastApplied.at, region.fuseau)}` : ', pas encore faite'}</span>
                      ))}.
                      {prealables.some((p) => !p.lastApplied) ? <span className="df-discret"> C'est un conseil : vous pouvez ouvrir cette reprise dès maintenant.</span> : null}
                    </p>
                  ) : null}
                  <p>{r.lastApplied ? <>Dernière application le {formaterInstant(r.lastApplied.at, region.fuseau)} : {phraseDesComptes(meta, r.entity, r.lastApplied.counts)}.</> : 'Aucun fichier appliqué.'}</p>
                  <p className="df-discret">{phraseDuFormat(r)}{prealables.length ? '' : ' · Aucun prérequis'}</p>
                </div>
                <Link to={adresses.reprise(r.id)} aria-label={fenetre.open ? `Ouvrir ${r.label}` : `Voir le journal de ${r.label}`}>
                  <Button type={!r.lastApplied && fenetre.open && prealables.every((p) => p.lastApplied) ? 'primary' : 'default'}>{fenetre.open ? 'Ouvrir' : 'Voir le journal'}</Button>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- en-tête commun d'une reprise

function useRepriseCourante(): { id: string; lecture: ReturnType<typeof useReprises>; reprise: Reprise | null; rang: number; total: number } {
  const { module = '', nom = '' } = useParams();
  const id = `${module}:${nom}`;
  const lecture = useReprises();
  const ordre = useMemo(() => ordreConseille(lecture.data?.items ?? []), [lecture.data]);
  const rang = ordre.findIndex((r) => r.id === id);
  return { id, lecture, reprise: rang === -1 ? null : ordre[rang]!, rang: rang + 1, total: ordre.length };
}

function EnTeteDeReprise({ reprise, rang, total }: { reprise: Reprise; rang: number; total: number }) {
  const { region } = useSocle();
  const { meta } = useApplication();
  const lecture = useReprises();
  const toutes = lecture.data?.items ?? [];
  const prealables = reprise.after.map((a) => toutes.find((x) => x.id === a)).filter((x): x is Reprise => Boolean(x));
  return (
    <>
      <div className="df-titre df-titre-1">
        <div className="df-titre-textes">
          <h1>{reprise.label}</h1>
          <p className="df-sous-titre">Étape {rang} sur {total} · Fichier CSV</p>
        </div>
      </div>
      {prealables.map((p) => (
        <Alert
          key={p.id}
          className="df-reprise-prealable"
          type={p.lastApplied ? 'success' : 'warning'}
          showIcon
          title={<>À faire après : {p.label}{p.lastApplied ? `, faite le ${formaterInstant(p.lastApplied.at, region.fuseau)} (${phraseDesComptes(meta, p.entity, p.lastApplied.counts)})` : ', pas encore faite'}.</>}
          description={p.lastApplied ? undefined : "C'est un conseil : une ligne qui cite ce que cette reprise doit créer sera refusée tant qu'elle n'est pas faite."}
          action={<Link to={adresses.reprise(p.id)}>Voir cette reprise</Link>}
        />
      ))}
    </>
  );
}

// ---------------------------------------------------------------- page d'une reprise

export function PageDUneReprise() {
  const { session } = useApplication();
  const { lecture, reprise, rang, total } = useRepriseCourante();
  useTitre(reprise?.label ?? 'Reprise de données');
  if (session.imports === undefined) return <AccesRefuse />;
  if (lecture.isError) return estErreurApi(lecture.error) && lecture.error.status === 403 ? <AccesRefuse /> : <ErreurDeLecture erreur={lecture.error} reessayer={() => void lecture.refetch()} />;
  if (lecture.isPending) return <Chargement />;
  if (!reprise) return <AccesRefuse />;
  const fenetre = lecture.data.window;
  return (
    <div className="df-ecran df-reprise" data-reprise={reprise.id}>
      <EnTeteDeReprise reprise={reprise} rang={rang} total={total} />
      {fenetre.open ? null : <DepotFerme fenetre={fenetre} />}
      <FormatAttendu reprise={reprise} />
      {fenetre.open ? <DepotDUnFichier reprise={reprise} /> : null}
      <JournalDesFichiers reprise={reprise} />
    </div>
  );
}

function DepotFerme({ fenetre }: { fenetre: FenetreDeReprise }) {
  const { region } = useSocle();
  return (
    <Alert
      className="df-reprise-depot-ferme"
      type="warning"
      showIcon
      title={fenetre.until ? `Dépôt fermé depuis le ${formaterInstant(fenetre.until, region.fuseau)}` : 'Dépôt fermé'}
      description="Aucun fichier ne peut plus être contrôlé ni appliqué pour cette reprise."
    />
  );
}

function FormatAttendu({ reprise }: { reprise: Reprise }) {
  const { meta } = useApplication();
  const titre = useId();
  return (
    <Card className="df-carte df-reprise-format" role="region" aria-labelledby={titre} title={<h2 id={titre} className="df-carte-titre">Format attendu</h2>}>
      <dl className="df-reprise-faits">
        <div><dt>Format</dt><dd>CSV</dd></div>
        <div><dt>Séparateur</dt><dd>{libelleSeparateur(reprise.source.separator)}</dd></div>
        <div><dt>Encodage</dt><dd>{libelleEncodage(reprise.source.encoding)}</dd></div>
        <div><dt>En-tête</dt><dd>ligne 1</dd></div>
        <div><dt>Limites</dt><dd>{taille(LIMITE_OCTETS)} et {nombre(LIMITE_LIGNES)} lignes au plus</dd></div>
      </dl>
      <h3 className="df-reprise-sous-titre">Colonnes attendues</h3>
      <div className="df-tableau">
        <Table
          size="small"
          rowKey="header"
          pagination={false}
          dataSource={reprise.columns}
          columns={[
            { key: 'colonne', title: 'Colonne', render: (_, c) => <span className="df-reprise-entete">{c.header}</span> },
            { key: 'contenu', title: "Ce qu'elle doit contenir", render: (_, c) => contenuAttendu(meta, reprise.entity, c) },
          ]}
        />
      </div>
      <p className="df-discret">Toute autre colonne est ignorée.</p>
      {reprise.exemptions.length ? (
        <Alert type="info" showIcon className="df-reprise-exemptions" title={<>Les exemptions en vigueur, déclarées par l'analyste : {reprise.exemptions.map(phraseDExemption).join(' ; ')}.</>} />
      ) : null}
    </Card>
  );
}

/** Problème d'un envoi, en mots de l'opérateur. */
function ProblemeDEnvoi({ erreur, reessayer }: { erreur: ErreurApi; reessayer?: () => void }) {
  if (erreur.code === 'import-busy') {
    return (
      <Alert
        className="df-reprise-occupee"
        type="warning"
        showIcon
        title="Un autre fichier est en cours pour cette reprise"
        description="Attendez qu'il se termine, puis contrôlez le vôtre. Le dépôt est indisponible pour le moment."
        action={reessayer ? <Button size="small" onClick={reessayer}>Réessayer</Button> : undefined}
      />
    );
  }
  return (
    <Alert
      className="df-reprise-probleme"
      type="error"
      showIcon
      role="alert"
      data-code={erreur.code}
      title={titreDuRefus(erreur.code)}
      description={<>{erreur.detail}{erreur.status === 422 || erreur.status === 413 ? ' Rien n\'a été contrôlé.' : ''}</>}
    />
  );
}

function DepotDUnFichier({ reprise }: { reprise: Reprise }) {
  const { api } = useSocle();
  const { cle } = useApplication();
  const memoire = useQueryClient();
  const naviguer = useNavigate();
  const titre = useId();
  const [fichier, setFichier] = useState<File | null>(null);
  const [refusLocal, setRefusLocal] = useState<string | null>(null);
  const controle = useMutation({
    mutationFn: (f: File) => api.controlerUnFichier(reprise.id, f, f.name),
    onSuccess: (lot) => {
      void memoire.invalidateQueries({ queryKey: cles.lotsDeReprise(cle, reprise.id) });
      memoire.setQueryData(cles.lotDeReprise(cle, reprise.id, lot.id, { outcome: null, column: null, page: 1 }), lot);
      void naviguer(adresses.lot(reprise.id, lot.id));
    },
    onError: (e) => {
      if (estErreurApi(e) && e.code === 'import-closed') void memoire.invalidateQueries({ queryKey: cles.reprises(cle) });
    },
  });

  const choisir = async (f: File) => {
    controle.reset();
    setFichier(f);
    setRefusLocal(null);
    if (f.size > LIMITE_OCTETS) {
      setRefusLocal(`Ce fichier dépasse les limites de la reprise : ${taille(LIMITE_OCTETS)} et ${nombre(LIMITE_LIGNES)} lignes au plus. Découpez-le en plusieurs fichiers.`);
      return;
    }
    const tete = new Uint8Array(await f.slice(0, 8).arrayBuffer());
    setRefusLocal(pasUnCsv(f.name, tete));
  };

  const enCours = controle.isPending;
  return (
    <Card className="df-carte df-reprise-depot" role="region" aria-labelledby={titre} title={<h2 id={titre} className="df-carte-titre">Contrôler un fichier</h2>} extra={<span className="df-discret">Format accepté : CSV</span>}>
      {controle.error && estErreurApi(controle.error) ? <ProblemeDEnvoi erreur={controle.error} reessayer={fichier ? () => controle.mutate(fichier) : undefined} /> : null}
      {enCours ? (
        <Alert
          className="df-reprise-en-cours"
          type="info"
          showIcon
          role="status"
          title={`Contrôle de ${fichier?.name ?? 'votre fichier'} en cours`}
          description="Ne fermez pas cette page : le contrôle peut prendre jusqu'à une minute pour 10 000 lignes. Rien n'est écrit. Le dépôt est indisponible pendant le traitement."
        />
      ) : null}
      <Upload.Dragger
        className="df-reprise-zone"
        accept=".csv,text/csv"
        multiple={false}
        showUploadList={false}
        disabled={enCours}
        beforeUpload={(f) => { void choisir(f); return false; }}
      >
        <p className="ant-upload-drag-icon"><InboxOutlined /></p>
        <p className="ant-upload-text">Glissez votre fichier CSV ici, ou parcourez vos dossiers</p>
        <p className="ant-upload-hint">{phraseDuFormat(reprise)}. Il n'est jamais conservé par l'application : vous le déposerez de nouveau pour l'appliquer.</p>
      </Upload.Dragger>
      {fichier ? (
        <div className="df-reprise-fichier" data-refuse={refusLocal ? 'true' : undefined}>
          <span>Fichier choisi : <strong>{fichier.name}</strong> · {taille(fichier.size)}</span>
          {refusLocal ? <Tag color="error">Refusé</Tag> : null}
          <Button type="link" size="small" disabled={enCours} aria-label={`Retirer le fichier ${fichier.name}`} onClick={() => { setFichier(null); setRefusLocal(null); controle.reset(); }}>Retirer</Button>
        </div>
      ) : null}
      {refusLocal ? <Alert type="error" showIcon role="alert" title={refusLocal.startsWith('Ce fichier dépasse') ? 'Fichier trop gros' : "Ce fichier n'est pas un fichier CSV"} description={<>{refusLocal} Rien n'a été contrôlé.</>} /> : null}
      <div className="df-actions">
        <Button type="primary" data-operation="check" disabled={!fichier || Boolean(refusLocal) || enCours} loading={enCours} onClick={() => fichier && controle.mutate(fichier)}>
          Contrôler sans écrire
        </Button>
        <span className="df-discret">{fichier ? "Rien n'est écrit pendant le contrôle." : 'Déposez un fichier CSV pour le contrôler.'}</span>
      </div>
    </Card>
  );
}

function JournalDesFichiers({ reprise, recents }: { reprise: Reprise; recents?: number }) {
  const { api, region } = useSocle();
  const { cle } = useApplication();
  const titre = useId();
  const [page, setPage] = useState(1);
  const taillePage = recents ?? 20;
  const lecture = useQuery({
    queryKey: [...cles.lotsDeReprise(cle, reprise.id), page, taillePage],
    queryFn: ({ signal }) => api.lotsDeReprise(reprise.id, { page, size: taillePage }, signal),
  });
  return (
    <Card
      className="df-carte df-reprise-journal"
      role="region"
      aria-labelledby={titre}
      title={<h2 id={titre} className="df-carte-titre">Journal des fichiers</h2>}
      extra={recents ? <Link to={adresses.reprise(reprise.id)}>Voir tout le journal</Link> : <span className="df-discret">Du plus récent au plus ancien</span>}
    >
      {lecture.isError ? <ErreurDeLecture erreur={lecture.error} reessayer={() => void lecture.refetch()} /> : (
        <div className="df-tableau">
          <Table<LotDeReprise>
            size="small"
            rowKey="id"
            loading={lecture.isPending}
            dataSource={lecture.data?.items ?? []}
            locale={{ emptyText: lecture.isPending ? ' ' : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Aucun fichier contrôlé pour cette reprise. Le journal listera chaque fichier contrôlé ou appliqué." /> }}
            pagination={recents ? false : { current: page, pageSize: taillePage, total: lecture.data?.total ?? 0, hideOnSinglePage: true, showSizeChanger: false, onChange: setPage }}
            columns={[
              { key: 'quand', title: 'Quand', render: (_, l) => formaterInstant(l.appliedAt ?? l.rejectedAt ?? l.checkedAt, region.fuseau) },
              { key: 'par', title: 'Par', render: (_, l) => l.by.label },
              { key: 'resultat', title: 'Résultat', render: (_, l) => { const s = statutDuLot(l); return <Tag color={TONS[s.ton]} data-statut={l.status}>{s.texte}</Tag>; } },
              { key: 'lignes', title: 'Lignes', render: (_, l) => lignesDuLot(l) },
              {
                key: 'action',
                title: <span className="df-masque">Action</span>,
                render: (_, l) => (
                  <Link to={adresses.lot(reprise.id, l.id)} aria-label={`Voir le compte rendu du ${formaterInstant(l.appliedAt ?? l.rejectedAt ?? l.checkedAt, region.fuseau)}`}>Voir le compte rendu</Link>
                ),
              },
            ]}
          />
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- compte rendu d'un lot

type Filtre = 'remarques' | 'rejected' | 'warnings' | 'all';

export function PageDuLot() {
  const { api, region } = useSocle();
  const { cle, meta, session } = useApplication();
  const { lot: idLot = '' } = useParams();
  const { lecture: reprises, reprise, rang, total } = useRepriseCourante();
  const [filtre, setFiltre] = useState<Filtre>('rejected');
  const [colonne, setColonne] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [confirmer, setConfirmer] = useState(false);
  const [refus, setRefus] = useState<ErreurApi | null>(null);
  useTitre(reprise ? `Compte rendu — ${reprise.label}` : 'Reprise de données');
  const outcome = filtre === 'remarques' ? null : filtre;
  const lecture = useQuery({
    queryKey: cles.lotDeReprise(cle, reprise?.id ?? '', idLot, { outcome, column: colonne, page }),
    queryFn: ({ signal }) => api.lotDeReprise(reprise!.id, idLot, { outcome: outcome ?? undefined, column: colonne ?? undefined, page, size: TAILLE_DES_LIGNES }, signal),
    enabled: Boolean(reprise),
    placeholderData: (avant) => avant,
  });
  if (session.imports === undefined) return <AccesRefuse />;
  if (reprises.isError) return estErreurApi(reprises.error) && reprises.error.status === 403 ? <AccesRefuse /> : <ErreurDeLecture erreur={reprises.error} reessayer={() => void reprises.refetch()} />;
  if (reprises.isPending) return <Chargement />;
  if (!reprise) return <AccesRefuse />;
  if (lecture.isError) {
    return estErreurApi(lecture.error) && lecture.error.status === 404
      ? <Result status="404" title="Ce compte rendu n'existe pas" extra={<Link to={adresses.reprise(reprise.id)}><Button>Retour à la reprise</Button></Link>} />
      : <ErreurDeLecture erreur={lecture.error} reessayer={() => void lecture.refetch()} />;
  }
  if (!lecture.data) return <Chargement />;
  const lot = lecture.data;
  const fenetre = reprises.data.window;
  const c = lot.counts;
  const applicable = lot.status === 'checked' && c.rejected === 0;
  const sien = lot.by.login === session.login;
  const entite = meta.entities[lot.entity];

  return (
    <div className="df-ecran df-reprise df-reprise-lot" data-lot={lot.id} data-statut={lot.status}>
      <EnTeteDeReprise reprise={reprise} rang={rang} total={total} />
      {lot.status === 'applied' ? <ResultatDeLApplication reprise={reprise} lot={lot} /> : null}
      {refus ? <RefusDeLApplication erreur={refus} reprise={reprise} lot={lot} /> : null}
      <Card
        className="df-carte df-reprise-compte-rendu"
        title={<h2 className="df-carte-titre">{lot.status === 'applied' ? 'Compte rendu de l\'application' : lot.status === 'rejected' ? "Refusé à l'application" : c.rejected ? 'Fichier contrôlé' : 'Compte rendu du contrôle'}</h2>}
        extra={<Tag color={TONS[statutDuLot(lot).ton]}>{lot.status === 'checked' ? (c.rejected ? 'Contrôlé sans écrire' : 'Contrôlé, pas encore appliqué') : statutDuLot(lot).texte}</Tag>}
      >
        <dl className="df-reprise-faits">
          <div><dt>Fichier</dt><dd>Fichier CSV de {pluriel(lot.file.lines, 'ligne')}, {taille(lot.file.size)}</dd></div>
          <div><dt>Contrôlé par</dt><dd>{lot.by.label}, le {formaterInstant(lot.checkedAt, region.fuseau)}</dd></div>
          {lot.appliedAt ? <div><dt>Appliqué le</dt><dd>{formaterInstant(lot.appliedAt, region.fuseau)}</dd></div> : null}
          {lot.ignoredColumns?.length ? <div><dt>{lot.ignoredColumns.length > 1 ? 'Colonnes ignorées' : 'Colonne ignorée'}</dt><dd>{lot.ignoredColumns.join(', ')}</dd></div> : null}
          {lot.exemptions?.length ? <div><dt>Exemption en vigueur</dt><dd>{lot.exemptions.map(phraseDExemption).join(' ; ')} · déclarée par l'analyste</dd></div> : null}
        </dl>
        <h3 className="df-reprise-sous-titre">{lot.status === 'applied' ? 'Ce que l\'application a fait' : "Ce que ferait l'application de ce fichier"}</h3>
        <ul className="df-reprise-comptes">
          <li data-compte="created"><span>{lot.status === 'applied' ? 'Créées' : 'À créer'}</span><strong>{nombre(c.created)}</strong></li>
          <li data-compte="updated"><span>{lot.status === 'applied' ? 'Modifiées' : 'À modifier'}</span><strong>{nombre(c.updated)}</strong></li>
          <li data-compte="unchanged"><span>Inchangées</span><strong>{nombre(c.unchanged)}</strong></li>
          <li data-compte="rejected" className={c.rejected ? 'is-erreur' : undefined}><span>Refusées</span><strong>{nombre(c.rejected)}</strong></li>
          <li data-compte="warnings" className={c.warnings ? 'is-avert' : undefined}><span>Avertissements</span><strong>{nombre(c.warnings)}</strong></li>
        </ul>
        {lot.status === 'checked' ? (
          c.rejected ? (
            <Alert type="error" showIcon title={`Ce fichier ne peut pas être appliqué : ${pluriel(c.rejected, 'ligne est refusée', 'lignes sont refusées')}.`} description="Une application écrit tout ou rien. Corrigez ces lignes dans votre fichier, puis contrôlez-le de nouveau. Rien n'a été écrit." />
          ) : (
            <Alert type="success" showIcon title="Aucune ligne refusée : ce fichier peut être appliqué." description={<>{c.warnings ? `${c.warnings > 1 ? `${nombre(c.warnings)} lignes portent un avertissement : elles seront reprises.` : 'Une ligne porte un avertissement : elle sera reprise.'} ` : ''}Rien n'a encore été écrit.</>} />
          )
        ) : null}
        <LignesDuLot
          reprise={reprise}
          lot={lot}
          filtre={filtre}
          colonne={colonne}
          page={page}
          chargement={lecture.isFetching}
          changerFiltre={(f) => { setFiltre(f); setColonne(null); setPage(1); }}
          changerColonne={(x) => { setColonne(x); setPage(1); }}
          changerPage={setPage}
        />
        <div className="df-carte-pied df-reprise-actions">
          {lot.status === 'checked' && fenetre.open ? (
            applicable && sien ? (
              <Button type="primary" data-operation="apply" onClick={() => { setRefus(null); setConfirmer(true); }}>Appliquer…</Button>
            ) : (
              <>
                <Button type="primary" disabled>Appliquer</Button>
                <span className="df-discret">{c.rejected ? `Impossible d'appliquer : ${pluriel(c.rejected, 'ligne refusée', 'lignes refusées')}.` : `Seule la personne qui a contrôlé ce fichier peut l'appliquer : ${lot.by.label}.`}</span>
              </>
            )
          ) : null}
          {fenetre.open && lot.status !== 'applied' ? <Link to={adresses.reprise(reprise.id)}><Button>{c.rejected ? 'Contrôler un fichier corrigé' : 'Contrôler un autre fichier'}</Button></Link> : null}
          <Link to={adresses.reprises}><Button type="link">Retour aux reprises</Button></Link>
        </div>
      </Card>
      {confirmer ? (
        <ConfirmationDeLApplication
          reprise={reprise}
          lot={lot}
          nomPluriel={(entite?.label.plural ?? 'enregistrements').toLowerCase()}
          fermer={() => setConfirmer(false)}
          refuse={(e) => { setConfirmer(false); setRefus(e); }}
        />
      ) : null}
      <JournalDesFichiers reprise={reprise} recents={5} />
    </div>
  );
}

/** Une ligne de tableau par remarque ; une ligne sans remarque n'a que son issue. */
interface RangeeDeLigne {
  cle: string;
  ligne: LigneDeLot;
  nature: 'erreur' | 'avertissement' | null;
  remarque: RemarqueDeLigne | null;
}

function rangees(lignes: readonly LigneDeLot[]): RangeeDeLigne[] {
  return lignes.flatMap((l) => {
    const remarques: RangeeDeLigne[] = [
      ...(l.errors ?? []).map((r, i) => ({ cle: `${l.line}-e${i}`, ligne: l, nature: 'erreur' as const, remarque: r })),
      ...(l.warnings ?? []).map((r, i) => ({ cle: `${l.line}-a${i}`, ligne: l, nature: 'avertissement' as const, remarque: r })),
    ];
    return remarques.length ? remarques : [{ cle: `${l.line}`, ligne: l, nature: null, remarque: null }];
  });
}

/** Lien vers l'enregistrement d'une ligne, par le premier écran de l'entité accessible à la session. */
function lienDeLEnregistrement(meta: MetaApplication, entite: string, id: string | undefined): string | null {
  if (!id) return null;
  const ecran = ecransDeLEntite(meta, entite)[0];
  return ecran ? adresses.enregistrement(ecran, id) : null;
}

function LignesDuLot({ reprise, lot, filtre, colonne, page, chargement, changerFiltre, changerColonne, changerPage }: {
  reprise: Reprise; lot: LotDeReprise; filtre: Filtre; colonne: string | null; page: number; chargement: boolean;
  changerFiltre: (f: Filtre) => void; changerColonne: (c: string | null) => void; changerPage: (p: number) => void;
}) {
  const { api } = useSocle();
  const { meta } = useApplication();
  const [telechargement, setTelechargement] = useState(false);
  const issues = lot.status === 'applied' ? ISSUES_APPLIQUEES : ISSUES;
  const comptesParColonne = lot.columns ?? {};
  const nature = filtre === 'warnings' ? 'warnings' : 'errors';
  const options = [
    { value: '', label: 'Toutes les colonnes' },
    ...reprise.columns.map((c) => {
      const n = comptesParColonne[c.header]?.[nature] ?? 0;
      return { value: c.header, label: n ? `${c.header} (${pluriel(n, filtre === 'warnings' ? 'avertissement' : 'ligne refusée', filtre === 'warnings' ? 'avertissements' : 'lignes refusées')})` : c.header };
    }),
  ];
  const libelleFiltre = { rejected: 'Lignes refusées', warnings: 'Lignes à avertissement', all: 'Toutes les lignes', remarques: 'Lignes refusées ou à avertissement' }[filtre];
  const telechargerLeCompteRendu = async () => {
    setTelechargement(true);
    try {
      telecharger(await api.compteRenduDuLot(reprise.id, lot.id), `compte-rendu-${reprise.id.replace(':', '-')}-${lot.id}.csv`);
    } finally {
      setTelechargement(false);
    }
  };
  return (
    <section className="df-reprise-lignes" aria-label="Lignes du compte rendu">
      <h3 className="df-reprise-sous-titre">Lignes du compte rendu</h3>
      <div className="df-reprise-filtres">
        <Segmented<Filtre>
          value={filtre}
          onChange={changerFiltre}
          options={[
            { value: 'rejected', label: `Refusées (${nombre(lot.counts.rejected)})` },
            { value: 'warnings', label: `Avertissements (${nombre(lot.counts.warnings)})` },
            { value: 'all', label: `Toutes (${nombre(lot.file.lines)})` },
          ]}
        />
        <label className="df-reprise-colonne">
          <span>Colonne</span>
          <Select<string> value={colonne ?? ''} options={options} onChange={(v) => changerColonne(v || null)} style={{ minWidth: 260 }} disabled={filtre === 'all'} />
        </label>
        <Button onClick={() => void telechargerLeCompteRendu()} loading={telechargement}>Télécharger le compte rendu (CSV)</Button>
      </div>
      <p className="df-discret">Le compte rendu donne la ligne, la colonne et la raison, sans aucune valeur du fichier.</p>
      <p className="df-discret" role="status">{libelleFiltre}{colonne ? ` pour la colonne ${colonne}` : ''} : {pluriel(lot.total ?? 0, 'ligne')}</p>
      <div className="df-tableau">
        <Table<RangeeDeLigne>
          size="small"
          rowKey="cle"
          loading={chargement}
          dataSource={rangees(lot.items ?? [])}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={filtre === 'rejected' ? 'Aucune ligne refusée.' : filtre === 'warnings' ? 'Aucun avertissement.' : 'Aucune ligne.'} /> }}
          pagination={{ current: page, pageSize: lot.size ?? TAILLE_DES_LIGNES, total: lot.total ?? 0, hideOnSinglePage: true, showSizeChanger: false, onChange: changerPage }}
          columns={[
            { key: 'ligne', title: 'Ligne', render: (_, r) => <span className="df-num">{r.ligne.line}</span> },
            {
              key: 'issue',
              title: 'Issue',
              render: (_, r) => (
                <>
                  <Tag color={r.ligne.outcome === 'rejected' ? 'error' : r.nature === 'avertissement' ? 'warning' : undefined}>{r.nature === 'avertissement' && r.ligne.outcome !== 'rejected' ? 'Avertissement' : issues[r.ligne.outcome]}</Tag>
                  {r.ligne.closedCorrection ? <Tag>Correction d'un dossier clos</Tag> : null}
                </>
              ),
            },
            { key: 'colonne', title: 'Colonne', render: (_, r) => (r.remarque ? r.remarque.column ?? 'Toute la ligne' : '') },
            { key: 'raison', title: 'Raison', render: (_, r) => r.remarque?.message ?? '' },
            {
              key: 'enregistrement',
              title: <span className="df-masque">Enregistrement</span>,
              render: (_, r) => {
                const lien = lienDeLEnregistrement(meta, lot.entity, r.ligne.record);
                return lien ? <Link to={lien} aria-label={`Ouvrir l'enregistrement de la ligne ${r.ligne.line}`}>Ouvrir</Link> : null;
              },
            },
          ]}
        />
      </div>
    </section>
  );
}

/** Fenêtre de confirmation : le plan, puis le même fichier redéposé, reconnu par son empreinte SHA-256. */
function ConfirmationDeLApplication({ reprise, lot, nomPluriel, fermer, refuse }: {
  reprise: Reprise; lot: LotDeReprise; nomPluriel: string; fermer: () => void; refuse: (e: ErreurApi) => void;
}) {
  const { api, region } = useSocle();
  const { cle } = useApplication();
  const memoire = useQueryClient();
  const [fichier, setFichier] = useState<File | null>(null);
  const [reconnu, setReconnu] = useState<boolean | null>(null);
  const c = lot.counts;
  const application = useMutation({
    mutationFn: (f: File) => api.appliquerUnLot(reprise.id, lot.id, f, f.name, lot.plan.sha256),
    onSuccess: (applique) => {
      memoire.setQueryData(cles.lotDeReprise(cle, reprise.id, lot.id, { outcome: 'rejected', column: null, page: 1 }), applique);
      void memoire.invalidateQueries({ queryKey: cles.reprises(cle) });
      void memoire.invalidateQueries({ queryKey: cles.lotsDeReprise(cle, reprise.id) });
      void memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
      fermer();
    },
    onError: (e) => {
      void memoire.invalidateQueries({ queryKey: cles.lotsDeReprise(cle, reprise.id) });
      if (estErreurApi(e) && e.code !== 'import-busy' && e.code !== 'import-file-changed') refuse(e);
    },
  });
  const choisir = async (f: File) => {
    application.reset();
    setFichier(f);
    setReconnu(null);
    setReconnu((await empreinte(f)) === lot.file.sha256);
  };
  const enCours = application.isPending;
  const erreur = application.error && estErreurApi(application.error) ? application.error : null;
  return (
    <Modal
      open
      className="df-reprise-confirmation"
      title={`Appliquer ce fichier ?`}
      onCancel={enCours ? undefined : fermer}
      closable={!enCours}
      maskClosable={false}
      footer={[
        <Button key="annuler" onClick={fermer} disabled={enCours}>Annuler</Button>,
        <Button key="appliquer" type="primary" danger={false} data-operation="apply-confirm" disabled={!fichier || reconnu !== true || enCours} loading={enCours} onClick={() => fichier && application.mutate(fichier)}>
          {c.created + c.updated ? `Appliquer et écrire ${pluriel(c.created + c.updated, nomPluriel.replace(/s$/, ''), nomPluriel)}` : 'Appliquer'}
        </Button>,
      ]}
    >
      <p className="df-discret">Ce qui sera écrit, d'après le contrôle du {formaterInstant(lot.checkedAt, region.fuseau)}</p>
      <ul className="df-reprise-comptes df-reprise-comptes-plan">
        <li data-compte="created"><span>Créations</span><strong>{nombre(c.created)}</strong></li>
        <li data-compte="updated"><span>Modifications</span><strong>{nombre(c.updated)}</strong></li>
        <li data-compte="unchanged"><span>Lignes inchangées (non touchées)</span><strong>{nombre(c.unchanged)}</strong></li>
        <li data-compte="warnings"><span>Avertissements</span><strong>{nombre(c.warnings)}</strong></li>
      </ul>
      <p>Tout est écrit, ou rien : si une seule ligne est refusée au moment d'écrire, rien n'est écrit.</p>
      <p className="df-discret">La confirmation porte sur ce plan précis. Si les données de l'application ont changé depuis le contrôle, l'application est refusée et il faudra recontrôler le fichier.</p>
      {enCours ? <Alert type="info" showIcon role="status" title="Écriture en cours" description="Ne fermez pas cette page. Tout sera écrit, ou rien." /> : null}
      {erreur && (erreur.code === 'import-busy' || erreur.code === 'import-file-changed') ? <ProblemeDEnvoi erreur={erreur} reessayer={fichier ? () => application.mutate(fichier) : undefined} /> : null}
      <Upload.Dragger className="df-reprise-zone" accept=".csv,text/csv" multiple={false} showUploadList={false} disabled={enCours} beforeUpload={(f) => { void choisir(f); return false; }}>
        <p className="ant-upload-text">Déposez de nouveau le même fichier</p>
        <p className="ant-upload-hint">Le fichier n'est jamais conservé par l'application. Il doit être identique à celui que vous avez contrôlé ({taille(lot.file.size)}).</p>
      </Upload.Dragger>
      {fichier ? (
        reconnu === null ? <p className="df-discret" role="status">Vérification du fichier…</p>
          : reconnu ? <Alert className="df-reprise-reconnu" type="success" showIcon title={<>{fichier.name} · {taille(fichier.size)} : c'est bien le fichier contrôlé.</>} />
            : (
              <Alert
                className="df-reprise-non-reconnu"
                type="error"
                showIcon
                role="alert"
                title="Ce n'est pas le fichier contrôlé."
                description={<>Déposez exactement le fichier contrôlé le {formaterInstant(lot.checkedAt, region.fuseau)} ({taille(lot.file.size)}), ou contrôlez celui-ci. Rien n'a été écrit. Le fichier déposé n'est pas conservé.</>}
                action={<Link to={adresses.reprise(reprise.id)}><Button size="small">Contrôler ce fichier</Button></Link>}
              />
            )
      ) : null}
      <p className="df-discret">Seule la personne qui a contrôlé ce fichier peut l'appliquer : {lot.by.label}.</p>
    </Modal>
  );
}

/** Refus de l'application : rien n'a été écrit ; ce qu'il faut faire ensuite. */
function RefusDeLApplication({ erreur, reprise, lot }: { erreur: ErreurApi; reprise: Reprise; lot: LotDeReprise }) {
  const { region } = useSocle();
  const recontroler = <Link to={adresses.reprise(reprise.id)}><Button type="primary">Recontrôler le fichier</Button></Link>;
  if (erreur.code === 'import-plan-changed') {
    const ecarts = (erreur.probleme.errors ?? []) as unknown as { line: number; planned: string | null; outcome: string }[];
    return (
      <Card className="df-carte df-reprise-refus" data-code={erreur.code} title={<h2 className="df-carte-titre">{titreDuRefus(erreur.code)}</h2>}>
        <p>Entre le contrôle du {formaterInstant(lot.checkedAt, region.fuseau)} et l'application, des données ont été saisies ou modifiées dans l'application. Le plan que vous aviez confirmé n'est plus le même. Recontrôlez le fichier pour voir le nouveau plan.</p>
        {ecarts.length ? (
          <div className="df-tableau">
            <Table
              size="small"
              rowKey="line"
              pagination={false}
              dataSource={ecarts}
              columns={[
                { key: 'ligne', title: 'Ligne', render: (_, e) => e.line },
                { key: 'prevu', title: 'Prévue', render: (_, e) => (e.planned ? ISSUES[e.planned] ?? e.planned : 'Absente du contrôle') },
                { key: 'maintenant', title: 'Maintenant', render: (_, e) => ISSUES[e.outcome] ?? e.outcome },
              ]}
            />
          </div>
        ) : null}
        <p className="df-discret">Une reprise ne modifie jamais un enregistrement saisi ou modifié dans l'application depuis sa reprise.</p>
        <div className="df-actions">{recontroler}</div>
      </Card>
    );
  }
  if (erreur.code === 'import-rejected') {
    const lignes = (erreur.probleme.errors ?? []) as unknown as LigneDeLot[];
    return (
      <Card className="df-carte df-reprise-refus" data-code={erreur.code} title={<h2 className="df-carte-titre">{titreDuRefus(erreur.code)}</h2>}>
        <p>{erreur.detail}. Une application écrit tout ou rien : corrigez ces lignes, puis contrôlez le fichier de nouveau.</p>
        <div className="df-tableau">
          <Table<RangeeDeLigne>
            size="small"
            rowKey="cle"
            pagination={false}
            dataSource={rangees(lignes)}
            columns={[
              { key: 'ligne', title: 'Ligne', render: (_, r) => r.ligne.line },
              { key: 'colonne', title: 'Colonne', render: (_, r) => (r.remarque ? r.remarque.column ?? 'Toute la ligne' : '') },
              { key: 'raison', title: 'Raison', render: (_, r) => r.remarque?.message ?? '' },
            ]}
          />
        </div>
        <div className="df-actions">{recontroler}</div>
      </Card>
    );
  }
  const avertissement = erreur.code === 'import-applied' || erreur.code === 'import-stale';
  return (
    <Alert
      className="df-reprise-refus"
      data-code={erreur.code}
      type={avertissement ? 'warning' : 'error'}
      showIcon
      role="alert"
      title={titreDuRefus(erreur.code)}
      description={<>{erreur.detail}. Rien n'a été écrit.</>}
      action={erreur.code === 'import-applied' ? undefined : recontroler}
    />
  );
}

function ResultatDeLApplication({ reprise, lot }: { reprise: Reprise; lot: LotDeReprise }) {
  const { region } = useSocle();
  const { meta } = useApplication();
  const c = lot.counts;
  const entite = meta.entities[lot.entity];
  const rien = c.created + c.updated === 0;
  const circuits = (entite?.workflows?.length ?? 0) > 0;
  return (
    <Result
      className="df-reprise-succes"
      status="success"
      title={rien ? `Rien à écrire : les ${pluriel(lot.file.lines, 'ligne')} sont déjà dans l'application, à l'identique.` : `Fichier appliqué : ${phraseDesComptes(meta, lot.entity, c)}`}
      subTitle={rien
        ? `Aucun enregistrement créé ni modifié. Le fichier a été appliqué sans effet le ${formaterInstant(lot.appliedAt!, region.fuseau)}.`
        : `${pluriel(c.unchanged, 'ligne inchangée', 'lignes inchangées')}. Appliqué par ${lot.by.label} le ${formaterInstant(lot.appliedAt!, region.fuseau)}. Les enregistrements repris portent la mention « Repris de ${reprise.label} ».`}
      extra={[
        <Link key="retour" to={adresses.reprises}><Button type="primary">Retour aux reprises</Button></Link>,
      ]}
    >
      {!rien && circuits ? <p className="df-discret">Et ensuite : les enregistrements repris en attente d'approbation sont arrivés dans la corbeille de leurs approbateurs.</p> : null}
    </Result>
  );
}
