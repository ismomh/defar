// Renommage d'un code d'énumération, état d'un cycle de vie compris, dans tout l'espace (docs/conception-mise-a-jour.md,
// M5). Un code est une valeur, pas un nom : rien dans son texte ne dit à quelle liste il appartient (« VALIDEE » existe
// souvent dans plusieurs). Il est donc suivi par le type de ce qui le porte : le membre d'une valeur, la variable à
// laquelle une expression le compare, l'attribut d'état d'un cycle de vie.
//
// Un code comparé à quelque chose dont le type ne se déduit pas n'est jamais réécrit au jugé : le lieu est rendu dans
// `incertains`, et l'opération renommer refuse (code-incertain).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { lire, renommerCle } from './pointeurs.js';
import { contexte, correspondances, descripteursDuFichier, entitesDesEtapes, fichesDeLEtape, outilsDesReferences, resoudre, sorteDeFichier } from './references.js';
import { lireEtape } from './actions.js';

const COMPARAISONS = new Set(['==', '===', '!=', '!==', 'in']);
const LISTES = new Set(['map', 'filter', 'all', 'none', 'some', 'reduce']);
const enListe = (v) => (Array.isArray(v) ? v : [v]);
const estCompose = (v) => v !== null && typeof v === 'object';

/**
 * @param {object} espace modifié en place, sauf s'il y a des incertains
 * @param {{ module: string, enumeration: string, ancien: string, nouveau: string }} cible
 * @returns {{ modifications: { fichier, chemin, avant, apres }[], incertains: { fichier, chemin }[] }}
 */
