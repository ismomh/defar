// Modèles de cycle de vie de l'organisation (docs/conception-generer-depuis-un-objet.md, G7) : un fichier du même format
// que celui d'un projet, hors de tout projet, nommé par DEFAR_MODELES_DE_CYCLE. Dans le Studio Web, c'est
// <donnees>/studio/modeles-de-cycle.json, que seule la passerelle écrit, pour un administrateur ; dans le studio local,
// le studio l'écrit lui-même. Relu à chaque lecture : un modèle gardé vaut aussitôt dans tous les projets.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { lireTexte, transaction } from './ecriture.js';
import { ErreurEdition } from './edition.js';
import { defautDuModele, MODELES_FOURNIS, SCHEMA_MODELES } from './modeles-cycle.js';
import { nomEnTirets } from './noms.js';
import { ajvPartage, valider } from './schemas.js';

export const fichierDeLOrganisation = (env = process.env) => (env.DEFAR_MODELES_DE_CYCLE ? resolve(env.DEFAR_MODELES_DE_CYCLE) : null);

const analyser = (texte) => {
  if (texte === null) return { $schema: SCHEMA_MODELES, templates: {} };
  const d = JSON.parse(texte);
  const r = valider(ajvPartage(), 'lifecycle-templates', d);
  if (!r.valide) throw new Error(`modèles de l'organisation : ${r.erreurs[0].message}`);
  return d;
};

/** Modèles de l'organisation, ou null sans fichier. Un fichier illisible ne bloque aucun projet : il est ignoré, et dit. */
export function lireModelesDeLOrganisation(fichier = fichierDeLOrganisation()) {
  if (!fichier || !existsSync(fichier)) return null;
  try { return analyser(readFileSync(fichier, 'utf8')); } catch (e) { console.error(`modèles de cycle de l'organisation ignorés : ${e.message}`); return null; }
}

const refus = (message, champ, code = 'modele-de-cycle-invalide') => { throw new ErreurEdition(message, { code, ...(champ ? { champ } : {}) }); };

/**
 * Un geste sur les modèles de l'organisation, sous le verrou commun. `geste` : { action: 'garder', modele?, definition }
 * (sans `modele`, le nom vient du libellé), { action: 'supprimer' | 'masquer' | 'retablir', modele }. Un modèle fourni ne
 * se supprime pas : il se masque, et se rétablit. Rend { modele, document }.
 */
export function ecrireModelesDeLOrganisation(fichier, geste, { ecrivain = 'studio' } = {}) {
  const { action, definition } = geste ?? {};
  let { modele } = geste ?? {};
  if (!['garder', 'supprimer', 'masquer', 'retablir'].includes(action)) refus('geste inconnu sur les modèles de l\'organisation');
  if (action !== 'garder' && typeof modele !== 'string') refus('le modèle à changer est attendu', 'modele');
  mkdirSync(dirname(fichier), { recursive: true });
  return transaction(dirname(fichier), (tx) => {
    const d = analyser(lireTexte(fichier));
    const caches = new Set(d.hidden ?? []);
    if (action === 'garder') {
      if (typeof definition?.label !== 'string') refus('un modèle porte un nom', 'label');
      const meme = Object.entries({ ...MODELES_FOURNIS, ...d.templates }).find(([n, m]) => n !== modele && !caches.has(n) && m.label.trim().toLowerCase() === definition.label.trim().toLowerCase());
      if (meme) refus(`l'organisation a déjà un modèle « ${meme[1].label} »`, 'label', 'modele-de-cycle-existant');
      modele ??= nomEnTirets(definition.label, [...Object.keys(d.templates), ...Object.keys(MODELES_FOURNIS)]);
      const defaut = defautDuModele(modele, definition);
      if (defaut) refus(`modèle de cycle refusé : ${defaut}`);
      d.templates[modele] = definition;
      caches.delete(modele);
    } else if (action === 'supprimer') {
      if (!Object.hasOwn(d.templates, modele)) refus(Object.hasOwn(MODELES_FOURNIS, modele) ? 'un modèle fourni ne se supprime pas : masquez-le' : 'ce modèle n\'existe pas, ou n\'existe plus', 'modele', 'modele-de-cycle-inconnu');
      delete d.templates[modele];
    } else {
      if (!Object.hasOwn(MODELES_FOURNIS, modele)) refus('seul un modèle fourni se masque', 'modele', 'modele-de-cycle-inconnu');
      if (action === 'masquer') caches.add(modele); else caches.delete(modele);
    }
    if (caches.size) d.hidden = [...caches].sort(); else delete d.hidden;
    tx.ecrire(fichier, `${JSON.stringify(d, null, 2)}\n`);
    return { modele, document: d };
  }, { ecrivain });
}
