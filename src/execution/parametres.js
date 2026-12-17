// Paramètres applicatifs dans le moteur de référence (docs/conception-parametres.md, sections 7 et 8 ;
// docs/execution.md, « Paramètres applicatifs » ; docs/contrat-api.md, « Paramètres applicatifs »).
//
// Stockage : une ligne par paramètre dans la table _settings du magasin, créée au premier changement et
// jamais effacée (module, nom, valeur, est_defaut, version, modifie_par, modifie_le) ; revenir au défaut
// met est_defaut à vrai et incrémente la version ; sans ligne, _version vaut 0. Journal : une ligne par
// changement effectif dans _settings_journal (qui, quand, ancienne et nouvelle valeur, retour au défaut).
// Comme le reste du magasin, tout est annulé avec la transaction qui échoue, et vidé à la réinitialisation.
import { refuser, interdit, introuvable, invalide, mauvaiseRequete } from './probleme.js';
import { estObjet, entierLu } from './commun.js';
import { controlerValeur } from '../parametres.js';

const TABLE = '_settings';
const JOURNAL = '_settings_journal';

/** Définitions des paramètres du modèle résolu ({ "module:nom": définition }), vide sans paramètre. */
export const definitions = (moteur) => moteur.modele.settings ?? {};

/** Le modèle déclare-t-il au moins un paramètre ? (routes, clé de /api/meta/app, chemins de l'OpenAPI) */
export const avecParametres = (moteur) => Object.keys(definitions(moteur)).length > 0;

/** Codes de l'énumération d'un paramètre de type enum. */
const codesDe = (moteur, def) => (def.type === 'enum' ? (moteur.modele.enums[def.enum]?.values ?? []).map((v) => v.code) : []);

/** Valeur courante d'un paramètre : la valeur enregistrée, ou le défaut (pas de ligne, ou retour au défaut). */
function valeurDe(moteur, id) {
  const ligne = moteur.magasin.lire(TABLE, id);
  return ligne && !ligne.est_defaut ? ligne.valeur : definitions(moteur)[id].default;
}

/**
 * Valeurs courantes de tous les paramètres, { "module:nom": valeur }, pour le contexte d'évaluation
 * (entrée parametresApplicatifs) ; null sans paramètre. Lues à chaque évaluation : un changement est
 * d'effet immédiat (décision 6).
 */
export function valeursCourantes(moteur) {
  if (!avecParametres(moteur)) return null;
  return Object.fromEntries(Object.keys(definitions(moteur)).map((id) => [id, valeurDe(moteur, id)]));
}

/** La session peut-elle modifier ce paramètre (droit write d'un de ses rôles de module) ? */
export function modifiable(moteur, session, id) {
  return (session.roles ?? []).some((r) => moteur.modele.moduleRoles[r]?.settings?.[id] === 'write');
}

/** Paramètres que la session peut modifier, dans l'ordre du modèle (clé settings de /api/meta/app). */
export const modifiables = (moteur, session) => Object.keys(definitions(moteur)).filter((id) => modifiable(moteur, session, id));

/** Un paramètre tel que le sert l'API : définition, valeur, isDefault, editable, _version. */
function presenter(moteur, session, id) {
  const def = definitions(moteur)[id];
  const ligne = moteur.magasin.lire(TABLE, id);
  const { module, label, description, type, default: defaut, min, max, enum: enumeration, unit } = def;
  const sortie = { id, module, name: id.slice(id.indexOf(':') + 1), label };
  if (description !== undefined) sortie.description = description;
  Object.assign(sortie, { type, default: defaut });
  if (min !== undefined) sortie.min = min;
  if (max !== undefined) sortie.max = max;
  if (enumeration !== undefined) sortie.enum = enumeration;
  if (unit !== undefined) sortie.unit = unit;
  return { ...sortie, value: valeurDe(moteur, id), isDefault: !ligne || ligne.est_defaut, editable: modifiable(moteur, session, id), _version: ligne?.version ?? 0 };
}

/** GET /api/settings : tous les paramètres, pour tout utilisateur connecté (les valeurs ne sont pas confidentielles). */
export function lister(moteur, session) {
  return { items: Object.keys(definitions(moteur)).map((id) => presenter(moteur, session, id)) };
}

/**
 * Contrôles communs d'une écriture, dans l'ordre du contrat : paramètre inconnu (404), corps qui n'est pas
 * un objet (400), droit write absent (403), version périmée (409). Rend { id, def, ligne }.
 */
function controler(moteur, session, module, nom, corps) {
  const id = `${module}:${nom}`;
  const def = definitions(moteur)[id];
  if (!def) introuvable(`paramètre applicatif inconnu : ${id}`);
  if (!estObjet(corps)) mauvaiseRequete('le corps de la requête est un objet JSON');
  if (!modifiable(moteur, session, id)) interdit(`vous ne pouvez pas modifier le paramètre « ${def.label} »`);
  const ligne = moteur.magasin.lire(TABLE, id);
  const version = ligne?.version ?? 0;
  if (corps._version !== undefined && corps._version !== version) {
    refuser(409, 'conflict', `le paramètre « ${def.label} » a été modifié entre-temps (version ${version}, reçue ${JSON.stringify(corps._version)})`);
  }
  return { id, def, ligne };
}

