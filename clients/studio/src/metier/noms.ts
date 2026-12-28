// Noms tirés de ce que l'analyste écrit : il donne un libellé, le nom technique s'en déduit et ne se voit que dans les
// réglages. Les calculs sont ceux de src/noms.js, que le serveur partage.
export { libre, nomDObjet, nomDeChamp, nomEnTirets, valeursDuTexte } from '../../../../src/noms.js';

export const MOTIF_TYPE = '^[A-Z][A-Za-z0-9]*$';
export const MOTIF_MEMBRE = '^[a-z][A-Za-z0-9]*$';
export const MESSAGE_TYPE = 'Un nom technique d\'objet ou de liste commence par une majuscule, sans espace ni accent (ex. DemandeAcces).';
export const MESSAGE_MEMBRE = 'Un nom technique d\'attribut commence par une minuscule, sans espace ni accent (ex. dateDebut).';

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
