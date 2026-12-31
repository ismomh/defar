// Tableaux et listes reliés aux données (attribut bind = colonnes) : lecture paginée par l'API, tri,
// recherche, filtres proposés, ouverture d'une ligne, lignes liées par une relation, export CSV.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router';
import { Alert, App, Avatar, Button, Checkbox, DatePicker, Dropdown, Empty, Input, Pagination, Popover, Segmented, Select, Skeleton, Table } from 'antd';
import { DownOutlined, MoreOutlined, RightOutlined, SlidersOutlined, UserOutlined } from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import { estErreurApi } from '../api/client';
import type { Enregistrement, Lien, Membre, MetaApplication, ParametresDAgregat, ParametresDeListe, Reference } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { localVersInstant } from '../formats/dates';
import { deduireChamp } from '../modele/champs';
import { cheminsDeFiltres, expressionDuFiltre, type Filtre } from '../modele/filtres';
import { expressionAvancee, type FiltreAvance } from '../modele/filtreAvance';
import { colonnesLiees, designation, estFormulaire, horsDeVue, libelleDeChemin, listePrincipale, resoudreChemin, tableauPrincipal, valeurAuChemin, type CheminResolu } from '../modele/modele';
import { estVide, texteDeValeur } from '../modele/valeurs';
import { cles, initiales, telecharger } from '../outils';
import { DOSSIERS_AU_PLUS, parPaquets, repartir, transitionsGroupees, type ActionGroupee } from '../modele/actionsGroupees';
import { apparence, useApparence, useMedia } from '../theme/apparence';
import { affichage, useAffichageDEcran } from '../theme/affichage';
import type { Densite } from '../theme/jetons';
import { ActionsGroupees } from './ActionsGroupees';
import { useAujourdhui } from './aujourdhui';
import { etapeDejaSaisie, LienModifier, TableauDeComposition, ValeurLue } from './Champ';
import { useAssistant, useEcran, useExportable, type TableauExportable } from './contexte';
import { estUnRetour, ligneQuittee, retenirLaListe, useEtatDeListe, useRecherche, type Tri } from './etatDeListe';
import { BarreDeListe } from './Filtres';
import { AUCUNE_VUE, EtatDeLaVue, useVuesPersonnelles, type VuesPersonnelles } from './VuesPersonnelles';
import { estGroupable, useRegroupement, type Groupe, type Regroupement } from './groupes';
import { icone } from './icones';
import { appelDepuis, MenuDeLigne, type Appel } from './MenuDeLigne';
import { booleen, liste, nombre, texte, type Composant } from './noeuds';
import { Panneau, surgissantOuvert } from './Panneau';
import { BordDeColonne, ChoixDesColonnes, COMPOSANTS_DU_TABLEAU, useColonnesReglees, type ProprietesDEnTete, type ReglageDesColonnes } from './ReglageDesColonnes';
import { SelectLien } from './Saisie';
import { useSelection, type Selection } from './selection';
import { ouvertureChoisie, useOuverture, vuesDe, type VueDeListe } from './vues';

