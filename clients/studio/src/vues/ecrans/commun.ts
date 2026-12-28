// Ce que partagent la liste, la fiche, le panneau et le schéma des écrans : lectures, composant choisi, fenêtres.
import { useQuery } from '@tanstack/react-query';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { appeler } from '../../api/client';
import type { Element, Fiche } from '../../api/types';
import { creerMagasin } from '../../magasin';
import type { ReglagesEcran } from '../../metier/reglages-ecran';

export interface GesteEcran { pointeur: string; type: string; label: string; vers?: string }
export interface EcranSchema { id: string; module: string; fonctionnalite: string; nom: string; label: string; fonctionnaliteLabel: string; modele: string | null; entite: string | null; menu: string[]; suivi?: boolean; isole?: boolean; gestes: GesteEcran[] }
export interface LienEcrans { id: string; source: string; cible: string; label: string; type: string; pointeur: string }
export interface SchemaEcrans { empreinte: string; noeuds: EcranSchema[]; liens: LienEcrans[] }
export const useSchemaEcrans = (module: string | null) => useQuery({ queryKey: ['schema', 'ecrans', module], queryFn: () => appeler<SchemaEcrans>('GET', `/api/modele/schema?vue=ecrans&module=${encodeURIComponent(module!)}`), enabled: Boolean(module) });
export const elementDuSchema = (n: EcranSchema): Element => ({ sorte: 'ecran', module: n.module, fonctionnalite: n.fonctionnalite, nom: n.nom });
/** Comment on arrive sur un écran sans passer par un autre. */
export const entreesDe = (n: EcranSchema): string[] => [...n.menu.map((g) => `Au menu, dans « ${g} »`), ...(n.suivi ? ['Ouvert par « Mes tâches » et les messages'] : [])];

export interface PersonneApercu { id: string; label: string; roles?: string[]; visibles: number; structure?: { libelle: string } | null; [autre: string]: any }
export interface EcranApercu { fichier?: string; dossiers?: { page: string; label: string }[]; rendu?: string; titre: string; conditions?: any[]; masques?: any; historique?: { entite: string; label: string; creation?: boolean }; [autre: string]: any }
export interface Apercu { /** Absentes quand le jeu d'essai ne se charge pas. */ personas?: PersonneApercu[]; persona: string | null; ecrans?: EcranApercu[]; nonMontres?: any[]; personne?: any; horloge?: string | null; avertissements?: string[]; indisponible?: string; sansDonnees?: { rendu?: string; conditions?: any[] } }
/** Écran rendu avec le jeu d'essai, pour une personne ; l'aperçu précédent reste affiché pendant la lecture. */
export const useApercu = (e: Element, persona: string | null, page: string | null = null) => useQuery({
  queryKey: ['apercu', adresseDe(e), persona, page],
  queryFn: () => appeler<Apercu>('GET', `/api/modele/apercu?${new URLSearchParams({ module: e.module!, fonctionnalite: e.fonctionnalite!, ecran: e.nom!, ...(persona ? { persona } : {}), ...(page ? { page } : {}) })}`),
  placeholderData: (avant) => avant,
});
/** De quoi régler les composants d'un écran : les objets du module, et ce qui lui manque. */
export const useReglagesEcran = (e: Element) => useQuery({
  queryKey: ['reglages-ecran', adresseDe(e)],
  queryFn: () => appeler<ReglagesEcran>('GET', `/api/ecrans/reglages?${new URLSearchParams({ module: e.module!, fonctionnalite: e.fonctionnalite!, ecran: e.nom! })}`),
  placeholderData: (avant) => avant,
});
export const libellePersonne = (p: PersonneApercu) => (p.structure !== undefined ? `${p.label} · ${p.structure ? p.structure.libelle : 'sans rattachement'}` : p.label);

/** Composant choisi, dans le plan ou dans le rendu : un pointeur, pour l'écran ouvert. */
export const choisi = creerMagasin<{ ecran: string; pointeur: string } | null>(null);
export const choisir = (f: Fiche | Element, pointeur: string | null) => choisi.poser(pointeur === null ? null : { ecran: `${f.module}:${f.nom}`, pointeur });

/** Fenêtre ouverte par-dessus la page. `ajout` : ajouter au plan ; `relier` : un bouton de `source` ouvre `cible`. */
export type FenetreEcrans =
  | { sorte: 'ajout'; ecran: Element }
  | { sorte: 'creer'; module?: string; objet?: string }
  | { sorte: 'relier'; source: Element; cible?: string }
  | { sorte: 'dupliquer'; ecran: Element }
  | { sorte: 'maquettes' };
export const fenetre = creerMagasin<FenetreEcrans | null>(null);
export const fermerFenetre = () => fenetre.poser(null);

export const adresseCreation = (module: string, fonctionnalite: string) => `#/modele/ecrans?nouveau=${encodeURIComponent(module)}/${encodeURIComponent(fonctionnalite)}`;

/** L'écran sur lequel on compose, et le même vu par deux personnes : deux présentations de l'adresse d'un écran. */
const presente = (vue: string) => (e: Element, persona?: string | null, avec?: string | null) => `${adresseDe(e)}?${new URLSearchParams({ vue, ...(persona ? { persona } : {}), ...(avec ? { avec } : {}) })}`;
export const adresseAtelier = presente('atelier');
export const adresseComparaison = presente('comparer');

/** Le nom sans la fonction qui le suit, pour une phrase : « Awa Diop, agent du service » se dit « Awa Diop ». */
export const nomCourt = (label = '') => label.split(',')[0]!.trim();
