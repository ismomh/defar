// Fiche d'une reprise de données dans le studio (docs/conception-reprise.md, sections 12 et 13, étape 5 ; maquette
// UX-R2 validée le 17 décembre 2026) : en-tête en une ligne, correspondance en phrases, membres obligatoires non
// couverts, valeurs fixes, états admis, circuits, exemptions et options, rôles qui la lancent.
//
// La fiche elle-même (ficheDeLaReprise) ne lit ni le jeu d'essai, ni les scénarios, ni les fichiers d'essai, comme
// toute fiche du studio (l'assistant la lit par element_lire). Les fichiers d'essai, leur inventaire et le compte
// rendu calculé par la référence sont servis à part, par essaiDeLaReprise, à la seule page du studio : un fichier
// cité par les seuls scénarios tenus à l'écart y est marqué « Tenu à l'écart » (l'analyste le voit, pas l'assistant).
import { libelleParDefaut } from '../resolution.js';
import { resoudre } from '../references.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import {
  FORMATS_DE_DATE, lexiqueDesSources, phraseDeColonne, phraseDeLaSource, phraseDeLExistant, phraseDeLIdentite,
  phraseDesCircuits, phraseDesEtats, phrasesDesExemptions, phraseDeValeurFixe,
} from '../phrases-reprises.js';
import { lireFichier } from '../tableur/index.js';
import { estFichierScenarios, ressourcesMasquees } from '../assistant/scenarios.js';
import { creerMoteur } from '../execution/moteur.js';
import { creerApi } from '../execution/api.js';
import { contexteDExecution } from './apercu.js';

const VERS_UN = new Set(['manyToOne', 'oneToOne']);
/** Valeurs distinctes montrées par colonne dans l'inventaire d'un fichier d'essai (maquette UX-R2). */
export const EXEMPLES_PAR_COLONNE = 20;

/** Entité visée par la reprise : { module, nom, def, locale }. */
function entiteVisee(lc, module, ref) {
  if (typeof ref !== 'string' || !ref) return null;
  const e = resoudre(ref, module);
  const def = lc(`modules/${e.module}/domain.json`)?.entities?.[e.nom];
  return { module: e.module, nom: e.nom, def: def ?? null, locale: e.module === module };
}

/** Valeurs d'une liste (forme courte ou longue) : [{ code, label }]. */
function valeursDe(lc, module, ref) {
  if (typeof ref !== 'string') return [];
  const l = resoudre(ref, module);
  const d = lc(`modules/${l.module}/domain.json`)?.enums?.[l.nom];
  return Array.isArray(d) ? d.map((c) => ({ code: String(c), label: String(c) })) : (d?.values ?? []).map((v) => ({ code: v?.code, label: v?.label ?? v?.code }));
}

/** Cycles de vie (workflows) de l'entité dans son module : [{ fonctionnalite, stateField, attente: Set }]. */
function cyclesDe(lc, espace, ev) {
  const sortie = [];
  for (const [f, doc] of espace.fichiers) {
    const m = new RegExp(`^modules/${ev.module}/features/([^/]+)/[^/]+\\.json$`).exec(f);
    if (!m || doc?.type !== 'workflow' || doc.entity !== ev.nom) continue;
    const attente = new Set((doc.transitions ?? []).filter((t) => t?.approval).map((t) => t.from).flat());
    sortie.push({ fonctionnalite: m[1], stateField: doc.stateField, attente });
  }
  return sortie;
}

/** Membres de l'entité tels que la fiche les propose : [{ nom, label, type, requis, relation?, etat?, valeurs?, … }]. */
function membresDeLaReprise(lc, espace, ev, r) {
  if (!ev?.def) return [];
  const cycles = cyclesDe(lc, espace, ev);
  const champsEtat = new Set(cycles.map((c) => c.stateField));
  const attributs = Object.entries(ev.def.attributes ?? {}).map(([nom, d]) => {
    const valeurs = d?.type === 'enum' ? valeursDe(lc, ev.module, d.enum) : null;
    return {
      nom, label: d?.label ?? libelleParDefaut(nom), type: d?.type ?? null,
      requis: Boolean(d?.required) && d?.default === undefined && d?.computed === undefined && !d?.sequence,
      ...(valeurs?.length ? { valeurs } : {}),
      ...(champsEtat.has(nom) ? { etat: true, attente: [...new Set(cycles.filter((c) => c.stateField === nom).flatMap((c) => [...c.attente]))] } : {}),
      ...(d?.notInPast ? { notInPast: true } : {}),
      ...(d?.computed !== undefined ? { calcule: true } : {}),
      ...(d?.sequence ? { numerote: true } : {}),
    };
  });
  const relations = Object.entries(ev.def.relations ?? {}).map(([nom, d]) => ({
    nom, label: d?.label ?? libelleParDefaut(nom), type: 'relation', relation: d?.kind ?? null,
    requis: Boolean(d?.required) && VERS_UN.has(d?.kind), versUn: VERS_UN.has(d?.kind),
  }));
  const remplis = new Set([...Object.values(r.columns ?? {}).map((c) => c?.member), ...Object.keys(r.constants ?? {})]);
  return [...attributs, ...relations].map((m) => ({ ...m, ...(remplis.has(m.nom) ? { rempli: true } : {}) }));
}

