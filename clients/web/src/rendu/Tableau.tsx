// Tableaux et listes reliés aux données (attribut bind = colonnes) : lecture paginée par l'API, tri,
// recherche, filtres proposés, ouverture d'une ligne, lignes liées par une relation, export CSV.
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Alert, App, Avatar, Button, DatePicker, Empty, Input, Pagination, Select, Spin, Table } from 'antd';
import { RightOutlined } from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import { estErreurApi } from '../api/client';
import type { Enregistrement, Lien, Membre, MetaApplication, ParametresDAgregat, ParametresDeListe, Reference } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { localVersInstant } from '../formats/dates';
import { deduireChamp } from '../modele/champs';
import { colonnesLiees, libelleDeChemin, resoudreChemin, tableauPrincipal, valeurAuChemin, type CheminResolu } from '../modele/modele';
import { texteDeValeur } from '../modele/valeurs';
import { cles, initiales, telecharger, useDiffere } from '../outils';
import { etapeDejaSaisie, LienModifier, TableauDeComposition, ValeurLue } from './Champ';
import { useAssistant, useEcran } from './contexte';
import { icone } from './icones';
import { booleen, liste, nombre, texte, type Composant } from './noeuds';
import { SelectLien } from './Saisie';

type Ordre = 'ascend' | 'descend';
interface Tri { chemin: string; ordre: Ordre }

const EXPORT_MAXIMAL = 5000;

/** Filtre JSON Logic d'un critère choisi par l'utilisateur, dans le sous-ensemble traduisible en requête. */
export function expressionDeFiltre(chemin: string, membre: Membre | null, valeur: unknown, fuseau: string): unknown {
  if (valeur === undefined || valeur === null || valeur === '') return null;
  const variable = { var: chemin };
  if (Array.isArray(valeur)) {
    // Période : du premier jour au dernier, bornes comprises.
    const [du, au] = valeur as [string | null, string | null];
    const bornes: unknown[] = [];
    if (membre?.type === 'datetime') {
      const debut = du ? localVersInstant(`${du}T00:00:00`, fuseau) : null;
      const fin = au ? localVersInstant(`${au}T23:59:59`, fuseau) : null;
      if (debut) bornes.push({ '>=': [variable, debut] });
      if (fin) bornes.push({ '<=': [variable, fin] });
    } else {
      if (du) bornes.push({ '>=': [variable, du] });
      if (au) bornes.push({ '<=': [variable, au] });
    }
    return bornes.length === 0 ? null : bornes.length === 1 ? bornes[0] : { and: bornes };
  }
  if (membre?.kind === 'relation') return { '==': [variable, (valeur as Lien).id] };
  if (membre?.type === 'text' || membre?.type === 'email' || membre?.type === 'phone' || membre?.type === 'url') return { in: [String(valeur), variable] };
  return { '==': [variable, valeur] };
}

/** Conjonction de filtres (les absents sont ignorés) ; undefined s'il n'en reste aucun. */
export function conjonction(filtres: unknown[]): unknown {
  const presents = filtres.filter((f) => f !== null && f !== undefined);
  return presents.length === 0 ? undefined : presents.length === 1 ? presents[0] : { and: presents };
}

/**
 * Une cellule qu'un tableur prendrait pour une formule (=, +, -, @, tabulation, retour chariot en tête) est préfixée
 * d'une apostrophe, qui la fait lire comme du texte ; un nombre signé (« -12 500,5 », « +33 6 12 ») reste tel quel.
 */
function neutraliserFormule(t: string): string {
  if (!/^[=+\-@\t\r]/.test(t)) return t;
  if (/^[+-]\d[\d\s  .,]*$/.test(t)) return t;
  return `'${t}`;
}

