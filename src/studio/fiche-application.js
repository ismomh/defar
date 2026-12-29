// Fiches de la page « Application » et du jeu d'essai (studio utilisable sans l'assistant) : ce qu'il faut pour créer un
// module, prendre un module du catalogue, composer le menu, dire qui se connecte, ajouter des personas et remplir les
// données d'essai par des champs. Lecture seule : les saisies passent par les opérations typées de src/edition.js.
// Les scénarios, tenus à l'écart ou non, ne sont jamais lus ici.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { lireThemes } from '../themes.js';
import { extraireRessource } from '../ressources.js';
import { join } from 'node:path';
import { iconeConnue, iconesDuProjet, usagesDesIcones } from '../icones/index.js';
import { libelles } from '../lieux.js';
import { libelleParDefaut } from '../resolution.js';
import { resoudre } from '../references.js';
import { lireCatalogueDisponible } from '../projet.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';

const objet = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const locauxDe = (espace) => objet(espace.fichiers.get('app.json')).modules?.local ?? [];
const catalogueDe = (espace) => (objet(espace.fichiers.get('app.json')).modules?.catalog ?? []).filter((c) => typeof c?.name === 'string');

/** Contrainte proposée pour la version disponible d'un module du catalogue (« 1.6.0 » → « ^1.6 »). */
const contrainteDe = (version) => { const m = /^(\d+)\.(\d+)/.exec(version ?? ''); return m ? `^${m[1]}.${m[2]}` : null; };

/** Entrées de menu proposées par les modules du projet, catalogue compris : [{ cle, label, module, moduleLabel, groupes, icone, id, fonctionnalite, reglable }]. */
export function entreesDeMenu(espace) {
  const lire = lecteurAvecCatalogue(espace);
  const L = libelles(lire);
  const menu = objet(espace.fichiers.get('app.json')).menu ?? [];
  const locaux = locauxDe(espace);
  return [...locaux, ...catalogueDe(espace).map((c) => c.name)].flatMap((module) => (lire(`modules/${module}/module.json`)?.features ?? [])
    .flatMap((f) => (lire(`modules/${module}/features/${f}/feature.json`)?.menu ?? []).map((e) => ({
      cle: `${module}:${e.id}`, label: e.label ?? e.id, module, moduleLabel: L.module(module),
      groupes: menu.filter((g) => g.from === module || g.items?.includes(`${module}:${e.id}`)).map((g) => g.group),
      // Une entrée du catalogue se montre avec son icône ; elle ne se règle pas ici.
      icone: e.icon ?? null, id: e.id, fonctionnalite: f, reglable: locaux.includes(module),
    }))));
}

/** Ce qu'exporte un module du catalogue, en clair : [{ cle: « entities.Agent », label }]. */
function exportsDuModule(lire, module) {
  const L = libelles(lire);
  const x = objet(lire(`modules/${module}/module.json`)?.exports);
  const noms = (v) => (Array.isArray(v) ? v.map((e) => (typeof e === 'string' ? e : e?.name)) : Object.keys(objet(v))).filter((n) => typeof n === 'string');
  return [
    ...noms(x.entities).map((n) => ({ cle: `entities.${n}`, label: `Objet : ${L.entite(module, n)}` })),
    ...noms(x.rules).map((n) => ({ cle: `rules.${n}`, label: `Règle : ${L.regle(module, n)}` })),
  ];
}

