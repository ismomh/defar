// Page générique « Remplacements » (docs/conception-remplacements.md ; maquette UX-I validée ; docs/client-web.md,
// « Remplacements ») : la personne nomme qui décide à sa place pendant son absence et voit qui elle remplace ; qui
// gère les remplacements d'un module voit et déclare ceux des autres. La page n'existe que si un circuit admet un
// remplaçant (clé replacements de /api/meta/app) ; elle s'ouvre depuis le menu de la personne.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Alert, App, Button, Card, Checkbox, DatePicker, Form, Pagination, Radio, Segmented, Select, Skeleton, Table } from 'antd';
import dayjs from 'dayjs';
import { estErreurApi } from '../api/client';
import type { Acteur, NouveauRemplacement, Remplacement } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { PageDErreur } from '../ecrans/Erreurs';
import { erreursDeSaisie, erreursDuServeur, JOURS_MAX, modulesVises, periode, STATUTS, type Erreurs, type SaisieDeRemplacement } from '../modele/remplacements';
import { cles, useDiffere } from '../outils';
import { useAujourdhui } from '../rendu/aujourdhui';
import { useMedia } from '../theme/apparence';
import { useMesRemplacements } from './BandeauDesRemplacements';

const TAILLE = 20;

export function PageRemplacements() {
  const { api } = useSocle();
  const { cle, meta, session } = useApplication();
  const [parametres, setParametres] = useSearchParams();
  const [page, setPage] = useState(1);
  const nom = meta.app.label ?? meta.app.name;
  useEffect(() => { document.title = `Remplacements — ${nom}`; }, [nom]);
  const declares = meta.replacements;
  const geres = (declares?.modules ?? []).filter((m) => declares!.managed.includes(m.name));
  // Qui gère des remplacements arrive sur ceux des autres ; les siens sont à un geste.
  const vue = geres.length && parametres.get('vue') !== 'miens' ? 'geres' : 'miens';
  const saisie = parametres.get('nommer') === '1';
  const miens = useMesRemplacements(vue === 'miens');
  const autres = useQuery({ queryKey: cles.remplacements(cle, 'geres', page), queryFn: ({ signal }) => api.remplacements({ page, size: TAILLE, geres: true }, signal), enabled: declares !== undefined && vue === 'geres' });
  const boutonDeSaisie = useRef<HTMLButtonElement>(null);
  // Le formulaire refermé, le bouton qui l'ouvrait reprend le focus.
  const etaitOuvert = useRef(saisie);
  useEffect(() => {
    if (etaitOuvert.current && !saisie) boutonDeSaisie.current?.focus();
    etaitOuvert.current = saisie;
  }, [saisie]);
  if (!declares) return <PageDErreur sorte="introuvable" />;

  const changer = (suite: { vue?: string; nommer?: boolean }) => {
    const p: Record<string, string> = {};
    const v = suite.vue ?? parametres.get('vue');
    if (v) p.vue = v;
    if (suite.nommer) p.nommer = '1';
    setParametres(p, { replace: true });
  };
  const fermer = () => changer({});
  const lecture = vue === 'geres' ? autres : miens;
  const lignes = lecture.data?.items ?? [];
  return (
    <div className="df-ecran df-remplacements" aria-busy={lecture.isFetching ? 'true' : undefined}>
      <div className="df-titre df-titre-1">
        <div className="df-titre-textes">
          <h1>Remplacements</h1>
          <p className="df-sous-titre">
            {vue === 'geres'
              ? `Vous gérez les remplacements ${geres.length > 1 ? 'des modules' : 'du module'} ${geres.map((m) => m.label).join(', ')}.`
              : 'Quand vous êtes absent, une autre personne peut décider des demandes qui vous attendent.'}
          </p>
        </div>
        {saisie ? null : (
          <div className="df-titre-actions">
            <Button ref={boutonDeSaisie} type="primary" onClick={() => changer({ nommer: true })}>{vue === 'geres' ? 'Remplacer une personne absente' : 'Nommer un remplaçant'}</Button>
          </div>
        )}
      </div>
      {geres.length ? (
        <Segmented<'geres' | 'miens'> aria-label="Remplacements à montrer" value={vue} onChange={(v) => changer({ vue: v })} options={[{ value: 'geres', label: 'Ceux que je gère' }, { value: 'miens', label: 'Les miens' }]} />
      ) : null}
      {saisie ? <NouveauRemplacementCarte key={vue} pourAutrui={vue === 'geres'} modules={vue === 'geres' ? geres : declares.modules} fermer={fermer} /> : null}
      {lecture.isError ? (
        <Alert type="error" showIcon title="Les remplacements n'ont pas pu être lus" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />
      ) : lecture.isPending ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : vue === 'geres' ? (
        <>
          <Lignes lignes={lignes} colonnes={['absent', 'replacement']} vide="Aucun remplacement déclaré dans ces modules." />
          <Pagination size="small" current={page} pageSize={TAILLE} total={lecture.data?.total ?? 0} hideOnSinglePage showSizeChanger={false} onChange={setPage} />
        </>
      ) : (
        <>
          <section aria-labelledby="df-mes-remplacants">
            <h2 id="df-mes-remplacants">Mes remplaçants</h2>
            <Lignes lignes={lignes.filter((x) => x.absent.login === session.login)} colonnes={['replacement']} vide="Vous n'avez nommé personne." />
          </section>
          <section aria-labelledby="df-je-remplace">
            <h2 id="df-je-remplace">Personnes que je remplace</h2>
            <Lignes lignes={lignes.filter((x) => x.replacement.login === session.login)} colonnes={['absent']} vide="Vous ne remplacez personne." />
            {lignes.some((x) => x.replacement.login === session.login && x.canStop) ? <p className="df-remplacements-note">Vous pouvez arrêter un remplacement que vous ne pouvez pas assurer. La personne absente sera prévenue.</p> : null}
          </section>
        </>
      )}
    </div>
  );
}