/** Écrit des lignes en CSV pour un tableur français : point-virgule, guillemets doublés, marque d'ordre des octets, formules neutralisées. */
export function enCsv(lignes: string[][]): string {
  const cellule = (brut: string) => {
    const t = neutraliserFormule(brut);
    return /[";\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  };
  return `﻿${lignes.map((l) => l.map(cellule).join(';')).join('\r\n')}\r\n`;
}

/** Chemins de l'attribut filters qui se proposent comme critères (relation vers un, énumération, date, texte…). */
export function cheminsFiltrables(meta: MetaApplication, entite: Reference | null, chemins: string[]): string[] {
  return chemins.filter((chemin) => {
    const m = resoudreChemin(meta, entite, chemin).membre;
    if (!m) return false;
    if (m.kind === 'relation') return (m.relation === 'manyToOne' || m.relation === 'oneToOne') && Boolean(m.target && meta.entities[m.target]);
    return m.type !== 'file' && m.type !== 'image' && m.type !== 'integer' && m.type !== 'decimal' && m.type !== 'amount' && m.type !== 'time';
  });
}

/** Ce que demande la rangée de critères au-dessus d'un tableau (liste ou agrégat). */
export interface CriteresProposes {
  entite: Reference | null;
  rechercheProposee: boolean;
  recherche: string;
  chercher(texte: string): void;
  cheminsDeFiltre: string[];
  filtres: Record<string, unknown>;
  filtrer(chemin: string, valeur: unknown): void;
}

interface Colonne {
  chemin: string;
  resolu: CheminResolu;
  libelle: string;
  triable: boolean;
  numerique: boolean;
}

interface Donnees {
  entite: Reference | null;
  colonnes: Colonne[];
  page: number;
  taille: number;
  total: number;
  lignes: Enregistrement[];
  chargement: boolean;
  rafraichissement: boolean;
  erreur: unknown;
  relire(): void;
  changerDePage(page: number, taille: number): void;
  tri: Tri | null;
  /** Tri affiché quand l'utilisateur n'en a pas choisi : celui du modèle. */
  triParDefaut: Tri | null;
  trier(tri: Tri | null): void;
  recherche: string;
  chercher(texte: string): void;
  rechercheProposee: boolean;
  filtres: Record<string, unknown>;
  filtrer(chemin: string, valeur: unknown): void;
  cheminsDeFiltre: string[];
  critereActif: boolean;
  /** Adresse qu'ouvre une ligne, ou null. */
  cible(id: string): string | null;
  choisie: string | null;
  vide: string;
  /** Lignes d'une relation sur un enregistrement pas encore créé. */
  enAttenteDeCreation: boolean;
}

function useDonnees(c: Composant): Donnees {
  const { api, region } = useSocle();
  const { cle, meta } = useApplication();
  const ecran = useEcran();
  const { message } = App.useApp();

  const relation = texte(c, 'relation') ?? null;
  const parent = relation ? ecran.entite : null;
  const membreDeRelation = parent && relation ? meta.entities[parent]?.members[relation] ?? null : null;
  const entite = relation ? membreDeRelation?.target ?? null : texte(c, 'entity') ?? ecran.entite;
  const definition = entite ? meta.entities[entite] : undefined;
  const principal = !relation && entite !== null && tableauPrincipal(ecran.ecran, entite, ecran.contenu) === c;
  const idParent = relation ? ecran.formulaire?.id ?? null : null;

  const colonnes = useMemo<Colonne[]>(() => {
    const titres = liste(c, 'columns');
    return (colonnesLiees(c) ?? []).map((chemin, i) => {
      const resolu = resoudreChemin(meta, entite, chemin);
      const m = resolu.membre;
      return {
        chemin,
        resolu,
        libelle: titres[i] ?? libelleDeChemin(meta, resolu),
        triable: m !== null && !(m.kind === 'relation' && (m.relation === 'oneToMany' || m.relation === 'manyToMany')) && m.type !== 'file' && m.type !== 'image',
        numerique: m?.type === 'integer' || m?.type === 'decimal' || m?.type === 'amount',
      };
    });
  }, [c, entite, meta]);

  const tailleInitiale = nombre(c, 'rows') ?? (booleen(c, 'paged') ? 20 : 50);
  const [page, setPage] = useState(1);
  const [taille, setTaille] = useState(Math.min(Math.max(tailleInitiale, 1), 200));
  const [tri, setTri] = useState<Tri | null>(null);
  const [recherche, setRecherche] = useState('');
  const [filtres, setFiltres] = useState<Record<string, unknown>>({});
  const q = useDiffere(recherche.trim(), 300);

  const triDuModele = liste(c, 'sort');
  const premier = triDuModele[0];
  const triParDefaut: Tri | null = premier ? { chemin: premier.replace(/^-/, ''), ordre: premier.startsWith('-') ? 'descend' : 'ascend' } : null;
  const cheminsDeFiltre = useMemo(() => cheminsFiltrables(meta, entite, liste(c, 'filters')), [c, entite, meta]);

  const parametres = useMemo<ParametresDeListe>(() => {
    const choisis = cheminsDeFiltre.map((chemin) => expressionDeFiltre(chemin, resoudreChemin(meta, entite, chemin).membre, filtres[chemin], region.fuseau));
    const regle = texte(c, 'filter');
    const p: ParametresDeListe = { page, size: taille, q: q || undefined };
    // Le tableau principal de l'écran : le serveur reprend lui-même son filtre, son tri et sa recherche.
    if (principal) p.screen = ecran.ref;
    else if (regle) choisis.unshift({ rule: regle });
    p.filter = conjonction(choisis);
    if (tri) p.sort = [`${tri.ordre === 'descend' ? '-' : ''}${tri.chemin}`];
    else if (!principal && triDuModele.length) p.sort = triDuModele;
    if (colonnes.some((col) => col.chemin.includes('.'))) p.fields = colonnes.map((col) => col.chemin);
    return p;
    // triDuModele est relu de l'écran à chaque rendu : sa forme écrite suffit à le comparer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, cheminsDeFiltre, colonnes, ecran.ref, entite, filtres, meta, page, principal, q, region.fuseau, taille, tri, triDuModele.join(',')]);

  const lisible = entite !== null && definition !== undefined && (!relation || (idParent !== null && parent !== null));
  const lecture = useQuery({
    queryKey: relation ? cles.lies(cle, parent ?? '', idParent ?? '', relation, parametres) : cles.liste(cle, entite ?? '', parametres),
    queryFn: ({ signal }) => (relation ? api.lies(parent!, idParent!, relation, parametres, signal) : api.lister(entite!, parametres, signal)),
    enabled: lisible,
    placeholderData: keepPreviousData,
    retry: false,
  });

  // Ouverture d'une ligne : l'écran indiqué par screen ; sur un écran maître-détail, la ligne choisie
  // devient l'enregistrement courant ; à défaut, sur une liste modifiable, un formulaire généré.
  const ecranCible = texte(c, 'screen') ?? null;
  const selectionnable = booleen(c, 'selectable') && ecran.selection !== null && entite === ecran.entite && !relation;
  const cible = useCallback((id: string): string | null => {
    if (selectionnable) return adresses.enregistrement(ecran.ref, id);
    if (ecranCible) return meta.screens[ecranCible] ? adresses.enregistrement(ecranCible, id) : null;
    if (ecran.ecran.template === 'list' && entite === ecran.entite && !relation && (definition?.update || definition?.delete)) return adresses.enregistrement(ecran.ref, id);
    return null;
  }, [definition, ecran.ecran.template, ecran.entite, ecran.ref, ecranCible, entite, meta.screens, relation, selectionnable]);

  // Maître-détail sans ligne choisie : la première l'est d'office.
  const premiere = lecture.data?.items[0]?.id;
  const { selection } = ecran;
  useEffect(() => {
    if (selectionnable && selection && selection.id === null && !ecran.formulaire?.creation && premiere) selection.choisir(premiere);
  }, [ecran.formulaire?.creation, premiere, selection, selectionnable]);

  const critereActif = q !== '' || Object.values(filtres).some((v) => v !== undefined && v !== null && v !== '');

  // Le tableau principal est celui qu'exporte le bouton « export » de l'écran.
  const exporter = useCallback(async () => {
    if (!entite) return;
    const lignes: string[][] = [colonnes.map((col) => col.libelle)];
    let total = Infinity;
    for (let p = 1; lignes.length - 1 < Math.min(total, EXPORT_MAXIMAL); p += 1) {
      const reponse = await api.lister(entite, { ...parametres, page: p, size: 200 });
      total = reponse.total;
      for (const e of reponse.items) lignes.push(colonnes.map((col) => texteDeValeur(meta, col.resolu.membre, valeurAuChemin(e, col.chemin), region)));
      if (reponse.items.length === 0) break;
    }
    telecharger(new Blob([enCsv(lignes)], { type: 'text/csv;charset=utf-8' }), `${ecran.ecran.title}.csv`);
    if (total > EXPORT_MAXIMAL) message.warning(`L'export est limité aux ${EXPORT_MAXIMAL} premières lignes`);
    else message.success(`${lignes.length - 1} ligne${lignes.length > 2 ? 's' : ''} exportée${lignes.length > 2 ? 's' : ''}`);
  }, [api, colonnes, ecran.ecran.title, entite, message, meta, parametres, region]);
  const { listePrincipale } = ecran;
  useEffect(() => {
    if (!principal) return undefined;
    const exportable = { exporter };
    listePrincipale.current = exportable;
    return () => { if (listePrincipale.current === exportable) listePrincipale.current = null; };
  }, [exporter, listePrincipale, principal]);

  return {
    entite,
    colonnes,
    page: lecture.data?.page ?? page,
    taille,
    total: lecture.data?.total ?? 0,
    lignes: lecture.data?.items ?? [],
    chargement: lisible && lecture.isPending,
    rafraichissement: lecture.isFetching,
    erreur: lisible ? lecture.error : null,
    relire: () => { void lecture.refetch(); },
    changerDePage: (p, t) => { setPage(t !== taille ? 1 : p); setTaille(t); },
    tri,
    triParDefaut,
    trier: (t) => { setTri(t); setPage(1); },
    recherche,
    chercher: (t) => { setRecherche(t); setPage(1); },
    rechercheProposee: Object.hasOwn(c.attributs, 'search'),
    filtres,
    filtrer: (chemin, valeur) => { setFiltres((avant) => ({ ...avant, [chemin]: valeur })); setPage(1); },
    cheminsDeFiltre,
    critereActif,
    cible,
    choisie: selectionnable ? selection?.id ?? null : null,
    vide: critereActif ? 'Aucun résultat pour ces critères' : texte(c, 'empty') ?? (definition ? `Aucun élément (${definition.label.plural.toLowerCase()})` : 'Aucun élément'),
    enAttenteDeCreation: relation !== null && idParent === null,
  };
}

// ---------------------------------------------------------------- critères

export function Criteres({ d }: { d: CriteresProposes }) {
  const { meta } = useApplication();
  if (!d.rechercheProposee && d.cheminsDeFiltre.length === 0) return null;
  return (
    <div className="df-criteres" role="search">
      {d.rechercheProposee ? (
        <Input.Search className="df-recherche" allowClear placeholder="Rechercher…" aria-label="Rechercher dans la liste" value={d.recherche} onChange={(e) => d.chercher(e.target.value)} onSearch={(t) => d.chercher(t)} />
      ) : null}
      {d.cheminsDeFiltre.map((chemin) => {
        const resolu = resoudreChemin(meta, d.entite, chemin);
        const libelle = libelleDeChemin(meta, resolu);
        return <Critere key={chemin} membre={resolu.membre!} libelle={libelle} valeur={d.filtres[chemin]} onChange={(v) => d.filtrer(chemin, v)} />;
      })}
    </div>
  );
}

function Critere({ membre, libelle, valeur, onChange }: { membre: Membre; libelle: string; valeur: unknown; onChange(v: unknown): void }) {
  const { meta } = useApplication();
  const nom = `Filtrer par ${libelle.toLowerCase()}`;
  if (membre.kind === 'relation') {
    return <div className="df-critere"><SelectLien cible={membre.target ?? ''} valeur={(valeur as Lien | undefined) ?? null} onChange={onChange} videPermis invite={libelle} aria-label={nom} /></div>;
  }
  if (membre.type === 'enum') {
    const options = (membre.enum ? meta.enums[membre.enum]?.values : undefined)?.map((v) => ({ value: v.code, label: v.label })) ?? [];
    return <div className="df-critere"><Select className="df-liste" allowClear options={options} placeholder={libelle} aria-label={nom} value={(valeur as string | undefined) ?? undefined} onChange={(v) => onChange(v ?? null)} /></div>;
  }
  if (membre.type === 'boolean') {
    return (
      <div className="df-critere">
        <Select className="df-liste" allowClear placeholder={libelle} aria-label={nom} value={valeur === true ? 'oui' : valeur === false ? 'non' : undefined} onChange={(v) => onChange(v === 'oui' ? true : v === 'non' ? false : null)} options={[{ value: 'oui', label: `${libelle} : oui` }, { value: 'non', label: `${libelle} : non` }]} />
      </div>
    );
  }
  if (membre.type === 'date' || membre.type === 'datetime') {
    return (
      <div className="df-critere df-critere-periode">
        <DatePicker.RangePicker
          format="DD/MM/YYYY"
          allowEmpty={[true, true]}
          placeholder={[`${libelle} : du`, 'au']}
          aria-label={nom}
          onChange={(bornes: [Dayjs | null, Dayjs | null] | null) => onChange(bornes && (bornes[0] || bornes[1]) ? [bornes[0]?.format('YYYY-MM-DD') ?? null, bornes[1]?.format('YYYY-MM-DD') ?? null] : null)}
        />
      </div>
    );
  }
  return <div className="df-critere"><Input allowClear placeholder={libelle} aria-label={nom} value={typeof valeur === 'string' ? valeur : ''} onChange={(e) => onChange(e.target.value)} /></div>;
}

function Panne({ d }: { d: Donnees }) {
  const e = d.erreur;
  return (
    <Alert
      type="error"
      showIcon
      title="La liste n'a pas pu être lue"
      description={estErreurApi(e) ? e.detail : "Une erreur inattendue s'est produite."}
      action={<Button size="small" onClick={d.relire}>Réessayer</Button>}
    />
  );
}

// ---------------------------------------------------------------- tableau

export function TableauDeDonnees({ c }: { c: Composant }) {
  const { meta } = useApplication();
  const ecran = useEcran();
  const assistant = useAssistant();
  const naviguer = useNavigate();
  const relation = texte(c, 'relation') ?? null;
  const membreDeRelation = relation && ecran.entite ? meta.entities[ecran.entite]?.members[relation] : undefined;

  // Une composition se modifie sur place, avec l'enregistrement qui la porte.
  if (membreDeRelation?.composition && ecran.formulaire) {
    const f = ecran.formulaire;
    const champ = deduireChamp(meta, ecran.entite, relation!, { creation: f.creation, enregistrement: f.enregistrement, valeurs: f.valeurs });
    const lignes = f.valeurs[relation!];
    const dejaSaisi = etapeDejaSaisie(assistant, relation!);
    return (
      <>
        <TableauDeComposition
          relation={membreDeRelation}
          colonnes={colonnesLiees(c) ?? []}
          lignes={Array.isArray(lignes) ? lignes : []}
          onChange={(l) => f.definir(relation!, l)}
          lectureSeule={champ.lectureSeule || dejaSaisi !== null}
          erreurs={f.erreurs}
          vide={texte(c, 'empty')}
        />
        {dejaSaisi !== null ? <LienModifier etape={dejaSaisi} libelle={membreDeRelation.label} /> : null}
      </>
    );
  }
  return <TableauLu c={c} naviguer={naviguer} />;
}

function TableauLu({ c, naviguer }: { c: Composant; naviguer: ReturnType<typeof useNavigate> }) {
  const d = useDonnees(c);
  if (d.erreur) return <Panne d={d} />;
  if (d.enAttenteDeCreation) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Les éléments liés s'afficheront une fois l'enregistrement créé" />;

  const ouvrir = (id: string) => {
    const adresse = d.cible(id);
    if (adresse) void naviguer(adresse, { replace: d.choisie !== null });
  };
  const triAffiche = d.tri ?? d.triParDefaut;
  return (
    <div className="df-tableau">
      <Criteres d={d} />
      <Table<Enregistrement>
        size="middle"
        rowKey="id"
        dataSource={d.lignes}
        loading={d.chargement || (d.rafraichissement && d.lignes.length === 0)}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: d.chargement ? ' ' : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={d.vide} />, triggerAsc: 'Trier par ordre croissant', triggerDesc: 'Trier par ordre décroissant', cancelSort: 'Revenir au tri initial' }}
        pagination={{
          current: d.page,
          pageSize: d.taille,
          total: d.total,
          hideOnSinglePage: d.total <= 10,
          showSizeChanger: d.total > 10,
          pageSizeOptions: [10, 20, 50, 100],
          showTotal: (total) => `${total} résultat${total > 1 ? 's' : ''}`,
        }}
        onChange={(pagination, _filtres, tri, extra) => {
          if (extra.action === 'paginate') d.changerDePage(pagination.current ?? 1, pagination.pageSize ?? d.taille);
          if (extra.action === 'sort') {
            const choisi = Array.isArray(tri) ? tri[0] : tri;
            d.trier(choisi?.order && typeof choisi.columnKey === 'string' ? { chemin: choisi.columnKey, ordre: choisi.order } : null);
          }
        }}
        onRow={(ligne) => {
          const adresse = d.cible(ligne.id);
          if (!adresse) return {};
          return {
            className: `df-ligne-cliquable${d.choisie === ligne.id ? ' df-ligne-choisie' : ''}`,
            'aria-selected': d.choisie === null ? undefined : d.choisie === ligne.id,
            onClick: (evenement) => {
              // Un clic sur le lien de la première cellule navigue déjà.
              if ((evenement.target as HTMLElement).closest('a, button')) return;
              ouvrir(ligne.id);
            },
          };
        }}
        columns={d.colonnes.map((col, rang) => ({
          key: col.chemin,
          title: col.libelle,
          align: col.numerique ? 'right' as const : undefined,
          sorter: col.triable,
          sortOrder: triAffiche?.chemin === col.chemin ? triAffiche.ordre : null,
          showSorterTooltip: false,
          render: (_: unknown, ligne: Enregistrement) => {
            const contenu = <ValeurLue membre={col.resolu.membre} entite={col.resolu.entite} valeur={valeurAuChemin(ligne, col.chemin)} />;
            const adresse = rang === 0 ? d.cible(ligne.id) : null;
            return adresse ? <Link className="df-lien-de-ligne" to={adresse} replace={d.choisie !== null}>{contenu}</Link> : contenu;
          },
        }))}
      />
    </div>
  );
}

// ---------------------------------------------------------------- liste

/** Liste reliée aux données : « Titre | Sous-titre | À droite », d'après les colonnes de bind. */
export function ListeDeDonnees({ c }: { c: Composant }) {
  const d = useDonnees(c);
  const naviguer = useNavigate();
  const { meta } = useApplication();
  const { region } = useSocle();
  if (d.erreur) return <Panne d={d} />;
  if (d.enAttenteDeCreation) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Les éléments liés s'afficheront une fois l'enregistrement créé" />;

  const avecAvatar = booleen(c, 'avatar');
  const nomDIcone = texte(c, 'icon');
  const chevron = booleen(c, 'chevron');
  const [titre, sousTitre, ...aDroite] = d.colonnes;
  const valeur = (col: Colonne | undefined, e: Enregistrement): ReactNode => (col ? <ValeurLue membre={col.resolu.membre} entite={col.resolu.entite} valeur={valeurAuChemin(e, col.chemin)} /> : null);

  return (
    <div className="df-tableau">
      <Criteres d={d} />
      {d.chargement ? <div className="df-attente"><Spin /></div> : null}
      {!d.chargement && d.lignes.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={d.vide} /> : null}
      <ul className="df-liste-d-elements">
        {d.lignes.map((e) => {
          const adresse = d.cible(e.id);
          const nom = titre ? texteDeValeur(meta, titre.resolu.membre, valeurAuChemin(e, titre.chemin), region) : e._display ?? '';
          const corps = (
            <>
              {avecAvatar ? <Avatar className="df-liste-avatar">{initiales(nom)}</Avatar> : nomDIcone ? <span className="df-liste-icone">{icone(nomDIcone)}</span> : null}
              <span className="df-liste-texte">
                <span className="df-liste-titre">{valeur(titre, e)}</span>
                {sousTitre && aDroite.length > 0 ? <span className="df-liste-sous-titre">{valeur(sousTitre, e)}</span> : null}
              </span>
              <span className="df-liste-droite">{aDroite.length > 0 ? aDroite.map((col) => <span key={col.chemin}>{valeur(col, e)}</span>) : valeur(sousTitre, e)}</span>
              {chevron && adresse ? <RightOutlined className="df-discret" /> : null}
            </>
          );
          const auClavier = (evenement: KeyboardEvent) => { if (evenement.key === 'Enter' && adresse) void naviguer(adresse); };
          return (
            <li key={e.id} className={d.choisie === e.id ? 'df-ligne-choisie' : undefined}>
              {adresse ? <Link className="df-liste-element df-liste-lien" to={adresse} onKeyDown={auClavier}>{corps}</Link> : <div className="df-liste-element">{corps}</div>}
            </li>
          );
        })}
      </ul>
      {d.total > d.taille ? (
        <Pagination className="df-liste-pages" size="small" current={d.page} pageSize={d.taille} total={d.total} showSizeChanger={false} onChange={(p) => d.changerDePage(p, d.taille)} showTotal={(total) => `${total} résultats`} />
      ) : null}
    </div>
  );
}

export { initiales };

/**
 * Nombre d'enregistrements d'une entité, restreint par une règle de filtre : la valeur d'un indicateur
 * compté sans measure. Calculé par le serveur (GET …/aggregate?measure=count), sans lire de ligne.
 */
export function useDecompte(entite: Reference | null, regle: string | undefined): { total: number | null; chargement: boolean; erreur: boolean } {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const parametres = useMemo<ParametresDAgregat>(() => ({ measure: ['count'], filter: regle ? { rule: regle } : undefined }), [regle]);
  const lisible = entite !== null && meta.entities[entite] !== undefined;
  const lecture = useQuery({
    queryKey: cles.agregat(cle, entite ?? '', parametres),
    queryFn: async ({ signal }) => {
      try {
        const valeur = (await api.agreger(entite!, parametres, signal)).rows[0]?.count;
        return typeof valeur === 'number' ? valeur : 0;
      } catch (e) {
        // Un filtre que l'agrégat ne sait pas traduire en requête (400, docs/contrat-api.md, « Agrégat ») :
        // la liste, qui accepte toute règle, donne le même nombre.
        if (!estErreurApi(e) || e.status !== 400) throw e;
        return (await api.lister(entite!, { size: 1, filter: parametres.filter }, signal)).total;
      }
    },
    enabled: lisible,
    retry: false,
  });
  return { total: lecture.data ?? null, chargement: lisible && lecture.isPending, erreur: !lisible || lecture.isError };
}
