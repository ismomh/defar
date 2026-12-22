// Délais par étape (docs/conception-rapports.md, décision R6 ; docs/metamodele.md, « Délais par étape ») : un composant
// agrégé de source « steps » compte les étapes décidées des circuits d'une entité au lieu de ses enregistrements.
// Chaque rangée comptée porte les membres de l'enregistrement et ceux de l'étape, décrits ici. Fonctions pures,
// partagées par le validateur, le moteur de référence, les maquettes et l'éditeur wf.

export const SOURCE_DES_ETAPES = 'steps';
export const CAPACITE_DES_DELAIS = 'stepDurations/1';

const membre = (label, type, plus = {}) => Object.freeze({ kind: 'attribute', type, label, ...plus });

/** Membres propres d'une étape décidée. La personne qui a décidé n'en est pas un : jamais de délai par personne. */
export const MEMBRES_DES_ETAPES = Object.freeze({
  step: membre('Étape', 'text'),
  circuit: membre('Circuit', 'text'),
  outcome: membre('Décision', 'text'),
  round: membre('Tour', 'integer'),
  openedAt: membre('Attendue depuis', 'datetime'),
  decidedAt: membre('Décidée le', 'datetime'),
  duration: membre('Délai', 'decimal', { scale: 2, unit: 'hours' }),
});

/** Libellés de `outcome`. */
export const ISSUES_DES_ETAPES = Object.freeze({ approved: 'Accord', rejected: 'Refus' });

/** Entité résolue vue par la source : ses membres, puis ceux de l'étape. Sans source, l'entité elle-même. */
export const entiteDeLaSource = (e, source) => (source === undefined || !e ? e : { ...e, members: { ...e.members, ...MEMBRES_DES_ETAPES } });

/** Les circuits d'approbation que des workflows portent sur une entité : l'un d'eux en a-t-il ? */
export const aUnCircuit = (workflows, ref) => (workflows ?? []).some((w) => w.entity === ref && Object.keys(w.approvals ?? {}).length > 0);

/** Premier membre d'une entité qui porte le nom d'un membre propre des étapes, ou null : la source y serait ambiguë. */
export const membreAmbigu = (noms) => Object.keys(MEMBRES_DES_ETAPES).find((n) => noms.includes(n)) ?? null;

/** Un contenu d'écran calcule-t-il des délais (un composant de source « steps ») ? */
export function calculeDesDelais(contenu) {
  if (Array.isArray(contenu)) return contenu.some(calculeDesDelais);
  if (contenu === null || typeof contenu !== 'object') return false;
  const corps = Object.values(contenu)[0];
  if (Array.isArray(corps)) return calculeDesDelais(corps);
  if (corps === null || typeof corps !== 'object') return false;
  return (corps.source === SOURCE_DES_ETAPES && corps.measure !== undefined) || calculeDesDelais(corps.content) || Object.values(corps.slots ?? {}).some(calculeDesDelais);
}

/** Libellé d'un membre propre des étapes cité par un composant de cette source, ou undefined (le chemin est celui de l'entité). */
export const libelleDEtape = (source, chemin) => (source === SOURCE_DES_ETAPES && Object.hasOwn(MEMBRES_DES_ETAPES, chemin) ? MEMBRES_DES_ETAPES[chemin].label : undefined);

/** Durée en heures → « 45 min », « 5 h 30 », « 3 j 4 h » : un jour y vaut 24 heures, comme les échéances des étapes. */
export function dureeEnClair(heures) {
  const minutes = Math.round(heures * 60);
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, '0')}` : ''}`;
  const h = Math.round(minutes / 60);
  return `${Math.floor(h / 24)} j${h % 24 ? ` ${h % 24} h` : ''}`;
}
