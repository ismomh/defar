// Types du contrat d'API (docs/contrat-api.md) : ce que le client reçoit et envoie.

/** Référence qualifiée d'un élément du modèle : « module:Nom ». */
export type Reference = string;

// ---------------------------------------------------------------- métadonnées

export interface Locale {
  language?: string;
  timezone?: string;
  currency?: string;
}

/** Jetons du thème (docs/contrat-api.md, « Métadonnées ») : le logo et la police sont servis par
 *  le serveur sous la forme de chemins /api/meta/assets/<empreinte>, jamais d'une URL d'un autre site. */
export interface SystemeDeDesign {
  theme?: string;
  primaryColor?: string;
  secondaryColor?: string;
  logo?: string;
  font?: string;
}

export type AuthPublique =
  | { mode: 'essai' }
  | { mode: 'oidc'; issuer: string | null; clientId: string | null; scope?: string };

export interface MetaPublique {
  name: string;
  label?: string;
  version?: string;
  locale?: Locale;
  designSystem?: SystemeDeDesign;
  auth: AuthPublique;
  trial: boolean;
}

export interface Lien {
  id: string;
  _display: string;
  [chemin: string]: unknown;
}

export interface MetaSession {
  id: string;
  login: string;
  label: string;
  description?: string;
  roles: string[];
  moduleRoles: string[];
  userEntity: Reference | null;
  record: Lien | null;
  /** Au moins une reprise de données est permise à l'utilisateur (docs/contrat-api.md, « Reprise de données ») : entrée de menu. */
  imports?: boolean;
}

export type TypeAttribut =
  | 'text' | 'integer' | 'decimal' | 'amount'
  | 'date' | 'datetime' | 'time' | 'boolean'
  | 'email' | 'phone' | 'url' | 'file' | 'image'
  | 'enum';

export type Cardinalite = 'manyToOne' | 'oneToMany' | 'manyToMany' | 'oneToOne';

/** Attribut ou relation d'une entité, tel que le sert /api/meta/app. */
export interface Membre {
  kind: 'attribute' | 'relation';
  name: string;
  label: string;
  description?: string;
  help?: string;
  required?: boolean;
  readOnly?: boolean;
  unique?: boolean;
  default?: unknown;
  /** Ce que l'utilisateur peut faire de l'attribut, tous enregistrements confondus. */
  access: 'read' | 'write';
  // attribut
  type?: TypeAttribut;
  computed?: boolean;
  state?: boolean;
  enum?: Reference;
  multiline?: boolean;
  maxLength?: number;
  pattern?: string;
  min?: number | string;
  max?: number | string;
  precision?: number;
  scale?: number;
  currency?: string;
  notInPast?: boolean;
  accept?: string[];
  maxSize?: string;
  /** Spécimen de signature : l'image n'est lue que par le rendu d'un document ; servie sans identifiant. */
  renderOnly?: { holder: string };
  // relation
  relation?: Cardinalite;
  target?: Reference;
  /** Vrai pour un attribut de type « reference » (liste de référence). */
  reference?: boolean;
  composition?: boolean;
  inverse?: string;
}

export interface Entite {
  module: string;
  name: string;
  label: { singular: string; plural: string };
  description?: string;
  display?: string | null;
  key?: string | null;
  referenceList?: boolean;
  behaviors?: { audit?: boolean; softDelete?: boolean; optimisticLock?: boolean; history?: boolean };
  access: 'read' | 'write';
  create: boolean;
  update: boolean;
  delete: boolean;
  members: Record<string, Membre>;
  workflows?: string[];
  /** Documents de l'entité (documents.json ; capacité documents) : nom court et libellé, menu « Documents ». */
  documents?: { name: string; label: string }[];
}

export interface Enumeration {
  label?: string;
  description?: string;
  values: { code: string; label: string }[];
}

export interface TransitionDeWorkflow {
  id: string;
  label: string;
  from: string[];
  to: string;
  requires?: string[];
  approval?: string;
  reject?: boolean;
}