export function renommerCodeDansEspace(espace, { module, enumeration, ancien, nouveau }) {
  const { domaine, cibleDe, entiteDuComposant } = outilsDesReferences(espace);
  const modifications = [];
  const incertains = [];
  let fichier;
  const noter = (chemin, cle = false) => modifications.push({ fichier, chemin, avant: ancien, apres: nouveau, cle });
  const visee = (e) => Boolean(e) && e.module === module && e.nom === enumeration;

  // ---- Types ----
  const enumDuMembre = (entite, nom) => {
    const a = entite && domaine(entite.module)?.entities?.[entite.nom]?.attributes?.[nom];
    return a?.type === 'enum' && typeof a.enum === 'string' ? resoudre(a.enum, entite.module) : null;
  };
  /** Entité au bout d'un chemin de relations (chemin vide : l'entité de départ). */
  const entiteAuBout = (entite, morceaux) => morceaux.reduce((e, m) => (e ? cibleDe(e, m) : null), entite);
  const enumDuChemin = (entite, chemin) => {
    const morceaux = String(chemin).split('.');
    return enumDuMembre(entiteAuBout(entite, morceaux.slice(0, -1)), morceaux.at(-1));
  };
  const typeExiste = (entite, chemin) => {
    const morceaux = String(chemin).split('.');
    const e = entiteAuBout(entite, morceaux.slice(0, -1));
    const def = e && domaine(e.module)?.entities?.[e.nom];
    return Boolean(def?.attributes?.[morceaux.at(-1)] ?? def?.relations?.[morceaux.at(-1)]);
  };
  const parametre = (ref, moduleFichier) => {
    const { module: m, nom } = resoudre(ref, moduleFichier);
    const def = espace.fichiers.get(`modules/${m}/settings.json`)?.settings?.[nom];
    return def ? { connu: true, enumeration: def.type === 'enum' && def.enum ? resoudre(def.enum, m) : null } : null;
  };

  // ---- Expressions ----
  /**
   * Portée : `lireVariable(nom)` rend { connu, enumeration }, ou null si le type ne se déduit pas ; `liste(nom)` rend la
   * portée des éléments d'une liste (lignes d'une composition).
   */
  const porteeDe = (entite, moduleFichier) => ({
    moduleFichier,
    lireVariable: (nom) => (entite && typeExiste(entite, nom) ? { connu: true, enumeration: enumDuChemin(entite, nom) } : null),
    liste: (nom) => porteeDe(entite ? entiteAuBout(entite, nom.split('.')) : null, moduleFichier),
  });
  const SANS = (moduleFichier) => porteeDe(null, moduleFichier);
  const typeDe = (n, portee) => {
    if (typeof n === 'number' || typeof n === 'boolean' || n === null) return { connu: true, enumeration: null };
    if (!estCompose(n)) return null;
    if (Array.isArray(n)) return n.map((x) => typeDe(x, portee)).find((t) => t?.enumeration) ?? null;
    const [op, args] = Object.entries(n)[0] ?? [];
    if (op === 'var') return portee.lireVariable(String(enListe(args)[0]));
    if (op === 'self') return portee.soi?.lireVariable(String(enListe(args)[0])) ?? null;
    if (op === 'found') return portee.trouvee?.(String(enListe(args)[0])) ?? null;
    if (op === 'setting') return parametre(enListe(args)[0], portee.moduleFichier);
    if (op === 'if' || op === '?:') return enListe(args).filter((_, i, l) => i % 2 === 1 || i === l.length - 1).map((x) => typeDe(x, portee)).find((t) => t?.enumeration) ?? null;
    return null;
  };
  /** `attendu` : type de la valeur que rend ce nœud, ou null s'il est inconnu. */
  const expression = (n, chemin, portee, attendu) => {
    if (n === ancien) {
      if (!attendu) incertains.push({ fichier, chemin });
      else if (visee(attendu.enumeration)) noter(chemin);
      return;
    }
    if (Array.isArray(n)) { n.forEach((x, i) => expression(x, [...chemin, String(i)], portee, attendu)); return; }
    if (!estCompose(n)) return;
    for (const [op, args] of Object.entries(n)) {
      const ici = [...chemin, op];
      const arg = (i) => (Array.isArray(args) ? [...ici, String(i)] : ici);
      const liste = enListe(args);
      if (op === 'var' || op === 'self' || op === 'found' || op === 'setting' || op === 'hasRole') continue;
      if (op === 'measure') {
        // Condition d'une mesure : « var » y lit l'objet mesuré, « self » l'enregistrement où elle est écrite (dans une
        // action, la fiche de départ).
        const mesuree = typeof liste[1] === 'string' ? porteeDe(resoudre(liste[1], portee.moduleFichier), portee.moduleFichier) : SANS(portee.moduleFichier);
        if (liste.length > 2) expression(liste[2], arg(2), { ...mesuree, soi: portee.trouvee ? portee.soi : portee, trouvee: portee.trouvee }, null);
        continue;
      }
      if (op === 'rule') {
        // Paramètres d'une règle : leur type est celui que leur donne la règle appelée, qu'on ne déduit pas.
        if (estCompose(liste[1])) for (const [k, v] of Object.entries(liste[1])) expression(v, [...arg(1), k], portee, null);
      } else if (COMPARAISONS.has(op)) {
        const type = liste.map((x) => typeDe(x, portee)).find((t) => t?.enumeration) ?? liste.map((x) => (estCompose(x) && !Array.isArray(x) ? typeDe(x, portee) : null)).find(Boolean) ?? null;
        liste.forEach((x, i) => expression(x, arg(i), portee, type));
      } else if (LISTES.has(op)) {
        expression(liste[0], arg(0), portee, null);
        const source = estCompose(liste[0]) ? sourceDeListe(liste[0]) : null;
        const lignes = { ...(source ? portee.liste(source) : SANS(portee.moduleFichier)), soi: portee.soi, trouvee: portee.trouvee };
        const interne = op !== 'reduce' ? lignes : { ...lignes, lireVariable: (nom) => (nom.startsWith('current.') ? lignes.lireVariable(nom.slice(8)) : null) };
        if (liste.length > 1) expression(liste[1], arg(1), interne, null);
        if (liste.length > 2) expression(liste[2], arg(2), portee, null);
      } else if (op === 'if' || op === '?:') {
        liste.forEach((x, i) => expression(x, arg(i), portee, i % 2 === 1 || i === liste.length - 1 ? attendu : null));
      } else {
        liste.forEach((x, i) => expression(x, arg(i), portee, null));
      }
    }
  };
  /** Variable d'où vient une liste, à travers les filtres. */
  const sourceDeListe = (n) => {
    const [op, args] = Object.entries(n)[0] ?? [];
    if (op === 'var') return String(enListe(args)[0]);
    return op === 'filter' && estCompose(enListe(args)[0]) ? sourceDeListe(enListe(args)[0]) : null;
  };

  // ---- Valeurs d'un enregistrement (jeu de données, étape de scénario) ----
  const valeurs = (v, entite, chemin) => {
    if (!entite || !estCompose(v) || Array.isArray(v)) return;
    for (const [nom, valeur] of Object.entries(v)) {
      if (valeur === ancien) { if (visee(enumDuChemin(entite, nom))) noter([...chemin, nom]); continue; }
      // Lignes d'une composition, ou valeur calculée d'un jeu d'essai.
      if (!estCompose(valeur) || Object.hasOwn(valeur, 'ref')) continue;
      const lignes = domaine(entite.module)?.entities?.[entite.nom]?.relations?.[nom]?.composition ? cibleDe(entite, nom) : null;
      if (!lignes) continue;
      enListe(valeur).forEach((ligne, i) => valeurs(ligne, lignes, Array.isArray(valeur) ? [...chemin, nom, String(i)] : [...chemin, nom]));
    }
  };

  // ---- Fichiers ----
  const siCode = (v, type, chemin) => { if (v === ancien && visee(type)) noter(chemin); };
  const etats = (v, type, chemin) => (Array.isArray(v) ? v.forEach((x, i) => siCode(x, type, [...chemin, String(i)])) : siCode(v, type, chemin));
  /** Attribut d'état d'une entité : celui du cycle de vie qui la porte. */
  const enumDEtat = (entite) => {
    for (const [f, doc] of espace.fichiers) {
      if (doc?.type !== 'workflow' || typeof doc.entity !== 'string') continue;
      const e = resoudre(doc.entity, sorteDeFichier(f).module);
      if (entite && e.module === entite.module && e.nom === entite.nom) return enumDuMembre(e, doc.stateField);
    }
    return null;
  };
  const niveaux = () => {
    for (const [f, doc] of espace.fichiers) {
      const o = f.endsWith('/module.json') ? doc?.organization : null;
      if (o) return enumDuMembre(resoudre(o.entity, sorteDeFichier(f).module), o.level);
    }
    return null;
  };

  const PAR_SORTE = {
    domain(doc, m) {
      if (m === module) {
        const def = doc.enums?.[enumeration];
        (Array.isArray(def) ? def : def?.values ?? []).forEach((v, i) => {
          if (v === ancien) noter(['enums', enumeration, String(i)]);
          else if (v?.code === ancien) noter(['enums', enumeration, 'values', String(i), 'code']);
        });
      }
      for (const [nom, e] of Object.entries(doc.entities ?? {})) {
        for (const [a, def] of Object.entries(e.attributes ?? {})) {
          if (def.type !== 'enum') continue;
          const type = enumDuMembre({ module: m, nom }, a);
          siCode(def.default, type, ['entities', nom, 'attributes', a, 'default']);
          if (def.default?.expr) expression(def.default.expr, ['entities', nom, 'attributes', a, 'default', 'expr'], porteeDe({ module: m, nom }, m), { connu: true, enumeration: type });
          if (def.computed?.expr) expression(def.computed.expr, ['entities', nom, 'attributes', a, 'computed', 'expr'], porteeDe({ module: m, nom }, m), { connu: true, enumeration: type });
        }
      }
    },
    settings(doc, m) {
      for (const [nom, def] of Object.entries(doc.settings ?? {})) siCode(def.default, parametre(nom, m)?.enumeration, ['settings', nom, 'default']);
    },
    roles(doc) {
      for (const [r, def] of Object.entries(doc.roles ?? {})) siCode(def.scope?.level, niveaux(), ['roles', r, 'scope', 'level']);
    },
    element(doc, m) {
      if (doc.type !== 'workflow' || typeof doc.entity !== 'string') return;
      const entite = resoudre(doc.entity, m);
      const type = enumDuMembre(entite, doc.stateField);
      for (const cle of ['initial', 'final', 'editableStates']) etats(doc[cle], type, [cle]);
      (doc.transitions ?? []).forEach((t, i) => {
        etats(t.from, type, ['transitions', String(i), 'from']);
        etats(t.to, type, ['transitions', String(i), 'to']);
        (t.onComplete ?? []).forEach((a, j) => {
          if (a.set) expression(a.set.value, ['transitions', String(i), 'onComplete', String(j), 'set', 'value'], porteeDe(entite, m), { connu: true, enumeration: enumDuMembre(entite, a.set.field) });
        });
      });
    },
    subscriptions(doc, m) {
      (doc.subscriptions ?? []).forEach((s, i) => {
        // Les variables désignent la charge utile : le type d'un champ est celui du membre d'où l'événement le tire.
        const ev = resoudre(s.event ?? '', m);
        const def = espace.fichiers.get(`modules/${ev.module}/events.json`)?.events?.[ev.nom];
        const source = def?.entity ? resoudre(def.entity, ev.module) : null;
        const portee = { ...SANS(m), lireVariable: (nom) => { const de = def?.payload?.[nom]?.from; return source && de && typeExiste(source, de) ? { connu: true, enumeration: enumDuChemin(source, de) } : null; } };
        const base = ['subscriptions', String(i)];
        expression(s.when, [...base, 'when'], portee, null);
        const creee = s.reaction?.create;
        for (const [champ, v] of Object.entries(creee?.set ?? {})) expression(v, [...base, 'reaction', 'create', 'set', champ], portee, { connu: true, enumeration: enumDuMembre(resoudre(creee.entity, m), champ) });
        // Ce qui part vers un service appartient à un contrat extérieur : un code qui y est écrit en clair reste.
      });
    },
    actions(doc, m) {
      for (const [nom, a] of Object.entries(doc.actions ?? {})) {
        (a.steps ?? []).forEach((etape, i) => {
          const { sorte, corps } = lireEtape(etape);
          const ici = ['actions', nom, 'steps', String(i), sorte];
          const { depart, trouvees, etape: lue } = fichesDeLEtape(doc, { chemin: ici }, m);
          const trouvee = (ref) => {
            const [f, ...reste] = ref.split('.');
            const e = trouvees.get(f);
            return e && reste.length && typeExiste(e, reste.join('.')) ? { connu: true, enumeration: enumDuChemin(e, reste.join('.')) } : null;
          };
          const portee = { ...porteeDe(lue, m), soi: porteeDe(depart, m), trouvee };
          for (const cle of ['where', 'if']) if (corps[cle] !== undefined) expression(corps[cle], [...ici, cle], portee, null);
          for (const [champ, v] of Object.entries(corps.set ?? {})) expression(v, [...ici, 'set', champ], portee, { connu: true, enumeration: lue && enumDuMembre(lue, champ) });
        });
      }
    },
    imports(doc, m) {
      for (const [nom, r] of Object.entries(doc.imports ?? {})) {
        const entite = resoudre(r.entity, m);
        for (const [entete, c] of Object.entries(r.columns ?? {})) for (const [k, v] of Object.entries(c.values ?? {})) siCode(v, enumDuMembre(entite, c.member), ['imports', nom, 'columns', entete, 'values', k]);
        for (const [membre, v] of Object.entries(r.constants ?? {})) siCode(v, enumDuMembre(entite, membre), ['imports', nom, 'constants', membre]);
        for (const [membre, v] of Object.entries(r.states ?? {})) etats(v, enumDuMembre(entite, membre), ['imports', nom, 'states', membre]);
      }
    },
    documents(doc, m) {
      for (const [nom, d] of Object.entries(doc.documents ?? {})) {
        for (const [champ, s] of Object.entries(d.fields ?? {})) {
          if (s.value && s.options && Object.hasOwn(s.options, ancien) && visee(enumDuChemin(resoudre(d.entity, m), s.value))) noter(['documents', nom, 'fields', champ, 'options', ancien], true);
        }
        for (const [prefixe, r] of Object.entries(d.rows ?? {})) {
          for (const [colonne, s] of Object.entries(r.fields ?? {})) {
            if (s.options && Object.hasOwn(s.options, ancien) && visee(enumDuChemin(resoudre(d.entity, m), `${r.relation}.${s.value}`))) noter(['documents', nom, 'rows', prefixe, 'fields', colonne, 'options', ancien], true);
          }
        }
      }
    },
    data(doc, m) { (doc.rows ?? []).forEach((l, i) => valeurs(l, resoudre(doc.entity, m), ['rows', String(i)])); },
    trial(doc) { (doc.data ?? []).forEach((j, i) => (j.rows ?? []).forEach((l, k) => valeurs(l, resoudre(j.entity, null), ['data', String(i), 'rows', String(k)]))); },
    scenarios(doc, m) { (doc.scenarios ?? []).forEach((s, i) => scenario(s, m, ['scenarios', String(i)])); },
  };

  function scenario(s, m, base) {
    const entites = entitesDesEtapes(espace, s, m);
    (s.given ?? []).forEach((jeu, g) => (jeu.rows ?? []).forEach((l, i) => valeurs(l, resoudre(jeu.entity, m), [...base, 'given', String(g), 'rows', String(i)])));
    for (const [p, v] of Object.entries(s.settings ?? {})) siCode(v, parametre(p, m)?.enumeration, [...base, 'settings', p]);
    const ecran = (id) => [...espace.fichiers].find(([f, d]) => sorteDeFichier(f).sorte === 'screen' && sorteDeFichier(f).module === m && d?.id === id)?.[1];
    (s.steps ?? []).forEach((etape, i) => {
      const ici = [...base, 'steps', String(i)];
      if (etape.setting) { siCode(etape.value, parametre(etape.setting, m)?.enumeration, [...ici, 'value']); return; }
      if (etape.aggregate) {
        const doc = etape.aggregate.screen ? ecran(etape.aggregate.screen) : null;
        let nom = etape.aggregate.entity;
        for (const c of doc ? correspondances(doc, '/content/**/id') : []) if (c.valeur === etape.aggregate.component) nom = entiteDuComposant(doc, c, m);
        const e = typeof nom === 'string' ? resoudre(nom, m) : nom ?? null;
        (etape.expect?.rows ?? []).forEach((r, j) => { for (const [col, v] of Object.entries(r ?? {})) siCode(v, e && enumDuChemin(e, col), [...ici, 'expect', 'rows', String(j), col]); });
        return;
      }
      if (etape.emit !== undefined) {
        const ev = resoudre(etape.emit, m);
        const def = espace.fichiers.get(`modules/${ev.module}/events.json`)?.events?.[ev.nom];
        for (const [champ, v] of Object.entries(etape.with ?? {})) if (def?.entity && def.payload?.[champ]?.from) siCode(v, enumDuChemin(resoudre(def.entity, ev.module), def.payload[champ].from), [...ici, 'with', champ]);
        return;
      }
      const e = entites[i];
      valeurs(etape.with, e, [...ici, 'with']);
      valeurs(etape.expect?.values, e, [...ici, 'expect', 'values']);
      const historique = etape.expect?.history;
      const [entrees, chemin] = Array.isArray(historique) ? [historique, [...ici, 'expect', 'history']] : [historique?.last, [...ici, 'expect', 'history', 'last']];
      enListe(entrees ?? []).forEach((h, j) => {
        const place = Array.isArray(entrees) ? [...chemin, String(j)] : chemin;
        for (const cle of ['from', 'to']) siCode(h?.[cle], enumDEtat(e), [...place, cle]);
        valeurs(h?.values, e, [...place, 'values']);
      });
    });
  }

  for (const [f, document] of espace.fichiers) {
    const { sorte, module: m } = sorteDeFichier(f);
    if (!sorte) continue;
    fichier = f;
    PAR_SORTE[sorte]?.(document, m);
    // Expressions déclarées par la table des références, celles des types d'éléments comprises. Une valeur à poser
    // (default, computed, set) a un type attendu : elle est traitée ci-dessus.
    if (sorte === 'subscriptions' || sorte === 'actions') continue;
    for (const d of descripteursDuFichier(espace, sorte, m, document)) {
      if (d.genre !== 'expression' && d.genre !== 'expression-regles') continue;
      if (/\/default\/expr$|\/set\/value$/.test(d.motif)) continue;
      for (const c of correspondances(document, d.motif)) {
        if (d.motif.endsWith('/computed/expr') && lire(document, c.chemin.slice(0, -2))?.type === 'enum') continue;
        const ctx = contexte(d.entite, document, c);
        expression(c.valeur, c.chemin, porteeDe(typeof ctx === 'string' ? resoudre(ctx, m) : null, m), null);
      }
    }
  }

  if (!incertains.length) {
    for (const x of modifications.filter((y) => !y.cle)) {
      const parent = lire(espace.fichiers.get(x.fichier), x.chemin.slice(0, -1));
      parent[Array.isArray(parent) ? Number(x.chemin.at(-1)) : x.chemin.at(-1)] = nouveau;
    }
    for (const x of modifications.filter((y) => y.cle)) renommerCle(lire(espace.fichiers.get(x.fichier), x.chemin.slice(0, -1)), ancien, nouveau);
  }
  return { modifications: modifications.map(({ cle, ...x }) => x), incertains };
}

/**
 * Parties à implémenter du projet qui écrivent ce code entre guillemets. L'espace ne les charge pas et l'outil ne réécrit
 * pas de code : elles sont nommées à la revue, pour être reprises à la main.
 */
export function partiesQuiCitent(dossierProjet, code) {
  const modules = join(dossierProjet, 'modules');
  if (!existsSync(modules)) return [];
  return readdirSync(modules, { recursive: true }).map((f) => String(f).split(sep).join('/'))
    .filter((f) => /(^|\/)implementations\/.+\.(js|java|cs)$/.test(f))
    .filter((f) => new RegExp(`['"\`]${code}['"\`]`).test(readFileSync(join(modules, f), 'utf8')))
    .map((f) => `modules/${f}`).sort();
}
