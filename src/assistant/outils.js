// Outils de l'assistant de cadrage (docs/assistant.md) : les opérations d'édition (edition.js) exposées
// comme outils typés à un modèle d'IA, quel qu'il soit. L'assistant ne voit et ne produit que des
// opérations ; c'est la plateforme qui applique, valide, compare et résume, de façon déterministe.
//
// Une proposition déclare son périmètre (ce que la demande de l'analyste touche) ; chaque opération
// porte sa justification et dit si elle est faite par hypothèse. La plateforme calcule, opération par
// opération, les changements, et signale ce qui sort du périmètre, ce qui est supposé, ce qui supprime.
import { appliquerOperations, ErreurEdition, NOMS_OPERATIONS, proposer } from '../edition.js';
import { clonerEspace, ecrireEspace, ouvrirEspace, validerEspace } from '../espace.js';
import { comparer } from '../comparaison.js';
import Ajv from 'ajv/dist/2020.js';
import { empreinteEspace, ouvrirRegistre } from './propositions.js';
import { jouerScenariosEspace } from './scenarios.js';
import { avecLieux } from '../anomalies.js';
import { lecteurEspace } from '../lieux.js';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const texte = (description) => ({ type: 'string', description });
const objet = (description) => ({ type: 'object', description });
const COMMUN = {
  pourquoi: texte('Ce qui, dans la demande de l\'analyste, justifie cette opération (une phrase).'),
  hypothese: { type: 'boolean', description: 'Vrai si la demande ne dit pas explicitement de faire cela : l\'opération est une supposition à faire confirmer.' },
};