export interface Workflow {
  id: string;
  label?: string;
  entity: Reference;
  stateField: string;
  initial: string;
  final: string[];
  editableStates: string[];
  transitions: TransitionDeWorkflow[];
}

/** Nœud d'écran au format JSON de wf : chaîne (HTML) ou objet à une seule clé, le nom du composant. */
export type NoeudBrut = string | { [composant: string]: CorpsBrut };
export type CellulesBrutes = (string | number)[];
export type ContenuBrut = string | NoeudBrut | (NoeudBrut | CellulesBrutes)[];
export type CorpsBrut = null | boolean | string | (NoeudBrut | CellulesBrutes)[] | AttributsBruts;
export interface AttributsBruts {
  content?: ContenuBrut;
  slots?: Record<string, ContenuBrut>;
  [attribut: string]: unknown;
}

export type ModeleDEcran = 'list' | 'form' | 'masterDetail' | 'dashboard' | 'wizard' | 'calendar';

export interface Ecran {
  module: string;
  feature: Reference;
  id: string;
  title: string;
  description?: string;
  template: ModeleDEcran;
  entity?: Reference | null;
  content: ContenuBrut;
}

export interface EntreeDeMenu {
  id: string;
  label: string;
  icon?: string | null;
  category?: string;
  screen: Reference;
  feature: Reference;
}

export interface GroupeDeMenu {
  group: string;
  icon?: string;
  items: EntreeDeMenu[];
}

export interface MetaApplication {
  format: string;
  app: { name: string; label?: string; version?: string; locale?: Locale; designSystem?: SystemeDeDesign };
  modules: Record<string, { label: string }>;
  menu: GroupeDeMenu[];
  features: Record<Reference, { label: string; description?: string; screens: Reference[] }>;
  screens: Record<Reference, Ecran>;
  entities: Record<Reference, Entite>;
  enums: Record<Reference, Enumeration>;
  workflows: Workflow[];
  /**
   * Paramètres applicatifs que l'utilisateur peut modifier, dans l'ordre du modèle ; absent si le modèle
   * n'en déclare aucun (docs/contrat-api.md, « Métadonnées »). Il décide de l'entrée « Paramètres » du menu.
   */
  settings?: Reference[];
}

// ---------------------------------------------------------------- données

export interface Acteur {
  login: string | null;
  label: string;
}

export type StatutDEtape = 'waiting' | 'pending' | 'approved' | 'skipped' | 'rejected' | 'cancelled';

export interface EtapeDApprobation {
  label: string;
  status: StatutDEtape;
  by?: Acteur;
  at?: string;
  since?: string;
  approvers?: Acteur[];
}

export interface Approbation {
  transition: string;
  transitionLabel: string;
  circuit: string;
  label: string;
  since: string;
  steps: EtapeDApprobation[];
  canDecide: boolean;
}

/**
 * Entrée de l'historique d'un enregistrement (GET …/{id}/_history ; docs/contrat-api.md, « Historique ») :
 * un acte du cycle de vie, avec la personne et les libellés figés au moment de l'acte.
 */
export interface EntreeDHistorique {
  kind: 'created' | 'transition' | 'step' | 'closed';
  transition?: string;
  transitionLabel?: string;
  from?: string;
  fromLabel?: string;
  to?: string;
  toLabel?: string;
  circuit?: string;
  circuitLabel?: string;
  run?: string;
  step?: string;
  rank?: number;
  stepLabel?: string;
  openedAt?: string | null;
  outcome?: 'approved' | 'rejected' | 'skipped' | 'cancelled';
  closedBy?: string;
  values?: Valeurs;
  at: string;
  by: Acteur;
  source: string;
  /** Création par une reprise de données (source import) : la reprise qualifiée et son libellé figé. */
  import?: Reference;
  importLabel?: string;
}

/**
 * Motif pour lequel une transition n'est pas permise maintenant (_allowed.unavailable) :
 * état incompatible, approbation en cours par d'autres, droit manquant, ou garde fausse (condition).
 */
export interface MotifIndisponible {
  code: 'state' | 'approval' | 'forbidden' | 'condition';
  message: string;
  rule?: string;
}

