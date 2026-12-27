// Noms tirés de ce que l'analyste écrit : il donne un libellé, le nom technique s'en déduit et ne se voit que dans les
// réglages. Calcul pur.
export const MOTIF_TYPE = '^[A-Z][A-Za-z0-9]*$';
export const MOTIF_MEMBRE = '^[a-z][A-Za-z0-9]*$';
export const MESSAGE_TYPE = 'Un nom technique d\'objet ou de liste commence par une majuscule, sans espace ni accent (ex. DemandeAcces).';
export const MESSAGE_MEMBRE = 'Un nom technique d\'attribut commence par une minuscule, sans espace ni accent (ex. dateDebut).';

const motsDe = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const capitale = (m: string) => m.charAt(0).toUpperCase() + m.slice(1).toLowerCase();

/** Nom libre parmi ceux déjà pris : « montant », puis « montant2 ». */
export function libre(nom: string, pris: Iterable<string>, separateur = ''): string {
  const deja = new Set(pris);
  let n = nom;
  for (let i = 2; deja.has(n); i += 1) n = `${nom}${separateur}${i}`;
  return n;
}
/** « Équipement prêté » → EquipementPrete. */
export function nomDObjet(libelle: string, pris: Iterable<string> = []): string {
  const nom = motsDe(libelle).map(capitale).join('').slice(0, 48) || 'Objet';
  return libre(/^[A-Z]/.test(nom) ? nom : `Objet${nom}`, pris);
}
/** « Numéro d'inventaire » → numeroDInventaire. */
export function nomDeChamp(libelle: string, pris: Iterable<string> = []): string {
  const nom = motsDe(libelle).map((m, i) => (i ? capitale(m) : m.toLowerCase())).join('').slice(0, 48) || 'champ';
  return libre(/^[a-z]/.test(nom) ? nom : `champ${nom}`, pris);
}
/** « Valider la demande » → valider-la-demande (transition, circuit, fonctionnalité). */
export function nomEnTirets(libelle: string, pris: Iterable<string> = []): string {
  const nom = motsDe(libelle).join('-').toLowerCase().slice(0, 48).replace(/-+$/, '') || 'nouveau';
  return libre(/^[a-z]/.test(nom) ? nom : `n-${nom}`, pris, '-');
}
/** Valeurs d'une liste, une par ligne : le code de chacune est tiré de son libellé, sans reprendre un code déjà pris. */
export function valeursDuTexte(texte: string, pris: Iterable<string> = []): { code: string; label: string }[] {
  const vus = new Set(pris);
  return texte.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((label) => {
    let code = motsDe(label).join('_').toUpperCase() || 'VALEUR';
    if (!/^[A-Z]/.test(code)) code = `V_${code}`;
    code = libre(code, vus, '_');
    vus.add(code);
    return { code, label };
  });
}

const LIENS = new Set(['de', 'du', 'des', 'à', 'au', 'aux', 'en', 'pour', 'par', 'sur', 'sans', 'avec', 'et', 'la', 'le', 'les']);
const plurielDUnMot = (m: string) => (/[sxz]$/i.test(m) ? m : /(eau|au|eu)$/i.test(m) ? `${m}x` : /al$/i.test(m) ? `${m.slice(0, -1)}ux` : `${m}s`);
/** Pluriel proposé d'un libellé, à corriger au besoin : les mots jusqu'à la première préposition (« Demandes d'achat »). */
export function auPluriel(libelle: string): string {
  let fini = false;
  return libelle.trim().split(' ').map((m) => {
    if (fini || !m) return m;
    if (LIENS.has(m.toLowerCase()) || /^[dl]['’]/i.test(m)) { fini = true; return m; }
    return plurielDUnMot(m);
  }).join(' ');
}
