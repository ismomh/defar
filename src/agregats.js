// Agrégats d'un écran (docs/metamodele.md, « Agrégats » ; docs/conception-agregats.md) : grammaire des
// colonnes, contrôle des types, libellés. Fonctions pures, partagées par le validateur, le moteur de
// référence, les maquettes et l'éditeur wf. Un membre est décrit sous une forme commune :
// { kind: 'attribute', type, multiline?, scale?, currency?, enum?, label } ou { kind: 'relation', relation, target, label }.

const CHEMIN = '[a-z][A-Za-z0-9]*(\\.[a-z][A-Za-z0-9]*)*';
export const RE_REGROUPEMENT = new RegExp(`^((day|month|year):)?${CHEMIN}$`);
export const RE_MESURE = new RegExp(`^(count|(countDistinct|sum|avg|min|max):${CHEMIN})$`);
export const GRANULARITES = Object.freeze(['day', 'month', 'year']);
export const FONCTIONS = Object.freeze(['count', 'countDistinct', 'sum', 'avg', 'min', 'max']);
/** Composants qui acceptent un agrégat, et leurs bornes (nombre de regroupements, de mesures). */
export const COMPOSANTS_AGREGES = Object.freeze({
  'wf-table': { groupes: [0, 2], mesures: [1, 8] },
  'wf-kpi': { groupes: [0, 0], mesures: [1, 1] },
  'wf-chart': { groupes: [1, 2], mesures: [1, 1] },
});
export const LIMITE_MAX = 500;
export const MAX_REGROUPEMENTS = 2;
export const MAX_MESURES = 8;

const A_UN = new Set(['manyToOne', 'oneToOne']);
const NOMBRES = new Set(['integer', 'decimal', 'amount']);
const TEMPS = new Set(['date', 'datetime', 'time']);

/** Valeur d'attribut (chaîne ou liste) → liste. */
export const listeDe = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

/** Un composant est agrégé dès qu'il porte measure. */
export const estAgrege = (corps) => corps !== null && typeof corps === 'object' && !Array.isArray(corps) && corps.measure !== undefined;

/**
 * Analyse une colonne : sorte 'group' ou 'measure'. Rend { cle, sorte, fonction?, granularite?, chemin }
 * (chemin null pour count), ou null si la colonne sort de la grammaire.
 */
export function analyserColonne(texte, sorte) {
  if (typeof texte !== 'string') return null;
  if (sorte === 'group') {
    if (!RE_REGROUPEMENT.test(texte)) return null;
    const i = texte.indexOf(':');
    return i < 0
      ? { cle: texte, sorte, granularite: null, chemin: texte }
      : { cle: texte, sorte, granularite: texte.slice(0, i), chemin: texte.slice(i + 1) };
  }
  if (!RE_MESURE.test(texte)) return null;
  if (texte === 'count') return { cle: texte, sorte: 'measure', fonction: 'count', chemin: null };
  const i = texte.indexOf(':');
  return { cle: texte, sorte: 'measure', fonction: texte.slice(0, i), chemin: texte.slice(i + 1) };
}

/** Colonne de tri : { cle, sens } (sens -1 pour « - » devant). */
export const analyserTri = (t) => (t.startsWith('-') ? { cle: t.slice(1), sens: -1 } : { cle: t, sens: 1 });

/** Une colonne de tri porte-t-elle un préfixe d'agrégat (count, sum:…, month:…) ? */
export const triPrefixe = (t) => {
  const c = t.replace(/^-/, '');
  return c === 'count' || /^(countDistinct|sum|avg|min|max|day|month|year):/.test(c);
};

/**
 * Parcourt un chemin depuis une entité. acces = { membre(ctx, nom) → descripteur | null, suivant(ctx, descripteur) → ctx | null }.
 * Rend { dernier, probleme } ; probleme = { code, message } (reference-inconnue, chemin-vers-plusieurs).
 * Une cible introuvable (déjà signalée ailleurs) arrête le parcours sans problème, dernier = null.
 */
