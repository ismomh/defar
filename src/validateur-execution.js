// Vérifications des blocs qui rendent le modèle exécutable : identité des utilisateurs, clés métier,
// valeurs par défaut calculées, modèles de notification, jeux de données, jeu d'essai (personas) et
// scénarios d'acceptation. Chaque fonction reçoit la vérification en cours (classe Verification de
// validateur.js) et y ajoute ses anomalies.
import { cycleContient } from './cycles.js';
import { CANAL_COURRIEL } from './courriels.js';
import { NOTIFICATIONS_DES_REMPLACEMENTS, NOTIFICATIONS_INTEGREES as MODELES_INTEGRES } from './resolution.js';
import { pointeur } from './anomalies.js';
import { champsDesRangees } from './documents.js';
import { TYPES_CLE, cleCanonique, estDateDuCalendrier } from './cles.js';
import { accesDeLaSource, accesProjet, composantParId, verifierSource } from './validateur-agregats.js';
import { tableauAExporter } from './tableaux-exportes.js';
import { vueDeLEcran } from './vues.js';
import { analyserColonne, analyserTri, estAgrege, listeDe, parcourirChemin, problemeMesure, problemeRegroupement } from './agregats.js';
import { parcourirEcran } from './validateur-ecrans-modeles.js';
import { verifierParametresDuScenario } from './validateur-parametres.js';
import { verifierFichierDEssai } from './validateur-ressources.js';
import { verifierEtapesDeReprise } from './validateur-reprises.js';

/** Notifications produites par le moteur de workflow lui-même, sans modèle dans le projet. */
export const NOTIFICATIONS_INTEGREES = new Set([...Object.keys(MODELES_INTEGRES), ...Object.keys(NOTIFICATIONS_DES_REMPLACEMENTS)]);

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const A_UN = new Set(['manyToOne', 'oneToOne']);

/** Parcourt les opérations d'une expression JSON Logic : visiteur(opérateur, arguments, chemin). */
export function parcourirOperations(expr, visiteur, chemin = []) {
  if (Array.isArray(expr)) { expr.forEach((e, i) => parcourirOperations(e, visiteur, [...chemin, i])); return; }
  if (!estObjet(expr)) return;
  const cles = Object.keys(expr);
  if (cles.length !== 1) return;
  visiteur(cles[0], expr[cles[0]], chemin);
  parcourirOperations(expr[cles[0]], visiteur, [...chemin, cles[0]]);
}

