// « Ce que verra l'utilisateur » (revue d'une proposition, docs/studio.md) : les écrans touchés par les lignes
// retenues, rendus comme dans les maquettes (src/maquettes/) avec le jeu d'essai, pour un persona choisi.
// Le modèle après les lignes retenues est exécuté par le moteur de référence (données en mémoire, horloge du
// jeu d'essai) ; le persona lit l'API comme le ferait le client, et ses pages sont traduites en composants wf.
//
// Écrans touchés : ceux dont le fichier change (vue « écran », src/studio/vues-ecrans.js), puis ceux qui
// montrent une entité modifiée (un attribut devenu obligatoire, une aide changée…), signalés comme touchés
// indirectement. Rien n'est écrit ; rien n'est fourni par l'IA.
//
// Le même rendu sert au groupe « Modèle » (apercuEcran) : un écran du modèle tel qu'il est, vu par un persona.
//
// Sûreté : le HTML est produit par le sérialiseur des maquettes (chaînes échappées, composants et attributs du
// registre wf seulement) et tous les liens sont retirés : l'aperçu se regarde, il ne navigue pas.
import { chargerProjet } from '../projet.js';
import { verifierProjet } from '../validateur.js';
import { resoudreProjet } from '../resolution.js';
import { systemeDeFichiers } from '../espace.js';
import { creerMoteur } from '../execution/moteur.js';
import { creerApi } from '../execution/api.js';
import { chargerImplementations } from '../execution/implementations.js';
import { creerSource, REGISTRE } from '../maquettes/index.js';
import { creerFormat } from '../maquettes/format.js';
import { pagesDuPersona } from '../maquettes/pages.js';
import { arobaseDeLien, reecrireLiens, serialiser } from '../maquettes/html.js';
import { avecReperes } from '../maquettes/reperes.js';
import { rendreAvecReperes } from './wf-statique.js';
import { empreinteEspace } from '../assistant/propositions.js';
import { empreinteDossier, empreinteImplementations } from '../empreintes.js';
import { verificationPartagee } from './verification.js';
import { personneDuJeuDEssai, structuresDesPersonas } from './structures.js';
import { rendusEcrans } from './vues-ecrans.js';
import { ajouterConditions, composantsReserves, lecteurEtiquettes } from './etiquettes.js';
import { ecransTouchesParCause, montreUnChangement, neMontrePas, phraseDuGroupe } from './touches.js';
import { lecteurEspace } from '../lieux.js';
import { aUnHistorique, libelleDeLEntite } from './apercu-historique.js';
import { resolve } from 'node:path';

/** Annotations de cadrage des maquettes (pastilles, notes, tableaux de specs) : absentes de l'écran réel. */
const ANNOTATIONS = new Set(['note', 'specs']);

/** Cellules « Libellé@lien » (lignes d'un tableau, éléments d'un calendrier) : le libellé seul. */
const sansLienDeCellules = (ligne) => ligne.map((c) => {
  if (typeof c !== 'string') return c;
  const i = arobaseDeLien(c);
  return i > 0 ? c.slice(0, i) : c;
});

/**
 * Ce que voit l'utilisateur : liens retirés (href vides, wf rend alors un bouton ou un texte ; entrées
 * « Libellé@ » sans cible) et annotations des maquettes ôtées (une pastille laisse son contenu).
 */
const sansLiens = (contenu) => {
  const neutre = reecrireLiens(contenu, () => '');
  const nettoyer = (n) => {
    if (typeof n === 'string') return n.replace(/\shref=""/g, '');
    if (Array.isArray(n)) {
      return n.filter((x) => !(x && typeof x === 'object' && !Array.isArray(x) && ANNOTATIONS.has(Object.keys(x)[0])))
        .flatMap((x) => (x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x)[0] === 'marker' ? [nettoyer(x)].flat() : [nettoyer(x)]));
    }
    if (!n || typeof n !== 'object') return n;
    const [nom] = Object.keys(n);
    const corps = n[nom];
    if (nom === 'marker' && corps && typeof corps === 'object') return nettoyer(corps.content ?? []);
    // Titre de l'écran : niveau 3 sous le titre de section du studio (h2), jamais un second h1 dans la page.
    if (nom === 'heading' && corps && typeof corps === 'object' && !Array.isArray(corps)) return { heading: { ...nettoyer({ x: corps }).x, level: 3 } };
    if (!corps || typeof corps !== 'object' || Array.isArray(corps)) return { [nom]: nettoyer(corps) };
    const copie = {};
    for (const [k, v] of Object.entries(corps)) {
      if (k === 'href' || k === 'opens' || k === 'link') continue;
      if (k === 'content' && Array.isArray(v) && v.length && v.every(Array.isArray)) copie[k] = v.map(sansLienDeCellules); // lignes d'un tableau, éléments d'un calendrier
      else if (k === 'content') copie[k] = nettoyer(v);
      else if (k === 'slots') copie[k] = Object.fromEntries(Object.entries(v).map(([s, c]) => [s, nettoyer(c)]));
      else copie[k] = v;
    }
    return { [nom]: copie };
  };
  return nettoyer(neutre);
};

/**
 * Clé d'un écran dans le modèle résolu (« module:id ») depuis son fichier (module, fonctionnalité, nom), ou null.
 * Repli : la fonctionnalité du modèle résolu est qualifiée par le module (« module:fonctionnalité »).
 */
