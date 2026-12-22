// État d'une liste : page, taille, tri, filtres et fiche ouverte. Pour la liste principale d'un écran il vit
// dans l'adresse (partageable, retrouvé par « Précédent ») ; la recherche et les filtres de texte, saisies
// libres, restent dans l'état de l'historique (décision DT-3). Une liste secondaire le garde pour elle.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { MetaApplication, Reference } from '../api/types';
import { adresses, useApplication } from '../contexte';
import { depuisLAdresse, estComplet, sansFiltres, vaDansLAdresse, versParametre, type Filtre } from '../modele/filtres';
import { avanceDepuisLAdresse, avanceVersLAdresse, PARAMETRE_AVANCE, relireAvance, type FiltreAvance } from '../modele/filtreAvance';
import { ecranDeListe, estFormulaire, resoudreChemin } from '../modele/modele';
import { useEcran } from './contexte';

export interface Tri { chemin: string; ordre: 'ascend' | 'descend' }

export interface EtatDeListe {
  /** Nom de la vue choisie ; null : la première, ou une liste sans vues. */
  vue: string | null;
  /** Vue personnelle ouverte ; ses réglages sont ceux de la liste, sa règle celle de `vue`. */
  perso: string | null;
  page: number;
  taille: number;
  tri: Tri | null;
  filtres: Filtre[];
  /** Conditions liées par ET ou OU, ajoutées aux filtres. */
  avance: FiltreAvance | null;
  /** Chemin par lequel la liste est groupée. */
  groupe: string | null;
  recherche: string;
  /** Enregistrement ouvert à côté de la liste. */
  ouvert: string | null;
}

/** Ce que l'historique du navigateur garde d'une liste, sans jamais l'écrire dans l'adresse. */
interface EtatDHistorique { recherche?: string; textes?: Filtre[]; avance?: FiltreAvance; retour?: boolean; depuis?: Reference }

/** Paramètre d'adresse de la fiche ouverte à côté de sa liste. */
export const PARAMETRE_OUVERT = 'ouvert';
/** Paramètre d'adresse de la vue choisie. */
const PARAMETRE_VUE = 'vue';
/** Paramètre d'adresse de la vue personnelle. Un lien partagé garde filtres et vue ; ailleurs, l'identifiant est ignoré. */
const PARAMETRE_PERSO = 'perso';
const PARAMETRE_GROUPE = 'groupe';

const lireEtatDHistorique = (etat: unknown): EtatDHistorique => (etat && typeof etat === 'object' ? etat as EtatDHistorique : {});
const entier = (brut: string | null, defaut: number, max: number): number => {
  const n = Number(brut);
  return brut !== null && Number.isInteger(n) && n >= 1 && n <= max ? n : defaut;
};

interface OptionsDEtat {
  meta: MetaApplication;
  entite: Reference | null;
  /** Dans l'adresse (liste principale de l'écran) ou dans le composant. */
  dansLAdresse: boolean;
  taille: number;
  cheminsDeFiltre: string[];
  /** Chemins sur lesquels la liste se trie : un tri d'adresse ancienne vers un attribut disparu est ignoré. */
  triables: string[];
  /** Vues que l'adresse peut désigner, sans la première, qui s'ouvre d'office : une vue inconnue est ignorée. */
  vues: string[];
  /** Identifiants des vues personnelles de la personne. */
  persos: string[];
  /** Chemins par lesquels la liste se groupe. */
  groupables: string[];
}

/** Un changement, ou son calcul depuis l'état le plus récent, que le dernier dessin peut ne pas montrer encore. */
export type ChangerLaListe = (c: Partial<EtatDeListe> | ((avant: EtatDeListe) => Partial<EtatDeListe>)) => void;

