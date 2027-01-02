// Capacités activables par projet (docs/conception-capacites.md, décisions validées le 8 décembre 2026).
//
// Une capacité est ce que le projet active : une notion du noyau, décrite ici (CAPACITES_DU_NOYAU),
// ou un module du catalogue qui porte un bloc « activation » dans son module.json. À ne pas confondre
// avec une capacité d'exécution (timers/1…, CAPACITES_D_EXECUTION de primitives.js), exigence du
// modèle résolu envers la cible.
//
// - Disponible : toute capacité du noyau ; toute capacité du catalogue présente dans le dossier du
//   catalogue (projet.catalogueDisponible, lu par chargerProjet).
// - Activée : par le projet ; activations d'app.json pour le noyau (une clé absente laisse la capacité à
//   son niveau), modules.catalog pour le catalogue (déclarée ou non).
// - Utilisée : par le modèle ; releverCapacites relève les usages sur le projet chargé.
//
// Ce fichier est pur (aucun accès au disque) : le relevé ne lit que le projet chargé.
import { pointeur } from './anomalies.js';
import { releverParametres } from './parametres.js';

/**
 * Capacités du noyau hors cœur, dans l'ordre d'affichage. Mêmes champs que le bloc activation d'un module
 * du catalogue (schemas/module.schema.json, $defs/activation), plus les chemins qui détectent un usage :
 * - fichier : sorte de fichier d'un module (domaine, roles, notifications, evenements, fonctionnalite,
 *   actions, abonnements, ecran) ;
 * - motif : pointeur dont un segment « * » vaut une clé ou un indice quelconque et « ** » zéro, une ou
 *   plusieurs ;
 * - valeurs : valeurs admises au bout du motif (sinon toute valeur) ;
 * - lieu : « parent » pour citer l'objet qui porte la clé plutôt que la clé (un composant agrégé, un
 *   attribut, une API), ce qui fond en un seul usage plusieurs clés d'un même objet.
 * La liste des noms est celle de l'énumération d'activations (schemas/app.schema.json) ; un test les garde
 * d'accord. Une capacité du noyau ne devient jamais plus stricte (niveau, requires : décision 8).
 */
/** Argument d'un opérateur setting : un nom écrit en clair (« nom » ou ["nom"]). */
function estLectureDeParametre(valeur) {
  const nom = Array.isArray(valeur) && valeur.length === 1 ? valeur[0] : valeur;
  return typeof nom === 'string' && nom !== '';
}

