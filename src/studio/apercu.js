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
 * Écrans touchés, dans l'ordre : directs (fichier d'écran ajouté ou modifié), puis indirects (écran d'une
 * entité modifiée). Rend [{ ref, direct, nature }].
 */
export function ecransTouches(modele, vues) {
  const refs = [];
  const vu = new Set();
  for (const e of vues.ecrans ?? []) {
    if (e.nature === 'suppression') continue;
    const ref = modele.screens[`${e.module}:${e.ecran}`] ? `${e.module}:${e.ecran}`
      // Repli : la fonctionnalité du modèle résolu est qualifiée par le module (« module:fonctionnalité »), comme dans apercuEcran.
      : Object.keys(modele.screens).find((r) => {
        const s = modele.screens[r];
        return s.module === e.module && (s.feature === `${e.module}:${e.fonctionnalite}` || s.feature === e.fonctionnalite) && s.id === e.ecran;
      });
    if (ref && !vu.has(ref)) { vu.add(ref); refs.push({ ref, direct: true, nature: e.nature }); }
  }
  const entites = new Set((vues.entites ?? []).filter((e) => e.nature !== 'suppression').map((e) => `${e.module}:${e.entite}`));
  for (const [ref, s] of Object.entries(modele.screens)) {
    if (vu.has(ref) || !s.entity || !entites.has(s.entity)) continue;
    vu.add(ref);
    refs.push({ ref, direct: false, nature: 'indirect' });
  }
  return refs;
}

/** Page à montrer pour un écran : de préférence une page remplie (enregistrement, sélection), sinon la page de l'écran. */
function pageDeLEcran(pages, ref) {
  const candidates = [...pages.entries()].filter(([, p]) => p.ecran === ref);
  const [fichier, page] = candidates.find(([f]) => /--/.test(f) && !/--nouveau\.html$/.test(f))
    ?? candidates.find(([f]) => !/--/.test(f))
    ?? candidates[0] ?? [];
  return page ? { fichier, page } : null;
}

/**
 * Aperçu des écrans touchés pour un persona du jeu d'essai.
 * @param {object} espace l'espace après les lignes retenues
 * @param {object} vues vues métier du même changement ({ entites, ecrans })
 * @param {{ catalogue?: string, persona?: string }} options persona : identifiant dans trial.json (sinon le
 *   premier qui voit un écran touché, de préférence un écran modifié directement)
 * @returns {Promise<{ personas, persona, ecrans, horloge, avertissements } | { indisponible }>}
 */
export function apercuUtilisateur(espace, vues, options = {}) {
  return executer(espace, (modele) => ecransTouches(modele, vues), { ...options, quoi: 'le modèle, après les lignes retenues,' });
}

/**
 * Aperçu d'un écran du modèle tel qu'il est (groupe « Modèle » du studio), pour un persona du jeu d'essai :
 * même rendu que « Ce que verra l'utilisateur ». `ecran` : { module, fonctionnalite, ecran } (fichier
 * modules/<module>/features/<fonctionnalite>/screens/<ecran>.json).
 * @returns {Promise<{ personas, persona, ecrans, horloge, avertissements } | { indisponible }>}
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
  return trouve ? r : { indisponible: `l'écran « ${ecran} » n'existe pas dans le modèle résolu` };
}

async function executer(espace, choisir, { catalogue, persona: voulu = null, quoi, noeuds = false }) {
  const projet = await chargerProjet(espace.dossier, { catalogue: catalogue ?? espace.catalogue ?? undefined, fs: systemeDeFichiers(espace) });
  const { valide, anomalies } = verifierProjet(projet);
  if (!valide) {
    const n = anomalies.filter((a) => a.gravite === 'erreur').length;
    return { indisponible: `${quoi} a ${n} erreur${n > 1 ? 's' : ''} : il ne peut pas être exécuté` };
  }
  const { modele, essai } = resoudreProjet(projet);
  const touches = choisir(modele);
  if (!touches.length) return { personas: [], persona: null, ecrans: [], touches: 0, horloge: essai?.clock ?? null, avertissements: [] };
  const personasEssai = Object.entries(essai?.personas ?? {});
  if (!personasEssai.length) return { indisponible: 'le jeu d\'essai (trial.json) ne déclare aucun persona : rien à montrer « vu par » un utilisateur' };

  const { implementations } = await chargerImplementations(projet, modele);
  const moteur = creerMoteur(modele, { implementations, essai });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const lire = (id, chemin) => {
    const r = api.traiter({ methode: 'GET', chemin, requete: {}, corps: null, identifiant: id });
    return r.status < 400 ? r.corps : null;
  };

  // Ce que chaque persona voit des écrans touchés (son méta-modèle ne liste que les écrans qui lui sont permis).
  const personas = personasEssai.map(([id, p]) => {
    const meta = lire(id, '/api/meta/app');
    const visibles = touches.filter((t) => meta?.screens?.[t.ref]);
    return { id, label: p.label ?? id, roles: p.roles ?? [], meta, visibles: visibles.length, directs: visibles.filter((t) => t.direct).length };
  });
  const choisi = personas.find((p) => p.id === voulu)
    ?? personas.find((p) => p.directs) ?? personas.find((p) => p.visibles) ?? personas[0];

  const avertissements = [];
  const avertir = (m) => { if (!avertissements.includes(m)) avertissements.push(m); };
  const ecrans = [];
  if (choisi.meta && choisi.visibles) {
    const session = lire(choisi.id, '/api/meta/session');
    const taches = lire(choisi.id, '/api/tasks');
    const source = creerSource(api, choisi.id, avertir, () => moteur.aujourdhui());
    const format = creerFormat(modele.app.locale, modele.enums);
    const p = { id: choisi.id, label: session?.label ?? choisi.label, login: essai.personas[choisi.id]?.login, roles: choisi.roles, meta: choisi.meta, session, taches, source, modele, format, registre: REGISTRE, avertir };
    const { pages } = pagesDuPersona(p);
    for (const t of touches) {
      if (!choisi.meta.screens[t.ref]) continue;
      const trouvee = pageDeLEcran(pages, t.ref);
      if (!trouvee) continue;
      const { fichier, page } = trouvee;
      ecrans.push({
        ref: t.ref,
        module: modele.screens[t.ref].module,
        ecran: modele.screens[t.ref].id,
        titre: modele.screens[t.ref].title ?? modele.screens[t.ref].id,
        page: page.titre,
        direct: t.direct,
        nature: t.nature,
        // Maître-détail sans aucune ligne pour ce persona : la fiche (et ce qui y change) n'est pas montrée.
        sansEnregistrement: modele.screens[t.ref].template === 'masterDetail' && !/--/.test(fichier),
        html: serialiser(sansLiens(page.contenu), { registre: REGISTRE, signaler: avertir }),
        // Arbre des nœuds wf (option `noeuds`) : pour un rendu statique, sans wf.js (page de revue exportée).
        ...(noeuds ? { noeuds: sansLiens(page.contenu) } : {}),
      });
    }
  }
  return {
    personas: personas.map(({ id, label, roles, visibles }) => ({ id, label, roles, visibles })),
    persona: choisi.id,
    ecrans,
    touches: touches.length,
    // Écrans touchés que ce persona ne voit pas (droits) : dits, pas montrés.
    caches: touches.filter((t) => !choisi.meta?.screens?.[t.ref]).map((t) => modele.screens[t.ref].title ?? t.ref),
    horloge: essai.clock ?? null,
    avertissements,
  };
}
