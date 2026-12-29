// Préparation d'un écran à créer (docs/conception-ecrans-scenarios.md, sections 4 et 10, étape 3) : la page « Créer un
// écran » envoie ses choix, le studio rend ce que ces choix donneraient, sans rien écrire : les objets et les formes
// possibles, les choix complétés, les opérations qui partiront à la création, les remarques, et l'écran vu par une
// personne du jeu d'essai. Le contenu vient de src/gabarits-ecran.js ; le rendu, de l'aperçu du groupe « Modèle ».
import { appliquerOperations, ErreurEdition } from '../edition.js';
import { choixDeDepart, composerEcran, nomDEcran, objetPourUnEcran } from '../gabarits-ecran.js';
import { resoudre } from '../references.js';
import { apercuEcran } from './apercu.js';
import { verificationPartagee } from './verification.js';
import { rendusEcrans } from './vues-ecrans.js';

/** Demande illisible ou qui ne désigne rien : le serveur en fait une réponse 400 (ou 404). */
export class DemandeInvalide extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const NOM = /^[A-Za-z0-9_-]{1,120}$/;
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Listes des choix : chacune est une liste, ou absente. */
const LISTES = ['colonnes', 'tri', 'filtres', 'recherche', 'sections', 'champs', 'lignes', 'transitions', 'etapes', 'indicateurs'];
const APERCU = 'apercu-de-creation';

function controler(d) {
  if (!estObjet(d)) throw new DemandeInvalide('création d\'un écran : une demande est attendue ({ module, fonctionnalite, … })');
  for (const cle of ['module', 'fonctionnalite']) if (typeof d[cle] !== 'string' || !NOM.test(d[cle])) throw new DemandeInvalide(`création d'un écran : « ${cle} » manquant ou illisible`);
  for (const cle of ['entite', 'nom', 'persona', 'forme', 'titre', 'montre']) if (d[cle] !== undefined && d[cle] !== null && (typeof d[cle] !== 'string' || d[cle].length > 200)) throw new DemandeInvalide(`création d'un écran : « ${cle} » est un texte`);
  for (const cle of ['choix', 'menu']) if (d[cle] !== undefined && d[cle] !== null && !estObjet(d[cle])) throw new DemandeInvalide(`création d'un écran : « ${cle} » est un objet`);
  if (d.roles !== undefined && !(Array.isArray(d.roles) && d.roles.every((r) => typeof r === 'string'))) throw new DemandeInvalide('création d\'un écran : « roles » est une liste de noms');
  for (const cle of LISTES) if (d.choix?.[cle] !== undefined && d.choix[cle] !== null && !Array.isArray(d.choix[cle])) throw new DemandeInvalide(`création d'un écran : le choix « ${cle} » est une liste`);
  for (const cle of ['sections', 'etapes', 'indicateurs']) if ((d.choix?.[cle] ?? []).some((x) => !estObjet(x))) throw new DemandeInvalide(`création d'un écran : le choix « ${cle} » est une liste d'objets`);
}

/** Objets du module, ceux qui se saisissent dans un autre à la fin : [{ nom, label, dans }]. */
function objetsDuModule(espace, module) {
  const noms = Object.keys(espace.fichiers.get(`modules/${module}/domain.json`)?.entities ?? {});
  return noms.map((nom) => objetPourUnEcran(espace, module, nom)).filter(Boolean)
    .map((o) => ({ nom: o.entite, label: o.label.singulier, dans: o.parents.map((p) => p.label) }))
    .sort((a, b) => Number(a.dans.length > 0) - Number(b.dans.length > 0));
}

/** Objet proposé d'abord : celui du cycle de vie de la fonctionnalité, sinon celui de ses écrans, sinon le premier. */
function objetDeDepart(espace, module, fonctionnalite, objets) {
  const prefixe = `modules/${module}/features/${fonctionnalite}/`;
  const documents = [...espace.fichiers].filter(([f]) => f.startsWith(prefixe));
  const cites = [...documents.filter(([, d]) => d?.type === 'workflow'), ...documents.filter(([f]) => f.startsWith(`${prefixe}screens/`))]
    .map(([, d]) => d?.entity).filter((r) => typeof r === 'string').map((r) => resoudre(r, module)).filter((r) => r.module === module).map((r) => r.nom);
  return cites.find((n) => objets.some((o) => o.nom === n)) ?? objets[0]?.nom ?? null;
}