export function refDeLEcran(modele, { module, fonctionnalite, ecran }) {
  if (modele.screens[`${module}:${ecran}`]) return `${module}:${ecran}`;
  return Object.keys(modele.screens).find((r) => {
    const s = modele.screens[r];
    return s.module === module && (s.feature === `${module}:${fonctionnalite}` || s.feature === fonctionnalite) && s.id === ecran;
  }) ?? null;
}

/**
 * Écrans touchés, dans l'ordre : modifiés (fichier d'écran ajouté ou modifié), puis touchés indirectement, rangés
 * par cause (src/studio/touches.js). Rend [{ ref, direct, nature, cause?, causes?, indirect? }].
 */
function listeDesTouches(modele, touches) {
  const refs = [];
  const vu = new Set();
  for (const e of touches.directs) {
    if (e.nature === 'suppression') continue;
    const ref = refDeLEcran(modele, e);
    if (ref && !vu.has(ref)) { vu.add(ref); refs.push({ ref, direct: true, nature: e.nature, module: modele.screens[ref].module, lieux: e.lieux ?? [] }); }
  }
  for (const e of touches.indirects) {
    const ref = refDeLEcran(modele, e);
    if (!ref || vu.has(ref)) continue;
    vu.add(ref);
    refs.push({ ref, direct: false, nature: 'indirect', cause: e.cause, causes: e.causes.map((c) => c.texte), indirect: e });
  }
  return refs;
}

const DOSSIERS_MAX = 40;
/** Dossiers sur lesquels une personne peut voir l'écran : [{ page, label }], les existants d'abord, « nouveau » à la fin. */
function dossiersDeLEcran(pages, ref) {
  const tous = [...pages.entries()].filter(([, p]) => p.ecran === ref && p.dossier).map(([page, p]) => ({ page, label: p.dossier }));
  const vus = new Set();
  const uniques = tous.filter((d) => !vus.has(d.label) && vus.add(d.label));
  const neuf = (d) => /--nouveau\.html$/.test(d.page);
  return [...uniques.filter((d) => !neuf(d)).slice(0, DOSSIERS_MAX), ...uniques.filter(neuf)];
}

/** Page à montrer pour un écran : celle qu'on demande si elle existe, sinon de préférence une page remplie (enregistrement, sélection), sinon la page de l'écran. */
function pageDeLEcran(pages, ref, voulue = null) {
  const candidates = [...pages.entries()].filter(([, p]) => p.ecran === ref);
  const [fichier, page] = candidates.find(([f]) => f === voulue) ?? candidates.find(([f]) => /--/.test(f) && !/--nouveau\.html$/.test(f))
    ?? candidates.find(([f]) => !/--/.test(f))
    ?? candidates[0] ?? [];
  return page ? { fichier, page } : null;
}

/**
 * Aperçu des écrans touchés par un changement, pour un persona du jeu d'essai : les écrans modifiés rendus en entier,
 * l'écran modifié qu'il voit sans page à lui montrer nommé (avec la raison et les autres personas qui le voient), les
 * écrans touchés indirectement groupés par cause, chacun avec son rendu, que le client n'insère qu'à la demande.
 * @param {object} avant l'espace avant les lignes retenues
 * @param {object} apres l'espace après
 * @param {{ catalogue?: string, persona?: string, noeuds?: boolean, touches?: object, index?: { avant?, apres? } }} options
 *   persona : identifiant dans trial.json (sinon le premier qui voit un écran modifié, sinon un écran touché) ;
 *   touches : ecransTouchesParCause(avant, apres) déjà calculé ; index : index des utilisations de chaque espace
 * @returns {Promise<{ personas, persona, ecrans, nonMontres, indirects, touches, caches, horloge, avertissements } | { indisponible }>}
 */
export async function apercuUtilisateur(avant, apres, options = {}) {
  const touches = options.touches ?? ecransTouchesParCause(avant, apres, { index: options.index });
  // Les mêmes écrans avant le changement : un écran nouveau n'y est pas, et la personne montrée est celle de « après ».
  const [espace, quoi] = options.montrerAvant ? [avant, 'le modèle, avant ce changement,'] : [apres, 'le modèle, après les lignes retenues,'];
  return executer(espace, (modele) => listeDesTouches(modele, touches), { ...options, quoi });
}

/**
 * Aperçu d'un écran du modèle tel qu'il est (groupe « Modèle » du studio), pour un persona du jeu d'essai :
 * même rendu que « Ce que verra l'utilisateur ». `ecran` : { module, fonctionnalite, ecran } (fichier
 * modules/<module>/features/<fonctionnalite>/screens/<ecran>.json).
 * Quand la personne n'a rien à voir, `sansDonnees` porte l'écran tel qu'il est écrit : { rendu, conditions }.
 * @returns {Promise<{ personas, persona, ecrans, horloge, avertissements, sansDonnees? } | { indisponible, sansDonnees? }>}
 */
export async function apercuEcran(espace, { module, fonctionnalite, ecran }, options = {}) {
  let trouve = true;
  const r = await executer(espace, (modele) => {
    // Identifiant d'écran unique dans le module (« module:écran ») ; sa fonctionnalité est qualifiée par le module.
    const ref = `${module}:${ecran}`;
    const s = modele.screens[ref];
    trouve = Boolean(s) && (s.feature === `${module}:${fonctionnalite}` || s.feature === fonctionnalite);
    return trouve ? [{ ref, direct: true, nature: 'modele' }] : [];
  }, { ...options, quoi: 'le modèle' });
  const lu = trouve ? r : { indisponible: `l'écran « ${ecran} » n'existe pas dans le modèle résolu` };
  if (lu.ecrans?.length) return lu;
  const fichier = `modules/${module}/features/${fonctionnalite}/screens/${ecran}.json`;
  const [e] = rendusEcrans(espace, espace, [], { tout: true, reperes: true, filtre: (f) => f === fichier });
  return e ? { ...lu, sansDonnees: { rendu: e.apres, conditions: e.conditions } } : lu;
}