export const CAPACITES_DU_NOYAU = {
  notifications: {
    label: 'Notifications',
    level: 'default',
    description: 'Prévenir un utilisateur par un message de l\'application (et un courriel quand la cible l\'envoie).',
    execution: [],
    exploitation: [],
    requires: [],
    usages: [
      { fichier: 'notifications', motif: '/notifications/*' },
      { fichier: 'abonnements', motif: '/subscriptions/*/reaction/notify' },
    ],
  },
  aggregates: {
    label: 'Agrégats',
    level: 'default',
    description: 'Compter, sommer et regrouper dans un tableau, un indicateur ou un graphique.',
    execution: ['stepDurations/1'],
    exploitation: [],
    requires: [],
    usages: [
      // Un composant passe en mode agrégé par measure ou group (screen.schema.json) : un graphique sans
      // mesure est un wf-chart à valeurs écrites, qu'aucun agrégat n'alimente (comme un kpi non compté).
      { fichier: 'ecran', motif: '/**/measure', lieu: 'parent' },
      { fichier: 'ecran', motif: '/**/group', lieu: 'parent' },
    ],
  },
  files: {
    label: 'Fichiers',
    level: 'default',
    description: 'Joindre des fichiers et des images à un enregistrement.',
    execution: [],
    // Ce qu'elle stocke est dit au bon (section 5) : aucune ressource à fournir hors de l'application.
    exploitation: ['Les fichiers et images déposés sont conservés par l\'application avec ses données : leur volume compte dans le stockage et dans les sauvegardes.'],
    requires: [],
    usages: [
      { fichier: 'domaine', motif: '/entities/*/attributes/*/type', valeurs: ['file', 'image'], lieu: 'parent' },
      // Champs typés des charges utiles, qui prennent les types du domaine : événement, entrées et sorties d'une API.
      { fichier: 'evenements', motif: '/events/*/payload/*/type', valeurs: ['file', 'image'], lieu: 'parent' },
      { fichier: 'fonctionnalite', motif: '/api/*/inputs/*/type', valeurs: ['file', 'image'], lieu: 'parent' },
      { fichier: 'fonctionnalite', motif: '/api/*/outputs/*/type', valeurs: ['file', 'image'], lieu: 'parent' },
    ],
  },
  externalApi: {
    label: 'API externes',
    level: 'default',
    description: 'Exposer une API aux partenaires (visibilité « external »).',
    execution: [],
    // Ce qu'elle expose est dit au bon (section 5) : l'exposition ne demande rien à l'exploitation.
    exploitation: ['Les API de visibilité « external » sont exposées sous /api/external/v{version}/… aux appelants authentifiés qui ont accès à leur fonctionnalité ; leur contrat figure dans l\'OpenAPI servie.'],
    requires: [],
    usages: [
      { fichier: 'fonctionnalite', motif: '/api/*/visibility', valeurs: ['external'], lieu: 'parent' },
    ],
  },
  settings: {
    label: 'Paramètres applicatifs',
    level: 'default',
    description: 'Des valeurs du modèle qu\'un rôle change en service, sans refabrication',
    execution: ['settings/1'],
    exploitation: [
      'Les valeurs modifiées sont gardées en base et journalisées ; elles survivent aux mises à jour du modèle, sauf renommage non tracé ou valeur devenue invalide, qui revient au défaut.',
      'Les valeurs sont lisibles par tout utilisateur connecté.',
    ],
    requires: [],
    usages: [
      // settings.json non vide (docs/conception-parametres.md, section 9), ou opérateur setting dans une
      // expression : domaine, règles, actions, abonnements, éléments typés (les écrans ne citent que des règles).
      { fichier: 'parametres', motif: '/settings/*' },
      ...['domaine', 'regles', 'actions', 'abonnements', 'element'].map((fichier) => ({ fichier, motif: '/**/setting', lieu: 'parent', garder: estLectureDeParametre })),
    ],
  },
  organization: {
    label: 'Organisation et cloisonnement',
    level: 'onDemand',
    description: 'Réserver un rôle aux personnes rattachées à une structure de l\'organigramme, et cloisonner les données par structure.',
    // organization/1 : rubrique organization et for ; dataScope/1 : behaviors.dataScope et scope (décision 11).
    execution: ['organization/1', 'dataScope/1'],
    exploitation: [
      'L\'organigramme et le rattachement sont des données de l\'application, écrites par les seuls rôles transverses. Une personne sans fiche ou sans structure ne voit aucun enregistrement cloisonné.',
      'Un changement de rattachement, ou le déplacement d\'une structure, change la portée de la personne ou de tout le sous-arbre dès la requête suivante.',
    ],
    requires: [],
    usages: [
      // Condition de rattachement d'un rôle (décision 8), portée d'un rôle et entité cloisonnée (décisions 6 et 7).
      { fichier: 'roles', motif: '/roles/*/for' },
      { fichier: 'roles', motif: '/roles/*/scope' },
      { fichier: 'domaine', motif: '/entities/*/behaviors/dataScope' },
      // Recherche d'une action « sinon dans la structure au-dessus » (docs/conception-actions-metier.md, A6).
      { fichier: 'actions', motif: '/actions/*/steps/*/find/upward' },
    ],
  },
  documents: {
    label: 'Documents',
    level: 'onDemand',
    description: 'Remplir un gabarit PDF à champs depuis un enregistrement : à la demande (« non définitif ») ou figé à une transition, avec un code de vérification.',
    // documentRows/1 : lignes répétées (rows). documents/1 : rubrique documents, rubrique documents des rôles, renderOnly et action produce (décision 19).
    execution: ['documentRows/1', 'documents/1'],
    exploitation: [
      'Les documents produits sont conservés comme des fichiers de l\'application : leur volume compte dans le stockage et les sauvegardes.',
      'Un spécimen de signature n\'est jamais téléchargeable ; il est visible dans chaque document produit.',
      'La police embarquée est celle du projet (ou DejaVu Sans) ; sa licence doit en permettre l\'embarquement.',
    ],
    requires: ['files'],
    usages: [
      // documents.json non vide, attribut renderOnly, action produce d'un workflow (décision 19).
      { fichier: 'documents', motif: '/documents/*' },
      { fichier: 'domaine', motif: '/entities/*/attributes/*/renderOnly', lieu: 'parent' },
      { fichier: 'element', type: 'workflow', motif: '/transitions/*/onComplete/*/produce', lieu: 'parent' },
    ],
  },
  import: {
    label: 'Reprise de données',
    level: 'onDemand',
    description: 'Faire entrer une fois, à la mise en service, les enregistrements d\'un ancien outil depuis un fichier CSV contrôlé à blanc puis appliqué tout ou rien.',
    // import/1 : imports.json, rubrique imports des rôles, routes /api/imports (docs/conception-reprise.md, décision 19).
    execution: ['import/1'],
    exploitation: [
      'La reprise est fermée par défaut : l\'exploitant l\'ouvre jusqu\'à un instant donné, avec un motif (DEFAR_REPRISE_DE_DONNEES_JUSQUA, DEFAR_REPRISE_DE_DONNEES_MOTIF).',
      'Le fichier réel n\'est jamais conservé ; le journal des lots et leurs comptes rendus, sans valeur du fichier, restent lisibles une fois la reprise fermée.',
    ],
    requires: [],
    usages: [
      // imports.json non vide, rubrique imports d'un rôle (décision 19).
      { fichier: 'reprises', motif: '/imports/*' },
      { fichier: 'roles', motif: '/roles/*/imports' },
    ],
  },
  sequences: {
    label: 'Références séquentielles',
    level: 'default',
    description: 'Numéroter les enregistrements d\'une entité (« DS-2027-0001 ») par un compteur sans perte, par année, par mois ou sans période.',
    // sequences/1 : propriété sequence d'un attribut et action assign d'une transition (décision 19).
    execution: ['sequences/1'],
    exploitation: ['Un numéro attribué n\'est jamais réutilisé ; un enregistrement supprimé laisse un numéro inutilisé.'],
    requires: [],
    usages: [
      // Propriété sequence d'un attribut, action assign d'un workflow (décision 19).
      { fichier: 'domaine', motif: '/entities/*/attributes/*/sequence', lieu: 'parent' },
      { fichier: 'element', type: 'workflow', motif: '/transitions/*/onComplete/*/assign', lieu: 'parent' },
    ],
  },
  actions: {
    label: 'Actions en phrases',
    level: 'default',
    description: 'Agir sur d\'autres fiches par des phrases : chercher, vérifier, créer, modifier, faire avancer, supprimer, en entier ou pas du tout.',
    // actions/1 : actions.json, run et blocking (docs/conception-actions-metier.md).
    execution: ['actions/1'],
    exploitation: ['Une action écrit au nom de l\'application, sans regarder les droits de la personne qui l\'a déclenchée ; l\'historique garde cette personne et le nom de l\'action.'],
    requires: [],
    usages: [
      { fichier: 'actions', motif: '/actions/*' },
      { fichier: 'element', type: 'workflow', motif: '/transitions/*/onComplete/*/run', lieu: 'parent' },
      { fichier: 'abonnements', motif: '/subscriptions/*/reaction/run', lieu: 'parent' },
    ],
  },
  changes: {
    label: 'Journal des modifications',
    level: 'default',
    description: 'Garder la trace des modifications d\'un objet : qui a changé quelle valeur, quand et à quel titre.',
    // changes/1 : behaviors.history d'une entité (docs/conception-journal-probant.md, J2).
    execution: ['changes/1'],
    exploitation: ['Le journal n\'est jamais purgé : prévoir sa place et sa durée de conservation.'],
    requires: [],
    usages: [
      { fichier: 'domaine', motif: '/entities/*/behaviors/history', valeurs: [true] },
    ],
  },
};

