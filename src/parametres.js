// Paramètres applicatifs (docs/conception-parametres.md, décisions validées le 8 décembre 2026) : outils
// purs partagés par le validateur, la résolution et le moteur de référence — nature d'un type, contrôle
// d'une valeur (type, bornes, code), lecture des paramètres d'un module chargé et relevé.
//
// Un paramètre est une valeur unique et typée pour toute l'application, déclarée dans settings.json avec
// un défaut et des bornes, lue par l'opérateur { "setting": "nom" } et modifiée en service par un rôle
// (rubrique settings de roles.json). Aucun accès au disque ici.
import { lireDate } from './operateurs.js';

/** Nom qualifié par son module (comme qualifier de primitives.js, sans en dépendre : ce fichier reste pur). */
const qualifier = (module, nom) => (nom.includes(':') ? nom : `${module}:${nom}`);

/** Types admis (décision 7) et nature de leur valeur dans une expression (docs/expressions.md, « Valeurs »). */
export const NATURE_DU_TYPE = {
  integer: 'nombre',
  decimal: 'nombre',
  amount: 'nombre',
  boolean: 'booleen',
  date: 'date',
  enum: 'texte',
};

/** Nature d'un attribut du domaine (type), ou null si une expression ne le compare pas simplement. */
export function natureDeLAttribut(type) {
  if (['integer', 'decimal', 'amount'].includes(type)) return 'nombre';
  if (type === 'boolean') return 'booleen';
  if (type === 'date') return 'date';
  if (type === 'datetime') return 'instant';
  if (type === 'time') return 'heure';
  if (['text', 'email', 'phone', 'url', 'enum'].includes(type)) return 'texte';
  return null;
}

const RE_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const RE_HEURE = /^\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/** Nature d'une valeur littérale écrite dans une expression, ou null (valeur vide, liste, objet). */
export function natureDuLitteral(valeur) {
  if (typeof valeur === 'number') return 'nombre';
  if (typeof valeur === 'boolean') return 'booleen';
  if (typeof valeur !== 'string') return null;
  if (lireDate(valeur) !== null) return 'date';
  if (RE_INSTANT.test(valeur)) return 'instant';
  if (RE_HEURE.test(valeur)) return 'heure';
  return 'texte';
}

export const LIBELLE_NATURE = {
  nombre: 'un nombre', booleen: 'un booléen', date: 'une date', instant: 'un instant', heure: 'une heure', texte: 'un texte',
};

const ecrire = (v) => JSON.stringify(v) ?? String(v);

/**
 * Contrôle d'une valeur pour un paramètre (définition source ou résolue : type, min, max) ; codes : les
 * codes de l'énumération pour un paramètre de type enum. Rend null si la valeur convient, sinon
 * { code, message } : code « format » (mauvais type, date illisible, code inconnu) ou « range » (hors des
 * bornes), comme une erreur de validation (docs/contrat-api.md, « Paramètres applicatifs »).
 */
export function controlerValeur(def, valeur, codes = []) {
  const { type, min, max } = def;
  const format = (attendu) => ({ code: 'format', message: `« ${def.label ?? 'valeur'} » attend ${attendu}, pas ${ecrire(valeur)}` });
  if (type === 'integer' && !Number.isInteger(valeur)) return format('un nombre entier');
  if ((type === 'decimal' || type === 'amount') && !(typeof valeur === 'number' && Number.isFinite(valeur))) return format('un nombre');
  if (type === 'boolean') return typeof valeur === 'boolean' ? null : format('un booléen (true ou false)');
  if (type === 'enum') {
    if (typeof valeur !== 'string') return format('un code de l\'énumération');
    return codes.includes(valeur) ? null : { code: 'format', message: `« ${def.label ?? 'valeur'} » : « ${valeur} » n'est pas une valeur possible (${codes.join(', ')})` };
  }
  if (type === 'date') {
    if (lireDate(valeur) === null) return format('une date AAAA-MM-JJ');
    const jour = lireDate(valeur);
    if (min !== undefined && jour < lireDate(min)) return { code: 'range', message: `« ${def.label ?? 'valeur'} » doit être au plus tôt le ${min}` };
    if (max !== undefined && jour > lireDate(max)) return { code: 'range', message: `« ${def.label ?? 'valeur'} » doit être au plus tard le ${max}` };
    return null;
  }
  if (min !== undefined && valeur < min) return { code: 'range', message: `« ${def.label ?? 'valeur'} » doit être au moins ${min}${def.unit ? ` ${def.unit}` : ''}` };
  if (max !== undefined && valeur > max) return { code: 'range', message: `« ${def.label ?? 'valeur'} » doit être au plus ${max}${def.unit ? ` ${def.unit}` : ''}` };
  return null;
}