/**
 * Aperçu partagé (docs/conception-studio-echelle.md, décision 6 et section 6) : par empreinte de l'espace (et
 * catalogue), le projet chargé, sa vérification, le modèle résolu, le moteur réinitialisé, le méta-modèle de chaque
 * persona, et les pages des derniers personas montrés. Les maquettes ne font que lire le moteur (vérifié à l'étape 2
 * du chantier 14, tests/studio-fiches.test.js) : un même moteur sert tous les aperçus d'un même état du modèle.
 * Gardés : les trois derniers états (le projet, et les espaces « après » des propositions relues).
 */
const CONTEXTES = new Map(); // clé → Promise<contexte>
const MAX_CONTEXTES = 3;
const MAX_PAGES = 3; // personas dont les pages sont gardées, par contexte

/** Contexte d'exécution partagé d'un espace (voir ci-dessus) ; une promesse, calculée une fois par clé. */
export function contexteDExecution(espace, catalogue) {
  const demande = catalogue ?? espace.catalogue ?? undefined;
  const cat = demande ? resolve(demande) : undefined;
  // Le contexte charge aussi ce que l'espace ne porte pas : le catalogue et les parties à implémenter du projet
  // (fichiers .js), lus sur le disque. Leurs empreintes (chemins, tailles, dates) entrent dans la clé, comme le
  // catalogue entre dans celle de l'analyse du serveur.
  const cle = JSON.stringify([empreinteEspace(espace), espace.dossier, cat ?? null, empreinteDossier(cat), empreinteImplementations(espace.dossier)]);
  if (CONTEXTES.has(cle)) {
    const c = CONTEXTES.get(cle);
    CONTEXTES.delete(cle);
    CONTEXTES.set(cle, c); // le plus récent en dernier
    return c;
  }
  const promesse = construireContexte(espace, cat);
  CONTEXTES.set(cle, promesse);
  promesse.catch(() => CONTEXTES.delete(cle));
  while (CONTEXTES.size > MAX_CONTEXTES) CONTEXTES.delete(CONTEXTES.keys().next().value);
  return promesse;
}

/**
 * Modèle résolu d'un espace, celui de l'aperçu partagé, ou null si le modèle ne se résout pas (erreurs) : il sert
 * aussi à dire les expressions en phrase (lireExpression, docs/conception-studio-echelle.md, section 9).
 */
export async function modeleResolu(espace, catalogue) {
  try {
    // Le modèle seul (une fiche de cycle, de transition ou de règle, la réponse d'une saisie) : résolu depuis la
    // vérification partagée, sans construire le moteur de l'aperçu (environ 25 ms de moins sur guichet-epreuve) ;
    // gardé par projet vérifié, donc par état. L'aperçu déjà construit pour cet état le donne aussi.
    const { projet, valide } = await verificationPartagee(espace, catalogue ?? espace.catalogue ?? undefined);
    if (!valide) return null;
    if (!MODELES.has(projet)) MODELES.set(projet, resoudreProjet(projet).modele);
    return MODELES.get(projet);
  } catch {
    return null;
  }
}
const MODELES = new WeakMap(); // projet vérifié (verification.js) → modèle résolu

/** Vide l'aperçu partagé (tests). */
export function viderContextes() { CONTEXTES.clear(); }

async function construireContexte(espace, catalogue) {
  // Projet chargé et vérifié partagé avec l'analyse du serveur (verification.js).
  const { projet, valide, anomalies } = await verificationPartagee(espace, catalogue);
  if (!valide) return { valide: false, erreurs: anomalies.filter((a) => a.gravite === 'erreur').length };
  const { modele, essai, ressources } = resoudreProjet(projet);
  // Chaque composant porte son pointeur : le studio sait quel bloc est sous la souris (plan d'un écran).
  for (const s of Object.values(modele.screens ?? {})) s.content = avecReperes(s.content);
  // Étiquettes « Réservé à » et « Affiché sous condition » des pages (libellés lus dans les fichiers de l'espace).
  // Ressources et parties à implémenter : l'aperçu d'un document les reprend pour rejouer un scénario (fiche-document.js).
  const contexte = { valide: true, modele, essai, ressources, metas: new Map(), fonctionnalites: new Map(), pages: new Map(), etiquettes: lecteurEtiquettes(lecteurEspace(espace)) };
  if (!Object.keys(essai?.personas ?? {}).length) return contexte;
  const { implementations } = await chargerImplementations(projet, modele);
  contexte.implementations = implementations;
  const moteur = creerMoteur(modele, { implementations, essai, ressources });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const lire = (id, chemin) => {
    const r = api.traiter({ methode: 'GET', chemin, requete: {}, corps: null, identifiant: id });
    return r.status < 400 ? r.corps : null;
  };
  Object.assign(contexte, { moteur, api, lire });
  return contexte;
}

/**
 * Méta-modèle d'un persona (son API /api/meta/app), calculé à la demande, une fois par contexte : seul le persona
 * montré en a besoin (39 méta-modèles sur guichet-epreuve coûtaient 80 à 140 ms à chaque état du modèle).
 */
