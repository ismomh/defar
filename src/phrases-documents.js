// Phrases des sources d'un champ de document (docs/conception-documents.md, section 11) : une seule façon de dire
// ce que montre un champ, partagée par la fiche du studio (src/studio/fiche-document.js) et par les résumés de la
// comparaison (src/comparaison.js), pour que la revue et la fiche parlent le même vocabulaire : libellés de
// l'étape et de son circuit, de la transition, du chemin de valeur, jamais leurs noms techniques.
import { libelleParDefaut } from './resolution.js';
import { resoudre } from './references.js';
import { lecteurAvecCatalogue } from './phrases-cloisonnement.js';

const guillemets = (t) => `« ${t} »`;

/** Ce que montre un champ lié à une étape ou à une transition, en clair. */
const MONTRE_ETAPE = {
  by: (x) => `nom de la personne qui a décidé l'étape ${x}`, at: (x) => `date de la décision à l'étape ${x}`,
  onBehalfOf: (x) => `nom de la personne remplacée à l'étape ${x} (vide si personne ne l'était)`,
  outcome: (x) => `issue de l'étape ${x}`, signature: (x) => `signature (spécimen) de la personne qui a décidé l'étape ${x}`,
};
const MONTRE_TRANSITION = {
  by: (x) => `nom de la personne qui a déclenché la transition ${x}`, at: (x) => `date de la transition ${x}`,
  onBehalfOf: (x) => `nom de la personne remplacée à la transition ${x} (vide si personne ne l'était)`,
  signature: (x) => `signature (spécimen) de la personne qui a déclenché la transition ${x}`,
};

/** Cycles de vie (workflow) dont l'entité est celle du document : [{ fonctionnalite, nom, def }]. */
export function cyclesDeLEntite(espace, module, entite) {
  const sortie = [];
  for (const [f, d] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/([^/]+)\/([^/]+)\.json$/.exec(f);
    if (!m || m[1] !== module || d?.type !== 'workflow' || typeof d.entity !== 'string') continue;
    const e = resoudre(d.entity, module);
    if (e.module === entite.module && e.nom === entite.nom) sortie.push({ fonctionnalite: m[2], nom: m[3], def: d });
  }
  return sortie;
}

/** Libellé d'un chemin de valeur (« demandeur.structure ») : « Demandeur › Structure ». */
function libelleDuChemin(lc, module, entite, chemin) {
  let courant = entite;
  const morceaux = [];
  for (const seg of String(chemin).split('.')) {
    const def = courant ? lc(`modules/${courant.module}/domain.json`)?.entities?.[courant.nom] : null;
    const attr = def?.attributes?.[seg];
    const rel = def?.relations?.[seg];
    if (attr) { morceaux.push(attr.label ?? libelleParDefaut(seg)); courant = null; continue; }
    if (rel) {
      morceaux.push(rel.label ?? libelleParDefaut(seg));
      courant = typeof rel.target === 'string' ? resoudre(rel.target, courant.module) : null;
      continue;
    }
    morceaux.push(seg);
    courant = null;
  }
  return morceaux.join(' › ');
}

/** Étapes nommées des circuits des cycles : Map « circuit.etape » → { circuit, etape, label, circuitLabel }. */
export function etapesNommees(cycles) {
  const etapes = new Map();
  for (const c of cycles) {
    for (const [circuit, a] of Object.entries(c.def.approvals ?? {})) {
      for (const s of a?.steps ?? []) {
        if (typeof s?.name === 'string') etapes.set(`${circuit}.${s.name}`, { circuit, etape: s.name, label: s.label ?? s.name, circuitLabel: a.label ?? circuit, fonctionnalite: c.fonctionnalite, cycle: c.nom });
      }
    }
  }
  return etapes;
}

/** Transitions des cycles : Map id → { id, label, fonctionnalite, cycle, attachTo? (produit le document) }. */
export function transitionsDesCycles(cycles, nomDocument) {
  const ts = new Map();
  for (const c of cycles) {
    for (const t of c.def.transitions ?? []) {
      if (typeof t?.id !== 'string') continue;
      const production = (t.onComplete ?? []).find((a) => a?.produce?.document === nomDocument)?.produce ?? null;
      ts.set(t.id, { id: t.id, label: t.label ?? t.id, fonctionnalite: c.fonctionnalite, cycle: c.nom, ...(production ? { attachTo: production.attachTo } : {}) });
    }
  }
  return ts;
}

