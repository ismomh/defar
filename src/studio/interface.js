// Règles d'interface du studio, sans DOM ni réseau : revue d'une proposition (lignes dans le périmètre, lignes à
// trancher), confirmation d'un retour en arrière dans le brouillon, modes de l'assistant. Module ES sans dépendance,
// partagé par le client du studio (clients/studio), les tests et la page de revue exportée (revue.js).
// Ces règles ne changent rien à l'API : l'acceptation reçoit toujours la liste des lignes retenues.
const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;

// ---- Textes de la revue d'une proposition (studio et page de revue exportée, src/studio/revue.js) ----

/** Libellé de chaque opération typée (docs/edition.md). */
const OPERATIONS = {
  ajouterEntite: 'Ajouter un objet géré', supprimerEntite: 'Supprimer un objet géré', ajouterAttribut: 'Ajouter un attribut',
  modifierAttribut: 'Modifier un attribut', supprimerAttribut: 'Supprimer un attribut', ajouterRelation: 'Ajouter une relation',
  supprimerRelation: 'Supprimer une relation', ajouterEnumeration: 'Ajouter une liste de valeurs', ajouterValeurEnumeration: 'Ajouter une valeur à une liste',
  accorderFonctionnalite: 'Donner accès à une fonctionnalité', retirerFonctionnalite: 'Retirer l\'accès à une fonctionnalité', renommer: 'Renommer',
  ajouter: 'Ajout dans un fichier', remplacer: 'Remplacement dans un fichier', supprimer: 'Suppression dans un fichier',
  enregistrerModeleCycle: 'Garder un modèle de cycle de vie', supprimerModeleCycle: 'Supprimer un modèle de cycle de vie',
  confirmerHypothese: 'Confirmer une hypothèse', rejeterHypothese: 'Rejeter une hypothèse', ajouterEcran: 'Ajouter un écran',
  ajouterComposant: 'Ajouter un composant d\'écran', modifierComposant: 'Modifier un composant d\'écran', ajouterTransition: 'Ajouter une transition',
  modifierTransition: 'Modifier une transition', ajouterEtat: 'Ajouter un état', supprimerEtat: 'Supprimer un état', supprimerCycle: 'Supprimer un cycle de vie', ajouterRegle: 'Ajouter une règle', enregistrerAction: 'Enregistrer une action', supprimerAction: 'Supprimer une action', modifierRegle: 'Modifier une règle',
  ajouterScenario: 'Ajouter un scénario', ajouterEtape: 'Ajouter une étape de scénario', modifierScenario: 'Modifier un scénario', supprimerScenario: 'Supprimer un scénario',
  modifierEtape: 'Modifier une étape de scénario', deplacerEtape: 'Déplacer une étape de scénario', retirerEtape: 'Retirer une étape de scénario', modifierDroits: 'Modifier des droits',
  ajouterParametre: 'Ajouter un paramètre applicatif', modifierParametre: 'Modifier un paramètre applicatif', supprimerParametre: 'Supprimer un paramètre applicatif',
  accorderParametre: 'Permettre de modifier un paramètre', retirerParametre: 'Retirer le droit de modifier un paramètre',
  cloisonnerEntite: 'Cloisonner un objet par structure', decloisonnerEntite: 'Décloisonner un objet',
  ajouterModule: 'Créer un module', ajouterDependance: 'Utiliser un autre module', activerCapacite: 'Activer une capacité', desactiverCapacite: 'Désactiver une capacité',
  ajouterEntreeMenu: 'Ajouter une entrée de menu', modifierEntreeMenu: 'Modifier une entrée de menu', supprimerEntreeMenu: 'Supprimer une entrée de menu',
  ajouterGroupeMenu: 'Ajouter au menu de l\'application', modifierGroupeMenu: 'Modifier un groupe du menu', supprimerGroupeMenu: 'Supprimer un groupe du menu',
  ajouterIcone: 'Importer une icône', modifierIcone: 'Modifier une icône du projet', supprimerIcone: 'Supprimer une icône du projet',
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
const ORIGINES = { assistant: 'Proposée par l\'assistant', agent: 'Proposée par un agent', studio: 'Saisie dans le studio', analyste: 'Décision de l\'analyste', 'ecrans-wf': 'Éditeur de wireframes', 'hors-outillage': 'Modifié à la main, hors du studio', version: 'Version antérieure du projet', archive: 'Archive importée', modele: 'Modèle de départ', annulation: 'Annulation d\'une proposition' };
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
    : e?.annule ? `Étape ${e.numero} · annulation de l'étape ${e.annule}`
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
 * hypothèse, hors périmètre, suppression. Elle devient une question, que seule une personne tranche.
 */
const aTrancher = (l) => (l.signalements ?? []).length > 0;

/**
 * Lignes liées à la ligne `indice` : liens d'activation (conception-capacites.md, section 9) et dépendances calculées par
 * le studio (blocs-revue.js). Avec `retenir`, celles dont elle a besoin ; sinon, celles qui ont besoin d'elle. De proche en proche.
 */
function lignesLiees(p, indice, retenir) {
  const paires = [...(p?.liens ?? []).flatMap((l) => l.lignes.map((ligne) => ({ ligne, de: l.activation }))), ...(p?.dependances ?? [])];
  const vues = new Set([indice]);
  const file = [indice];
  while (file.length) {
    const i = file.shift();
    for (const x of paires) {
      const j = retenir ? (x.ligne === i ? x.de : null) : (x.de === i ? x.ligne : null);
      if (j !== null && !vues.has(j)) { vues.add(j); file.push(j); }
    }
  }
  vues.delete(indice);
  return [...vues].sort((a, b) => a - b);
}

/**
 * Décisions après un choix sur les lignes `indices`. Seul ce qu'une personne a choisi est noté : une ligne écartée avec
 * celle dont elle dépend se déduit (etatRevue), et revient avec elle. Retenir une ligne remet dans la proposition ce dont
 * elle a besoin ; si c'est une question à laquelle on avait répondu non, elle est posée de nouveau, jamais tranchée ici.
 */
function choisirLignes(p, decisions, indices, choix) {
  const r = { ...decisions };
  for (const i of indices) r[i] = choix;
  if (choix === 'garder') for (const i of indices) for (const j of lignesLiees(p, i, true)) if (!indices.includes(j) && r[j] === 'ecarter') delete r[j];
  return r;
}

/** Lignes écartées parce qu'une ligne dont elles dépendent l'est : Map indice → indice de celle-ci. */
function ecarteesAvec(p, decisions) {
  const r = new Map();
  for (const l of p?.lignes ?? []) if (decisions[l.indice] === 'ecarter') for (const j of lignesLiees(p, l.indice, false)) if (decisions[j] !== 'ecarter' && !r.has(j)) r.set(j, l.indice);
  return r;
}

/**
 * État de la revue. Une ligne ordinaire est incluse tant qu'on ne l'écarte pas ; une ligne à regarder de près est une
 * question, sans réponse d'avance : tant qu'il en reste une, ou si rien n'est gardé, on ne peut pas accepter.
 * @param {object} p proposition (lignes, statut)
 * @param {Record<number, 'garder'|'ecarter'>} decisions choix de l'analyste, ligne par ligne
 * @param {number[]} entrainees lignes écartées avec une autre, dont elles dépendent (rejeu des scénarios)
 * Rend `composees`, la proposition telle qu'elle se compose : une ligne sans choix compte comme gardée.
 */
function etatRevue(p, decisions = {}, entrainees = []) {
  const lignes = p?.lignes ?? [];
  const liees = ecarteesAvec(p, decisions);
  const avec = new Set([...entrainees, ...liees.keys()]);
  const de = (l) => (avec.has(l.indice) ? 'ecarter' : ['garder', 'ecarter'].includes(decisions[l.indice]) ? decisions[l.indice] : aTrancher(l) ? null : 'garder');
  const points = lignes.filter(aTrancher);
  const enAttente = lignes.filter((l) => !de(l));
  const retenues = lignes.filter((l) => de(l) === 'garder').map((l) => l.indice);
  const composees = lignes.filter((l) => de(l) !== 'ecarter').map((l) => l.indice);
  const modifiable = p?.statut === 'en attente';
  const raison = !modifiable ? 'décidée' : enAttente.length ? 'à trancher' : !retenues.length ? 'rien retenu' : null;
  return {
    total: lignes.length,
    perimetre: lignes.filter((l) => !aTrancher(l)).map((l) => l.indice),
    points: points.map((l) => l.indice),
    enAttente: enAttente.map((l) => l.indice),
    retenues,
    composees,
    voulues: lignes.filter((l) => decisions[l.indice] !== 'ecarter' && !liees.has(l.indice)).map((l) => l.indice),
    pret: modifiable && raison === null,
    raison,
    ecarteesAvec: Object.fromEntries(liees),
    libelle: raison === 'à trancher'
      ? `Il reste ${pluriel(enAttente.length, 'question')} sans réponse`
      : raison === 'rien retenu' ? 'Rien n\'est inclus : écartez plutôt la proposition'
        : retenues.length === lignes.length ? `Prêt : ${pluriel(lignes.length, 'changement inclus', 'changements inclus')}` : `Prêt : ${pluriel(retenues.length, 'changement inclus', 'changements inclus')} sur ${lignes.length}`,
  };
}

/**
 * Confirmation d'un retour à l'étape `cible` du brouillon : combien d'étapes actives seront retirées.
 * @param {{ etapes: Array<{ numero, statut, proposition }>, courante: number, cible: number }} e
 */
function confirmationRetour({ etapes = [], courante, cible }) {
  const retirees = etapes.filter((e) => e.statut !== 'annulée' && e.numero > cible && e.numero <= courante).sort((a, b) => a.numero - b.numero);
  const n = retirees.length;
  // Retirer l'annulation d'une étape gardée remet sa proposition dans le brouillon.
  const remises = retirees.filter((e) => e.annule && e.annule <= cible).length;
  const remise = remises ? ` ${remises > 1 ? 'Des propositions annulées reviennent' : 'Une proposition annulée revient'} dans le brouillon.` : '';
  const liste = retirees.map((e) => `étape ${e.numero}${e.proposition ? ` (proposition ${e.proposition})` : ''}`).join(', ');
  const texte = n === 0
    ? `Revenir à l'étape ${cible} ne retire aucune étape.`
    : n === 1
      ? `Revenir à l'étape ${cible} retire la dernière étape : ${liste}. Elle reste consultable dans l'historique${retirees[0].annule ? '' : ', et sa proposition repasse en attente'}.${remise}`
      : `Revenir à l'étape ${cible} retire les ${n} dernières étapes : ${liste}. Elles restent consultables dans l'historique ; la proposition de l'étape ${retirees[0].numero} repasse en attente, les suivantes aussi, sauf celles dont un fichier qu'elles écrivent a changé depuis : elles deviennent périmées.${remise}`;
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
  OPERATIONS, SIGNALEMENTS, ORIGINES, libelleOrigine, ORIGINE_SAISIES, origineEtape, titreEtape, SORTES, titreLigne, sorteLigne, perimetreTexte, pluriel, aTrancher, choisirLignes, etiquettesLigne, etatRevue, lignesLiees, confirmationRetour, saisieAssistant,
};