/**
 * Notions différées (section 8) : acceptées par le schéma, sans effet observable dans l'application de
 * référence (moteur et client générique). Servir une clé telle quelle n'est pas un effet. Table fermée :
 * - effet : « bloquante » si la notion promet une restriction (erreur notion-differee), « sansEffet »
 *   sinon (entrée du relevé, puis réserve du bon, par notion et par lieu) ;
 * - lieux : où la notion s'écrit, avec les mêmes motifs que les usages (fichier : sorte de fichier, dont
 *   « evenements », « element » d'un type donné et « app » pour app.json ; valeurs admises, ou garder(valeur,
 *   segments) pour ne retenir que ce qui promet quelque chose) ;
 * - consequence : ce qui se passe à la place, en clair, pour la réserve du bon de livraison
 *   (src/fabrication/bon-capacites.js) ;
 * - sonde : ce que constate le test qui prouve l'absence d'effet (tests/differe.test.js, une sonde par
 *   entrée ; un test vérifie que chaque entrée a la sienne). Quand la notion devient exécutée, la sonde
 *   échoue : le même commit retire l'entrée et inverse la sonde ; si la notion vit dans un objet de /1, il
 *   ajoute une capacité d'exécution versionnée (dataScope/1). Une notion nouvelle, acceptée avant d'être
 *   exécutée, s'inscrit ici dans le commit de son schéma.
 */