/** Attributs qui peuvent identifier une personne à la connexion : uniques et obligatoires, de type texte ou courriel. */
function objetsDePersonnes(espace) {
  const lire = lecteurAvecCatalogue(espace);
  const L = libelles(lire);
  return [...catalogueDe(espace).map((c) => c.name), ...locauxDe(espace)].flatMap((module) => Object.entries(lire(`modules/${module}/domain.json`)?.entities ?? {}).flatMap(([nom, d]) => {
    const attributs = Object.entries(objet(d?.attributes));
    const email = attributs.find(([, a]) => a?.type === 'email')?.[0] ?? null;
    return attributs.filter(([a, x]) => (a === d.key || (x?.unique && x?.required)) && ['text', 'email'].includes(x?.type) && email)
      .map(([a, x]) => ({ entite: `${module}:${nom}`, login: a, email, label: `${L.entite(module, nom)}, par « ${x?.label ?? libelleParDefaut(a)} »`, objet: L.entite(module, nom), moduleLabel: L.module(module), champ: x?.label ?? libelleParDefaut(a) }));
  }));
}

/** Thèmes de l'installation (DEFAR_THEMES), à choisir par leur nom, avec leurs couleurs pour l'aperçu ; vide quand le studio n'en connaît pas. */
function themesDeLInstallation() {
  if (!process.env.DEFAR_THEMES) return { defaut: null, liste: [] };
  try {
    const { themes, defaut } = lireThemes(readFileSync(process.env.DEFAR_THEMES, 'utf8'));
    return { defaut, liste: Object.entries(themes).map(([nom, t]) => ({ ...t, nom, label: t.label ?? nom })) };
  } catch { return { defaut: null, liste: [] }; }
}

/** Logo ou police que cite le thème du projet : son nom et ce qu'on en lit, jamais ses octets. */
function ressourceCitee(espace, cle) {
  const chemin = objet(espace.fichiers.get('app.json')).designSystem?.[cle];
  if (typeof chemin !== 'string') return null;
  const r = espace.ressources?.get(chemin);
  if (!r) return { chemin, nom: chemin.split('/').at(-1), absent: true };
  const { largeur, hauteur, famille } = extraireRessource(r.octets);
  return { chemin, nom: chemin.split('/').at(-1), empreinte: r.empreinte, taille: r.taille, ...(largeur ? { largeur, hauteur } : {}), ...(famille ? { famille } : {}) };
}

/** Octets du logo ou de la police que cite le thème (GET /api/apparence/<logo|police>), ou null. */
export function octetsDeLApparence(espace, quoi) {
  const c = ressourceCitee(espace, quoi === 'logo' ? 'logo' : 'font');
  const r = c && !c.absent ? espace.ressources.get(c.chemin) : null;
  return r?.type ? { octets: r.octets, type: r.type } : null;
}

/** Icônes du projet avec leurs usages, et celles de la bibliothèque que l'application emploie déjà (docs/icones.md). */
function iconesDeLaFiche(espace) {
  const usages = usagesDesIcones(espace);
  const duProjet = iconesDuProjet(espace);
  return {
    projet: Object.entries(duProjet).map(([nom, icone]) => ({ nom, ...icone, usages: usages.get(nom) ?? [] })),
    utilisees: [...usages.keys()].filter((n) => iconeConnue(n, duProjet)),
  };
}