/** Règles validation de l'entité dans son module : [{ nom, label }] (exemptions). */
function reglesDeValidation(espace, ev) {
  const sortie = [];
  for (const [f, doc] of espace.fichiers) {
    if (!new RegExp(`^modules/${ev.module}/features/[^/]+/rules\\.json$`).test(f)) continue;
    for (const [nom, d] of Object.entries(doc?.rules ?? {})) if (d?.usage === 'validation' && d.entity === ev.nom) sortie.push({ nom, label: d.label ?? nom });
  }
  return sortie;
}

/**
 * Reprises du même module dont celle-ci cite l'entité par une relation reprise : l'ordre conseillé (décision 12),
 * calculé comme `after` de GET /api/imports.
 */
function apres(lc, espace, module, nom, r, ev) {
  const imports = espace.fichiers.get(`modules/${module}/imports.json`)?.imports ?? {};
  const cibles = new Set();
  for (const c of Object.values(r.columns ?? {})) {
    const d = ev?.def?.relations?.[c?.member];
    if (typeof d?.target === 'string') { const t = resoudre(d.target, ev.module); cibles.add(`${t.module}:${t.nom}`); }
  }
  return Object.entries(imports).filter(([autre, x]) => autre !== nom && typeof x?.entity === 'string' && cibles.has((() => { const t = resoudre(x.entity, module); return `${t.module}:${t.nom}`; })()))
    .map(([autre, x]) => ({ nom: autre, label: x.label ?? autre }));
}

/** Contenu de la fiche d'une reprise (sans l'entête, que fiches.js pose). */
export function ficheDeLaReprise(espace, module, nom, r) {
  const lc = lecteurAvecCatalogue(espace);
  const ev = entiteVisee(lc, module, r.entity);
  const lexique = lexiqueDesSources(lc, module, r.entity);
  const membres = membresDeLaReprise(lc, espace, ev, r);
  const parNom = new Map(membres.map((m) => [m.nom, m]));
  // Le lexique des sources ne connaît pas les membres d'état : la phrase des états lit les libellés des codes.
  const lex = { ...lexique, membre: (n) => { const m = lexique.membre(n); return m ? { ...m, etat: Boolean(parNom.get(n)?.etat) } : null; } };
  const reglesV = ev?.locale ? reglesDeValidation(espace, ev) : [];
  const libelleRegle = (x) => reglesV.find((y) => y.nom === x)?.label ?? x;
  const colonnes = Object.entries(r.columns ?? {}).map(([entete, c]) => ({
    entete, membre: c?.member ?? null, label: parNom.get(c?.member)?.label ?? c?.member ?? null,
    type: parNom.get(c?.member)?.type ?? null, formats: Object.fromEntries(Object.entries(c ?? {}).filter(([k]) => k !== 'member' && k !== 'values')),
    ...(c?.values ? { valeurs: Object.entries(c.values).map(([texte, code]) => ({ texte, code, label: lexique.valeur(c.member, code) ?? code })) } : {}),
    phrase: phraseDeColonne(lexique, entete, c ?? {}),
  }));
  const constantes = Object.entries(r.constants ?? {}).map(([m, valeur]) => ({ membre: m, label: parNom.get(m)?.label ?? m, valeur, phrase: phraseDeValeurFixe(lexique, m, valeur) }));
  const etats = Object.entries(r.states ?? {}).map(([m, codes]) => ({ membre: m, label: parNom.get(m)?.label ?? m, codes: codes.map((c) => ({ code: c, label: lexique.valeur(m, c) ?? c })), phrase: phraseDesEtats(lex, m, codes) }));
  const rolesDuModule = Object.entries(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {});
  return {
    module,
    description: r.description ?? null,
    entite: ev ? { module: ev.module, nom: ev.nom, label: lexique.entite.singulier, locale: ev.locale } : null,
    source: { ...(r.source ?? {}), phrase: phraseDeLaSource(r.source ?? {}) },
    apres: apres(lc, espace, module, nom, r, ev),
    colonnes,
    nonCouverts: membres.filter((m) => m.requis && !m.rempli),
    constantes,
    etats,
    identite: { match: r.match ?? null, phrase: phraseDeLIdentite(lexique, r.match) },
    existant: { onExisting: r.onExisting ?? 'reject', phrase: phraseDeLExistant(r.onExisting) },
    circuits: r.openCircuits ? { auteur: r.openCircuits.author, label: parNom.get(r.openCircuits.author)?.label ?? r.openCircuits.author, phrase: phraseDesCircuits(lexique, r.openCircuits) } : null,
    exemptions: {
      notInPast: (r.exempt?.notInPast ?? []).map((m) => ({ membre: m, label: parNom.get(m)?.label ?? m })),
      regles: (r.exempt?.rules ?? []).map((x) => ({ nom: x, label: libelleRegle(x) })),
      phrases: phrasesDesExemptions(lexique, r.exempt ?? {}, libelleRegle),
    },
    options: {
      ...(r.correctClosed ? { correctClosed: r.correctClosed.reason } : {}),
      ...(r.unscoped ? { unscoped: true } : {}),
    },
    roles: rolesDuModule.map(([n, d]) => ({ nom: n, label: d?.label ?? n, autorise: (d?.imports ?? []).includes(nom) })),
    // Surfaces de saisie : la déclaration telle qu'écrite, membres de l'entité, règles validation, formats de date.
    definition: r,
    membres,
    reglesValidation: reglesV,
    formatsDeDate: Object.entries(FORMATS_DE_DATE).map(([code, label]) => ({ code, label })),
  };
}

