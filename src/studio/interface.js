// Règles d'interface du studio, sans DOM ni réseau : menu latéral, revue d'une proposition (lignes dans le
// périmètre, lignes à trancher), confirmation d'un retour en arrière dans le brouillon, ligne de traçabilité
// d'une exigence. Module ES sans dépendance, chargé tel quel par la page (importé par client/*.js), importé par les
// tests et par la page de revue exportée (revue.js).
// Ces règles ne changent rien à l'API : l'acceptation reçoit toujours la liste des lignes retenues.
const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;

/** Libellé d'une entrée de wf-sidebar : « | » sépare les entrées, « { » ouvre un compteur, « @ » un lien, « * » et « [ » en tête marquent. */
const entreeMenu = (texte) => String(texte ?? '').replace(/[\r\n\t]+/g, ' ').trim()
  .replace(/[|@{]/g, (c) => `\\${c}`).replace(/^([*#[])/, '\\$1');

// Icônes du menu (wf 0.11 et suivantes).
const ICONES = {
  accueil: 'grid', besoin: 'edit', anomalies: 'warning', bon: 'check', objets: 'box', cycles: 'flow', ecrans: 'monitor', droits: 'shield', parametres: 'settings', documents: 'file', reprises: 'download', structures: 'building', automatismes: 'clock', application: 'home', scenarios: 'list-check', essai: 'users', regles: 'folder',
  assistant: 'message', propositions: 'inbox', brouillon: 'git-branch', versions: 'copy', livrees: 'upload', membres: 'users', nouvelle: 'plus',
};

/**
 * Modules du modèle actuel, tels que la page les lit (vue d'ensemble, menu, saisie), tirés de l'index du modèle
 * (GET /api/modele/index, docs/conception-studio-echelle.md, section 6) : entités, listes de valeurs,
 * fonctionnalités (avec leur nombre d'écrans), rôles (avec leurs fonctionnalités), cycles de vie, automatismes.
 */
function modulesDuModele(index) {
  return (index?.modules ?? []).map((m) => {
    const fonctionnalites = m.fonctionnalites ?? [];
    const parFonctionnalite = (cle, f) => fonctionnalites.flatMap((x) => (x[cle] ?? []).map((e) => ({ fonctionnalite: x.nom, ...f(e) })));
    return {
      nom: m.nom,
      label: m.label,
      entites: (m.entites ?? []).map((e) => ({ nom: e.nom, label: e.label })),
      enumerations: m.enumerations ?? [],
      fonctionnalites: fonctionnalites.map((f) => ({ nom: f.nom, label: f.label, ecrans: (f.ecrans ?? []).length })),
      roles: (m.roles ?? []).map((r) => ({ nom: r.nom, label: r.label, fonctionnalites: (r.fonctionnalites ?? []).map((x) => (typeof x === 'number' ? fonctionnalites[x]?.nom : x)) })),
      cycles: parFonctionnalite('cycles', (c) => ({ nom: c.nom, label: c.label, etats: c.etats })),
      automatismes: parFonctionnalite('automatismes', (a) => ({ nom: a.nom, type: a.type, label: a.label })),
      ...(fonctionnalites.some((f) => f.reactions?.length) ? { reactions: fonctionnalites.reduce((n, f) => n + (f.reactions ?? []).length, 0) } : {}),
      ...(m.numeros?.length ? { numeros: m.numeros.map((n) => ({ entite: n.entite, nom: n.nom, label: n.label })) } : {}),
      parametres: (m.parametres ?? []).map((p) => ({ nom: p.nom, label: p.label })),
      documents: (m.documents ?? []).map((d) => ({ nom: d.nom, label: d.label })),
      reprises: (m.reprises ?? []).map((d) => ({ nom: d.nom, label: d.label })),
    };
  });
}

/**
 * Nombre d'éléments du modèle actuel par vue du groupe « Modèle » (modules tirés de l'index, modulesDuModele) :
 * entités, cycles de vie, écrans, paramètres ; pour « Droits », les rôles applicatifs du projet (app.json), ou
 * les rôles de module si le projet n'en déclare aucun (section 3 de docs/conception-studio-echelle.md).
 */
function comptesModele(projet) {
  const modules = projet?.modules ?? [];
  const somme = (f) => modules.reduce((n, m) => n + f(m), 0);
  // Documents : compté seulement quand le modèle en déclare (un projet sans document garde ses compteurs d'avant).
  const documents = somme((m) => (m.documents ?? []).length);
  const reprises = somme((m) => (m.reprises ?? []).length);
  return {
    objets: somme((m) => (m.entites ?? []).length),
    fonctionnalites: somme((m) => (m.fonctionnalites ?? []).length),
    cycles: somme((m) => (m.cycles ?? []).length),
    ecrans: somme((m) => (m.fonctionnalites ?? []).reduce((n, f) => n + (f.ecrans ?? 0), 0)),
    droits: (projet?.rolesApplicatifs ?? []).length || somme((m) => (m.roles ?? []).length),
    automatismes: somme((m) => (m.automatismes ?? []).length + (m.numeros ?? []).length + (m.reactions ?? 0)),
    parametres: somme((m) => (m.parametres ?? []).length),
    ...(documents ? { documents } : {}),
    ...(reprises ? { reprises } : {}),
  };
}

/**
 * Entrées du menu latéral (attribut items de wf-sidebar), groupées selon le travail : Projet, Modèle,
 * Vérification, Changements, puis Livraison (docs/studio.md, « Revue d'ensemble »). `assistant` : faux quand il est éteint
 * ou fermé à cette personne. Les compteurs viennent du projet et des propositions (jamais inventés).
 * @param {{ projet, propositions, conversation, vue, web, assistant }} e
 * @returns {string[]}
 */
function itemsMenu({ projet, propositions = [], conversation = null, vue, web = false, assistant = true }) {
  const enAttente = propositions.filter((x) => x.statut === 'en attente').length;
  const v = projet?.validation ?? { erreurs: 0, avertissements: 0 };
  const b = projet?.besoin;
  const f = projet?.brouillon;
  const actif = vue === 'revue' ? 'propositions' : ['relecture', 'publier'].includes(vue) ? 'brouillon' : vue === 'effet' ? 'livrees' : vue;
  const k = comptesModele(projet);
  // Vues d'une capacité (docs/conception-capacites.md, décision 6) : masquées quand la capacité qui fournit
  // leurs éléments n'est pas activée et que le modèle n'en décrit aucun (projet.vues, calculé par le serveur ;
  // sans lui, tout est montré comme avant).
  const montrer = (cle, nombre) => nombre > 0 || projet?.vues?.[cle] !== false;
  const entree = (cle, libelle, lien, compteur = '') => `${actif === cle ? '*' : ''}[${ICONES[cle]}]${entreeMenu(libelle)}@${lien}${compteur ? `{${String(compteur).replace(/[{}|]/g, '')}}` : ''}`;
  return [
    '# Projet',
    entree('accueil', 'Vue d\'ensemble', '#/'),
    entree('besoin', 'Besoin', '#/besoin', b?.aConfirmer ? `${b.aConfirmer} à confirmer` : ''),
    // Page « Application » : ses modules, son menu, sa connexion et ses capacités, d'où part un projet vide.
    entree('application', 'Application', '#/modele/application'),
    ...(web ? [entree('membres', 'Membres', '#/membres')] : []),
    // Le modèle, dans l'ordre où il se construit : ce qu'on gère, à quoi cela sert, comment cela avance, ce qu'on voit,
    // qui y a droit ; puis ce qui ne sert qu'à certains projets.
    '# Modèle',
    entree('objets', 'Objets gérés', '#/modele/objets', String(k.objets)),
    // Une fonctionnalité précède tout écran et tout cycle de vie : elle a son entrée.
    entree('regles', 'Fonctionnalités', '#/modele/regles', String(k.fonctionnalites)),
    ...(montrer('cycles', k.cycles) ? [entree('cycles', 'Cycles de vie', '#/modele/cycles', String(k.cycles))] : []),
    entree('ecrans', 'Écrans', '#/modele/ecrans', String(k.ecrans)),
    entree('droits', 'Droits', '#/modele/droits', String(k.droits)),
    // Traitements planifiés, services externes, numéros automatiques (maquette UX-L5) et réactions aux événements :
    // l'entrée est toujours là, le premier s'ajoutant depuis sa page.
    entree('automatismes', 'Automatismes', '#/modele/automatismes', String(k.automatismes)),
    // Documents (docs/conception-documents.md, étape 7) : l'entrée n'apparaît que si le modèle en déclare, ou si la
    // capacité documents est activée (projet.vues.documents).
    ...(k.documents || projet?.vues?.documents ? [entree('documents', 'Documents', '#/modele/documents', String(k.documents ?? 0))] : []),
    // Reprises de données (docs/conception-reprise.md, étape 5) : de même, avec la capacité import.
    ...(k.reprises || projet?.vues?.reprises ? [entree('reprises', 'Reprises', '#/modele/reprises', String(k.reprises ?? 0))] : []),
    // Structures : l'entrée n'apparaît que si le modèle en déclare (projet.vues.structures, calculé par le serveur :
    // capacité organization activée, ou un rôle conditionné ou porteur d'une portée). Paramètres : l'entrée est toujours
    // là, le premier paramètre s'ajoutant depuis sa page (relecture de l'étape 9 du chantier 13).
    ...(projet?.vues?.structures ? [entree('structures', 'Structures', '#/modele/structures')] : []),
    entree('parametres', 'Paramètres', '#/modele/parametres', String(k.parametres ?? 0)),
    // Ce qui éprouve le modèle : l'essai et les scénarios ont leur entrée même vides, tout s'y ajoute depuis la page.
    '# Vérification',
    entree('essai', 'Jeu d\'essai', '#/modele/essai'),
    entree('scenarios', 'Scénarios', '#/modele/scenarios', String(projet?.nombreDeScenarios ?? 0)),
    entree('anomalies', 'Anomalies', '#/anomalies', v.erreurs ? `!${v.erreurs}` : String(v.avertissements ?? 0)),
    '# Changements',
    ...(assistant ? [entree('assistant', 'Assistant', '#/assistant', conversation?.statut === 'en cours' ? 'en cours' : '')] : []),
    // Les propositions viennent de l'assistant ou d'un agent extérieur : sans eux, l'entrée ne reste que s'il en existe déjà.
    ...(assistant || propositions.length || actif === 'propositions' ? [entree('propositions', 'Propositions', '#/propositions', enAttente ? `!${enAttente}` : '')] : []),
    entree('brouillon', 'Brouillon', '#/brouillon', f ? pluriel(f.etapes ?? 0, 'étape') : ''),
    // Studio Web : chaque publication y est une version.
    ...(web ? [entree('versions', 'Versions publiées', '#/versions')] : []),
    // « Saisir une proposition » (opérations en JSON) a quitté le menu au chantier 13 (conception-edition-directe.md,
    // décision 3) : les fiches ont leurs surfaces de saisie. La page reste à son adresse (#/nouvelle), hors menu.
    '# Livraison',
    // Bon de livraison (maquette UX-A) : les réserves qui restent à lire avant de signer.
    entree('bon', 'Bon de livraison', '#/bon', projet?.bon?.conforme && !projet.bon.perime && !projet.bon.enCours && projet.bon.lues < projet.bon.total ? projet.bon.total - projet.bon.lues : ''),
    entree('livrees', 'Mise en service', '#/livrees'),
  ];
}

// ---- Textes de la revue d'une proposition (studio et page de revue exportée, src/studio/revue.js) ----

/** Libellé de chaque opération typée (docs/edition.md). */
const OPERATIONS = {
  ajouterEntite: 'Ajouter un objet géré', supprimerEntite: 'Supprimer un objet géré', ajouterAttribut: 'Ajouter un attribut',
  modifierAttribut: 'Modifier un attribut', supprimerAttribut: 'Supprimer un attribut', ajouterRelation: 'Ajouter une relation',
  supprimerRelation: 'Supprimer une relation', ajouterEnumeration: 'Ajouter une liste de valeurs', ajouterValeurEnumeration: 'Ajouter une valeur à une liste',
  accorderFonctionnalite: 'Donner accès à une fonctionnalité', retirerFonctionnalite: 'Retirer l\'accès à une fonctionnalité', renommer: 'Renommer',
  ajouter: 'Ajout dans un fichier', remplacer: 'Remplacement dans un fichier', supprimer: 'Suppression dans un fichier',
  confirmerHypothese: 'Confirmer une hypothèse', rejeterHypothese: 'Rejeter une hypothèse', ajouterEcran: 'Ajouter un écran',
  ajouterComposant: 'Ajouter un composant d\'écran', modifierComposant: 'Modifier un composant d\'écran', ajouterTransition: 'Ajouter une transition',
  modifierTransition: 'Modifier une transition', ajouterEtat: 'Ajouter un état', ajouterRegle: 'Ajouter une règle', modifierRegle: 'Modifier une règle',
  ajouterScenario: 'Ajouter un scénario', ajouterEtape: 'Ajouter une étape de scénario', modifierScenario: 'Modifier un scénario', supprimerScenario: 'Supprimer un scénario',
  modifierEtape: 'Modifier une étape de scénario', deplacerEtape: 'Déplacer une étape de scénario', retirerEtape: 'Retirer une étape de scénario', modifierDroits: 'Modifier des droits',
  ajouterParametre: 'Ajouter un paramètre applicatif', modifierParametre: 'Modifier un paramètre applicatif', supprimerParametre: 'Supprimer un paramètre applicatif',
  accorderParametre: 'Permettre de modifier un paramètre', retirerParametre: 'Retirer le droit de modifier un paramètre',
  cloisonnerEntite: 'Cloisonner un objet par structure', decloisonnerEntite: 'Décloisonner un objet',
  ajouterModule: 'Créer un module', ajouterDependance: 'Utiliser un autre module', activerCapacite: 'Activer une capacité', desactiverCapacite: 'Désactiver une capacité',
  ajouterEntreeMenu: 'Ajouter une entrée de menu', modifierEntreeMenu: 'Modifier une entrée de menu', supprimerEntreeMenu: 'Supprimer une entrée de menu',
  ajouterGroupeMenu: 'Ajouter au menu de l\'application', modifierGroupeMenu: 'Modifier un groupe du menu', supprimerGroupeMenu: 'Supprimer un groupe du menu',
  definirAuthentification: 'Définir qui se connecte', ajouterPersona: 'Ajouter une personne d\'essai', modifierPersona: 'Modifier une personne d\'essai', supprimerPersona: 'Supprimer une personne d\'essai',
  definirHorloge: 'Fixer la date du jeu d\'essai', ajouterEnregistrement: 'Ajouter un enregistrement d\'essai', modifierEnregistrement: 'Modifier un enregistrement d\'essai', supprimerEnregistrement: 'Supprimer un enregistrement d\'essai',
  'job.planifier': 'Planifier un traitement', 'job.modifierPlanification': 'Modifier un traitement planifié', 'service.modifierService': 'Modifier les réglages d\'un service',
  definirReferenceSequentielle: 'Numéroter automatiquement', retirerReferenceSequentielle: 'Retirer une numérotation', attribuerReference: 'Attribuer un numéro à une transition', retirerAttributionDeReference: 'Ne plus attribuer un numéro à une transition',
  ajouterEvenement: 'Ajouter un événement', modifierEvenement: 'Modifier un événement', supprimerEvenement: 'Supprimer un événement', ajouterAbonnement: 'Ajouter une réaction', modifierAbonnement: 'Modifier une réaction', supprimerAbonnement: 'Supprimer une réaction',
  ajouterNotification: 'Ajouter un message', modifierNotification: 'Modifier un message', supprimerNotification: 'Supprimer un message', supprimerAutomatisme: 'Supprimer un automatisme',
  definirPortee: 'Définir la portée d\'un rôle', conditionnerRole: 'Réserver un rôle à une structure',
};
/** Signalements d'une ligne à trancher : étiquette, classe et raison. */
const SIGNALEMENTS = {
  'hors périmètre': { classe: '', texte: 'Hors de la demande', aide: 'touche autre chose que ce que la demande vise' },
  'ajouté par hypothèse': { classe: 'est-hypothese', texte: 'Hypothèse de l\'assistant', aide: 'la demande ne le dit pas : à confirmer' },
  'attente modifiée': { classe: 'est-hypothese', texte: 'Résultat attendu changé', aide: 'le scénario n\'attend plus la même chose : vérifiez que c\'est bien le besoin qui a changé' },
  sensible: { classe: '', texte: 'Changement sensible', aide: 'change ce que des personnes voient, peuvent faire ou doivent respecter' },
  suppression: { classe: 'est-suppression', texte: 'Suppression', aide: 'retire un élément du projet' },
};
const ORIGINES = { assistant: 'Proposée par l\'assistant', agent: 'Proposée par un agent', studio: 'Saisie dans le studio', analyste: 'Décision de l\'analyste', 'ecrans-wf': 'Éditeur de wireframes', 'hors-outillage': 'Modifié à la main, hors du studio', version: 'Version antérieure du projet', archive: 'Archive importée', modele: 'Modèle de départ' };
/** Origine d'une proposition dite à l'analyste (liste, revue, relecture) : jamais l'identifiant technique de la source. */
const libelleOrigine = (source, acteur = null) => (source === 'agent' && acteur ? `Proposée par ${acteur.nom}` : source ? ORIGINES[source] ?? 'Autre origine' : 'origine inconnue');
/** Origine d'une étape du brouillon : « Saisies directes de l'analyste » pour une étape de saisies (chantier 13). */
const ORIGINE_SAISIES = 'Saisies directes de l\'analyste';
const origineEtape = (e) => (e?.saisies ? ORIGINE_SAISIES : libelleOrigine(e?.source));
/**
 * Titre d'une étape du brouillon : « Étape 3 · proposition p7 », « Étape 4 · saisies directes (5 saisies) », ou
 * « Étape 5 · modifications faites hors des étapes » (copie retouchée à la main, relecture de l'étape 9).
 */
const titreEtape = (e) => (e?.saisies
  ? `Étape ${e.numero} · saisies directes (${pluriel(e.lignes ?? 0, 'saisie')})`
  : e?.reprise ? `Étape ${e.numero} · ${{ archive: 'import d\'une archive', modele: 'modèle de départ' }[e.source] ?? 'reprise d\'une version'}`
    : e?.horsOutillage ? `Étape ${e.numero} · modifications faites hors des étapes`
      : `Étape ${e.numero} · proposition ${e.proposition}`);
/** Sorte d'une ligne, d'après le bloc du modèle qu'elle touche. */
const SORTES = {
  domaine: 'Objets', ecrans: 'Écran', roles: 'Droits', regles: 'Règle', besoin: 'Besoin', evenements: 'Événement', notifications: 'Notification',
  fonctionnalites: 'Fonctionnalité', donnees: 'Données', scenarios: 'Scénario', projet: 'Projet', elements: 'Élément', parametres: 'Paramètre',
  ressources: 'Fichier',
};


/** Titre d'une ligne : le premier résumé calculé par la plateforme, sinon le libellé de l'opération. */
const titreLigne = (l) => l.changements[0]?.resume ?? OPERATIONS[l.operation.op] ?? l.operation.op;
/** Sorte d'une ligne (Objets, Cycle de vie, Écran, Droits…). */
const sorteLigne = (l) => {
  const c = l.changements[0];
  if (!c) return OPERATIONS[l.operation.op] ? '' : l.operation.op;
  return /workflow\.json$/.test(c.fichier ?? '') ? 'Cycle de vie' : (SORTES[c.bloc] ?? '');
};

/** Périmètre déclaré d'une proposition, en une phrase. */
function perimetreTexte(perimetre) {
  if (!perimetre?.length) return 'aucun (tout changement est hors de la demande)';
  return perimetre.map((p) => {
    if (p.application) return 'toute l\'application';
    const precision = ['entite', 'fonctionnalite', 'role', 'regle', 'enumeration'].map((k) => p[k] && `${{ entite: 'objet', fonctionnalite: 'fonctionnalité', role: 'rôle', regle: 'règle', enumeration: 'liste' }[k]} ${p[k]}`).filter(Boolean).join(', ');
    return `module ${p.module}${precision ? ` (${precision})` : ' (tout le module)'}`;
  }).join(' ; ');
}

/**
 * Étiquettes d'une ligne à regarder de près : ses changements sensibles par leur nom (« Portée élargie »), puis les autres
 * signalements. « Attente modifiée » et « Suppression » ne se répètent pas quand le changement sensible le dit déjà.
 */
function etiquettesLigne(l) {
  const natures = new Set((l.sensibles ?? []).map((x) => x.nature));
  const dits = new Set(['sensible', ...(natures.has('attente') ? ['attente modifiée'] : []), ...(natures.has('scenario') || (l.sensibles ?? []).some((x) => x.sens === 'moins') ? ['suppression'] : [])]);
  return [
    ...[...new Set((l.sensibles ?? []).map((x) => x.etiquette))].map((texte) => ({ texte, classe: 'est-sensible' })),
    ...(l.signalements ?? []).filter((s) => !(l.sensibles?.length && dits.has(s))).map((s) => SIGNALEMENTS[s] ?? { texte: s, classe: '' }),
  ];
}

/**
 * Une ligne est à regarder de près quand elle porte un signalement : changement sensible (src/sensibles.js), ajout par
 * hypothèse, hors périmètre, suppression. « Tout garder » ne la touche jamais.
 */
const aTrancher = (l) => (l.signalements ?? []).length > 0;

/**
 * Lignes à cocher avec la ligne `indice` (liens d'activation de la proposition, calculés par la plateforme :
 * conception-capacites.md, section 9) : la retenir retient les lignes qui activent les capacités dont elle se
 * sert ; écarter une ligne d'activation écarte les lignes qui s'en servent. Rend les indices à changer dans
 * le même sens (sans `indice`), de proche en proche.
 */
function lignesLiees(p, indice, retenir) {
  const liens = p?.liens ?? [];
  const vues = new Set([indice]);
  const file = [indice];
  while (file.length) {
    const i = file.shift();
    const suivantes = retenir
      ? liens.filter((l) => l.lignes.includes(i)).map((l) => l.activation)
      : liens.filter((l) => l.activation === i).flatMap((l) => l.lignes);
    for (const j of suivantes) if (!vues.has(j)) { vues.add(j); file.push(j); }
  }
  vues.delete(indice);
  return [...vues].sort((a, b) => a - b);
}

/** Décisions après « Tout garder » : les lignes ordinaires encore sans choix sont gardées, les autres restent telles quelles. */
function toutGarder(p, decisions = {}) {
  const r = { ...decisions };
  for (const l of p?.lignes ?? []) if (!aTrancher(l) && !r[l.indice]) r[l.indice] = 'garder';
  return r;
}

/** Liens d'activation rompus par les lignes retenues : une ligne retenue sans la ligne qui active sa capacité. */
function liensRompus(p, retenues) {
  const r = new Set(retenues);
  return (p?.liens ?? []).filter((l) => !r.has(l.activation) && l.lignes.some((j) => r.has(j)));
}

/**
 * État de la revue. Aucun choix n'est fait d'avance : chaque ligne se garde ou s'écarte ; tant qu'il en reste une sans
 * choix, ou si rien n'est gardé, on ne peut pas accepter.
 * @param {object} p proposition (lignes, statut)
 * @param {Record<number, 'garder'|'ecarter'>} decisions choix de l'analyste, ligne par ligne
 * @param {number[]} entrainees lignes écartées avec une autre, dont elles dépendent (rejeu des scénarios)
 * Rend `composees`, la proposition telle qu'elle se compose : une ligne sans choix compte comme gardée.
 */
function etatRevue(p, decisions = {}, entrainees = []) {
  const lignes = p?.lignes ?? [];
  const avec = new Set(entrainees);
  const de = (l) => (avec.has(l.indice) ? 'ecarter' : ['garder', 'ecarter'].includes(decisions[l.indice]) ? decisions[l.indice] : null);
  const points = lignes.filter(aTrancher);
  const enAttente = lignes.filter((l) => !de(l));
  const pointsEnAttente = points.filter((l) => !de(l));
  const retenues = lignes.filter((l) => de(l) === 'garder').map((l) => l.indice);
  const composees = lignes.filter((l) => de(l) !== 'ecarter').map((l) => l.indice);
  const modifiable = p?.statut === 'en attente';
  const rompus = liensRompus(p, retenues);
  const raison = !modifiable ? 'décidée' : enAttente.length ? 'à trancher' : !retenues.length ? 'rien retenu' : rompus.length ? 'lignes liées' : null;
  return {
    total: lignes.length,
    perimetre: lignes.filter((l) => !aTrancher(l)).map((l) => l.indice),
    points: points.map((l) => l.indice),
    enAttente: enAttente.map((l) => l.indice),
    retenues,
    composees,
    voulues: lignes.filter((l) => decisions[l.indice] !== 'ecarter').map((l) => l.indice),
    pret: modifiable && raison === null,
    raison,
    liensRompus: rompus.map((l) => l.activation),
    libelle: raison === 'à trancher'
      ? `Il reste ${pluriel(enAttente.length, 'choix à faire', 'choix à faire')}`
      : raison === 'rien retenu' ? 'Vous écartez tout : écartez plutôt la proposition'
        : raison === 'lignes liées'
          ? `Retenez aussi ${rompus.map((l) => `l'activation de la capacité « ${l.label ?? l.capacite} »`).join(', ')}, dont se servent des lignes retenues`
          : `${pluriel(retenues.length, 'ligne gardée', 'lignes gardées')} sur ${lignes.length}`,
    attente: points.length ? (pointsEnAttente.length ? `${pointsEnAttente.length} à trancher sur ${points.length}` : 'Tout est tranché') : '',
  };
}

/**
 * Confirmation d'un retour à l'étape `cible` du brouillon : combien d'étapes actives seront retirées.
 * @param {{ etapes: Array<{ numero, statut, proposition }>, courante: number, cible: number }} e
 */
function confirmationRetour({ etapes = [], courante, cible }) {
  const retirees = etapes.filter((e) => e.statut !== 'annulée' && e.numero > cible && e.numero <= courante).sort((a, b) => a.numero - b.numero);
  const n = retirees.length;
  const liste = retirees.map((e) => `étape ${e.numero}${e.proposition ? ` (proposition ${e.proposition})` : ''}`).join(', ');
  const texte = n === 0
    ? `Revenir à l'étape ${cible} ne retire aucune étape.`
    : n === 1
      ? `Revenir à l'étape ${cible} retire la dernière étape : ${liste}. Elle reste consultable dans l'historique, et sa proposition repasse en attente.`
      : `Revenir à l'étape ${cible} retire les ${n} dernières étapes : ${liste}. Elles restent consultables dans l'historique ; la proposition de l'étape ${retirees[0].numero} repasse en attente, les suivantes aussi, sauf celles dont un fichier qu'elles écrivent a changé depuis : elles deviennent périmées.`;
  return { retirees: n, numeros: retirees.map((e) => e.numero), texte };
}

// Indication du champ de l'assistant selon le mode (composant Saisie : inviter à un cas concret).
const INDICATIONS = {
  discuter: 'Posez une question sur le modèle…',
  proposer: 'Décrivez l\'évolution souhaitée, avec un exemple concret si possible…',
};

/**
 * Zone de saisie de l'assistant : mode affiché et ce qu'il fait. `modes` vient de GET /api/moteur
 * ([{ mode, libelle, aide }]) ; `choisi` est le mode choisi par l'analyste depuis le dernier envoi (null :
 * celui de la conversation affichée, mémorisé dans sa fiche ; sans conversation, « proposer »).
 * `brouillon` ({ id, nom } ou null) : où les propositions se préparent. Rend { mode, items (attribut items de
 * wf-segmented), aide, indication, explication (paragraphe sous le compositeur), vide (état « Aucune
 * conversation ») } ; en Discuter, rien n'annonce de proposition (le moteur n'en fait aucune).
 */
function saisieAssistant({ modes = [], choisi = null, conversation = null, brouillon = null } = {}) {
  const liste = modes.length ? modes : [{ mode: 'discuter', libelle: 'Discuter' }, { mode: 'proposer', libelle: 'Proposer' }];
  const connu = (m) => liste.some((x) => x.mode === m);
  const mode = [choisi, conversation?.mode, 'proposer'].find((m) => m && connu(m)) ?? liste[0].mode;
  const courant = liste.find((x) => x.mode === mode);
  return {
    mode,
    items: liste.map((x) => `${x.mode === mode ? '*' : ''}${x.libelle}`).join('|'),
    aide: courant.aide ?? courant.libelle,
    indication: INDICATIONS[mode] ?? '',
    explication: mode === 'discuter'
      ? `L'assistant lit ${brouillon ? `le brouillon ${brouillon.id}` : 'le projet'} et répond ; il ne prépare aucune proposition et ne modifie rien.`
      : (brouillon ? `Les propositions se préparent sur le brouillon ${brouillon.id} (« ${brouillon.nom} »).` : 'Les propositions se préparent sur le projet ; vous choisirez de les accepter dans un brouillon ou dans le projet.'),
    vide: mode === 'discuter'
      ? 'Posez une question : l\'assistant lit le projet et répond ; il ne prépare aucune proposition. Rien n\'est modifié.'
      : 'Écrivez une demande : l\'assistant lit le projet, prépare une ou plusieurs propositions et vous les soumet. Rien n\'est écrit avant votre décision.',
  };
}

/**
 * Ligne de traçabilité d'une exigence (page « Besoin », comme Besoin.dc.html : des nombres seulement) :
 * « Réalisée par 4 éléments · vérifiée par 3 scénarios », puis, une fois les scénarios joués sur le modèle
 * actuel, leurs résultats comptés (« 3 verts », « 2 verts, 1 rouge »). Les noms (éléments de `realizedBy`,
 * scénarios de `verifiedBy` avec leur résultat) ne sont pas dans la ligne : ils sont dans le détail, un par
 * entrée de liste (un nom peut contenir des virgules), derrière le bouton « Détail ».
 * @param {{ id?: string, scenarios: Array<{ label, ok, holdout, existe }>, elements: Array<{ libelle }> }} exigence  exigence de GET /api/besoin
 * @param {{ joue?: boolean }} options  joue : des scénarios ont été joués sur le modèle actuel
 * @returns {{ groupes: Array<{ cle, titre, entete, alerte, items: Array<{ texte, etat?, holdout? }> }>, texte: string, detail: boolean, voir: string, masquer: string, nomBouton: string }}
 */
function ligneTracabilite(exigence, { joue = false } = {}) {
  const scenarios = exigence?.scenarios ?? [];
  const elements = exigence?.elements ?? [];
  const etatScenario = (s) => (s.existe === false ? 'introuvable' : !joue ? 'non joué' : s.ok === true ? 'vert' : s.ok === false ? 'rouge' : 'non joué');
  const etats = scenarios.map(etatScenario);
  const compte = (e) => etats.filter((x) => x === e).length;
  // Résultats comptés : seulement ce qui a été joué (sinon « non joué »), jamais un résultat supposé.
  const resultats = [
    [compte('vert'), 'vert', 'verts'], [compte('rouge'), 'rouge', 'rouges'],
    [compte('introuvable'), 'introuvable', 'introuvables'], [compte('non joué'), 'non joué', 'non joués'],
  ].filter(([n]) => n).map(([n, un, plusieurs]) => pluriel(n, un, plusieurs));
  const n = scenarios.length;
  const groupes = [
    {
      cle: 'elements',
      titre: 'Éléments du modèle qui la réalisent',
      entete: elements.length ? `Réalisée par ${pluriel(elements.length, 'élément')}` : 'Aucun élément du modèle ne la réalise',
      alerte: !elements.length,
      items: elements.map((x) => ({ texte: x.libelle ?? x.reference })),
    },
    {
      cle: 'scenarios',
      titre: 'Scénarios qui la vérifient',
      entete: n ? `vérifiée par ${pluriel(n, 'scénario')}, ${resultats.join(', ')}` : 'aucun scénario ne la vérifie',
      alerte: !n,
      items: scenarios.map((s, i) => ({ texte: s.label ?? s.id, etat: etats[i], holdout: Boolean(s.holdout), ...(s.existe !== false && s.fonctionnalite ? { element: { sorte: 'scenario', module: s.id.split(':')[0], fonctionnalite: s.fonctionnalite, nom: s.id.split(':')[1] } } : {}) })),
    },
  ];
  const id = exigence?.id ?? '';
  const parties = [elements.length && pluriel(elements.length, 'élément'), n && pluriel(n, 'scénario')].filter(Boolean);
  return {
    groupes,
    texte: groupes.map((g) => g.entete).join(' · '),
    detail: Boolean(elements.length || n),
    voir: 'Détail',
    masquer: 'Masquer le détail',
    nomBouton: `Détail de ${id}${parties.length ? ` : ${parties.join(' et ')}` : ''}`.trim(),
  };
}

/**
 * Liste des exigences de la page « Besoin » (Besoin.dc.html) : les `max` premières montrées, le reste derrière
 * « Voir les N autres » en pied de liste.
 * @returns {{ visibles: number, autres: number, voir: string, masquer: string, nomVoir: string }}
 */
function listeExigences(total, { max = 7 } = {}) {
  const autres = Math.max(0, total - max);
  return {
    visibles: Math.min(total, max),
    autres,
    voir: autres === 0 ? '' : autres === 1 ? 'Voir l\'autre' : `Voir les ${autres} autres`,
    masquer: autres ? 'Masquer' : '',
    nomVoir: autres === 0 ? '' : autres === 1 ? 'Voir l\'autre exigence' : `Voir les ${autres} autres exigences`,
  };
}

/**
 * Composants d'un écran rendu qu'un persona ne voit pas (docs/conception-studio-echelle.md, section 9) : « 3 composants
 * ne sont pas affichés pour cette personne : 2 réservés à un autre rôle, 1 sous condition », ou '' s'il les voit tous.
 * masques : { roles, condition }.
 */
function phraseMasques(masques) {
  const roles = masques?.roles ?? 0;
  const condition = masques?.condition ?? 0;
  const total = roles + condition;
  if (!total) return '';
  const parts = [roles ? `${roles} réservé${roles > 1 ? 's' : ''} à un autre rôle` : '', condition ? `${condition} sous condition` : ''].filter(Boolean);
  return `${total > 1 ? `${total} composants ne sont pas affichés` : '1 composant n\'est pas affiché'} pour cette personne : ${parts.join(', ')}`;
}

/**
 * Liste de libellés bornée : « A, B et C », ou « A, B, C… et 12 autres » au-delà de `max`.
 */
function listeBornee(libelles, max = 6) {
  const l = [...libelles];
  if (l.length <= 1) return l.join('');
  if (l.length > max) return `${l.slice(0, max).join(', ')} et ${l.length - max} autre${l.length - max > 1 ? 's' : ''}`;
  return `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`;
}

/**
 * Personas qui voient un écran resté sans page (nonMontres de l'aperçu) : ceux pour qui il se rend d'abord
 * (« Pour le voir rendu : … »), puis les autres. `debut` : mot d'ouverture sans rendu (« Le voient aussi »).
 */
function phraseVoientAussi(e, { max = 6, debut = 'Le voient aussi' } = {}) {
  const rendus = e.rendus ?? [];
  const sans = (e.autres ?? []).filter((x) => !rendus.includes(x));
  const parts = [];
  if (rendus.length) parts.push(`Pour le voir rendu : ${listeBornee(rendus, max)}.`);
  if (sans.length) parts.push(`${rendus.length ? `${debut}, sans page à montrer` : debut} : ${listeBornee(sans, max)}.`);
  return parts.join(' ');
}

/**
 * Horloge du jeu d'essai en clair, au format des dates de l'application : « 04/01/2027 08:00 » pour
 * « 2027-01-04T08:00 » (une valeur qui ne se lit pas comme une date est rendue telle quelle).
 */
function horlogeEnClair(h) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(h ?? ''));
  if (!m) return String(h ?? '');
  return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
}

/** Première lettre en capitale (une raison du serveur, en minuscule, qui commence une phrase). */
const majuscule = (t) => (t ? `${String(t)[0].toUpperCase()}${String(t).slice(1)}` : '');

export {
  phraseMasques, listeBornee, majuscule, phraseVoientAussi, horlogeEnClair,
  OPERATIONS, SIGNALEMENTS, ORIGINES, libelleOrigine, ORIGINE_SAISIES, origineEtape, titreEtape, SORTES, titreLigne, sorteLigne, perimetreTexte, pluriel, entreeMenu, itemsMenu, comptesModele, modulesDuModele, aTrancher, toutGarder, etiquettesLigne, etatRevue, lignesLiees, liensRompus, confirmationRetour, saisieAssistant, ligneTracabilite, listeExigences,
};