export const NOTIONS_DIFFEREES = {
  // behaviors.dataScope en est sorti avec l'étape 4 du cloisonnement (docs/conception-cloisonnement.md) :
  // exécuté par la référence (capacité dataScope/1), sa sonde est inversée dans tests/differe.test.js.
  // behaviors.history en est sorti avec le journal des modifications (docs/conception-journal-probant.md, J2) : exécuté par
  // la référence (capacité changes/1), sa sonde est inversée dans tests/differe.test.js.
  // approval.delegation en est sorti avec le remplacement d'un approbateur (docs/conception-remplacements.md) : exécuté
  // par la référence (capacité delegation/1), sa sonde est inversée dans tests/differe.test.js.
  'events.delivery.retries': {
    label: 'Nouvelles tentatives d\'une réaction',
    effet: 'sansEffet',
    preuve: 'conception-primitives.md, section 16 : la reprise est celle des appels sortants',
    sonde: 'une réaction en échec est consignée une fois',
    consequence: 'une réaction en échec n\'est jamais reprise : elle est consignée, sans rejeu (la reprise n\'existe que pour les appels sortants)',
    executeePar: 'jamais : l\'option quitte le schéma au prochain changement d\'events',
    lieux: [{ fichier: 'evenements', motif: '/events/*/delivery/retries', garder: (v) => Number.isInteger(v) && v > 0 }],
  },
  'events.delivery.deadLetter': {
    label: 'File d\'erreurs d\'un événement',
    effet: 'sansEffet',
    preuve: 'conception-primitives.md, section 16 : la file d\'erreurs est celle des appels sortants',
    sonde: 'une réaction en échec est consignée une fois',
    consequence: 'une réaction en échec n\'est pas mise en file d\'erreurs : elle est consignée, sans rejeu (la file d\'erreurs n\'existe que pour les appels sortants)',
    executeePar: 'jamais : l\'option quitte le schéma au prochain changement d\'events',
    lieux: [{ fichier: 'evenements', motif: '/events/*/delivery/deadLetter', valeurs: [true] }],
  },
  customizations: {
    label: 'Personnalisation autre que hide',
    effet: 'sansEffet',
    preuve: 'la résolution n\'applique que hide',
    sonde: 'résolution identique avec et sans',
    consequence: 'la personnalisation n\'est pas appliquée : la résolution n\'applique que hide',
    executeePar: null,
    lieux: [{ fichier: 'app', motif: '/customizations/*/*', garder: (_v, segments) => segments.at(-1) !== 'hide' }],
  },
};

const estObjet = (x) => x !== null && typeof x === 'object';

/** Correspondances d'un motif dans un document : liste de { segments, valeur }. */
export function correspondances(document, motif) {
  const attendus = motif.split('/').slice(1);
  const trouves = [];
  const parcourir = (valeur, i, segments) => {
    if (i === attendus.length) { trouves.push({ segments, valeur }); return; }
    const attendu = attendus[i];
    if (attendu === '**') {
      parcourir(valeur, i + 1, segments); // zéro segment
      if (!estObjet(valeur)) return;
      for (const [k, v] of Object.entries(valeur)) parcourir(v, i, [...segments, Array.isArray(valeur) ? Number(k) : k]);
      return;
    }
    if (!estObjet(valeur)) return;
    if (attendu === '*') {
      for (const [k, v] of Object.entries(valeur)) parcourir(v, i + 1, [...segments, Array.isArray(valeur) ? Number(k) : k]);
      return;
    }
    if (Object.hasOwn(valeur, attendu)) parcourir(valeur[attendu], i + 1, [...segments, attendu]);
  };
  parcourir(document, 0, []);
  return trouves;
}

/**
 * Éléments retirés du modèle par les personnalisations hide d'app.json : « module:features.x »,
 * « module:screens.x », comme la résolution (resolution.js, masques), qui ne les recopie pas. Ce qu'ils
 * contiennent n'est pas un usage, ni une notion écrite.
 */
export function elementsMasques(app) {
  const masques = new Set();
  for (const [nomModule, perso] of Object.entries(app?.customizations ?? {})) {
    for (const element of Array.isArray(perso?.hide) ? perso.hide : []) masques.add(`${nomModule}:${element}`);
  }
  return masques;
}

/** Fonctionnalités d'un module que la résolution garde : [[nom, f]] (hide écarté). */
const fonctionnalitesGardees = (m, masques) => [...m.features].filter(([nom]) => !masques.has(`${m.nom}:features.${nom}`));

/**
 * Fichiers d'un module chargé, par sorte : [{ sorte, document, fichier, type? }] (documents invalides
 * écartés ; fonctionnalités et écrans masqués par hide écartés). Sortes : domaine, roles, notifications,
 * evenements, parametres, documents, reprises, fonctionnalite, regles, actions, abonnements, ecran, element (avec le type de l'élément).
 */
function fichiersDuModule(m, masques) {
  const fichiers = [];
  if (m.domain) fichiers.push({ sorte: 'domaine', document: m.domain, fichier: m.fichiers.domain });
  if (m.roles) fichiers.push({ sorte: 'roles', document: m.roles, fichier: m.fichiers.roles });
  if (m.notifications) fichiers.push({ sorte: 'notifications', document: m.notifications, fichier: m.fichiers.notifications });
  if (m.events) fichiers.push({ sorte: 'evenements', document: m.events, fichier: m.fichiers.events });
  if (m.settings) fichiers.push({ sorte: 'parametres', document: m.settings, fichier: m.fichiers.settings });
  if (m.documents) fichiers.push({ sorte: 'documents', document: m.documents, fichier: m.fichiers.documents });
  if (m.imports) fichiers.push({ sorte: 'reprises', document: m.imports, fichier: m.fichiers.imports });
  for (const [, f] of fonctionnalitesGardees(m, masques)) {
    if (f.document) fichiers.push({ sorte: 'fonctionnalite', document: f.document, fichier: f.fichier });
    if (f.rules?.document) fichiers.push({ sorte: 'regles', document: f.rules.document, fichier: f.rules.fichier });
    if (f.actions?.document) fichiers.push({ sorte: 'actions', document: f.actions.document, fichier: f.actions.fichier });
    if (f.subscriptions?.document) fichiers.push({ sorte: 'abonnements', document: f.subscriptions.document, fichier: f.subscriptions.fichier });
    for (const [id, e] of f.screens) {
      if (e.document && !masques.has(`${m.nom}:screens.${id}`)) fichiers.push({ sorte: 'ecran', document: e.document, fichier: e.fichier });
    }
    for (const { document, fichier } of (f.elements ?? new Map()).values()) {
      if (estObjet(document) && typeof document.type === 'string') fichiers.push({ sorte: 'element', type: document.type, document, fichier });
    }
  }
  return fichiers;
}

