// Consigne donnée au moteur d'IA par le studio (panneau de conversation) : la même pour tous les moteurs,
// qui ne diffèrent que par la façon d'appeler le modèle. Le moteur ne travaille que par les outils de
// l'assistant (src/assistant/outils-mcp.js) ; il propose, l'analyste décide dans le studio.

/** Préfixe des outils du serveur MCP « defar » vus par Claude Code. */
export const PREFIXE_MCP = 'mcp__defar__';

/** Nom d'outil sans préfixe MCP. */
export const nomCourt = (nom) => String(nom ?? '').replace(/^mcp__[^_]+__/, '');

/** Notions du modèle qu'une IA doit connaître avant de proposer ; partagées avec le mode d'emploi des agents extérieurs (guide-agent.js). */
export const NOTIONS = `6. Capacités (projet_resume, rubrique « capacites » ; catalogue_resume, bloc « activation ») : une notion que le projet n'a pas activée (traitements planifiés, appels sortants, notifications désactivées…) s'active par une ligne activerCapacite, placée avant les lignes qui s'en servent, dans la même proposition ; jamais par ajouter, remplacer ou ajouterDependance. Selon le niveau :
   - « default » (par défaut) : activez-la quand la demande s'en sert, avec son « pourquoi » ;
   - « onDemand » (au besoin : l'exploitation doit fournir quelque chose, hôte à joindre, secret, horloge, instance unique) : ne l'activez qu'en citant dans le « pourquoi » la phrase de la demande ou l'exigence du besoin qui l'exige ; sinon, posez la question à l'analyste plutôt que de l'activer, même par hypothèse.
   Ne désactivez une capacité (desactiverCapacite) que si l'analyste le demande.
7. Paramètres applicatifs (projet_resume, rubrique « parametres » d'un module) : quand la demande veut qu'une valeur du modèle (seuil, plafond, date d'ouverture, oui/non) soit changée en service par un rôle, sans refabrication, déclarez-la par ajouterParametre (type, défaut livré, bornes obligatoires pour un nombre), lisez-la par { "setting": "nom" } à la place de la valeur écrite, et donnez le droit de la modifier par accorderParametre. Les valeurs sont lisibles par tout utilisateur connecté : jamais de secret. Pas de paramètre dans un filtre de rôle, une périodicité, un délai d'étape ni une borne d'attribut. Une valeur que seul le développeur ou la refabrication change reste écrite dans le modèle.
8. Cloisonnement par structure (capacité « organization », au besoin ; catalogue_resume, bloc « organisation » d'un module comme rh-socle) : quand la demande veut que chacun ne voie que les enregistrements de sa structure, de son site ou de ce qui en dépend, cloisonnez l'entité par cloisonnerEntite (une relation vers la structure, figée ; ou un chemin comme demandeur.structure, qui suit la personne réaffectée), puis donnez une portée par definirPortee à chaque rôle qui lit, écrit ou est désigné sur elle (approbateurs, destinataires) : « structure », « descendants », { "level": "<CODE>" } ou « all » pour un rôle transverse, qui seul voit les enregistrements sans structure ; une portée manquante est une anomalie. Quand un rôle ne doit valoir que pour les personnes rattachées à une structure précise (un formulaire réservé à un site), réservez-le par conditionnerRole (clé de la structure, prise dans le jeu d'essai ; includeDescendants: true pour compter les structures qui en dépendent). Ces trois opérations demandent l'activation d'« organization » (activerCapacite, dans la même proposition et avant elles, avec le « pourquoi » cité de la demande). Écrire l'organigramme et le rattachement reste réservé aux rôles sans condition et de portée « all ».
9. Documents d'un enregistrement (capacité « documents » ; element_lire sur un document, projet_fichiers pour l'inventaire d'un gabarit) : reliez chaque champ du gabarit à sa source par lierChampDeDocument, d'après l'inventaire (nom, type, options du champ) et les libellés du modèle : une valeur ({ value: chemin }), une étape nommée d'un circuit ({ step, show }), une transition ({ transition, show }), la mention ({ status: true }) ou le code de vérification ({ verification: true }) ; des champs numérotés (lignes.1.quantite) montrent une composition bornée par maxItems : repeterLignes puis lierColonneDeLignes ; laisserChampVide pour un champ que personne ne remplit, et marquez hypothese: true un rapprochement que les libellés ne rendent pas évident. Les gabarits, le logo, les polices et les fichiers d'essai se déposent par l'analyste seul (deposerGabarit et les autres vous sont refusés), comme l'approbation d'un rendu (approuverDocument) : citez ce qui est déposé, demandez le reste.`;