/** Groupes du menu qui reçoivent des entrées choisies, et si un groupe reprend déjà tout le module. */
export function menuDeLApplication(espace, module) {
  const app = espace.fichiers.get('app.json') ?? {};
  const groupes = (app.menu ?? []).filter((g) => Array.isArray(g.items));
  return {
    groupes: groupes.map((g) => g.group),
    repris: (app.menu ?? []).find((g) => g.from === module)?.group ?? null,
    duModule: groupes.find((g) => g.items.some((i) => String(i).startsWith(`${module}:`)))?.group ?? null,
    nouveau: espace.fichiers.get(`modules/${module}/module.json`)?.label ?? module,
  };
}

/** Titre libre dans la fonctionnalité : « Demandes », puis « Demandes (2) »… (titres proposés seulement). */
export function titreLibre(espace, module, fonctionnalite, titre) {
  const prefixe = `modules/${module}/features/${fonctionnalite}/screens/`;
  const pris = new Set([...espace.fichiers].filter(([f]) => f.startsWith(prefixe)).map(([, d]) => String(d?.title ?? '').trim().toLowerCase()));
  let t = titre;
  for (let i = 2; pris.has(t.toLowerCase()); i += 1) t = `${titre} (${i})`;
  return t;
}

export const cleDAnomalie = (a) => `${a.gravite}|${a.code}|${a.fichier}|${a.chemin}|${a.message}`;

/**
 * Ce que donneraient les choix de la page. `demande` : { module, fonctionnalite, entite?, forme?, titre?, nom?, choix?,
 * menu?, roles?, persona?, montre? } ; tout ce qui manque est proposé. `menu` : null pour ne rien ajouter au menu ;
 * `montre` : « compagnon » pour rendre la fiche créée avec la liste. Rend { objets, objet, forme, titre, titrePropose,
 * nom, choix, menu, menus, roles, operations, ecrans, remarques, refus, apercu, statique } ; un choix qui ne tient pas
 * est un `refus` { message, champ }, pas une erreur : la page garde ce qui est saisi.
 */
export async function preparerEcran(espace, demande, { catalogue } = {}) {
  controler(demande);
  const { module, fonctionnalite } = demande;
  if (!espace.fichiers.has(`modules/${module}/features/${fonctionnalite}/feature.json`)) throw new DemandeInvalide('cette fonctionnalité n\'existe pas dans le modèle actuel', 404);
  const objets = objetsDuModule(espace, module);
  const declares = Object.entries(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {});
  const base = {
    module, fonctionnalite, objets,
    menus: menuDeLApplication(espace, module),
    roles: declares.map(([nom, r]) => ({ nom, label: r?.label ?? nom, ouvre: (r?.features ?? []).includes(fonctionnalite) })),
  };
  // Un module sans objet n'a aucune forme possible (R4) : il faut d'abord un objet.
  if (!objets.length) return { ...base, objet: null };
  const entite = objets.some((o) => o.nom === demande.entite) ? demande.entite : objetDeDepart(espace, module, fonctionnalite, objets);
  const objet = objetPourUnEcran(espace, module, entite);
  const forme = objet.formes.some((f) => f.id === demande.forme && !f.impossible) ? demande.forme : 'list';
  const choix = demande.forme === forme && demande.entite === entite && demande.choix ? demande.choix : choixDeDepart(objet, forme);
  const titrePropose = titreLibre(espace, module, fonctionnalite, choix.titre ?? choixDeDepart(objet, forme).titre);
  const titre = typeof demande.titre === 'string' ? demande.titre : titrePropose;
  // Au menu d'office, sauf une fiche, qui s'ouvre depuis une liste.
  const { groupes, repris, duModule, nouveau } = base.menus;
  const groupe = repris ? null : duModule ?? groupes[0] ?? nouveau;
  const menu = demande.menu === undefined ? (forme === 'form' ? null : { groupe }) : demande.menu && { ...demande.menu, groupe: repris ? null : demande.menu.groupe ?? groupe };
  // Un tableau de bord compte aussi d'autres objets : leurs champs et leurs règles, pour les choix de chaque indicateur.
  const cites = forme === 'dashboard' ? [...new Set((choix.indicateurs ?? []).map((x) => x.entite))].filter((e) => typeof e === 'string') : [];
  const objetsCites = Object.fromEntries(cites.map((e) => [e, objetPourUnEcran(espace, module, e)]).filter(([, o]) => o));
  const etat = { ...base, objetsCites, entite, objet, forme, titre, titrePropose, choix, menu, nom: demande.nom || nomDEcran(titre) };

  let compose;
  let apres;
  try {
    compose = composerEcran(espace, { module, fonctionnalite, entite, forme, titre, nom: demande.nom || null, choix, menu, roles: demande.roles ?? [] });
    apres = { ...appliquerOperations(espace, compose.operations).espace, dossier: espace.dossier };
  } catch (e) {
    if (!(e instanceof ErreurEdition)) throw e;
    return { ...etat, operations: null, ecrans: [], remarques: [], refus: { message: e.message, champ: e.champ ?? null }, apercu: null };
  }
  const ecrans = [compose.ecran, compose.compagnon].filter(Boolean).map((id) => {
    const d = apres.fichiers.get(`modules/${module}/features/${fonctionnalite}/screens/${id}.json`);
    return { id, titre: d.title, forme: d.template };
  });
  // Ce que la création laisserait à corriger, en plus de ce qui l'est déjà.
  const [avantV, apresV] = await Promise.all([verificationPartagee(espace, catalogue), verificationPartagee(apres, catalogue)]);
  const deja = new Set(avantV.anomalies.map(cleDAnomalie));
  const nouvelles = apresV.anomalies.filter((a) => !deja.has(cleDAnomalie(a)));
  const remarques = [...compose.remarques, ...nouvelles.map((a) => ({ code: a.code, message: a.message }))];
  // Ni menu ni lien : l'écran existerait sans que personne ne puisse l'ouvrir.
  const cite = [...apres.fichiers].some(([f, d]) => f.startsWith(`modules/${module}/features/`) && f.includes('/screens/') && d?.id !== compose.ecran && JSON.stringify(d?.content ?? null).includes(`"screen":"${compose.ecran}"`));
  if (!menu && !cite) remarques.push({ code: 'sans-chemin', message: 'Ni le menu ni un autre écran n\'ouvre celui-ci : ajoutez-le au menu, ou ouvrez-le depuis une liste.' });
  const montre = demande.montre === 'compagnon' && compose.compagnon ? compose.compagnon : compose.ecran;
  return { ...etat, nom: compose.ecran, operations: compose.operations, ecrans, remarques, refus: null, montre, ...await rendre(apres, { module, fonctionnalite, ecran: montre }, { catalogue, persona: demande.persona ?? null }) };
}

