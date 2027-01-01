// Ce qu'un message peut dire, et à qui il peut partir (docs/conception-delais-et-destinataires.md, D5 à D8) : les
// personnes que porte un objet, et ses champs, par leur libellé. Le modèle ne garde que les noms techniques.
import { resoudre } from '../references.js';
import { libelleParDefaut } from '../resolution.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';

const VERS_UN = new Set(['manyToOne', 'oneToOne']);
const qualifie = (ref, module) => { const r = resoudre(String(ref), module); return `${r.module}:${r.nom}`; };
const libelle = (d, nom) => (typeof d?.label === 'string' ? d.label : null) ?? libelleParDefaut(nom);

/** Relations d'un objet vers une seule personne : [{ nom, label }]. */
export function personnesDeLObjet(espace, module, entite) {
  const utilisateurs = espace.fichiers.get('app.json')?.auth?.user?.entity;
  const def = lecteurAvecCatalogue(espace)(`modules/${module}/domain.json`)?.entities?.[entite];
  if (!utilisateurs || !def) return [];
  return Object.entries(def.relations ?? {}).filter(([, d]) => VERS_UN.has(d?.kind) && typeof d.target === 'string' && qualifie(d.target, module) === qualifie(utilisateurs, module))
    .map(([nom, d]) => ({ nom, label: libelle(d, nom) }));
}

/**
 * Champs qu'un message peut citer : [{ nom, label, type, chemin }]. `nom` est le mot écrit entre doubles accolades dans un
 * message qui lit un événement ; `chemin`, celui d'un message qui lit l'enregistrement. Un objet lié se dit par ce qui le nomme.
 */
export function champsDunMessage(espace, module, entite) {
  const lire = lecteurAvecCatalogue(espace);
  const def = lire(`modules/${module}/domain.json`)?.entities?.[entite];
  if (!def) return [];
  const attributs = Object.entries(def.attributes ?? {}).filter(([, a]) => !['file', 'image'].includes(a?.type) && !a?.renderOnly).map(([nom, a]) => ({ nom, label: libelle(a, nom), type: a?.type, chemin: nom }));
  const relations = Object.entries(def.relations ?? {}).filter(([, d]) => VERS_UN.has(d?.kind) && typeof d.target === 'string').flatMap(([nom, d]) => {
    const r = resoudre(d.target, module);
    const cible = lire(`modules/${r.module}/domain.json`)?.entities?.[r.nom];
    const nommant = cible?.display ?? cible?.key;
    const a = cible?.attributes?.[nommant];
    return a ? [{ nom: `${nom}${nommant.charAt(0).toUpperCase()}${nommant.slice(1)}`, label: libelle(d, nom), type: a.type, chemin: `${nom}.${nommant}` }] : [];
  });
  return [...attributs, ...relations];
}