/** Paramètres propres de chaque opération (docs/edition.md). */
const PARAMETRES = {
  ajouterEntite: { module: texte('Module local'), entite: texte('Nom de l\'entité (PascalCase)'), definition: objet('Définition de l\'entité, forme de domain.json (label, attributes, relations, key…)') },
  supprimerEntite: { module: texte('Module local'), entite: texte('Entité') },
  ajouterAttribut: { module: texte('Module local'), entite: texte('Entité'), attribut: texte('Nom de l\'attribut (camelCase)'), definition: objet('Définition, forme de domain.json (type, label, required…)') },
  modifierAttribut: { module: texte('Module local'), entite: texte('Entité'), attribut: texte('Attribut'), changements: objet('Propriétés à changer ; une valeur null retire la propriété') },
  supprimerAttribut: { module: texte('Module local'), entite: texte('Entité'), attribut: texte('Attribut') },
  ajouterRelation: { module: texte('Module local'), entite: texte('Entité'), relation: texte('Nom de la relation'), definition: objet('Définition, forme de domain.json (kind, target, inverse…)') },
  supprimerRelation: { module: texte('Module local'), entite: texte('Entité'), relation: texte('Relation') },
  ajouterEnumeration: { module: texte('Module local'), enumeration: texte('Nom de l\'énumération (PascalCase)'), label: texte('Libellé'), valeurs: { type: 'array', minItems: 1, items: { type: 'object', properties: { code: texte('Code (MAJUSCULES)'), label: texte('Libellé') }, required: ['code', 'label'] } } },
  ajouterValeurEnumeration: { module: texte('Module local'), enumeration: texte('Énumération'), code: texte('Code (MAJUSCULES)'), label: texte('Libellé') },
  accorderFonctionnalite: { module: texte('Module local'), role: texte('Rôle du module'), fonctionnalite: texte('Fonctionnalité du module') },
  retirerFonctionnalite: { module: texte('Module local'), role: texte('Rôle du module'), fonctionnalite: texte('Fonctionnalité du module') },
  renommer: { module: texte('Module local'), genre: { type: 'string', enum: ['entite', 'membre', 'role', 'regle'] }, ancien: texte('Nom actuel'), nouveau: texte('Nouveau nom'), entite: texte('Entité (pour un membre)') },
  creerApplication: { nom: texte('Nom technique de l\'application (kebab-case)'), label: texte('Libellé'), description: texte('Description'), version: texte('Version (défaut 0.1.0)'), cible: texte('Cible de fabrication (défaut spring-react)'), langue: texte('Langue (défaut fr)'), fuseau: texte('Fuseau horaire IANA (ex. Africa/Dakar)'), devise: texte('Devise (ex. XOF)') },
  ajouterModule: { module: texte('Nom du module local (kebab-case)'), label: texte('Libellé'), description: texte('Description'), version: texte('Version (défaut 0.1.0)') },
  ajouterDependance: { module: texte('Module local'), dependance: texte('Module dont il dépend (local ou du catalogue)'), version: texte('Contrainte de version, obligatoire pour un module du catalogue (ex. ^1.4)'), utilise: { type: 'array', items: { type: 'string' }, description: 'Éléments exportés utilisés (ex. entities.Agent, rules.managerOf, elementTypes.workflow)' } },
  ajouterFonctionnalite: { module: texte('Module local'), fonctionnalite: texte('Nom de la fonctionnalité (kebab-case)'), label: texte('Libellé'), description: texte('Description') },
  ajouterRole: { module: texte('Module local'), role: texte('Nom du rôle du module'), label: texte('Libellé'), description: texte('Description'), fonctionnalites: { type: 'array', items: { type: 'string' }, description: 'Fonctionnalités du module accessibles' }, entites: objet('Droits sur les entités, forme de roles.json (entities)') },
  exporter: { module: texte('Module local'), genre: { type: 'string', enum: ['entite', 'role', 'regle', 'evenement'] }, element: texte('Nom de l\'élément exporté'), acces: { type: 'string', enum: ['read', 'write'], description: 'Pour une entité : accès accordé aux autres modules (défaut read)' } },
  ajouterRoleApplication: { role: texte('Nom du rôle applicatif (kebab-case)'), label: texte('Libellé'), description: texte('Description'), inclut: { type: 'array', minItems: 1, items: { type: 'string' }, description: 'Rôles de module inclus (module:rôle)' } },
  ajouter: { fichier: texte('Fichier du projet (chemin relatif)'), chemin: texte('Pointeur JSON ; « - » = fin d\'une liste ; vide = fichier entier'), valeur: { description: 'Valeur à ajouter' } },
  remplacer: { fichier: texte('Fichier du projet'), chemin: texte('Pointeur JSON'), valeur: { description: 'Nouvelle valeur' } },
  supprimer: { fichier: texte('Fichier du projet'), chemin: texte('Pointeur JSON ; vide = fichier entier') },
};
const OBLIGATOIRES = {
  ajouterEntite: ['module', 'entite', 'definition'], supprimerEntite: ['module', 'entite'],
  ajouterAttribut: ['module', 'entite', 'attribut', 'definition'], modifierAttribut: ['module', 'entite', 'attribut', 'changements'],
  supprimerAttribut: ['module', 'entite', 'attribut'], ajouterRelation: ['module', 'entite', 'relation', 'definition'],
  supprimerRelation: ['module', 'entite', 'relation'], ajouterEnumeration: ['module', 'enumeration', 'valeurs'], ajouterValeurEnumeration: ['module', 'enumeration', 'code'],
  accorderFonctionnalite: ['module', 'role', 'fonctionnalite'], retirerFonctionnalite: ['module', 'role', 'fonctionnalite'],
  renommer: ['module', 'genre', 'ancien', 'nouveau'],
  creerApplication: ['nom', 'label'], ajouterModule: ['module', 'label'], ajouterDependance: ['module', 'dependance'],
  ajouterFonctionnalite: ['module', 'fonctionnalite', 'label'], ajouterRole: ['module', 'role', 'label'], ajouterRoleApplication: ['role', 'label', 'inclut'], exporter: ['module', 'genre', 'element'],
  ajouter: ['fichier', 'chemin', 'valeur'], remplacer: ['fichier', 'chemin', 'valeur'], supprimer: ['fichier', 'chemin'],
};
for (const nom of NOMS_OPERATIONS) if (!PARAMETRES[nom]) throw new Error(`opération sans schéma d'outil : ${nom}`);

