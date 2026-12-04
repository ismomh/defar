// Références entre éléments, décrites de façon déclarative, et renommage d'un élément dans tout
// l'espace de travail (voir docs/edition.md).
//
// Une référence est décrite par un motif (pointeur JSON avec jokers) et un genre :
//   motif : segments séparés par « / » ; « * » = un segment quelconque, « ** » = zéro ou plusieurs
//           segments, « {x} » = un segment quelconque, mémorisé sous le nom x ;
//   genre : ce que contient la valeur trouvée (ou la clé, pour les genres « cle-… ») ;
//   entite : pour les membres, chemins et expressions, l'entité de référence :
//           « {x} » (segment mémorisé), « @/pointeur/{x}/… » (valeur ailleurs dans le document)
//           ou « ^cle » (valeur d'une clé sœur du nœud trouvé) ;
//   module : pour les chemins d'éléments, le module visé (« ^module ») ; par défaut celui du fichier.
//
// Genres : entite, cle-entite, membre, cle-membre, chemin (attribut ou chemin à travers des
// relations, ex. salle.nom), expression (JSON Logic : variables et appels de règles),
// expression-regles (appels de règles seulement), role, cle-role, role-qualifie (module:rôle),
// regle, cle-regle, element (ex. entities.Salle.attributes), cle-element.
import * as disque from 'node:fs';
import { join } from 'node:path';
import { lire, renommerCle } from './pointeurs.js';
import { parcourirExpression } from './operateurs.js';

const ref = (motif, genre, options = {}) => ({ motif, genre, ...options });

/** Références des fichiers du noyau, par sorte de fichier. */
export const REFERENCES_NOYAU = {
  app: [
    ref('/roles/*/includes/*', 'role-qualifie'),
  ],
  module: [
    ref('/exports/entities/*', 'cle-entite'),
    ref('/exports/roles/*', 'role'),
    ref('/exports/rules/*', 'regle'),
    ref('/extensionPoints/*', 'cle-element'),
    ref('/dependsOn/*/uses/*', 'element', { module: '^module' }),
  ],
  domain: [
    ref('/entities/*', 'cle-entite'),
    ref('/entities/*/relations/*/target', 'entite'),
    ref('/entities/*/attributes/*/reference', 'entite'),
    ref('/entities/{e}/attributes/*', 'cle-membre', { entite: '{e}' }),
    ref('/entities/{e}/relations/*', 'cle-membre', { entite: '{e}' }),
    ref('/entities/{e}/display', 'membre', { entite: '{e}' }),
    ref('/entities/{e}/constraints/*/field', 'membre', { entite: '{e}' }),
    ref('/entities/{e}/constraints/*/than', 'membre', { entite: '{e}' }),
    ref('/entities/{e}/behaviors/dataScope', 'membre', { entite: '{e}' }),
    ref('/entities/*/relations/*/inverse', 'membre', { entite: '^target' }),
    ref('/entities/{e}/constraints/*/expr', 'expression', { entite: '{e}' }),
    ref('/entities/{e}/constraints/*/when', 'expression', { entite: '{e}' }),
    ref('/entities/{e}/attributes/*/computed/expr', 'expression', { entite: '{e}' }),
  ],
  roles: [
    ref('/roles/*', 'cle-role'),
    ref('/roles/*/entities/*', 'cle-entite'),
    ref('/roles/*/entities/{e}/attributes/*', 'cle-membre', { entite: '{e}' }),
    ref('/roles/*/entities/{e}/filter/expr', 'expression', { entite: '{e}' }),
    ref('/roles/*/entities/{e}/filter/field', 'membre', { entite: '{e}' }),
    ref('/roles/*/entities/*/filter/rule', 'regle'),
  ],
  events: [
    ref('/events/*/entity', 'entite'),
    ref('/events/{v}/payload/*/from', 'chemin', { entite: '@/events/{v}/entity' }),
    ref('/events/{v}/lifecycle/fields/*', 'membre', { entite: '@/events/{v}/entity' }),
  ],
  feature: [
    ref('/api/*/entity', 'entite'),
    ref('/api/{i}/fields/*', 'membre', { entite: '@/api/{i}/entity' }),
  ],
  screen: [
    ref('/entity', 'entite'),
    ref('/content/**/bind', 'chemin', { entite: '@/entity' }),
    ref('/content/**/roles/*', 'role'),
  ],
  rules: [
    ref('/rules/*', 'cle-regle'),
    ref('/rules/*/entity', 'entite'),
    ref('/rules/*/rule', 'regle'),
    ref('/rules/{r}/expr', 'expression', { entite: '@/rules/{r}/entity' }),
    ref('/rules/{r}/with/*', 'expression', { entite: '@/rules/{r}/entity' }),
    ref('/rules/*/with/role', 'role'),
  ],
  subscriptions: [
    ref('/subscriptions/*/reaction/create/entity', 'entite'),
    ref('/subscriptions/{i}/reaction/create/set/*', 'cle-membre', { entite: '@/subscriptions/{i}/reaction/create/entity' }),
    ref('/subscriptions/*/reaction/notify/to/role', 'role'),
    ref('/subscriptions/*/when', 'expression-regles'),
    ref('/subscriptions/*/reaction/notify/to', 'expression-regles'),
    ref('/subscriptions/*/reaction/create/set/*', 'expression-regles'),
  ],
};