export function parcourirChemin(chemin, depart, nomDepart, acces) {
  let ctx = depart;
  let nomEntite = nomDepart;
  const segments = chemin.split('.');
  for (const [i, segment] of segments.entries()) {
    const m = acces.membre(ctx, segment);
    if (!m) return { dernier: null, probleme: { code: 'reference-inconnue', message: `« ${segment} » n'est ni un attribut ni une relation de « ${nomEntite} »` } };
    if (m.kind === 'relation' && !A_UN.has(m.relation)) {
      return { dernier: null, probleme: { code: 'chemin-vers-plusieurs', message: `« ${segment} » mène à plusieurs enregistrements : un agrégat ne traverse que des relations vers un seul enregistrement` } };
    }
    if (i === segments.length - 1) return { dernier: m, probleme: null };
    const traversable = m.kind === 'relation' || m.type === 'reference';
    if (!traversable) return { dernier: null, probleme: { code: 'reference-inconnue', message: `« ${segment} » est un attribut de « ${nomEntite} » : le chemin « ${chemin} » ne peut pas aller plus loin` } };
    ctx = acces.suivant(ctx, m);
    nomEntite = m.target ?? m.reference ?? segment;
    if (!ctx) return { dernier: null, probleme: null };
  }
  return { dernier: null, probleme: null };
}

const nomType = (m) => {
  if (m.kind === 'relation') return 'une relation';
  if (m.type === 'text' && m.multiline) return 'un texte long';
  return {
    text: 'un texte', integer: 'un entier', decimal: 'un nombre décimal', amount: 'un montant', date: 'une date', datetime: 'une date-heure',
    time: 'une heure', boolean: 'un booléen', email: 'une adresse électronique', phone: 'un téléphone', url: 'une adresse web', file: 'un fichier',
    image: 'une image', enum: 'une énumération', reference: 'une référence',
  }[m.type] ?? `de type ${m.type}`;
};

/** Problème d'un regroupement sur un membre (message), ou null. */
export function problemeRegroupement(col, m) {
  const lib = `« ${m.label ?? col.chemin} »`;
  const relation = m.kind === 'relation' || m.type === 'reference';
  if (col.granularite) {
    if (relation || !(m.type === 'date' || m.type === 'datetime')) return `regroupement « ${col.cle} » : une granularité (${col.granularite}) s'applique à une date ou une date-heure, ${lib} est ${nomType(m)}`;
    return null;
  }
  if (relation) return null;
  if (m.type === 'datetime') return `regroupement « ${col.cle} » : une date-heure se regroupe par jour, mois ou année (day:, month:, year:) ; sans granularité, chaque instant ferait un groupe`;
  if (m.type === 'text' && m.multiline) return `regroupement « ${col.cle} » : ${lib} est un texte long, on ne regroupe pas dessus`;
  if (['text', 'email', 'enum', 'boolean', 'integer', 'date'].includes(m.type)) return null;
  return `regroupement « ${col.cle} » : ${lib} est ${nomType(m)}, on ne regroupe pas dessus (texte, énumération, booléen, entier, date, relation)`;
}

/** Problème d'une mesure sur un membre (message), ou null. count n'a pas de membre. */
export function problemeMesure(col, m) {
  if (col.fonction === 'count') return null;
  const lib = `« ${m.label ?? col.chemin} »`;
  const relation = m.kind === 'relation' || m.type === 'reference';
  if (col.fonction === 'countDistinct') {
    if (relation) return null;
    if (m.type === 'file' || m.type === 'image' || (m.type === 'text' && m.multiline)) return `mesure « ${col.cle} » : ${lib} est ${nomType(m)}, on n'en compte pas les valeurs distinctes`;
    return null;
  }
  if (col.fonction === 'sum' || col.fonction === 'avg') {
    if (!relation && NOMBRES.has(m.type)) return null;
    return `mesure « ${col.cle} » : ${col.fonction === 'sum' ? 'une somme' : 'une moyenne'} porte sur un nombre, ${lib} est ${nomType(m)}`;
  }
  if (!relation && (NOMBRES.has(m.type) || TEMPS.has(m.type))) return null;
  return `mesure « ${col.cle} » : ${col.fonction === 'min' ? 'un minimum' : 'un maximum'} porte sur un nombre, une date ou une heure, ${lib} est ${nomType(m)}`;
}

