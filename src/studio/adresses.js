// Adresses des éléments du modèle dans le studio (docs/conception-studio-echelle.md, décision 3 et section 5) :
// une adresse par élément, faite de sa sorte, de son module et de son nom, sans identifiant caché. L'index du
// modèle ne transporte pas l'adresse : elle se calcule ici, côté serveur (recherche, « Utilisé par ») comme côté
// client. Module ES sans dépendance, que le client chargera tel quel (décision 7).
//
// Une adresse dont l'élément a été renommé ne suit pas le renommage : elle ne désigne plus rien (« introuvable »).

const seg = (v) => encodeURIComponent(String(v));
const lireSeg = (v) => { try { return decodeURIComponent(v); } catch { return null; } };

/** Vues du groupe « Modèle » où un module s'ouvre par `#/modele/<vue>/<module>` (résumé du module). */
const VUES_MODULE = new Set(['objets', 'cycles', 'ecrans', 'automatismes', 'parametres', 'regles', 'documents', 'reprises', 'scenarios']);

/** Préfixe des rôles applicatifs : « @ » ne peut pas commencer un nom de module (kebabName). */
export const APPLICATION = '@application';

/** Segments de la vue « Automatismes » : page d'ajout, numéro automatique, réaction à un événement, événement. */
export const NOUVEAU = '@nouveau';
const NUMERO = '@numero';
const REACTION = '@reaction';
const EVENEMENT = '@evenement';

/** « Expliquer un droit » (#/modele/droits/@expliquer?personne=…) : les choix de la question, dans l'adresse. */
export const EXPLIQUER = '@expliquer';
const CHOIX_EXPLICATION = ['personne', 'role', 'objet', 'action', 'enregistrement', 'structure'];

/**
 * Adresse (ancre du studio) d'un élément, ou null pour une sorte qui n'a pas de vue où s'ouvrir (écran d'un module
 * du catalogue, règle dont on ne connaît pas la fonctionnalité…). Élément : { sorte, module, nom, fonctionnalite?,
 * cycle?, entite? (membre) }. Une fonctionnalité et ses règles s'ouvrent dans la vue « Fonctionnalités »
 * (#/modele/regles).
 */