/** Fiche de la page « Application » (app.json). Les capacités, elles, viennent de l'état du projet (GET /api/projet). */
export function ficheDeLApplication(espace) {
  const app = objet(espace.fichiers.get('app.json'));
  const lire = lecteurAvecCatalogue(espace);
  const L = libelles(lire);
  const declares = new Map(catalogueDe(espace).map((c) => [c.name, c.version ?? null]));
  const disponibles = lireCatalogueDisponible(espace.catalogue);
  const u = app.auth?.user;
  return {
    modules: locauxDe(espace).map((m) => {
      const d = objet(lire(`modules/${m}/module.json`));
      return { nom: m, label: d.label ?? m, description: d.description ?? null, utilise: (d.dependsOn ?? []).map((x) => ({ module: x.module, elements: x.uses ?? [] })) };
    }),
    catalogue: Object.entries(disponibles).map(([nom, d]) => ({
      nom, label: d.label ?? nom, version: declares.get(nom) ?? contrainteDe(d.version), declare: declares.has(nom), capacite: Boolean(d.activation),
      types: d.elementTypes.map((t) => `elementTypes.${t}`), exports: d.activation ? [] : exportsDuModule(lire, nom),
    })),
    menu: (app.menu ?? []).map((g) => ({ groupe: g.group, icone: g.icon ?? null, ...(g.from ? { depuis: g.from, depuisLabel: L.module(g.from) } : { entrees: g.items ?? [] }) })),
    entrees: entreesDeMenu(espace),
    connexion: app.auth ? {
      fournisseur: app.auth.provider ?? null, entite: u?.entity ?? null, login: u?.login ?? null, email: u?.email ?? null,
      // Des réglages que la page ne montre pas (jeton, paramètres du fournisseur) : la connexion ne s'y change pas.
      reglee: Boolean(app.auth.params || app.auth.rolesClaim || u?.claim),
    } : null,
    personnes: objetsDePersonnes(espace),
    apparence: { theme: app.designSystem?.theme ?? null, couleur: app.designSystem?.primaryColor ?? null, logo: ressourceCitee(espace, 'logo'), police: ressourceCitee(espace, 'font'), themes: themesDeLInstallation() },
    icones: iconesDeLaFiche(espace),
    // Ce que dit un courriel : le texte de la notification (« full », par défaut) ou un simple avis (« notice »).
    courriels: app.email?.content ?? 'full',
  };
}

// ---- Jeu d'essai ---------------------------------------------------------------------------------------------------

/**
 * Enregistrements d'un objet, d'où qu'ils viennent : ceux que livre un module du catalogue (en lecture), ceux des jeux
 * de données du projet (data/<jeu>.json, essai ou référence), puis ceux de trial.json.
 * [{ origine: 'catalogue' | 'module' | 'essai', jeu?, sorte?, position, valeurs }]
 */
export function enregistrementsDe(espace, module, nom) {
  const sortie = [];
  const local = espace.fichiers.has(`modules/${module}/module.json`);
  const ajouter = (doc, extra) => { if (doc?.entity === nom && Array.isArray(doc.rows)) doc.rows.forEach((valeurs, position) => sortie.push({ ...extra, position, valeurs })); };
  if (local) {
    const prefixe = `modules/${module}/data/`;
    for (const [f, doc] of espace.fichiers) {
      if (f.startsWith(prefixe) && !f.slice(prefixe.length).includes('/')) ajouter(doc, { origine: 'module', jeu: f.slice(prefixe.length, -5), sorte: doc?.kind ?? 'sample' });
    }
  } else if (espace.catalogue) {
    const dossier = join(espace.catalogue, module, 'data');
    for (const f of existsSync(dossier) ? readdirSync(dossier).filter((x) => x.endsWith('.json')).sort() : []) {
      let doc = null;
      try { doc = JSON.parse(readFileSync(join(dossier, f), 'utf8')); } catch { /* fichier illisible : ignoré */ }
      ajouter(doc, { origine: 'catalogue', jeu: f.slice(0, -5), sorte: doc?.kind ?? 'sample' });
    }
  }
  for (const d of objet(espace.fichiers.get('trial.json')).data ?? []) {
    if (d?.entity === `${module}:${nom}`) (d.rows ?? []).forEach((valeurs, position) => sortie.push({ origine: 'essai', position, valeurs }));
  }
  return sortie;
}

/** Attribut qui nomme un enregistrement : celui d'affichage, sinon la clé métier, sinon le premier. */
export const nommant = (def) => def?.display ?? def?.key ?? Object.keys(objet(def?.attributes))[0] ?? null;