function metaDe(contexte, id) {
  if (!contexte.metas.has(id)) contexte.metas.set(id, contexte.lire(id, '/api/meta/app'));
  return contexte.metas.get(id);
}

/**
 * Fonctionnalités permises à un persona (moteur.fonctionnalitesDe de sa session, rôles réservés compris), ou null
 * s'il n'a pas de session. Un écran figure dans le méta-modèle d'un persona si et seulement si sa fonctionnalité
 * lui est permise (metaApplication, src/execution/meta.js) : c'est ce qui dit qui voit un écran touché.
 */
function fonctionnalitesDe(contexte, id) {
  if (!contexte.fonctionnalites.has(id)) {
    let f = null;
    try { f = contexte.moteur.fonctionnalitesDe(contexte.moteur.session(id)); } catch { f = null; }
    contexte.fonctionnalites.set(id, f);
  }
  return contexte.fonctionnalites.get(id);
}

/** Pages d'un persona (maquettes), gardées pour les derniers personas montrés, avec leurs avertissements. */
function pagesDe(contexte, persona) {
  const { modele, essai, moteur, api, lire } = contexte;
  if (contexte.pages.has(persona.id)) {
    const p = contexte.pages.get(persona.id);
    contexte.pages.delete(persona.id);
    contexte.pages.set(persona.id, p);
    return p;
  }
  const avertissements = [];
  const avertir = (m) => { if (!avertissements.includes(m)) avertissements.push(m); };
  const session = lire(persona.id, '/api/meta/session');
  const taches = lire(persona.id, '/api/tasks');
  const source = creerSource(api, persona.id, avertir, () => moteur.aujourdhui());
  const format = creerFormat(modele.app.locale, modele.enums);
  const p = { id: persona.id, label: session?.label ?? persona.label, login: essai.personas[persona.id]?.login, roles: persona.roles, meta: persona.meta, session, taches, source, modele, format, registre: REGISTRE, avertir, etiquettes: contexte.etiquettes };
  const { pages } = pagesDuPersona(p);
  const resultat = { pages, avertissements, session };
  contexte.pages.set(persona.id, resultat);
  while (contexte.pages.size > MAX_PAGES) contexte.pages.delete(contexte.pages.keys().next().value);
  return resultat;
}

/** Raison pour laquelle un écran qu'un persona voit n'a pas de page à lui montrer. */
function raisonSansPage(s) {
  if (['form', 'wizard'].includes(s.template)) return 'le jeu d\'essai n\'a aucun enregistrement que cette personne puisse ouvrir dans cet écran, et elle n\'a pas le droit d\'en créer';
  return 'les maquettes ne produisent aucune page de cet écran pour cette personne (il n\'y mène aucun lien ni entrée de menu)';
}

/**
 * Rendu d'un écran pour un persona (page choisie parmi les siennes), ou null s'il n'a pas de page : HTML sûr, page,
 * conditions de l'écran (légende liée) et composants qu'il ne voit pas (réservés à un autre rôle, masqués par une
 * condition fausse ici).
 */
function rendreLEcran(modele, pagesPersona, ref, { avertir, noeuds, voulue }) {
  const trouvee = pageDeLEcran(pagesPersona.pages, ref, voulue);
  if (!trouvee) return null;
  const { fichier, page } = trouvee;
  // Page d'un enregistrement existant (et non la page « nouveau » de la création, ni la liste d'un maître-détail).
  const surUnEnregistrement = /--/.test(fichier) && !/--nouveau\.html$/.test(fichier);
  const contenu = sansLiens(page.contenu);
  // Pour ses seuls avertissements (attribut inconnu de wf…).
  serialiser(contenu, { registre: REGISTRE, signaler: avertir });
  const reserves = composantsReserves(modele.screens[ref].content, pagesPersona.session?.moduleRoles);
  // Chaque composant réservé à d'autres rôles : nommé dans la légende, avec les rôles (liés) qui le voient.
  const libelleRole = (r) => {
    const [module, nom] = String(r).split(':');
    return { module, nom, label: modele.moduleRoles?.[r]?.label ?? nom };
  };
  const masquesParRole = reserves.map((c) => {
    const rs = c.roles.map(libelleRole);
    return { sorte: 'roles', composant: c.composant, roles: rs, masque: true, texte: `${c.composant} : réservé à ${rs.map((x) => x.label).join(', ')} (non affiché ici)` };
  });
  return {
    page: page.titre,
    ...(noeuds ? {} : { fichier, dossiers: dossiersDeLEcran(pagesPersona.pages, ref) }),
    // Maître-détail sans aucune ligne pour ce persona : la fiche (et ce qui y change) n'est pas montrée.
    sansEnregistrement: modele.screens[ref].template === 'masterDetail' && !/--/.test(fichier),
    // HTML simple, pour la fenêtre isolée du client (clients/studio, section 6.1 de la refonte) ; la page de revue
    // exportée le tire elle-même de l'arbre des nœuds (option `noeuds`).
    ...(noeuds ? { noeuds: contenu, icones: modele.icons } : { rendu: rendreAvecReperes(contenu, { icones: modele.icons }) }),
    conditions: [...ajouterConditions([], page.legende ?? []), ...masquesParRole],
    masques: { roles: reserves.length, condition: page.masques?.condition ?? 0 },
    // Écran d'un enregistrement d'une entité à cycle de vie : le client web montre le panneau « Historique » sur la
    // page d'un enregistrement existant. Le jeu d'essai n'a pas d'historique (il ne s'écrit qu'aux actes) : l'aperçu
    // l'offre à la demande, en jouant un scénario (src/studio/apercu-historique.js, GET /api/apercu/historique).
    // `creation` : la page rendue n'est pas celle d'un enregistrement (création d'un formulaire, maître-détail sans
    // ligne), où le client web ne le montre pas ; le panneau le dit. Absent de la page de revue exportée.
    ...(!noeuds && ['form', 'masterDetail'].includes(modele.screens[ref].template) && aUnHistorique(modele, modele.screens[ref].entity)
      ? { historique: { entite: modele.screens[ref].entity, label: libelleDeLEntite(modele, modele.screens[ref].entity), creation: !surUnEnregistrement } } : {}),
  };
}

