// Dupliquer une fonctionnalité (docs/refonte-studio-defar.md, section 6.2, point 1) : les opérations typées qui ajoutent
// un second formulaire fait comme le premier. Objet principal et ses lignes, cycle de vie, écrans, règles, droits,
// notifications, événements, documents, menu et scénarios sont repris sous de nouveaux noms ; les membres gardent les
// leurs. Rien n'est écrit : les opérations partent en une proposition à relire.
//
// Les pièces sont lues dans une copie du projet où l'original a été renommé (src/references.js) : toute référence que le
// renommage sait suivre l'est donc aussi ici. Ce qu'il ne suit pas (écrans, notifications, événements, documents et
// entrées de menu) porte un nom rapproché par `CLES`.
import { appliquerOperations, ErreurEdition } from './edition.js';
import { REFERENCES_NOYAU, resoudre } from './references.js';

const REGLES = /\/rules\.json$/;
const PASCAL = /^[A-Z][A-Za-z0-9]*$/;
const TIRETS = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
/** Propriétés qui nomment un élément que le renommage ne suit pas → la table de noms qui le traduit. */
const CLES = { screen: 'ecrans', opens: 'ecrans', template: 'notifications', event: 'evenements', emit: 'evenements', document: 'documents', produce: 'documents', ref: 'lignes', _ref: 'lignes' };

const minuscule = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const enTirets = (nom) => nom.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const echec = (message, champ) => { throw new ErreurEdition(message, { code: 'duplication-impossible', champ }); };

/** Nom rapproché de l'ancien (« liste-salle » → « liste-vehicule »), sinon composé ; jamais un nom déjà pris. */
function nouveauNom(ancien, remplacements, composer, pris) {
  let nom = ancien;
  for (const [de, vers] of remplacements) if (de && nom.includes(de)) { nom = nom.replaceAll(de, vers); break; }
  if (nom === ancien) nom = composer(ancien);
  let libre = nom;
  for (let i = 2; pris.has(libre); i += 1) libre = `${nom}${/-/.test(nom) || nom === nom.toLowerCase() ? '-' : ''}${i}`;
  pris.add(libre);
  return libre;
}

const documentsDe = (espace, module, fonctionnalite) => [...espace.fichiers].filter(([f]) => f.startsWith(`modules/${module}/features/${fonctionnalite}/`));
const fonctionnalitesDe = (espace, module) => espace.fichiers.get(`modules/${module}/module.json`)?.features ?? [];

/**
 * Objet que gère une fonctionnalité, et s'il l'est par son cycle de vie : celui du cycle, sinon le seul de ses écrans.
 * null quand elle n'en a aucun à elle, ou plusieurs.
 */
export function objetPrincipal(espace, module, fonctionnalite) {
  const docs = documentsDe(espace, module, fonctionnalite);
  const entites = espace.fichiers.get(`modules/${module}/domain.json`)?.entities ?? {};
  const cycle = docs.find(([, d]) => d?.type === 'workflow')?.[1].entity;
  if (cycle && Object.hasOwn(entites, cycle)) return { objet: cycle, cycle: true };
  const objets = [...new Set(docs.filter(([f, d]) => f.includes('/screens/') && d?.entity).map(([, d]) => d.entity))].filter((e) => Object.hasOwn(entites, e));
  return objets.length === 1 ? { objet: objets[0], cycle: false } : null;
}

/** L'objet et ses lignes (compositions), de proche en proche, dans le module. */
function avecSesLignes(entites, principal) {
  const pris = [principal];
  for (const nom of pris) {
    for (const r of Object.values(entites[nom].relations ?? {})) if (r.composition && Object.hasOwn(entites, r.target) && !pris.includes(r.target)) pris.push(r.target);
  }
  return pris;
}