/** Écrit la ligne et le journal d'un changement effectif. */
function ecrire(moteur, session, id, ligne, { valeur, estDefaut }) {
  const def = definitions(moteur)[id];
  const avant = valeurDe(moteur, id);
  const quand = moteur.instant();
  const qui = session.systeme ? null : session.login;
  const [module, nom] = [def.module, id.slice(id.indexOf(':') + 1)];
  const nouvelle = { id, module, nom, valeur: estDefaut ? null : valeur, est_defaut: estDefaut, version: (ligne?.version ?? 0) + 1, modifie_par: qui, modifie_le: quand };
  if (ligne) moteur.magasin.remplacer(TABLE, nouvelle);
  else moteur.magasin.inserer(TABLE, nouvelle);
  // Identifiant propre au journal : celui des enregistrements (nouvelIdentifiant) ne doit pas avancer.
  moteur.magasin.inserer(JOURNAL, {
    id: `journal-${moteur.magasin.tous(JOURNAL).length + 1}`, setting: id, at: quand, by: qui, before: avant, after: estDefaut ? def.default : valeur, reset: estDefaut,
  });
}

/** PUT /api/settings/{module}/{nom} { value, _version } : modifie la valeur (422 hors du type, des bornes ou des codes). */
export function modifier(moteur, session, module, nom, corps) {
  return moteur.magasin.transaction(() => {
    const { id, def, ligne } = controler(moteur, session, module, nom, corps);
    const probleme = controlerValeur(def, corps.value, codesDe(moteur, def));
    if (probleme) invalide([{ path: 'value', ...probleme }]);
    // Valeur et isDefault inchangés : 200 sans écriture ni journal.
    const inchange = ligne && !ligne.est_defaut && JSON.stringify(ligne.valeur) === JSON.stringify(corps.value);
    if (!inchange) ecrire(moteur, session, id, ligne, { valeur: corps.value, estDefaut: false });
    return presenter(moteur, session, id);
  });
}

/** DELETE /api/settings/{module}/{nom} { _version } : revient au défaut. */
export function revenirAuDefaut(moteur, session, module, nom, corps) {
  return moteur.magasin.transaction(() => {
    const { id, ligne } = controler(moteur, session, module, nom, corps);
    if (ligne && !ligne.est_defaut) ecrire(moteur, session, id, ligne, { estDefaut: true });
    return presenter(moteur, session, id);
  });
}

/** GET /api/settings/{module}/{nom}/history : journal du paramètre, le plus récent d'abord, paginé ; exige write. */
export function historique(moteur, session, module, nom, requete = {}) {
  const id = `${module}:${nom}`;
  const def = definitions(moteur)[id];
  if (!def) introuvable(`paramètre applicatif inconnu : ${id}`);
  if (!modifiable(moteur, session, id)) interdit(`vous ne pouvez pas consulter le journal du paramètre « ${def.label} »`);
  const auteur = (login) => (login === null ? { login: null, label: 'Système' } : { login, label: moteur.nomDe(login) });
  const lignes = moteur.magasin.tous(JOURNAL).filter((l) => l.setting === id).reverse()
    .map(({ at, by, before, after, reset }) => ({ at, by: auteur(by), before, after, reset }));
  const size = Math.min(Math.max(entierLu(requete.size) || 20, 1), 200);
  const page = Math.max(entierLu(requete.page) || 1, 1);
  return { items: lignes.slice((page - 1) * size, page * size), page, size, total: lignes.length };
}

/**
 * Valeurs des paramètres d'un scénario pour la réinitialisation du mode essai ({ "module:nom": valeur }),
 * contrôlées comme une modification : paramètre inconnu, type, bornes, code (400). Appelé avant de vider
 * le magasin, pour qu'une requête refusée ne change rien.
 */
export function controlerValeursDEssai(moteur, valeurs) {
  if (valeurs === undefined || valeurs === null) return;
  if (!estObjet(valeurs)) mauvaiseRequete('settings : valeurs attendues par paramètre ({ "module:nom": valeur })');
  for (const [id, valeur] of Object.entries(valeurs)) {
    const def = definitions(moteur)[id];
    if (!def) mauvaiseRequete(`settings : paramètre applicatif inconnu : ${id}`);
    const probleme = controlerValeur(def, valeur, codesDe(moteur, def));
    if (probleme) mauvaiseRequete(`settings : ${id} : ${probleme.message}`);
  }
}

/**
 * Pose les valeurs (déjà contrôlées) d'un scénario dans un magasin qui vient d'être vidé (valeurs et
 * journal) : chaque valeur crée sa ligne, en version 1, sans journal.
 */
export function poserValeursDEssai(moteur, valeurs) {
  controlerValeursDEssai(moteur, valeurs);
  for (const [id, valeur] of Object.entries(valeurs ?? {})) {
    const def = definitions(moteur)[id];
    moteur.magasin.inserer(TABLE, {
      id, module: def.module, nom: id.slice(id.indexOf(':') + 1), valeur, est_defaut: false, version: 1, modifie_par: null, modifie_le: moteur.instant(),
    });
  }
}
