// Ressources d'un projet (fichiers non JSON, docs/conception-documents.md, décision 15 et section 9) : codes
// ressource-invalide, ressource-introuvable et ressource-orpheline du validateur, et citation d'un fichier d'essai
// par une ligne d'un jeu de données ({ "resource": "data/files/<nom>" } pour un attribut file ou image).
//
// Les ressources sont lues par le chargeur (projet.ressources, src/ressources.js) ; à cette étape, seuls les jeux de
// données les citent : un gabarit, un logo, une police ou un fichier d'import d'essai déposés sans être cités sont
// donc signalés comme orphelins, jusqu'à ce que documents.json (gabarit), designSystem (logo, police) ou la reprise
// (fichier d'import) les citent.
import { FORMATS_DE_RESSOURCES, SORTES_DE_RESSOURCES, controlerRessource, sorteDeRessource, tailleLisible } from './ressources.js';
import { inventaireDe } from './documents.js';

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Ressources citées pendant la vérification (chemins relatifs au projet). */
const citees = (v) => {
  if (!v.ressourcesCitees) v.ressourcesCitees = new Set();
  return v.ressourcesCitees;
};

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