/** Ce que voit chaque persona des écrans touchés (fonctionnalités permises), groupés par structure s'il y a lieu. */
function personasDesTouches(contexte, touches) {
  const { modele, essai } = contexte;
  const parStructure = modele.organization && contexte.moteur ? structuresDesPersonas(contexte) : null;
  const personas = Object.entries(essai?.personas ?? {}).map(([id, p]) => {
    const permises = fonctionnalitesDe(contexte, id);
    const voit = new Set(touches.filter((t) => permises?.has(modele.screens[t.ref]?.feature)).map((t) => t.ref));
    const s = parStructure?.get(id);
    return { id, label: p.label ?? id, roles: p.roles ?? [], rolesLibelles: (p.roles ?? []).map((r) => modele.roles?.[r]?.label ?? r), voit, visibles: voit.size, directs: touches.filter((t) => t.direct && voit.has(t.ref)).length, ...(parStructure ? { structure: s ? { cle: s.cle, libelle: s.libelle } : null, rang: s?.rang ?? Infinity } : {}) };
  });
  return { personas, parStructure };
}

/** Rôles de module d'un persona (sa session, rôles réservés filtrés), sans calculer son méta-modèle. */
function rolesDeModule(contexte, id) {
  try { return contexte.moteur.session(id).roles ?? []; } catch { return []; }
}

/**
 * Vrai si les maquettes donnent au persona une page de cet écran, sans produire ses pages : un formulaire a une page
 * si le persona peut lire un enregistrement de son entité ou en créer un (pagesDuPersona, src/maquettes/pages.js) ;
 * un autre écran qu'il voit en a une (le rendu le confirme ensuite). Gardé dans le contexte de l'aperçu partagé.
 */
function peutAvoirUnePage(contexte, persona, ref) {
  const s = contexte.modele.screens[ref];
  if (!persona.voit.has(ref)) return false;
  if (s.template !== 'form') return true;
  contexte.pagesPossibles ??= new Map();
  const cle = `${persona.id}|${ref}`;
  if (!contexte.pagesPossibles.has(cle)) {
    const e = metaDe(contexte, persona.id)?.entities?.[s.entity];
    let possible = false;
    if (e?.create) possible = true;
    else if (e) {
      const r = contexte.api.traiter({ methode: 'GET', chemin: `/api/data/${s.entity.replace(':', '/')}`, requete: { size: 1 }, corps: null, identifiant: persona.id });
      possible = r.status < 400 && (r.corps?.items?.length ?? 0) > 0;
    }
    contexte.pagesPossibles.set(cle, possible);
  }
  return contexte.pagesPossibles.get(cle);
}

/**
 * Personas qui voient un écran sans pouvoir le montrer : ceux pour qui il se rend d'abord (« Pour le voir rendu »),
 * puis les autres.
 */
function voientLEcran(contexte, personas, ref, sauf) {
  const autres = personas.filter((p) => p.id !== sauf && p.voit.has(ref));
  const rendus = autres.filter((p) => peutAvoirUnePage(contexte, p, ref));
  return { rendus: rendus.map((p) => p.label), autres: [...rendus, ...autres.filter((p) => !rendus.includes(p))].map((p) => p.label) };
}

/**
 * Vrai si une personne a au moins une ligne dans une liste avec fiche : sans elle, la fiche n'y est pas montrée, et
 * une autre personne la montrera mieux. Vrai pour tout autre écran.
 */
function aDesLignes(contexte, persona, ref) {
  const s = contexte.modele.screens[ref];
  if (s.template !== 'masterDetail' || !s.entity) return true;
  contexte.lignes ??= new Map();
  const cle = `${persona.id}|${ref}`;
  if (!contexte.lignes.has(cle)) {
    const r = contexte.api.traiter({ methode: 'GET', chemin: `/api/data/${s.entity.replace(':', '/')}`, requete: { size: 1, screen: ref }, corps: null, identifiant: persona.id });
    contexte.lignes.set(cle, r.status < 400 && (r.corps?.items?.length ?? 0) > 0);
  }
  return contexte.lignes.get(cle);
}

const ECRAN = /^modules\/([^/]+)\/features\/([^/]+)\/screens\/([^/]+)\.json$/;
/** Écrans écrits dans le projet (ceux du catalogue n'ont pas leur page dans le studio). */
const ecransDuProjet = (espace, modele) => [...espace.fichiers.keys()].flatMap((fichier) => {
  const m = ECRAN.exec(fichier);
  const ref = m && `${m[1]}:${m[3]}`;
  return m && modele.screens[ref] ? [{ ref, module: m[1], fonctionnalite: m[2], ecran: m[3], modele: espace.fichiers.get(fichier)?.template ?? null, direct: true, nature: 'modele' }] : [];
});

