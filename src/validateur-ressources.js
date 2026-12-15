// Ressources d'un projet (fichiers non JSON, docs/conception-documents.md, décision 15 et section 9) : codes
// ressource-invalide, ressource-introuvable et ressource-orpheline du validateur, et citation d'un fichier d'essai
// par une ligne d'un jeu de données ({ "resource": "data/files/<nom>" } pour un attribut file ou image).
//
// Les ressources sont lues par le chargeur (projet.ressources, src/ressources.js) et citées par documents.json
// (gabarit), designSystem de app.json (logo, police ; verifierSystemeDeDesign) et les jeux de données (fichiers
// d'essai) : une ressource qu'aucun ne cite est signalée comme orpheline (un fichier d'import d'essai l'est jusqu'à la
// reprise, chantier 3).
import { FORMATS_DE_RESSOURCES, SORTES_DE_RESSOURCES, controlerRessource, interditDEmbarquer, sorteDeRessource, tailleLisible } from './ressources.js';
import { inventaireDe, CARACTERES_DU_FRANCAIS, MENTION_NON_DEFINITIF } from './documents.js';
import { essayerUnePolice } from './pdf/pont.js';

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Ressources citées pendant la vérification (chemins relatifs au projet). */
const citees = (v) => {
  if (!v.ressourcesCitees) v.ressourcesCitees = new Set();
  return v.ressourcesCitees;
};

/**
 * Fichier d'import d'essai cité par une étape import d'un scénario (docs/conception-reprise.md, section 12) : noté comme
 * cité, et signalé s'il manque (ressource-introuvable). Rend la ressource, ou null.
 */
export function citerFichierDImport(v, rel, fichier, chemin) {
  citees(v).add(rel);
  const ressource = v.projet.ressources?.get(rel) ?? null;
  if (!ressource) v.erreur('ressource-introuvable', fichier, chemin, `le fichier d'import d'essai « ${rel} » n'existe pas dans le projet`);
  return ressource;
}

/** Module d'une ressource rangée par module (« modules/<m>/… »), ou null. */
const moduleDeRessource = (rel) => /^modules\/([^/]+)\//.exec(rel)?.[1] ?? null;

/** Modules locaux déclarés par app.json (seuls dossiers de module où une ressource peut vivre). */
const modulesLocaux = (v) => new Set([...(v.projet.modules?.values() ?? [])].filter((m) => m.origine === 'local').map((m) => m.nom));

/** Taille maximale d'un attribut (« 2MB », « 500KB »), en octets, ou Infinity. */
function tailleMaximale(maxSize) {
  const lu = /^(\d+(?:\.\d+)?)\s*(B|KB|MB|GB)?$/i.exec(maxSize ?? '');
  return lu ? Number(lu[1]) * { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 }[(lu[2] ?? 'B').toUpperCase()] : Infinity;
}

/**
 * Valeur d'un attribut file ou image dans une ligne d'un jeu de données. `contexte` :
 *   { base, origine } : la ligne peut citer un fichier d'essai, par un chemin relatif à `base` (« modules/<m>/ » pour
 *   un jeu de données de module, « » pour trial.json, où le chemin part de la racine du projet) ;
 *   { refus } : la ligne ne peut pas en citer (donnée de référence, situation de départ d'un scénario) ; seule une
 *   valeur de la forme { resource } y est alors refusée, avec ce message.
 */