/** Remplace les libellés de l'original dans un texte, en gardant la majuscule de début. */
function traducteur(paires) {
  const utiles = paires.filter(([de, vers]) => de && vers && de !== vers).sort((a, b) => b[0].length - a[0].length);
  if (!utiles.length) return (t) => t;
  const table = new Map(utiles.map(([de, vers]) => [de.toLowerCase(), vers]));
  const motif = new RegExp(`(?<![\\p{L}\\p{N}])(?:${utiles.map(([de]) => echapper(de)).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  return (t) => (typeof t === 'string' ? t.replace(motif, (m) => {
    const vers = table.get(m.toLowerCase());
    return m.charAt(0) === m.charAt(0).toUpperCase() ? majuscule(vers) : minuscule(vers);
  }) : t);
}
const TEXTES = new Set(['label', 'title', 'subtitle', 'description', 'text', 'subject', 'body', 'message', 'help', 'placeholder', 'note', 'singular', 'plural', 'circuitLabel', 'stepLabel']);

/** Copie d'un document avec les noms de `tables` et les libellés traduits. */
function traduire(noeud, tables, texte, cle = null) {
  if (Array.isArray(noeud)) return noeud.map((x) => traduire(x, tables, texte, cle));
  if (noeud !== null && typeof noeud === 'object') return Object.fromEntries(Object.entries(noeud).map(([k, v]) => [k, traduire(v, tables, texte, k)]));
  if (typeof noeud !== 'string') return noeud;
  if (Object.hasOwn(CLES, cle)) return tables[CLES[cle]]?.get(noeud) ?? noeud;
  return TEXTES.has(cle) ? texte(noeud) : noeud;
}

/** Vrai si une valeur ou une clé du document vaut l'un de ces noms. */
function cite(noeud, noms) {
  if (typeof noeud === 'string') return noms.has(noeud);
  if (noeud === null || typeof noeud !== 'object') return false;
  return Object.entries(noeud).some(([k, v]) => (!Array.isArray(noeud) && noms.has(k)) || cite(v, noms));
}

/**
 * Ce que l'original propose avant toute saisie : { label, objet, singulier, pluriel, autres }. `autres` : les
 * fonctionnalités du module qui servent le même objet (valider, suivre), reprises avec elle. `empeche` dit pourquoi il
 * n'y a rien à dupliquer ici.
 */
export function departDeLaCopie(espace, module, fonctionnalite) {
  const doc = (f) => espace.fichiers.get(`modules/${module}/features/${f}/feature.json`);
  const f = doc(fonctionnalite);
  if (!f) echec(`la fonctionnalité « ${fonctionnalite} » n'existe pas dans le module « ${module} »`);
  const nommer = (x) => ({ nom: x, label: doc(x)?.label ?? x });
  const base = { label: f.label ?? fonctionnalite, objet: null, singulier: null, pluriel: null, autres: [] };
  const p = objetPrincipal(espace, module, fonctionnalite);
  if (!p) return { ...base, empeche: 'Elle ne gère pas un objet à elle : il n\'y a pas de formulaire à refaire.' };
  const memeObjet = fonctionnalitesDe(espace, module).filter((x) => x !== fonctionnalite && doc(x)).map((x) => ({ ...nommer(x), p: objetPrincipal(espace, module, x) })).filter((x) => x.p?.objet === p.objet);
  const principale = p.cycle ? null : memeObjet.find((x) => x.p.cycle);
  if (principale) return { ...base, principale: nommer(principale.nom), empeche: `Le cycle de vie est dans « ${principale.label} » : dupliquez-la, celle-ci sera reprise avec elle.` };
  const label = espace.fichiers.get(`modules/${module}/domain.json`).entities[p.objet].label;
  return { ...base, objet: p.objet, singulier: label?.singular ?? p.objet, pluriel: label?.plural ?? null, autres: memeObjet.map(({ nom, label: l }) => ({ nom, label: l })) };
}

/**
 * Opérations qui dupliquent une fonctionnalité. `copie` : { nom, label, objet, singulier, pluriel }, `avec` :
 * les autres fonctionnalités reprises (toutes celles du même objet par défaut). `sansAttente` : les
 * enregistrements d'essai qui attendent une décision ne vont que dans les scénarios qui s'en servent. Rend { operations,
 * repris: [{ sorte, noms }], remarques: [texte], scenarios: { repris, original → copie } }.
 */
export function dupliquerFonctionnalite(espace, { module, fonctionnalite, copie, avec, sansAttente = false }) {
  const depart = departDeLaCopie(espace, module, fonctionnalite);
  if (depart.empeche) echec(depart.empeche);
  if (!TIRETS.test(copie?.nom ?? '')) echec('le nom technique de la fonctionnalité s\'écrit en minuscules et tirets', 'nom');
  if (!PASCAL.test(copie.objet ?? '')) echec('le nom technique de l\'objet commence par une majuscule, sans espace ni accent', 'objet');
  for (const c of ['label', 'singulier', 'pluriel']) if (typeof copie[c] !== 'string' || !copie[c].trim()) echec('ce champ est obligatoire', c);
  const m = `modules/${module}`;
  const lire = (e, f) => e.fichiers.get(`${m}/${f}`);
  const domaine = lire(espace, 'domain.json');
  if (Object.hasOwn(domaine.entities, copie.objet)) echec(`l'objet « ${copie.objet} » existe déjà`, 'objet');
  if ((lire(espace, 'module.json').features ?? []).includes(copie.nom)) echec(`la fonctionnalité « ${copie.nom} » existe déjà`, 'nom');

  const duModule = (motif) => [...espace.fichiers].filter(([f]) => f.startsWith(`${m}/`) && motif.test(f));
  const autres = depart.autres.map((x) => x.nom).filter((x) => !avec || avec.includes(x));
  const sources = [fonctionnalite, ...autres];
  const desSources = (motif) => sources.flatMap((x) => documentsDe(espace, module, x).filter(([f]) => motif.test(f)));

  // ---- Nouveaux noms
  const entites = avecSesLignes(domaine.entities, depart.objet);
  const nomsPris = new Set([...Object.keys(domaine.entities), copie.objet]);
  const entite = new Map([[depart.objet, copie.objet]]);
  for (const e of entites.slice(1)) entite.set(e, nouveauNom(e, [[depart.objet, copie.objet]], (x) => `${x}${copie.objet}`, nomsPris));
  const versTirets = [[fonctionnalite, copie.nom], [enTirets(depart.objet), enTirets(copie.objet)]];
  const fonctionnalitesPrises = new Set([...fonctionnalitesDe(espace, module), copie.nom]);
  const fonctionnalites = new Map([[fonctionnalite, copie.nom], ...autres.map((x) => [x, nouveauNom(x, versTirets, (y) => `${copie.nom}-${y}`, fonctionnalitesPrises)])]);
  const source = (f) => f.split('/')[3];
  const vers = (f) => fonctionnalites.get(source(f));
  const table = (anciens, pris) => new Map(anciens.map((a) => [a, nouveauNom(a, versTirets, (x) => `${copie.nom}-${x}`, new Set(pris))]));
  const estCopiee = (ref) => typeof ref === 'string' && entite.has(resoudre(ref, module).module === module ? resoudre(ref, module).nom : '');

  // Un écran sur un objet partagé reste commun : le copier donnerait deux écrans pour la même chose.
  const nomsCopies = new Set(entites);
  const estSien = ([, d]) => (d.entity ? estCopiee(d.entity) : cite(d.content, nomsCopies));
  const ecransDesSources = desSources(/\/screens\/[^/]+\.json$/);
  const ecransCopies = ecransDesSources.filter(estSien);
  const ecransPartages = ecransDesSources.filter((x) => !estSien(x)).map(([, d]) => d.title);
  const [cheminDuCycle, cycle] = desSources(/\.json$/).find(([, d]) => d?.type === 'workflow') ?? [];
  const evenementsDuModule = lire(espace, 'events.json')?.events ?? {};
  const emis = new Set((cycle?.transitions ?? []).flatMap((t) => (t.onComplete ?? []).map((a) => (typeof a.emit === 'string' ? a.emit : a.emit?.event))).filter(Boolean));
  const evenements = [...emis].filter((e) => Object.hasOwn(evenementsDuModule, e));
  const abonnements = desSources(/\/subscriptions\.json$/).flatMap(([f, d]) => d.subscriptions.map((s, i) => ({ f, i, s })));
  const estReprise = ({ s }) => evenements.includes(s.event) && !s.reaction?.callService && !s.reaction?.run;
  const modeles = lire(espace, 'notifications.json')?.notifications ?? {};
  const notifications = Object.keys(modeles).filter((n) => cite([cycle, ...abonnements.filter(estReprise).map((x) => x.s)], new Set([n])) && (estCopiee(modeles[n].entity) || evenements.includes(modeles[n].event)));
  const documents = Object.entries(lire(espace, 'documents.json')?.documents ?? {}).filter(([, d]) => estCopiee(d.entity)).map(([n]) => n);

  // Le jeu d'essai de l'objet sert à essayer la copie et à rejouer ses scénarios.
  const enAttente = new Set((cycle?.transitions ?? []).filter((t) => t.approval).flatMap((t) => t.from));
  const attend = (j, ligne) => sansAttente && resoudre(j.entity, module).nom === depart.objet && enAttente.has(ligne[cycle?.stateField]);
  const jeux = [
    ...duModule(/\/data\/[^/]+\.json$/).map(([, d]) => ({ entity: d.entity, rows: d.rows ?? [] })),
    ...(espace.fichiers.get('trial.json')?.data ?? []),
  ].filter((j) => estCopiee(j.entity)).map((j) => ({ entity: j.entity, rows: j.rows.filter((l) => !attend(j, l)), laissees: j.rows.filter((l) => attend(j, l)) }));
  const refs = (noeud) => (noeud && typeof noeud === 'object' ? [...(noeud._ref ? [noeud._ref] : []), ...Object.values(noeud).flatMap(refs)] : []);
  const lignesPrises = new Set(refs([...espace.fichiers.values()]));

  const tables = {
    ecrans: table(ecransCopies.map(([, d]) => d.id), duModule(/\/screens\/[^/]+\.json$/).map(([, d]) => d.id)),
    notifications: table(notifications, Object.keys(modeles)),
    documents: table(documents, Object.keys(lire(espace, 'documents.json')?.documents ?? {})),
    evenements: new Map(),
    lignes: new Map([...new Set(refs(jeux))].map((x) => [x, nouveauNom(x, versTirets, (y) => `${y}-${enTirets(copie.objet)}`, lignesPrises)])),
  };
  const evenementsPris = new Set(Object.keys(evenementsDuModule));
  for (const e of evenements) tables.evenements.set(e, nouveauNom(e, [[depart.objet, copie.objet]], (x) => `${x}${copie.objet}`, evenementsPris));

  // ---- Règles : celles de la fonctionnalité qui portent sur l'objet, ses contrôles d'office, et celles que ses droits citent
  const regles = duModule(REGLES).flatMap(([, d]) => Object.entries(d.rules ?? {}).map(([nom, r]) => ({ nom, r })));
  const surLObjet = regles.filter(({ r }) => estCopiee(r.entity));
  const rolesDoc = lire(espace, 'roles.json')?.roles ?? {};
  const concernes = [
    ...entites.map((e) => domaine.entities[e]), ...ecransCopies.map(([, d]) => d), cycle, ...desSources(/\/scenarios\.json$/).map(([, d]) => d),
    ...Object.values(rolesDoc).flatMap((r) => entites.map((e) => r.entities?.[e])),
  ].filter(Boolean);
  const gardees = new Map(surLObjet.filter(({ r }) => r.usage === 'validation').map((x) => [x.nom, x]));
  for (let avant = -1; avant !== gardees.size;) {
    avant = gardees.size;
    const lieux = [...concernes, ...[...gardees.values()].map((x) => x.r)];
    for (const x of surLObjet) if (!gardees.has(x.nom) && lieux.some((d) => cite(d, new Set([x.nom])))) gardees.set(x.nom, x);
  }
  const reglesPrises = new Set(regles.map((x) => x.nom));
  const regle = new Map([...gardees.keys()].map((r) => [r, nouveauNom(r, [[depart.objet, copie.objet], [minuscule(depart.objet), minuscule(copie.objet)]], (x) => `${x}${copie.objet}`, reglesPrises)]));

  // ---- La copie du projet où l'original porte les nouveaux noms
  const renommages = [
    ...[...entite].map(([ancien, nouveau]) => ({ op: 'renommer', module, genre: 'entite', ancien, nouveau })),
    ...[...regle].map(([ancien, nouveau]) => ({ op: 'renommer', module, genre: 'regle', ancien, nouveau })),
  ];
  const renomme = appliquerOperations(espace, renommages).espace;
  const texte = traducteur([[depart.pluriel, copie.pluriel], [depart.singulier, copie.singulier], [depart.label, copie.label]]);
  const pour = (d) => traduire(d, tables, texte);
  const remarques = [];
  const repris = [];
  const operations = [];
  const nomsDesFonctionnalites = [];
  for (const [ancien, nouveau] of fonctionnalites) {
    const f = espace.fichiers.get(`${m}/features/${ancien}/feature.json`);
    let label = ancien === fonctionnalite ? copie.label.trim() : texte(f.label ?? ancien);
    if (label === f.label) label = `${label} (${minuscule(copie.pluriel.trim())})`;
    nomsDesFonctionnalites.push(label);
    operations.push({ op: 'ajouterFonctionnalite', module, fonctionnalite: nouveau, label, ...(f.description ? { description: texte(f.description) } : {}) });
  }
  repris.push({ sorte: 'fonctionnalités', noms: nomsDesFonctionnalites });

  // Les états du cycle sont une liste de valeurs : la copie a la sienne, sinon ajouter un état ici le ferait là-bas.
  const listeDesEtats = cycle && domaine.entities[resoudre(cycle.entity, module).nom]?.attributes?.[cycle.stateField]?.enum;
  let etats = null;
  if (typeof listeDesEtats === 'string' && Object.hasOwn(domaine.enums ?? {}, listeDesEtats)) {
    etats = nouveauNom(listeDesEtats, [[depart.objet, copie.objet]], (x) => `${x}${copie.objet}`, new Set(Object.keys(domaine.enums)));
    const { label, values } = Array.isArray(domaine.enums[listeDesEtats]) ? { values: domaine.enums[listeDesEtats] } : domaine.enums[listeDesEtats];
    operations.push({ op: 'ajouterEnumeration', module, enumeration: etats, label: label ? `${label} (${minuscule(copie.singulier.trim())})` : copie.singulier.trim(), valeurs: values.map((v) => (typeof v === 'string' ? { code: v, label: v } : structuredClone(v))) });
  }

  // ---- Objets : les lignes d'abord, l'objet qui les contient ensuite
  const inverses = [];
  for (const [ancien, nouveau] of [...entite].reverse()) {
    const d = structuredClone(lire(renomme, 'domain.json').entities[nouveau]);
    if (ancien === depart.objet) d.label = { singular: copie.singulier.trim(), plural: copie.pluriel.trim() };
    if (d.description) d.description = texte(d.description);
    if (etats && ancien === resoudre(cycle.entity, module).nom) d.attributes[cycle.stateField].enum = etats;
    for (const [nom, r] of Object.entries(d.relations ?? {})) {
      // L'inverse d'une relation vers un objet partagé est un membre de cet objet : il reste à l'original.
      if (r.inverse && ![...entite.values()].includes(r.target)) { delete r.inverse; inverses.push(r.label ?? nom); }
    }
    operations.push({ op: 'ajouterEntite', module, entite: nouveau, definition: d });
  }
  repris.push({ sorte: 'objets', noms: [...entite].map(([a, n]) => (a === depart.objet ? copie.singulier.trim() : domaine.entities[a].label?.singular ?? n)) });
  if (inverses.length) remarques.push(`Depuis l'autre objet, on ne verra pas encore la liste des ${minuscule(copie.pluriel.trim())} (${inverses.join(', ')}) : ajoutez-la si elle sert.`);

  // ---- Règles
  const reglesRenommees = {};
  const lieuDeLaRegle = {};
  for (const [x, d] of renomme.fichiers) {
    if (!x.startsWith(`${m}/`) || !REGLES.test(x)) continue;
    Object.assign(reglesRenommees, d.rules);
    for (const nom of Object.keys(d.rules ?? {})) lieuDeLaRegle[nom] = vers(x) ?? copie.nom;
  }
  const aEcrire = entites.flatMap((e) => Object.entries(domaine.entities[e].attributes ?? {}).filter(([, a]) => a.computed?.toImplement).map(([nom, a]) => a.label ?? nom));
  for (const nouveau of regle.values()) {
    const definition = pour(reglesRenommees[nouveau]);
    if (definition.toImplement) aEcrire.push(definition.label ?? nouveau);
    operations.push({ op: 'ajouterRegle', module, fonctionnalite: lieuDeLaRegle[nouveau], regle: nouveau, definition });
  }
  if (regle.size) repris.push({ sorte: 'règles', noms: [...regle.values()].map((r) => texte(reglesRenommees[r].label ?? r)) });
  if (aEcrire.length) remarques.push(`Calculs et règles écrits par un développeur, à écrire aussi pour la copie : ${aEcrire.join(', ')}.`);

  // ---- Ce que le cycle et les abonnements désignent : notifications, événements, documents
  for (const [ancien, nouveau] of tables.notifications) operations.push({ op: 'ajouterNotification', module, notification: nouveau, definition: pour(lire(renomme, 'notifications.json').notifications[ancien]) });
  for (const [ancien, nouveau] of tables.evenements) {
    operations.push({ op: 'ajouter', fichier: `${m}/events.json`, chemin: `/events/${nouveau}`, valeur: pour(lire(renomme, 'events.json').events[ancien]) });
  }
  for (const [ancien, nouveau] of tables.documents) {
    const d = pour(lire(renomme, 'documents.json').documents[ancien]);
    operations.push({ op: 'ajouter', fichier: `${m}/documents.json`, chemin: `/documents/${nouveau}`, valeur: { ...d, template: lire(espace, 'documents.json').documents[ancien].template } });
  }
  if (tables.notifications.size) repris.push({ sorte: 'messages', noms: [...tables.notifications.keys()].map((n) => texte(modeles[n].subject ?? n)) });
  if (tables.documents.size) {
    repris.push({ sorte: 'documents', noms: [...tables.documents.keys()].map((d) => texte(lire(espace, 'documents.json').documents[d].label ?? d)) });
    remarques.push('Le document de la copie est rempli sur le même gabarit : déposez le sien s\'il diffère, puis approuvez son rendu.');
  }

  // ---- Cycle de vie
  if (cycle) {
    const valeur = pour(renomme.fichiers.get(cheminDuCycle));
    operations.push({ op: 'ajouter', fichier: `${m}/features/${vers(cheminDuCycle)}/${cheminDuCycle.split('/').at(-1)}`, chemin: '', valeur });
    repris.push({ sorte: 'cycle de vie', noms: [valeur.label ?? copie.label.trim()] });
  }

  // ---- Écrans
  for (const [x, original] of ecransCopies) {
    const nouveau = tables.ecrans.get(original.id);
    const { $schema, id, title, description, template, entity, content, ...reste } = pour(renomme.fichiers.get(x));
    operations.push({ op: 'ajouterEcran', module, fonctionnalite: vers(x), ecran: nouveau, titre: title, gabarit: template, ...(entity ? { entite: entity } : {}), ...(description ? { description } : {}), contenu: content });
    if (Object.keys(reste).length) operations.push({ op: 'modifierEcran', module, ecran: nouveau, changements: reste });
  }
  if (ecransCopies.length) repris.push({ sorte: 'écrans', noms: ecransCopies.map(([, d]) => texte(d.title)) });
  if (ecransPartages.length) remarques.push(`Écrans d'un autre objet, qui restent communs : ${ecransPartages.join(', ')}.`);

  // ---- Réactions à un événement repris ; une réaction à un événement partagé agirait deux fois
  const nonReprises = [];
  for (const x of abonnements) {
    if (!estReprise(x)) { nonReprises.push(x.s.label ?? x.s.id); continue; }
    const valeur = pour(renomme.fichiers.get(x.f).subscriptions[x.i]);
    operations.push({ op: 'ajouterAbonnement', module, fonctionnalite: vers(x.f), abonnement: nouveauNom(x.s.id, versTirets, (y) => `${copie.nom}-${y}`, new Set([x.s.id])), ...(valeur.label ? { label: valeur.label } : {}), evenement: valeur.event, ...(valeur.when !== undefined ? { quand: valeur.when } : {}), reaction: valeur.reaction });
  }
  if (nonReprises.length) remarques.push(`Réactions à un événement partagé, à un service ou par une action, non reprises : ${nonReprises.join(', ')}.`);
  const ailleurs = duModule(/\/subscriptions\.json$/).filter(([x]) => !fonctionnalites.has(source(x))).flatMap(([, d]) => d.subscriptions).filter((s) => tables.evenements.has(s.event));
  if (ailleurs.length) remarques.push(`Réactions d'une autre fonctionnalité à l'original, qui ne répondront pas à la copie : ${ailleurs.map((s) => s.label ?? s.id).join(', ')}.`);
  const types = desSources(/\/features\/[^/]+\/[^/]+\.json$/).filter(([, d]) => d?.type && d.type !== 'workflow').map(([, d]) => d.label ?? d.type);
  if (types.length) remarques.push(`Traitements et services, non repris : ${types.join(', ')}.`);
  if (desSources(/\/feature\.json$/).some(([, d]) => d.api?.length)) remarques.push('Points d\'accès pour d\'autres outils, non repris.');

  // ---- Droits : les mêmes rôles, sur la copie
  const roles = [];
  for (const [role, r] of Object.entries(lire(renomme, 'roles.json')?.roles ?? {})) {
    const ouvertes = (r.features ?? []).filter((x) => fonctionnalites.has(x));
    for (const x of ouvertes) operations.push({ op: 'accorderFonctionnalite', module, role, fonctionnalite: fonctionnalites.get(x) });
    if (ouvertes.length) roles.push(r.label ?? role);
    for (const e of entite.values()) {
      const d = r.entities?.[e];
      if (d !== undefined) operations.push({ op: 'ajouter', fichier: `${m}/roles.json`, chemin: `/roles/${role}/entities/${e}`, valeur: structuredClone(d) });
    }
    for (const doc of (r.documents ?? []).filter((x) => tables.documents.has(x))) operations.push({ op: 'autoriserDocument', module, role, document: tables.documents.get(doc) });
  }
  if (roles.length) repris.push({ sorte: 'droits', noms: roles });

  // ---- Menu : les mêmes entrées, juste après celles de l'original
  const entrees = new Map();
  const entreesDuModule = duModule(/\/feature\.json$/).flatMap(([, d]) => (d.menu ?? []).map((x) => x.id));
  for (const { x, entree } of desSources(/\/feature\.json$/).flatMap(([y, d]) => (d.menu ?? []).map((e) => ({ x: y, entree: e })))) {
    if (entree.screen && !tables.ecrans.has(entree.screen)) continue;
    const id = nouveauNom(entree.id, versTirets, (x) => `${copie.nom}-${x}`, new Set(entreesDuModule));
    entrees.set(`${module}:${entree.id}`, `${module}:${id}`);
    const label = texte(entree.label);
    operations.push({ op: 'ajouterEntreeMenu', module, fonctionnalite: vers(x), entree: { ...pour(entree), id, label: label === entree.label ? `${label} (${minuscule(copie.label.trim())})` : label } });
  }
  for (const g of espace.fichiers.get('app.json').menu ?? []) {
    if (!g.items?.some((i) => entrees.has(i))) continue;
    const derniere = g.items.reduce((n, i, k) => (entrees.has(i) ? k : n), -1);
    operations.push({ op: 'modifierGroupeMenu', groupe: g.group, changements: { items: [...g.items.slice(0, derniere + 1), ...g.items.filter((i) => entrees.has(i)).map((i) => entrees.get(i)), ...g.items.slice(derniere + 1)] } });
  }

  // ---- Jeu d'essai de l'objet, toujours en données d'essai : ce que l'original livre n'est pas ce que livrera la copie
  const lignes = [];
  for (const [ancien, nouveau] of entite) {
    const rangees = jeux.filter((j) => resoudre(j.entity, module).nom === ancien).flatMap((j) => j.rows);
    if (!rangees.length) continue;
    operations.push({ op: 'ajouter', fichier: `${m}/data/${enTirets(nouveau)}.json`, chemin: '', valeur: { $schema: 'https://fabrique.local/schemas/data/v1.json', entity: nouveau, kind: 'sample', rows: traduire(rangees, { lignes: tables.lignes }, (t) => t) } });
    lignes.push(`${rangees.length} ${rangees.length > 1 ? 'enregistrements' : 'enregistrement'}`);
  }
  if (lignes.length) repris.push({ sorte: 'jeu d\'essai', noms: lignes });

  // ---- Scénarios : jamais ceux que l'assistant ne voit pas
  const scenarios = new Map();
  const idsPris = duModule(/\/scenarios\.json$/).flatMap(([, d]) => (d.scenarios ?? []).map((s) => s.id));
  const nouveaux = new Set([...entite.values(), ...regle.values()]);
  const designations = new Map([...tables.lignes, ...tables.documents, ...[...tables.evenements].flatMap(([a, n]) => [[a, n], [`${module}:${a}`, `${module}:${n}`]]), ...tables.notifications, ...regle]);
  const designer = (noeud, siens, cle = null) => {
    if (Array.isArray(noeud)) return noeud.map((x) => designer(x, siens, cle));
    if (noeud !== null && typeof noeud === 'object') return Object.fromEntries(Object.entries(noeud).map(([k, v]) => [k, designer(v, siens, k)]));
    return typeof noeud === 'string' && !TEXTES.has(cle) && !siens.has(noeud) ? designations.get(noeud) ?? noeud : noeud;
  };
  const laissees = jeux.flatMap((j) => j.laissees);
  let aLEcart = 0;
  for (const [x, d] of desSources(/\/scenarios\.json$/)) {
    d.scenarios.forEach((s, i) => {
      if (s.holdout) { aLEcart += 1; return; }
      const id = nouveauNom(s.id, versTirets, (y) => `${copie.nom}-${y}`, new Set(idsPris));
      const { covers = [], ...reste } = pour(renomme.fichiers.get(x).scenarios[i]);
      const servies = laissees.filter((l) => cite(s.steps, new Set(refs(l))));
      if (servies.length) reste.given = [...(reste.given ?? []), { entity: copie.objet, rows: traduire(servies, { lignes: tables.lignes }, (t) => t) }];
      const siens = new Set([...refs(s.given), ...s.steps.map((e) => e.name)]);
      const couverts = covers.filter((c) => c.split('.').some((y) => nouveaux.has(y)));
      scenarios.set(s.id, id);
      operations.push({ op: 'ajouterScenario', module, fonctionnalite: vers(x), scenario: { ...designer(reste, siens), id, ...(couverts.length ? { covers: couverts } : {}) } });
    });
  }
  if (laissees.length) remarques.push('Les enregistrements d\'essai qui attendent une décision ne sont recopiés que dans les scénarios qui s\'en servent : ailleurs, ils ajouteraient des relances à celles de l\'original.');
  if (aLEcart) remarques.push(`${aLEcart > 1 ? `${aLEcart} scénarios tenus` : 'Un scénario tenu'} à l'écart de l'assistant, non repris.`);
  const reprises = Object.values(lire(espace, 'imports.json')?.imports ?? {}).filter((x) => estCopiee(x.entity)).map((x) => x.label);
  if (reprises.length) remarques.push(`Reprises de données, non reprises : ${reprises.join(', ')}.`);
  return { operations, repris, remarques, scenarios };
}

/** Propriétés d'un écran ou d'un menu qui nomment un écran : `CLES` les traduit toutes (vérifié par un test). */
export const CLES_DES_ECRANS = [...new Set(['screen', 'feature'].flatMap((s) => REFERENCES_NOYAU[s].filter((r) => r.genre === 'ecran').map((r) => r.motif.split('/').at(-1))))];
export const CLES_TRADUITES = Object.keys(CLES);