/** Chemins {{…}} d'un modèle de message. */
export function cheminsDuModele(texte) {
  return [...String(texte ?? '').matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((m) => m[1]);
}

const qualifier = (m, ref) => (ref.includes(':') ? ref : `${m.nom}:${ref}`);

/** Entité visée par un membre (relation, ou attribut de type reference) : « module:Entité », sinon null. */
function cibleDuMembre(m, entite, nom) {
  const relation = entite.relations?.[nom];
  if (relation) return { ref: qualifier(m, relation.target), kind: relation.kind, composition: Boolean(relation.composition), maxItems: relation.maxItems };
  const attribut = entite.attributes?.[nom];
  if (attribut?.type === 'reference') return { ref: qualifier(m, attribut.reference), kind: 'manyToOne', composition: false, reference: true };
  return null;
}

/** Entité « module:Entité » dans le projet : { m, entite, nom } ou null. */
function entiteQualifiee(v, ref) {
  const [nomModule, nom] = ref.split(':');
  const m = v.examinable(nomModule);
  const entite = m?.domain?.entities?.[nom];
  return entite ? { m, entite, nom } : null;
}

// ---------------------------------------------------------------- identité

/** auth.user du manifeste : l'entité des utilisateurs et ses attributs d'identification. */
export function verifierIdentite(v) {
  const user = v.app.auth?.user;
  if (!user) return;
  const [nomModule, nomEntite] = user.entity.split(':');
  if (!v.connu(nomModule, '/auth/user/entity')) return;
  const m = v.examinable(nomModule);
  if (!m) return;
  const entite = m.domain.entities[nomEntite];
  if (!entite) {
    v.erreur('reference-inconnue', 'app.json', '/auth/user/entity', `l'entité « ${nomEntite} » n'existe pas dans le module « ${nomModule} »`);
    return;
  }
  const login = entite.attributes?.[user.login];
  if (!login) {
    v.erreur('reference-inconnue', 'app.json', '/auth/user/login', `« ${user.login} » n'est pas un attribut de « ${user.entity} »`);
  } else if (!(login.required && login.unique)) {
    v.erreur('identifiant-non-unique', 'app.json', '/auth/user/login',
      `l'attribut « ${user.login} » identifie les utilisateurs : il doit être obligatoire et unique dans « ${user.entity} »`);
  }
  if (user.email && !entite.attributes?.[user.email]) {
    v.erreur('reference-inconnue', 'app.json', '/auth/user/email', `« ${user.email} » n'est pas un attribut de « ${user.entity} »`);
  }
}

/**
 * Opérateurs currentUser et hasRole dans une expression : le premier suppose une entité des
 * utilisateurs déclarée, le second un rôle du module courant.
 */
export function verifierOperateursDeSession(v, m, expr, fichier, base) {
  parcourirOperations(expr, (op, args, chemin) => {
    if (op === 'currentUser' && !v.app.auth?.user) {
      v.erreur('utilisateur-non-defini', fichier, pointeur(...base, ...chemin),
        "« currentUser » désigne l'utilisateur connecté, mais le manifeste ne dit pas quelle entité représente les utilisateurs (auth.user)");
    }
    if (op === 'hasRole' && m) {
      const role = Array.isArray(args) ? args[0] : args;
      if (typeof role === 'string' && !(m.rolesPresents && !m.roles) && !m.roles?.roles?.[role]) {
        v.erreur('reference-inconnue', fichier, pointeur(...base, ...chemin), `le rôle « ${role} » n'est pas déclaré dans roles.json`);
      }
    }
  });
}

// ---------------------------------------------------------------- domaine

/**
 * Attribut d'état de chaque entité dont un élément typé (workflow) porte le cycle de vie :
 * entité → attribut. Le noyau ne connaît pas le type workflow : il retient tout élément qui déclare
 * une entité et un stateField. Calculé une fois par module et gardé dans son état de vérification.
 */
export function champsEtat(v, m) {
  const etat = v.etat(m);
  if (!etat.champsEtat) {
    etat.champsEtat = new Map();
    for (const f of m.features.values()) {
      for (const { document } of f.elements?.values() ?? []) {
        if (typeof document?.entity === 'string' && typeof document.stateField === 'string') etat.champsEtat.set(document.entity, document.stateField);
      }
    }
  }
  return etat.champsEtat;
}

/** Clés métier, valeurs par défaut calculées, unicité composée, membres jamais renseignables. */
export function verifierDomaineExecution(v, m) {
  const fichier = m.fichiers.domain;
  const etats = champsEtat(v, m); // entité → attribut d'état d'un workflow
  for (const [nomEntite, entite] of Object.entries(m.domain.entities)) {
    const base = ['entities', nomEntite];
    if (entite.key !== undefined) {
      const cle = entite.attributes?.[entite.key];
      if (!cle) {
        v.erreur('reference-inconnue', fichier, pointeur(...base, 'key'), `« ${entite.key} » n'est pas un attribut de « ${nomEntite} »`);
      } else if (!(cle.required && cle.unique) || !TYPES_CLE.includes(cle.type)) {
        v.erreur('cle-invalide', fichier, pointeur(...base, 'key'),
          `la clé métier « ${entite.key} » doit être un attribut obligatoire et unique de type text, integer ou date ; pour désigner autrement les lignes d'un jeu de données (date-heure, plusieurs attributs), donner à chacune un nom _ref`);
      }
    }
    for (const [nom, attribut] of Object.entries(entite.attributes ?? {})) {
      if (nom === 'id') {
        v.erreur('nom-reserve', fichier, pointeur(...base, 'attributes', nom), "« id » est réservé à l'identifiant technique de l'instance");
      }
      if (estObjet(attribut.default) && Object.hasOwn(attribut.default, 'expr')) {
        const chemin = [...base, 'attributes', nom, 'default', 'expr'];
        v.verifierExpression(null, null, attribut.default.expr, fichier, chemin, { nature: 'valeur connue à la création' });
      }
      if (attribut.computed && (attribut.required || attribut.default !== undefined || attribut.unique)) {
        v.erreur('calcule-incoherent', fichier, pointeur(...base, 'attributes', nom),
          `« ${nom} » est calculé : il ne peut être ni obligatoire, ni unique, ni avoir de valeur par défaut`);
      }
      if (attribut.required && attribut.readOnly && attribut.default === undefined && !attribut.computed && etats.get(nomEntite) !== nom) {
        v.avertissement('obligatoire-non-renseignable', fichier, pointeur(...base, 'attributes', nom),
          `« ${nom} » est obligatoire et en lecture seule, sans valeur par défaut : personne ne peut le renseigner`);
      }
    }
    for (const [nom, relation] of Object.entries(entite.relations ?? {})) {
      const chemin = [...base, 'relations', nom];
      if (relation.default !== undefined) {
        if (!A_UN.has(relation.kind)) {
          v.erreur('defaut-invalide', fichier, pointeur(...chemin, 'default'), `seule une relation vers un seul élément peut avoir une valeur par défaut (« ${nom} » est de type ${relation.kind})`);
        }
        v.verifierExpression(null, null, relation.default.expr, fichier, [...chemin, 'default', 'expr'], { nature: 'valeur connue à la création' });
      }
      if (relation.required && relation.readOnly && relation.default === undefined) {
        v.avertissement('obligatoire-non-renseignable', fichier, pointeur(...chemin),
          `« ${nom} » est obligatoire et en lecture seule, sans valeur par défaut : personne ne peut la renseigner`);
      }
    }
    (entite.constraints ?? []).forEach((contrainte, i) => {
      if (contrainte.rule !== 'unique') return;
      contrainte.fields.forEach((champ, j) => {
        const chemin = pointeur(...base, 'constraints', i, 'fields', j);
        if (!v.membre(entite, champ)) {
          v.erreur('reference-inconnue', fichier, chemin, `« ${champ} » n'est ni un attribut ni une relation de « ${nomEntite} »`);
        } else if (entite.relations?.[champ] && !A_UN.has(entite.relations[champ].kind)) {
          v.erreur('unicite-invalide', fichier, chemin, `« ${champ} » est une relation vers plusieurs éléments : elle ne peut pas entrer dans une contrainte d'unicité`);
        }
      });
    });
  }
}

// ---------------------------------------------------------------- notifications

/** Retient qu'un modèle de notification est cité (même si son appelant est par ailleurs en erreur). */
export function noterNotificationUtilisee(v, m, id) {
  (v.etat(m).notificationsUtilisees ??= new Set()).add(id);
}

/** Modèle de notification du module : existence, et compatibilité avec l'entité ou l'événement de l'appelant. */
export function verifierAppelNotification(v, m, id, fichier, chemin, { entity = null, event = null } = {}) {
  noterNotificationUtilisee(v, m, id);
  if (m.notificationsPresentes && !m.notifications) return; // fichier invalide : déjà signalé
  const def = m.notifications?.notifications?.[id];
  if (!def) {
    v.erreur('notification-inconnue', fichier, chemin, `le modèle de notification « ${id} » n'est pas déclaré dans notifications.json du module`);
    return;
  }
  if (def.entity && !m.domain?.entities?.[def.entity]) return; // entité du modèle inconnue : déjà signalé sur notifications.json
  if (entity && def.entity !== entity) {
    v.erreur('notification-incompatible', fichier, chemin,
      def.entity ? `le modèle « ${id} » porte sur « ${def.entity} », pas sur « ${entity} »` : `le modèle « ${id} » porte sur l'événement « ${def.event} », pas sur l'entité « ${entity} »`);
  }
  if (event && def.event !== event) {
    v.erreur('notification-incompatible', fichier, chemin,
      def.event ? `le modèle « ${id} » porte sur l'événement « ${def.event} », pas sur « ${event} »` : `le modèle « ${id} » porte sur l'entité « ${def.entity} », pas sur l'événement « ${event} »`);
  }
}

/**
 * notifications.json : entité ou événement, chemins des messages, écran. Les modèles cités le sont
 * par les workflows (validateur de leur type) et par les abonnements (verifierAbonnements).
 */
export function verifierNotifications(v, m) {
  const doc = m.notifications;
  if (!doc) return;
  const fichier = m.fichiers.notifications;
  const utilisees = v.etat(m).notificationsUtilisees ?? new Set();
  for (const [id, def] of Object.entries(doc.notifications)) {
    const base = ['notifications', id];
    let verifierChemin = null;
    if (def.entity) {
      const entite = m.domain.entities[def.entity];
      if (!entite) {
        v.erreur('reference-inconnue', fichier, pointeur(...base, 'entity'), `l'entité « ${def.entity} » n'existe pas dans le module « ${m.nom} »`);
      } else {
        verifierChemin = (chemin) => v.problemeDeChemin(m, entite, def.entity, chemin);
      }
    } else {
      const evenement = v.resoudreEvenement(m, def.event, fichier, pointeur(...base, 'event'));
      if (evenement) {
        verifierChemin = (chemin) => (Object.hasOwn(evenement.payload ?? {}, chemin) ? null : `« ${chemin} » n'est pas un champ de la charge utile de « ${def.event} » (${Object.keys(evenement.payload ?? {}).join(', ') || 'charge utile vide'})`);
      }
    }
    if (verifierChemin) {
      for (const partie of ['subject', 'body']) {
        for (const chemin of cheminsDuModele(def[partie])) {
          const probleme = verifierChemin(chemin);
          if (probleme) v.erreur('reference-inconnue', fichier, pointeur(...base, partie), `${probleme} ({{${chemin}}})`);
        }
      }
    }
    if (def.screen) {
      const ecrans = v.ecrans(m);
      if (ecrans && !ecrans.has(def.screen)) {
        v.erreur('ecran-introuvable', fichier, pointeur(...base, 'screen'), `l'écran « ${def.screen} » n'existe dans aucune fonctionnalité du module`);
      }
    }
    if (v.etat(m).transitionsCompletes && !utilisees.has(id)) {
      v.avertissement('notification-inutilisee', fichier, pointeur(...base), `le modèle de notification « ${id} » n'est cité par aucun workflow ni abonnement`);
    }
  }
}

// ---------------------------------------------------------------- jeux de données

/**
 * Index des lignes de tous les jeux de données du projet :
 *   parCle : « module:Entité » → Map clé métier → { kind, fichier } ;
 *   refs : nom (_ref) → { entite: « module:Entité », kind, fichier }.
 */
export function indexerDonnees(v) {
  const parCle = new Map();
  const refs = new Map();
  const lignes = new Map(); // « module:Entité » → [ligne, …]
  let complet = true;
  const indexer = (ref, entite, nomEntite, rows, kind, fichier, base) => {
    if (!parCle.has(ref)) parCle.set(ref, new Map());
    if (!lignes.has(ref)) lignes.set(ref, []);
    rows.forEach((ligne, i) => {
      lignes.get(ref).push(ligne);
      const chemin = pointeur(...base, 'rows', i);
      if (entite.key && ligne[entite.key] !== undefined) {
        const cle = cleCanonique(entite.attributes?.[entite.key]?.type, ligne[entite.key]) ?? String(ligne[entite.key]);
        if (parCle.get(ref).has(cle)) {
          v.erreur('cle-en-double', fichier, chemin, `une autre ligne de « ${nomEntite} » a déjà la clé « ${cle} » (${parCle.get(ref).get(cle).fichier})`);
        } else {
          parCle.get(ref).set(cle, { kind, fichier });
        }
      }
      if (ligne._ref !== undefined) {
        if (refs.has(ligne._ref)) {
          v.erreur('nom-en-double', fichier, pointeur(...base, 'rows', i, '_ref'), `le nom « ${ligne._ref} » désigne déjà une autre ligne (${refs.get(ligne._ref).fichier})`);
        } else {
          refs.set(ligne._ref, { entite: ref, kind, fichier });
        }
      }
    });
  };
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom)) { complet = false; continue; }
    for (const { document, fichier } of m.data.values()) {
      if (!document) { complet = false; continue; }
      const entite = m.domain.entities[document.entity];
      if (!entite) continue;
      indexer(`${m.nom}:${document.entity}`, entite, document.entity, document.rows, document.kind, fichier, []);
    }
  }
  // Données propres au jeu d'essai (trial.json) : des lignes d'essai pour n'importe quelle entité du projet.
  const essai = v.projet.trial;
  if (essai && !essai.document) complet = false;
  (essai?.document?.data ?? []).forEach((jeu, j) => {
    const trouvee = entiteQualifiee(v, jeu.entity);
    if (!trouvee) { if (!v.examinable(jeu.entity.split(':')[0])) complet = false; return; }
    indexer(jeu.entity, trouvee.entite, jeu.entity, jeu.rows, 'sample', essai.fichier, ['data', j]);
  });
  v.donnees = { parCle, refs, lignes, complet };
  return v.donnees;
}

const TYPES_NOMBRE = new Set(['integer', 'decimal', 'amount']);
const TYPES_TEXTE = new Set(['text', 'email', 'phone', 'url', 'date', 'datetime', 'time']);
const FORMATS = {
  date: /^\d{4}-\d{2}-\d{2}$/,
  datetime: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/,
  time: /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/,
};

