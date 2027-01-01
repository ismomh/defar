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

/** Thème de l'organisation (docs/conception-themes-organisation.md) : couleurs #RRGGBB par jeton, en clair et en sombre. */
export interface ThemeDOrganisation {
  name: string;
  /** Filet décoratif en haut de la coquille. */
  band?: string;
  light?: Record<string, string>;
  dark?: Record<string, string>;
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
  /** Absent avec le thème standard. */
  theme?: ThemeDOrganisation;
  auth: AuthPublique;
  trial: boolean;
  /** Essai mené par un studio (jamais en service) : l'origine de sa page, la seule écoutée, et l'adresse du projet. */
  studio?: { origine: string; base?: string };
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
  /** Présent quand le modèle déclare une reprise de données : la session peut en lancer au moins une. */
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
  /** Nombre de lignes au plus d'une composition ; le serveur refuse une liste plus longue (code « maxItems »). */
  maxItems?: number;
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
  /** Présent si l'utilisateur lit le journal des modifications de ses enregistrements. */
  changes?: true;
  /** Présent s'il lit aussi les suppressions et les exports de toute l'entité. */
  entityChanges?: true;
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
  /** L'analyste permet de la faire sur plusieurs enregistrements à la fois ; ce n'est pas un droit. */
  bulk?: boolean;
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

/** En-tête d'une fiche : chemins d'attributs de l'entité de l'écran (docs/conception-en-tete-de-fiche.md). */
export interface EnTeteDEcran {
  reference?: string;
  subtitle?: string[];
  values?: string[];
  marks?: string[];
}

export interface Ecran {
  module: string;
  feature: Reference;
  id: string;
  title: string;
  description?: string;
  template: ModeleDEcran;
  entity?: Reference | null;
  header?: EnTeteDEcran;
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

/** Une forme d'une icône : balise SVG, attributs, formes d'un groupe. */
export type FormeDIcone = [string, Record<string, string>, FormeDIcone[]?];
/** Dessin d'une icône (docs/icones.md) ; `mask` : ses formes découpent la couleur du texte voisin. */
export interface DessinDIcone { viewBox: string; attrs: Record<string, string>; shapes: FormeDIcone[]; mask?: boolean }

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
  /** Dessins des icônes que l'application emploie, par nom ; absent d'un serveur plus ancien. */
  icons?: Record<string, DessinDIcone>;
  /**
   * Formats dans lesquels le serveur exporte lui-même un tableau d'écran (docs/contrat-api.md, « Export d'un
   * tableau ») ; absent d'un serveur qui ne sait pas le faire : le client écrit alors son CSV dans le navigateur.
   */
  exports?: FormatDExport[];
  /**
   * Paramètres applicatifs que l'utilisateur peut modifier, dans l'ordre du modèle ; absent si le modèle
   * n'en déclare aucun (docs/contrat-api.md, « Métadonnées »). Il décide de l'entrée « Paramètres » du menu.
   */
  settings?: Reference[];
  /**
   * Remplacements (docs/contrat-api.md, « Remplacements ») : modules dont un circuit admet un remplaçant, et ceux
   * dont l'utilisateur gère les remplacements ; absent si aucun circuit n'en admet.
   */
  replacements?: { modules: { name: string; label: string }[]; managed: string[] };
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
  /** false : étape à venir que cette demande, telle qu'elle est, ferait passer (sa condition ne tient pas). */
  expected?: false;
  /** Échéance de l'étape attendue, seulement si elle déclare un délai. */
  dueAt?: string;
  /** Échéance dépassée ; servi avec dueAt. */
  late?: boolean;
  /** Qui a décidé ; onBehalfOf : la personne remplacée, si la décision est prise en remplacement. */
  by?: Acteur;
  onBehalfOf?: Acteur;
  at?: string;
  since?: string;
  /** Personnes attendues ; replacedBy : qui peut décider à leur place aujourd'hui. */
  approvers?: (Acteur & { replacedBy?: Acteur[] })[];
}

export interface Approbation {
  transition: string;
  transitionLabel: string;
  circuit: string;
  label: string;
  since: string;
  steps: EtapeDApprobation[];
  canDecide: boolean;
  /** Circuit ouvert par une reprise de données : l'auteur d'origine déclaré par le fichier, écarté des approbateurs. */
  declaredAuthor?: Acteur | null;
  /** « import » pour un circuit ouvert par une reprise de données. */
  source?: string;
}

/**
 * Entrée de l'historique d'un enregistrement (GET …/{id}/_history ; docs/contrat-api.md, « Historique ») :
 * un acte du cycle de vie, avec la personne et les libellés figés au moment de l'acte.
 */
export interface EntreeDHistorique {
  kind: 'created' | 'transition' | 'step' | 'closed' | 'migrated';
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
  /** Entrée de création par une reprise de données (source import) : la reprise, son libellé et le lot. */
  import?: string;
  importLabel?: string;
  /** Rôles au titre desquels la personne a agi ; absent pour le système, une désignation par règle, ou une entrée antérieure. */
  roles?: { name: string; label: string }[];
  at: string;
  by: Acteur;
  /** Personne remplacée par « by » (entrées step et transition d'une décision prise en remplacement). */
  onBehalfOf?: Acteur;
  source: string;
}

export type SorteDeModification = 'created' | 'updated' | 'deleted' | 'exported';

/** Valeur changée ; concealed : on sait qu'elle a changé, sans la garder. Une suppression ne porte que before. */
export interface ValeurModifiee {
  name: string;
  label: string;
  before?: unknown;
  after?: unknown;
  concealed?: true;
}

/** Entrée du journal des modifications (docs/contrat-api.md, « Journal des modifications »), libellés figés. */
export interface EntreeDeModification {
  kind: SorteDeModification;
  entity: Reference;
  /** Absent d'un export. */
  record?: { id: string; key: unknown; label: string | null };
  /** Enregistrement qui contient celui-ci (ligne d'une composition). */
  parent?: { entity: Reference; id: string; label: string | null };
  values?: ValeurModifiee[];
  transition?: string;
  transitionLabel?: string;
  import?: string;
  importLabel?: string;
  subscription?: string;
  // export
  screen?: Reference;
  screenLabel?: string;
  format?: string;
  lines?: number;
  filters?: { name: string; label: string }[];
  search?: boolean;
  roles?: { name: string; label: string }[];
  at: string;
  by: Acteur;
  onBehalfOf?: Acteur;
  source: string;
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
  /** Dernière reprise de données qui a écrit l'enregistrement (fiche d'une entité visée par une reprise). */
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

export type FormatDExport = 'xlsx' | 'csv';

/** Export d'un tableau d'écran : les critères de l'utilisateur seuls, le serveur applique la règle et le tri du tableau. */
export interface ParametresDExport {
  format: FormatDExport;
  /** Identifiant du tableau, quand le bouton en désigne un. */
  table?: string;
  filter?: unknown;
  q?: string;
  sort?: string[];
}

/** Fichier rendu par le serveur, avec le nom qu'il lui donne. */
export interface FichierRecu {
  contenu: Blob;
  nom: string | null;
}

/** Paramètres d'un agrégat (docs/contrat-api.md, « Agrégat »). */
export interface ParametresDAgregat {
  /** « steps » : une rangée comptée par étape décidée des circuits, au lieu d'une par enregistrement. */
  source?: string;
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
  /** Unité d'une durée (délais par étape) : la valeur reste un nombre d'heures. */
  unit?: 'hours';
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

// ---------------------------------------------------------------- workflow, notifications

export interface Tache {
  id: string;
  entity: Reference;
  record: Lien;
  transition: string;
  transitionLabel: string;
  reject: string | null;
  step: string;
  /** Personne remplacée ; absent si l'utilisateur est attendu en son nom. */
  onBehalfOf?: Acteur;
  since: string;
  /** Échéance, seulement si l'étape déclare un délai. */
  dueAt?: string;
  late: boolean;
  screen?: Reference | null;
  /** Structure de l'enregistrement : absente si l'entité n'est pas cloisonnée ou si la personne ne la lit pas, null s'il n'en a pas. */
  structure?: Lien | null;
}

/** Remplacement d'un approbateur absent, du jour from au jour to compris (docs/contrat-api.md, « Remplacements »). */
export interface Remplacement {
  id: string;
  absent: Acteur;
  replacement: Acteur;
  from: string;
  to: string;
  /** Modules visés ; null pour tous. */
  modules: string[] | null;
  status: 'upcoming' | 'active' | 'ended' | 'stopped';
  /** Le remplaçant est lui-même remplacé sur une partie de la période. */
  replacementAbsent: boolean;
  createdBy: Acteur;
  createdAt: string;
  stoppedBy?: Acteur;
  stoppedAt?: string;
  canStop: boolean;
}

/** Corps d'une déclaration ; absent : réservé à qui gère les remplacements. */
export interface NouveauRemplacement {
  absent?: string;
  replacement: string;
  from: string;
  to: string;
  modules?: string[];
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
  /** Réponses 5xx : référence de la requête dans les journaux du serveur. */
  requestId?: string;
  /** Propriétés propres à un refus (lot d'un 422 import-rejected…). */
  [propriete: string]: unknown;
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

// ---------------------------------------------------------------- reprise de données

/** Fenêtre de la reprise, fixée par l'exploitant (DEFAR_REPRISE_DE_DONNEES_JUSQUA et son motif). */
export interface FenetreDeReprise {
  open: boolean;
  until: string | null;
  reason: string | null;
}

/** Colonne attendue dans le fichier d'une reprise, avec sa conversion déclarée. */
export interface ColonneDeReprise {
  header: string;
  member: string;
  label: string;
  type: string;
  required: boolean;
  dateFormat?: string;
  decimal?: string;
  thousands?: string;
  true?: string[];
  false?: string[];
  values?: Record<string, string>;
  split?: string;
}

export type ExemptionDeReprise =
  | { kind: 'notInPast'; member: string; label: string }
  | { kind: 'rule'; rule: string; label: string };

export interface ComptesDeLot {
  created: number;
  updated: number;
  unchanged: number;
  rejected: number;
  warnings: number;
}

/** Reprise que la session peut lancer (GET /api/imports). */
export interface Reprise {
  /** « module:nom ». */
  id: string;
  label: string;
  description?: string;
  entity: Reference;
  source: { format: string; encoding?: string; separator?: string; sheet?: string };
  columns: ColonneDeReprise[];
  exemptions: ExemptionDeReprise[];
  after: string[];
  lastApplied: { at: string; run: string; counts: ComptesDeLot } | null;
}

export interface ListeDesReprises {
  window: FenetreDeReprise;
  items: Reprise[];
}

export type IssueDeLigne = 'created' | 'updated' | 'unchanged' | 'rejected';

/** Remarque sur une ligne : jamais de valeur de cellule. */
export interface RemarqueDeLigne {
  column?: string;
  path: string;
  code: string;
  message: string;
}

export interface LigneDeLot {
  line: number;
  outcome: IssueDeLigne;
  record?: string;
  errors?: RemarqueDeLigne[];
  warnings?: RemarqueDeLigne[];
  closedCorrection?: boolean;
}

export type StatutDeLot = 'checked' | 'applied' | 'rejected';

/** Lot d'une reprise : un fichier contrôlé, appliqué ou refusé à l'application. */
export interface LotDeReprise {
  id: string;
  import: string;
  label: string;
  entity: Reference;
  status: StatutDeLot;
  by: Acteur;
  checkedAt: string;
  appliedAt: string | null;
  rejectedAt?: string | null;
  windowUntil: string | null;
  file: { sha256: string; size: number; lines: number };
  plan: { sha256: string };
  counts: ComptesDeLot;
  columns?: Record<string, { errors: number; warnings: number }>;
  ignoredColumns?: string[];
  exemptions?: ExemptionDeReprise[];
  items?: LigneDeLot[];
  page?: number;
  size?: number;
  total?: number;
}

/** Marque _import d'une fiche. */
export interface MarqueDeReprise {
  import: string;
  label: string;
  run: string;
  outcome: 'created' | 'updated' | 'corrected';
  at: string;
  by: Acteur;
}