/**
 * Galerie des écrans (GET /api/ecrans/galerie) : qui voit chaque écran, et la personne dont on montre l'image. Les
 * personnes se choisissent l'une après l'autre, celle qui voit le plus d'écrans d'abord : peu de personnes suffisent
 * pour tout montrer, et l'image de chaque écran ne se prépare qu'à la demande (vignetteDEcran). Gardée avec l'état du
 * modèle.
 * @returns {Promise<{ personas: [{ id, label }], ecrans: [{ module, fonctionnalite, ecran, modele, persona, voient }] } | { indisponible, … }>}
 */
export async function galerieDesEcrans(espace, { catalogue } = {}) {
  const contexte = await contexteDExecution(espace, catalogue);
  if (!contexte.valide) return { indisponible: 'le modèle a des erreurs : les écrans se montrent sans données', personas: [], ecrans: [...espace.fichiers].flatMap(([fichier, doc]) => { const m = ECRAN.exec(fichier); return m ? [{ module: m[1], fonctionnalite: m[2], ecran: m[3], modele: doc?.template ?? null, persona: null, voient: [] }] : []; }) };
  contexte.galerie ??= (() => {
    const tous = ecransDuProjet(espace, contexte.modele);
    if (!contexte.moteur) return { personas: [], ecrans: tous.map(({ module, fonctionnalite, ecran, modele }) => ({ module, fonctionnalite, ecran, modele, persona: null, voient: [] })) };
    const { personas } = personasDesTouches(contexte, tous);
    const ordre = [...personas].sort((a, b) => b.visibles - a.visibles);
    return {
      personas: personas.map(({ id, label }) => ({ id, label })),
      ecrans: tous.map(({ ref, module, fonctionnalite, ecran, modele }) => {
        const possibles = ordre.filter((p) => p.voit.has(ref));
        const persona = possibles.find((p) => peutAvoirUnePage(contexte, p, ref) && aDesLignes(contexte, p, ref)) ?? possibles.find((p) => peutAvoirUnePage(contexte, p, ref));
        return { module, fonctionnalite, ecran, modele, persona: persona?.id ?? null, voient: personas.filter((p) => p.voit.has(ref)).map((p) => p.id) };
      }),
    };
  })();
  return contexte.galerie;
}

/**
 * Image d'un écran de la galerie : { rendu }, l'écran vu par la personne choisie pour lui, sinon tel qu'il est écrit.
 * Préparer les pages d'une personne coûte bien plus que d'en rendre une : ses autres écrans de la galerie se rendent
 * dans la foulée, et se gardent avec l'état du modèle.
 */
export async function vignetteDEcran(espace, demande, { catalogue } = {}) {
  const g = await galerieDesEcrans(espace, { catalogue });
  const meme = (e) => e.module === demande.module && e.fonctionnalite === demande.fonctionnalite && e.ecran === demande.ecran;
  const persona = g.ecrans.find(meme)?.persona ?? null;
  if (persona) {
    const contexte = await contexteDExecution(espace, catalogue);
    contexte.vignettes ??= new Map();
    if (!contexte.vignettes.has(`${demande.module}:${demande.ecran}`)) {
      const { essai, modele } = contexte;
      const pages = pagesDe(contexte, { id: persona, label: essai.personas[persona].label ?? persona, roles: essai.personas[persona].roles ?? [], meta: metaDe(contexte, persona) });
      for (const e of g.ecrans.filter((x) => x.persona === persona)) contexte.vignettes.set(`${e.module}:${e.ecran}`, rendreLEcran(modele, pages, `${e.module}:${e.ecran}`, { avertir: () => {} })?.rendu ?? null);
    }
    const rendu = contexte.vignettes.get(`${demande.module}:${demande.ecran}`);
    if (rendu) return { rendu };
  }
  const fichier = `modules/${demande.module}/features/${demande.fonctionnalite}/screens/${demande.ecran}.json`;
  const [e] = rendusEcrans(espace, espace, [], { tout: true, reperes: true, filtre: (f) => f === fichier });
  return { rendu: e?.apres ?? '' };
}

const personaPublic = ({ id, label, roles, visibles, structure }) => ({ id, label, roles, visibles, ...(structure !== undefined ? { structure } : {}) });