export function adresseDe(e) {
  if (!e || typeof e !== 'object') return null;
  const { sorte, module, nom, fonctionnalite } = e;
  switch (sorte) {
    // Un module s'ouvre dans « Objets gérés », ou dans la vue `vue` du groupe « Modèle » (résumé du module, colonne
    // d'objet ouverte sur son groupe).
    case 'module': return `#/modele/${VUES_MODULE.has(e.vue) ? e.vue : 'objets'}/${seg(module)}`;
    case 'entite': return `#/modele/objets/${seg(module)}/${seg(nom)}`;
    case 'membre': return `#/modele/objets/${seg(module)}/${seg(e.entite)}?membre=${seg(nom)}`;
    // Liste de valeurs (énumération, chantier 13) : dans « Objets gérés », sous le segment « listes ».
    case 'enumeration': return `#/modele/objets/${seg(module)}/listes/${seg(nom)}`;
    case 'cycle': return `#/modele/cycles/${seg(module)}/${seg(fonctionnalite)}/${seg(nom)}`;
    case 'transition': return `#/modele/cycles/${seg(module)}/${seg(fonctionnalite)}/${seg(e.cycle)}/${seg(nom)}`;
    // État, circuit d'approbation et étape : sur la fiche de leur cycle (client React, panneau de détail).
    case 'etat': return `${adresseDe({ ...e, sorte: 'cycle', nom: e.cycle })}?etat=${seg(nom)}`;
    case 'circuit': return `${adresseDe({ ...e, sorte: 'cycle', nom: e.cycle })}?circuit=${seg(nom)}`;
    case 'etape': return `${adresseDe({ ...e, sorte: 'cycle', nom: e.cycle })}?circuit=${seg(e.circuit)}&etape=${seg(nom)}`;
    case 'ecran': return fonctionnalite ? `#/modele/ecrans/${seg(module)}/${seg(fonctionnalite)}/${seg(nom)}` : null;
    case 'droits': return `#/modele/droits/${seg(module)}`;
    case 'droitsApplication': return '#/modele/droits';
    case 'explication': {
      const q = new URLSearchParams(CHOIX_EXPLICATION.filter((k) => e[k]).map((k) => [k, e[k]])).toString();
      return `#/modele/droits/${EXPLIQUER}${q ? `?${q}` : ''}`;
    }
    // Page « Application » (onglet : modules, apparence, connexion ou capacites), jeu d'essai, et données d'essai d'un objet.
    case 'application': return `#/modele/application${e.onglet && e.onglet !== 'modules' ? `?onglet=${seg(e.onglet)}` : ''}`;
    case 'jeuEssai': return '#/modele/essai';
    case 'donnees': return `#/modele/essai/${seg(module)}/${seg(nom)}`;
    case 'role': return `#/modele/droits/${seg(module)}/${seg(nom)}`;
    case 'roleApplicatif': return `#/modele/droits/${APPLICATION}/${seg(nom)}`;
    // Accès d'un rôle de module à un objet, et ce qu'un rôle de l'application ouvre (client React, panneau de détail).
    case 'acces': return `${adresseDe({ sorte: 'role', module, nom: e.role })}?objet=${seg(nom)}`;
    case 'ouverture': return `${adresseDe({ sorte: 'roleApplicatif', nom: e.role })}?ouvre=${seg(`${module}:${nom}`)}`;
    case 'parametre': return `#/modele/parametres/${seg(module)}/${seg(nom)}`;
    // Document d'un enregistrement (docs/conception-documents.md, étape 7).
    case 'document': return `#/modele/documents/${seg(module)}/${seg(nom)}`;
    // Reprise de données (docs/conception-reprise.md, étape 5).
    case 'reprise': return `#/modele/reprises/${seg(module)}/${seg(nom)}`;
    // Scénario (docs/conception-ecrans-scenarios.md, section 6.1).
    case 'scenario': return fonctionnalite ? `#/modele/scenarios/${seg(module)}/${seg(fonctionnalite)}/${seg(nom)}` : null;
    // Exigence ou hypothèse : sur la page « Besoin », dépliée.
    case 'exigence': return `#/besoin?exigence=${seg(nom)}`;
    case 'hypothese': return `#/besoin?hypothese=${seg(nom)}`;
    case 'structure': return `#/modele/structures/${seg(nom)}`;
    case 'automatisme': return `#/modele/automatismes/${seg(module)}/${seg(fonctionnalite)}/${seg(nom)}`;
    case 'numero': return `#/modele/automatismes/${seg(module)}/${NUMERO}/${seg(e.entite)}/${seg(nom)}`;
    // Réaction à un événement (« abonnement » pour l'index des utilisations).
    case 'reaction': case 'abonnement': return `#/modele/automatismes/${seg(module)}/${seg(fonctionnalite)}/${REACTION}/${seg(nom)}`;
    case 'evenement': return `#/modele/automatismes/${seg(module)}/${EVENEMENT}/${seg(nom)}`;
    case 'nouvelAutomatisme': return `#/modele/automatismes/${NOUVEAU}${module ? `?module=${seg(module)}` : ''}`;
    case 'fonctionnalite': return module ? `#/modele/regles/${seg(module)}/${seg(nom)}` : null;
    case 'regle': return module && fonctionnalite ? `#/modele/regles/${seg(module)}/${seg(fonctionnalite)}/${seg(nom)}` : null;
    default: return null;
  }
}