/**
 * Vérifie les valeurs d'une ligne (jeu de données, given ou with d'un scénario) contre une entité.
 * options : complet (les membres obligatoires doivent être présents), kind (seed : ne cite que des
 * lignes seed), noms (noms d'instances du scénario : nom → « module:Entité »), chemins (les clés
 * peuvent traverser des relations : valeurs attendues d'un scénario).
 */
export function verifierLigne(v, m, nomEntite, entite, ligne, fichier, base, options = {}) {
  const { complet = false, kind = 'sample', noms = null, chemins = false, etat = null } = options;
  const donnees = v.donnees;
  const enumerations = m.domain.enums ?? {};
  for (const [cle, valeur] of Object.entries(ligne)) {
    if (cle === '_ref') continue;
    const chemin = pointeur(...base, cle);
    if (cle.includes('.')) {
      if (!chemins) { v.erreur('reference-inconnue', fichier, chemin, `« ${cle} » : un chemin à travers une relation n'est permis que dans les valeurs attendues`); continue; }
      const probleme = v.problemeDeChemin(m, entite, nomEntite, cle);
      if (probleme) v.erreur('reference-inconnue', fichier, chemin, probleme);
      continue;
    }
    if (!v.membre(entite, cle)) {
      v.erreur('reference-inconnue', fichier, chemin, `« ${cle} » n'est ni un attribut ni une relation de « ${nomEntite} »`);
      continue;
    }
    if (valeur === null) continue;
    const attribut = entite.attributes?.[cle];
    const cible = cibleDuMembre(m, entite, cle);
    if (cible) {
      verifierValeurLiee(v, m, cible, valeur, fichier, [...base, cle], { kind, noms, donnees, fichiers: options.fichiers });
      continue;
    }
    // Fichier d'essai (ressource) d'un attribut file ou image : docs/conception-documents.md, section 6 (« Fichiers d'essai »).
    if ((attribut.type === 'file' || attribut.type === 'image') && options.fichiers) {
      verifierFichierDEssai(v, attribut, cle, valeur, fichier, chemin, options.fichiers);
      continue;
    }
    if (attribut.type === 'enum') {
      const def = enumerations[attribut.enum];
      const codes = def ? (Array.isArray(def) ? def : def.values.map((x) => x.code)) : null;
      if (codes && !codes.includes(valeur)) v.erreur('valeur-invalide', fichier, chemin, `« ${valeur} » n'est pas une valeur de l'énumération « ${attribut.enum} » (${codes.join(', ')})`);
    } else if (TYPES_NOMBRE.has(attribut.type)) {
      if (typeof valeur !== 'number' || (attribut.type === 'integer' && !Number.isInteger(valeur))) v.erreur('valeur-invalide', fichier, chemin, `« ${cle} » attend un nombre${attribut.type === 'integer' ? ' entier' : ''}`);
    } else if (attribut.type === 'boolean') {
      if (typeof valeur !== 'boolean') v.erreur('valeur-invalide', fichier, chemin, `« ${cle} » attend true ou false`);
    } else if (TYPES_TEXTE.has(attribut.type)) {
      if (typeof valeur !== 'string') v.erreur('valeur-invalide', fichier, chemin, `« ${cle} » attend un texte`);
      else if (FORMATS[attribut.type] && !FORMATS[attribut.type].test(valeur)) {
        const exemples = { date: '2027-01-11', datetime: '2027-01-11T09:00', time: '09:00' };
        v.erreur('valeur-invalide', fichier, chemin, `« ${valeur} » n'est pas une valeur de type ${attribut.type} (ex. ${exemples[attribut.type]})`);
      } else if ((attribut.type === 'date' || attribut.type === 'datetime') && !estDateDuCalendrier(valeur.slice(0, 10))) {
        v.erreur('valeur-invalide', fichier, chemin, `« ${valeur} » n'est pas une date du calendrier`);
      }
    }
  }
  if (!complet) return;
  for (const [nom, attribut] of Object.entries(entite.attributes ?? {})) {
    if (attribut.required && attribut.default === undefined && !attribut.computed && nom !== etat && ligne[nom] === undefined) {
      v.erreur('valeur-manquante', fichier, pointeur(...base), `« ${nom} » est obligatoire pour « ${nomEntite} »`);
    }
  }
  for (const [nom, relation] of Object.entries(entite.relations ?? {})) {
    if (relation.required && A_UN.has(relation.kind) && ligne[nom] === undefined && !(relation.default && options.defauts)) {
      v.erreur('valeur-manquante', fichier, pointeur(...base), `« ${nom} » est obligatoire pour « ${nomEntite} »`);
    }
  }
}

/** Valeur d'une relation : clé métier de la cible, { ref: nom }, ou liste (relation vers plusieurs éléments). */
function verifierValeurLiee(v, m, cible, valeur, fichier, base, { kind, noms, donnees, fichiers }) {
  const chemin = pointeur(...base);
  const plusieurs = !A_UN.has(cible.kind);
  if (plusieurs !== Array.isArray(valeur)) {
    v.erreur('valeur-invalide', fichier, chemin, plusieurs ? 'une relation vers plusieurs éléments attend une liste' : 'une relation vers un seul élément attend une clé ou { "ref": nom }');
    return;
  }
  // Une liste plus longue que sa borne (maxItems), dans un jeu de données. Un scénario peut l'écrire : pour voir la
  // saisie refusée (with), ou pour partir d'une liste d'avant la borne (given).
  if (!noms && cible.maxItems !== undefined && valeur.length > cible.maxItems) {
    v.erreur('valeur-invalide', fichier, chemin, `${valeur.length} lignes : ${cible.maxItems} au plus (maxItems)`);
  }
  const resolue = entiteQualifiee(v, cible.ref);
  const verifierUne = (une, cheminUne) => {
    if (cible.composition && estObjet(une) && !Object.hasOwn(une, 'ref')) {
      if (resolue) verifierLigne(v, resolue.m, resolue.nom, resolue.entite, une, fichier, cheminUne, { kind, noms, fichiers });
      return;
    }
    if (estObjet(une)) {
      if (Object.keys(une).length !== 1 || typeof une.ref !== 'string') {
        v.erreur('valeur-invalide', fichier, pointeur(...cheminUne), 'une instance se désigne par sa clé métier ou par { "ref": nom }');
        return;
      }
      const connue = noms?.get(une.ref) ?? donnees?.refs.get(une.ref)?.entite;
      if (!connue) {
        if (donnees?.complet !== false) v.erreur('instance-inconnue', fichier, pointeur(...cheminUne), `aucune instance ne porte le nom « ${une.ref} »`);
      } else if (connue !== cible.ref) {
        v.erreur('valeur-invalide', fichier, pointeur(...cheminUne), `« ${une.ref} » est une instance de « ${connue} », pas de « ${cible.ref} »`);
      }
      return;
    }
    if (!resolue) return; // module cible non disponible
    if (cible.reference && !resolue.entite.referenceList) return; // déjà signalé sur l'attribut du domaine
    if (!resolue.entite.key) {
      v.erreur('cle-absente', fichier, pointeur(...cheminUne), `« ${cible.ref} » n'a pas de clé métier (key) : désigner l'instance par { "ref": nom }`);
      return;
    }
    const trouvee = donnees?.parCle.get(cible.ref)?.get(cleCanonique(resolue.entite.attributes?.[resolue.entite.key]?.type, une) ?? String(une));
    if (!trouvee) {
      if (donnees?.complet !== false) v.erreur('instance-inconnue', fichier, pointeur(...cheminUne), `aucune ligne de « ${cible.ref} » n'a la clé « ${une} » dans les jeux de données`);
    } else if (kind === 'seed' && trouvee.kind !== 'seed') {
      v.erreur('donnee-de-reference-incoherente', fichier, pointeur(...cheminUne),
        `une donnée de référence (seed) ne peut pas citer une ligne du jeu d'essai (« ${une} », ${trouvee.fichier})`);
    }
  };
  if (plusieurs) valeur.forEach((une, i) => verifierUne(une, [...base, i]));
  else verifierUne(valeur, base);
}