/** Schéma JSON d'une opération : c'est ce que l'assistant remplit, jamais du JSON libre. */
export const SCHEMA_OPERATION = {
  oneOf: NOMS_OPERATIONS.map((op) => ({
    type: 'object',
    properties: { op: { const: op }, ...PARAMETRES[op], ...COMMUN },
    required: ['op', ...OBLIGATOIRES[op], 'pourquoi'],
  })),
};

const FICHIERS_APPLICATION = new Set(['app.json', 'trial.json']);

/** Ce que touche une opération : module et, selon le cas, entité, fonctionnalité, rôle ou règle. */
export function cibleDe(op) {
  if (op.fichier) {
    const m = /^modules\/([^/]+)\/(.*)$/.exec(op.fichier);
    if (!m) return { module: null, fichier: op.fichier };
    const [, module, reste] = m;
    const f = /^features\/([^/]+)\//.exec(reste);
    if (f) return { module, fonctionnalite: f[1] };
    const seg = (op.chemin ?? '').split('/').filter(Boolean);
    if (reste === 'domain.json' && seg[0] === 'entities' && seg[1]) return { module, entite: seg[1] };
    if (reste === 'roles.json' && seg[0] === 'roles' && seg[1]) return { module, role: seg[1] };
    if (reste === 'domain.json' && seg[0] === 'enums' && seg[1]) return { module, enumeration: seg[1] };
    return { module, fichier: reste };
  }
  if (op.op === 'creerApplication' || op.op === 'ajouterRoleApplication') return { module: null, fichier: 'app.json' };
  const c = { module: op.module };
  if (op.op === 'ajouterFonctionnalite') return { module: op.module, fonctionnalite: op.fonctionnalite };
  if (op.op === 'exporter') return { module: op.module, ...({ entite: { entite: op.element }, role: { role: op.element }, regle: { regle: op.element } }[op.genre] ?? {}) };
  if (op.op === 'renommer') {
    if (op.genre === 'entite') c.entite = op.ancien;
    else if (op.genre === 'membre') c.entite = op.entite;
    else if (op.genre === 'role') c.role = op.ancien;
    else c.regle = op.ancien;
  } else if (op.entite) c.entite = op.entite;
  if (op.role) c.role = op.role;
  if (op.fonctionnalite) c.fonctionnalite = op.fonctionnalite;
  if (op.enumeration) c.enumeration = op.enumeration;
  return c;
}

/**
 * Une opération est dans le périmètre si un élément déclaré la couvre : même module, et chaque
 * précision déclarée (entité, fonctionnalité, rôle…) égale à ce que l'opération touche. Un périmètre
 * { module } couvre tout le module. Accorder une fonctionnalité à un rôle n'est couvert que si le rôle
 * est déclaré : toucher aux droits est toujours un changement à part.
 */
export function dansPerimetre(op, perimetre) {
  const c = cibleDe(op);
  // Les fichiers de la racine (manifeste app.json, jeu d'essai trial.json) n'appartiennent à aucun module :
  // ils sont couverts par { application: true }.
  if (c.module === null) return FICHIERS_APPLICATION.has(c.fichier) && perimetre.some((p) => p.application === true);
  return perimetre.some((p) => {
    if (p.module !== c.module) return false;
    if (c.role && !p.role) return false;
    // Pour l'analyste, une énumération et une liste de référence sont toutes deux « une liste » :
    // déclarer l'une couvre l'autre du même nom.
    const nomListe = (x) => x.enumeration ?? x.entite;
    if ((p.entite || p.enumeration) && nomListe(p) !== nomListe(c)) return false;
    return ['fonctionnalite', 'role', 'regle'].every((k) => p[k] === undefined || p[k] === c[k]);
  });
}

const SUPPRESSIONS = new Set(['supprimerEntite', 'supprimerAttribut', 'supprimerRelation', 'retirerFonctionnalite', 'supprimer']);

/**
 * Prépare une proposition : opérations appliquées une à une sur une copie, changements calculés pour
 * chacune, signalements, validation de l'ensemble. Rien n'est écrit.
 */