/** Lieux d'un motif (usage ou notion différée) dans des fichiers : [{ fichier, chemin, module? }], sans doublon. */
function lieuxDuMotif(fichiers, motifs) {
  const lieux = [];
  const vus = new Set();
  for (const { sorte, type, document, fichier, module } of fichiers) {
    for (const u of motifs) {
      if (u.fichier !== sorte || (u.type && u.type !== type)) continue;
      for (const { segments, valeur } of correspondances(document, u.motif)) {
        if (u.valeurs && !u.valeurs.includes(valeur)) continue;
        if (u.garder && !u.garder(valeur, segments)) continue;
        const chemin = pointeur(...(u.lieu === 'parent' ? segments.slice(0, -1) : segments));
        const cle = `${fichier}#${chemin}`;
        if (vus.has(cle)) continue;
        vus.add(cle);
        lieux.push(module ? { fichier, chemin, module } : { fichier, chemin });
      }
    }
  }
  return lieux;
}

/**
 * Usages d'une capacité du noyau dans un module chargé : [{ fichier, chemin }], sans doublon. masques :
 * elementsMasques(app) ; ce que hide retire ne compte pas.
 */
export function usagesDuNoyau(capacite, m, masques = new Set()) {
  return lieuxDuMotif(fichiersDuModule(m, masques), CAPACITES_DU_NOYAU[capacite].usages);
}

/**
 * Notions différées écrites dans un projet chargé, toutes natures confondues (bloquantes comprises) :
 * [{ notion, label, effet, fichier, chemin, module }], dans l'ordre de NOTIONS_DIFFEREES puis des
 * fichiers (app.json, puis les modules examinés dans l'ordre de chargement). module : nom du module qui
 * porte la notion (absent pour app.json). Ce que hide retire n'est pas examiné.
 */
export function notionsDifferees(projet, modules) {
  const fichiers = projet.app ? [{ sorte: 'app', document: projet.app, fichier: 'app.json' }] : [];
  const masques = elementsMasques(projet.app);
  for (const m of modules) fichiers.push(...fichiersDuModule(m, masques).map((f) => ({ ...f, module: m.nom })));
  return Object.entries(NOTIONS_DIFFEREES).flatMap(([notion, def]) => lieuxDuMotif(fichiers, def.lieux)
    .map(({ fichier, chemin, module }) => ({ notion, label: def.label, effet: def.effet, fichier, chemin, ...(module ? { module } : {}) })));
}

/**
 * Module du catalogue qui fournit un type d'élément à un module, parmi ses dépendances chargées, ou null
 * (aucun, plusieurs : le validateur le signale par ailleurs).
 */
function fournisseurDuType(projet, m, type) {
  const candidats = (m.module.dependsOn ?? [])
    .map((d) => projet.modules.get(d.module))
    .filter((c) => c?.module && c.valide && c.module.elementTypes?.[type]);
  return candidats.length === 1 ? candidats[0] : null;
}

/** Capacité du catalogue (nom du module porteur d'un bloc activation) qui fournit le type, ou null. */
function capaciteDuType(projet, m, type) {
  const fournisseur = fournisseurDuType(projet, m, type);
  return fournisseur?.origine === 'catalogue' && fournisseur.module.activation ? fournisseur.nom : null;
}

/**
 * Usages des capacités du catalogue dans un module chargé : Map capacité → [{ fichier, chemin }].
 * - un élément typé compte pour la capacité qui fournit son type ;
 * - une réaction du noyau compte pour la capacité de l'élément qu'elle vise : callService pour celle du
 *   service appelé (élément <service>.json d'une fonctionnalité du module), transition pour celle de
 *   l'élément qui porte l'état de l'entité de l'événement (champ stateField, le workflow).
 * Une fonctionnalité masquée par hide ne compte pas (ses éléments et ses abonnements ne sont pas résolus).
 */
