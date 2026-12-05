// Opérations d'édition typées sur un espace de travail (voir docs/edition.md). Les opérations sont des
// objets JSON sérialisables : ce sont elles que produisent les vues du studio, les correctifs rapides
// et l'assistant IA (sous forme d'appels d'outils). Elles ne s'appliquent qu'aux modules locaux.
import { cheminDeProjetValide, clonerEspace, validerEspace } from './espace.js';
import { renommerDansEspace } from './references.js';
import { segments, ajouter, remplacer, supprimer } from './pointeurs.js';
import { comparer } from './comparaison.js';

/** Erreur levée quand une opération ne peut pas s'appliquer ; le message est destiné à l'analyste. */
export class ErreurEdition extends Error {
  constructor(message, { operation, indice } = {}) {
    super(message);
    this.name = 'ErreurEdition';
    this.operation = operation;
    this.indice = indice;
  }
}

const echec = (message) => { throw new ErreurEdition(message); };

function fichierModule(espace, module, nom) {
  const chemin = `modules/${module}/${nom}`;
  if (!espace.fichiers.has(`modules/${module}/module.json`)) echec(`le module « ${module} » n'est pas un module local du projet`);
  return chemin;
}

function domaine(espace, module) {
  const chemin = fichierModule(espace, module, 'domain.json');
  if (!espace.fichiers.has(chemin)) espace.fichiers.set(chemin, { entities: {} });
  return espace.fichiers.get(chemin);
}

function entite(espace, module, nom) {
  const e = domaine(espace, module).entities[nom];
  if (!e) echec(`l'entité « ${nom} » n'existe pas dans le module « ${module} »`);
  return e;
}

const estMembre = (e, nom) => Object.hasOwn(e.attributes ?? {}, nom) || Object.hasOwn(e.relations ?? {}, nom);

/** Fusionne des changements dans un objet : une valeur null retire la propriété. */
function fusionner(objet, changements) {
  for (const [cle, valeur] of Object.entries(changements)) {
    if (valeur === null) delete objet[cle];
    else objet[cle] = valeur;
  }
}

function roles(espace, module) {
  const chemin = fichierModule(espace, module, 'roles.json');
  const doc = espace.fichiers.get(chemin);
  if (!doc) echec(`le module « ${module} » n'a pas de roles.json`);
  return doc;
}