export async function preparerProposition(espace, { demande, perimetre = [], operations }) {
  const lignes = [];
  let courant = espace;
  for (const [indice, operation] of operations.entries()) {
    let suivant;
    let journal;
    try {
      ({ espace: suivant, journal } = appliquerOperations(courant, [operation]));
    } catch (e) {
      if (e instanceof ErreurEdition) throw new ErreurEdition(e.message, { operation, indice });
      throw e;
    }
    const signalements = [];
    if (!dansPerimetre(operation, perimetre)) signalements.push('hors périmètre');
    if (operation.hypothese) signalements.push('ajouté par hypothèse');
    if (SUPPRESSIONS.has(operation.op)) signalements.push('suppression');
    lignes.push({ indice, operation, pourquoi: operation.pourquoi ?? null, changements: comparer(courant, suivant, { journal }), signalements });
    courant = suivant;
  }
  const bilan = await proposer(espace, operations.map(({ pourquoi, hypothese, ...op }) => op));
  return {
    demande: demande ?? null,
    perimetre,
    lignes,
    valide: bilan.valide,
    // Lieu lisible de chaque anomalie : dans le projet après la proposition (introduites) ou avant (corrigées).
    introduites: avecLieux(bilan.introduites, lecteurEspace(bilan.espace)),
    corrigees: avecLieux(bilan.corrigees, lecteurEspace(espace)),
  };
}

/** Résumé du projet pour l'assistant : modules, entités et leurs membres, rôles, fonctionnalités. */
export function resumerProjet(espace) {
  const modules = {};
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/(.*)$/.exec(f);
    if (!m) continue;
    const mod = (modules[m[1]] ??= { entites: {}, roles: {}, fonctionnalites: {}, enumerations: [] });
    if (m[2] === 'domain.json') {
      for (const [n, e] of Object.entries(doc.entities ?? {})) mod.entites[n] = { label: e.label?.singular ?? n, attributs: Object.fromEntries(Object.entries(e.attributes ?? {}).map(([a, d]) => [a, d.type])), relations: Object.fromEntries(Object.entries(e.relations ?? {}).map(([r, d]) => [r, `${d.kind ?? d.type} → ${d.target}`])) };
      mod.enumerations = Object.keys(doc.enums ?? {});
    } else if (m[2] === 'roles.json') {
      for (const [n, r] of Object.entries(doc.roles ?? {})) mod.roles[n] = { label: r.label ?? n, fonctionnalites: r.features ?? [] };
    } else {
      const fct = /^features\/([^/]+)\/(.*)$/.exec(m[2]);
      if (fct) (mod.fonctionnalites[fct[1]] ??= { fichiers: [] }).fichiers.push(fct[2]);
    }
  }
  return { app: espace.fichiers.get('app.json')?.name ?? null, modules };
}

function fichiersJson(dossier, base = dossier) {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((d) => {
    if (d.name.startsWith('.')) return [];
    const chemin = join(dossier, d.name);
    if (d.isDirectory()) return fichiersJson(chemin, base);
    return d.name.endsWith('.json') || d.name.endsWith('.js') ? [relative(base, chemin).split(sep).join('/')] : [];
  });
}

/** Résumé du catalogue pour l'assistant : ce qu'un module local peut réutiliser par une dépendance. */
export function resumerCatalogue(dossier) {
  if (!dossier || !existsSync(dossier)) return { modules: {} };
  const modules = {};
  for (const nom of readdirSync(dossier).sort()) {
    const chemin = join(dossier, nom, 'module.json');
    if (!existsSync(chemin)) continue;
    const m = JSON.parse(readFileSync(chemin, 'utf8'));
    modules[m.name ?? nom] = {
      label: m.label ?? null, version: m.version ?? null, description: m.description ?? null,
      exports: m.exports ?? {}, elementTypes: Object.keys(m.elementTypes ?? {}), extensionPoints: m.extensionPoints ?? {},
      fichiers: fichiersJson(join(dossier, nom)).map((f) => `${nom}/${f}`),
    };
  }
  return { modules };
}