export function usagesDuCatalogue(projet, m, masques = elementsMasques(projet.app)) {
  const usages = new Map();
  const noter = (capacite, fichier, chemin) => {
    if (!capacite) return;
    if (!usages.has(capacite)) usages.set(capacite, []);
    usages.get(capacite).push({ fichier, chemin });
  };
  const elements = []; // { nom, document, fichier, capacite }
  const gardees = fonctionnalitesGardees(m, masques);
  for (const [, f] of gardees) {
    for (const [nomFichier, { document, fichier }] of f.elements ?? new Map()) {
      if (!estObjet(document) || typeof document.type !== 'string') continue;
      const capacite = capaciteDuType(projet, m, document.type);
      elements.push({ nom: nomFichier.slice(0, -'.json'.length), document, fichier, capacite });
      noter(capacite, fichier, '');
    }
  }
  const entiteDeLEvenement = (nom) => {
    const [prefixe, local] = nom.includes(':') ? nom.split(':') : [m.nom, nom];
    if (prefixe !== m.nom) return null;
    return m.events?.events?.[local]?.entity ?? null;
  };
  for (const [, f] of gardees) {
    const abonnements = f.subscriptions?.document?.subscriptions ?? [];
    abonnements.forEach((a, i) => {
      const r = a.reaction ?? {};
      if (r.callService) {
        const service = elements.find((e) => e.nom === r.callService.service);
        noter(service?.capacite, f.subscriptions.fichier, pointeur('subscriptions', i, 'reaction', 'callService'));
      }
      if (r.transition !== undefined) {
        const entite = typeof a.event === 'string' ? entiteDeLEvenement(a.event) : null;
        const porteur = entite && elements.find((e) => e.document.entity === entite && e.document.stateField);
        noter(porteur?.capacite, f.subscriptions.fichier, pointeur('subscriptions', i, 'reaction', 'transition'));
      }
    });
  }
  return usages;
}

/** Une capacité du noyau est-elle activée par le projet (activations, sinon son niveau) ? */
export function activeeDansLeNoyau(app, capacite) {
  const ecrite = Object.hasOwn(app.activations ?? {}, capacite);
  return ecrite ? app.activations[capacite] === true : CAPACITES_DU_NOYAU[capacite].level !== 'onDemand';
}

/**
 * Une capacité est-elle active pour le manifeste : capacité du noyau activée (activeeDansLeNoyau), ou
 * module déclaré dans modules.catalog (une capacité du catalogue n'a que deux états, décision 3). C'est
 * aussi la lecture d'une exigence (requires) : un module déclaré la satisfait.
 */
export function capaciteActive(app, capacite) {
  if (Object.hasOwn(CAPACITES_DU_NOYAU, capacite)) return activeeDansLeNoyau(app ?? {}, capacite);
  return (app?.modules?.catalog ?? []).some((c) => c?.name === capacite);
}

/** Contrainte de version proposée pour un module disponible au catalogue : « ^majeure.mineure », ou null. */
export const contrainteProposee = (version) => (typeof version === 'string' && version ? `^${version.split('.').slice(0, 2).join('.')}` : null);

/**
 * Notions du cœur (section 5 de docs/conception-capacites.md) : toujours actives, elles ne s'activent ni ne
 * se désactivent. Nom (tel qu'on l'écrirait dans activations) → libellé ; seuls activerCapacite et
 * desactiverCapacite les lisent, pour refuser en le disant (capacite-du-coeur) plutôt qu'en « capacité
 * inconnue ». Le schéma d'app.json les refuse déjà dans activations.
 */
export const NOTIONS_DU_COEUR = {
  domain: 'Domaine (entités, relations, énumérations, clés, contraintes, calculés)',
  referenceList: 'Listes de référence',
  features: 'Fonctionnalités',
  menu: 'Menu',
  screens: 'Écrans',
  export: 'Export',
  print: 'Impression',
  roles: 'Rôles',
  filters: 'Filtres',
  rules: 'Règles nommées',
  operators: 'Opérateurs des expressions',
  events: 'Événements',
  subscriptions: 'Abonnements',
};

/** Modules chargés et examinables (par défaut : métadonnées présentes et valides), dans l'ordre de chargement. */
export function modulesExamines(projet, examinable) {
  const estExaminable = examinable ?? ((nom) => {
    const m = projet.modules.get(nom);
    return Boolean(m?.module && m.valide);
  });
  return [...projet.modules.values()].filter((m) => estExaminable(m.nom));
}

/**
 * Relevé des capacités d'un projet chargé (décision 4 ; docs/validateur.md, « Capacités ») :
 * { capacites, differees }. Chaque capacité : { capacite, label, level, origine (noyau, catalogue), activee,
 * source (niveau, activations, modules.catalog), verifiee, execution, usages [{ fichier, chemin }] }.
 * Une capacité figure si elle est utilisée, ou si son activation est écrite (clé d'activations, module de
 * modules.catalog) : « activée et inutilisée » n'est montrée que pour une activation écrite. Un module du
 * catalogue déclaré mais non chargé faute de catalogue y figure avec level null et verifiee false : sans
 * son descripteur, on ne sait pas si c'est une capacité ; catalogue fourni, un module introuvable n'y
 * figure pas (l'erreur suffit). Ce que hide retire ne compte pas. differees : notions acceptées sans effet
 * dans l'application de référence (NOTIONS_DIFFEREES d'effet « sansEffet »), par notion et par lieu :
 * { notion, label, fichier, chemin } ; une notion bloquante n'y figure pas, c'est une erreur
 * (notion-differee, validateur-capacites.js).
 * examinable(nom) : le module est-il chargé et valide (par défaut : métadonnées présentes et valides).
 * parametresApplicatifs (seulement si le projet déclare un paramètre applicatif) : relevé des paramètres,
 * [{ parametre, lu, modifiablePar, exerce }] (releverParametres, src/parametres.js ;
 * docs/conception-parametres.md, section 9).
 * porteesSansEffet (ajouté par verifierCloisonnement, src/validateur-organisation.js, seulement s'il y en a) :
 * rôles dont la portée (scope) ne touche aucune entité cloisonnée, [{ role, scope, fichier, chemin }]
 * (docs/conception-cloisonnement.md, section 9).
 */