/** Applique une opération en place ; renvoie les détails à garder dans le journal. */
const OPERATIONS = {
  ajouterEntite(espace, { module, entite: nom, definition }) {
    const d = domaine(espace, module);
    if (d.entities[nom]) echec(`l'entité « ${nom} » existe déjà dans le module « ${module} »`);
    d.entities[nom] = structuredClone(definition);
  },
  supprimerEntite(espace, { module, entite: nom }) {
    entite(espace, module, nom);
    delete domaine(espace, module).entities[nom];
  },
  ajouterAttribut(espace, { module, entite: nomEntite, attribut, definition }) {
    const e = entite(espace, module, nomEntite);
    if (estMembre(e, attribut)) echec(`« ${nomEntite} » a déjà un attribut ou une relation « ${attribut} »`);
    (e.attributes ??= {})[attribut] = structuredClone(definition);
  },
  modifierAttribut(espace, { module, entite: nomEntite, attribut, changements }) {
    const e = entite(espace, module, nomEntite);
    if (!e.attributes?.[attribut]) echec(`« ${nomEntite} » n'a pas d'attribut « ${attribut} »`);
    fusionner(e.attributes[attribut], changements);
  },
  supprimerAttribut(espace, { module, entite: nomEntite, attribut }) {
    const e = entite(espace, module, nomEntite);
    if (!e.attributes?.[attribut]) echec(`« ${nomEntite} » n'a pas d'attribut « ${attribut} »`);
    delete e.attributes[attribut];
  },
  ajouterRelation(espace, { module, entite: nomEntite, relation, definition }) {
    const e = entite(espace, module, nomEntite);
    if (estMembre(e, relation)) echec(`« ${nomEntite} » a déjà un attribut ou une relation « ${relation} »`);
    (e.relations ??= {})[relation] = structuredClone(definition);
  },
  supprimerRelation(espace, { module, entite: nomEntite, relation }) {
    const e = entite(espace, module, nomEntite);
    if (!e.relations?.[relation]) echec(`« ${nomEntite} » n'a pas de relation « ${relation} »`);
    delete e.relations[relation];
  },
  ajouterEnumeration(espace, { module, enumeration, label, valeurs }) {
    const d = domaine(espace, module);
    if (d.enums?.[enumeration]) echec(`l'énumération « ${enumeration} » existe déjà dans le module « ${module} »`);
    if (!Array.isArray(valeurs) || !valeurs.length) echec(`l'énumération « ${enumeration} » doit avoir au moins une valeur`);
    const codes = valeurs.map((v) => v.code);
    if (new Set(codes).size !== codes.length) echec(`l'énumération « ${enumeration} » a deux fois la même valeur`);
    (d.enums ??= {})[enumeration] = { ...(label ? { label } : {}), values: valeurs.map((v) => ({ code: v.code, label: v.label ?? v.code })) };
  },
  ajouterValeurEnumeration(espace, { module, enumeration, code, label }) {
    const def = domaine(espace, module).enums?.[enumeration];
    if (!def) echec(`l'énumération « ${enumeration} » n'existe pas dans le module « ${module} »`);
    const codes = Array.isArray(def) ? def : def.values.map((v) => v.code);
    if (codes.includes(code)) echec(`l'énumération « ${enumeration} » a déjà la valeur « ${code} »`);
    if (Array.isArray(def)) def.push(code);
    else def.values.push({ code, label: label ?? code });
  },
  accorderFonctionnalite(espace, { module, role, fonctionnalite }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`);
    const fonctionnalites = espace.fichiers.get(`modules/${module}/module.json`).features ?? [];
    if (!fonctionnalites.includes(fonctionnalite)) echec(`la fonctionnalité « ${fonctionnalite} » n'existe pas dans le module « ${module} »`);
    r.features ??= [];
    if (!r.features.includes(fonctionnalite)) r.features.push(fonctionnalite);
  },
  retirerFonctionnalite(espace, { module, role, fonctionnalite }) {
    const r = roles(espace, module).roles[role];
    if (!r) echec(`le rôle « ${role} » n'existe pas dans le module « ${module} »`);
    if (!(r.features ?? []).includes(fonctionnalite)) echec(`le rôle « ${role} » n'a pas accès à « ${fonctionnalite} »`);
    r.features = r.features.filter((f) => f !== fonctionnalite);
  },
  renommer(espace, cible) {
    const { genre, module, ancien, nouveau } = cible;
    if (ancien === nouveau) echec('le nouveau nom est identique à l\'ancien');
    fichierModule(espace, module, 'module.json');
    if (genre === 'entite') {
      const d = domaine(espace, module);
      if (!d.entities[ancien]) echec(`l'entité « ${ancien} » n'existe pas dans le module « ${module} »`);
      if (d.entities[nouveau]) echec(`l'entité « ${nouveau} » existe déjà dans le module « ${module} »`);
    } else if (genre === 'membre') {
      const e = entite(espace, module, cible.entite);
      if (!estMembre(e, ancien)) echec(`« ${cible.entite} » n'a pas d'attribut ni de relation « ${ancien} »`);
      if (estMembre(e, nouveau)) echec(`« ${cible.entite} » a déjà un attribut ou une relation « ${nouveau} »`);
    } else if (genre === 'role') {
      const r = roles(espace, module).roles;
      if (!r[ancien]) echec(`le rôle « ${ancien} » n'existe pas dans le module « ${module} »`);
      if (r[nouveau]) echec(`le rôle « ${nouveau} » existe déjà dans le module « ${module} »`);
    } else if (genre === 'regle') {
      const noms = [...espace.fichiers].filter(([f]) => f.startsWith(`modules/${module}/features/`) && f.endsWith('/rules.json'))
        .flatMap(([, doc]) => Object.keys(doc.rules ?? {}));
      if (!noms.includes(ancien)) echec(`la règle « ${ancien} » n'existe pas dans le module « ${module} »`);
      if (noms.includes(nouveau)) echec(`la règle « ${nouveau} » existe déjà dans le module « ${module} »`);
    } else {
      echec(`on ne sait pas encore renommer un élément de genre « ${genre} »`);
    }
    return { modifications: renommerDansEspace(espace, cible) };
  },
  // Opérations génériques, pour ce qui n'a pas encore d'opération typée (écrans, workflows…).
  ajouter(espace, { fichier, chemin, valeur }) {
    if (!cheminDeProjetValide(fichier)) echec(`« ${fichier} » n'est pas un fichier de métadonnées du projet (chemin relatif, sans « .. » ni dossier caché, extension .json)`);
    if (!espace.fichiers.has(fichier)) {
      if (chemin !== '') echec(`le fichier « ${fichier} » n'existe pas`);
      espace.fichiers.set(fichier, structuredClone(valeur));
      return;
    }
    ajouter(espace.fichiers.get(fichier), segments(chemin), structuredClone(valeur));
  },
  remplacer(espace, { fichier, chemin, valeur }) {
    if (!espace.fichiers.has(fichier)) echec(`le fichier « ${fichier} » n'existe pas`);
    if (chemin === '') espace.fichiers.set(fichier, structuredClone(valeur));
    else remplacer(espace.fichiers.get(fichier), segments(chemin), structuredClone(valeur));
  },
  supprimer(espace, { fichier, chemin }) {
    if (!espace.fichiers.has(fichier)) echec(`le fichier « ${fichier} » n'existe pas`);
    if (chemin === '') espace.fichiers.delete(fichier);
    else supprimer(espace.fichiers.get(fichier), segments(chemin));
  },
};