/** Échelle d'un attribut numérique : 0 pour un entier, scale (2 par défaut pour un montant). */
export const echelleDe = (m) => (m.type === 'integer' ? 0 : m.scale ?? (m.type === 'amount' ? 2 : 0));

/** Décimales d'une moyenne : deux de plus que l'attribut ; une durée garde les siennes, elle se lit en jours et en heures. */
export const decimalesDeMoyenne = (m) => echelleDe(m) + (m.unit ? 0 : 2);

/**
 * Description d'une colonne dans la réponse (docs/contrat-api.md, « Agrégat ») : key, kind, function,
 * granularity, path, label, type, et selon le type target, enum, currency, scale, unit.
 */
export function colonneDeReponse(col, m) {
  const sortie = { key: col.cle, kind: col.sorte === 'group' ? 'group' : 'measure' };
  if (col.sorte === 'measure') sortie.function = col.fonction;
  if (col.granularite) sortie.granularity = col.granularite;
  if (col.chemin) sortie.path = col.chemin;
  sortie.label = libelleColonne(col, m?.label);
  if (col.sorte === 'measure' && (col.fonction === 'count' || col.fonction === 'countDistinct')) return { ...sortie, type: 'integer' };
  if (col.granularite) return { ...sortie, type: 'text' };
  if (m.kind === 'relation') return { ...sortie, type: 'relation', target: m.target };
  if (m.type === 'reference') return { ...sortie, type: 'relation', target: m.reference };
  const type = col.fonction === 'avg' && m.type === 'integer' ? 'decimal' : m.type;
  const avecType = { ...sortie, type };
  if (m.type === 'enum') avecType.enum = m.enum;
  if (m.type === 'amount' && m.currency) avecType.currency = m.currency;
  if (col.fonction === 'avg') avecType.scale = decimalesDeMoyenne(m);
  else if (m.type === 'decimal' || m.type === 'amount') avecType.scale = echelleDe(m);
  if (m.unit) avecType.unit = m.unit;
  return avecType;
}

const SUFFIXES = { day: 'jour', month: 'mois', year: 'année', sum: 'total', avg: 'moyenne', min: 'minimum', max: 'maximum', countDistinct: 'valeurs distinctes' };

/** Libellé neutre d'une colonne (« Jours ouvrés (total) », « Date de début (mois) », « Nombre »). */
export function libelleColonne(col, libelleMembre) {
  if (col.sorte === 'measure' && col.fonction === 'count') return 'Nombre';
  const base = libelleMembre ?? col.chemin.split('.').pop();
  const suffixe = col.granularite ? SUFFIXES[col.granularite] : col.sorte === 'measure' ? SUFFIXES[col.fonction] : null;
  return suffixe ? `${base} (${suffixe})` : base;
}

/** Colonnes d'un composant agrégé, dans l'ordre (regroupements puis mesures), analysées (null si hors grammaire). */
export function colonnesDu(corps) {
  return [
    ...listeDe(corps.group).map((g) => analyserColonne(g, 'group') ?? { cle: g, sorte: 'group', invalide: true }),
    ...listeDe(corps.measure).map((g) => analyserColonne(g, 'measure') ?? { cle: g, sorte: 'measure', invalide: true }),
  ];
}

/** Cherche un composant d'id donné dans le contenu d'un écran (format wf) : { nom, corps }, ou null. */
export function composantParId(contenu, id) {
  let trouve = null;
  const visiter = (n) => {
    if (trouve) return;
    if (Array.isArray(n)) { n.forEach(visiter); return; }
    if (n === null || typeof n !== 'object') return;
    const [nom] = Object.keys(n);
    const corps = n[nom];
    if (Array.isArray(corps)) { visiter(corps); return; }
    if (corps === null || typeof corps !== 'object') return;
    if (corps.id !== undefined && String(corps.id) === id) { trouve = { nom, corps }; return; }
    visiter(corps.content);
    for (const c of Object.values(corps.slots ?? {})) visiter(c);
  };
  visiter(contenu);
  return trouve;
}
