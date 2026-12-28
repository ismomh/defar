// Noms techniques tirés de ce que l'analyste écrit : il donne un libellé, le nom s'en déduit. Calcul pur, partagé par le
// studio (clients/studio/src/metier/noms.ts) et par la génération depuis un objet (src/generation-objet.js).
const motsDe = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const capitale = (m) => m.charAt(0).toUpperCase() + m.slice(1).toLowerCase();

/** Nom libre parmi ceux déjà pris : « montant », puis « montant2 ». */
export function libre(nom, pris, separateur = '') {
  const deja = new Set(pris);
  let n = nom;
  for (let i = 2; deja.has(n); i += 1) n = `${nom}${separateur}${i}`;
  return n;
}
/** « Équipement prêté » → EquipementPrete. */
export function nomDObjet(libelle, pris = []) {
  const nom = motsDe(libelle).map(capitale).join('').slice(0, 48) || 'Objet';
  return libre(/^[A-Z]/.test(nom) ? nom : `Objet${nom}`, pris);
}
/** « Numéro d'inventaire » → numeroDInventaire. */
export function nomDeChamp(libelle, pris = []) {
  const nom = motsDe(libelle).map((m, i) => (i ? capitale(m) : m.toLowerCase())).join('').slice(0, 48) || 'champ';
  return libre(/^[a-z]/.test(nom) ? nom : `champ${nom}`, pris);
}
/** « Valider la demande » → valider-la-demande (transition, circuit, fonctionnalité). */
export function nomEnTirets(libelle, pris = []) {
  const nom = motsDe(libelle).join('-').toLowerCase().slice(0, 48).replace(/-+$/, '') || 'nouveau';
  return libre(/^[a-z]/.test(nom) ? nom : `n-${nom}`, pris, '-');
}
/** Valeurs d'une liste, une par ligne : le code de chacune est tiré de son libellé, sans reprendre un code déjà pris. */
export function valeursDuTexte(texte, pris = []) {
  const vus = new Set(pris);
  return texte.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((label) => {
    let code = motsDe(label).join('_').toUpperCase() || 'VALEUR';
    if (!/^[A-Z]/.test(code)) code = `V_${code}`;
    code = libre(code, vus, '_');
    vus.add(code);
    return { code, label };
  });
}
/** « nomComplet » → « Nom complet » : libellé d'un membre qui n'en déclare pas. */
export function libelleParDefaut(nom) {
  const mots = nom.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return mots.charAt(0).toUpperCase() + mots.slice(1);
}