const TITRES = { absent: 'Personne absente', replacement: 'Remplaçant' } as const;

/** Tableau des remplacements ; une carte par ligne sur téléphone. */
function Lignes({ lignes, colonnes, vide }: { lignes: Remplacement[]; colonnes: ('absent' | 'replacement')[]; vide: string }) {
  const { meta } = useApplication();
  const enCartes = useMedia('(max-width: 719px)');
  if (!lignes.length) return <p className="df-remplacements-vide">{vide}</p>;
  const nom = (x: Remplacement, c: 'absent' | 'replacement'): ReactNode => (c === colonnes[0] ? <strong>{x[c].label}</strong> : x[c].label);
  const etat = (x: Remplacement) => (
    <>
      <span className={`df-etat ${STATUTS[x.status].ton}`}>{STATUTS[x.status].libelle}</span>
      {x.stoppedBy ? <div className="df-discret">Arrêté par {x.stoppedBy.label}</div> : x.createdBy.login !== x.absent.login ? <div className="df-discret">Déclaré par {x.createdBy.label}</div> : null}
      {x.replacementAbsent ? <div className="df-discret">{x.replacement.label} a aussi un remplaçant sur cette période, qui ne décidera pas à sa place.</div> : null}
    </>
  );
  if (enCartes) {
    return (
      <div className="df-tableau">
        <ul className="df-cartes">
          {lignes.map((x) => (
            <li key={x.id} data-remplacement={x.id} data-statut={x.status}>
              <div className="df-carte-de-ligne-tete">{nom(x, colonnes[0]!)}</div>
              <dl>
                {colonnes.slice(1).map((c) => <div key={c}><dt>{TITRES[c]}</dt><dd>{nom(x, c)}</dd></div>)}
                <div><dt>Période</dt><dd>{periode(x)}</dd></div>
                <div><dt>Pour</dt><dd>{modulesVises(meta, x)}</dd></div>
                <div><dt>État</dt><dd>{etat(x)}</dd></div>
              </dl>
              {x.canStop ? <Arret x={x} /> : null}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div className="df-tableau">
      <Table<Remplacement>
        rowKey="id"
        size="middle"
        dataSource={lignes}
        pagination={false}
        scroll={{ x: 'max-content' }}
        onRow={(x) => ({ 'data-remplacement': x.id, 'data-statut': x.status }) as React.HTMLAttributes<HTMLElement>}
        columns={[
          ...colonnes.map((c) => ({ key: c, title: TITRES[c], render: (_: unknown, x: Remplacement) => nom(x, c) })),
          { key: 'periode', title: 'Période', render: (_, x) => periode(x) },
          { key: 'pour', title: 'Pour', render: (_, x) => modulesVises(meta, x) },
          { key: 'etat', title: 'État', render: (_, x) => etat(x) },
          { key: 'arret', title: <span className="df-masque">Arrêter</span>, align: 'right', render: (_, x) => (x.canStop ? <Arret x={x} /> : null) },
        ]}
      />
    </div>
  );
}

/** « Arrêter… », confirmé sur place. */
function Arret({ x }: { x: Remplacement }) {
  const { api } = useSocle();
  const { cle } = useApplication();
  const { message } = App.useApp();
  const memoire = useQueryClient();
  const [demande, setDemande] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const qui = `${x.replacement.label} à la place de ${x.absent.label}`;
  const arreter = async () => {
    if (occupe) return;
    setOccupe(true);
    try {
      await api.arreterUnRemplacement(x.id);
      void message.success('Remplacement arrêté.');
    } catch (e) {
      void message.error(estErreurApi(e) ? e.detail : "Le remplacement n'a pas pu être arrêté.");
    }
    setOccupe(false);
    setDemande(false);
    // Ce que la personne peut lire et décider change avec lui : tout est relu.
    await memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
  };
  if (!demande) return <Button size="small" aria-label={`Arrêter : ${qui}`} onClick={() => setDemande(true)}>Arrêter…</Button>;
  return (
    <span className="df-remplacement-arret" role="group" aria-label={`Arrêter : ${qui}`}>
      <span>Arrêter maintenant ?</span>
      <Button size="small" danger autoFocus aria-busy={occupe ? 'true' : undefined} onClick={() => void arreter()}>Arrêter</Button>
      <Button size="small" onClick={() => setDemande(false)}>Garder</Button>
    </span>
  );
}

const DE_MOI = { titre: 'Toutes les demandes que je dois approuver', note: 'Vous pourrez toujours décider vous-même.' };
const D_AUTRUI = { titre: 'Tous les modules que vous gérez', note: 'La personne absente et son remplaçant seront prévenus.' };

/** Formulaire « Nouveau remplacement » : pour soi, ou pour une personne absente par qui gère les remplacements. */
function NouveauRemplacementCarte({ pourAutrui, modules, fermer }: { pourAutrui: boolean; modules: { name: string; label: string }[]; fermer: () => void }) {
  const { api } = useSocle();
  const { cle, session } = useApplication();
  const { message } = App.useApp();
  const memoire = useQueryClient();
  const aujourdhui = useAujourdhui();
  const id = useId();
  const [saisie, setSaisie] = useState<SaisieDeRemplacement>({ absente: null, remplacant: null, du: null, au: null, modules: null });
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [probleme, setProbleme] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  // Le début est aujourd'hui tant que personne n'en a choisi un autre : l'horloge de l'essai se lit après l'ouverture.
  const [debutChoisi, setDebutChoisi] = useState(false);
  const complete = { ...saisie, du: debutChoisi ? saisie.du : aujourdhui };
  const textes = pourAutrui ? D_AUTRUI : DE_MOI;

  const poser = (suite: Partial<SaisieDeRemplacement>, champ: keyof Erreurs) => {
    setSaisie((s) => ({ ...s, ...suite }));
    setErreurs((e) => ({ ...e, [champ]: undefined }));
  };
  const enregistrer = async () => {
    if (occupe) return;
    setProbleme(null);
    const locales = erreursDeSaisie(complete, { aujourdhui, moi: session.login, pourAutrui });
    setErreurs(locales);
    if (Object.keys(locales).length) return;
    setOccupe(true);
    const corps: NouveauRemplacement = {
      ...(pourAutrui ? { absent: complete.absente!.login! } : {}),
      replacement: complete.remplacant!.login!,
      from: complete.du!,
      to: complete.au!,
      ...(complete.modules ? { modules: complete.modules } : {}),
    };
    try {
      await api.nommerUnRemplacant(corps);
      void message.success('Remplacement enregistré.');
      void memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
      fermer();
    } catch (e) {
      if (estErreurApi(e) && e.status === 422) setErreurs(erreursDuServeur(e.erreurs, pourAutrui));
      else setProbleme(estErreurApi(e) ? e.detail : "Une erreur inattendue s'est produite.");
      setOccupe(false);
    }
  };

  const champ = (nom: keyof Erreurs, libelle: string, large: boolean, contenu: ReactNode, aide?: string) => (
    <Form.Item
      className={large ? 'is-large' : undefined}
      label={libelle}
      htmlFor={`${id}-${nom}`}
      validateStatus={erreurs[nom] ? 'error' : undefined}
      help={erreurs[nom] ? <span role="alert">{erreurs[nom]}</span> : undefined}
      extra={aide}
    >
      {contenu}
    </Form.Item>
  );
  const date = (nom: 'from' | 'to', valeur: string | null, changer: (v: string | null) => void, min: string, max?: string) => (
    <DatePicker
      id={`${id}-${nom}`}
      format="DD/MM/YYYY"
      placeholder="jj/mm/aaaa"
      allowClear={false}
      value={valeur ? dayjs(valeur) : null}
      minDate={dayjs(min)}
      maxDate={max ? dayjs(max) : undefined}
      onChange={(d) => changer(d ? d.format('YYYY-MM-DD') : null)}
      aria-invalid={erreurs[nom] ? true : undefined}
    />
  );
  const debut = complete.du ?? aujourdhui;
  const parModule = modules.length <= 2;
  const choix = saisie.modules === null ? 'tous' : parModule ? saisie.modules[0]! : 'certains';
  return (
    <Card className="df-carte df-remplacement-nouveau" role="region" aria-labelledby={`${id}-titre`} title={<h2 id={`${id}-titre`} className="df-carte-titre">Nouveau remplacement</h2>}>
      {probleme ? <Alert type="error" showIcon title="Le remplacement n'a pas été enregistré" description={probleme} /> : null}
      <Form layout="vertical" component="div">
        <div className="df-remplacement-champs">
          {pourAutrui ? champ('absent', 'Personne absente', false, <ChoixDePersonne id={`${id}-absent`} absente focus valeur={saisie.absente} changer={(p) => poser({ absente: p }, 'absent')} invalide={erreurs.absent !== undefined} />) : null}
          {champ('replacement', 'Remplaçant', !pourAutrui, <ChoixDePersonne id={`${id}-replacement`} focus={!pourAutrui} modules={saisie.modules ?? (pourAutrui ? modules.map((m) => m.name) : [])} valeur={saisie.remplacant} changer={(p) => poser({ remplacant: p }, 'replacement')} invalide={erreurs.replacement !== undefined} />)}
          {champ('from', 'Du', false, date('from', complete.du, (v) => { setDebutChoisi(true); poser({ du: v }, 'from'); }, aujourdhui))}
          {champ('to', 'Au (inclus)', false, date('to', saisie.au, (v) => poser({ au: v }, 'to'), debut, dayjs(debut).add(JOURS_MAX, 'day').format('YYYY-MM-DD')))}
          {modules.length > 1 ? champ('modules', 'Pour', true, (
            <>
              <Radio.Group
                id={`${id}-modules`}
                className="df-radio-vertical"
                aria-label="Pour"
                value={choix}
                onChange={(e) => { const v = e.target.value as string; poser({ modules: v === 'tous' ? null : v === 'certains' ? [] : [v] }, 'modules'); }}
                options={[
                  { value: 'tous', label: textes.titre },
                  ...(parModule ? modules.map((m) => ({ value: m.name, label: `Le module ${m.label} seulement` })) : [{ value: 'certains', label: 'Certains modules seulement' }]),
                ]}
              />
              {choix === 'certains' ? <Checkbox.Group className="df-remplacement-modules" aria-label="Modules" value={saisie.modules ?? []} onChange={(v) => poser({ modules: v as string[] }, 'modules')} options={modules.map((m) => ({ value: m.name, label: m.label }))} /> : null}
            </>
          )) : null}
        </div>
        <p className="df-discret">Cette personne lira les demandes en attente et pourra les approuver ou les refuser. {textes.note}</p>
        <div className="df-actions">
          <Button type="primary" aria-busy={occupe ? 'true' : undefined} onClick={() => void enregistrer()}>Enregistrer</Button>
          <Button onClick={fermer}>Annuler</Button>
        </div>
      </Form>
    </Card>
  );
}

/** Personne de l'annuaire, cherchée par son nom : le serveur ne rend rien avant deux lettres. */
function ChoixDePersonne({ id, valeur, changer, invalide, focus = false, absente = false, modules = [] }: { id: string; valeur: Acteur | null; changer: (p: Acteur | null) => void; invalide: boolean; focus?: boolean; absente?: boolean; modules?: string[] }) {
  const { api } = useSocle();
  const { cle } = useApplication();
  const [recherche, setRecherche] = useState('');
  const q = useDiffere(recherche.trim(), 250);
  const assez = q.length >= 2;
  const lecture = useQuery({ queryKey: cles.candidats(cle, q, absente, modules), queryFn: ({ signal }) => api.candidatsAuRemplacement(q, { absente, modules }, signal), enabled: assez });
  const trouves = assez ? lecture.data ?? [] : [];
  return (
    <Select<string>
      id={id}
      autoFocus={focus}
      className="df-liste"
      status={invalide ? 'error' : undefined}
      aria-invalid={invalide ? true : undefined}
      aria-label={absente ? 'Personne absente' : 'Remplaçant'}
      placeholder="Chercher par le nom"
      value={valeur?.login ?? undefined}
      options={(valeur && !recherche ? [valeur] : trouves).map((p) => ({ value: p.login ?? '', label: p.label }))}
      showSearch={{ filterOption: false, onSearch: setRecherche }}
      loading={assez && lecture.isFetching}
      notFoundContent={!assez ? 'Tapez au moins deux lettres du nom.' : lecture.isError ? "La recherche n'a pas abouti." : lecture.isFetching ? 'Recherche…' : absente ? 'Personne ne porte ce nom.' : 'Personne de ce nom ne peut décider à cette place.'}
      onChange={(login) => { changer([...trouves, ...(valeur ? [valeur] : [])].find((p) => p.login === login) ?? null); setRecherche(''); }}
    />
  );
}