// ---- Fichiers d'essai et compte rendu (page du studio seule) ----------------------------------------------------

/** Scénarios du module qui citent un fichier pour cette reprise : fichier → { ordinaire, tenu }. */
function citations(espace, module, nom) {
  const par = new Map();
  for (const [f, doc] of espace.fichiers) {
    if (!f.startsWith(`modules/${module}/`) || !estFichierScenarios(f)) continue;
    for (const sc of doc?.scenarios ?? []) {
      for (const e of sc?.steps ?? []) {
        if (typeof e?.import !== 'string' || typeof e.file !== 'string') continue;
        const ref = e.import.includes(':') ? e.import : `${module}:${e.import}`;
        if (ref !== `${module}:${nom}`) continue;
        const c = par.get(e.file) ?? { ordinaire: false, tenu: false };
        if (sc.holdout) c.tenu = true; else c.ordinaire = true;
        par.set(e.file, c);
      }
    }
  }
  return par;
}

/** Inventaire d'un fichier d'essai lu selon la source déclarée : { lignes, colonnes: [...] } ou { illisible }. */
function inventaire(octets, source, r, lexique) {
  let lu;
  try {
    lu = lireFichier(octets, source);
  } catch (x) {
    return { illisible: x?.message ?? 'fichier illisible' };
  }
  const liees = r.columns ?? {};
  const colonnes = lu.entetes.map((entete) => {
    const comptes = new Map();
    let vides = 0;
    for (const l of lu.lignes) {
      if (!l.cellules) continue;
      const v = l.cellules[entete];
      if (v === null || v === undefined) { vides += 1; continue; }
      comptes.set(v, (comptes.get(v) ?? 0) + 1);
    }
    const valeurs = [...comptes.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'fr'));
    const c = liees[entete];
    return {
      entete,
      ...(c ? { membre: c.member, label: lexique.membre(c.member)?.label ?? c.member } : { ignoree: true }),
      vides, distinctes: valeurs.length,
      exemples: valeurs.slice(0, EXEMPLES_PAR_COLONNE).map(([v, n]) => ({ valeur: v, n })),
    };
  });
  const manquantes = Object.keys(liees).filter((e) => !lu.entetes.includes(e));
  return { lignes: lu.lignes.length, colonnes, ...(manquantes.length ? { manquantes } : {}) };
}

/** Fichiers d'essai déposés sous modules/<module>/imports/ : [{ nom, chemin, cite, tenu }], cités d'abord. */
export function fichiersDEssai(espace, module, nom) {
  const masquees = ressourcesMasquees(espace);
  const cites = citations(espace, module, nom);
  const prefixe = `modules/${module}/imports/`;
  return [...(espace.ressources ?? new Map()).keys()].filter((c) => c.startsWith(prefixe) && !c.slice(prefixe.length).includes('/'))
    .map((chemin) => {
      const n = chemin.slice(prefixe.length);
      const c = cites.get(n);
      return { nom: n, chemin, cite: Boolean(c), ...(masquees.has(chemin) ? { tenu: true } : {}) };
    })
    .sort((a, b) => Number(b.cite) - Number(a.cite) || a.nom.localeCompare(b.nom, 'fr'));
}