export function useEtatDeListe({ meta, entite, dansLAdresse, taille, cheminsDeFiltre, triables, vues, persos, groupables }: OptionsDEtat): [EtatDeListe, ChangerLaListe] {
  const lieu = useLocation();
  const naviguer = useNavigate();
  const [local, setLocal] = useState<EtatDeListe>({ vue: null, perso: null, page: 1, taille, tri: null, filtres: [], avance: null, groupe: null, recherche: '', ouvert: null });

  const deLAdresse = useMemo<EtatDeListe>(() => {
    const p = new URLSearchParams(lieu.search);
    const h = lireEtatDHistorique(lieu.state);
    const tri = p.get('tri');
    const chemin = tri?.replace(/^-/, '') ?? '';
    const textes = (Array.isArray(h.textes) ? h.textes : []).filter((f) => cheminsDeFiltre.includes(f.chemin) && estComplet(f));
    const vue = p.get(PARAMETRE_VUE);
    const perso = p.get(PARAMETRE_PERSO);
    const groupe = p.get(PARAMETRE_GROUPE);
    return {
      vue: vue !== null && vues.includes(vue) ? vue : null,
      perso: perso !== null && persos.includes(perso) ? perso : null,
      page: entier(p.get('page'), 1, 1_000_000),
      taille: entier(p.get('taille'), taille, 200),
      tri: tri && triables.includes(chemin) ? { chemin, ordre: tri.startsWith('-') ? 'descend' : 'ascend' } : null,
      filtres: [...depuisLAdresse(meta, entite, cheminsDeFiltre, p).filter((f) => !textes.some((t) => t.chemin === f.chemin)), ...textes],
      avance: relireAvance(meta, entite, cheminsDeFiltre, h.avance) ?? avanceDepuisLAdresse(meta, entite, cheminsDeFiltre, p.get(PARAMETRE_AVANCE)),
      groupe: groupe !== null && groupables.includes(groupe) ? groupe : null,
      recherche: typeof h.recherche === 'string' ? h.recherche : '',
      ouvert: p.get(PARAMETRE_OUVERT),
    };
  }, [cheminsDeFiltre, entite, groupables, lieu.search, lieu.state, meta, persos, taille, triables, vues]);

  // Deux changements dans le même geste s'ajoutent : le second part du résultat du premier, pas du dernier dessin.
  const courant = useRef({ lieu, etat: deLAdresse });
  if (courant.current.lieu !== lieu) courant.current = { lieu, etat: deLAdresse };

  const changer = useCallback<ChangerLaListe>((c) => {
    const depuis = (avant: EtatDeListe): EtatDeListe => ({ ...avant, ...(typeof c === 'function' ? c(avant) : c) });
    if (!dansLAdresse) { setLocal(depuis); return; }
    const { lieu: ici, etat } = courant.current;
    const apres = depuis(etat);
    courant.current.etat = apres;
    const p = new URLSearchParams(ici.search);
    const poser = (nom: string, v: string | null) => { if (v === null) p.delete(nom); else p.set(nom, v); };
    poser(PARAMETRE_VUE, apres.vue);
    poser(PARAMETRE_PERSO, apres.perso);
    poser(PARAMETRE_GROUPE, apres.groupe);
    poser('page', apres.page > 1 ? String(apres.page) : null);
    poser('taille', apres.taille !== taille ? String(apres.taille) : null);
    poser('tri', apres.tri ? `${apres.tri.ordre === 'descend' ? '-' : ''}${apres.tri.chemin}` : null);
    poser(PARAMETRE_OUVERT, apres.ouvert);
    sansFiltres(p);
    const textes: Filtre[] = [];
    for (const f of apres.filtres.filter(estComplet)) {
      if (vaDansLAdresse(f, resoudreChemin(meta, entite, f.chemin).membre, meta)) p.set(...versParametre(f));
      else textes.push(f);
    }
    const avance = apres.avance ? avanceVersLAdresse(meta, entite, apres.avance) : null;
    poser(PARAMETRE_AVANCE, avance);
    const etatDHistorique: EtatDHistorique = { ...lireEtatDHistorique(ici.state), recherche: apres.recherche || undefined, textes: textes.length ? textes : undefined, avance: apres.avance && avance === null ? apres.avance : undefined };
    const recherche = p.toString();
    // Ouvrir une fiche est un pas de navigation (« Précédent » la referme) ; le reste corrige l'adresse en place.
    window.setTimeout(() => {
      // Navigation retenue par la garde de saisie : l'état d'avant reste le bon.
      if (courant.current.lieu === ici && new URLSearchParams(window.location.search).toString() !== recherche) courant.current.etat = etat;
    }, 0);
    void naviguer({ pathname: ici.pathname, search: recherche ? `?${recherche}` : '' }, { replace: !(etat.ouvert === null && apres.ouvert !== null), state: etatDHistorique });
  }, [dansLAdresse, entite, meta, naviguer, taille]);

  return [dansLAdresse ? deLAdresse : local, changer];
}