export function verifierFichierDEssai(v, attribut, cle, valeur, fichier, chemin, contexte) {
  const citation = estObjet(valeur) && Object.hasOwn(valeur, 'resource');
  if (contexte.refus) {
    if (citation) v.erreur('valeur-invalide', fichier, chemin, `« ${cle} » : ${contexte.refus}`);
    return;
  }
  if (!citation || Object.keys(valeur).length !== 1 || typeof valeur.resource !== 'string') {
    const exemple = contexte.base ? 'data/files/<nom>' : 'modules/<module>/data/files/<nom>';
    v.erreur('valeur-invalide', fichier, chemin, `« ${cle} » est un attribut de type ${attribut.type === 'image' ? 'image' : 'fichier'} : une ligne d'essai le renseigne par un fichier d'essai, { "resource": "${exemple}" }`);
    return;
  }
  const rel = `${contexte.base}${valeur.resource}`;
  const cheminRessource = `${chemin}/resource`;
  if (/(^|\/)\./.test(valeur.resource) && !/(^|\/)\.\.?(\/|$)/.test(valeur.resource)) {
    // Un nom caché n'est jamais lu comme ressource (src/ressources.js) : il ne peut pas être cité.
    v.erreur('valeur-invalide', fichier, cheminRessource, `« ${valeur.resource} » : un fichier d'essai porte un nom visible (un nom qui commence par un point est ignoré)`);
    return;
  }
  if (sorteDeRessource(rel) !== 'fichier-d-essai' || /(^|\/)\.\.?(\/|$)/.test(valeur.resource)) {
    v.erreur('valeur-invalide', fichier, cheminRessource, contexte.base
      ? `« ${valeur.resource} » : un fichier d'essai se range directement dans le dossier data/files/ du module (« data/files/<nom> »)`
      : `« ${valeur.resource} » : un fichier d'essai se range directement dans le dossier data/files/ d'un module du projet (« modules/<module>/data/files/<nom> »)`);
    return;
  }
  if (contexte.origine === 'catalogue') {
    v.erreur('valeur-invalide', fichier, cheminRessource, `« ${valeur.resource} » : les jeux de données d'un module du catalogue ne citent pas de fichier d'essai`);
    return;
  }
  const module = moduleDeRessource(rel);
  if (!modulesLocaux(v).has(module)) {
    v.erreur('valeur-invalide', fichier, cheminRessource, `« ${valeur.resource} » : « ${module} » n'est pas un module local du projet (${[...modulesLocaux(v)].join(', ')})`);
    return;
  }
  citees(v).add(rel);
  const ressource = v.projet.ressources?.get(rel);
  if (!ressource) {
    v.erreur('ressource-introuvable', fichier, cheminRessource, `le fichier d'essai « ${rel} » n'existe pas dans le projet`);
    return;
  }
  // Format et taille : ceux que l'attribut admet (une image ne prend pas un PDF ; accept et maxSize s'il les déclare).
  if (!ressource.format || controlerRessource(rel, ressource.octets).length) return; // ressource-invalide, signalée sur la ressource
  const mediaType = FORMATS_DE_RESSOURCES[ressource.format].mediaType;
  if (attribut.type === 'image' && !['png', 'jpeg'].includes(ressource.format)) {
    v.erreur('valeur-invalide', fichier, cheminRessource, `« ${cle} » est une image : « ${rel} » est un ${FORMATS_DE_RESSOURCES[ressource.format].libelle}, une image PNG ou JPEG est attendue`);
  } else if (attribut.accept && !attribut.accept.includes(mediaType)) {
    v.erreur('valeur-invalide', fichier, cheminRessource, `« ${cle} » n'admet que ${attribut.accept.join(', ')} : « ${rel} » est de type ${mediaType}`);
  } else if (ressource.taille > tailleMaximale(attribut.maxSize)) {
    v.erreur('valeur-invalide', fichier, cheminRessource, `« ${cle} » admet au plus ${attribut.maxSize} : « ${rel} » fait ${tailleLisible(ressource.taille)}`);
  }
}

/** Jetons du système de design qui citent une ressource du projet, avec leur sorte (docs/conception-documents.md, section 7). */
const JETONS_RESSOURCES = { logo: 'logo', font: 'police' };

/**
 * designSystem de app.json (décision 10) : le logo et la police sont des ressources du projet. Une citation absente est
 * ressource-introuvable ; une URL ou un emplacement d'une autre sorte sont refusés par le schéma. Dès que le projet
 * déclare un document, la police doit pouvoir y être embarquée par les deux moteurs (police-non-embarquable, voir
 * refusDeLaPolice) : contours CFF, licence qui interdit l'embarquement, police illisible, caractères du français
 * absents. À appeler avant verifierRessources, qui en déduit les orphelins.
 */
export function verifierSystemeDeDesign(v) {
  const design = v.projet.app?.designSystem;
  if (!estObjet(design)) return;
  for (const [jeton, sorte] of Object.entries(JETONS_RESSOURCES)) {
    const rel = design[jeton];
    if (typeof rel !== 'string') continue;
    const chemin = `/designSystem/${jeton}`;
    if (sorteDeRessource(rel) !== sorte) continue; // URL ou emplacement d'une autre sorte : refusé par le schéma (pattern)
    citees(v).add(rel);
    const r = v.projet.ressources?.get(rel);
    if (!r) {
      v.erreur('ressource-introuvable', 'app.json', chemin, `${jeton === 'logo' ? 'le logo' : 'la police'} « ${rel} » n'existe pas dans le projet`);
      continue;
    }
    if (jeton === 'font' && !controlerRessource(rel, r.octets).length && projetAvecDocuments(v)) {
      const refus = refusDeLaPolice(r);
      if (refus) v.erreur('police-non-embarquable', 'app.json', chemin, `la police « ${rel} » ${refus.raison} : les documents du projet embarquent la police du système de design ; ${refus.conseil}`);
    }
  }
}