/** data/<nom>.json : entité, valeurs de chaque ligne. */
export function verifierDonnees(v, m) {
  const etats = champsEtat(v, m);
  for (const { document, fichier } of m.data.values()) {
    if (!document) continue;
    const entite = m.domain.entities[document.entity];
    if (!entite) {
      v.erreur('reference-inconnue', fichier, '/entity', `l'entité « ${document.entity} » n'existe pas dans le module « ${m.nom} »`);
      continue;
    }
    if (document.kind === 'seed' && !entite.key) {
      v.erreur('cle-absente', fichier, '/entity', `« ${document.entity} » n'a pas de clé métier (key) : ses données de référence ne pourraient pas être mises à jour`);
    }
    document.rows.forEach((ligne, i) => {
      // Fichiers d'essai : une ligne d'essai (sample) les cite par un chemin relatif au module ; une donnée de
      // référence (seed), qui entre dans le modèle livré, n'en cite jamais.
      const fichiers = document.kind === 'seed' ? { refus: 'une donnée de référence (seed) entre dans l\'application livrée : elle ne cite pas de fichier d\'essai' } : { base: `modules/${m.nom}/`, origine: m.origine };
      verifierLigne(v, m, document.entity, entite, ligne, fichier, ['rows', i], { complet: true, kind: document.kind, etat: etats.get(document.entity), fichiers });
    });
  }
}

// ---------------------------------------------------------------- jeu d'essai

/** trial.json : rôles applicatifs des personas, et lien avec l'entité des utilisateurs. */
export function verifierEssai(v) {
  const essai = v.projet.trial;
  if (!essai?.document) return;
  const { fichier } = essai;
  const rolesApp = v.app.roles ?? {};
  // Entité des utilisateurs introuvable ou login inconnu : déjà signalé sur app.json, les logins ne se vérifient pas.
  // (Module des utilisateurs non disponible, sans catalogue : les logins se vérifient en partie.)
  const declare = v.app.auth?.user;
  const moduleUtilisateurs = declare ? v.examinable(declare.entity.split(':')[0]) : null;
  const entiteUtilisateurs = declare ? entiteQualifiee(v, declare.entity) : null;
  const inconnue = moduleUtilisateurs && !entiteUtilisateurs?.entite.attributes?.[declare.login];
  const user = declare && !inconnue ? declare : null;
  const lignesUtilisateurs = user ? v.donnees?.lignes.get(user.entity) : null;
  const rolesCouverts = new Set();
  const logins = new Map();
  for (const [nom, persona] of Object.entries(essai.document.personas)) {
    persona.roles.forEach((role, i) => {
      rolesCouverts.add(role);
      if (!rolesApp[role]) {
        v.erreur('role-applicatif-inconnu', fichier, pointeur('personas', nom, 'roles', i),
          `« ${role} » n'est pas un rôle applicatif du manifeste (${Object.keys(rolesApp).join(', ') || 'aucun'})`);
      }
    });
    if (!user) continue;
    if (persona.login === undefined) {
      v.erreur('persona-sans-utilisateur', fichier, pointeur('personas', nom),
        `le persona « ${nom} » n'a pas de login : il ne correspond à aucune instance de « ${user.entity} »`);
      continue;
    }
    if (logins.has(persona.login)) {
      v.erreur('login-en-double', fichier, pointeur('personas', nom, 'login'), `le login « ${persona.login} » est déjà celui du persona « ${logins.get(persona.login)} »`);
    }
    logins.set(persona.login, nom);
    if (v.donnees?.complet && !(lignesUtilisateurs ?? []).some((l) => String(l[user.login]) === persona.login)) {
      v.erreur('persona-sans-utilisateur', fichier, pointeur('personas', nom, 'login'),
        `aucune ligne de « ${user.entity} » n'a « ${user.login} » = « ${persona.login} » dans les jeux de données`);
    }
  }
  verifierDonneesDEssai(v, essai);
  for (const role of Object.keys(rolesApp)) {
    if (!rolesCouverts.has(role)) {
      v.avertissement('role-sans-persona', fichier, '/personas', `aucun persona n'a le rôle applicatif « ${role} » : il ne sera pas essayé`);
    }
  }
}

/**
 * Données propres du jeu d'essai (data de trial.json) : chaque entité existe dans un module du projet
 * (catalogue compris), chaque ligne est complète et cohérente avec elle, comme une ligne de data/*.json.
 */
function verifierDonneesDEssai(v, essai) {
  const { fichier } = essai;
  (essai.document.data ?? []).forEach((jeu, j) => {
    const [nomModule, nomEntite] = jeu.entity.split(':');
    if (!v.modules.has(nomModule)) {
      v.erreur('reference-inconnue', fichier, pointeur('data', j, 'entity'), `« ${nomModule} » n'est pas un module du projet (${[...v.modules.keys()].join(', ')})`);
      return;
    }
    const m = v.examinable(nomModule);
    if (!m) return; // module du catalogue non fourni : ses entités ne se vérifient pas
    const entite = m.domain?.entities?.[nomEntite];
    if (!entite) {
      v.erreur('reference-inconnue', fichier, pointeur('data', j, 'entity'), `l'entité « ${nomEntite} » n'existe pas dans le module « ${nomModule} »`);
      return;
    }
    const etat = champsEtat(v, m).get(nomEntite);
    jeu.rows.forEach((ligne, i) => {
      verifierLigne(v, m, nomEntite, entite, ligne, fichier, ['data', j, 'rows', i], { complet: true, kind: 'sample', etat, fichiers: { base: '', origine: 'local' } });
    });
  });
}

// ---------------------------------------------------------------- scénarios

const ACTIONS = ['create', 'update', 'delete', 'transition', 'read', 'list', 'aggregate', 'calendar', 'export', 'validate', 'wait', 'emit', 'setting', 'replace'];