// ---------------------------------------------------------------- retour à la liste

interface Position { search: string; state: EtatDHistorique; ligne: string | null }

/** Dernière position de chaque liste pendant la visite, par utilisateur et par écran. Rien n'est écrit sur le poste. */
const positions = new Map<string, Position>();
const cleDe = (utilisateur: string, ecran: Reference) => `${utilisateur}|${ecran}`;

/** Retient où en est une liste au moment de la quitter, et la ligne ouverte. */
export function retenirLaListe(utilisateur: string, ecran: Reference, search: string, etat: unknown, ligne: string | null): void {
  const p = new URLSearchParams(search);
  p.delete(PARAMETRE_OUVERT);
  const reste = p.toString();
  const h = lireEtatDHistorique(etat);
  positions.set(cleDe(utilisateur, ecran), { search: reste ? `?${reste}` : '', state: { recherche: h.recherche, textes: h.textes, avance: h.avance }, ligne });
}

/** Où revenir : la liste telle qu'on l'a quittée, sinon la liste. `retour` demande de remettre la ligne en vue. */
export function retourVersLaListe(utilisateur: string, ecran: Reference): { adresse: string; etat: EtatDHistorique } {
  const p = positions.get(cleDe(utilisateur, ecran));
  return { adresse: `${adresses.ecran(ecran)}${p?.search ?? ''}`, etat: { ...p?.state, retour: true } };
}

/** La même liste, avec une fiche ouverte. */
export function avecFicheOuverte(adresse: string, id: string): string {
  const [chemin = '', recherche = ''] = adresse.split('?');
  const p = new URLSearchParams(recherche);
  p.set(PARAMETRE_OUVERT, id);
  return `${chemin}?${p.toString()}`;
}

/** Liste où ramène « Retour à la liste » depuis l'écran courant : celle d'où l'on vient, sinon celle de l'entité. */
export function useRetourALaListe(): { adresse: string; etat: unknown; titre: string | null; liste: Reference | null } {
  const { cle, meta } = useApplication();
  const { ecran, ref } = useEcran();
  const { state } = useLocation();
  const depuis = lireEtatDHistorique(state).depuis;
  const liste = depuis && meta.screens[depuis] ? depuis : estFormulaire(ecran) ? ecranDeListe(meta, ecran) : ref;
  return liste ? { ...retourVersLaListe(cle, liste), titre: meta.screens[liste]?.title ?? null, liste } : { adresse: adresses.accueil, etat: null, titre: null, liste: null };
}

export const ligneQuittee = (utilisateur: string, ecran: Reference): string | null => positions.get(cleDe(utilisateur, ecran))?.ligne ?? null;
export const estUnRetour = (etat: unknown): boolean => lireEtatDHistorique(etat).retour === true;

/** Saisie de recherche : écrite tout de suite à l'écran, gardée dans l'état de la liste une fois posée. */
export function useRecherche(gardee: string, garder: (texte: string) => void, delai = 300): [string, (texte: string) => void] {
  const [saisie, setSaisie] = useState(gardee);
  const derniere = useRef(gardee);
  const action = useRef(garder);
  action.current = garder;
  // La valeur gardée a changé sans nous (« Précédent », menu, filtres effacés) : la saisie la suit.
  useEffect(() => {
    if (gardee !== derniere.current) { derniere.current = gardee; setSaisie(gardee); }
  }, [gardee]);
  useEffect(() => {
    const texte = saisie.trim();
    if (texte === derniere.current) return undefined;
    const minuterie = window.setTimeout(() => { derniere.current = texte; action.current(texte); }, delai);
    return () => window.clearTimeout(minuterie);
  }, [delai, saisie]);
  return [saisie, setSaisie];
}
