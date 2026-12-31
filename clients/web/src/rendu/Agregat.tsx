// Composants agrégés (attribut measure, docs/metamodele.md, « Agrégats ») : tableau, indicateur et
// graphique remplis par GET /api/data/{module}/{Entité}/aggregate. Le filtre combine la règle du
// composant et les critères choisis par l'utilisateur (attribut filters), comme au-dessus d'une liste.
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Empty, Statistic, Table } from 'antd';
import { estErreurApi } from '../api/client';
import type { Agregat, ParametresDAgregat, Reference } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { cleDeGroupe, decimalesDAgregat, donneesDeGraphique, estNumerique, metaDeLaSource, texteDeCellule } from '../modele/agregats';
import { resoudreChemin } from '../modele/modele';
import { cles } from '../outils';
import { useEcran, useExportable } from './contexte';
import { Graphique, sorteDe } from './Graphique';
import { icone } from './icones';
import { booleen, liste, nombre, texte, type Composant } from './noeuds';
import { Criteres, cheminsFiltrables, conjonction, expressionDeFiltre, type CriteresProposes } from './Tableau';

/** Un composant est agrégé dès qu'il porte measure. */
export const estAgrege = (c: Composant): boolean => Object.hasOwn(c.attributs, 'measure');

interface LectureDAgregat {
  entite: Reference | null;
  agregat: Agregat | undefined;
  chargement: boolean;
  erreur: unknown;
  relire(): void;
  criteres: CriteresProposes;
  critereActif: boolean;
  /** Critères de l'utilisateur seuls, sans la règle du composant. */
  choisis: unknown;
}

/** Lecture de l'agrégat d'un composant, avec les critères choisis par l'utilisateur. */
export function useAgregat(c: Composant): LectureDAgregat {
  const { api, region } = useSocle();
  const application = useApplication();
  const { cle } = application;
  const ecran = useEcran();
  const entite = texte(c, 'entity') ?? ecran.entite;
  const source = texte(c, 'source');
  const meta = useMemo(() => metaDeLaSource(application.meta, entite, source), [application.meta, entite, source]);
  const [filtres, setFiltres] = useState<Record<string, unknown>>({});
  const cheminsDeFiltre = useMemo(() => cheminsFiltrables(meta, entite, liste(c, 'filters')), [c, entite, meta]);
  const regle = texte(c, 'filter');
  const choisis = useMemo(() => conjonction(cheminsDeFiltre.map((chemin) => expressionDeFiltre(chemin, resoudreChemin(meta, entite, chemin).membre, filtres[chemin], region.fuseau))), [cheminsDeFiltre, entite, filtres, meta, region.fuseau]);
  const parametres = useMemo<ParametresDAgregat>(() => {
    const p: ParametresDAgregat = { group: liste(c, 'group'), measure: liste(c, 'measure') };
    if (source) p.source = source;
    const tri = liste(c, 'sort');
    if (tri.length) p.sort = tri;
    const limite = nombre(c, 'limit');
    if (limite !== undefined) p.limit = limite;
    const filtre = regle ? conjonction([{ rule: regle }, choisis]) : choisis;
    if (filtre !== undefined) p.filter = filtre;
    return p;
  }, [c, choisis, regle, source]);
  const lisible = entite !== null && meta.entities[entite] !== undefined;
  const lecture = useQuery({
    queryKey: cles.agregat(cle, entite ?? '', parametres),
    queryFn: ({ signal }) => api.agreger(entite!, parametres, signal),
    enabled: lisible,
    retry: false,
  });
  return {
    entite,
    agregat: lecture.data,
    chargement: lisible && lecture.isPending,
    erreur: lisible ? lecture.error : null,
    relire: () => { void lecture.refetch(); },
    criteres: {
      meta,
      entite,
      rechercheProposee: false,
      recherche: '',
      chercher: () => undefined,
      cheminsDeFiltre,
      filtres,
      filtrer: (chemin, valeur) => setFiltres((avant) => ({ ...avant, [chemin]: valeur })),
    },
    choisis,
    critereActif: Object.values(filtres).some((v) => v !== undefined && v !== null && v !== ''),
  };
}

function Panne({ lecture }: { lecture: LectureDAgregat }) {
  const e = lecture.erreur;
  return (
    <Alert
      type="error"
      showIcon
      title="Les chiffres n'ont pas pu être calculés"
      description={estErreurApi(e) ? e.detail : "Une erreur inattendue s'est produite."}
      action={<Button size="small" onClick={lecture.relire}>Réessayer</Button>}
    />
  );
}