/** scenarios.json de chaque fonctionnalité : personas, instances, entités, transitions, attentes. */
export function verifierScenarios(v, m) {
  const ids = new Map();
  const couverts = (v.etat(m).couverts ??= new Set());
  const personas = v.projet.trial?.document?.personas ?? null;
  const transitions = v.etat(m).transitions ?? new Map();
  for (const [nomFeature, f] of m.features) {
    const doc = f.scenarios?.document;
    if (!doc) continue;
    const { fichier } = f.scenarios;
    if (!v.projet.trial) {
      v.erreur('jeu-d-essai-absent', fichier, '/scenarios', "des scénarios sont décrits, mais le projet n'a pas de jeu d'essai (trial.json) : il manque les personas");
    }
    doc.scenarios.forEach((scenario, i) => {
      const base = ['scenarios', i];
      if (ids.has(scenario.id)) {
        v.erreur('scenario-en-double', fichier, pointeur(...base, 'id'), `le scénario « ${scenario.id} » est déjà décrit dans la fonctionnalité « ${ids.get(scenario.id)} »`);
      } else {
        ids.set(scenario.id, nomFeature);
      }
      (scenario.covers ?? []).forEach((element, j) => {
        couverts.add(element);
        const probleme = elementInconnu(v, m, element);
        if (probleme) v.erreur('reference-inconnue', fichier, pointeur(...base, 'covers', j), probleme);
      });
      // Paramètres applicatifs : valeurs du scénario et étapes setting (validateur-parametres.js).
      verifierParametresDuScenario(v, m, scenario, fichier, base);
      // Reprises de données : étapes import et leur fichier d'import d'essai (validateur-reprises.js).
      verifierEtapesDeReprise(v, m, scenario, fichier, base);

      // Instances connues du scénario : celles du jeu d'essai, de given, puis des étapes create.
      const noms = new Map([...(v.donnees?.refs ?? [])].map(([nom, r]) => [nom, r.entite]));
      const nommer = (nom, entite, chemin) => {
        if (noms.has(nom)) v.erreur('nom-en-double', fichier, chemin, `le nom « ${nom} » désigne déjà une autre instance`);
        else noms.set(nom, entite);
      };
      (scenario.given ?? []).forEach((jeu, j) => {
        const resolue = v.resoudreEntite(m, jeu.entity, fichier, pointeur(...base, 'given', j, 'entity'));
        if (!resolue?.entite) return;
        const proprietaire = resolue.locale ? m : v.examinable(jeu.entity.split(':')[0]);
        jeu.rows.forEach((ligne, k) => {
          if (ligne._ref) nommer(ligne._ref, qualifier(m, jeu.entity), pointeur(...base, 'given', j, 'rows', k, '_ref'));
        });
        jeu.rows.forEach((ligne, k) => {
          verifierLigne(v, proprietaire, resolue.nom, resolue.entite, ligne, fichier, [...base, 'given', j, 'rows', k], { noms, fichiers: { refus: 'la situation de départ d\'un scénario (given) ne cite pas de fichier d\'essai : citez-le dans un jeu de données du module (data/*.json) ou de trial.json' } });
        });
      });

      /** Entité d'une instance désignée par une étape : { m, entite, nom, ref } ou null. */
      const cibler = (cible, chemin) => {
        let ref;
        if (typeof cible === 'string') {
          ref = noms.get(cible);
          if (!ref) {
            if (v.donnees?.complet !== false) v.erreur('instance-inconnue', fichier, chemin, `aucune instance ne porte le nom « ${cible} » à cette étape`);
            return null;
          }
        } else {
          const resolue = v.resoudreEntite(m, cible.entity, fichier, chemin);
          if (!resolue?.entite) return null;
          ref = qualifier(m, cible.entity);
          if (!resolue.entite.key) {
            v.erreur('cle-absente', fichier, chemin, `« ${cible.entity} » n'a pas de clé métier (key)`);
          } else if (v.donnees?.complet && !v.donnees.parCle.get(ref)?.has(cleCanonique(resolue.entite.attributes?.[resolue.entite.key]?.type, cible.key) ?? String(cible.key))) {
            v.erreur('instance-inconnue', fichier, chemin, `aucune ligne de « ${cible.entity} » n'a la clé « ${cible.key} » dans les jeux de données`);
          }
        }
        const trouvee = entiteQualifiee(v, ref);
        return trouvee ? { ...trouvee, ref } : null;
      };

      scenario.steps.forEach((etape, j) => {
        const cheminEtape = [...base, 'steps', j];
        const action = ACTIONS.find((a) => etape[a] !== undefined);
        if (etape.as !== undefined) {
          if (personas && !personas[etape.as]) {
            v.erreur('persona-inconnu', fichier, pointeur(...cheminEtape, 'as'), `« ${etape.as} » n'est pas un persona du jeu d'essai (${Object.keys(personas).join(', ')})`);
          }
        } else if (action !== 'wait' && action !== 'emit') {
          v.erreur('persona-manquant', fichier, pointeur(...cheminEtape), `l'étape ne dit pas qui agit (as)`);
        }
        const attendu = etape.expect ?? {};
        let visee = null; // instance sur laquelle portent with et expect
        const verifierValeurs = (valeurs, chemin, options) => {
          if (valeurs && visee) verifierLigne(v, visee.m, visee.nom, visee.entite, valeurs, fichier, chemin, { noms, ...options });
        };

        if (action === 'create' || action === 'list') {
          const resolue = v.resoudreEntite(m, etape[action], fichier, pointeur(...cheminEtape, action));
          if (resolue?.entite) {
            const ref = qualifier(m, etape[action]);
            visee = { ...entiteQualifiee(v, ref), ref };
            if (action === 'create' && etape.name) nommer(etape.name, ref, pointeur(...cheminEtape, 'name'));
            if (action === 'create' && etape.transition !== undefined && visee.m === m) v.verifierTransition(m, visee.nom, etape.transition, fichier, pointeur(...cheminEtape, 'transition'));
          }
        } else if (action === 'update' || action === 'delete' || action === 'read') {
          visee = cibler(etape[action], pointeur(...cheminEtape, action));
        } else if (action === 'transition') {
          if (etape.on === undefined) {
            v.erreur('cible-manquante', fichier, pointeur(...cheminEtape), 'une transition porte sur une instance : il manque on');
          } else {
            visee = cibler(etape.on, pointeur(...cheminEtape, 'on'));
            if (visee && visee.m === m) v.verifierTransition(m, visee.nom, etape.transition, fichier, pointeur(...cheminEtape, 'transition'));
          }
        } else if (action === 'emit') {
          const evenement = v.resoudreEvenement(m, etape.emit, fichier, pointeur(...cheminEtape, 'emit'), { sansUses: true });
          if (evenement && etape.with) {
            for (const champ of Object.keys(etape.with)) {
              if (!Object.hasOwn(evenement.payload, champ)) {
                v.erreur('reference-inconnue', fichier, pointeur(...cheminEtape, 'with', champ), `« ${champ} » n'est pas un champ de la charge utile de « ${etape.emit} »`);
              }
            }
          }
          if (etape.on !== undefined) cibler(etape.on, pointeur(...cheminEtape, 'on'));
          // Un événement qui lance une action part d'une fiche (validateur-actions.js).
          else (v.emissionsSansFiche ??= []).push({ evenement: qualifier(m, etape.emit), fichier, chemin: pointeur(...cheminEtape, 'emit') });
        }
        if (action !== 'emit' && action !== 'validate') verifierValeurs(etape.with, [...cheminEtape, 'with']);

        if (action === 'aggregate') verifierEtapeAgregat(v, m, etape.aggregate, fichier, [...cheminEtape, 'aggregate']);
        if (action === 'calendar') verifierEtapeCalendrier(v, m, etape.calendar, fichier, [...cheminEtape, 'calendar']);
        if (action === 'export') verifierEtapeExport(v, m, etape.export, fichier, [...cheminEtape, 'export']);
        if (action === 'replace') {
          for (const cle of ['by', 'for']) {
            const nom = etape.replace[cle];
            if (nom !== undefined && personas && !personas[nom]) v.erreur('persona-inconnu', fichier, pointeur(...cheminEtape, 'replace', cle), `« ${nom} » n'est pas un persona du jeu d'essai`);
          }
          (etape.replace.modules ?? []).forEach((nom, k) => {
            if (!v.projet.modules.has(nom)) v.erreur('reference-inconnue', fichier, pointeur(...cheminEtape, 'replace', 'modules', k), `« ${nom} » n'est pas un module du projet`);
          });
        }
        if (action === 'validate') {
          const nomEntite = verifierEtapeValidation(v, m, etape.validate, fichier, [...cheminEtape, 'validate']);
          if (etape.on !== undefined) visee = cibler(etape.on, pointeur(...cheminEtape, 'on'));
          else if (nomEntite) {
            // L'écran peut porter sur une entité supprimée : c'est lui qui le signale.
            const trouvee = entiteQualifiee(v, qualifier(m, nomEntite));
            visee = trouvee ? { ...trouvee, ref: qualifier(m, nomEntite) } : null;
          }
          verifierValeurs(etape.with, [...cheminEtape, 'with']);
        }
        if (etape.screen !== undefined) {
          const ecran = v.ecrans(m)?.get(etape.screen);
          if (v.ecrans(m) && !ecran) {
            v.erreur('ecran-introuvable', fichier, pointeur(...cheminEtape, 'screen'), `l'écran « ${etape.screen} » n'existe dans aucune fonctionnalité du module`);
          } else if (ecran?.document && etape.view !== undefined && !vueDeLEcran(ecran.document.content, etape.view)) {
            v.erreur('vue-introuvable', fichier, pointeur(...cheminEtape, 'view'), `aucune liste de l'écran « ${etape.screen} » ne déclare la vue « ${etape.view} » (views)`);
          }
        }
        if (etape.filter !== undefined) {
          v.verifierAppelRegle(m, etape.filter, fichier, pointeur(...cheminEtape, 'filter'), { usages: new Set(['filter']), entite: visee?.m === m ? visee.nom : null });
        }

        // Attentes.
        const cheminAttendu = [...cheminEtape, 'expect'];
        verifierValeurs(attendu.values, [...cheminAttendu, 'values'], { chemins: true });
        for (const cle of ['can', 'cannot']) {
          (attendu[cle] ?? []).forEach((nom, k) => {
            if (nom === 'update' || nom === 'delete' || !visee || visee.m !== m) return;
            v.verifierTransition(m, visee.nom, nom, fichier, pointeur(...cheminAttendu, cle, k));
          });
        }
        (attendu.hidden ?? []).forEach((nom, k) => {
          if (visee && !v.membre(visee.entite, nom)) {
            v.erreur('reference-inconnue', fichier, pointeur(...cheminAttendu, 'hidden', k), `« ${nom} » n'est ni un attribut ni une relation de « ${visee.nom} »`);
          }
        });
        (attendu.awaiting ?? []).forEach((nom, k) => {
          if (personas && !personas[nom]) v.erreur('persona-inconnu', fichier, pointeur(...cheminAttendu, 'awaiting', k), `« ${nom} » n'est pas un persona du jeu d'essai`);
        });
        // Constat history : personas, transitions, circuits, étapes et états de l'entité observée, valeurs comme
        // celles d'une étape.
        if (attendu.history !== undefined) verifierConstatHistorique(v, m, attendu.history, visee, { fichier, personas, cheminAttendu, verifierValeurs });
        if (attendu.changes !== undefined) verifierConstatModifications(v, m, attendu.changes, visee, { fichier, personas, cheminAttendu });
        if (attendu.document !== undefined) verifierConstatDocument(v, attendu.document, visee, { fichier, personas, cheminAttendu });
        // Spécimen de signature (renderOnly) : jamais écrit ni lu par une étape, sauf par les constats de l'observation.
        if (visee?.entite && etape.with) {
          for (const nom of Object.keys(etape.with)) {
            if (visee.entite.attributes?.[nom]?.renderOnly) {
              v.erreur('specimen-lu-hors-rendu', fichier, pointeur(...cheminEtape, 'with', nom), `« ${nom} » est un spécimen de signature (renderOnly) : une étape de scénario ne le cite pas (citez l'image dans un jeu de données)`);
            }
          }
        }
        for (const cle of ['contains', 'excludes']) {
          (attendu[cle] ?? []).forEach((cible, k) => cibler(cible, pointeur(...cheminAttendu, cle, k)));
        }
        for (const cle of ['notified', 'emailed']) {
          (attendu[cle] ?? []).forEach((n, k) => {
            if (personas && !personas[n.to]) v.erreur('persona-inconnu', fichier, pointeur(...cheminAttendu, cle, k, 'to'), `« ${n.to} » n'est pas un persona du jeu d'essai`);
            if (NOTIFICATIONS_INTEGREES.has(n.template) || (m.notificationsPresentes && !m.notifications)) return;
            const def = m.notifications?.notifications?.[n.template];
            if (!def) {
              v.erreur('notification-inconnue', fichier, pointeur(...cheminAttendu, cle, k, 'template'),
                `le modèle de notification « ${n.template} » n'est pas déclaré dans notifications.json du module`);
            } else if (cle === 'emailed' && !(def.channels ?? []).includes(CANAL_COURRIEL)) {
              v.erreur('courriel-sans-canal', fichier, pointeur(...cheminAttendu, cle, k, 'template'),
                `le modèle de notification « ${n.template} » ne porte pas le canal email : il ne donne jamais de courriel`);
            }
          });
        }
        (attendu.emitted ?? []).forEach((nom, k) => v.resoudreEvenement(m, nom, fichier, pointeur(...cheminAttendu, 'emitted', k), { sansUses: true }));
      });
    });
    void transitions;
  }
}

