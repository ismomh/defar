// Actions métier en phrases (actions.json ; docs/conception-actions-metier.md) : ce que partagent le validateur, le
// moteur de référence et l'outillage. Fichier pur : ni disque, ni moteur ; les vecteurs tests/vecteurs/actions.json le
// lient à chaque cible.
import { OPERATEUR_SOI, OPERATEUR_TROUVEE } from './operateurs.js';

const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const estOperation = (e) => estObjet(e) && Object.keys(e).length === 1;
const enListe = (x) => (Array.isArray(x) ? x : [x]);

/** Sortes d'étapes, dans l'ordre où elles se présentent à l'analyste. */
export const ETAPES = ['check', 'find', 'create', 'update', 'advance', 'delete'];

/** Étape : { sorte, corps }. */
export const lireEtape = (etape) => {
  const [sorte] = Object.keys(etape ?? {});
  return { sorte, corps: etape?.[sorte] ?? {} };
};

/** Fiches touchées au plus par une action, lignes et actions qu'elle entraîne comprises (A8). */
export const FICHES_MAX = 1000;
/** Actions qui en entraînent d'autres, au plus (A8). */
export const ACTIONS_EN_CHAINE_MAX = 20;

/** Valeur écrite dans une requête ou dans une fiche : un enregistrement (ou un fichier) y est son identifiant. */
export function enValeur(v) {
  if (Array.isArray(v)) return v.map(enValeur);
  return estObjet(v) && Object.hasOwn(v, 'id') ? v.id : v ?? null;
}

/**
 * Condition d'une recherche, « self » et « found » remplacés par leur valeur : il n'y reste que « var », qui lit la
 * fiche cherchée, et elle se traduit en requête comme tout filtre. Une valeur vide ne correspond à rien (A13) :
 * la comparaison, ou l'appel de règle, qui la cite ne retient aucune fiche, même sous une négation. Il vaut donc faux,
 * ou vrai sous un nombre impair de « ! ».
 * lire(operateur, nom) : valeur de { self: nom } ou de { found: nom }, un enregistrement lié compris.
 */
export function lierCondition(expr, lire, nie = false) {
  if (!estOperation(expr)) return expr;
  const [op] = Object.keys(expr);
  if (op === 'and' || op === 'or') return { [op]: enListe(expr[op]).map((e) => lierCondition(e, lire, nie)) };
  if (op === '!' || op === '!!') return { [op]: [lierCondition(enListe(expr[op])[0], lire, op === '!' ? !nie : nie)] };
  let vide = false;
  const remplacer = (e) => {
    if (Array.isArray(e)) return e.map(remplacer);
    if (!estObjet(e)) return e;
    const [cle] = Object.keys(e);
    if (estOperation(e) && (cle === OPERATEUR_SOI || cle === OPERATEUR_TROUVEE)) {
      const v = enValeur(lire(cle, enListe(e[cle])[0]));
      if (v === null || v === '') vide = true;
      return v;
    }
    return Object.fromEntries(Object.entries(e).map(([k, v]) => [k, remplacer(v)]));
  };
  const liee = remplacer(expr);
  return vide ? nie : liee;
}

/** Entités écrites par une action : [{ entity, sorte }], sans doublon ; entity null pour une fiche désignée par « on ». */
export function ecrituresDe(action) {
  const entites = { self: action.entity };
  const ecrites = new Map();
  for (const etape of action.steps ?? []) {
    const { sorte, corps } = lireEtape(etape);
    if (sorte === 'find') entites[corps.as] = corps.entity;
    if (!['create', 'update', 'advance', 'delete'].includes(sorte)) continue;
    const entity = corps.entity ?? entites[corps.on] ?? null;
    ecrites.set(`${sorte} ${entity}`, { entity, sorte });
  }
  return [...ecrites.values()];
}