/** Un caractère tel qu'un message le cite : « ç », ou U+00A0 pour un blanc ou un caractère invisible. */
const cite = (c) => (/[\s\p{C}]/u.test(c) ? `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}` : `« ${c} »`);
const CONSEIL_COMPLETE = 'déposer une police TrueType (.ttf) qui écrit tout le français';

/**
 * Pourquoi une police ne peut pas être embarquée dans les documents, ou null ({ raison, conseil }) : contours CFF
 * (OpenType « OTTO »), que PDFBox n'embarque pas ; licence inscrite dans la police (fsType de la table OS/2) qui en
 * interdit l'embarquement, comme PDFBox la lit ; police illisible par la bibliothèque PDF ; caractères du français
 * (CARACTERES_DU_FRANCAIS, mention « Document non définitif » comprise) qu'elle ne dessine pas, que PDFBox refuserait
 * d'écrire au rendu.
 */
function refusDeLaPolice(r) {
  if (r.format === 'otf') return { raison: 'a des contours CFF (OpenType « OTTO »), qui ne s\'embarquent pas dans toutes les cibles', conseil: CONSEIL_COMPLETE };
  const interdit = interditDEmbarquer(r.octets);
  if (interdit) return { raison: `ne peut pas être embarquée : ${interdit}`, conseil: 'déposer une police dont la licence permet l\'embarquement' };
  let manquants;
  try {
    ({ manquants } = essayerUnePolice(r.octets, CARACTERES_DU_FRANCAIS));
  } catch (e) {
    return { raison: `n'est pas lisible par la bibliothèque PDF (${e.message})`, conseil: CONSEIL_COMPLETE };
  }
  if (!manquants.length) return null;
  const cites = manquants.slice(0, 12).map(cite).join(', ') + (manquants.length > 12 ? ` et ${manquants.length - 12} autre(s)` : '');
  return {
    raison: `ne dessine pas ${cites}, caractères du français qu'un document doit pouvoir écrire (lettres accentuées, ç, œ, æ, apostrophe ’, guillemets « », €, espaces insécables, et la mention « ${MENTION_NON_DEFINITIF} »)`,
    conseil: CONSEIL_COMPLETE,
  };
}

/** Vrai si un module local du projet déclare au moins un document (documents.json). */
const projetAvecDocuments = (v) => [...(v.projet.modules?.values() ?? [])]
  .some((m) => m.origine === 'local' && Object.keys(m.documents?.documents ?? {}).length > 0);

/**
 * Après les modules : chaque ressource du projet est contrôlée à son emplacement (ressource-invalide, erreur), et
 * celle qu'aucun élément ne cite est signalée (ressource-orpheline, avertissement).
 */
export function verifierRessources(v) {
  const ressources = v.projet.ressources ?? new Map();
  const cites = citees(v);
  for (const [rel, r] of [...ressources].sort(([a], [b]) => a.localeCompare(b))) {
    const problemes = controlerRessource(rel, r.octets);
    // Gabarit : la lecture des octets est doublée par celle de la bibliothèque PDF (chiffré, XFA, champ sans nom ou
    // en double, JavaScript ou actions trouvés dans les objets ; docs/conception-documents.md, sections 6 et 16).
    if (!problemes.length && sorteDeRessource(rel) === 'gabarit') {
      const inventaire = inventaireDe(r.octets, r.empreinte);
      problemes.push(...inventaire.problemes);
      if (inventaire.actions.length) problemes.push(`le gabarit contient du JavaScript ou des actions (${inventaire.actions.join(', ')}) : un PDF à champs sans script est attendu`);
    }
    const module = moduleDeRessource(rel);
    if (!problemes.length && SORTES_DE_RESSOURCES[sorteDeRessource(rel)]?.parModule && !modulesLocaux(v).has(module)) {
      problemes.push(`la ressource est rangée sous le module « ${module} », que le projet ne déclare pas (modules.local de app.json)`);
    }
    if (problemes.length) {
      v.erreur('ressource-invalide', rel, '', problemes.join(' ; '));
      continue;
    }
    if (cites.has(rel)) continue;
    const sorte = SORTES_DE_RESSOURCES[sorteDeRessource(rel)];
    const qui = {
      gabarit: 'aucun document ne le cite (documents.json)',
      logo: 'le système de design ne le cite pas (designSystem.logo de app.json)',
      police: 'le système de design ne la cite pas (designSystem.font de app.json)',
      'fichier-d-essai': 'aucune ligne d\'un jeu de données ne le cite',
      'fichier-d-import': 'aucune reprise ne le cite',
    }[sorteDeRessource(rel)];
    v.avertissement('ressource-orpheline', rel, '', `${sorte.libelle} « ${rel} » sans usage : ${qui}`);
  }
}
