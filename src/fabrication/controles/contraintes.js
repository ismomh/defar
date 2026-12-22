// Contraintes entre attributs, doublons et règles de validation exprimées, pour la famille « validation »
// (validation.js). Pour chacune, le contrôle cherche dans un petit jeu de valeurs une combinaison qui la viole et une
// qui la respecte, d'après le modèle et les opérateurs que fixent les vecteurs (src/evaluation.js), jamais d'après un
// moteur. La première est refusée à la création et à la modification ; la seconde, à blanc, ne l'est pas pour ce motif.
//
// Ne s'exercent pas, et la famille ne note rien : une contrainte qui lit un attribut calculé ou non saisissable, un
// enregistrement lié (« fournisseur.actif »), une règle à implémenter, ou qu'aucune combinaison ne départage. Les
// scénarios seuls les couvrent (docs/fabrication.md, « Contraintes non exercées »).
import { evaluer, estVrai } from '../../evaluation.js';
import { lireInstant, parcourirExpression } from '../../operateurs.js';

const JOUR = 86_400_000;
const NOMBRES = new Set(['integer', 'decimal', 'amount', 'percent']);
const TEXTES = new Set(['text', 'longText', 'richText']);
/** Au-delà, la recherche s'arrête : une contrainte qui demande plus de cas relève d'un scénario. */
const COMBINAISONS = 5000;

const jourDe = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Variables d'une expression lues hors d'un opérateur de liste, et constantes littérales qu'elle cite. */
function lecture(expr) {
  const variables = new Set();
  parcourirExpression(expr, (type, _, details) => { if (type === 'variable') variables.add(details.nom); });
  const constantes = [];
  const visiter = (e) => {
    if (Array.isArray(e)) e.forEach(visiter);
    else if (e !== null && typeof e === 'object') { if (!Object.hasOwn(e, 'var')) Object.values(e).forEach(visiter); } else if (e !== null) constantes.push(e);
  };
  visiter(expr);
  return { variables: [...variables], constantes };
}

/** Valeurs à essayer pour un attribut : autour de l'horloge, des bornes et des constantes citées. */
function candidats(modele, m, constantes, maintenant) {
  if (m.type === 'boolean') return [true, false];
  if (m.type === 'enum') return (modele.enums[m.enum]?.values ?? []).map((v) => v.code);
  if (NOMBRES.has(m.type)) {
    const base = [0, 1, 10, m.min, m.max, ...constantes.filter((c) => typeof c === 'number').flatMap((c) => [c - 1, c, c + 1])];
    return [...new Set(base)].filter((n) => typeof n === 'number' && (m.min === undefined || n >= m.min) && (m.max === undefined || n <= m.max) && (m.type !== 'integer' || Number.isInteger(n)));
  }
  const dates = [30, 31, 29, 1, 400].map((j) => maintenant + j * JOUR);
  if (m.type === 'date') return [...dates.map(jourDe), ...(m.notInPast ? [] : [jourDe(maintenant - 400 * JOUR)]), ...constantes.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c))];
  if (m.type === 'datetime') return dates.map((d) => `${jourDe(d)}T10:00`);
  if (m.type === 'time') return ['10:00', '11:00', '09:00', '23:59'];
  if (TEXTES.has(m.type)) return ['Contrôle', ...constantes.filter((c) => typeof c === 'string')].filter((t) => !m.pattern || new RegExp(`^(?:${m.pattern})$`, 'u').test(t));
  return [];
}

/** Évaluation d'une expression sur des valeurs, avec les règles exprimées du modèle ; undefined si elle ne se calcule pas. */
function evaluateur(modele, maintenant) {
  const parametresApplicatifs = Object.fromEntries(Object.entries(modele.settings ?? {}).map(([nom, p]) => [nom, p.default]));
  const contexte = {
    horloge: new Date(maintenant),
    fuseau: modele.app?.locale?.timezone ?? 'UTC',
    parametresApplicatifs,
    regles: (ref, params, courant) => {
      const regle = modele.rules[ref];
      if (regle?.kind !== 'expr') throw new Error('règle hors de portée du contrôle');
      return evaluer(regle.expr, { ...courant, params });
    },
  };
  return (expr, donnees) => {
    try {
      return estVrai(evaluer(expr, { ...contexte, donnees }));
    } catch {
      return undefined;
    }
  };
}

/** Première combinaison des valeurs dont le jugement est celui voulu, ou null. */
function chercher(noms, valeurs, juger, voulu) {
  let essais = 0;
  const poser = (i, donnees) => {
    if (i === noms.length) {
      essais += 1;
      return juger(donnees) === voulu ? { ...donnees } : null;
    }
    for (const v of valeurs[i]) {
      if (essais >= COMBINAISONS) return null;
      const trouve = poser(i + 1, { ...donnees, [noms[i]]: v });
      if (trouve) return trouve;
    }
    return null;
  };
  return poser(0, {});
}