/**
 * Constat document d'une étape (docs/scenarios.md, « Documents ») : name désigne un document de l'entité observée
 * (« nom » de son module, ou « module:nom ») ; chaque champ cité est un champ lié ou laissé vide du document ; une
 * valeur { persona } (ou { by: { persona } } d'une signature) cite un persona du jeu d'essai.
 */
function verifierConstatDocument(v, constat, visee, { fichier, personas, cheminAttendu }) {
  const base = [...cheminAttendu, 'document'];
  if (!visee) {
    v.erreur('cible-manquante', fichier, pointeur(...base), 'un constat document porte sur une instance observée');
    return;
  }
  const [nomModule, nom] = constat.name.includes(':') ? constat.name.split(':') : [visee.m.nom, constat.name];
  const mDoc = v.examinable(nomModule);
  const d = mDoc?.documents?.documents?.[nom];
  // Entité du document inconnue : déjà signalée sur documents.json, pas de cascade dans les scénarios.
  if (d && !mDoc.domain?.entities?.[d.entity]) return;
  if (!d || nomModule !== visee.m.nom || d.entity !== visee.nom) {
    v.erreur('reference-inconnue', fichier, pointeur(...base, 'name'), `« ${constat.name} » n'est pas un document de « ${visee.nom} »`);
    return;
  }
  const desRangees = new Set(champsDesRangees(d).map((c) => c.nom)); // « lignes.1.designation » (rows)
  for (const [champ, valeur] of Object.entries(constat.fields ?? {})) {
    if (!Object.hasOwn(d.fields ?? {}, champ) && !desRangees.has(champ) && !(d.blank ?? []).includes(champ)) {
      v.erreur('reference-inconnue', fichier, pointeur(...base, 'fields', champ), `« ${champ} » n'est ni un champ lié ni un champ laissé vide du document « ${nom} »`);
      continue;
    }
    const persona = valeur?.persona ?? valeur?.by?.persona;
    if (typeof persona === 'string' && personas && !personas[persona]) {
      v.erreur('persona-inconnu', fichier, pointeur(...base, 'fields', champ), `« ${persona} » n'est pas un persona du jeu d'essai`);
    }
    if (valeur?.resolves !== undefined && !d.fields?.[champ]?.verification) {
      v.erreur('valeur-invalide', fichier, pointeur(...base, 'fields', champ), `{ "resolves": true } ne vaut que pour un champ de source verification`);
    }
  }
}

/**
 * Constat history d'une étape (chantier 18 ; docs/scenarios.md, « Historique ») : by.persona est un persona ; pour
 * l'entité observée, quand elle est du module : elle a un cycle de vie (historique-sans-cycle-de-vie), transition et
 * closedBy (hors deleted) sont ses transitions, circuit l'identifiant d'un circuit de ses workflows, step le nom d'une
 * étape de ce circuit, from et to des codes de l'énumération de son attribut d'état ; values ne cite que ses membres ;
 * roles ne cite que des rôles de module du projet.
 * Les références au modèle ne se jugent que si tous les éléments du module ont pu être vérifiés.
 */
function verifierConstatHistorique(v, m, history, visee, { fichier, personas, cheminAttendu, verifierValeurs }) {
  const suffixe = !Array.isArray(history);
  const entrees = suffixe ? history.last : history;
  const base = suffixe ? [...cheminAttendu, 'history', 'last'] : [...cheminAttendu, 'history'];
  const local = visee && visee.m === m && v.etat(m).transitionsCompletes;
  const workflows = local ? (v.etat(m).workflows ?? []).map((x) => x.document).filter((w) => w.entity === visee.nom) : [];
  if (local && !workflows.length) {
    v.erreur('historique-sans-cycle-de-vie', fichier, pointeur(...cheminAttendu, 'history'),
      `« ${visee.nom} » n'a pas de cycle de vie (aucun workflow du module) : son historique est toujours vide`);
  }
  const circuits = new Map(workflows.flatMap((w) => Object.entries(w.approvals ?? {})));
  const codesEtat = new Set();
  let etatsConnus = workflows.length > 0;
  for (const w of workflows) {
    const attribut = visee.entite?.attributes?.[w.stateField];
    const def = attribut?.type === 'enum' ? m.domain?.enums?.[attribut.enum] : null;
    if (!def) { etatsConnus = false; continue; }
    for (const code of Array.isArray(def) ? def : def.values.map((x) => x.code)) codesEtat.add(code);
  }
  entrees.forEach((entree, k) => {
    const chemin = [...base, k];
    for (const cle of ['by', 'onBehalfOf']) {
      const nom = entree[cle]?.persona;
      if (nom !== undefined && personas && !personas[nom]) v.erreur('persona-inconnu', fichier, pointeur(...chemin, cle, 'persona'), `« ${nom} » n'est pas un persona du jeu d'essai`);
    }
    verifierRolesCites(v, entree.roles, chemin, fichier);
    for (const cle of ['transition', 'closedBy']) {
      if (entree[cle] === undefined || (cle === 'closedBy' && entree[cle] === 'deleted') || !visee || visee.m !== m) continue;
      v.verifierTransition(m, visee.nom, entree[cle], fichier, pointeur(...chemin, cle));
    }
    if (workflows.length) {
      const circuit = entree.circuit === undefined ? null : circuits.get(entree.circuit);
      if (entree.circuit !== undefined && !circuit) {
        v.erreur('reference-inconnue', fichier, pointeur(...chemin, 'circuit'),
          `« ${entree.circuit} » n'est pas un circuit d'un workflow de « ${visee.nom} »${circuits.size ? ` (circuits : ${[...circuits.keys()].join(', ')})` : ''}`);
      }
      if (circuit && entree.step !== undefined && !(circuit.steps ?? []).some((x) => x.name === entree.step)) {
        const noms = (circuit.steps ?? []).map((x) => x.name).filter((x) => x !== undefined);
        v.erreur('reference-inconnue', fichier, pointeur(...chemin, 'step'),
          `aucune étape du circuit « ${entree.circuit} » ne porte le nom « ${entree.step} »${noms.length ? ` (noms : ${noms.join(', ')})` : ' : ses étapes ne sont pas nommées'}`);
      }
      for (const cle of ['from', 'to']) {
        if (entree[cle] === undefined || !etatsConnus || codesEtat.has(entree[cle])) continue;
        v.erreur('reference-inconnue', fichier, pointeur(...chemin, cle),
          `« ${entree[cle]} » n'est pas un état de « ${visee.nom} » (${[...codesEtat].join(', ')})`);
      }
    }
    verifierValeurs(entree.values, [...chemin, 'values']);
  });
}

/** Rôles de module cités par une entrée attendue (« module:rôle »). */
function verifierRolesCites(v, roles, chemin, fichier) {
  (roles ?? []).forEach((ref, i) => {
    const [nomModule, nom] = ref.split(':');
    if (!v.connu(nomModule, pointeur(...chemin, 'roles', i), fichier)) return;
    const cite = v.examinable(nomModule);
    if (cite?.roles && !Object.hasOwn(cite.roles.roles ?? {}, nom)) {
      v.erreur('reference-inconnue', fichier, pointeur(...chemin, 'roles', i), `« ${nom} » n'est pas un rôle du module « ${nomModule} »`);
    }
  });
}