/** Noms des opérations disponibles. */
export const NOMS_OPERATIONS = Object.keys(OPERATIONS);

/**
 * Applique des opérations sur une copie de l'espace, dans l'ordre. Tout ou rien : à la première
 * opération impossible, une ErreurEdition est levée (avec l'indice de l'opération) et rien n'est gardé.
 * Renvoie { espace, journal } ; le journal garde chaque opération et, pour un renommage, la liste
 * des modifications faites.
 */
export function appliquerOperations(espace, operations) {
  const copie = clonerEspace(espace);
  const journal = [];
  operations.forEach((operation, indice) => {
    const appliquer = OPERATIONS[operation?.op];
    if (!appliquer) throw new ErreurEdition(`opération inconnue : « ${operation?.op} »`, { operation, indice });
    try {
      journal.push({ operation, ...(appliquer(copie, operation) ?? {}) });
    } catch (e) {
      throw new ErreurEdition(e.message, { operation, indice });
    }
  });
  return { espace: copie, journal };
}

const cleAnomalie = (a) => `${a.gravite}|${a.code}|${a.fichier}|${a.chemin}|${a.message}`;

/**
 * Prépare une proposition : applique les opérations sur une copie, valide avant et après, et calcule
 * les changements (comparaison sémantique, résumés en français) et les anomalies introduites ou corrigées.
 * L'espace d'origine n'est pas modifié ; c'est à l'appelant d'accepter (garder `espace`) ou non.
 */
export async function proposer(espace, operations) {
  const { espace: apres, journal } = appliquerOperations(espace, operations);
  const [avantValidation, apresValidation] = await Promise.all([validerEspace(espace), validerEspace(apres)]);
  const avantCles = new Set(avantValidation.anomalies.map(cleAnomalie));
  const apresCles = new Set(apresValidation.anomalies.map(cleAnomalie));
  return {
    espace: apres,
    journal,
    changements: comparer(espace, apres, { journal }),
    valide: apresValidation.valide,
    anomalies: apresValidation.anomalies,
    introduites: apresValidation.anomalies.filter((a) => !avantCles.has(cleAnomalie(a))),
    corrigees: avantValidation.anomalies.filter((a) => !apresCles.has(cleAnomalie(a))),
  };
}