/** Tableau agrégé : regroupements puis mesures ; avec deux regroupements, la première colonne est fusionnée sur ses rangées. */
export function TableauAgrege({ c }: { c: Composant }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  const lecture = useAgregat(c);
  const { agregat, choisis } = lecture;
  useExportable(c, useMemo(() => ({ criteres: { filter: choisis } }), [choisis]));
  if (lecture.erreur) return <Panne lecture={lecture} />;
  const colonnes = agregat?.columns ?? [];
  const titres = liste(c, 'columns');
  const rangees = agregat?.rows ?? [];
  const deuxGroupes = colonnes.filter((col) => col.kind === 'group').length === 2;
  // Fusion de la première colonne : nombre de rangées consécutives de même premier groupe.
  const fusion = rangees.map((r, i) => {
    if (!deuxGroupes || !colonnes[0]) return 1;
    const cle = cleDeGroupe(r[colonnes[0].key]);
    if (i > 0 && cleDeGroupe(rangees[i - 1]![colonnes[0].key]) === cle) return 0;
    let n = 1;
    while (i + n < rangees.length && cleDeGroupe(rangees[i + n]![colonnes[0].key]) === cle) n += 1;
    return n;
  });
  const vide = lecture.critereActif ? 'Aucun résultat pour ces critères' : texte(c, 'empty') ?? 'Aucun groupe';
  return (
    <div className="df-tableau df-agregat" data-id={texte(c, 'id')}>
      <Criteres d={lecture.criteres} />
      <Table<Record<string, unknown> & { _rang: number }>
        size="middle"
        rowKey="_rang"
        pagination={false}
        loading={lecture.chargement}
        // Jusqu'à quatre colonnes, le tableau tient dans sa carte (en-têtes sur deux lignes au besoin) :
        // pas de défilement horizontal qui cacherait la dernière mesure dans une demi-largeur d'écran.
        scroll={colonnes.length > 4 ? { x: 'max-content' } : undefined}
        dataSource={rangees.map((r, i) => ({ ...r, _rang: i }))}
        locale={{ emptyText: lecture.chargement ? ' ' : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={vide} /> }}
        columns={colonnes.map((col, k) => ({
          key: col.key,
          title: titres.length === colonnes.length ? titres[k] : col.label,
          align: estNumerique(col) ? 'right' as const : undefined,
          onCell: k === 0 && deuxGroupes ? (_r: unknown, i?: number) => ({ rowSpan: fusion[i ?? 0] }) : undefined,
          render: (_v: unknown, r: Record<string, unknown>) => texteDeCellule(meta, col, r[col.key], region, agregat?.entity),
        }))}
        footer={agregat?.truncated ? () => <span className="df-discret">{`${rangees.length} premiers groupes sur ${agregat.total}`}</span> : undefined}
      />
    </div>
  );
}

/** Indicateur agrégé : la valeur de l'unique rangée, mise en forme selon son type. */
export function IndicateurAgrege({ c }: { c: Composant }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  const lecture = useAgregat(c);
  const colonne = lecture.agregat?.columns.find((col) => col.kind === 'measure');
  const brute = colonne ? lecture.agregat?.rows[0]?.[colonne.key] : undefined;
  let valeur: ReactNode = '—';
  if (lecture.erreur) valeur = <span className="df-discret" title={estErreurApi(lecture.erreur) ? lecture.erreur.detail : undefined}>indisponible</span>;
  else if (colonne) valeur = texteDeCellule(meta, colonne, brute ?? null, region, lecture.agregat?.entity);
  return (
    <Card className="df-indicateur" size="small" data-id={texte(c, 'id')}>
      <Statistic title={texte(c, 'label')} valueRender={() => valeur} loading={lecture.chargement} prefix={icone(texte(c, 'icon'), false)} />
    </Card>
  );
}

/** Graphique agrégé : premier regroupement en catégories, second en séries, mesure unique en valeurs. */
export function GraphiqueAgrege({ c }: { c: Composant }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  const lecture = useAgregat(c);
  if (lecture.erreur) return <Panne lecture={lecture} />;
  const mesure = lecture.agregat?.columns.find((col) => col.kind === 'measure');
  const donnees = lecture.agregat ? donneesDeGraphique(meta, lecture.agregat, region, liste(c, 'series')) : { categories: [], series: [], valeurs: [] };
  return (
    <div className="df-agregat" data-id={texte(c, 'id')}>
      <Criteres d={lecture.criteres} />
      {lecture.chargement ? <div className="df-graphique-attente" aria-busy="true" style={{ minHeight: nombre(c, 'height', 200) }} /> : (
        <Graphique
          donnees={donnees}
          sorte={sorteDe(c)}
          titre={texte(c, 'label')}
          horizontal={booleen(c, 'horizontal')}
          empile={booleen(c, 'stacked')}
          valeurs={booleen(c, 'values')}
          hauteur={nombre(c, 'height')}
          unite={texte(c, 'unit') ?? (mesure?.unit === 'hours' ? 'h' : undefined)}
          decimales={mesure ? decimalesDAgregat(mesure, region.devise) : undefined}
          vide={lecture.critereActif ? 'Aucun résultat pour ces critères' : texte(c, 'empty')}
        />
      )}
    </div>
  );
}