/** Élément désigné par une adresse (l'inverse de adresseDe), ou null si elle n'en désigne aucun. */
export function elementDeLAdresse(adresse) {
  const m = /^#\/modele\/([a-z]+)((?:\/[^/?#]+)*)(?:\?(.*))?$/.exec(String(adresse ?? ''));
  if (!m) return null;
  const [, vue, chemin, requete] = m;
  const p = chemin.split('/').slice(1).map(lireSeg);
  if (p.some((x) => x === null || x === '')) return null;
  const q = new URLSearchParams(requete ?? '');
  if (vue === 'objets') {
    if (p.length === 1) return { sorte: 'module', module: p[0], nom: p[0] };
    if (p.length === 2) return q.get('membre') ? { sorte: 'membre', module: p[0], entite: p[1], nom: q.get('membre') } : { sorte: 'entite', module: p[0], nom: p[1] };
    if (p.length === 3 && p[1] === 'listes') return { sorte: 'enumeration', module: p[0], nom: p[2] };
  }
  if (vue === 'automatismes' && p.length === 1 && p[0] === NOUVEAU) return { sorte: 'nouvelAutomatisme', ...(q.get('module') ? { module: q.get('module') } : {}) };
  // Module ouvert dans une autre vue que « Objets gérés » : { sorte: 'module', module, nom, vue }.
  if (p.length === 1 && vue !== 'objets' && VUES_MODULE.has(vue)) return { sorte: 'module', module: p[0], nom: p[0], vue };
  if (vue === 'cycles') {
    if (p.length === 3) {
      const du = { module: p[0], fonctionnalite: p[1], cycle: p[2] };
      if (q.get('etat')) return { sorte: 'etat', ...du, nom: q.get('etat') };
      if (q.get('circuit')) return q.get('etape') ? { sorte: 'etape', ...du, circuit: q.get('circuit'), nom: q.get('etape') } : { sorte: 'circuit', ...du, nom: q.get('circuit') };
      return { sorte: 'cycle', module: p[0], fonctionnalite: p[1], nom: p[2] };
    }
    if (p.length === 4) return { sorte: 'transition', module: p[0], fonctionnalite: p[1], cycle: p[2], nom: p[3] };
  }
  if (vue === 'ecrans' && p.length === 3) return { sorte: 'ecran', module: p[0], fonctionnalite: p[1], nom: p[2] };
  if (vue === 'droits') {
    if (p.length === 1 && p[0] === EXPLIQUER) return { sorte: 'explication', ...Object.fromEntries(CHOIX_EXPLICATION.filter((k) => q.get(k)).map((k) => [k, q.get(k)])) };
    if (p.length === 2 && p[0] === APPLICATION) {
      const ouvre = /^([^:]+):([^:]+)$/.exec(q.get('ouvre') ?? '');
      return ouvre ? { sorte: 'ouverture', role: p[1], module: ouvre[1], nom: ouvre[2] } : { sorte: 'roleApplicatif', nom: p[1] };
    }
    if (p.length === 1 && p[0] !== APPLICATION) return { sorte: 'droits', module: p[0] };
    if (p.length === 2) return q.get('objet') ? { sorte: 'acces', module: p[0], role: p[1], nom: q.get('objet') } : { sorte: 'role', module: p[0], nom: p[1] };
  }
  if (vue === 'parametres' && p.length === 2) return { sorte: 'parametre', module: p[0], nom: p[1] };
  if (vue === 'documents' && p.length === 2) return { sorte: 'document', module: p[0], nom: p[1] };
  if (vue === 'reprises' && p.length === 2) return { sorte: 'reprise', module: p[0], nom: p[1] };
  if (vue === 'scenarios' && p.length === 3) return { sorte: 'scenario', module: p[0], fonctionnalite: p[1], nom: p[2] };
  if (vue === 'essai' && p.length === 2) return { sorte: 'donnees', module: p[0], nom: p[1] };
  if (vue === 'structures' && p.length === 1) return { sorte: 'structure', nom: p[0] };
  if (vue === 'automatismes' && p.length === 4) {
    if (p[1] === NUMERO) return { sorte: 'numero', module: p[0], entite: p[2], nom: p[3] };
    if (p[2] === REACTION) return { sorte: 'reaction', module: p[0], fonctionnalite: p[1], nom: p[3] };
  }
  if (vue === 'automatismes' && p.length === 3 && p[1] === EVENEMENT) return { sorte: 'evenement', module: p[0], nom: p[2] };
  if (vue === 'automatismes' && p.length === 3) return { sorte: 'automatisme', module: p[0], fonctionnalite: p[1], nom: p[2] };
  if (vue === 'regles') {
    if (p.length === 2) return { sorte: 'fonctionnalite', module: p[0], nom: p[1] };
    if (p.length === 3) return { sorte: 'regle', module: p[0], fonctionnalite: p[1], nom: p[2] };
  }
  return null;
}

// ---- Vue et panneau (client React, docs/refonte-studio-defar.md, sections 4.4 et 7.3) --------------------------------
// Deux paramètres facultatifs, ajoutés à n'importe quelle adresse : ?vue=schema (la même chose, dessinée) et
// ?panneau=<élément> (l'élément ouvert à droite). Un lecteur qui ne les connaît pas les ignore.

/** Adresse avec un paramètre posé, ou retiré (valeur vide) ; les autres restent. */
function avecParametre(adresse, cle, valeur) {
  const [base, requete] = String(adresse).split('?');
  const q = new URLSearchParams(requete ?? '');
  if (valeur) q.set(cle, valeur); else q.delete(cle);
  const reste = q.toString();
  return reste ? `${base}?${reste}` : base;
}
const parametre = (adresse, cle) => new URLSearchParams(String(adresse).split('?').slice(1).join('?')).get(cle);

/** Adresse de la même page, dessinée (`schema`) ou en liste (null). */
export const avecVue = (adresse, vue) => avecParametre(adresse, 'vue', vue);
export const vueDeLAdresse = (adresse) => (parametre(adresse, 'vue') === 'schema' ? 'schema' : null);

/** Adresse de la même page avec cet élément ouvert dans le panneau de détail, ou le panneau fermé (null). */
export const avecPanneau = (adresse, element) => avecParametre(adresse, 'panneau', element ? adresseDe(element)?.slice('#/modele/'.length) : null);
export function panneauDeLAdresse(adresse) {
  const p = parametre(adresse, 'panneau');
  return p ? elementDeLAdresse(`#/modele/${p}`) : null;
}