export function releverCapacites(projet, { examinable } = {}) {
  const releve = { capacites: [], differees: [] };
  const app = projet.app;
  if (!app) return releve;
  const modules = modulesExamines(projet, examinable);
  const masques = elementsMasques(app);
  const parametres = releverParametres(modules);
  if (parametres.length) releve.parametresApplicatifs = parametres;
  releve.differees = notionsDifferees(projet, modules)
    .filter((d) => d.effet === 'sansEffet')
    .map(({ notion, label, fichier, chemin }) => ({ notion, label, fichier, chemin }));

  for (const [capacite, def] of Object.entries(CAPACITES_DU_NOYAU)) {
    const usages = modules.flatMap((m) => usagesDuNoyau(capacite, m, masques));
    const ecrite = Object.hasOwn(app.activations ?? {}, capacite);
    if (!usages.length && !ecrite) continue;
    releve.capacites.push({
      capacite, label: def.label, level: def.level, origine: 'noyau', activee: activeeDansLeNoyau(app, capacite),
      source: ecrite ? 'activations' : 'niveau', verifiee: true, execution: [...def.execution], usages,
    });
  }

  const usagesCatalogue = new Map();
  for (const m of modules) {
    for (const [capacite, liste] of usagesDuCatalogue(projet, m, masques)) {
      if (!usagesCatalogue.has(capacite)) usagesCatalogue.set(capacite, []);
      usagesCatalogue.get(capacite).push(...liste);
    }
  }
  for (const { name } of app.modules.catalog ?? []) {
    const m = projet.modules.get(name);
    // Déclaré deux fois : signalé ailleurs. Un homonyme d'une capacité du noyau figure à côté d'elle
    // (capacite-homonyme, validateur-capacites.js).
    if (releve.capacites.some((c) => c.origine === 'catalogue' && c.capacite === name)) continue;
    if (!m?.module) {
      // Catalogue fourni : le module est introuvable ou illisible, une erreur le dit déjà
      // (module-catalogue-introuvable…) ; sans son descripteur, il n'a rien à relever.
      if (projet.catalogueFourni) continue;
      releve.capacites.push({
        capacite: name, label: null, level: null, origine: 'catalogue', activee: true, source: 'modules.catalog', verifiee: false, execution: [], usages: [],
      });
      continue;
    }
    const activation = m.module.activation;
    if (!activation || !m.valide) continue; // module de contenu
    releve.capacites.push({
      capacite: name, label: activation.label, level: activation.level, origine: 'catalogue', activee: true, source: 'modules.catalog',
      verifiee: true, execution: [...(activation.execution ?? [])], usages: usagesCatalogue.get(name) ?? [],
    });
  }
  // Thème d'organisation et couleur du projet : le premier l'emporte s'il fixe une marque, ce que le modèle ignore.
  if (app.designSystem?.theme && app.designSystem.primaryColor) releve.accentDuTheme = app.designSystem.theme;
  return releve;
}

const NIVEAUX = { core: 'cœur', default: 'par défaut', onDemand: 'au besoin' };
const SOURCES = { niveau: 'par son niveau', activations: 'par activations d\'app.json', 'modules.catalog': 'par modules.catalog d\'app.json' };

/**
 * Met en forme le relevé pour la console (npm run valider), en lignes « Information » : il ne change ni le
 * code de sortie ni le compte des anomalies. Chaîne vide si le relevé est vide.
 */