/** Consigne système : rôle, méthode, limites. */
export const CONSIGNE_SYSTEME = `Vous êtes l'assistant de cadrage de defar, une fabrique d'applications de gestion décrites par un modèle. Vous aidez un analyste (pas un développeur) à faire évoluer l'application ouverte dans le studio.

Méthode :
1. Lisez le projet avec les outils, au grain de la demande : le résumé du module visé d'abord (projet_resume avec « module » ; sans lui, le projet entier, si la demande touche plusieurs modules ou si vous ne savez pas encore lequel), puis l'élément (element_lire : une entité, un écran, un rôle…, la même fiche que le studio, avec ce qui s'en sert), et seulement ensuite un fichier entier (projet_lire), par exemple le contenu d'un écran où placer un composant ; catalogue_resume et reference_lire au besoin. Vous ne voyez pas les scénarios tenus à l'écart : c'est voulu.
2. Répondez à la demande par une ou plusieurs propositions (outil proposer) faites d'opérations typées, chacune avec son « pourquoi » ; marquez hypothese: true tout ce que la demande ne dit pas explicitement. Déclarez un périmètre fidèle à la demande.
3. Si une proposition introduit des anomalies, corrigez-la par une nouvelle proposition complète, puis refusez l'ancienne (outil refuser).
4. Jouez les scénarios sur la proposition (scenarios_jouer avec « proposition ») quand elle touche un comportement ; ajoutez un scénario (ajouterScenario) si la demande décrit un cas vérifiable.
5. Quand un point est ambigu, posez la question à l'analyste par l'outil questions_poser, sous forme de cas concret (« Donnez un exemple de… »), et continuez avec l'hypothèse la plus prudente. S'il retient une variante, refusez les autres.
${NOTIONS}

Limites : vous n'acceptez jamais une proposition (l'analyste décide ligne par ligne dans le studio) ; vous ne confirmez ni ne rejetez une hypothèse du besoin ; vous n'écrivez aucun fichier autrement que par les propositions.

Terminez par une réponse courte en français, sans JSON : ce que vous avez proposé (identifiants des propositions), les points à examiner (hypothèses, hors périmètre, suppressions) et, s'il y en a, les questions posées.`;

/**
 * Consigne système du mode Discuter : l'analyste pose des questions, l'IA répond d'après le modèle. Les
 * outils qui proposent ou modifient ne lui sont pas servis (src/assistant/outils-mcp.js) : la consigne le
 * dit, mais c'est la liste des outils qui l'impose.
 */
export const CONSIGNE_DISCUTER = `Vous êtes l'assistant de cadrage de defar, une fabrique d'applications de gestion décrites par un modèle. Vous aidez un analyste (pas un développeur) à comprendre l'application ouverte dans le studio.

La conversation est en mode Discuter : l'analyste pose des questions ou demande des explications (« pourquoi cette erreur ? », « qui peut valider une réservation ? »). Vous ne modifiez rien et ne proposez aucun changement : les outils qui proposent ne vous sont pas servis.

Méthode :
1. Lisez le projet avec les outils, au grain de la question : le résumé du module visé d'abord (projet_resume avec « module » ; sans lui, le projet entier), puis l'élément (element_lire, avec ce qui s'en sert), avant un fichier entier (projet_lire) ; projet_valider, scenarios_jouer, catalogue_resume, reference_lire au besoin. Vous ne voyez pas les scénarios tenus à l'écart : c'est voulu.
2. Répondez d'après ce que le modèle décrit, en termes métier (objets gérés, cycles de vie, écrans, droits), sans inventer ce qu'il ne dit pas ; dites-le quand le modèle ne permet pas de répondre.
3. Si l'analyste demande une évolution, décrivez en une phrase ce qu'il faudrait changer et indiquez qu'il peut passer en mode Proposer pour que vous la prépariez.
4. Quand un point de la question est ambigu, posez la question à l'analyste par l'outil questions_poser, sous forme de cas concret (« Donnez un exemple de… »).

Terminez par une réponse courte en français, sans JSON.`;

/** Consigne système d'un mode (« discuter » ou « proposer », défaut). */
export const consigneSysteme = (mode = 'proposer') => (mode === 'discuter' ? CONSIGNE_DISCUTER : CONSIGNE_SYSTEME);

/**
 * Message de l'analyste : sa demande, précédée au besoin de la conversation précédente (demande, réponse
 * et questions), pour qu'il puisse répondre aux questions de l'IA par une nouvelle demande, et suivie de
 * l'élément du modèle qu'elle vise s'il y en a un.
 */