async function executer(espace, choisir, { catalogue, persona: voulu = null, quoi, noeuds = false, page = null }) {
  const contexte = await contexteDExecution(espace, catalogue);
  if (!contexte.valide) {
    const n = contexte.erreurs;
    return { indisponible: `${quoi} a ${n} erreur${n > 1 ? 's' : ''} : il ne peut pas être exécuté` };
  }
  const { modele, essai } = contexte;
  const touches = choisir(modele);
  if (!touches.length) return { personas: [], persona: null, ecrans: [], nonMontres: [], indirects: [], touches: 0, horloge: essai?.clock ?? null, avertissements: [] };
  if (!Object.keys(essai?.personas ?? {}).length) return { indisponible: 'le jeu d\'essai (trial.json) ne déclare aucune personne : rien à montrer « vu par » un utilisateur' };

  // Ce que chaque persona voit des écrans touchés : ceux de ses fonctionnalités (son méta-modèle ne liste que
  // ceux-là). Le méta-modèle lui-même n'est calculé que pour le persona montré.
  // « Voir en tant que » (docs/conception-studio-echelle.md, décision 12, section 5) : quand le modèle déclare
  // l'organisation, chaque persona porte sa structure de rattachement (jeu d'essai), et les personas sont groupés
  // par structure, dans l'ordre de l'arbre (ceux qui n'ont pas de rattachement à la fin).
  const { personas, parStructure } = personasDesTouches(contexte, touches);
  // Persona montré d'office : le premier pour qui un écran modifié se rend et qui voit ce qui y change (composant
  // réservé à d'autres rôles exclu), comme la revue exportée ; à défaut le premier qui voit un écran modifié.
  const directs = touches.filter((t) => t.direct);
  const montreUnDirect = (p) => p.directs && directs.some((t) => p.voit.has(t.ref)
    && montreUnChangement(t, rolesDeModule(contexte, p.id)) && peutAvoirUnePage(contexte, p, t.ref));
  const choisi = personas.find((p) => p.id === voulu)
    ?? personas.find((p) => montreUnDirect(p) && directs.some((t) => p.voit.has(t.ref) && aDesLignes(contexte, p, t.ref)))
    ?? personas.find(montreUnDirect) ?? personas.find((p) => p.directs) ?? personas.find((p) => p.visibles) ?? personas[0];
  choisi.meta = metaDe(contexte, choisi.id);

  const avertissements = [];
  const avertir = (m) => { if (!avertissements.includes(m)) avertissements.push(m); };
  const ecrans = [];
  const nonMontres = [];
  const groupes = new Map(); // cause → écrans touchés indirectement
  const titre = (ref) => modele.screens[ref].title ?? modele.screens[ref].id;
  if (choisi.meta && choisi.visibles) {
    const pagesPersona = pagesDe(contexte, choisi);
    pagesPersona.avertissements.forEach(avertir);
    for (const t of touches) {
      if (!choisi.meta.screens[t.ref]) continue;
      const s = modele.screens[t.ref];
      const rendu = rendreLEcran(modele, pagesPersona, t.ref, { avertir, noeuds, voulue: page });
      const base = { ref: t.ref, module: s.module, ecran: s.id, titre: titre(t.ref), direct: t.direct, nature: t.nature };
      if (t.direct) {
        if (rendu) ecrans.push({ ...base, ...rendu });
        // Écran modifié que ce persona voit, sans page à lui montrer : nommé, avec les autres personas qui le voient.
        else nonMontres.push({ ...base, raison: raisonSansPage(s), ...voientLEcran(contexte, personas, t.ref, choisi.id) });
        continue;
      }
      if (!groupes.has(t.cause)) groupes.set(t.cause, []);
      groupes.get(t.cause).push({
        ...base,
        causes: t.causes,
        // Toutes ses citations passent par des composants réservés à des rôles que ce persona n'a pas.
        ...(neMontrePas(t.indirect, pagesPersona.session?.moduleRoles) ? { neMontrePas: true } : {}),
        ...(rendu ?? { raison: raisonSansPage(s) }),
      });
    }
  }
  return {
    // Groupés par structure (ordre de l'arbre) quand le modèle en a ; le persona montré d'office ne dépend pas de cet ordre.
    personas: (parStructure ? [...personas].sort((a, b) => a.rang - b.rang) : personas).map(personaPublic),
    persona: choisi.id,
    // La personne choisie telle que le moteur la traite : structure, rôles, rôles écartés par for, portée de chacun.
    ...(parStructure ? { personne: personneDuJeuDEssai(contexte, espace, choisi.id) } : {}),
    ecrans,
    nonMontres,
    indirects: [...groupes].map(([cause, liste]) => ({ cause, texte: phraseDuGroupe(cause, liste.length), ecrans: liste })),
    touches: touches.length,
    vus: choisi.visibles,
    // Écrans touchés que ce persona ne voit pas (droits) : dits, pas montrés.
    caches: touches.filter((t) => !choisi.meta?.screens?.[t.ref]).map((t) => titre(t.ref)),
    horloge: essai.clock ?? null,
    avertissements,
  };
}

/**
 * « Ce que verra l'utilisateur » de la revue exportée (docs/conception-studio-echelle.md, décision 6) : chaque écran
 * touché une seule fois, vu par un persona qui le voit et a une page à lui montrer, les autres personas qui le voient
 * nommés. Les personas se choisissent l'un après l'autre, celui qui voit le plus d'écrans pas encore montrés d'abord
 * (à égalité, celui qui voit le plus d'écrans modifiés, puis l'ordre du jeu d'essai). `personasEnPlus` : personas
 * demandés par l'analyste, chacun avec tous les écrans touchés qu'il voit.
 * @returns {Promise<{ ecrans, indirects, nonMontres, personasEnPlus, personasSansEcran, caches, horloge, avertissements, touches } | { indisponible }>}
 */
