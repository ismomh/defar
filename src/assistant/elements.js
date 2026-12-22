// Lecture d'un élément du modèle par l'assistant (outil element_lire, docs/conception-studio-echelle.md, décision 13
// et section 11) : la même fiche que GET /api/modele/element du studio (src/studio/fiches.js), en données, sans le
// rendu HTML d'un écran. L'IA lit ainsi une entité, un cycle, un rôle… au lieu du fichier entier qui le porte.
// Comme la fiche du studio, elle ne lit jamais les scénarios tenus à l'écart (l'index des utilisations les ignore).
import { ElementIntrouvable, elementDemande, ficheElement } from '../studio/fiches.js';
import { ElementInconnu } from '../studio/modele.js';
import { elementDeLAdresse } from '../studio/adresses.js';
import { indexDesUtilisations } from '../utilisations.js';
import { empreinteEspace } from './propositions.js';
import { idsTenusAEcart } from './scenarios.js';

/** Sortes dont la fiche dit ses expressions en phrase, sur le modèle résolu (comme le studio). */
const AVEC_MODELE = new Set(['cycle', 'transition', 'regle']);

/**
 * Élément visé par l'entrée de l'outil : { adresse } (adresse du studio, `#/modele/...`) ou { sorte, module, nom,
 * fonctionnalite?, cycle? }. Un membre désigne son entité ; une structure (donnée du jeu d'essai) n'a pas de fiche.
 */
export function elementDeLEntree(entree = {}) {
  if (typeof entree.adresse === 'string' && entree.adresse) {
    const adresse = entree.adresse.trim();
    // La matrice des rôles applicatifs s'ouvre par l'entrée « Droits » elle-même (#/modele/droits).
    if (adresse === '#/modele/droits') return elementDemande({ sorte: 'droitsApplication' });
    if (adresse === '#/modele/application') return elementDemande({ sorte: 'application' });
    if (adresse === '#/modele/essai') return elementDemande({ sorte: 'jeuEssai' });
    const e = elementDeLAdresse(adresse);
    if (!e) throw new ElementInconnu(`adresse illisible : « ${entree.adresse} » (attendu : une adresse du studio, #/modele/…)`);
    if (e.sorte === 'membre') return elementDemande({ sorte: 'entite', module: e.module, nom: e.entite });
    if (e.sorte === 'structure') throw new ElementInconnu('une structure est une donnée du jeu d\'essai, sans fiche : lisez trial.json par projet_lire');
    return elementDemande(e);
  }
  return elementDemande(entree);
}

/**
 * Lecteur d'éléments d'une session : (espace, entree) → fiche. L'index des utilisations est gardé tant que l'espace
 * garde son empreinte ; le modèle résolu (gardes, conditions, règles en phrase) vient de l'aperçu partagé du studio,
 * chargé seulement quand une fiche le demande. La fiche est celle du studio, champ `html` (rendu d'un écran) retiré.
 */
export function lecteurDElements() {
  let garde = null;
  const indexDe = (espace) => {
    const empreinte = empreinteEspace(espace);
    if (garde?.empreinte !== empreinte) garde = { empreinte, index: indexDesUtilisations(espace) };
    return garde.index;
  };
  return async (espace, entree) => {
    const element = elementDeLEntree(entree);
    let modele = null;
    if (AVEC_MODELE.has(element.sorte)) {
      const { modeleResolu } = await import('../studio/apercu.js');
      modele = await modeleResolu(espace, espace.catalogue);
    }
    // Un scénario tenu à l'écart est inconnu de l'assistant : le même refus que pour un nom qui n'existe pas.
    if (element.sorte === 'scenario' && idsTenusAEcart(espace).has(`${element.module}:${element.nom}`)) {
      throw new ElementIntrouvable(`l'élément scenario « ${element.nom} » n'existe pas dans le module « ${element.module} »`);
    }
    try {
      const { html, ...fiche } = ficheElement(espace, element, { index: indexDe(espace), modele });
      // Une approbation faite sur un scénario tenu à l'écart ne dit pas son nom (comme projet_lire de signoffs.json).
      if (fiche.approbation?.scenario && idsTenusAEcart(espace).has(fiche.approbation.scenario)) {
        fiche.approbation = { ...fiche.approbation, scenario: '(tenu à l\'écart)', enregistrement: null };
      }
      return fiche;
    } catch (e) {
      if (e instanceof ElementIntrouvable) {
        const illisible = [...(espace.illisibles?.keys() ?? [])].find((f) => (element.module ? f.startsWith(`modules/${element.module}/`) : true));
        if (illisible) throw new ElementInconnu(`le fichier « ${illisible} » est illisible : l'élément ne peut pas être lu tant qu'il ne l'est pas redevenu`);
      }
      throw e;
    }
  };
}