/** Entités suivies par le journal des modifications : behaviors.history, étendu à leurs compositions de proche en proche. */
export function entitesSuivies(domaine) {
  const entites = domaine?.entities ?? {};
  const suivies = new Set(Object.keys(entites).filter((nom) => entites[nom]?.behaviors?.history === true));
  for (const nom of suivies) {
    for (const r of Object.values(entites[nom].relations ?? {})) if (r?.composition && Object.hasOwn(entites, r.target)) suivies.add(r.target);
  }
  return suivies;
}

/**
 * Constat changes d'une étape (docs/scenarios.md, « Journal des modifications ») : l'entité observée est suivie
 * (journal-non-suivi) ; entity est une entité suivie du même module ; transition, une de ses transitions ; values ne
 * cite que ses membres, et concealed ou before et after selon que le journal tait la valeur ou la garde.
 */
function verifierConstatModifications(v, m, changes, visee, { fichier, personas, cheminAttendu }) {
  const entrees = Array.isArray(changes) ? changes : changes.last;
  const base = [...cheminAttendu, 'changes', ...(Array.isArray(changes) ? [] : ['last'])];
  const suivies = visee ? entitesSuivies(visee.m.domain) : null;
  if (visee?.entite && !suivies.has(visee.nom)) {
    v.erreur('journal-non-suivi', fichier, pointeur(...cheminAttendu, 'changes'),
      `les modifications de « ${visee.nom} » ne sont pas suivies (behaviors.history) : son journal est toujours vide`);
    return;
  }
  entrees.forEach((entree, k) => {
    const chemin = [...base, k];
    for (const cle of ['by', 'onBehalfOf']) {
      const nom = entree[cle]?.persona;
      if (nom !== undefined && personas && !personas[nom]) v.erreur('persona-inconnu', fichier, pointeur(...chemin, cle, 'persona'), `« ${nom} » n'est pas un persona du jeu d'essai`);
    }
    verifierRolesCites(v, entree.roles, chemin, fichier);
    if (!visee?.entite) return;
    const [nomModule, nom] = entree.entity === undefined ? [visee.m.nom, visee.nom] : entree.entity.includes(':') ? entree.entity.split(':') : [visee.m.nom, entree.entity];
    if (nomModule !== visee.m.nom || !suivies.has(nom)) {
      v.erreur('reference-inconnue', fichier, pointeur(...chemin, 'entity'), `« ${entree.entity} » n'est pas une entité suivie du module « ${visee.m.nom} »`);
      return;
    }
    if (entree.transition !== undefined && visee.m === m) v.verifierTransition(m, nom, entree.transition, fichier, pointeur(...chemin, 'transition'));
    const entite = visee.m.domain.entities[nom];
    for (const [membre, valeur] of Object.entries(entree.values ?? {})) {
      const def = v.membre(entite, membre);
      if (!def) {
        v.erreur('reference-inconnue', fichier, pointeur(...chemin, 'values', membre), `« ${membre} » n'est ni un attribut ni une relation de « ${nom} »`);
        continue;
      }
      const declare = entite.attributes?.[membre] ?? entite.relations?.[membre];
      const tue = Boolean(declare?.renderOnly) || declare?.historyValues === false;
      if (tue !== (valeur.concealed === true)) {
        v.erreur('valeur-invalide', fichier, pointeur(...chemin, 'values', membre), tue
          ? `le journal tait les valeurs de « ${membre} » : écrivez { "concealed": true }`
          : `le journal garde les valeurs de « ${membre} » : écrivez { "before": …, "after": … }`);
      }
    }
  });
}

/** Élément du module désigné par un chemin de covers (rules.x, entities.X, subscriptions.id…) : problème ou null. */
export function elementInconnu(v, m, element) {
  const [categorie, nom, ...reste] = element.split('.');
  if (categorie === 'rules') return v.regles(m) && !v.regles(m).has(nom) ? `la règle « ${nom} » n'existe pas dans le module` : null;
  if (categorie === 'entities') {
    const entite = m.domain.entities[nom];
    if (!entite) return `l'entité « ${nom} » n'existe pas dans le module`;
    if (reste.length === 2 && reste[0] === 'attributes' && !entite.attributes?.[reste[1]]) return `« ${reste[1]} » n'est pas un attribut de « ${nom} »`;
    return null;
  }
  if (categorie === 'roles') return m.roles && !m.roles.roles[nom] ? `le rôle « ${nom} » n'est pas déclaré dans roles.json` : null;
  if (categorie === 'screens') return v.ecrans(m) && !v.ecrans(m).has(nom) ? `l'écran « ${nom} » n'existe pas dans le module` : null;
  if (categorie === 'events') return m.events && !m.events.events[nom] ? `l'événement « ${nom} » n'est pas déclaré dans events.json` : null;
  if (categorie === 'features') {
    if (!m.features.has(nom)) return `la fonctionnalité « ${nom} » n'existe pas dans le module`;
    // features.<fonctionnalité>.workflow, puis .transitions.<id> ou .approvals.<circuit> : son cycle de vie et ce qu'il porte.
    if (!reste.length) return null;
    const element = [...(m.features.get(nom).elements ?? [])].find(([f]) => f.replace(/\.json$/, '') === reste[0]);
    if (!element) return `« ${reste[0]} » n'est pas un cycle de vie de la fonctionnalité « ${nom} »`;
    return !element[1].document || cycleContient(element[1].document, reste.slice(1)) ? null : `« ${reste.at(-1)} » n'existe pas dans le cycle de vie de la fonctionnalité « ${nom} »`;
  }
  if (categorie === 'subscriptions') {
    const connus = [...m.features.values()].flatMap((f) => (f.subscriptions?.document?.subscriptions ?? []).map((a) => a.id));
    return connus.includes(nom) ? null : `l'abonnement « ${nom} » n'existe dans aucune fonctionnalité du module`;
  }
  if (categorie === 'actions') {
    return [...m.features.values()].some((f) => Object.hasOwn(f.actions?.document?.actions ?? {}, nom)) ? null : `l'action « ${nom} » n'existe dans aucune fonctionnalité du module`;
  }
  if (categorie === 'api') {
    const connues = [...m.features.values()].flatMap((f) => (f.document?.api ?? []).map((a) => a.id));
    return connues.includes(nom) ? null : `l'API « ${nom} » n'est déclarée par aucune fonctionnalité du module`;
  }
  if (categorie === 'settings') {
    if (m.parametresPresents && !m.settings) return null; // settings.json invalide : déjà signalé
    return Object.hasOwn(m.settings?.settings ?? {}, nom) ? null : `le paramètre applicatif « ${nom} » n'est pas déclaré dans settings.json du module`;
  }
  if (categorie === 'documents') {
    if (m.documentsPresents && !m.documents) return null; // documents.json invalide : déjà signalé
    return Object.hasOwn(m.documents?.documents ?? {}, nom) ? null : `le document « ${nom} » n'est pas déclaré dans documents.json du module`;
  }
  return null;
}

// ---------------------------------------------------------------- complétude

/** Parties à implémenter d'un module : [{ element, fichier, chemin, libelle }]. */
export function partiesAImplementer(m) {
  const parties = [];
  for (const [nomEntite, entite] of Object.entries(m.domain?.entities ?? {})) {
    for (const [nom, attribut] of Object.entries(entite.attributes ?? {})) {
      if (attribut.computed?.toImplement) {
        parties.push({ element: `entities.${nomEntite}.attributes.${nom}`, fichier: m.fichiers.domain, chemin: pointeur('entities', nomEntite, 'attributes', nom, 'computed'), libelle: `l'attribut calculé « ${nomEntite}.${nom} »` });
      }
    }
  }
  for (const [nomRole, role] of Object.entries(m.roles?.roles ?? {})) {
    for (const [nomEntite, droits] of Object.entries(role.entities ?? {})) {
      if (droits?.filter?.rule === 'toImplement') {
        parties.push({ element: `roles.${nomRole}.${nomEntite}`, fichier: m.fichiers.roles, chemin: pointeur('roles', nomRole, 'entities', nomEntite, 'filter'), libelle: `le filtre du rôle « ${nomRole} » sur « ${nomEntite} »` });
      }
    }
  }
  for (const f of m.features.values()) {
    for (const [nom, regle] of Object.entries(f.rules?.document?.rules ?? {})) {
      if (regle.toImplement) parties.push({ element: `rules.${nom}`, fichier: f.rules.fichier, chemin: pointeur('rules', nom), libelle: `la règle « ${nom} »` });
    }
    (f.subscriptions?.document?.subscriptions ?? []).forEach((abonnement, i) => {
      if (abonnement.reaction?.toImplement) {
        parties.push({ element: `subscriptions.${abonnement.id}`, fichier: f.subscriptions.fichier, chemin: pointeur('subscriptions', i, 'reaction'), libelle: `la réaction de l'abonnement « ${abonnement.id} »` });
      }
    });
  }
  return parties;
}

