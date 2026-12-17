// Dates et heures. Les instants de l'API sont en temps universel ; l'application les affiche et les
// saisit dans SON fuseau (locale.timezone du manifeste), jamais dans celui du navigateur.
//
// Trois formes circulent :
//   - instant : « 2027-01-11T09:00:00Z » (API, type datetime) ;
//   - heure locale : « 2027-01-11T09:00:00 », sans décalage, lue dans le fuseau de l'application ;
//   - date : « 2027-01-11 » et heure : « 09:00:00 » (API, types date et time), sans fuseau.

const formateurs = new Map<string, Intl.DateTimeFormat>();

function formateurDeParties(fuseau: string): Intl.DateTimeFormat {
  let f = formateurs.get(fuseau);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: fuseau, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formateurs.set(fuseau, f);
  }
  return f;
}

/** Le fuseau est-il connu de l'environnement ? */
export function fuseauValide(fuseau: string | undefined | null): fuseau is string {
  if (!fuseau) return false;
  try {
    formateurDeParties(fuseau);
    return true;
  } catch {
    return false;
  }
}

interface Parties { annee: number; mois: number; jour: number; heure: number; minute: number; seconde: number }

function partiesDans(ms: number, fuseau: string): Parties {
  const p: Record<string, number> = {};
  for (const { type, value } of formateurDeParties(fuseau).formatToParts(new Date(ms))) {
    if (type !== 'literal') p[type] = Number(value);
  }
  return { annee: p.year!, mois: p.month!, jour: p.day!, heure: p.hour! % 24, minute: p.minute!, seconde: p.second! };
}

const deux = (n: number) => String(n).padStart(2, '0');
const quatre = (n: number) => String(n).padStart(4, '0');

/** Décalage du fuseau par rapport au temps universel à cet instant, en millisecondes (positif à l'est). */
export function decalageDuFuseau(ms: number, fuseau: string): number {
  const p = partiesDans(ms, fuseau);
  const commeUtc = Date.UTC(p.annee, p.mois - 1, p.jour, p.heure, p.minute, p.seconde);
  return commeUtc - Math.floor(ms / 1000) * 1000;
}

/** Instant (ISO 8601, avec décalage) → millisecondes, ou null si la valeur n'en est pas un. */
export function lireInstant(valeur: unknown): number | null {
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(valeur)) return null;
  const ms = Date.parse(valeur);
  return Number.isNaN(ms) ? null : ms;
}

/** Instant ISO en temps universel, sans millisecondes inutiles (la forme que rend l'API). */
export function enInstant(ms: number): string {
  return new Date(ms).toISOString().replace('.000Z', 'Z');
}

/** Instant de l'API → heure locale « AAAA-MM-JJTHH:MM:SS » dans le fuseau de l'application. */
export function instantVersLocal(instant: string, fuseau: string): string | null {
  const ms = lireInstant(instant);
  if (ms === null) return null;
  const p = partiesDans(ms, fuseau);
  return `${quatre(p.annee)}-${deux(p.mois)}-${deux(p.jour)}T${deux(p.heure)}:${deux(p.minute)}:${deux(p.seconde)}`;
}

/**
 * Heure locale « AAAA-MM-JJTHH:MM[:SS] » dans le fuseau de l'application → instant de l'API.
 * Une heure qui n'existe pas (passage à l'heure d'été) est décalée vers l'avant ; une heure qui
 * existe deux fois (retour à l'heure d'hiver) désigne la première.
 */
export function localVersInstant(local: string, fuseau: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(local);
  if (!m) return null;
  const [annee, mois, jour, heure, minute, seconde] = m.slice(1).map((x) => Number(x ?? 0)) as [number, number, number, number, number, number];
  const commeUtc = Date.UTC(annee, mois - 1, jour, heure, minute, seconde);
  if (Number.isNaN(commeUtc)) return null;
  // Le décalage dépend de l'instant cherché : on l'estime de part et d'autre, puis on garde le
  // candidat qui redonne bien l'heure locale demandée — le plus ancien si elle existe deux fois.
  const avant = decalageDuFuseau(commeUtc - 86_400_000, fuseau);
  const apres = decalageDuFuseau(commeUtc + 86_400_000, fuseau);
  const candidats = [...new Set([commeUtc - Math.max(avant, apres), commeUtc - Math.min(avant, apres)])].sort((a, b) => a - b);
  for (const candidat of candidats) {
    if (candidat + decalageDuFuseau(candidat, fuseau) === commeUtc) return enInstant(candidat);
  }
  // Heure inexistante : on applique le décalage d'avant le changement, ce qui la pousse après le saut.
  return enInstant(commeUtc - avant);
}

/** Date « AAAA-MM-JJ » valide, ou null. */
export function lireDate(valeur: unknown): { annee: number; mois: number; jour: number } | null {
  const m = typeof valeur === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur) : null;
  if (!m) return null;
  const [annee, mois, jour] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(annee, mois - 1, jour));
  return d.getUTCFullYear() === annee && d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour ? { annee, mois, jour } : null;
}

/** Date de l'API → « JJ/MM/AAAA » (vide si la valeur n'est pas une date). */
export function formaterDate(valeur: unknown): string {
  const d = lireDate(valeur);
  return d ? `${deux(d.jour)}/${deux(d.mois)}/${quatre(d.annee)}` : '';
}

/** Heure de l'API (« HH:MM[:SS] ») → « HH:MM ». */
export function formaterHeure(valeur: unknown): string {
  const m = typeof valeur === 'string' ? /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(valeur) : null;
  return m ? `${m[1]}:${m[2]}` : '';
}

/** Instant de l'API → « JJ/MM/AAAA HH:MM » dans le fuseau de l'application. */
export function formaterInstant(valeur: unknown, fuseau: string): string {
  const local = typeof valeur === 'string' ? instantVersLocal(valeur, fuseau) : null;
  if (!local) return '';
  return `${local.slice(8, 10)}/${local.slice(5, 7)}/${local.slice(0, 4)} ${local.slice(11, 16)}`;
}

/** Instant de l'API → « lundi 4 janvier 2027 à 08:00 » dans le fuseau et la langue de l'application. */
export function formaterInstantLong(valeur: unknown, fuseau: string, langue = 'fr'): string {
  const ms = lireInstant(valeur);
  if (ms === null) return '';
  const date = new Intl.DateTimeFormat(langue, { timeZone: fuseau, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));
  const local = instantVersLocal(valeur as string, fuseau)!;
  return `${date} à ${local.slice(11, 16)}`;
}

/** Nom court du fuseau à un instant (« UTC », « UTC+1 »…), pour lever toute ambiguïté à l'écran. */
export function nomDuDecalage(ms: number, fuseau: string): string {
  const minutes = Math.round(decalageDuFuseau(ms, fuseau) / 60_000);
  if (minutes === 0) return 'UTC';
  const signe = minutes > 0 ? '+' : '−';
  const absolu = Math.abs(minutes);
  const heures = Math.floor(absolu / 60);
  const reste = absolu % 60;
  return `UTC${signe}${heures}${reste ? `:${deux(reste)}` : ''}`;
}