/** Choix d'une relation : { valeur (clé métier ou { ref }), libelle } des enregistrements qui peuvent être cités. */
function choixDeLaCible(espace, lire, module, ref) {
  const t = resoudre(ref, module);
  const def = lire(`modules/${t.module}/domain.json`)?.entities?.[t.nom];
  if (!def) return [];
  const nom = nommant(def);
  return enregistrementsDe(espace, t.module, t.nom).flatMap(({ valeurs: v }) => {
    const cle = def.key ? v[def.key] : undefined;
    const valeur = cle ?? (v._ref ? { ref: v._ref } : null);
    if (valeur === null) return [];
    const texte = v[nom] ?? cle ?? v._ref;
    return [{ valeur, libelle: cle !== undefined && String(texte) !== String(cle) ? `${texte} (${cle})` : String(texte) }];
  });
}

/**
 * Champs de saisie d'un enregistrement : attributs, puis relations. Un champ que la page ne sait pas saisir porte
 * `lecture` (fichier d'essai) ; un attribut calculé ou numéroté et l'inverse d'une relation sont omis. Une composition
 * porte les champs de ses lignes (`champs`), sans la relation qui revient au parent. `cibles` : dire l'objet que vise
 * chaque relation (`cible`), pour y proposer aussi un enregistrement créé par un scénario.
 */
export function champsDe(espace, lire, module, nom, { imbrique = false, parent = null, cibles = false } = {}) {
  const vers = (ref) => { const t = resoudre(String(ref), module); return cibles ? { cible: `${t.module}:${t.nom}` } : {}; };
  const def = lire(`modules/${module}/domain.json`)?.entities?.[nom];
  const attributs = Object.entries(objet(def?.attributes)).filter(([, a]) => !a?.computed && !a?.sequence).map(([n, a]) => {
    const c = { nom: n, label: a.label ?? libelleParDefaut(n), type: a.type, ...(a.required && a.default === undefined ? { requis: true } : {}), ...(a.multiline ? { long: true } : {}) };
    if (a.type === 'enum') {
      const e = resoudre(a.enum, module);
      const liste = lire(`modules/${e.module}/domain.json`)?.enums?.[e.nom];
      c.options = (Array.isArray(liste) ? liste.map((x) => ({ code: x })) : liste?.values ?? []).map((v) => ({ valeur: v.code, libelle: v.label ?? v.code }));
    }
    if (a.type === 'reference') { c.type = 'relation'; c.options = choixDeLaCible(espace, lire, module, a.reference); Object.assign(c, vers(a.reference)); }
    if (a.type === 'file' || a.type === 'image') c.lecture = 'fichier';
    return c;
  });
  const relations = Object.entries(objet(def?.relations)).flatMap(([n, r]) => {
    const base = { nom: n, label: r.label ?? libelleParDefaut(n), ...(r.required && r.default === undefined ? { requis: true } : {}) };
    const t = resoudre(String(r.target ?? ''), module);
    if (r.composition) return imbrique ? [] : [{ ...base, type: 'lignes', champs: champsDe(espace, lire, t.module, t.nom, { imbrique: true, parent: nom, cibles }) }];
    if (r.kind === 'manyToOne' || r.kind === 'oneToOne') {
      const retour = imbrique && t.module === module && t.nom === parent;
      return retour ? [] : [{ ...base, type: 'relation', options: choixDeLaCible(espace, lire, module, r.target), ...vers(r.target) }];
    }
    // L'inverse d'une relation se remplit de l'autre côté ; une relation multiple se coche.
    return r.kind === 'manyToMany' && !imbrique ? [{ ...base, type: 'relations', options: choixDeLaCible(espace, lire, module, r.target), ...vers(r.target) }] : [];
  });
  return [...attributs, ...relations];
}

/** Objets du projet dont on peut saisir des enregistrements : ceux des modules, sans les lignes d'une composition. */
export function objetsDuJeuDEssai(espace) {
  const lire = lecteurAvecCatalogue(espace);
  const L = libelles(lire);
  const catalogue = new Set(catalogueDe(espace).map((c) => c.name));
  return [...locauxDe(espace), ...catalogue].flatMap((module) => {
    const entites = Object.entries(objet(lire(`modules/${module}/domain.json`)?.entities));
    const lignes = new Set(entites.flatMap(([, d]) => Object.values(objet(d?.relations)).filter((r) => r?.composition).map((r) => resoudre(String(r.target), module).nom)));
    return entites.filter(([n]) => !lignes.has(n)).map(([nom]) => ({ module, moduleLabel: L.module(module), nom, label: L.entite(module, nom), nombre: enregistrementsDe(espace, module, nom).length, ...(catalogue.has(module) ? { catalogue: true } : {}) }));
  });
}

