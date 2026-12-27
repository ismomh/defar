// Notes posées sur un schéma pour guider le relecteur (docs/refonte-studio-defar.md, section 6.2, point 9). Elles vivent
// avec la relecture, dans le registre des propositions ou la fiche du brouillon, jamais dans le modèle : elles ne changent
// ni une ligne, ni une décision. Fonctions pures.
import { ErreurEdition } from '../edition.js';
import { champActeur } from '../acteur.js';

/** Au plus par relecture : au-delà, elles ne guident plus personne. */
export const ANNOTATIONS_MAX = 40;
const LONGUEURS = { schema: 200, titre: 200, cible: 300, sur: 200, texte: 500 };
const NOMS = { schema: 'le schéma', titre: 'le nom du schéma', cible: 'le bloc ou le lien', sur: 'le nom du bloc ou du lien', texte: 'la note' };

/**
 * Ajoute ou retire une note. Demande : { schema, titre, cible, sur, texte } (`cible` désigne un bloc ou un lien du
 * schéma, `titre` et `sur` sont leurs noms, gardés parce que l'élément peut disparaître ensuite), ou { retirer: numéro }.
 * Un numéro n'est jamais redonné tant que des notes plus récentes restent : le relecteur peut le citer.
 */
export function annoter(annotations, demande, date = new Date().toISOString()) {
  const liste = annotations ?? [];
  if (demande?.retirer !== undefined) {
    if (!liste.some((a) => a.n === demande.retirer)) throw new ErreurEdition('cette note n\'existe pas, ou n\'existe plus');
    return liste.filter((a) => a.n !== demande.retirer);
  }
  const note = {};
  for (const [cle, max] of Object.entries(LONGUEURS)) {
    const v = typeof demande?.[cle] === 'string' ? demande[cle].trim() : '';
    if (!v) throw new ErreurEdition(`note incomplète : ${NOMS[cle]} manque`);
    if (v.length > max) throw new ErreurEdition(`${NOMS[cle]} est trop long (${max} caractères au plus)`);
    note[cle] = v;
  }
  if (liste.length >= ANNOTATIONS_MAX) throw new ErreurEdition(`cette relecture a déjà ${ANNOTATIONS_MAX} notes : retirez-en avant d'en ajouter`);
  return [...liste, { n: Math.max(0, ...liste.map((a) => a.n)) + 1, date, ...note, ...champActeur() }];
}