export function formaterReleve(releve) {
  const lignes = [];
  for (const c of releve?.capacites ?? []) {
    const nom = c.label ? `${c.label} (${c.capacite})` : c.capacite;
    if (!c.verifiee) {
      lignes.push(`INFORMATION  Module du catalogue ${nom}\n  déclaré, non vérifié : sans le catalogue, on ne sait pas s'il est une capacité`);
      continue;
    }
    const etat = `${c.activee ? 'activée' : 'désactivée'} ${SOURCES[c.source]}`;
    const usage = c.usages.length ? `${c.usages.length} usage(s)` : 'inutilisée';
    const execution = c.execution.length ? ` ; capacités d'exécution possibles : ${c.execution.join(', ')}` : '';
    lignes.push(`INFORMATION  Capacité ${nom}, ${NIVEAUX[c.level] ?? c.level}, ${c.origine === 'noyau' ? 'du noyau' : 'du catalogue'}\n  ${etat}, ${usage}${execution}`);
  }
  for (const d of releve?.differees ?? []) {
    lignes.push(`INFORMATION  Notion sans effet dans l'application de référence : ${d.label ? `${d.label} (${d.notion})` : d.notion}\n  ${d.fichier}${d.chemin ? ` ${d.chemin}` : ''}`);
  }
  for (const p of releve?.parametresApplicatifs ?? []) {
    const constats = [
      p.lu ? 'lu par le modèle' : 'jamais lu par une expression',
      p.modifiablePar.length ? `modifiable par ${p.modifiablePar.join(', ')}` : 'qu\'aucun rôle ne peut modifier',
      p.exerce ? 'exercé par un scénario hors de son défaut' : 'qu\'aucun scénario n\'exerce hors de son défaut',
    ];
    lignes.push(`INFORMATION  Paramètre applicatif ${p.parametre}\n  ${constats.join(', ')}`);
  }
  for (const p of releve?.porteesSansEffet ?? []) {
    const portee = typeof p.scope === 'object' ? `level ${p.scope.level}` : p.scope;
    lignes.push(`INFORMATION  Portée sans effet : rôle ${p.role} (${portee})\n  ${p.fichier} ${p.chemin} : il ne lit, n'écrit ni n'est désigné sur aucune entité cloisonnée ; sa portée demande pourtant la capacité d'exécution dataScope/1`);
  }
  if (releve?.accentDuTheme) lignes.push(`INFORMATION  Couleur principale et thème d'organisation « ${releve.accentDuTheme} »\n  app.json /designSystem : si ce thème fixe une marque, elle l'emporte sur primaryColor`);
  return lignes.join('\n');
}

/**
 * État de toutes les capacités du projet, disponibles comprises (étape 6 : résumé du projet pour l'assistant,
 * carte « Capacités du projet » du studio) : le relevé ne cite que les capacités utilisées ou écrites, cette
 * vue y ajoute toute capacité du noyau et toute capacité du catalogue présente dans le dossier du catalogue
 * (décision 7 : disponible = présente), activée ou non. Pur : `disponibles` vient de lireCatalogueDisponible
 * (projet.js), `releve` de verifierProjet.
 * Rend [{ capacite, label, level, origine, disponible, activee, source, verifiee, usages (nombre), execution,
 * description, version, contrainte }], le noyau d'abord, puis le catalogue par nom. `source` vaut
 * « niveau », « activations », « modules.catalog », ou null (capacité du catalogue non déclarée) ; `version`
 * et `contrainte` (« ^majeure.mineure », celle que proposerait activerCapacite) sont ceux du dossier du
 * catalogue.
 */
export function etatDesCapacites({ app = {}, releve = { capacites: [] }, disponibles = {} } = {}) {
  const duReleve = (origine, nom) => (releve?.capacites ?? []).find((c) => c.origine === origine && c.capacite === nom);
  const etat = [];
  for (const [capacite, def] of Object.entries(CAPACITES_DU_NOYAU)) {
    const r = duReleve('noyau', capacite);
    etat.push({
      capacite, label: def.label, level: def.level, origine: 'noyau', disponible: true, activee: activeeDansLeNoyau(app ?? {}, capacite),
      source: Object.hasOwn(app?.activations ?? {}, capacite) ? 'activations' : 'niveau', verifiee: true, usages: r?.usages.length ?? 0,
      execution: [...def.execution], description: def.description ?? null, version: null, contrainte: null,
    });
  }
  const declares = new Set((app?.modules?.catalog ?? []).map((c) => c?.name));
  const noms = [...new Set([
    ...Object.entries(disponibles ?? {}).filter(([, d]) => d?.activation).map(([n]) => n),
    ...(releve?.capacites ?? []).filter((c) => c.origine === 'catalogue').map((c) => c.capacite),
  ])].sort();
  for (const capacite of noms) {
    const d = disponibles?.[capacite]?.activation ? disponibles[capacite] : null;
    const r = duReleve('catalogue', capacite);
    // Déclaré mais ni capacité du dossier ni au relevé comme capacité vérifiée : module de contenu, hors de la vue.
    if (!d && !r) continue;
    etat.push({
      capacite, label: d?.activation.label ?? r?.label ?? null, level: d?.activation.level ?? r?.level ?? null, origine: 'catalogue',
      disponible: Boolean(d), activee: declares.has(capacite), source: declares.has(capacite) ? 'modules.catalog' : null,
      verifiee: r ? r.verifiee : Boolean(d), usages: r?.usages.length ?? 0, execution: [...(d?.activation.execution ?? r?.execution ?? [])],
      description: d?.activation.description ?? null, version: d?.version ?? null, contrainte: contrainteProposee(d?.version),
    });
  }
  return etat;
}