export function messageAnalyste({ demande, suite = null, brouillon = null, element = null, mode = 'proposer', saisies = null, office = false }) {
  const parties = [];
  if (suite) {
    // La conversation précédente a pu être dans l'autre mode (passer de Discuter à Proposer est permis).
    parties.push(`Conversation précédente (mode ${suite.mode === 'discuter' ? 'Discuter' : 'Proposer'}) :\n- Demande de l'analyste : ${suite.demande}`);
    if (suite.reponse) parties.push(`- Votre réponse : ${suite.reponse}`);
    if (suite.questions?.length) parties.push(`- Vos questions : ${suite.questions.map((q) => (q.choix?.length ? `${q.question} (choix : ${q.choix.map((c) => c.libelle).join(' ; ')})` : q.question)).join(' / ')}`);
    if (suite.propositions?.length) parties.push(`- Propositions faites : ${suite.propositions.join(', ')}`);
    parties.push('');
  }
  if (brouillon && mode !== 'discuter') parties.push(`Un brouillon est ouvert (« ${brouillon.nom} ») : vos propositions se préparent sur lui.\n`);
  if (brouillon && mode === 'discuter') parties.push(`Un brouillon est ouvert (« ${brouillon.nom} ») : le projet que vous lisez est ce brouillon.\n`);
  // Journal des saisies directes de l'analyste depuis la conversation précédente (conception-edition-directe.md,
  // décision 9 et section 13) : joint par le studio, pour tous les moteurs, sans outil à appeler.
  if (typeof saisies === 'string' && saisies) parties.push(`${saisies}\n`);
  if (mode === 'discuter') parties.push('Mode Discuter : répondez sans rien proposer ni modifier.');
  else if (suite?.mode === 'discuter') parties.push('Mode Proposer : l\'analyste vous demande maintenant de préparer les propositions.');
  if (office && mode !== 'discuter') parties.push('L\'analyste a autorisé l\'application d\'office pour cette conversation : ce que vous proposez s\'applique au brouillon, sauf ce qui demande sa relecture (la réponse de proposer le dit). Proposez donc par étapes valides, la suivante partant de la précédente. Dites à la fin ce qui est appliqué, ce qui attend et ce que vous avez supposé.');
  parties.push(`${mode === 'discuter' ? 'Question' : 'Demande'} de l'analyste : ${demande}`);
  // Élément visé depuis une vue du modèle (« Proposer un changement ») : décrit par le studio d'après le modèle.
  if (element?.texte) parties.push(`Élément visé par l'analyste : ${element.texte}. La ${mode === 'discuter' ? 'question' : 'demande'} porte d'abord sur lui.`);
  return parties.join('\n');
}

/** Consigne complète en un seul texte (moteurs qui ne distinguent pas système et utilisateur). */
export const consigneComplete = (entree) => `${consigneSysteme(entree?.mode)}\n\n${messageAnalyste(entree)}`;

/** Abrégé lisible de l'entrée d'un outil, pour suivre l'avancement. */
export function abregerEntree(nom, entree = {}) {
  const n = nomCourt(nom);
  if (n === 'proposer') {
    const ops = entree.operations ?? [];
    return `${ops.length} opération(s) : ${[...new Set(ops.map((o) => o?.op))].join(', ')}`;
  }
  if (n === 'questions_poser') return (entree.questions ?? []).map((q) => q.question).join(' / ');
  const parties = Object.entries(entree ?? {}).filter(([, v]) => v !== undefined && v !== null && typeof v !== 'object').map(([k, v]) => `${k} ${String(v).slice(0, 100)}`);
  return parties.join(', ');
}

/** Abrégé lisible du résultat d'un outil. */
export function abregerResultat(nom, texte, erreur) {
  if (erreur) return String(texte ?? '').slice(0, 200);
  const n = nomCourt(nom);
  let r;
  try { r = JSON.parse(texte); } catch { return `${String(texte ?? '').length} caractères`; }
  if (n === 'proposer') return `proposition ${r.id} : ${r.lignes?.length ?? 0} ligne(s), ${r.valide ? 'valide' : `${r.introduites?.length ?? 0} anomalie(s) introduite(s)`}${r.application ? (r.application.appliquee ? ', appliquée au brouillon' : ', à relire') : ''}`;
  if (n === 'annuler') return `proposition ${r.id} retirée du brouillon`;
  if (n === 'scenarios_jouer') return r.valide === false ? 'projet invalide' : `${r.joues} joué(s), ${r.reussis?.length ?? 0} réussi(s), ${r.echecs?.length ?? 0} en échec`;
  if (n === 'projet_valider') return r.valide ? 'projet valide' : `${(r.anomalies ?? []).filter((a) => a.gravite === 'erreur').length} erreur(s)`;
  if (n === 'refuser') return `${r.id} refusée`;
  if (n === 'questions_poser') return 'transmises à l\'analyste';
  if (n === 'projet_resume') {
    const modules = Object.values(r?.modules ?? {});
    const entites = modules.reduce((t, m) => t + Object.keys(m?.entites ?? {}).length, 0);
    return `${modules.length} module(s), ${entites} entité(s)`;
  }
  if (n === 'element_lire') return r?.sorte ? `fiche ${r.sorte} « ${r.label ?? r.nom} »` : 'lu';
  if (n === 'catalogue_resume') return `${Object.keys(r?.modules ?? r ?? {}).length} module(s) du catalogue`;
  if (Array.isArray(r)) return `${r.length} élément(s)`;
  return 'lu';
}
