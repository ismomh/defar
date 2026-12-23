// Liste groupée par un attribut (docs/conception-listes-avancees.md) : les groupes, leurs comptes et leur total viennent
// de l'agrégat du serveur, donc portent sur toute la vue ; les lignes sont lues groupe par groupe.
import { useMemo, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { estErreurApi } from '../api/client';
import type { Enregistrement, Lien, Membre, MetaApplication, ParametresDeListe, Reference } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { resoudreChemin } from '../modele/modele';
import { cles } from '../outils';

const GROUPES_AU_PLUS = 50;
const OUVERTS_D_OFFICE = 5;
const PREMIERES_LIGNES = 10;
const LIGNES_DE_PLUS = 25;
/** Taille d'une page de liste, au plus : un groupe plus long se lit en le filtrant. */
const LIGNES_AU_PLUS = 200;

/** Peut-on ranger une liste par ce membre ? Une énumération, un oui ou non, un seul enregistrement lié. */
export const estGroupable = (meta: MetaApplication, m: Membre | null): boolean =>
  m !== null && (m.kind === 'relation' ? (m.relation === 'manyToOne' || m.relation === 'oneToOne') && m.target !== undefined && meta.entities[m.target] !== undefined : m.type === 'enum' || m.type === 'boolean');

export interface Groupe {
  cle: string;
  valeur: unknown;
  nombre: number;
  /** Total du montant de la liste, ou null. */
  somme: unknown;
  ouvert: boolean;
  lignes: Enregistrement[];
  chargement: boolean;
  erreur: boolean;
  /** Combien « Afficher plus » ajoute ; 0 : tout est lu. */
  suite: number;
  basculer(): void;
  afficherPlus(): void;
  relire(): void;
}

export interface Regroupement {
  chemin: string;
  membre: Membre | null;
  groupes: Groupe[];
  /** Le serveur a rendu les premiers groupes seulement, sur ce nombre. */
  surNombre: number | null;
  chargement: boolean;
  lecture: { isFetching: boolean; dataUpdatedAt: number };
  /** Refus du serveur : la liste ne sait pas se ranger ainsi. */
  refus: boolean;
  erreur: unknown;
  relire(): void;
}

interface Options {
  entite: Reference | null;
  chemin: string | null;
  /** Chemin du montant à totaliser, ou null. */
  montant: string | null;
  /** Filtre entier de la liste, règle du tableau comprise : l'agrégat ne connaît pas l'écran. */
  filtre: unknown;
  /** Lecture d'une page de la liste ; seuls la taille et le filtre changent d'un groupe à l'autre. */
  parametres: ParametresDeListe;
}

interface Gestes { contexte: string; ouverts: Record<string, boolean>; tailles: Record<string, number> }

const cleDe = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'object' ? (v as Lien).id : String(v));

export function useRegroupement({ entite, chemin, montant, filtre, parametres }: Options): Regroupement | null {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const actif = chemin !== null && entite !== null;
  // Ce que la personne a plié, déplié ou prolongé vaut pour cet attribut et ce filtre.
  const contexte = JSON.stringify([chemin, filtre ?? null]);
  const [gestes, setGestes] = useState<Gestes>({ contexte, ouverts: {}, tailles: {} });
  const { ouverts, tailles }: Gestes = gestes.contexte === contexte ? gestes : { contexte, ouverts: {}, tailles: {} };
  const somme = montant ? `sum:${montant}` : null;
  const demande = { group: [chemin ?? ''], measure: ['count', ...(somme ? [somme] : [])], filter: filtre, limit: GROUPES_AU_PLUS };
  const agregat = useQuery({
    queryKey: cles.agregat(cle, entite ?? '', demande),
    queryFn: async ({ signal }) => {
      try {
        return await api.agreger(entite!, demande, signal);
      } catch (e) {
        // Le total est plus strict que le compte (« lisible partout ») : sans lui, les groupes restent utiles.
        if (!somme || !estErreurApi(e) || e.status !== 403) throw e;
        return api.agreger(entite!, { ...demande, measure: ['count'] }, signal);
      }
    },
    enabled: actif,
    retry: false,
  });
  const rangees = useMemo(() => (actif ? agregat.data?.rows ?? [] : []).map((r, i) => {
    const valeur = r[chemin!] ?? null;
    return { cle: cleDe(valeur), valeur, nombre: Number(r.count), somme: somme ? r[somme] ?? null : null, dOffice: i < OUVERTS_D_OFFICE };
  }), [actif, agregat.data, chemin, somme]);
  const ouvert = (g: { cle: string; dOffice: boolean }) => ouverts[g.cle] ?? g.dOffice;
  const taille = (g: { cle: string }) => tailles[g.cle] ?? PREMIERES_LIGNES;
  const lectures = useQueries({
    queries: rangees.map((g) => {
      const duGroupe = { '==': [{ var: chemin }, g.valeur === null ? null : typeof g.valeur === 'object' ? (g.valeur as Lien).id : g.valeur] };
      const p: ParametresDeListe = { ...parametres, page: 1, size: taille(g), filter: parametres.filter === undefined ? duGroupe : { and: [parametres.filter, duGroupe] } };
      return {
        queryKey: cles.liste(cle, entite ?? '', p),
        queryFn: ({ signal }: { signal: AbortSignal }) => api.lister(entite!, p, signal),
        enabled: actif && ouvert(g),
        retry: false,
        // « Afficher plus » relit le groupe en plus long : ses premières lignes restent à l'écran.
        placeholderData: (avant: Awaited<ReturnType<typeof api.lister>> | undefined) => avant,
      };
    }),
  });
  if (!actif) return null;
  const noter = (quoi: Partial<Gestes>) => setGestes({ contexte, ouverts: { ...ouverts, ...quoi.ouverts }, tailles: { ...tailles, ...quoi.tailles } });
  const lues = lectures.filter((_, i) => ouvert(rangees[i]!));
  return {
    chemin,
    membre: resoudreChemin(meta, entite, chemin).membre,
    groupes: rangees.map((g, i): Groupe => {
      const l = lectures[i]!;
      const lignes = ouvert(g) ? l.data?.items ?? [] : [];
      // Le compte vient de l'agrégat ; la liste du groupe, plus récente, le corrige.
      const nombre = ouvert(g) ? l.data?.total ?? g.nombre : g.nombre;
      return {
        cle: g.cle,
        valeur: g.valeur,
        nombre,
        somme: g.somme,
        ouvert: ouvert(g),
        lignes,
        chargement: ouvert(g) && l.isPending,
        erreur: ouvert(g) && l.isError,
        suite: ouvert(g) && l.data ? Math.max(0, Math.min(LIGNES_DE_PLUS, nombre - lignes.length, LIGNES_AU_PLUS - lignes.length)) : 0,
        basculer: () => noter({ ouverts: { [g.cle]: !ouvert(g) } }),
        afficherPlus: () => noter({ tailles: { [g.cle]: Math.min(LIGNES_AU_PLUS, taille(g) + LIGNES_DE_PLUS) } }),
        relire: () => { void l.refetch(); },
      };
    }),
    surNombre: agregat.data?.truncated ? agregat.data.total : null,
    chargement: agregat.isPending,
    lecture: {
      isFetching: agregat.isFetching || lues.some((l) => l.isFetching),
      dataUpdatedAt: Math.min(agregat.dataUpdatedAt, ...lues.map((l) => l.dataUpdatedAt)),
    },
    refus: estErreurApi(agregat.error) && (agregat.error.status === 400 || agregat.error.status === 403),
    erreur: agregat.error,
    relire: () => { void agregat.refetch(); },
  };
}
