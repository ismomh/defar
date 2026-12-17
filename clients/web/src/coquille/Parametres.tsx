// Page « Paramètres » : les paramètres applicatifs de l'application (docs/conception-parametres.md,
// décision 3). Tout utilisateur connecté lit les valeurs ; qui a le droit write (rubrique settings de
// roles.json) les change, revient au défaut et lit le journal. La page n'existe que si le modèle déclare
// des paramètres (clé settings de /api/meta/app) ; l'entrée de menu n'apparaît que si l'utilisateur peut
// en modifier au moins un.
import { useEffect, useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Collapse, Empty, Form, Popconfirm, Skeleton, Table, Tag } from 'antd';
import { estErreurApi } from '../api/client';
import type { ChangementDeParametre, Parametre } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { PageDErreur } from '../ecrans/Erreurs';
import { formaterInstant } from '../formats/dates';
import { memeValeur, membreDuParametre, natureDuChangement, parModule, texteDesBornes, texteDuChangement, texteDuParametre } from '../modele/parametres';
import { cles } from '../outils';
import { Saisie } from '../rendu/Saisie';

export function PageParametres() {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const nom = meta.app.label ?? meta.app.name;
  useEffect(() => { document.title = `Paramètres — ${nom}`; }, [nom]);
  // Sans paramètre dans le modèle, les routes n'existent pas : la page ne les appelle pas.
  const declares = meta.settings !== undefined;
  const lecture = useQuery({ queryKey: cles.parametres(cle), queryFn: ({ signal }) => api.parametres(signal), enabled: declares });
  if (!declares) return <PageDErreur sorte="introuvable" />;

  const parametres = lecture.data ?? [];
  const modifiables = parametres.filter((p) => p.editable).length;
  const groupes = parModule(parametres);
  return (
    <div className="df-ecran df-parametres" aria-busy={lecture.isFetching ? 'true' : undefined}>
      <div className="df-titre df-titre-1">
        <div className="df-titre-textes">
          <h1>Paramètres</h1>
          <p className="df-sous-titre">
            {modifiables > 0
              ? "Valeurs de l'application que votre rôle peut changer en service : un changement s'applique dès son enregistrement, sans nouvelle livraison."
              : "Valeurs de l'application, en consultation : seuls les rôles habilités les changent."}
          </p>
        </div>
      </div>
      <p className="df-discret">Ces valeurs ne sont pas confidentielles : tout utilisateur connecté peut les lire.</p>
      {lecture.isError ? (
        <Alert type="error" showIcon title="Les paramètres n'ont pas pu être lus" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />
      ) : lecture.isPending ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : parametres.length === 0 ? (
        <Empty className="df-vide-bloc" description="Cette application ne déclare aucun paramètre." />
      ) : (
        groupes.map((g) => (
          <section key={g.module} className="df-parametres-module" aria-label={groupes.length > 1 ? meta.modules[g.module]?.label ?? g.module : undefined}>
            {groupes.length > 1 ? <h2 className="df-col-titre">{meta.modules[g.module]?.label ?? g.module}</h2> : null}
            {g.parametres.map((p) => <CarteDeParametre key={p.id} p={p} niveau={groupes.length > 1 ? 3 : 2} />)}
          </section>
        ))
      )}
    </div>
  );
}

function CarteDeParametre({ p, niveau }: { p: Parametre; niveau: 2 | 3 }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  const titre = useId();
  const bornes = texteDesBornes(meta, p, region);
  const Titre = niveau === 2 ? 'h2' : 'h3';
  return (
    <Card
      className="df-carte df-parametre"
      data-parametre={p.id}
      role="region"
      aria-labelledby={titre}
      title={<Titre id={titre} className="df-parametre-titre">{p.label}</Titre>}
      extra={p.isDefault ? <Tag className="df-parametre-etat">Valeur par défaut</Tag> : <Tag className="df-parametre-etat" color="blue">Modifiée</Tag>}
    >
      {p.description ? <p className="df-texte df-parametre-description">{p.description}</p> : null}
      <dl className="df-parametre-faits">
        <div><dt>Valeur actuelle</dt><dd className="df-parametre-valeur" data-valeur={JSON.stringify(p.value)}>{texteDuParametre(meta, p, p.value, region)}</dd></div>
        <div><dt>Défaut livré</dt><dd>{texteDuParametre(meta, p, p.default, region)}</dd></div>
        {bornes ? <div><dt>Valeurs admises</dt><dd>{bornes}</dd></div> : null}
      </dl>
      {p.editable ? <ModificationDuParametre p={p} /> : null}
      {p.editable ? <JournalDuParametre p={p} /> : null}
    </Card>
  );
}