/**
 * GET /api/reprises/essai?module&nom[&fichier] : fichiers d'essai, inventaire du fichier choisi (par défaut le premier
 * cité) et compte rendu du contrôle à blanc par la référence, sur l'état courant de l'espace (brouillon compris).
 */
export async function essaiDeLaReprise(espace, catalogue, { module, nom, fichier = null }) {
  const r = espace.fichiers.get(`modules/${module}/imports.json`)?.imports?.[nom];
  if (!r) return { introuvable: true };
  const fichiers = fichiersDEssai(espace, module, nom);
  const choisi = fichiers.find((f) => f.nom === fichier) ?? fichiers[0] ?? null;
  if (!choisi) return { fichiers };
  const res = espace.ressources.get(choisi.chemin);
  const lexique = lexiqueDesSources(lecteurAvecCatalogue(espace), module, r.entity);
  const inv = inventaire(res.octets, r.source ?? {}, r, lexique);
  const sortie = { fichiers, fichier: choisi.nom, inventaire: inv };
  if (inv.illisible) return sortie;
  sortie.compteRendu = await compteRendu(espace, catalogue, module, nom, choisi, res);
  return sortie;
}

const COMPTES = new WeakMap(); // contexte d'exécution → Map(clé → compte rendu)

/** Compte rendu du contrôle à blanc dans un moteur neuf : { personne, counts, ignoredColumns, lignes } ou { indisponible }. */
async function compteRendu(espace, catalogue, module, nom, choisi, res) {
  let contexte;
  try {
    contexte = await contexteDExecution(espace, catalogue);
  } catch {
    return { indisponible: 'le modèle ne se résout pas' };
  }
  if (!contexte?.valide) return { indisponible: `le projet a ${contexte?.erreurs ?? 'des'} erreur${contexte?.erreurs > 1 ? 's' : ''} : le compte rendu attend un modèle sans erreur` };
  const cle = `${module}:${nom}|${res.empreinte}`;
  if (!COMPTES.has(contexte)) COMPTES.set(contexte, new Map());
  const cache = COMPTES.get(contexte);
  if (cache.has(cle)) return cache.get(cle);
  const valeur = calculer(contexte, module, nom, choisi, res);
  cache.set(cle, valeur);
  return valeur;
}

function calculer(contexte, module, nom, choisi, res) {
  const { modele, essai, ressources, implementations } = contexte;
  const ref = `${module}:${nom}`;
  if (!modele.imports?.[ref]) return { indisponible: 'la reprise n\'est pas encore dans le modèle résolu' };
  // Moteur neuf : le lot contrôlé ne s'écrit pas dans le journal de l'aperçu partagé.
  const moteur = creerMoteur(modele, { implementations, essai, ressources });
  moteur.reinitialiser();
  const personas = Object.keys(essai?.personas ?? {});
  const personne = personas.find((id) => {
    const s = moteur.session(id);
    return (s?.roles ?? []).some((role) => (modele.moduleRoles[role]?.imports ?? []).includes(ref));
  });
  if (!personne) return { indisponible: 'aucune personne du jeu d\'essai n\'a un rôle qui lance cette reprise : autorisez un rôle et rattachez-y une personne' };
  const api = creerApi(moteur);
  const appel = (methode, chemin, corps = null) => api.traiter({ methode, chemin, requete: {}, corps, identifiant: personne });
  const chemin = `/api/imports/${module}/${nom}`;
  const controle = appel('POST', `${chemin}/check`, { name: choisi.nom, contentType: 'text/csv', content: Buffer.from(res.octets).toString('base64') });
  if (controle.status >= 400) return { indisponible: controle.corps?.message ?? `contrôle refusé (${controle.status})` };
  const lignes = [];
  for (let page = 1; page <= 60; page += 1) {
    const r = api.traiter({ methode: 'GET', chemin: `${chemin}/runs/${controle.corps.id}`, requete: { outcome: 'all', page: String(page), size: '200' }, corps: null, identifiant: personne });
    if (r.status >= 400) break;
    lignes.push(...(r.corps.items ?? []));
    if (lignes.length >= (r.corps.total ?? 0)) break;
  }
  const p = essai.personas[personne];
  return {
    personne: { id: personne, label: p?.label ?? p?.name ?? personne },
    counts: controle.corps.counts,
    ignoredColumns: controle.corps.ignoredColumns ?? [],
    colonnes: controle.corps.columns ?? {},
    lignes,
  };
}