const EXPORT_MAXIMAL = 5000;
const AUCUNE_LIGNE: Enregistrement[] = [];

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
  /** Métadonnées à lire à la place de celles de l'application : l'entité vue par la source d'un agrégat. */
  meta?: MetaApplication;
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
  /** Vues de la liste, celle qui est montrée, et la règle du tableau que leurs comptes reprennent. */
  vues: VueDeListe[];
  vue: VueDeListe | null;
  voir(vue: VueDeListe | null): void;
  perso: VuesPersonnelles;
  /** Liste groupée ; null : une seule suite de lignes. */
  regroupement: Regroupement | null;
  groupables: { chemin: string; libelle: string }[];
  groupe: string | null;
  grouper(chemin: string | null): void;
  regle: string | undefined;
  /** Critères de lecture de la vue entière, sans la page. */
  parametres: ParametresDeListe;
  /** Ce qui définit les lignes de la liste : vue, filtres, recherche. */
  definition: string;
  entite: Reference | null;
  /** Liste principale de l'écran : son état vit dans l'adresse, ses lignes ont un menu. */
  principale: boolean;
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
  filtres: Filtre[];
  filtrer(filtres: Filtre[]): void;
  avance: FiltreAvance | null;
  filtrerPlus(avance: FiltreAvance | null): void;
  cheminsDeFiltre: string[];
  critereActif: boolean;
  retirerLesFiltres(): void;
  /** Retire recherche et filtres. */
  toutEffacer(): void;
  /** Adresse qu'ouvre une ligne en pleine page, ou null. */
  cible(id: string): string | null;
  /** État de navigation à joindre à cette adresse : d'où l'on vient. */
  etatDeCible: unknown;
  /** Les lignes s'ouvrent à côté de la liste. */
  aCote: boolean;
  ouverte: string | null;
  /** Ouvre une ligne à côté de la liste (null : ferme). */
  ouvrirACote(id: string | null): void;
  /** Ouvre la ligne voisine, d'une page à l'autre ; null s'il n'y en a pas. */
  voisine(pas: 1 | -1): (() => void) | null;
  /** La fiche ouverte partage la largeur avec la liste, qui se resserre. */
  partagee: boolean;
  /** Fiche ouverte à côté, déjà dessinée dans son panneau. */
  fiche: ReactNode;
  choisie: string | null;
  vide: string;
  /** Lignes d'une relation sur un enregistrement pas encore créé. */
  enAttenteDeCreation: boolean;
  /** Retient la ligne d'où l'on part, pour la remettre en vue au retour. */
  partirDe(id: string): void;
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
  const cheminsDeFiltre = useMemo(() => cheminsDeFiltres(meta, entite, liste(c, 'filters')), [c, entite, meta]);
  const triables = useMemo(() => colonnes.filter((col) => col.triable).map((col) => col.chemin), [colonnes]);
  // Un tableau posé dans une fiche garde son état pour lui : l'adresse est celle de l'enregistrement.
  const principale = principal && listePrincipale(ecran.ecran, ecran.contenu) === c && !ecran.panneau && !estFormulaire(ecran.ecran);
  const vues = useMemo(() => vuesDe(c), [c]);
  const autresVues = useMemo(() => vues.slice(1).map((v) => v.name), [vues]);
  const cheminsGroupables = useMemo(() => (principale ? [...new Set([...colonnes.map((col) => col.chemin), ...cheminsDeFiltre])].filter((chemin) => estGroupable(meta, resoudreChemin(meta, entite, chemin).membre)) : []), [cheminsDeFiltre, colonnes, entite, meta, principale]);
  const { vues: gardees = AUCUNE_VUE } = useAffichageDEcran(ecran.ref);
  const persos = useMemo(() => gardees.map((v) => v.id), [gardees]);
  const [etat, changer] = useEtatDeListe({ persos, groupables: cheminsGroupables, vues: autresVues, meta, entite, dansLAdresse: principale, taille: Math.min(Math.max(tailleInitiale, 1), 200), cheminsDeFiltre, triables });
  const { page, taille, tri, filtres, avance, groupe, recherche: q, ouvert } = etat;
  const [recherche, chercher] = useRecherche(q, (t) => changer({ recherche: t, page: 1 }));
  const aujourdhui = useAujourdhui();

  const vue = vues.find((v) => v.name === etat.vue) ?? vues[0] ?? null;
  const triDeLaVue = vue?.sort;
  const triDuModele = triDeLaVue ?? liste(c, 'sort');
  const premier = triDuModele[0];
  const triParDefaut: Tri | null = premier ? { chemin: premier.replace(/^-/, ''), ordre: premier.startsWith('-') ? 'descend' : 'ascend' } : null;

  const criteres = useMemo(() => {
    const contexte = { fuseau: region.fuseau, aujourdhui };
    return conjonction([...filtres.map((f) => expressionDuFiltre(f, resoudreChemin(meta, entite, f.chemin).membre, contexte)), expressionAvancee(meta, entite, avance, contexte)]);
  }, [aujourdhui, avance, entite, filtres, meta, region.fuseau]);
  // La règle de la vue s'ajoute aux critères choisis : elle restreint ce que la personne lit déjà.
  const regleDeLaVue = vue?.filter;
  const restriction = useMemo(() => conjonction([regleDeLaVue ? { rule: regleDeLaVue } : null, criteres]), [criteres, regleDeLaVue]);
  // L'agrégat ne sait pas chercher : pendant une recherche, le regroupement est en pause.
  const groupee = groupe !== null && q === '' ? groupe : null;
  const parametres = useMemo<ParametresDeListe>(() => {
    const regle = texte(c, 'filter');
    const p: ParametresDeListe = { page, size: taille, q: q || undefined };
    // Le tableau principal de l'écran : le serveur reprend lui-même son filtre, son tri et sa recherche.
    if (principal) p.screen = ecran.ref;
    p.filter = !principal && regle ? conjonction([{ rule: regle }, restriction]) : restriction;
    if (tri) p.sort = [`${tri.ordre === 'descend' ? '-' : ''}${tri.chemin}`];
    else if ((!principal || triDeLaVue) && triDuModele.length) p.sort = triDuModele;
    if (colonnes.some((col) => col.chemin.includes('.'))) p.fields = colonnes.map((col) => col.chemin);
    return p;
    // triDuModele est relu de l'écran à chaque rendu : sa forme écrite suffit à le comparer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, colonnes, restriction, ecran.ref, page, principal, q, taille, tri, triDuModele.join(',')]);

  const montants = colonnes.filter((col) => col.resolu.membre?.type === 'amount' && !col.resolu.aTravers);
  const regleDuTableau = texte(c, 'filter');
  const filtreEntier = useMemo(() => conjonction([regleDuTableau ? { rule: regleDuTableau } : null, restriction]), [regleDuTableau, restriction]);
  const regroupement = useRegroupement({ entite, chemin: groupee, montant: montants.length === 1 ? montants[0]!.chemin : null, filtre: filtreEntier, parametres });
  // Groupée, la liste ne lit plus de page : elle garde son compte et ses erreurs.
  const parametresLus = useMemo(() => (groupee ? { ...parametres, page: 1, size: 1 } : parametres), [groupee, parametres]);
  const lisible = entite !== null && definition !== undefined && (!relation || (idParent !== null && parent !== null));
  const lecture = useQuery({
    queryKey: relation ? cles.lies(cle, parent ?? '', idParent ?? '', relation, parametresLus) : cles.liste(cle, entite ?? '', parametresLus),
    queryFn: ({ signal }) => (relation ? api.lies(parent!, idParent!, relation, parametresLus, signal) : api.lister(entite!, parametresLus, signal)),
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

  // Fiche à côté de la liste (DT-4) : la ligne mène à un écran d'un seul enregistrement de la même entité.
  // Écran étroit : pleine page.
  const large = useMedia('(min-width: 1025px)');
  const ecranDeFiche = ecranCible ?? ecran.ref;
  const definitionDeFiche = meta.screens[ecranDeFiche];
  const aCote = large && principale && !selectionnable && !ecran.formulaire && ecran.dessinerFiche !== undefined && definitionDeFiche?.entity === entite
    && (!ecranCible || definitionDeFiche?.template === 'form');
  const lieu = useLocation();
  const ouverte = principale && ecran.dessinerFiche ? ouvert : null;
  const ouvrirACote = useCallback((id: string | null) => changer({ ouvert: id }), [changer]);

  // Retour à la liste : la ligne quittée revient en vue et reprend le focus.
  const revient = useNavigationType() === 'POP' || estUnRetour(lieu.state);
  const [aRemettreEnVue] = useState(() => (principale && revient ? ligneQuittee(cle, ecran.ref) : null));
  const derniere = useRef<string | null>(aRemettreEnVue);
  const retenir = useCallback((ligne: string | null) => {
    if (principale) retenirLaListe(cle, ecran.ref, lieu.search, lieu.state, ligne);
  }, [cle, ecran.ref, lieu.search, lieu.state, principale]);
  useEffect(() => {
    if (ouverte) derniere.current = ouverte;
    retenir(derniere.current);
  }, [ouverte, retenir]);
  const lue = lecture.data !== undefined;
  useEffect(() => {
    if (!lue || !aRemettreEnVue) return;
    const ligne = document.querySelector<HTMLElement>(`[data-ligne="${CSS.escape(aRemettreEnVue)}"]`);
    ligne?.scrollIntoView({ block: 'center' });
    ligne?.focus({ preventScroll: true });
  }, [aRemettreEnVue, lue]);

  // Le titre de l'écran montre le nombre d'éléments de sa liste.
  const { compter } = ecran;
  const compte = lecture.data?.total ?? null;
  useEffect(() => { if (principale) compter(compte); }, [compte, compter, principale]);

  // Voisine d'une ligne ouverte ; au bout de la page, on tourne la page puis on ouvre la première (ou la dernière).
  const lignesDesGroupes = regroupement?.groupes.flatMap((g) => g.lignes);
  const lignes = lignesDesGroupes ?? lecture.data?.items ?? AUCUNE_LIGNE;
  const pageLue = lecture.data?.page ?? page;
  const total = lecture.data?.total ?? 0;
  // La dernière page s'est vidée (dossiers traités) : on revient à celle qui est devenue la dernière.
  const videe = lecture.data !== undefined && !lecture.isPlaceholderData && !groupee && lecture.data.items.length === 0 && total > 0 && pageLue > 1;
  useEffect(() => { if (videe) changer({ page: Math.max(1, Math.ceil(total / taille)) }); }, [changer, taille, total, videe]);
  const [enPassant, setEnPassant] = useState<{ page: number; bout: 'premiere' | 'derniere' } | null>(null);
  useEffect(() => {
    if (!enPassant || pageLue !== enPassant.page || lecture.isPlaceholderData) return;
    setEnPassant(null);
    const suivante = enPassant.bout === 'premiere' ? lignes[0] : lignes[lignes.length - 1];
    if (suivante) ouvrirACote(suivante.id);
  }, [enPassant, lecture.isPlaceholderData, lignes, ouvrirACote, pageLue]);
  const rang = ouverte === null ? -1 : lignes.findIndex((l) => l.id === ouverte);
  const voisine = (pas: 1 | -1): (() => void) | null => {
    if (rang < 0) return null;
    const suivante = lignes[rang + pas];
    if (suivante) return () => ouvrirACote(suivante.id);
    if (regroupement) return null;
    const autrePage = pageLue + pas;
    if (autrePage < 1 || autrePage > Math.ceil(total / taille)) return null;
    return () => { setEnPassant({ page: autrePage, bout: pas === 1 ? 'premiere' : 'derniere' }); changer({ page: autrePage }); };
  };
  // Le focus revient sur la ligne une fois la fiche retirée de la page, quelle que soit la durée du dessin ; rien si la
  // garde a retenu la fiche, ou si le focus est déjà ailleurs.
  const aReprendre = useRef<string | null>(null);
  const fermer = useCallback(() => {
    aReprendre.current = derniere.current;
    ouvrirACote(null);
  }, [ouvrirACote]);
  useEffect(() => {
    const id = aReprendre.current;
    aReprendre.current = null;
    if (ouverte !== null || !id || (document.activeElement !== document.body && document.activeElement !== null)) return;
    document.querySelector<HTMLElement>(`[data-ligne="${CSS.escape(id)}"]`)?.focus();
  }, [ouverte]);
  // Vue partagée : on traite les dossiers à la suite. Quand une action fait sortir la ligne ouverte de la liste, celle
  // qui la suivait s'ouvre ; la dernière laisse place à celle d'avant, et une liste vidée ferme la fiche.
  const partagee = useOuverture(ecran.ref) === 'partage' && large && ouverte !== null;
  const [traitee, setTraitee] = useState<{ id: string; rang: number; suivantes: string[]; depuis: number } | null>(null);
  const luLe = regroupement?.lecture.dataUpdatedAt ?? lecture.dataUpdatedAt;
  const enLecture = regroupement?.lecture.isFetching ?? lecture.isFetching;
  const noterTraitee = (): boolean => {
    if (ouverte === null || rang < 0) return false;
    setTraitee({ id: ouverte, rang, suivantes: lignes.slice(rang + 1).map((l) => l.id), depuis: luLe });
    return true;
  };
  useEffect(() => {
    if (!traitee || enLecture || lecture.isPlaceholderData || luLe <= traitee.depuis) return;
    setTraitee(null);
    if (ouverte !== traitee.id || lignes.some((l) => l.id === traitee.id)) return;
    const suivante = traitee.suivantes.find((id) => lignes.some((l) => l.id === id)) ?? lignes[Math.min(traitee.rang, lignes.length - 1)]?.id ?? null;
    ouvrirACote(suivante);
    // Le bouton de l'action a disparu avec sa fiche : le clavier repart de la ligne qui vient de s'ouvrir.
    if (suivante) document.querySelector<HTMLElement>(`[data-ligne="${CSS.escape(suivante)}"]`)?.focus({ preventScroll: true });
    message.info(suivante ? 'Élément suivant ouvert' : 'Plus rien à traiter dans cette liste');
  }, [enLecture, lecture.isPlaceholderData, lignes, luLe, message, ouverte, ouvrirACote, traitee]);
  const etatDeCible = useMemo(() => (principale ? { depuis: ecran.ref } : undefined), [ecran.ref, principale]);
  const fiche = ouverte !== null && definitionDeFiche && !selectionnable ? (
    <Panneau
      nom={lignes[rang]?._display ?? ''}
      rang={rang < 0 || regroupement ? null : (pageLue - 1) * taille + rang + 1}
      total={total}
      precedent={voisine(-1)}
      suivant={voisine(1)}
      pleinePage={adresses.enregistrement(ecranDeFiche, ouverte)}
      etatDePleinePage={etatDeCible}
      fermer={fermer}
    >
      {ecran.dessinerFiche?.({ ecran: ecranDeFiche, id: ouverte, fermer, traitee: partagee ? noterTraitee : undefined })}
    </Panneau>
  ) : null;

  // Maître-détail sans ligne choisie : la première l'est d'office.
  const premiere = lecture.data?.items[0]?.id;
  const { selection } = ecran;
  useEffect(() => {
    if (selectionnable && selection && selection.id === null && !ecran.formulaire?.creation && premiere) selection.choisir(premiere);
  }, [ecran.formulaire?.creation, premiere, selection, selectionnable]);

  // Un attribut que cette personne ne lit pas partout, ou une règle que l'agrégat ne traduit pas : la liste reste, entière.
  const refus = regroupement?.refus ?? false;
  const libelleDuGroupe = groupe ? libelleDeChemin(meta, resoudreChemin(meta, entite, groupe)) : '';
  useEffect(() => {
    if (!refus) return;
    message.warning(`Cette liste ne peut pas être regroupée par ${libelleDuGroupe.toLowerCase()}`);
    changer({ groupe: null });
  }, [changer, libelleDuGroupe, message, refus]);

  const critereActif = q !== '' || filtres.length > 0 || avance !== null;

  // Export écrit par le navigateur, pour un serveur qui n'exporte pas lui-même (meta.exports absent).
  const exporter = useCallback(async () => {
    if (!entite) return;
    const lus: Enregistrement[] = [];
    let total = Infinity;
    for (let p = 1; lus.length < Math.min(total, EXPORT_MAXIMAL); p += 1) {
      const reponse = await api.lister(entite, { ...parametres, page: p, size: 200 });
      total = reponse.total;
      lus.push(...reponse.items);
      if (reponse.items.length === 0) break;
    }
    const visibles = colonnes.filter((col) => !horsDeVue(meta, entite, col.chemin, lus));
    const lignes = [visibles.map((col) => col.libelle), ...lus.map((e) => visibles.map((col) => texteDeValeur(meta, col.resolu.membre, valeurAuChemin(e, col.chemin), region)))];
    telecharger(new Blob([enCsv(lignes)], { type: 'text/csv;charset=utf-8' }), `${ecran.ecran.title}.csv`);
    if (total > EXPORT_MAXIMAL) message.warning(`L'export est limité aux ${EXPORT_MAXIMAL} premières lignes`);
    else message.success(`${lignes.length - 1} ligne${lignes.length > 2 ? 's' : ''} exportée${lignes.length > 2 ? 's' : ''}`);
  }, [api, colonnes, ecran.ecran.title, entite, message, meta, parametres, region]);
  const triChoisi = tri ? `${tri.ordre === 'descend' ? '-' : ''}${tri.chemin}` : null;
  const exportable = useMemo<TableauExportable | null>(() => (relation ? null : {
    criteres: { filter: restriction, q: q || undefined, sort: triChoisi ? [triChoisi] : triDeLaVue },
    enCsv: exporter,
  }), [exporter, q, relation, restriction, triChoisi, triDeLaVue]);
  useExportable(c, exportable);

  const perso = useVuesPersonnelles({ ref: ecran.ref, gardees: principale ? gardees : AUCUNE_VUE, etat, changer, admis: { meta, entite, chemins: cheminsDeFiltre, triables, groupables: cheminsGroupables, vues: autresVues }, vues, principale });

  return {
    vues,
    vue,
    perso,
    regroupement: refus ? null : regroupement,
    groupables: cheminsGroupables.map((chemin) => ({ chemin, libelle: libelleDeChemin(meta, resoudreChemin(meta, entite, chemin)) })),
    groupe,
    grouper: (chemin) => changer({ groupe: chemin, page: 1 }),
    // D'une vue personnelle, ses filtres ne suivent pas ; d'une vue de l'écran à l'autre, ceux de la personne restent.
    // La vue déjà montrée se juge sur l'état le plus récent : juste après un enregistrement, le dessin peut être en retard.
    voir: (v) => changer((avant) => {
      const choisie = v === null || v === vues[0] ? null : v.name;
      if (avant.perso === null) return avant.vue === choisie ? {} : { vue: choisie, page: 1, tri: null, ouvert: null };
      return { vue: choisie, page: 1, tri: null, ouvert: null, perso: null, filtres: [], avance: null, groupe: null };
    }),
    regle: texte(c, 'filter'),
    parametres,
    definition: JSON.stringify([restriction ?? null, q]),
    entite,
    principale,
    // Une colonne que l'utilisateur ne peut pas lire disparaît, sauf si une ligne la porte (approbateur désigné).
    colonnes: colonnes.filter((col) => !horsDeVue(meta, entite, col.chemin, lignes)),
    page: pageLue,
    taille,
    total,
    lignes,
    chargement: lisible && (lecture.isPending || (regroupement?.chargement ?? false)),
    rafraichissement: lecture.isFetching || (regroupement?.lecture.isFetching ?? false),
    erreur: lisible ? lecture.error ?? (refus ? null : regroupement?.erreur ?? null) : null,
    relire: () => { void lecture.refetch(); regroupement?.relire(); },
    changerDePage: (p, t) => changer({ page: t !== taille ? 1 : p, taille: t }),
    tri,
    triParDefaut,
    trier: (t) => changer({ tri: t, page: 1 }),
    recherche,
    chercher,
    rechercheProposee: Object.hasOwn(c.attributs, 'search'),
    filtres,
    filtrer: (f) => changer({ filtres: f, page: 1 }),
    avance,
    filtrerPlus: (a) => changer({ avance: a, page: 1 }),
    cheminsDeFiltre,
    critereActif,
    retirerLesFiltres: () => changer({ filtres: [], avance: null, page: 1 }),
    toutEffacer: () => { chercher(''); changer({ filtres: [], avance: null, recherche: '', page: 1 }); },
    cible,
    etatDeCible,
    aCote,
    ouverte,
    ouvrirACote,
    voisine,
    partagee,
    fiche,
    partirDe: (id) => { derniere.current = id; retenir(id); },
    choisie: selectionnable ? selection?.id ?? null : null,
    vide: critereActif ? 'Aucun résultat pour ces critères' : vue && vue !== vues[0] ? `Aucun élément dans « ${vue.label} »` : texte(c, 'empty') ?? (definition ? `Aucun élément (${definition.label.plural.toLowerCase()})` : 'Aucun élément'),
    enAttenteDeCreation: relation !== null && idParent === null,
  };
}

// ---------------------------------------------------------------- critères

export function Criteres({ d }: { d: CriteresProposes }) {
  const application = useApplication();
  const meta = d.meta ?? application.meta;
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
  const refus = estErreurApi(e) && e.status === 403;
  return (
    <Alert
      className="df-panne"
      type={refus ? 'warning' : 'error'}
      showIcon
      title={refus ? 'Accès refusé' : "La liste n'a pas pu être lue"}
      description={estErreurApi(e) ? e.detail : "Une erreur inattendue s'est produite."}
      action={refus ? undefined : <Button size="small" onClick={d.relire}>Réessayer</Button>}
    />
  );
}

/** Rien à montrer : la liste est vide, ou les critères n'y laissent rien (on peut alors les retirer d'un geste). */
function ListeVide({ d }: { d: Donnees }) {
  return (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={d.vide}>
      {d.critereActif ? <Button size="small" onClick={d.toutEffacer}>Effacer la recherche et les filtres</Button> : null}
    </Empty>
  );
}

/** Première lecture : la forme de la liste, avant ses lignes. */
function Squelette({ lignes }: { lignes: number }) {
  return (
    <div className="df-squelette" aria-busy="true" role="status" aria-label="Chargement de la liste">
      {Array.from({ length: Math.min(lignes, 8) }, (_, i) => <Skeleton.Input key={i} active block size="small" />)}
    </div>
  );
}

function Barre({ d, reglage, gestes }: { d: Donnees; reglage?: ReglageDesColonnes; gestes?: ReactNode }) {
  return (
    <>
    <Onglets d={d} />
    <BarreDeListe
      entite={d.entite}
      rechercheProposee={d.rechercheProposee}
      recherche={d.recherche}
      chercher={d.chercher}
      cheminsDeFiltre={d.cheminsDeFiltre}
      filtres={d.filtres}
      filtrer={d.filtrer}
      avance={d.avance}
      filtrerPlus={d.filtrerPlus}
      toutRetirer={d.retirerLesFiltres}
      total={d.total}
      actualisation={d.rafraichissement && !d.chargement}
      affichage={d.principale ? <>{gestes}<Affichage d={d} reglage={reglage} /><MenuDeListe entite={d.entite} /></> : undefined}
    />
    </>
  );
}

/** Menu « … » de la liste : les suppressions et les exports de l'entité, à qui les lit. */
function MenuDeListe({ entite }: { entite: Reference | null }) {
  const { cle, meta } = useApplication();
  const { ref } = useEcran();
  const naviguer = useNavigate();
  const lieu = useLocation();
  if (!entite || !meta.entities[entite]?.entityChanges) return null;
  const ouvrir = () => {
    retenirLaListe(cle, ref, lieu.search, lieu.state, null);
    void naviguer(adresses.sorties(entite), { state: { depuis: ref } });
  };
  return (
    <Dropdown trigger={['click']} placement="bottomRight" menu={{ items: [{ key: 'sorties', label: 'Suppressions et exports' }], onClick: ouvrir }}>
      <Button className="df-menu-de-liste" icon={<MoreOutlined aria-hidden />} aria-label="Autres actions sur la liste" />
    </Dropdown>
  );
}

/** Vues de la liste, en onglets. Des boutons à deux états plutôt que des onglets ARIA : la liste reste la même, restreinte. */
function Onglets({ d }: { d: Donnees }) {
  const { active, gardees } = d.perso;
  const aDire = d.perso.modifiee || active !== null;
  if (d.vues.length === 0 && gardees.length === 0 && !aDire) return null;
  return (
    <div className="df-vues">
      <div className="df-vues-onglets" role="group" aria-label="Vues de la liste">
      {d.vues.length === 0 ? <button type="button" className="df-vue" aria-pressed={!active} onClick={() => d.voir(null)}>Liste entière<CompteDeVue entite={d.entite} filtres={[regleDe(d.regle)]} /></button> : null}
      {d.vues.map((v) => (
        <button key={v.name} type="button" className="df-vue" aria-pressed={!active && v === d.vue} onClick={() => d.voir(v)}>
          {v.label}
          <CompteDeVue entite={d.entite} filtres={[regleDe(d.regle), regleDe(v.filter)]} />
        </button>
      ))}
      {gardees.map((v) => (
        <button key={v.id} type="button" className="df-vue" aria-pressed={v === active} onClick={() => d.perso.ouvrir(v)}>
          <UserOutlined aria-label="Vue personnelle" /> {v.nom}
          <CompteDeVue entite={d.entite} filtres={[regleDe(d.regle), regleDe(d.vues.find((x) => x.name === v.base)?.filter ?? d.vues[0]?.filter), d.perso.expressionDe(v)]} />
        </button>
      ))}
      </div>
      {aDire ? <EtatDeLaVue perso={d.perso} base={d.vue?.label ?? null} /> : null}
    </div>
  );
}

const regleDe = (rule: string | undefined): unknown => (rule ? { rule } : null);

function CompteDeVue({ entite, filtres }: { entite: Reference | null; filtres: unknown[] }) {
  const { total } = useDecompteFiltre(entite, conjonction(filtres));
  return total === null ? null : <span className="df-vue-compte">{total}</span>;
}

/** Réglages de la liste : tri (seul moyen sur téléphone, où les lignes sont des cartes), densité et colonnes. */
function Affichage({ d, reglage }: { d: Donnees; reglage?: ReglageDesColonnes }) {
  const { densite } = useApparence();
  const tri = d.tri ?? d.triParDefaut;
  const triables = d.colonnes.filter((col) => col.triable);
  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      arrow={false}
      content={(
        <div className="df-affichage" role="dialog" aria-label="Affichage de la liste">
          {triables.length ? (
            <>
              <label className="df-reglage">
                <span>Trier par</span>
                <Select className="df-affichage-tri" aria-label="Trier par" allowClear={d.tri !== null} placeholder="Ordre de la liste" value={triables.some((col) => col.chemin === tri?.chemin) ? tri?.chemin : undefined} options={triables.map((col) => ({ value: col.chemin, label: col.libelle }))} onChange={(chemin?: string) => d.trier(chemin ? { chemin, ordre: tri?.ordre ?? 'ascend' } : null)} />
              </label>
              <div className="df-reglage">
                <span>Ordre</span>
                <Segmented<Tri['ordre']> size="small" aria-label="Ordre du tri" disabled={!tri} value={tri?.ordre ?? 'ascend'} options={[{ value: 'ascend', label: 'Croissant' }, { value: 'descend', label: 'Décroissant' }]} onChange={(ordre) => { if (tri) d.trier({ chemin: tri.chemin, ordre }); }} />
              </div>
            </>
          ) : null}
          {d.groupables.length ? (
            <label className="df-reglage">
              <span>Regrouper par</span>
              <Select className="df-affichage-tri" aria-label="Regrouper par" allowClear placeholder="Aucun regroupement" value={d.groupe ?? undefined} options={d.groupables.map((g) => ({ value: g.chemin, label: g.libelle }))} onChange={(chemin?: string) => d.grouper(chemin ?? null)} />
            </label>
          ) : null}
          <div className="df-reglage">
            <span>Densité</span>
            <Segmented<Densite> size="small" aria-label="Densité" value={densite} options={[{ value: 'compacte', label: 'Compacte' }, { value: 'confortable', label: 'Confortable' }]} onChange={(v) => apparence.changer({ densite: v })} />
          </div>
          {reglage && reglage.reglables.length ? <ChoixDesColonnes reglage={reglage} /> : null}
        </div>
      )}
    >
      <Button className="df-bouton-affichage" icon={<SlidersOutlined aria-hidden />}>Affichage{d.groupe ? ' · groupé' : ''}</Button>
    </Popover>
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

const conteneurDefilant = (): HTMLElement | Window => document.querySelector<HTMLElement>('.df-contenu') ?? window;

function TableauLu({ c, naviguer }: { c: Composant; naviguer: ReturnType<typeof useNavigate> }) {
  const d = useDonnees(c);
  const { meta } = useApplication();
  const { ref, formulaire } = useEcran();
  const enCartes = useMedia('(max-width: 719px)');
  const zone = useRef<HTMLDivElement>(null);
  const [appel, setAppel] = useState<Appel | null>(null);
  const reglage = useColonnesReglees(d.colonnes, d.principale, d.perso.active);
  const choix = useChoixDeDossiers(d, enCartes);
  // Le tableau cède la place à des lignes serrées, ou l'inverse : le lien qui avait le focus est remplacé, on le lui rend.
  const { partagee, ouverte } = d;
  useLayoutEffect(() => {
    if (partagee && ouverte && document.activeElement === document.body) zone.current?.querySelector<HTMLElement>(`[data-ligne="${CSS.escape(ouverte)}"]`)?.focus({ preventScroll: true });
    // Au seul changement de forme : ensuite, le focus appartient à la personne.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partagee]);
  if (d.enAttenteDeCreation) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Les éléments liés s'afficheront une fois l'enregistrement créé" />;

  const enPleinePage = (id: string) => {
    const adresse = d.cible(id);
    if (!adresse) return;
    d.partirDe(id);
    void naviguer({ pathname: adresse, search: d.choisie !== null ? window.location.search : '' }, { replace: d.choisie !== null, state: d.etatDeCible });
  };
  // Lu au moment du geste : le menu de la ligne vient peut-être de changer le conteneur.
  const ouvrir = (id: string) => (d.aCote && ouvertureChoisie(meta, ref) !== 'page' ? d.ouvrirACote(id) : enPleinePage(id));
  const avecMenu = d.principale && d.entite !== null;
  const triAffiche = d.tri ?? d.triParDefaut;

  /** Lien d'une ligne, sur sa première valeur : c'est lui qui reçoit le focus, et qu'on ouvre dans un autre onglet. */
  const lienDeLigne = (ligne: Enregistrement, contenu: ReactNode) => {
    const adresse = d.cible(ligne.id);
    if (!adresse) return contenu;
    return (
      <Link
        className="df-lien-de-ligne"
        to={adresse}
        state={d.etatDeCible}
        replace={d.choisie !== null}
        data-ligne={ligne.id}
        aria-current={d.ouverte === ligne.id || d.choisie === ligne.id ? 'true' : undefined}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          // Entrée sur la ligne déjà ouverte : on passe dans la fiche.
          if (d.ouverte === ligne.id && e.detail === 0) document.querySelector<HTMLElement>('.df-panneau')?.focus();
          else ouvrir(ligne.id);
        }}
      >
        {contenu}
      </Link>
    );
  };
  /** Première cellule d'une ligne : vide, elle ferait un lien sans nom ; il porte alors le nom de l'enregistrement. */
  const premiereCellule = (ligne: Enregistrement, col: Colonne, contenu: ReactNode) =>
    lienDeLigne(ligne, d.cible(ligne.id) && estVide(valeurAuChemin(ligne, col.chemin)) ? designation(d.entite ? meta.entities[d.entite] : undefined, ligne) || contenu : contenu);
  const boutonDActions = (ligne: Enregistrement) => (
    <Button
      type="text"
      size="small"
      className="df-actions-de-ligne"
      icon={<MoreOutlined aria-hidden />}
      aria-label={`Actions sur ${ligne._display ?? 'la ligne'}`}
      aria-haspopup="menu"
      aria-expanded={appel?.ligne.id === ligne.id}
      onClick={(e) => setAppel(appelDepuis(ligne, e.currentTarget))}
    />
  );
  const auClicDroit = (ligne: Enregistrement) => (e: MouseEvent<HTMLElement>) => {
    if (!avecMenu) return;
    e.preventDefault();
    const lien = e.currentTarget.querySelector<HTMLElement>('[data-ligne]') ?? e.currentTarget;
    setAppel(appelDepuis(ligne, lien, e));
  };
  const auClavier = (e: KeyboardEvent<HTMLElement>) => {
    const lien = (e.target as HTMLElement).closest<HTMLElement>('[data-ligne]');
    if (!lien || e.ctrlKey || e.metaKey || e.altKey || surgissantOuvert()) return;
    const ligne = d.lignes.find((l) => l.id === lien.dataset.ligne);
    if (avecMenu && ligne && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
      e.preventDefault();
      setAppel(appelDepuis(ligne, lien));
      return;
    }
    if (choix.cases && ligne && e.key === ' ') {
      e.preventDefault();
      if (!choix.occupee) choix.basculer(ligne, e.shiftKey);
      return;
    }
    const pas = e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J' ? 1 : e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K' ? -1 : 0;
    if (pas === 0) return;
    e.preventDefault();
    const liens = [...(zone.current?.querySelectorAll<HTMLElement>('[data-ligne]') ?? [])];
    const suivant = liens[liens.indexOf(lien) + pas];
    suivant?.focus();
    // La fiche ouverte suit la ligne.
    if (suivant?.dataset.ligne && d.ouverte !== null) d.ouvrirACote(suivant.dataset.ligne);
  };

  const classeDeLigne = (id: string) => `${d.cible(id) ? 'df-ligne-cliquable' : ''}${d.choisie === id || d.ouverte === id ? ' df-ligne-choisie' : ''}${choix.selection.a(id) ? ' df-ligne-cochee' : ''}`;
  const caseDeLigne = (ligne: Enregistrement) => (
    <Checkbox
      className="df-case-de-ligne"
      checked={choix.selection.a(ligne.id)}
      disabled={choix.occupee}
      aria-label={`Sélectionner ${ligne._display ?? 'la ligne'}`}
      onChange={(e) => choix.basculer(ligne, (e.nativeEvent as globalThis.MouseEvent).shiftKey === true)}
    />
  );
  const auClic = (id: string) => (e: MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('a, button, label, input, .df-colonne-de-cases') || window.getSelection()?.toString()) return;
    ouvrir(id);
  };
  const pagination = {
    current: d.page,
    pageSize: d.taille,
    total: d.total,
    hideOnSinglePage: d.total <= 10,
    showSizeChanger: d.total > 10,
    pageSizeOptions: [10, 20, 50, 100],
    showTotal: (total: number) => `${total} résultat${total > 1 ? 's' : ''}`,
  };

  const groupes = d.regroupement?.groupes ?? null;
  const enTeteDeGroupe = (g: Groupe) => <EnTeteDeGroupe g={g} regroupement={d.regroupement!} entite={d.entite} montant={d.colonnes.find((col) => col.resolu.membre?.type === 'amount')} />;

  let corps: ReactNode;
  if (d.erreur) corps = <Panne d={d} />;
  else if (d.chargement) corps = <Squelette lignes={d.taille} />;
  else if (d.partagee || enCartes) {
    corps = <LignesSerrees d={d} groupes={groupes} enTeteDeGroupe={enTeteDeGroupe} colonnes={reglage.visibles} classeDeLigne={classeDeLigne} auClic={auClic} auClicDroit={auClicDroit} lien={premiereCellule} actions={avecMenu ? boutonDActions : null} pages={<Pagination className="df-liste-pages" size="small" {...pagination} showSizeChanger={false} onChange={(p) => d.changerDePage(p, d.taille)} />} cases={choix.cases ? caseDeLigne : null} caseDeGroupe={choix.cases ? (g) => <CaseDeGroupe g={g} choix={choix} /> : null} />;
  } else {
    corps = (
      <Table<LigneDeTableau>
        size="middle"
        rowKey="id"
        dataSource={groupes ? groupes.flatMap(lignesDuGroupe) : d.lignes}
        components={COMPOSANTS_DU_TABLEAU}
        scroll={{ x: 'max-content' }}
        sticky={d.principale ? { getContainer: conteneurDefilant } : undefined}
        locale={{ emptyText: <ListeVide d={d} />, triggerAsc: 'Trier par ordre croissant', triggerDesc: 'Trier par ordre décroissant', cancelSort: 'Revenir au tri initial' }}
        pagination={groupes ? false : pagination}
        onChange={(pages, _filtres, tri, extra) => {
          if (extra.action === 'paginate') d.changerDePage(pages.current ?? 1, pages.pageSize ?? d.taille);
          if (extra.action === 'sort') {
            const choisi = Array.isArray(tri) ? tri[0] : tri;
            d.trier(choisi?.order && typeof choisi.columnKey === 'string' ? { chemin: choisi.columnKey, ordre: choisi.order } : null);
          }
        }}
        onRow={(ligne) => {
          if (estDeGroupe(ligne)) return { className: 'df-ligne-de-groupe' };
          const ouvrable = d.cible(ligne.id) !== null;
          return {
            className: classeDeLigne(ligne.id),
            'aria-selected': d.choisie === null ? undefined : d.choisie === ligne.id,
            onContextMenu: auClicDroit(ligne),
            // Un clic sur le lien de la première cellule navigue déjà.
            onClick: ouvrable ? auClic(ligne.id) : undefined,
          };
        }}
        columns={[
          ...(choix.cases && (d.lignes.length || groupes) ? [{
            key: '_cases',
            title: <CaseDeTous choix={choix} d={d} />,
            width: 40,
            className: 'df-colonne-de-cases',
            render: (_: unknown, ligne: LigneDeTableau) => (estDeGroupe(ligne) ? (ligne.suite ? null : <CaseDeGroupe g={ligne.groupe} choix={choix} />) : caseDeLigne(ligne)),
          }] : []),
          ...reglage.visibles.map((col, rang) => ({
            key: col.chemin,
            title: col.libelle,
            onHeaderCell: (): ProprietesDEnTete => ({ 'aria-label': col.libelle, bord: d.principale ? <BordDeColonne col={col} reglage={reglage} /> : undefined }),
            onCell: (ligne: LigneDeTableau) => (estDeGroupe(ligne) ? { colSpan: rang === 0 ? reglage.visibles.length + (avecMenu ? 1 : 0) : 0 } : { style: reglage.styleDe(col.chemin) }),
            align: col.numerique ? 'right' as const : undefined,
            className: col.numerique ? 'df-num' : undefined,
            sorter: col.triable,
            sortOrder: triAffiche?.chemin === col.chemin ? triAffiche.ordre : null,
            showSorterTooltip: false,
            render: (_: unknown, ligne: LigneDeTableau) => {
              if (estDeGroupe(ligne)) return rang > 0 ? null : ligne.suite ? <SuiteDeGroupe g={ligne.groupe} /> : enTeteDeGroupe(ligne.groupe);
              const contenu = <ValeurLue membre={col.resolu.membre} entite={col.resolu.entite} valeur={valeurAuChemin(ligne, col.chemin)} />;
              return rang === 0 ? premiereCellule(ligne, col, contenu) : contenu;
            },
          })),
          ...(avecMenu && (d.lignes.length || groupes) ? [{
            key: '_actions',
            title: <span className="df-masque">Actions</span>,
            width: 44,
            fixed: 'right' as const,
            className: 'df-colonne-d-actions',
            onCell: (ligne: LigneDeTableau) => (estDeGroupe(ligne) ? { colSpan: 0 } : {}),
            render: (_: unknown, ligne: LigneDeTableau) => (estDeGroupe(ligne) ? null : boutonDActions(ligne)),
          }] : []),
        ]}
      />
    );
  }

  return (
    <>
      <div className="df-tableau" ref={zone} aria-busy={d.chargement || d.rafraichissement || undefined} onKeyDown={auClavier} aria-label={d.entite ? meta.entities[d.entite]?.label.plural : undefined} role="group">
        <Barre d={d} reglage={reglage} gestes={<><ATraiterALaSuite d={d} />{choix.permis && enCartes ? <Button aria-pressed={choix.cases} onClick={choix.montrer}>{choix.cases ? 'Terminer' : 'Sélectionner'}</Button> : null}</>} />
        {choix.cases ? <EtenduDeLaSelection d={d} choix={choix} /> : null}
        <div className={d.rafraichissement && !d.chargement ? 'df-lignes df-lignes-relues' : 'df-lignes'}>{corps}</div>
        {d.regroupement?.surNombre ? <p className="df-note-de-liste">Les {d.regroupement.groupes.length} premiers groupes sur {d.regroupement.surNombre}. Filtrez la liste pour voir les autres.</p> : null}
        {d.groupe && !d.regroupement && d.recherche ? <p className="df-note-de-liste">Le regroupement reprendra à la fin de la recherche.</p> : null}
      </div>
      {choix.permis ? <ActionsGroupees nombre={choix.selection.dossiers.length} actions={choix.actions} vider={choix.vider} fait={(_, id) => choix.selection.retirer([id])} finir={(_, ids) => choix.relire(ids)} gardee={d.ouverte !== null || formulaire !== null} suivre={choix.suivre} /> : null}
      {avecMenu ? <MenuDeLigne entite={d.entite!} appel={appel} fermer={() => setAppel(null)} ouvrir={ouvrir} adresse={d.cible} aCote={d.aCote} pleinePage={enPleinePage} /> : null}
      {d.fiche}
    </>
  );
}

// ---------------------------------------------------------------- dossiers cochés

interface ChoixDeDossiers {
  /** L'analyste permet une action sur plusieurs dossiers, et la personne peut en faire une ici. */
  permis: boolean;
  /** Les cases sont montrées ; sur téléphone, un bouton les demande. */
  cases: boolean;
  montrer(): void;
  /** Un traitement est en cours : on ne coche plus. */
  occupee: boolean;
  suivre(enCours: boolean): void;
  selection: Selection<Enregistrement>;
  actions: ActionGroupee[];
  basculer(ligne: Enregistrement, plage: boolean): void;
  vider(): void;
  /** La vue a été cochée au-delà de la page affichée. */
  vueEntiere: boolean;
  cocherLaVue(): Promise<void>;
  relire(ids: string[]): Promise<void>;
}

function useChoixDeDossiers(d: Donnees, enCartes: boolean): ChoixDeDossiers {
  const { api } = useSocle();
  const { meta } = useApplication();
  const { message } = App.useApp();
  const [demandees, setDemandees] = useState(false);
  const [occupee, suivre] = useState(false);
  const [vue, setVue] = useState<string | null>(null);
  const trop = () => { message.info(`${DOSSIERS_AU_PLUS} éléments au plus : traitez-les, puis continuez`); };
  const selection = useSelection(d.definition, d.lignes, trop);
  const groupees = useMemo(() => (d.principale ? transitionsGroupees(meta, d.entite) : []), [d.entite, d.principale, meta]);
  // Une fois offertes, les cases restent d'une page à l'autre : la liste ne change pas de forme sous la main.
  const offertes = useRef(new Set<string>());
  for (const ligne of d.lignes) for (const { transition } of groupees) if (ligne._allowed?.transitions.includes(transition.id)) offertes.current.add(transition.id);
  const permis = groupees.some(({ transition }) => offertes.current.has(transition.id));
  const cases = permis && (!enCartes || demandees);
  const actions = groupees.filter(({ transition }) => offertes.current.has(transition.id)).map(({ transition, workflow }): ActionGroupee => ({
    cle: transition.id, entite: d.entite!, transition, definitive: workflow.final.includes(transition.to), ...repartir(selection.dossiers, transition.id),
  }));
  const { entite, parametres } = d;
  return {
    permis,
    cases,
    montrer: () => { if (cases) { selection.vider(); setVue(null); } setDemandees(!demandees); },
    occupee,
    suivre,
    selection,
    actions,
    basculer: (ligne, plage) => { setVue(null); selection.basculer(ligne, d.lignes, plage); },
    vider: () => { setVue(null); selection.vider(); },
    vueEntiere: vue === d.definition && selection.dossiers.length > 0,
    cocherLaVue: async () => {
      try {
        const lue = await api.lister(entite!, { ...parametres, page: 1, size: DOSSIERS_AU_PLUS });
        selection.remplacer(lue.items);
        setVue(d.definition);
      } catch (e) {
        message.error(estErreurApi(e) ? e.detail : "La liste n'a pas pu être lue");
      }
    },
    relire: async (ids) => {
      setVue(null);
      if (ids.length === 0) return;
      try {
        const lues = await Promise.all(parPaquets(ids).map((paquet) => api.lister(entite!, { ...parametres, page: 1, size: DOSSIERS_AU_PLUS, filter: conjonction([parametres.filter, { in: [{ var: 'id' }, paquet] }]) })));
        selection.actualiser(ids, lues.flatMap((p) => p.items));
      } catch { /* liste injoignable : ce qui était coché le reste, et chaque envoi porte la version lue */ }
    },
  };
}

/** Case de l'en-tête : toutes les lignes affichées. */
function CaseDeTous({ choix, d }: { choix: ChoixDeDossiers; d: Donnees }) {
  const cochees = d.lignes.filter((l) => choix.selection.a(l.id)).length;
  const toutes = d.lignes.length > 0 && cochees === d.lignes.length;
  return <Checkbox checked={toutes} indeterminate={cochees > 0 && !toutes} disabled={choix.occupee || d.lignes.length === 0} aria-label="Sélectionner les lignes affichées" onChange={() => { if (toutes) choix.vider(); else choix.selection.poser(d.lignes, true); }} />;
}

/** Case d'un groupe : ses lignes affichées seulement. */
function CaseDeGroupe({ g, choix }: { g: Groupe; choix: ChoixDeDossiers }) {
  const { message } = App.useApp();
  const cochees = g.lignes.filter((l) => choix.selection.a(l.id)).length;
  const toutes = g.lignes.length > 0 && cochees === g.lignes.length;
  const basculer = () => {
    choix.selection.poser(g.lignes, !toutes);
    if (!toutes && g.lignes.length < g.nombre) message.info(`${g.lignes.length} lignes affichées sur ${g.nombre} sont sélectionnées dans ce groupe`);
  };
  return <Checkbox className="df-case-de-ligne" checked={toutes} indeterminate={cochees > 0 && !toutes} disabled={choix.occupee || g.lignes.length === 0} aria-label={`Sélectionner les ${g.lignes.length} lignes affichées de ce groupe`} onChange={basculer} />;
}

/** « La page » et « toute la vue » sont deux gestes : le second se propose une fois le premier fait. */
function EtenduDeLaSelection({ d, choix }: { d: Donnees; choix: ChoixDeDossiers }) {
  const [lecture, setLecture] = useState(false);
  if (choix.occupee) return null;
  const nombre = choix.selection.dossiers.length;
  if (choix.vueEntiere) {
    return <p className="df-etendue" role="status">{d.total > nombre ? `Les ${nombre} premières lignes de la vue sont sélectionnées, sur ${d.total} : c'est le maximum.` : `Toute la vue est sélectionnée : ${nombre} lignes.`}</p>;
  }
  if (d.lignes.length === 0 || d.total <= d.lignes.length || !d.lignes.every((l) => choix.selection.a(l.id))) return null;
  const cocher = () => { setLecture(true); void choix.cocherLaVue().finally(() => setLecture(false)); };
  return (
    <p className="df-etendue" role="status">
      Les {d.lignes.length} lignes affichées sont sélectionnées.
      <Button type="link" size="small" disabled={lecture} onClick={cocher}>{d.total > DOSSIERS_AU_PLUS ? `Sélectionner les ${DOSSIERS_AU_PLUS} premières de la vue` : `Sélectionner les ${d.total} lignes de la vue`}</Button>
    </p>
  );
}

/** Pour lire chaque dossier : la vue partagée, ouverte sur le premier où la personne peut agir. */
function ATraiterALaSuite({ d }: { d: Donnees }) {
  const { ref } = useEcran();
  if (!d.aCote || d.ouverte !== null) return null;
  const premier = d.lignes.find((l) => l._allowed?.transitions.length);
  if (!premier) return null;
  return <Button onClick={() => { affichage.changerLEcran(ref, { conteneur: 'partage' }); d.ouvrirACote(premier.id); }}>Traiter à la suite</Button>;
}

/** Dans un tableau groupé, l'en-tête d'un groupe et sa suite (« Afficher plus », lecture, échec) sont des lignes à part. */
interface LigneDeGroupe { id: string; groupe: Groupe; suite: boolean }
type LigneDeTableau = Enregistrement | LigneDeGroupe;
const estDeGroupe = (l: LigneDeTableau): l is LigneDeGroupe => 'groupe' in l && 'suite' in l && l.id.startsWith('groupe:');
const aUneSuite = (g: Groupe) => g.ouvert && (g.chargement || g.erreur || g.lignes.length < g.nombre);
const lignesDuGroupe = (g: Groupe): LigneDeTableau[] => [
  { id: `groupe:${g.cle}`, groupe: g, suite: false },
  ...g.lignes,
  ...(aUneSuite(g) ? [{ id: `groupe:${g.cle}:suite`, groupe: g, suite: true }] : []),
];

function EnTeteDeGroupe({ g, regroupement, entite, montant }: { g: Groupe; regroupement: Regroupement; entite: Reference | null; montant: Colonne | undefined }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  const { membre, chemin } = regroupement;
  const resolu = resoudreChemin(meta, entite, chemin);
  const booleenne = membre?.type === 'boolean';
  return (
    <div className="df-groupe">
      <button type="button" className="df-groupe-bascule" aria-expanded={g.ouvert} onClick={g.basculer}>
        {g.ouvert ? <DownOutlined aria-hidden /> : <RightOutlined aria-hidden />}
        {g.valeur === null ? <span>Non renseigné</span> : <>{booleenne ? <span>{libelleDeChemin(meta, resolu)} : </span> : null}{membre?.kind === 'relation' ? <span>{(g.valeur as Lien)._display || 'Élément sans nom'}</span> : <ValeurLue membre={membre} entite={resolu.entite} valeur={g.valeur} />}</>}
        <span className="df-vue-compte">{g.nombre}</span>
      </button>
      {montant && g.somme !== null && g.somme !== undefined ? <span className="df-groupe-somme">Total {texteDeValeur(meta, montant.resolu.membre, g.somme, region)}</span> : null}
    </div>
  );
}

function SuiteDeGroupe({ g }: { g: Groupe }) {
  if (g.chargement) return <span className="df-discret" role="status">Lecture…</span>;
  if (g.erreur) return <span>Ce groupe n'a pas pu être lu. <Button type="link" size="small" onClick={g.relire}>Réessayer</Button></span>;
  const reste = g.nombre - g.lignes.length;
  return g.suite
    ? <span><Button type="link" size="small" onClick={g.afficherPlus}>Afficher {g.suite} de plus</Button> <span className="df-discret">{reste} non affiché{reste > 1 ? 's' : ''}</span></span>
    : <span className="df-discret">{reste} non affiché{reste > 1 ? 's' : ''} : filtrez la liste pour les voir.</span>;
}

interface ProprietesDeLignesSerrees {
  d: Donnees;
  groupes: Groupe[] | null;
  enTeteDeGroupe(g: Groupe): ReactNode;
  colonnes: Colonne[];
  classeDeLigne(id: string): string;
  auClic(id: string): (e: MouseEvent<HTMLElement>) => void;
  auClicDroit(ligne: Enregistrement): (e: MouseEvent<HTMLElement>) => void;
  lien(ligne: Enregistrement, col: Colonne, contenu: ReactNode): ReactNode;
  actions: ((ligne: Enregistrement) => ReactNode) | null;
  pages: ReactNode;
  cases: ((ligne: Enregistrement) => ReactNode) | null;
  caseDeGroupe: ((g: Groupe) => ReactNode) | null;
}

/** Vue partagée et téléphone : deux lignes par élément, la première colonne et le premier nombre en tête, le reste dessous. */
function LignesSerrees({ d, groupes, enTeteDeGroupe, colonnes, classeDeLigne, auClic, auClicDroit, lien, actions, pages, cases, caseDeGroupe }: ProprietesDeLignesSerrees) {
  if (groupes ? groupes.length === 0 : d.lignes.length === 0) return <ListeVide d={d} />;
  const [titre, ...autres] = colonnes;
  const chiffre = autres.find((col) => col.numerique);
  // L'état d'abord : c'est lui qu'on cherche en parcourant la liste.
  const etatDAbord = (col: Colonne) => (col.resolu.membre?.state ? 0 : 1);
  const dessous = autres.filter((col) => col !== chiffre).sort((a, b) => etatDAbord(a) - etatDAbord(b));
  const valeur = (col: Colonne, ligne: Enregistrement) => <ValeurLue membre={col.resolu.membre} entite={col.resolu.entite} valeur={valeurAuChemin(ligne, col.chemin)} />;
  // Une date, un oui ou un non ne se comprend pas seul : son libellé reste visible.
  const muette = (col: Colonne) => ['date', 'datetime', 'time', 'boolean', 'integer', 'decimal', 'amount'].includes(col.resolu.membre?.type ?? '');
  const element = (ligne: Enregistrement) => (
    <li key={ligne.id} className={classeDeLigne(ligne.id)} onClick={d.cible(ligne.id) ? auClic(ligne.id) : undefined} onContextMenu={auClicDroit(ligne)}>
      <div className="df-serree-tete">
        {cases?.(ligne)}
        {titre ? lien(ligne, titre, valeur(titre, ligne)) : null}
        {chiffre ? <span className="df-serree-chiffre"><span className="df-masque">{chiffre.libelle} : </span>{valeur(chiffre, ligne)}</span> : null}
        {actions?.(ligne)}
      </div>
      <dl>
        {dessous.filter((col) => { const v = valeurAuChemin(ligne, col.chemin); return v !== null && v !== undefined && v !== ''; }).map((col) => (
          <div key={col.chemin}><dt className={muette(col) ? undefined : 'df-masque'}>{col.libelle}</dt><dd>{valeur(col, ligne)}</dd></div>
        ))}
      </dl>
    </li>
  );
  if (groupes) {
    return (
      <>
        {groupes.map((g) => (
          <section key={g.cle} className="df-groupe-serre">
            {caseDeGroupe ? <div className="df-groupe-coche">{caseDeGroupe(g)}{enTeteDeGroupe(g)}</div> : enTeteDeGroupe(g)}
            {g.lignes.length ? <ul className="df-serrees">{g.lignes.map(element)}</ul> : null}
            {aUneSuite(g) ? <div className="df-groupe-suite"><SuiteDeGroupe g={g} /></div> : null}
          </section>
        ))}
      </>
    );
  }
  return (
    <>
      <ul className="df-serrees">{d.lignes.map(element)}</ul>
      {pages}
    </>
  );
}

// ---------------------------------------------------------------- liste

/** Liste reliée aux données : « Titre | Sous-titre | À droite », d'après les colonnes de bind. */
export function ListeDeDonnees({ c }: { c: Composant }) {
  const d = useDonnees(c);
  const naviguer = useNavigate();
  const { meta } = useApplication();
  const { ref } = useEcran();
  const { region } = useSocle();
  if (d.enAttenteDeCreation) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Les éléments liés s'afficheront une fois l'enregistrement créé" />;

  const avecAvatar = booleen(c, 'avatar');
  const nomDIcone = texte(c, 'icon');
  const chevron = booleen(c, 'chevron');
  const [titre, sousTitre, ...aDroite] = d.colonnes;
  const valeur = (col: Colonne | undefined, e: Enregistrement): ReactNode => (col ? <ValeurLue membre={col.resolu.membre} entite={col.resolu.entite} valeur={valeurAuChemin(e, col.chemin)} /> : null);

  return (
    <div className="df-tableau">
      <Barre d={d} />
      {d.erreur ? <Panne d={d} /> : d.chargement ? <Squelette lignes={d.taille} /> : d.lignes.length === 0 ? <ListeVide d={d} /> : null}
      <ul className="df-liste-d-elements">
        {d.lignes.map((e) => {
          const adresse = d.cible(e.id);
          // Sans valeur à montrer, l'élément porte le nom de l'enregistrement, comme la première colonne d'un tableau.
          const sansTitre = !titre || estVide(valeurAuChemin(e, titre.chemin));
          const nom = sansTitre ? designation(d.entite ? meta.entities[d.entite] : undefined, e) : texteDeValeur(meta, titre.resolu.membre, valeurAuChemin(e, titre.chemin), region);
          const corps = (
            <>
              {avecAvatar ? <Avatar className="df-liste-avatar">{initiales(nom)}</Avatar> : nomDIcone ? <span className="df-liste-icone">{icone(nomDIcone)}</span> : null}
              <span className="df-liste-texte">
                <span className="df-liste-titre">{(titre && sansTitre && adresse && nom) || valeur(titre, e)}</span>
                {sousTitre && aDroite.length > 0 ? <span className="df-liste-sous-titre">{valeur(sousTitre, e)}</span> : null}
              </span>
              <span className="df-liste-droite">{aDroite.length > 0 ? aDroite.map((col) => <span key={col.chemin}>{valeur(col, e)}</span>) : valeur(sousTitre, e)}</span>
              {chevron && adresse ? <RightOutlined className="df-discret" /> : null}
            </>
          );
          const auClavier = (evenement: KeyboardEvent) => { if (evenement.key === 'Enter' && adresse && (!d.aCote || ouvertureChoisie(meta, ref) === 'page')) void naviguer(adresse, { state: d.etatDeCible }); };
          const auClic = (id: string) => (evenement: MouseEvent) => {
            if (evenement.metaKey || evenement.ctrlKey || evenement.shiftKey || evenement.altKey) return;
            if (d.aCote && ouvertureChoisie(meta, ref) !== 'page') { evenement.preventDefault(); d.ouvrirACote(id); } else d.partirDe(id);
          };
          return (
            <li key={e.id} className={d.choisie === e.id || d.ouverte === e.id ? 'df-ligne-choisie' : undefined}>
              {adresse ? <Link className="df-liste-element df-liste-lien" to={adresse} state={d.etatDeCible} data-ligne={e.id} aria-current={d.ouverte === e.id ? 'true' : undefined} onKeyDown={auClavier} onClick={auClic(e.id)}>{corps}</Link> : <div className="df-liste-element">{corps}</div>}
            </li>
          );
        })}
      </ul>
      {d.total > d.taille ? (
        <Pagination className="df-liste-pages" size="small" current={d.page} pageSize={d.taille} total={d.total} showSizeChanger={false} onChange={(p) => d.changerDePage(p, d.taille)} showTotal={(total) => `${total} résultats`} />
      ) : null}
      {d.fiche}
    </div>
  );
}

export { initiales };

/**
 * Nombre d'enregistrements d'une entité, restreint par une règle de filtre : la valeur d'un indicateur
 * compté sans measure. Calculé par le serveur (GET …/aggregate?measure=count), sans lire de ligne.
 */
export function useDecompte(entite: Reference | null, ...regles: (string | undefined)[]): Decompte {
  return useDecompteFiltre(entite, conjonction(regles.map((rule) => (rule ? { rule } : null))));
}
interface Decompte { total: number | null; chargement: boolean; erreur: boolean }

function useDecompteFiltre(entite: Reference | null, filtre: unknown): Decompte {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const ecrit = filtre === undefined ? '' : JSON.stringify(filtre);
  const parametres = useMemo<ParametresDAgregat>(() => ({ measure: ['count'], filter: ecrit ? JSON.parse(ecrit) as unknown : undefined }), [ecrit]);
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