/** Personnes du jeu d'essai qui peuvent se connecter (objet des utilisateurs) : [{ login, label }]. */
export function personnesDeLEssai(espace) {
  const u = objet(espace.fichiers.get('app.json')).auth?.user;
  if (typeof u?.entity !== 'string' || !u.entity.includes(':')) return null;
  const [module, nom] = u.entity.split(':');
  const def = lecteurAvecCatalogue(espace)(`modules/${module}/domain.json`)?.entities?.[nom];
  if (!def) return null;
  const affiche = nommant(def);
  return enregistrementsDe(espace, module, nom).filter((x) => x.valeurs[u.login] !== undefined).map(({ valeurs: v }) => ({ login: String(v[u.login]), label: String(v[affiche] ?? v[u.login]) }));
}

/** Fiche du jeu d'essai : horloge, personas, rôles applicatifs qu'ils peuvent porter, et objets à remplir. */
export function ficheDuJeuDEssai(espace) {
  const app = objet(espace.fichiers.get('app.json'));
  const t = objet(espace.fichiers.get('trial.json'));
  const u = app.auth?.user;
  return {
    horloge: t.clock ?? null,
    personas: Object.entries(objet(t.personas)).map(([nom, p]) => ({ nom, label: p?.label ?? nom, login: p?.login ?? null, roles: p?.roles ?? [] })),
    rolesApplicatifs: Object.entries(objet(app.roles)).map(([nom, r]) => ({ nom, label: r?.label ?? nom })),
    personnes: personnesDeLEssai(espace),
    ...(typeof u?.entity === 'string' && u.entity.includes(':') ? { objetDesPersonnes: { module: u.entity.split(':')[0], nom: u.entity.split(':')[1] } } : {}),
    objets: objetsDuJeuDEssai(espace),
  };
}

const kebab = (n) => n.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/** Fiche des données d'essai d'un objet, ou null s'il n'existe pas. */
export function ficheDesDonnees(espace, module, nom) {
  const lire = lecteurAvecCatalogue(espace);
  const def = lire(`modules/${module}/domain.json`)?.entities?.[nom];
  if (!def) return null;
  const local = espace.fichiers.has(`modules/${module}/module.json`);
  const enregistrements = enregistrementsDe(espace, module, nom);
  // Où va un enregistrement ajouté : le jeu de cette sorte qui existe déjà pour l'objet, sinon un jeu à son nom.
  const pris = new Set([...espace.fichiers.keys()].filter((f) => f.startsWith(`modules/${module}/data/`)).map((f) => f.split('/').at(-1).slice(0, -5)));
  const jeuDe = (sorte) => {
    const existant = enregistrements.find((e) => e.origine === 'module' && e.sorte === sorte);
    if (existant) return existant.jeu;
    const base = sorte === 'seed' ? `${kebab(nom)}-reference` : kebab(nom);
    let jeu = base;
    for (let i = 2; pris.has(jeu); i += 1) jeu = `${base}-${i}`;
    return jeu;
  };
  return {
    label: libelles(lire).entite(module, nom),
    cleMetier: def.key ?? null,
    nommant: nommant(def),
    ...(def.referenceList ? { listeDeReference: true } : {}),
    champs: champsDe(espace, lire, module, nom),
    enregistrements,
    ...(local ? { jeux: { sample: jeuDe('sample'), seed: jeuDe('seed') } } : { catalogue: true }),
  };
}
