// Formes échangées avec l'API du studio (src/studio/serveur.js), au grain où ce client les lit.

/** Élément du modèle, désigné par sa sorte et ses noms (src/studio/adresses.js). */
export interface Element {
  sorte: string;
  module?: string;
  nom?: string;
  fonctionnalite?: string;
  entite?: string;
  cycle?: string;
  vue?: string;
  [autre: string]: string | undefined;
}

export interface Anomalie {
  gravite: 'erreur' | 'avertissement';
  code?: string;
  fichier?: string;
  chemin?: string;
  message: string;
  /** Message du validateur, quand la phrase montrée en diffère (src/studio/en-mots.js). */
  technique?: string;
  lieu?: string;
  element?: Element | null;
  /** Correction sûre (src/studio/corrections.js) : des opérations typées, à montrer avant de les faire. */
  correction?: { phrase: string; element: Element; operations: Operation[] };
  explication?: string;
}

export interface Brouillon { id: string; nom: string; etapes?: number; [autre: string]: any }

export interface Projet {
  cible: 'projet' | 'brouillon';
  brouillon: Brouillon | null;
  app: { nom: string; label: string; version: string };
  empreinte: string;
  validation: { valide: boolean; erreurs: number; avertissements: number };
  vues: Record<string, boolean>;
  besoin: { aConfirmer?: number; [autre: string]: any } | null;
  bon?: any;
  [autre: string]: any;
}

export interface Repere { nom: string; label: string; [autre: string]: any }
export interface ModuleIndex extends Repere {
  entites?: Repere[];
  enumerations?: any[];
  roles?: Repere[];
  fonctionnalites?: (Repere & { ecrans?: Repere[]; cycles?: Repere[]; automatismes?: Repere[]; reactions?: Repere[]; regles?: Repere[] })[];
  parametres?: Repere[];
  documents?: Repere[];
  reprises?: Repere[];
}
export interface Index {
  empreinte: string;
  modules: ModuleIndex[];
  rolesApplicatifs: Repere[];
  entitesCatalogue?: any[];
  [autre: string]: any;
}

/** Fiche d'un élément : sa forme dépend de sa sorte (src/studio/fiches.js) ; `empreinteElement` garde les saisies. */
export interface Fiche { sorte: string; label?: string; empreinte?: string; empreinteElement?: string; utilisePar?: any[]; [autre: string]: any }

export type Operation = { op: string; [champ: string]: unknown };

export interface Personne { id: string; nom: string; identifiant?: string; administrateur?: boolean; motDePasse?: boolean; organisation?: boolean }
export interface Main extends Personne { depuis: string; derniere: string }
export interface ProjetWeb {
  id: string;
  libelle: string;
  moi: Personne;
  droit: 'lecteur' | 'analyste' | 'responsable' | string;
  main: Main | null;
  archive?: boolean;
  retire?: boolean;
  assistant?: boolean;
  /** Agent extérieur de cette personne sur ce projet (« Agents connectés »). */
  agent?: 'connecte' | 'possible' | null;
  version?: { date: string; phrase: string; par: Personne; numero?: number } | null;
  demande?: { phrase: string; par: Personne } | null;
  [autre: string]: any;
}