export interface Permis {
  update: boolean;
  delete: boolean;
  transitions: string[];
  /** Pour chaque transition du workflow non permise, son motif. */
  unavailable?: Record<string, MotifIndisponible>;
  /** Documents que l'utilisateur peut obtenir à la demande sur cet enregistrement (entité qui a des documents). */
  documents?: string[];
}

/** Permissions d'un enregistrement neuf, à l'état initial (`_allowed` de GET …/defaults). */
export interface PermissionsDeCreation {
  create: boolean;
  transitions: string[];
  unavailable?: Record<string, MotifIndisponible>;
}

export interface Fichier {
  id: string;
  name: string;
  size: number;
  contentType: string;
}

/** Spécimen de signature tel que le sert l'API : son nom, sa taille et son type, jamais son identifiant. */
export type FichierRenduSeul = Omit<Fichier, 'id'>;

/** Enregistrement tel que le sert l'API : attributs du modèle et propriétés techniques (_…). */
export interface Enregistrement {
  id: string;
  _display?: string;
  _version?: number;
  _audit?: { createdBy: Acteur; createdAt: string; updatedBy: Acteur; updatedAt: string };
  _allowed?: Permis;
  _approval?: Approbation | null;
  /** Dernier lot de reprise de données qui a écrit l'enregistrement (lu avec l'enregistrement, jamais dans les listes). */
  _import?: MarqueDeReprise | null;
  [membre: string]: unknown;
}

/** Valeurs d'un enregistrement en cours de saisie (sans propriété technique obligatoire). */
export type Valeurs = Record<string, unknown>;

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export interface ParametresDeListe {
  page?: number;
  size?: number;
  /** Chemins d'attributs, « - » devant pour décroissant. */
  sort?: string[];
  q?: string;
  /** Expression JSON Logic (sous-ensemble traduisible en requête). */
  filter?: unknown;
  fields?: string[];
  /** Référence de l'écran dont on reprend le tableau (filtre, tri par défaut, recherche). */
  screen?: Reference;
}

/** Paramètres d'un agrégat (docs/contrat-api.md, « Agrégat »). */
export interface ParametresDAgregat {
  /** Regroupements : chemin, ou day:, month:, year: devant une date (0 à 2). */
  group?: string[];
  /** Mesures : count, ou countDistinct:, sum:, avg:, min:, max: devant un chemin (1 à 8). */
  measure: string[];
  /** Colonnes de group ou de measure, « - » devant pour décroissant. */
  sort?: string[];
  limit?: number;
  /** Expression JSON Logic (sous-ensemble traduisible en requête). */
  filter?: unknown;
}

/** Colonne d'un agrégat, décrite par le serveur. */
export interface ColonneDAgregat {
  key: string;
  kind: 'group' | 'measure';
  function?: 'count' | 'countDistinct' | 'sum' | 'avg' | 'min' | 'max';
  granularity?: 'day' | 'month' | 'year';
  path?: string;
  label: string;
  /** Type de la valeur : integer, decimal, amount, text, enum, date, relation… */
  type: string;
  target?: Reference;
  enum?: Reference;
  currency?: string;
  scale?: number;
}

/** Agrégat : une rangée par groupe, indexée par la clé des colonnes ; total avant limit. */
export interface Agregat {
  entity: Reference;
  columns: ColonneDAgregat[];
  rows: Record<string, unknown>[];
  total: number;
  truncated: boolean;
}

// ---------------------------------------------------------------- paramètres applicatifs

export type TypeDeParametre = 'integer' | 'decimal' | 'amount' | 'boolean' | 'date' | 'enum';

/** Paramètre applicatif (docs/contrat-api.md, « Paramètres applicatifs ») : définition et valeur courante. */
export interface Parametre {
  /** Référence qualifiée « module:nom ». */
  id: Reference;
  module: string;
  name: string;
  label: string;
  description?: string;
  type: TypeDeParametre;
  default: unknown;
  min?: number | string;
  max?: number | string;
  /** Énumération qualifiée (type enum). */
  enum?: Reference;
  unit?: string;
  value: unknown;
  isDefault: boolean;
  /** Un rôle de l'utilisateur a le droit write. */
  editable: boolean;
  _version: number;
}