/** Sorte d'un fichier d'après son chemin dans le projet, et module auquel il appartient. */
export function sorteDeFichier(chemin) {
  if (chemin === 'app.json') return { sorte: 'app', module: null };
  const m = /^modules\/([^/]+)\/(.+)$/.exec(chemin);
  if (!m) return { sorte: null, module: null };
  const [, module, reste] = m;
  const directs = { 'module.json': 'module', 'domain.json': 'domain', 'roles.json': 'roles', 'events.json': 'events' };
  if (directs[reste]) return { sorte: directs[reste], module };
  const f = /^features\/[^/]+\/(.+)$/.exec(reste);
  if (!f) return { sorte: null, module };
  if (f[1] === 'feature.json') return { sorte: 'feature', module };
  if (f[1] === 'rules.json') return { sorte: 'rules', module };
  if (f[1] === 'subscriptions.json') return { sorte: 'subscriptions', module };
  if (/^screens\/[^/]+\.json$/.test(f[1])) return { sorte: 'screen', module };
  if (/^[^/]+\.json$/.test(f[1])) return { sorte: 'element', module };
  return { sorte: null, module };
}

/** Parcourt les nœuds d'un document qui correspondent à un motif. */
export function correspondances(document, motif) {
  const morceaux = motif.split('/').slice(1);
  const resultats = [];
  const visiter = (noeud, i, chemin, captures) => {
    if (i === morceaux.length) {
      resultats.push({ chemin, valeur: noeud, captures });
      return;
    }
    const m = morceaux[i];
    if (m === '**') {
      visiter(noeud, i + 1, chemin, captures);
      if (noeud !== null && typeof noeud === 'object') {
        for (const [k, v] of Object.entries(noeud)) visiter(v, i, [...chemin, k], captures);
      }
      return;
    }
    if (noeud === null || typeof noeud !== 'object') return;
    if (m === '*' || /^\{\w+\}$/.test(m)) {
      for (const [k, v] of Object.entries(noeud)) {
        visiter(v, i + 1, [...chemin, k], m === '*' ? captures : { ...captures, [m.slice(1, -1)]: k });
      }
    } else if (Object.hasOwn(noeud, m)) {
      visiter(noeud[m], i + 1, [...chemin, m], captures);
    }
  };
  visiter(document, 0, [], {});
  // « ** » peut atteindre le même nœud par plusieurs chemins : on dédoublonne.
  const vus = new Set();
  return resultats.filter((r) => {
    const cle = r.chemin.join('\u0000');
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}

/** Résout une indication de contexte (« {x} », « @/… », « ^cle ») pour une correspondance. */
function contexte(spec, document, correspondance) {
  if (!spec) return undefined;
  if (/^\{\w+\}$/.test(spec)) return correspondance.captures[spec.slice(1, -1)];
  if (spec.startsWith('@')) {
    const pointeur = spec.slice(1).replace(/\{(\w+)\}/g, (_, x) => correspondance.captures[x]);
    return lire(document, pointeur.split('/').slice(1));
  }
  if (spec.startsWith('^')) return lire(document, [...correspondance.chemin.slice(0, -1), spec.slice(1)]);
  return undefined;
}

/**
 * Références des types d'éléments : déclarées par le module fournisseur dans
 * elementTypes.<type>.references (même format que REFERENCES_NOYAU).
 */
export function referencesDuType(espace, moduleDuFichier, type) {
  const descripteur = espace.fichiers.get(`modules/${moduleDuFichier}/module.json`);
  for (const dep of descripteur?.dependsOn ?? []) {
    let fournisseur = espace.fichiers.get(`modules/${dep.module}/module.json`);
    if (!fournisseur && espace.catalogue) {
      const chemin = join(espace.catalogue, dep.module, 'module.json');
      if (disque.existsSync(chemin)) fournisseur = JSON.parse(disque.readFileSync(chemin, 'utf8'));
    }
    const def = fournisseur?.elementTypes?.[type];
    if (def) return def.references ?? [];
  }
  return [];
}

/** Domaine d'un module : depuis l'espace pour un module local, depuis le catalogue sinon. */
function lecteurDeDomaines(espace) {
  const cache = new Map();
  return (module) => {
    if (cache.has(module)) return cache.get(module);
    let domaine = espace.fichiers.get(`modules/${module}/domain.json`);
    if (!domaine && espace.catalogue) {
      const chemin = join(espace.catalogue, module, 'domain.json');
      if (disque.existsSync(chemin)) domaine = JSON.parse(disque.readFileSync(chemin, 'utf8'));
    }
    cache.set(module, domaine ?? null);
    return domaine ?? null;
  };
}

const resoudre = (valeur, moduleParDefaut) => {
  const i = valeur.indexOf(':');
  return i < 0 ? { module: moduleParDefaut, nom: valeur } : { module: valeur.slice(0, i), nom: valeur.slice(i + 1) };
};

/**
 * Renomme un élément d'un module local dans tout l'espace (définition et références).
 * cible = { genre: 'entite' | 'membre' | 'role' | 'regle', module, ancien, nouveau, entite? (pour un membre) }.
 * Modifie l'espace en place et renvoie la liste des modifications [{ fichier, chemin, avant, apres }].
 * Les structures (relations entre entités) sont lues avant toute modification.
 */
export function renommerDansEspace(espace, cible) {
  const domaine = lecteurDeDomaines(espace);
  const estCible = (r) => r.module === cible.module && r.nom === cible.ancien;
  const entiteCible = (r) => cible.genre === 'membre' && r && r.module === cible.module && r.nom === cible.entite;
  const nouvelleRef = (valeur) => (valeur.includes(':') ? `${valeur.slice(0, valeur.indexOf(':'))}:${cible.nouveau}` : cible.nouveau);

  /** Réécrit un chemin « relation.….attribut » partant d'une entité. */
  const reecrireChemin = (chemin, depart) => {
    const morceaux = chemin.split('.');
    let courante = depart;
    let change = false;
    for (let i = 0; i < morceaux.length && courante; i++) {
      const original = morceaux[i];
      if (entiteCible(courante) && original === cible.ancien) { morceaux[i] = cible.nouveau; change = true; }
      const relation = domaine(courante.module)?.entities?.[courante.nom]?.relations?.[original];
      courante = relation ? resoudre(relation.target, courante.module) : null;
    }
    return change ? morceaux.join('.') : null;
  };

  const modifications = []; // { fichier, chemin, avant, apres, cle? }
  const noter = (fichier, chemin, avant, apres, cle = false) => modifications.push({ fichier, chemin, avant, apres, cle });

  for (const [fichier, document] of espace.fichiers) {
    const { sorte, module: moduleFichier } = sorteDeFichier(fichier);
    if (!sorte) continue;
    const descripteurs = sorte === 'element'
      ? (typeof document.type === 'string' ? referencesDuType(espace, moduleFichier, document.type) : [])
      : REFERENCES_NOYAU[sorte];

    for (const d of descripteurs) {
      for (const c of correspondances(document, d.motif)) {
        const ctx = contexte(d.entite, document, c);
        const entite = typeof ctx === 'string' ? resoudre(ctx, moduleFichier) : null;
        const cle = c.chemin.at(-1);
        const v = c.valeur;
        switch (d.genre) {
          case 'entite':
            if (cible.genre === 'entite' && typeof v === 'string' && estCible(resoudre(v, moduleFichier))) noter(fichier, c.chemin, v, nouvelleRef(v));
            break;
          case 'cle-entite':
            if (cible.genre === 'entite' && moduleFichier === cible.module && cle === cible.ancien) noter(fichier, c.chemin, cle, cible.nouveau, true);
            break;
          case 'membre':
            if (entiteCible(entite) && v === cible.ancien) noter(fichier, c.chemin, v, cible.nouveau);
            break;
          case 'cle-membre':
            if (entiteCible(entite) && cle === cible.ancien) noter(fichier, c.chemin, cle, cible.nouveau, true);
            break;
          case 'chemin': {
            if (cible.genre !== 'membre' || !entite) break;
            const liste = Array.isArray(v) ? v : [v];
            liste.forEach((p, i) => {
              const nouveau = typeof p === 'string' ? reecrireChemin(p, entite) : null;
              if (nouveau) noter(fichier, Array.isArray(v) ? [...c.chemin, String(i)] : c.chemin, p, nouveau);
            });
            break;
          }
          case 'expression':
          case 'expression-regles':
            parcourirExpression(v, (type, chemin, details) => {
              if (type === 'variable' && d.genre === 'expression' && cible.genre === 'membre' && entite) {
                const nouveau = reecrireChemin(details.nom, entite);
                if (!nouveau) return;
                const argument = lire(v, chemin);
                if (Array.isArray(argument)) noter(fichier, [...c.chemin, ...chemin.map(String), '0'], argument[0], nouveau);
                else noter(fichier, [...c.chemin, ...chemin.map(String)], argument, nouveau);
              } else if (type === 'regle' && cible.genre === 'regle' && estCible(resoudre(details.ref, moduleFichier))) {
                const appel = lire(v, chemin);
                if (Array.isArray(appel.rule)) noter(fichier, [...c.chemin, ...chemin.map(String), 'rule', '0'], details.ref, nouvelleRef(details.ref));
                else noter(fichier, [...c.chemin, ...chemin.map(String), 'rule'], details.ref, nouvelleRef(details.ref));
              }
            });
            break;
          case 'role':
            if (cible.genre === 'role' && moduleFichier === cible.module && v === cible.ancien) noter(fichier, c.chemin, v, cible.nouveau);
            break;
          case 'cle-role':
            if (cible.genre === 'role' && moduleFichier === cible.module && cle === cible.ancien) noter(fichier, c.chemin, cle, cible.nouveau, true);
            break;
          case 'role-qualifie':
            if (cible.genre === 'role' && v === `${cible.module}:${cible.ancien}`) noter(fichier, c.chemin, v, `${cible.module}:${cible.nouveau}`);
            break;
          case 'regle':
            if (cible.genre === 'regle' && typeof v === 'string' && v !== 'expr' && v !== 'toImplement' && estCible(resoudre(v, moduleFichier))) noter(fichier, c.chemin, v, nouvelleRef(v));
            break;
          case 'cle-regle':
            if (cible.genre === 'regle' && moduleFichier === cible.module && cle === cible.ancien) noter(fichier, c.chemin, cle, cible.nouveau, true);
            break;
          case 'element':
          case 'cle-element': {
            const texte = d.genre === 'element' ? v : cle;
            const moduleVise = d.module ? contexte(d.module, document, c) : moduleFichier;
            if (typeof texte !== 'string' || moduleVise !== cible.module) break;
            const parties = texte.split('.');
            let change = false;
            if (cible.genre === 'entite' && parties[0] === 'entities' && parties[1] === cible.ancien) { parties[1] = cible.nouveau; change = true; }
            if (cible.genre === 'membre' && parties[0] === 'entities' && parties[1] === cible.entite && parties[2] === cible.ancien) { parties[2] = cible.nouveau; change = true; }
            if (cible.genre === 'regle' && parties[0] === 'rules' && parties[1] === cible.ancien) { parties[1] = cible.nouveau; change = true; }
            if (cible.genre === 'role' && parties[0] === 'roles' && parties[1] === cible.ancien) { parties[1] = cible.nouveau; change = true; }
            if (change) noter(fichier, c.chemin, texte, parties.join('.'), d.genre === 'cle-element');
            break;
          }
          default:
            throw new Error(`genre de référence inconnu : ${d.genre}`);
        }
      }
    }
  }

  // Valeurs d'abord (les chemins restent valables), puis les clés, des plus profondes aux moins profondes.
  for (const m of modifications.filter((x) => !x.cle)) {
    const parent = lire(espace.fichiers.get(m.fichier), m.chemin.slice(0, -1));
    const derniere = m.chemin.at(-1);
    parent[Array.isArray(parent) ? Number(derniere) : derniere] = m.apres;
  }
  for (const m of modifications.filter((x) => x.cle).sort((a, b) => b.chemin.length - a.chemin.length)) {
    renommerCle(lire(espace.fichiers.get(m.fichier), m.chemin.slice(0, -1)), m.avant, m.apres);
  }
  return modifications.map(({ fichier, chemin, avant, apres }) => ({ fichier, chemin, avant, apres }));
}