/** Saisie de la nouvelle valeur, enregistrement, retour au défaut ; 409 et 422 rendus dans la carte. */
function ModificationDuParametre({ p }: { p: Parametre }) {
  const { api, region } = useSocle();
  const { cle, meta } = useApplication();
  const { message } = App.useApp();
  const memoire = useQueryClient();
  const id = useId();
  const [saisie, setSaisie] = useState<unknown>(p.value);
  const [erreur, setErreur] = useState<string | null>(null);
  const [conflit, setConflit] = useState<string | null>(null);
  // Vrai seulement après un 409 sur « Enregistrer » : la saisie de l'utilisateur est alors gardée. Après un
  // 409 sur « Revenir au défaut », la saisie suit la valeur relue (personne n'a saisi l'ancienne valeur).
  const [garderSaisie, setGarderSaisie] = useState(false);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  // Une valeur relue (écriture, retour au défaut, réinitialisation de l'essai) remplace la saisie, sauf
  // après un conflit sur « Enregistrer » : la saisie est alors gardée pour être enregistrée de nouveau sur
  // la valeur relue.
  useEffect(() => {
    if (!garderSaisie) setSaisie(p.value);
  }, [p.value, p._version]); // eslint-disable-line react-hooks/exhaustive-deps

  const relire = () => memoire.invalidateQueries({ queryKey: cles.donnees(cle) });

  const ecrire = async (action: 'modifier' | 'defaut') => {
    if (occupe) return;
    setOccupe(true);
    setErreur(null);
    setConflit(null);
    setGarderSaisie(false);
    setProbleme(null);
    try {
      const resultat = action === 'modifier' ? await api.modifierParametre(p.id, saisie, p._version) : await api.revenirAuDefaut(p.id, p._version);
      setSaisie(resultat.value);
      memoire.setQueryData<Parametre[]>(cles.parametres(cle), (avant) => avant?.map((x) => (x.id === resultat.id ? resultat : x)));
      // Un paramètre change ce que le serveur rend ailleurs (conditions, listes, étapes) : tout est relu.
      void relire();
      if (resultat._version === p._version) void message.info(`« ${p.label} » : rien n'a changé.`);
      else void message.success(action === 'defaut' ? `« ${p.label} » est revenu à son défaut : ${texteDuParametre(meta, p, resultat.value, region)}.` : `« ${p.label} » vaut désormais ${texteDuParametre(meta, p, resultat.value, region)}.`);
    } catch (e) {
      if (estErreurApi(e) && e.status === 422) {
        setErreur(e.erreurs.filter((x) => x.path === 'value').map((x) => x.message).join(' ') || e.detail);
      } else if (estErreurApi(e) && e.status === 409) {
        setGarderSaisie(action === 'modifier');
        setConflit(action === 'modifier'
          ? "Ce paramètre a été changé par quelqu'un d'autre depuis que vous l'avez lu. La valeur actuelle vient d'être relue ; votre saisie est gardée : enregistrez-la de nouveau si elle convient toujours."
          : "Ce paramètre a été changé par quelqu'un d'autre depuis que vous l'avez lu. La valeur actuelle vient d'être relue : revenez au défaut de nouveau si c'est toujours voulu.");
        await relire();
      } else {
        setProbleme(estErreurApi(e) ? e.detail : "Une erreur inattendue s'est produite.");
        if (estErreurApi(e) && (e.status === 403 || e.status === 404)) void relire();
      }
    } finally {
      setOccupe(false);
    }
  };

  const modifiee = !memeValeur(saisie, p.value);
  return (
    <div className="df-parametre-modification">
      {conflit ? <Alert className="df-parametre-conflit" type="warning" showIcon title="Changé entre-temps" description={conflit} /> : null}
      {probleme ? <Alert type="error" showIcon title="Le changement n'a pas été enregistré" description={probleme} /> : null}
      <Form layout="vertical" component="div">
        <div className="df-champ" data-champ="value">
          <Form.Item
            label="Nouvelle valeur"
            htmlFor={id}
            validateStatus={erreur ? 'error' : undefined}
            help={erreur ? <span role="alert">{erreur}</span> : undefined}
            extra={p.unit && p.type !== 'boolean' && p.type !== 'enum' ? `En ${p.unit}.` : undefined}
          >
            <Saisie
              id={id}
              membre={membreDuParametre(p)}
              entite={null}
              valeur={saisie}
              onChange={(v) => { setSaisie(v); setErreur(null); }}
              invalide={erreur !== null}
              obligatoire
            />
          </Form.Item>
        </div>
      </Form>
      <div className="df-actions">
        <Button type="primary" data-operation="save" disabled={!modifiee} aria-busy={occupe ? 'true' : undefined} onClick={() => void ecrire('modifier')}>
          Enregistrer
        </Button>
        <Popconfirm
          title="Revenir au défaut ?"
          description={`« ${p.label} » vaudra ${texteDuParametre(meta, p, p.default, region)}, le défaut livré, et le suivra s'il change dans une version suivante.`}
          okText="Revenir au défaut"
          cancelText="Annuler"
          onConfirm={() => void ecrire('defaut')}
          disabled={p.isDefault}
        >
          <Button data-operation="reset" disabled={p.isDefault}>Revenir au défaut</Button>
        </Popconfirm>
      </div>
    </div>
  );
}