export function lireDansCatalogue(dossier, fichier) {
  if (!dossier) throw new ErreurEdition('aucun catalogue n\'est ouvert (option --catalogue)');
  const ok = typeof fichier === 'string' && /\.(json|js)$/.test(fichier) && fichier.split('/').every((s) => s && !s.startsWith('.'));
  const chemin = ok ? resolve(dossier, fichier) : null;
  if (!chemin || !chemin.startsWith(resolve(dossier) + sep) || !existsSync(chemin)) throw new ErreurEdition(`le fichier « ${fichier} » n'existe pas dans le catalogue`);
  const contenu = readFileSync(chemin, 'utf8');
  return fichier.endsWith('.json') ? JSON.parse(contenu) : contenu;
}

const RACINE_PLATEFORME = fileURLToPath(new URL('../..', import.meta.url));
const DOSSIERS_REFERENCE = ['docs', 'schemas', 'examples/gestion-salles', 'examples/suivi-achats'];

/**
 * Documentation de référence de la plateforme, en lecture seule (spécification, schémas, exemples) :
 * sans fichier, la liste ; sinon le contenu (JSON analysé, texte sinon). Rien hors de ces dossiers.
 */
export function lireReference(fichier) {
  const liste = () => DOSSIERS_REFERENCE.flatMap((d) => {
    const abs = join(RACINE_PLATEFORME, d);
    if (!existsSync(abs)) return [];
    const tous = (rep) => readdirSync(rep, { withFileTypes: true }).flatMap((e) => {
      if (e.name.startsWith('.')) return [];
      const c = join(rep, e.name);
      return e.isDirectory() ? tous(c) : /\.(md|json|js|java)$/.test(e.name) ? [relative(RACINE_PLATEFORME, c).split(sep).join('/')] : [];
    });
    return tous(abs);
  });
  if (fichier === undefined || fichier === null || fichier === '') return liste();
  if (!liste().includes(fichier)) throw new ErreurEdition(`« ${fichier} » n'est pas un fichier de la documentation de référence (appelez reference_lire sans argument pour la liste)`);
  const contenu = readFileSync(join(RACINE_PLATEFORME, fichier), 'utf8');
  return fichier.endsWith('.json') ? JSON.parse(contenu) : contenu;
}

/** Un validateur par opération : un message précis plutôt que les erreurs d'un oneOf. */
let validateurs = null;
function validateurDe(op) {
  validateurs ??= Object.fromEntries(SCHEMA_OPERATION.oneOf.map((s) => [s.properties.op.const, new Ajv({ strict: false, allErrors: true }).compile(s)]));
  return validateurs[op];
}
const messageAjv = (e) => {
  const ou = e.instancePath ? `« ${e.instancePath.slice(1).replaceAll('/', '.')} »` : 'l\'opération';
  if (e.keyword === 'required') return `paramètre manquant : « ${e.params.missingProperty} »`;
  if (e.keyword === 'type') return `${ou} doit être de type ${e.params.type}`;
  if (e.keyword === 'enum') return `${ou} doit valoir ${e.params.allowedValues.join(', ')}`;
  return `${ou} : ${e.message}`;
};

/**
 * Vérifie la forme d'une demande de proposition (celle de l'outil proposer) avant de l'appliquer :
 * opérations conformes à leur schéma, périmètre bien formé. Lève une ErreurEdition sinon.
 */
export function verifierEntree(entree) {
  if (!entree || typeof entree !== 'object') throw new ErreurEdition('proposition illisible : un objet { demande, perimetre, operations } est attendu');
  if (entree.demande !== undefined && entree.demande !== null && typeof entree.demande !== 'string') throw new ErreurEdition('la demande doit être un texte');
  if (entree.perimetre !== undefined && (!Array.isArray(entree.perimetre) || entree.perimetre.some((p) => !p || (typeof p.module !== 'string' && p.application !== true)))) {
    throw new ErreurEdition('le périmètre doit être une liste d\'éléments { module, … } ou { application: true }');
  }
  if (!Array.isArray(entree.operations) || entree.operations.length === 0) throw new ErreurEdition('la proposition doit contenir au moins une opération');
  entree.operations.forEach((operation, indice) => {
    const valider = validateurDe(operation?.op);
    if (!valider) throw new ErreurEdition(`opération inconnue : « ${operation?.op} »`, { operation, indice });
    if (!valider(operation)) {
      const messages = [...new Set(valider.errors.filter((e) => e.instancePath !== '/op').map(messageAjv))];
      throw new ErreurEdition(`opération ${operation.op} mal formée : ${messages.join(' ; ')}`, { operation, indice });
    }
  });
}

