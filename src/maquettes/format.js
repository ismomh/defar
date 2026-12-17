// Mise en forme française des valeurs du jeu d'essai, d'après le type de l'attribut (docs/contrat-api.md,
// « Enregistrement ») et la locale de l'application (langue, fuseau, devise). Rend du texte, pas du HTML.

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * @param {{ language?: string, timezone?: string, currency?: string }} locale locale du manifeste
 * @param {object} enums énumérations (référence qualifiée → { values: [{ code, label }] })
 */
export function creerFormat(locale = {}, enums = {}) {
  const langue = locale.language === 'fr' || !locale.language ? 'fr-FR' : locale.language;
  const fuseau = locale.timezone ?? 'UTC';
  const devise = locale.currency ?? null;
  const dateHeure = new Intl.DateTimeFormat(langue, { timeZone: fuseau, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const nombre = new Intl.NumberFormat(langue, { maximumFractionDigits: 2 });
  const montants = new Map();
  const montant = (v, code) => {
    const c = code ?? devise;
    if (!c) return nombre.format(v);
    if (!montants.has(c)) montants.set(c, new Intl.NumberFormat(langue, { style: 'currency', currency: c }));
    return montants.get(c).format(v);
  };

  const libelleEnum = (ref, code) => enums[ref]?.values?.find((x) => x.code === code)?.label ?? code;

  /** Instant ISO → « JJ/MM/AAAA HH:MM » dans le fuseau de l'application. */
  const instant = (v) => {
    const t = Date.parse(v);
    return Number.isNaN(t) ? String(v) : dateHeure.format(new Date(t)).replace(',', '');
  };
  const date = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
  };
  const heure = (v) => String(v).slice(0, 5);

  /** Valeur d'un attribut ou d'une relation, en texte. */
  function valeur(v, membre = {}) {
    if (v === null || v === undefined || v === '') return '';
    if (membre.kind === 'relation') {
      if (Array.isArray(v)) {
        if (membre.composition) return `${v.length} ligne${v.length > 1 ? 's' : ''}`;
        return v.map((x) => (estObjet(x) ? x._display ?? '' : String(x))).join(', ');
      }
      return estObjet(v) ? String(v._display ?? '') : String(v);
    }
    switch (membre.type) {
      case 'date': return date(v);
      case 'datetime': return instant(v);
      case 'time': return heure(v);
      case 'boolean': return v ? 'Oui' : 'Non';
      case 'amount': return typeof v === 'number' ? montant(v, membre.currency) : String(v);
      case 'integer':
      case 'decimal': return typeof v === 'number' ? nombre.format(v) : String(v);
      case 'enum': return libelleEnum(membre.enum, v);
      case 'file':
      case 'image': return estObjet(v) ? String(v.name ?? '') : String(v);
      default:
        if (estObjet(v)) return String(v._display ?? v.label ?? v.name ?? '');
        if (Array.isArray(v)) return v.map((x) => valeur(x, membre)).join(', ');
        return String(v);
    }
  }

  return { langue, fuseau, devise, valeur, instant, date, heure, montant, libelleEnum, nombre: (v) => nombre.format(v) };
}

/** Durée ISO 8601 (P2D, PT4H, P1W…) → « 2 jours », « 4 heures ». */
export function duree(iso) {
  const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(iso ?? ''));
  if (!m) return String(iso ?? '');
  const unites = [['an', 'ans'], ['mois', 'mois'], ['semaine', 'semaines'], ['jour', 'jours'], ['heure', 'heures'], ['minute', 'minutes'], ['seconde', 'secondes']];
  const parts = m.slice(1).map((x, i) => (x ? `${Number(x)} ${Number(x) > 1 ? unites[i][1] : unites[i][0]}` : null)).filter(Boolean);
  return parts.join(' ') || String(iso);
}
