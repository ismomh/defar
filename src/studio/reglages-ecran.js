// Réglages complets d'un écran existant (docs/studio.md, « Régler un écran jusqu'au bout ») : ce que la fiche ne porte
// pas, pour rester légère (les objets du module avec leurs champs et leurs filtres, les écrans qu'une ligne peut ouvrir,
// ce qui manque à l'écran), et la copie d'un écran. Fonctions pures sur un espace en mémoire : rien n'est écrit.
import { nomDEcran, objetPourUnEcran, remarquesDeLEcran } from '../gabarits-ecran.js';
import { DemandeInvalide } from './creation-ecran.js';

const NOM = /^[A-Za-z0-9_-]{1,120}$/;
const lieuDe = ({ module, fonctionnalite, ecran }) => `modules/${module}/features/${fonctionnalite}/screens/${ecran}.json`;

function ecranDemande(espace, demande) {
  for (const cle of ['module', 'fonctionnalite', 'ecran']) if (typeof demande[cle] !== 'string' || !NOM.test(demande[cle])) throw new DemandeInvalide(`écran attendu : « ${cle} » manquant ou illisible`);
  const doc = espace.fichiers.get(lieuDe(demande));
  if (!doc) throw new DemandeInvalide('cet écran n\'existe pas dans le modèle actuel', 404);
  return doc;
}

/**
 * De quoi régler les composants d'un écran : { objets: [{ nom, label, pluriel, champs, etat, filtres, dates, ecrans }],
 * remarques: [{ code, message, membres? }] }. Les champs d'un objet sont ceux qu'on lit directement sur lui.
 */
export function reglagesDeLEcran(espace, demande) {
  const doc = ecranDemande(espace, demande);
  const { module } = demande;
  const noms = Object.keys(espace.fichiers.get(`modules/${module}/domain.json`)?.entities ?? {});
  return {
    objets: noms.map((nom) => objetPourUnEcran(espace, module, nom)).filter(Boolean).map((o) => ({
      nom: o.entite, label: o.label.singulier, pluriel: o.label.pluriel, etat: o.etat, dates: o.dates, filtres: o.filtres, ecrans: o.ecrans,
      champs: o.champs.map(({ chemin, label, type, requis, long }) => ({ chemin, label, type, ...(requis ? { requis } : {}), ...(long ? { long } : {}) })),
    })),
    remarques: remarquesDeLEcran(espace, module, doc),
  };
}

/** Écrans du projet à corriger, comptés : { « module/fonctionnalité/écran »: nombre }. */
export function ecransACorriger(espace) {
  const sortie = {};
  for (const [fichier, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/([^/]+)\/screens\/([^/]+)\.json$/.exec(fichier);
    const n = m ? remarquesDeLEcran(espace, m[1], doc).length : 0;
    if (n) sortie[`${m[1]}/${m[2]}/${m[3]}`] = n;
  }
  return sortie;
}

/** Écrans du module : leurs noms sont uniques dans tout le module. */
const nomsPris = (espace, module) => [...espace.fichiers.keys()].map((f) => new RegExp(`^modules/${module}/features/[^/]+/screens/([^/]+)\\.json$`).exec(f)?.[1]).filter(Boolean);

/**
 * Copie d'un écran sous un autre titre, dans la même fonctionnalité ou une autre du module : { ecran, operations }.
 * La copie n'entre dans aucun menu : c'est à l'analyste de dire par où on y arrive.
 */
export function copierEcran(espace, demande) {
  const doc = ecranDemande(espace, demande);
  const { module } = demande;
  const vers = demande.vers ?? demande.fonctionnalite;
  const titre = typeof demande.titre === 'string' ? demande.titre.trim() : '';
  if (!titre || titre.length > 200) throw new DemandeInvalide('donnez un titre à la copie');
  if (!NOM.test(vers) || !espace.fichiers.has(`modules/${module}/features/${vers}/feature.json`)) throw new DemandeInvalide('cette fonctionnalité n\'existe pas dans le modèle actuel', 404);
  const ecran = nomDEcran(titre, nomsPris(espace, module));
  if (!ecran) throw new DemandeInvalide('ce titre ne contient aucune lettre ni aucun chiffre');
  return {
    ecran, fonctionnalite: vers,
    operations: [
      { op: 'ajouterEcran', module, fonctionnalite: vers, ecran, titre, gabarit: doc.template, ...(doc.entity ? { entite: doc.entity } : {}), ...(doc.description ? { description: doc.description } : {}), contenu: structuredClone(doc.content ?? []) },
      ...(doc.header ? [{ op: 'modifierEcran', module, ecran, changements: { header: structuredClone(doc.header) } }] : []),
    ],
  };
}