/**
 * L'écran rendu avec le jeu d'essai pour une personne. L'aperçu suit les chemins d'une personne dans l'application : un
 * écran qu'aucun menu n'ouvre encore reçoit une entrée dans la copie qui sert au rendu, et là seulement. Quand personne
 * ne peut l'ouvrir, l'écran est rendu sans données, avec la raison.
 */
export async function rendre(apres, lieu, { catalogue, persona }) {
  const { module, fonctionnalite, ecran } = lieu;
  const f = `modules/${module}/features/${fonctionnalite}/feature.json`;
  const auMenu = (apres.fichiers.get(f)?.menu ?? []).some((m) => m.screen === ecran);
  const copie = auMenu ? apres : {
    ...appliquerOperations(apres, [
      { op: 'ajouterEntreeMenu', module, fonctionnalite, entree: { id: APERCU, label: 'Aperçu', screen: ecran } },
      ...((apres.fichiers.get('app.json')?.menu ?? []).some((g) => g.from === module) ? [] : [{ op: 'ajouterGroupeMenu', groupe: APERCU, entrees: [`${module}:${APERCU}`] }]),
    ]).espace,
    dossier: apres.dossier,
  };
  const { sansDonnees, ...apercu } = await apercuEcran(copie, lieu, { catalogue, persona });
  if (apercu.ecrans?.length) return { apercu, statique: null };
  const [r] = rendusEcrans(apres, apres, [], { tout: true, filtre: (x) => x === `modules/${module}/features/${fonctionnalite}/screens/${ecran}.json` });
  const qui = apercu.personas?.find((p) => p.id === apercu.persona);
  const raison = apercu.indisponible ?? (apercu.nonMontres?.[0] ? `${qui?.label ?? 'cette personne'} ouvre cet écran, mais ${apercu.nonMontres[0].raison}`
    : apercu.personas?.some((p) => p.visibles) ? `${qui?.label ?? 'cette personne'} n'ouvre pas cette fonctionnalité` : 'aucune personne du jeu d\'essai n\'ouvre encore cette fonctionnalité');
  return { apercu: apercu.indisponible ? null : { ...apercu, ecrans: [] }, statique: { rendu: sansDonnees?.rendu ?? '', raison, conditions: r?.conditions ?? [] } };
}