/** Codes d'une énumération du domaine source (liste courte ou { values }), ou null si elle n'existe pas. */
export function codesDeLEnumeration(domaine, nom) {
  const def = domaine?.enums?.[nom];
  if (!def) return null;
  return Array.isArray(def) ? [...def] : (def.values ?? []).map((v) => v.code);
}

/** Paramètres déclarés par un module chargé : [[nom, définition]] (vide si settings.json est absent ou invalide). */
export const parametresDuModule = (m) => Object.entries(m?.settings?.settings ?? {});

const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/**
 * Lectures de paramètres (opérateur setting) dans un document, à toute profondeur : [{ ref, segments }], ref
 * tel qu'écrit. Une opération JSON Logic est un objet à une clé : { "setting": "nom" } (ou ["nom"]).
 */
export function lecturesDuDocument(document) {
  const lectures = [];
  const parcourir = (v, segments) => {
    if (Array.isArray(v)) { v.forEach((x, i) => parcourir(x, [...segments, i])); return; }
    if (!estObjet(v)) return;
    const cles = Object.keys(v);
    if (cles.length === 1 && cles[0] === 'setting') {
      const arg = Array.isArray(v.setting) && v.setting.length === 1 ? v.setting[0] : v.setting;
      if (typeof arg === 'string' && arg !== '') { lectures.push({ ref: arg, segments }); return; }
    }
    for (const [k, x] of Object.entries(v)) parcourir(x, [...segments, k]);
  };
  parcourir(document, []);
  return lectures;
}

/**
 * Documents d'un module chargé où une expression peut lire un paramètre : domaine, règles, actions, abonnements,
 * éléments typés, rôles (refusé, mais relevé) ; écrans : leurs when et filter sont des noms de règles.
 * [{ document, fichier }] (documents invalides écartés).
 */
export function documentsAExpressions(m) {
  const docs = [];
  if (m.domain) docs.push({ document: m.domain, fichier: m.fichiers?.domain });
  if (m.roles) docs.push({ document: m.roles, fichier: m.fichiers?.roles });
  for (const f of m.features?.values() ?? []) {
    if (f.rules?.document) docs.push({ document: f.rules.document, fichier: f.rules.fichier });
    if (f.actions?.document) docs.push({ document: f.actions.document, fichier: f.actions.fichier });
    if (f.subscriptions?.document) docs.push({ document: f.subscriptions.document, fichier: f.subscriptions.fichier });
    for (const e of (f.elements ?? new Map()).values()) if (estObjet(e.document)) docs.push({ document: e.document, fichier: e.fichier });
  }
  return docs;
}

/**
 * Relevé des paramètres applicatifs d'un projet chargé (docs/conception-parametres.md, section 9) :
 * [{ parametre (module:nom), lu, modifiablePar [module:rôle], exerce }], dans l'ordre des modules puis de
 * la déclaration. lu : une expression du projet le lit ; modifiablePar : rôles qui l'écrivent (rubrique
 * settings de roles.json) ; exerce : un scénario lui donne une valeur autre que son défaut (settings du
 * scénario, ou étape setting qui n'attend pas de refus). modules : modules chargés et examinables.
 */
export function releverParametres(modules) {
  const lus = new Set();
  const exerces = new Set();
  for (const m of modules) {
    for (const { document } of documentsAExpressions(m)) for (const { ref } of lecturesDuDocument(document)) lus.add(qualifier(m.nom, ref));
  }
  const defauts = new Map();
  for (const m of modules) for (const [nom, def] of parametresDuModule(m)) defauts.set(`${m.nom}:${nom}`, def.default);
  const exercer = (m, ref, valeur) => {
    const q = qualifier(m.nom, ref);
    if (defauts.has(q) && JSON.stringify(defauts.get(q)) !== JSON.stringify(valeur)) exerces.add(q);
  };
  for (const m of modules) {
    for (const f of m.features?.values() ?? []) {
      for (const s of f.scenarios?.document?.scenarios ?? []) {
        for (const [ref, valeur] of Object.entries(s.settings ?? {})) exercer(m, ref, valeur);
        for (const e of s.steps ?? []) {
          const refuse = e.expect?.refused !== undefined && e.expect.refused !== false;
          if (typeof e.setting === 'string' && !refuse) exercer(m, e.setting, e.value);
        }
      }
    }
  }
  const releve = [];
  for (const m of modules) {
    for (const [nom] of parametresDuModule(m)) {
      const parametre = `${m.nom}:${nom}`;
      const modifiablePar = Object.entries(m.roles?.roles ?? {}).filter(([, r]) => r.settings?.[nom] === 'write').map(([role]) => `${m.nom}:${role}`);
      releve.push({ parametre, lu: lus.has(parametre), modifiablePar, exerce: exerces.has(parametre) });
    }
  }
  return releve;
}