export async function revueParEcran(avant, apres, { catalogue, personasEnPlus = [], touches: calcul = null, index } = {}) {
  const touches = calcul ?? ecransTouchesParCause(avant, apres, { index });
  const contexte = await contexteDExecution(apres, catalogue);
  if (!contexte.valide) {
    const n = contexte.erreurs;
    return { indisponible: `le modèle, après la proposition, a ${n} erreur${n > 1 ? 's' : ''} : il ne peut pas être exécuté` };
  }
  const { modele, essai } = contexte;
  const liste = listeDesTouches(modele, touches);
  const vide = { ecrans: [], indirects: [], nonMontres: [], personasEnPlus: [], personasSansEcran: [], caches: [], touches: 0, horloge: essai?.clock ?? null, avertissements: [] };
  if (!liste.length) return vide;
  if (!Object.keys(essai?.personas ?? {}).length) return { indisponible: 'le jeu d\'essai (trial.json) ne déclare aucune personne : rien à montrer « vu par » un utilisateur' };
  const { personas } = personasDesTouches(contexte, liste);
  const avertissements = [];
  const avertir = (m) => { if (!avertissements.includes(m)) avertissements.push(m); };
  const pagesDuPersona = (p) => {
    p.meta ??= metaDe(contexte, p.id);
    const r = pagesDe(contexte, p);
    r.avertissements.forEach(avertir);
    return r;
  };

  // Couverture : chaque écran vu par au moins un persona est montré une fois.
  const reste = new Set(liste.filter((t) => personas.some((p) => p.voit.has(t.ref))).map((t) => t.ref));
  const montres = new Map(); // ref → { persona, rendu, neMontrePas }
  const essayes = new Set();
  for (;;) {
    let meilleur = null;
    let score = 0;
    for (const p of personas) {
      if (essayes.has(p.id)) continue;
      const n = [...p.voit].filter((r) => reste.has(r)).length;
      if (n > score || (n === score && n > 0 && p.directs > meilleur.directs)) { meilleur = p; score = n; }
    }
    if (!meilleur) break;
    essayes.add(meilleur.id);
    const pages = pagesDuPersona(meilleur);
    for (const t of liste) {
      if (!reste.has(t.ref) || !meilleur.voit.has(t.ref)) continue;
      const rendu = rendreLEcran(modele, pages, t.ref, { avertir, noeuds: true });
      if (!rendu) continue;
      reste.delete(t.ref);
      montres.set(t.ref, { persona: meilleur, rendu, ...(!t.direct && neMontrePas(t.indirect, pages.session?.moduleRoles) ? { neMontrePas: true } : {}) });
    }
  }

  // Écrans restés sans page : essayés avec les autres personas qui peuvent en avoir une.
  for (const t of liste) {
    if (!reste.has(t.ref)) continue;
    for (const p of personas) {
      if (essayes.has(p.id) || !peutAvoirUnePage(contexte, p, t.ref)) continue;
      essayes.add(p.id);
      const pages = pagesDuPersona(p);
      for (const u of liste) {
        if (!reste.has(u.ref) || !p.voit.has(u.ref)) continue;
        const rendu = rendreLEcran(modele, pages, u.ref, { avertir, noeuds: true });
        if (!rendu) continue;
        reste.delete(u.ref);
        montres.set(u.ref, { persona: p, rendu, ...(!u.direct && neMontrePas(u.indirect, pages.session?.moduleRoles) ? { neMontrePas: true } : {}) });
      }
      if (!reste.has(t.ref)) break;
    }
  }

  const titre = (ref) => modele.screens[ref].title ?? modele.screens[ref].id;
  const voientAussi = (ref, sauf) => personas.filter((p) => p.id !== sauf && p.voit.has(ref)).map((p) => p.label);
  const ecrans = [];
  const nonMontres = [];
  const groupes = new Map();
  for (const t of liste) {
    const s = modele.screens[t.ref];
    const base = { ref: t.ref, module: s.module, ecran: s.id, titre: titre(t.ref), direct: t.direct, nature: t.nature, ...(t.direct ? {} : { causes: t.causes }) };
    const m = montres.get(t.ref);
    if (!m) {
      // Vu par des personas dont aucun n'a de page à montrer : nommé, avec eux.
      const voient = voientLEcran(contexte, personas, t.ref, null);
      if (voient.autres.length) nonMontres.push({ ...base, raison: raisonSansPage(s), ...voient });
      continue;
    }
    const e = { ...base, vuPar: { id: m.persona.id, label: m.persona.label, roles: m.persona.roles, rolesLibelles: m.persona.rolesLibelles }, aussi: voientAussi(t.ref, m.persona.id), ...m.rendu, ...(m.neMontrePas ? { neMontrePas: true } : {}) };
    if (t.direct) { ecrans.push(e); continue; }
    if (!groupes.has(t.cause)) groupes.set(t.cause, []);
    groupes.get(t.cause).push(e);
  }

  // Personas demandés en plus : tous les écrans touchés qu'ils voient, chacun rendu pour eux.
  const enPlus = [];
  for (const id of [...new Set(personasEnPlus)]) {
    const p = personas.find((x) => x.id === id);
    if (!p) continue;
    const pages = p.visibles ? pagesDuPersona(p) : null;
    const leurs = [];
    for (const t of liste) {
      if (!p.voit.has(t.ref)) continue;
      const rendu = rendreLEcran(modele, pages, t.ref, { avertir, noeuds: true });
      leurs.push({ ref: t.ref, titre: titre(t.ref), direct: t.direct, nature: t.nature, ...(rendu ?? { raison: raisonSansPage(modele.screens[t.ref]) }) });
    }
    enPlus.push({ persona: { id: p.id, label: p.label, roles: p.roles, rolesLibelles: p.rolesLibelles }, ecrans: leurs });
  }

  return {
    ecrans,
    indirects: [...groupes].map(([cause, l]) => ({ cause, texte: phraseDuGroupe(cause, l.length), ecrans: l })),
    nonMontres,
    personasEnPlus: enPlus,
    personasSansEcran: personas.filter((p) => !p.visibles).map((p) => p.label),
    // Écrans touchés qu'aucun persona ne voit.
    caches: liste.filter((t) => !personas.some((p) => p.voit.has(t.ref))).map((t) => titre(t.ref)),
    personas: personas.map(personaPublic),
    touches: liste.length,
    horloge: essai.clock ?? null,
    avertissements,
  };
}
