// Ce qu'un composant d'écran sait de l'écran qui le contient.
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import type { Ecran, ParametresDExport, Reference } from '../api/types';
import type { Formulaire } from '../ecrans/formulaire';
import type { Composant, Noeud } from './noeuds';

/** Tableau affiché que le bouton « export » de l'écran peut exporter : liste ou synthèse. */
export interface TableauExportable {
  /** Critères choisis par l'utilisateur, sans la règle ni le tri du modèle : le serveur les applique lui-même. */
  criteres: Pick<ParametresDExport, 'filter' | 'q' | 'sort'>;
  /** CSV écrit par le navigateur, pour un serveur qui n'exporte pas ; une synthèse n'en a pas. */
  enCsv?(): Promise<void>;
}

/** Inscrit un tableau auprès de l'écran tant qu'il est affiché (null : il ne s'exporte pas). */
export function useExportable(composant: Composant, exportable: TableauExportable | null): void {
  const { exportables } = useEcran();
  useEffect(() => {
    if (!exportable) return undefined;
    exportables.set(composant, exportable);
    return () => { if (exportables.get(composant) === exportable) exportables.delete(composant); };
  }, [composant, exportable, exportables]);
}

export interface FicheEnPanneau {
  ecran: Reference;
  id: string;
  /** Ferme le panneau. */
  fermer(): void;
  /** Vue partagée : une action vient d'aboutir ; si la ligne a quitté la liste, la suivante s'ouvre. Faux : la liste ne la connaît pas. */
  traitee?: () => boolean;
}

export interface PartageDeColonnes {
  colonnes: Noeud;
  /** Rang de la colonne qui porte la fiche. */
  fiche: 0 | 1;
  complements: ReactNode;
}

export interface ContexteDEcran {
  ref: Reference;
  ecran: Ecran;
  /** Entité à laquelle se rapportent les bind de l'écran. */
  entite: Reference | null;
  contenu: Noeud[];
  /** Enregistrement affiché ou en cours de création ; null sur un écran sans enregistrement. */
  formulaire: Formulaire | null;
  /** Résultat des règles when, par règle ; null tant que le serveur n'a pas répondu. */
  conditions: Record<string, boolean> | null;
  /** Écran maître-détail : la ligne choisie devient l'enregistrement courant. */
  selection: { id: string | null; choisir(id: string | null): void } | null;
  /** Tableaux affichés qui s'exportent, avec leurs critères du moment. */
  exportables: Map<Composant, TableauExportable>;
  /** Nombre d'enregistrements de la liste principale, une fois lue : le titre de l'écran le montre. */
  compte: number | null;
  compter(total: number | null): void;
  /** Fiche ouverte à côté de sa liste : on la ferme au lieu de changer de page. Null en pleine page. */
  panneau: { quitter(): void; fermer(): void; traitee?: () => boolean } | null;
  /** Maître-détail : les deux colonnes à montrer en vue partagée, et ce que la plateforme ajoute en tête de la fiche. */
  partage?: PartageDeColonnes | null;
  /** Fenêtres et panneaux ouverts par un élément « opens ». */
  ouverts: ReadonlySet<string>;
  ouvrir(id: string): void;
  fermer(id: string): void;
  /** Navigue sans que la garde de saisie s'interpose (après un enregistrement, une suppression). */
  aller(adresse: string, options?: { remplacer?: boolean; etat?: unknown }): void;
  /** Dessine la fiche d'un enregistrement dans le panneau de sa liste ; absent du banc de test et hors d'une page. */
  dessinerFiche?: (fiche: FicheEnPanneau) => ReactNode;
}

export const ContexteEcran = createContext<ContexteDEcran | null>(null);

export function useEcran(): ContexteDEcran {
  const ecran = useContext(ContexteEcran);
  if (!ecran) throw new Error("ce composant se dessine à l'intérieur d'un écran");
  return ecran;
}

/** Emplacement du composant : un champ dans un titre se réduit à sa valeur, un bouton dans un tableau est discret. */
export type Emplacement = 'page' | 'titre';
export const ContexteEmplacement = createContext<Emplacement>('page');
export const useEmplacement = (): Emplacement => useContext(ContexteEmplacement);

/**
 * Assistant (modèle wizard) : étape affichée, étape où chaque membre se saisit, et vérification de la
 * dernière étape avant un bouton de fin. Absent hors d'un assistant.
 */
export interface ContexteDAssistant {
  courante: number;
  /** Étape où se saisit un membre (la première qui le lie), ou null. */
  etapeDe(membre: string): number | null;
  /** Revient à l'étape d'un membre déjà saisi, pour le modifier. */
  modifier(etape: number): void;
  /**
   * Valide la dernière étape (validate?step=N) ; en cas d'erreur, ramène à l'étape en cause et rend false.
   * Rend aussi false, sans rien demander, si une vérification est déjà en cours (double clic).
   */
  verifierLaFin(): Promise<boolean>;
  /** Une vérification d'étape est en cours : les boutons de fin sont désactivés. */
  occupe: boolean;
}
export const ContexteAssistant = createContext<ContexteDAssistant | null>(null);
export const useAssistant = (): ContexteDAssistant | null => useContext(ContexteAssistant);
