// Rapprocher deux textes par leurs mots, sans l'assistant : recherche, suggestions de liens, texte du besoin. Pur, importé
// aussi par le client du studio.
/** Texte comparé : minuscules, sans accents ni espaces superflus. */
export const normaliser = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const VIDES = new Set('un une des les la le aux par pour sur dans avec sans que qui dont est sont etre peut peuvent doit doivent son ses leur leurs cette ces tout tous toute toutes plus moins puis ensuite chaque entre meme ainsi donc mais non pas ont ete vers chez lui elle ils elles nous vous application'.split(' '));
/** Mots qui comptent, sans accents ni pluriel. */
export const motsDe = (t) => [...new Set(normaliser(t).split(/[^a-z0-9]+/).map((m) => (m.length > 3 ? m.replace(/[sx]$/, '') : m)).filter((m) => m.length > 2 && !VIDES.has(m)))];
/** « demande » et « demandeur », « saisit » et « saisir » : même début, même longueur à trois lettres près. */
export function memeMot(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 3) return false;
  let n = 0;
  while (n < a.length && a[n] === b[n]) n += 1;
  return n >= 5 && n >= Math.min(a.length, b.length) - 2;
}