/** Abrégé d'une proposition pour une liste : compteurs, sans les lignes. */
function abreger(p) {
  const compter = (s) => p.lignes.filter((l) => l.signalements.includes(s)).length;
  return {
    id: p.id, date: p.date ?? null, statut: p.statut, source: p.source ?? null, demande: p.demande, lignes: p.lignes.length,
    horsPerimetre: compter('hors périmètre'), hypotheses: compter('ajouté par hypothèse'), suppressions: compter('suppression'),
    valide: p.valide, introduites: p.introduites.length, corrigees: p.corrigees.length, decision: p.decision ?? null,
  };
}

/**
 * Session de travail sur un projet : l'espace en mémoire, les propositions en attente, et l'écriture
 * des seuls changements acceptés.
 *
 * Avec `enregistrer`, chaque proposition est enregistrée dans <projet>/.defar/propositions/ (registre
 * partagé entre le serveur MCP de l'assistant et le studio), et la session relit le projet sur le disque
 * avant chaque lecture ou décision : un autre processus a pu l'écrire. Une proposition préparée sur un
 * état du projet qui a changé depuis est périmée et ne peut plus être acceptée.
 */
export function ouvrirSession(dossier, { catalogue, enregistrer = false, source = 'assistant' } = {}) {
  let espace = ouvrirEspace(dossier, { catalogue });
  const registre = enregistrer ? ouvrirRegistre(espace.dossier) : null;
  const enMemoire = new Map();
  let compteur = 0;
  const actualiser = () => {
    if (registre) espace = ouvrirEspace(dossier, { catalogue });
    return espace;
  };
  const trouver = (id) => (registre ? registre.lire(id) : enMemoire.get(id)) ?? null;
  const statutCourant = (p, empreinte) => (p.statut === 'en attente' && p.empreinte !== empreinte ? 'périmée' : p.statut);
  // Les décisions d'une même session passent une à une : deux acceptations simultanées (deux clics dans le
  // studio) partiraient sinon du même état, et la seconde écraserait les écritures de la première.
  let file = Promise.resolve();
  const enFile = (f) => {
    const suite = file.then(f, f);
    file = suite.catch(() => {});
    return suite;
  };
  const marquer = (id, changements) => {
    if (registre) registre.mettreAJour(id, changements);
    else if (enMemoire.has(id)) Object.assign(enMemoire.get(id), changements);
  };
  return {
    get espace() { return espace; },
    /** Relit le projet sur le disque (session avec registre) ; rend l'espace. */
    actualiser,
    resumer: () => resumerProjet(actualiser()),
    lire: (fichier) => {
      actualiser();
      if (!espace.fichiers.has(fichier)) throw new ErreurEdition(`le fichier « ${fichier} » n'existe pas`);
      return espace.fichiers.get(fichier);
    },
    fichiers: () => [...actualiser().fichiers.keys()],
    /** Modules du catalogue : nom, libellé, version, exports, types d'éléments et fichiers. */
    catalogue: () => resumerCatalogue(espace.catalogue),
    /** Contenu d'un fichier JSON du catalogue (chemin relatif au dossier du catalogue). */
    lireCatalogue: (fichier) => lireDansCatalogue(espace.catalogue, fichier),
    valider: () => validerEspace(actualiser()),
    /**
     * Joue les scénarios ordinaires sur le moteur de référence (voir scenarios.js) : tous, ceux d'une
     * fonctionnalité ou un seul ; avec `proposition`, sur le projet tel que cette proposition en attente
     * le laisserait, sans rien écrire.
     */
    async jouerScenarios({ fonctionnalite, scenario, proposition } = {}) {
      actualiser();
      let cible = espace;
      if (proposition) {
        const p = trouver(proposition);
        if (!p) throw new ErreurEdition(`proposition inconnue : ${proposition}`);
        const statut = statutCourant(p, empreinteEspace(espace));
        if (statut !== 'en attente') throw new ErreurEdition(`la proposition ${proposition} est ${statut} : seule une proposition en attente se joue avant acceptation`);
        ({ espace: cible } = appliquerOperations(espace, p.operations.map(({ pourquoi, hypothese, ...op }) => op)));
      }
      return { ...(proposition ? { proposition } : {}), ...(await jouerScenariosEspace(cible, { fonctionnalite, scenario })) };
    },
    async proposer(entree, { source: origine = source } = {}) {
      verifierEntree(entree);
      actualiser();
      const p = await preparerProposition(espace, entree);
      const contenu = { statut: 'en attente', date: new Date().toISOString(), source: origine, ...p, operations: entree.operations, empreinte: empreinteEspace(espace) };
      let id;
      if (registre) id = registre.creer(contenu);
      else {
        compteur += 1;
        id = `p${compteur}`;
        enMemoire.set(id, { id, ...contenu });
      }
      return { id, ...p };
    },
    /** Propositions (abrégées), la plus récente d'abord ; une proposition en attente sur un état passé est « périmée ». */
    propositions() {
      const empreinte = empreinteEspace(actualiser());
      const toutes = registre ? registre.lister() : [...enMemoire.values()].reverse();
      return toutes.map((p) => abreger({ ...p, statut: statutCourant(p, empreinte) }));
    },
    /** Proposition complète. */
    proposition(id) {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      const { empreinte, ...reste } = p;
      return { ...reste, statut: statutCourant(p, empreinteEspace(actualiser())) };
    },
    /** Accepte une proposition, ou certaines de ses lignes (indices), et l'écrit sur le disque. */
    accepter: (id, indices = null) => enFile(async () => {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      if (p.statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est déjà ${p.statut}`);
      if (indices !== null && (!Array.isArray(indices) || indices.some((i) => !Number.isInteger(i) || i < 0 || i >= p.operations.length))) {
        throw new ErreurEdition(`indices invalides : des numéros de ligne entre 0 et ${p.operations.length - 1} sont attendus`);
      }
      if (indices !== null && indices.length === 0) throw new ErreurEdition('aucune ligne choisie : refusez plutôt la proposition');
      actualiser();
      if (p.empreinte !== empreinteEspace(espace)) {
        marquer(id, { statut: 'périmée' });
        throw new ErreurEdition('le projet a changé depuis cette proposition : demandez-en une nouvelle');
      }
      const choisis = p.operations.map((_, i) => i).filter((i) => indices === null || indices.includes(i));
      const gardees = choisis.map((i) => p.operations[i]).map(({ pourquoi, hypothese, ...op }) => op);
      const { espace: nouveau } = appliquerOperations(espace, gardees);
      const { valide, anomalies } = await validerEspace(nouveau);
      espace = nouveau;
      const ecrits = ecrireEspace(clonerEspace(espace));
      const resultat = { acceptees: gardees.length, rejetees: p.operations.length - gardees.length, valide, erreurs: anomalies.filter((a) => a.gravite === 'erreur'), ...ecrits };
      if (registre) marquer(id, { statut: 'acceptée', decision: { date: new Date().toISOString(), indices: choisis, ...resultat } });
      else enMemoire.clear();
      return resultat;
    }),
    /** Refuse une proposition en attente : rien n'est écrit dans le projet. */
    refuser: (id) => enFile(() => {
      const p = trouver(id);
      if (!p) throw new ErreurEdition(`proposition inconnue : ${id}`);
      if (p.statut !== 'en attente') throw new ErreurEdition(`la proposition ${id} est déjà ${p.statut}`);
      marquer(id, { statut: 'refusée', decision: { date: new Date().toISOString() } });
      return { id, statut: 'refusée' };
    }),
  };
}