const COMPARAISONS = { after: '>', greaterThan: '>', before: '<', lessThan: '<' };
const OPERATEURS_EN_CLAIR = { after: 'postérieur à', greaterThan: 'supérieur à', before: 'antérieur à', lessThan: 'inférieur à' };

/**
 * Cas des contraintes et des règles exprimées d'une entité : [{ quoi, noms, erreur: { path, code, message?, rule? },
 * faute, juste }], où faute et juste sont des valeurs à envoyer (juste peut être null). saisissable(nom) dit ce que le
 * persona peut écrire ; etats : valeur initiale des attributs d'état, que la création pose.
 */
export function casDesContraintes(modele, ref, { saisissable, etats, maintenant }) {
  const e = modele.entities[ref];
  const calculer = evaluateur(modele, maintenant);
  const cas = [];

  const ajouter = ({ quoi, noms, absent = null, constantes, juger, erreur }) => {
    const libres = [...new Set(noms)].filter((n) => n !== absent && !Object.hasOwn(etats, n));
    if (libres.some((n) => !saisissable(n) || e.members[n]?.kind !== 'attribute')) return;
    if (absent && (!saisissable(absent) || e.members[absent].default !== undefined)) return;
    const valeurs = libres.map((n) => candidats(modele, e.members[n], constantes, maintenant));
    const avec = (donnees) => juger({ ...etats, ...donnees, ...(absent ? { [absent]: null } : {}) });
    const faute = chercher(libres, valeurs, avec, false);
    if (!faute) return;
    cas.push({ quoi, erreur, faute: absent ? { ...faute, [absent]: null } : faute, juste: chercher(libres, valeurs, avec, true) });
  };

  for (const c of e.constraints ?? []) {
    if (COMPARAISONS[c.rule]) {
      const autre = c.than ? { var: c.than } : c.value;
      ajouter({
        quoi: `${c.field} doit être ${OPERATEURS_EN_CLAIR[c.rule]} ${c.than ?? c.value}`,
        noms: [c.field, ...(c.than ? [c.than] : [])], constantes: c.than ? [] : [c.value],
        juger: (d) => calculer({ [COMPARAISONS[c.rule]]: [{ var: c.field }, autre] }, d), erreur: { path: c.field, code: c.rule },
      });
    } else if (c.rule === 'between') {
      ajouter({ quoi: `${c.field} doit être entre ${c.min} et ${c.max}`, noms: [c.field], constantes: [c.min, c.max], juger: (d) => calculer({ '<=': [c.min, { var: c.field }, c.max] }, d), erreur: { path: c.field, code: 'between' } });
    } else if (c.rule === 'requiredIf') {
      const { variables, constantes } = lecture(c.when);
      if (variables.includes(c.field)) continue;
      ajouter({
        quoi: `${c.field} est obligatoire selon ${variables.join(', ')}`, noms: variables, absent: c.field, constantes,
        juger: (d) => { const v = calculer(c.when, d); return v === undefined ? v : !v; }, erreur: { path: c.field, code: 'requiredIf' },
      });
    } else if (c.rule === 'expr') {
      const { variables, constantes } = lecture(c.expr);
      ajouter({ quoi: `« ${c.message} »`, noms: variables, constantes, juger: (d) => calculer(c.expr, d), erreur: { path: '', code: 'expr', message: c.message } });
    }
  }
  for (const refRegle of e.validations ?? []) {
    const regle = modele.rules[refRegle];
    if (regle?.kind !== 'expr') continue;
    const { variables, constantes } = lecture(regle.expr);
    ajouter({ quoi: `règle « ${regle.label} »`, noms: variables, constantes, juger: (d) => calculer(regle.expr, d), erreur: { path: '', code: 'rule', rule: refRegle } });
  }
  return cas;
}

/** Le refus porte-t-il l'erreur attendue ? */
export const porteLErreur = (r, attendue) => (r.corps?.errors ?? []).some((x) => (x.path ?? '') === attendue.path && x.code === attendue.code
  && (attendue.message === undefined || x.message === attendue.message) && (attendue.rule === undefined || x.rule === attendue.rule));

/** Un texte court que la forme (pattern) n'admet pas, ou null. */
export function texteHorsForme(m) {
  const forme = new RegExp(`^(?:${m.pattern})$`, 'u');
  return ['§', '#!', 'a', '0', 'Zz-0_9 §'].find((t) => !forme.test(t) && t.length <= (m.maxLength ?? Infinity)) ?? null;
}

/** La valeur juste avant (sens -1) ou juste après (sens 1) une borne de date, d'instant ou d'heure ; null si elle n'existe pas. */
export function auDelaDe(type, borne, sens, fuseau) {
  if (type === 'date') return jourDe(Date.parse(`${borne}T00:00:00Z`) + sens * JOUR);
  if (type === 'datetime') return new Date(lireInstant(borne, fuseau) + sens * 60_000).toISOString();
  const [h, m] = borne.split(':').map(Number);
  const minutes = h * 60 + m + sens;
  return minutes < 0 || minutes >= 1440 ? null : `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