/** Avertissements de complétude d'un module local : parties à implémenter sans scénario, rôle que personne ne peut avoir. */
export function verifierCompletude(v, m) {
  if (m.origine !== 'local') return;
  const aDesScenarios = [...m.features.values()].some((f) => f.scenarios?.document);
  if (aDesScenarios) {
    const couverts = v.etat(m).couverts ?? new Set();
    for (const partie of partiesAImplementer(m)) {
      if (!couverts.has(partie.element)) {
        v.avertissement('a-implementer-sans-scenario', partie.fichier, partie.chemin,
          `${partie.libelle} est à implémenter, mais aucun scénario ne la vérifie (covers : ${partie.element})`);
      }
    }
  }
  const inclus = new Set(Object.values(v.app.roles ?? {}).flatMap((r) => r.includes));
  if (Object.keys(v.app.roles ?? {}).length) {
    for (const nomRole of Object.keys(m.roles?.roles ?? {})) {
      if (!inclus.has(`${m.nom}:${nomRole}`)) {
        v.avertissement('role-inatteignable', m.fichiers.roles, pointeur('roles', nomRole),
          `le rôle « ${nomRole} » n'est inclus dans aucun rôle applicatif du manifeste : personne ne peut l'avoir`);
      }
    }
  }
}

/**
 * Étape aggregate d'un scénario : forme écran (l'écran et le composant d'id donné existent, le composant
 * est agrégé : composant-introuvable) ou forme libre (entité, colonnes, tri et règle de filtre).
 */
function verifierEtapeAgregat(v, m, agregat, fichier, base) {
  if (agregat.screen !== undefined) {
    const ecrans = v.ecrans(m);
    if (!ecrans) return;
    const ecran = ecrans.get(agregat.screen);
    if (!ecran) {
      v.erreur('composant-introuvable', fichier, pointeur(...base, 'screen'), `l'écran « ${agregat.screen} » n'existe dans aucune fonctionnalité du module`);
      return;
    }
    const trouve = ecran.document ? composantParId(ecran.document.content, agregat.component) : null;
    if (!trouve) v.erreur('composant-introuvable', fichier, pointeur(...base, 'component'), `l'écran « ${agregat.screen} » n'a pas de composant d'id « ${agregat.component} »`);
    else if (!estAgrege(trouve.corps)) v.erreur('composant-introuvable', fichier, pointeur(...base, 'component'), `le composant « ${agregat.component} » de l'écran « ${agregat.screen} » n'est pas agrégé (measure)`);
    return;
  }
  const resolue = v.resoudreEntite(m, agregat.entity, fichier, pointeur(...base, 'entity'));
  if (agregat.filter !== undefined) v.verifierAppelRegle(m, agregat.filter, fichier, pointeur(...base, 'filter'), { usages: new Set(['filter']), entite: resolue?.entite && !agregat.entity.includes(':') ? agregat.entity : null });
  if (!resolue?.entite) return;
  const ref = qualifier(m, agregat.entity);
  const [nomModule] = ref.split(':');
  const depart = { m: nomModule === m.nom ? m : v.examinable(nomModule), entite: resolue.entite };
  if (!depart.m) return;
  const acces = accesDeLaSource(accesProjet(v), agregat.source, depart);
  verifierSource(v, agregat.source, { ...depart, nomEntite: agregat.entity.split(':').pop() }, fichier, pointeur(...base, 'source'));
  const colonnes = new Set();
  for (const sorte of ['group', 'measure']) {
    const valeurs = listeDe(agregat[sorte]);
    valeurs.forEach((texte, i) => {
      const ptr = pointeur(...base, sorte, ...(Array.isArray(agregat[sorte]) ? [i] : []));
      colonnes.add(texte);
      const col = analyserColonne(texte, sorte);
      if (!col?.chemin) return;
      const { dernier, probleme } = parcourirChemin(col.chemin, depart, agregat.entity, acces);
      if (probleme) { v.erreur(probleme.code, fichier, ptr, `${probleme.message} (${sorte} « ${texte} »)`); return; }
      if (!dernier) return;
      const p = sorte === 'group' ? problemeRegroupement(col, dernier) : problemeMesure(col, dernier);
      if (p) v.erreur(sorte === 'group' ? 'regroupement-invalide' : 'mesure-invalide', fichier, ptr, p);
    });
  }
  (agregat.sort ?? []).forEach((t, i) => {
    if (!colonnes.has(analyserTri(t).cle)) v.erreur('tri-hors-agregat', fichier, pointeur(...base, 'sort', i), `tri « ${t} » : on trie sur une colonne de group ou de measure`);
  });
}

/** Étape calendar d'un scénario : l'écran et le calendrier d'id donné existent (composant-introuvable). */
function verifierEtapeCalendrier(v, m, cal, fichier, base) {
  const ecrans = v.ecrans(m);
  if (!ecrans) return;
  const ecran = ecrans.get(cal.screen);
  if (!ecran) {
    v.erreur('composant-introuvable', fichier, pointeur(...base, 'screen'), `l'écran « ${cal.screen} » n'existe dans aucune fonctionnalité du module`);
    return;
  }
  const trouve = ecran.document ? composantParId(ecran.document.content, cal.component) : null;
  if (!trouve) v.erreur('composant-introuvable', fichier, pointeur(...base, 'component'), `l'écran « ${cal.screen} » n'a pas de composant d'id « ${cal.component} »`);
  else if (trouve.nom.replace(/^wf-/, '') !== 'calendar') v.erreur('composant-introuvable', fichier, pointeur(...base, 'component'), `le composant « ${cal.component} » de l'écran « ${cal.screen} » n'est pas un calendrier (calendar)`);
  const [debut, fin] = cal.period.split('/');
  if (fin < debut) v.erreur('etape-inconnue', fichier, pointeur(...base, 'period'), `période « ${cal.period} » : le dernier jour précède le premier`);
}

/** Étape export d'un scénario : l'écran existe et a le tableau exporté (composant-introuvable), la règle filtre son entité. */
function verifierEtapeExport(v, m, exporte, fichier, base) {
  const ecrans = v.ecrans(m);
  if (!ecrans) return;
  const ecran = ecrans.get(exporte.screen);
  if (!ecran) {
    v.erreur('composant-introuvable', fichier, pointeur(...base, 'screen'), `l'écran « ${exporte.screen} » n'existe dans aucune fonctionnalité du module`);
    return;
  }
  if (!ecran.document) return;
  const tableau = tableauAExporter(ecran.document.content, exporte.table);
  if (!tableau) {
    v.erreur('composant-introuvable', fichier, pointeur(...base, ...(exporte.table === undefined ? ['screen'] : ['table'])),
      exporte.table === undefined ? `l'écran « ${exporte.screen} » n'a pas de tableau à exporter` : `l'écran « ${exporte.screen} » n'a pas de tableau à exporter d'id « ${exporte.table} »`);
    return;
  }
  if (exporte.filter !== undefined) v.verifierAppelRegle(m, exporte.filter, fichier, pointeur(...base, 'filter'), { usages: new Set(['filter']), entite: tableau.entity ?? ecran.document.entity ?? null });
}

/**
 * Étape validate d'un scénario : l'écran est un assistant et l'étape existe (etape-inconnue).
 * Rend le nom de l'entité de l'écran, ou null.
 */
function verifierEtapeValidation(v, m, val, fichier, base) {
  const ecrans = v.ecrans(m);
  if (!ecrans) return null;
  const ecran = ecrans.get(val.screen)?.document;
  if (!ecrans.has(val.screen)) {
    v.erreur('etape-inconnue', fichier, pointeur(...base, 'screen'), `l'écran « ${val.screen} » n'existe dans aucune fonctionnalité du module`);
    return null;
  }
  if (!ecran) return null;
  if (ecran.template !== 'wizard') {
    v.erreur('etape-inconnue', fichier, pointeur(...base, 'screen'), `l'écran « ${val.screen} » n'est pas un assistant (template wizard) : il n'a pas d'étapes`);
    return null;
  }
  let n = 0;
  parcourirEcran(ecran.content, (nom, corps, chemin, parents) => { if (nom === 'step' && parents[0]?.nom === 'wizard' && !parents[0].slot) n += 1; });
  if (val.step > n) v.erreur('etape-inconnue', fichier, pointeur(...base, 'step'), `l'assistant « ${val.screen} » a ${n} étape(s) : il n'y a pas d'étape ${val.step}`);
  return ecran.entity ?? null;
}
