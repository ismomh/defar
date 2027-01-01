// Ce que partagent la liste, la fiche, le panneau et le schéma des objets : lectures et fenêtres ouvertes.
import { useQuery } from '@tanstack/react-query';
import { appeler } from '../../api/client';
import type { Element, Fiche } from '../../api/types';
import type { Action } from '../../atelier/base';
import { creerMagasin } from '../../magasin';

export interface AttributSchema { nom: string; label: string; type: string; obligatoire?: boolean; affichage?: boolean }
export interface ObjetSchema { id: string; module: string; nom: string; label: string; pluriel: string; liste?: boolean; voisin?: boolean; moduleLabel?: string; attributs: AttributSchema[] }
export interface LienObjets { id: string; source: string; cible: string; module: string; entite: string; nom: string; label: string; sorte: string; composition?: boolean; obligatoire?: boolean }
export interface ModuleVise { module: string; label: string; catalogue?: boolean; version?: string | null; aDeclarer?: boolean; objets: { nom: string; label: string; pluriel: string; aExposer?: boolean; /** Rôles du module qui le voient. */ lecteurs?: string[] }[] }
export interface SchemaObjets { empreinte: string; noeuds: ObjetSchema[]; liens: LienObjets[]; modules: ModuleVise[] }

export const useSchemaObjets = (module: string | null) => useQuery({ queryKey: ['schema', 'objets', module], queryFn: () => appeler<SchemaObjets>('GET', `/api/modele/schema?vue=objets&module=${encodeURIComponent(module!)}`), enabled: Boolean(module) });

/** Fenêtre ouverte par-dessus la page : créer un objet, relier deux objets, régler plusieurs attributs, renommer. */
export type FenetreObjets =
  | { sorte: 'objet'; module: string; carte?: string | true }
  | { sorte: 'relation'; source: Element; cible?: string; carte?: string | true }
  // Posés dans le dessin, près du bloc ou du trait nommé par `carte`, ou là où l'on a cliqué (Gestes.tsx).
  | { sorte: 'lie'; source: Element; carte: string | true }
  | { sorte: 'nommer'; element: Element; carte: string | true }
  | { sorte: 'plusieurs'; element: Element }
  | { sorte: 'renommer'; element: Element; genre: 'entite' | 'membre'; libelle: string };
export const fenetre = creerMagasin<FenetreObjets | null>(null);
export const fermerFenetre = () => fenetre.poser(null);

export const elementObjet = (f: Fiche | { module: string; nom: string }): Element => ({ sorte: 'entite', module: f.module, nom: f.nom });
/** Noms déjà pris par les attributs et relations d'un objet. */
export const nomsPris = (f?: Fiche) => [...Object.keys(f?.definition?.attributes ?? {}), ...Object.keys(f?.definition?.relations ?? {})];

/** Les deux autres façons de créer un objet : partir d'un tableau, ou d'un formulaire PDF. */
export const creerDepuis = (module: string): Action[] => [
  { libelle: 'Créer un objet depuis un tableau', icone: 'liste', href: `#/modele/objets/${encodeURIComponent(module)}?depuis=tableau` },
  { libelle: 'Créer un objet depuis un formulaire PDF', icone: 'documents', href: `#/modele/objets/${encodeURIComponent(module)}?depuis=formulaire` },
];