/** Entrée du journal d'un paramètre, la plus récente d'abord. */
export interface ChangementDeParametre {
  at: string;
  by: Acteur;
  before: unknown;
  after: unknown;
  /** Retour au défaut. */
  reset: boolean;
}

// ---------------------------------------------------------------- reprise de données

/** Marque d'un enregistrement écrit par une reprise (_import). */
export interface MarqueDeReprise {
  import: Reference;
  label: string;
  run: string;
  outcome: 'created' | 'updated';
  at: string;
  by: Acteur;
}

/** Reprise que l'utilisateur peut lancer (GET /api/imports). */
export interface Reprise {
  /** Référence qualifiée « module:nom ». */
  id: Reference;
  label: string;
  description?: string;
  entity: Reference;
  source: { format: 'csv' | 'xlsx'; [option: string]: unknown };
}

export interface FenetreDeReprise {
  open: boolean;
  /** Instant de fermeture fixé par l'exploitant ; null à l'essai. */
  until: string | null;
}

export type IssueDeLigne = 'created' | 'updated' | 'unchanged' | 'rejected';

/** Erreur (ou avertissement, warning) d'une ligne du fichier. */
export interface ErreurDeLigne {
  column?: string;
  path: string;
  code: string;
  message: string;
  warning?: boolean;
}

/** Ligne du compte rendu : la ligne du fichier, et la feuille des lignes de composition (sheet). */
export interface LigneDeLot {
  line: number;
  sheet?: string;
  outcome: IssueDeLigne;
  record?: string;
  errors: ErreurDeLigne[];
}

export interface ComptesDuLot {
  created: number;
  updated: number;
  unchanged: number;
  rejected: number;
  warnings: number;
}

/** Lot de reprise : contrôle à blanc (checked), appliqué (applied) ou refusé à l'application (rejected). */
export interface LotDeReprise {
  id: string;
  import: Reference;
  label: string;
  status: 'checked' | 'applied' | 'rejected';
  by: Acteur;
  checkedAt: string;
  appliedAt: string | null;
  windowUntil: string | null;
  file: { sha256: string; size: number; lines: number };
  counts: ComptesDuLot;
  ignoredColumns: string[];
}

/** Lot et une page de son compte rendu. */
export interface CompteRenduDeLot extends LotDeReprise, Page<LigneDeLot> {}

/** Filtre du compte rendu (?outcome). */
export type FiltreDuCompteRendu = 'rejected' | 'warnings' | 'created' | 'updated' | 'unchanged' | 'all';

// ---------------------------------------------------------------- workflow, notifications

export interface Tache {
  id: string;
  entity: Reference;
  record: Lien;
  transition: string;
  transitionLabel: string;
  reject: string | null;
  step: string;
  since: string;
  late: boolean;
  screen?: Reference | null;
}

export interface Notification {
  id: string;
  template: string;
  label: string;
  channels: string[];
  subject: string;
  body: string;
  entity: Reference | null;
  record: string | null;
  screen: Reference | null;
  at: string;
  read: boolean;
}

// ---------------------------------------------------------------- erreurs

export interface ErreurDeChamp {
  path: string;
  code: string;
  message: string;
  rule?: string;
  /** Validation d'une étape d'assistant : l'étape où l'erreur se juge (null : à la dernière). */
  step?: number | null;
}

export interface ProblemeJson {
  type?: string;
  title?: string;
  status?: number;
  code?: string;
  detail?: string;
  errors?: ErreurDeChamp[];
  /** Application refusée (422 import-rejected) : le compte rendu du lot rejugé. */
  run?: CompteRenduDeLot;
}

// ---------------------------------------------------------------- mode essai

export interface Persona {
  label: string;
  login: string;
  roles: string[];
}

export interface PartieNonImplementee {
  element: string;
  usage: string;
  description: string | null;
  called: boolean;
}