const TAILLE_DU_JOURNAL = 10;

/** Journal du paramètre, chargé à l'ouverture (réservé au droit write). */
function JournalDuParametre({ p }: { p: Parametre }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <Collapse
      className="df-parametre-journal"
      ghost
      size="small"
      activeKey={ouvert ? ['journal'] : []}
      onChange={(cles) => setOuvert((Array.isArray(cles) ? cles : [cles]).includes('journal'))}
      items={[{ key: 'journal', label: 'Journal des changements', children: ouvert ? <TableDuJournal p={p} /> : null }]}
    />
  );
}

function TableDuJournal({ p }: { p: Parametre }) {
  const { api, region } = useSocle();
  const { cle, meta } = useApplication();
  const [page, setPage] = useState(1);
  const lecture = useQuery({
    queryKey: [...cles.journalDuParametre(cle, p.id, page), p._version],
    queryFn: ({ signal }) => api.journalDuParametre(p.id, { page, size: TAILLE_DU_JOURNAL }, signal),
  });
  if (lecture.isError) {
    return <Alert type="error" showIcon title="Le journal n'a pas pu être lu" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />;
  }
  return (
    <div className="df-tableau">
      <Table<ChangementDeParametre>
        rowKey={(c) => `${c.at}|${c.by.login ?? ''}|${JSON.stringify(c.after)}|${String(c.reset)}`}
        size="small"
        loading={lecture.isPending}
        dataSource={lecture.data?.items ?? []}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: lecture.isPending ? ' ' : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Jamais changé : le paramètre a toujours valu son défaut livré." /> }}
        pagination={{ current: page, pageSize: TAILLE_DU_JOURNAL, total: lecture.data?.total ?? 0, hideOnSinglePage: true, showSizeChanger: false, onChange: setPage }}
        columns={[
          { key: 'quand', title: 'Quand', render: (_, c) => formaterInstant(c.at, region.fuseau) },
          { key: 'qui', title: 'Par', render: (_, c) => c.by.label },
          {
            key: 'changement',
            title: 'Changement',
            render: (_, c) => <span data-nature={natureDuChangement(c)}>{texteDuChangement(meta, p, c, region)}</span>,
          },
        ]}
      />
    </div>
  );
}
