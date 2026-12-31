// Nombres, montants et tailles, écrits dans la langue de l'application.

const formateurs = new Map<string, Intl.NumberFormat>();

function formateur(langue: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const cle = `${langue}|${JSON.stringify(options)}`;
  let f = formateurs.get(cle);
  if (!f) {
    f = new Intl.NumberFormat(langue, options);
    formateurs.set(cle, f);
  }
  return f;
}

const estNombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Nombre entier ou décimal : séparateurs de la langue, au plus `decimales` chiffres après la virgule. */
export function formaterNombre(valeur: unknown, langue = 'fr', decimales?: number): string {
  if (!estNombre(valeur)) return '';
  // Au plus : « 50 » et non « 50,000 » (qu'on lirait cinquante mille).
  const options: Intl.NumberFormatOptions = { maximumFractionDigits: decimales ?? 6 };
  return formateur(langue, options).format(valeur);
}

/** Devise connue de l'environnement ? (code ISO 4217) */
export function deviseValide(devise: string | undefined | null): devise is string {
  if (!devise || !/^[A-Z]{3}$/.test(devise)) return false;
  try {
    formateur('fr', { style: 'currency', currency: devise });
    return true;
  } catch {
    return false;
  }
}

/**
 * Montant avec sa devise (« 12 500 F CFA ») ; sans devise connue, le nombre seul. Avec l'échelle du
 * modèle, le montant a exactement ce nombre de décimales ; sans elle, celles de la devise au moins,
 * et jamais de centimes cachés (21 476,55 F CFA ne s'écrit pas 21 477 F CFA). `auPlus` borne alors les décimales.
 */
export function formaterMontant(valeur: unknown, devise: string | undefined | null, langue = 'fr', decimales?: number, auPlus = 6): string {
  if (!estNombre(valeur)) return '';
  if (!deviseValide(devise)) return formaterNombre(valeur, langue, decimales ?? auPlus);
  const options: Intl.NumberFormatOptions = { style: 'currency', currency: devise };
  if (decimales !== undefined) {
    options.minimumFractionDigits = decimales;
    options.maximumFractionDigits = decimales;
  } else {
    const usuelles = Math.min(decimalesDeDevise(devise), auPlus);
    options.minimumFractionDigits = usuelles;
    options.maximumFractionDigits = auPlus;
  }
  return formateur(langue, options).format(valeur);
}

/** Symbole ou abréviation de la devise dans la langue (« F CFA », « € »). */
export function symboleDeDevise(devise: string | undefined | null, langue = 'fr'): string {
  if (!deviseValide(devise)) return devise ?? '';
  const partie = formateur(langue, { style: 'currency', currency: devise }).formatToParts(0).find((p) => p.type === 'currency');
  return partie?.value.trim() ?? devise;
}

/** Nombre de décimales habituel de la devise (0 pour le franc CFA, 2 pour l'euro). */
export function decimalesDeDevise(devise: string | undefined | null): number {
  if (!deviseValide(devise)) return 2;
  return formateur('fr', { style: 'currency', currency: devise }).resolvedOptions().maximumFractionDigits ?? 2;
}

/** Taille de fichier lisible : « 820 octets », « 1,4 Mo ». */
export function formaterTaille(octets: unknown, langue = 'fr'): string {
  if (!estNombre(octets) || octets < 0) return '';
  if (octets < 1024) return `${formateur(langue, { maximumFractionDigits: 0 }).format(octets)} octet${octets > 1 ? 's' : ''}`;
  const unites = ['Ko', 'Mo', 'Go', 'To'];
  let valeur = octets / 1024;
  let i = 0;
  while (valeur >= 1024 && i < unites.length - 1) {
    valeur /= 1024;
    i += 1;
  }
  return `${formateur(langue, { maximumFractionDigits: valeur < 10 ? 1 : 0 }).format(valeur)} ${unites[i]}`;
}

/** Taille maximale du modèle (« 2MB », « 500KB ») en octets ; null si illisible. */
export function lireTailleMaximale(texte: string | undefined | null): number | null {
  const m = /^(\d+(?:\.\d+)?)\s*(B|KB|MB|GB)?$/i.exec(texte ?? '');
  if (!m) return null;
  const facteur = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 }[(m[2] ?? 'B').toUpperCase() as 'B' | 'KB' | 'MB' | 'GB'];
  return Number(m[1]) * facteur;
}

/** Taille maximale du modèle écrite pour l'utilisateur : « 2MB » → « 2 Mo ». */
export function formaterTailleMaximale(texte: string | undefined | null): string {
  const m = /^(\d+(?:\.\d+)?)\s*(B|KB|MB|GB)?$/i.exec(texte ?? '');
  if (!m) return texte ?? '';
  const unite = { B: 'octets', KB: 'Ko', MB: 'Mo', GB: 'Go' }[(m[2] ?? 'B').toUpperCase() as 'B' | 'KB' | 'MB' | 'GB'];
  return `${m[1]!.replace('.', ',')} ${unite}`;
}