/**
 * Phrase d'une source de champ (« Visa du chef : nom de la personne qui a décidé l'étape « Visa du chef de service » »).
 * `ctx` : { lc, module, entite, etapes, transitions }.
 */
export function phraseDeLaSource(source, ctx) {
  if (source?.value !== undefined) {
    return `valeur ${guillemets(libelleDuChemin(ctx.lc, ctx.module, ctx.entite, source.value))}${source.options ? ', mise en forme par sa table de valeurs' : ''}`;
  }
  if (source?.step !== undefined) {
    const e = ctx.etapes.get(source.step);
    const x = `${guillemets(e?.label ?? source.step)}${e ? ` (circuit ${guillemets(e.circuitLabel)})` : ''}`;
    return MONTRE_ETAPE[source.show]?.(x) ?? `${source.show} de l'étape ${x}`;
  }
  if (source?.transition !== undefined) {
    const t = ctx.transitions.get(source.transition);
    const x = guillemets(t?.label ?? source.transition);
    return MONTRE_TRANSITION[source.show]?.(x) ?? `${source.show} de la transition ${x}`;
  }
  if (source?.status) return 'mention « Document définitif » ou « Document non définitif »';
  if (source?.verification) return 'code de vérification du document produit';
  return 'source illisible';
}

/** Entité des lignes d'une composition du document : { module, nom }, ou null. */
export const entiteDeLaListe = (relation, ctx) => contexteDeLaLigne(ctx, relation).entite;

/** Contexte des phrases d'une ligne : l'entité devient celle des lignes de la composition. */
function contexteDeLaLigne(ctx, relation) {
  const r = ctx.entite ? ctx.lc(`modules/${ctx.entite.module}/domain.json`)?.entities?.[ctx.entite.nom]?.relations?.[relation] : null;
  return { ...ctx, entite: typeof r?.target === 'string' ? resoudre(r.target, ctx.entite.module) : null };
}

/** Phrase d'une colonne de lignes répétées : ce que montre le champ de chaque rangée, lu depuis la ligne. */
export const phraseDeLaColonne = (source, rangees, ctx) => phraseDeLaSource(source, contexteDeLaLigne(ctx, rangees.relation));

/** Libellé de la composition montrée par des lignes répétées (rows). */
export const libelleDeLaListe = (rangees, ctx) => libelleDuChemin(ctx.lc, ctx.module, ctx.entite, rangees.relation);

/** Phrase de lignes répétées, avec ses colonnes : « les lignes de « Lignes », de 1 à 10 : designation (valeur « Article ») ». */
export function phraseDesRangees(rangees, ctx) {
  const colonnes = Object.entries(rangees.fields ?? {}).map(([c, s]) => `${c} (${phraseDeLaColonne(s, rangees, ctx)})`);
  return `les lignes de ${guillemets(libelleDeLaListe(rangees, ctx))}, rangées 1 à ${rangees.count} : ${colonnes.join(', ')}`;
}

/** Article de chaque début de phrase, pour l'insérer dans une phrase (« le champ « x » montre la valeur … »). */
const ARTICLES = [['valeur', 'la '], ['nom', 'le '], ['date', 'la '], ['issue', 'l\''], ['signature', 'la '], ['mention', 'la '], ['code', 'le '], ['source', 'une ']];

/** La phrase d'une source précédée de son article : « la valeur « Motif » », « le nom de la personne qui … ». */
export function phraseAvecArticle(source, ctx) {
  const p = phraseDeLaSource(source, ctx);
  const article = ARTICLES.find(([mot]) => p.startsWith(`${mot} `))?.[1] ?? '';
  return `${article}${p}`;
}

/**
 * Contexte des phrases d'un document de l'espace : lecteur (catalogue compris), entité du document, étapes nommées
 * et transitions des cycles de vie de cette entité. `definition` : la définition du document (documents.json).
 */
export function contexteDesSources(espace, module, definition, nomDocument) {
  const lc = lecteurAvecCatalogue(espace);
  const entite = typeof definition?.entity === 'string' ? resoudre(definition.entity, module) : null;
  const cycles = entite ? cyclesDeLEntite(espace, module, entite) : [];
  return { lc, module, entite, cycles, etapes: etapesNommees(cycles), transitions: transitionsDesCycles(cycles, nomDocument) };
}
