// Vues métier d'un changement (docs/studio.md, parcours 5, « Présentation ») : en plus des résumés, la
// fiche de chaque entité touchée (attributs et relations marqués ajoutés, retirés ou modifiés) et le
// diagramme d'états de chaque workflow touché, avant et après, au format de wf-flow (wf 0.8.0) :
//   boîtes : « +Nom » nouvel état, « *Nom » état concerné par un changement, « !Nom » état final ;
//   flèches : « ~> » transition ajoutée, « => » transition modifiée (après) ou modifiée/retirée (avant).
// S'y ajoutent les écrans touchés (rendu wf avant et après, composants marqués) et les droits touchés
// (matrice rôles × fonctionnalités, rôles × entité).
// Tout est calculé par la plateforme à partir des deux états du modèle, jamais par l'IA.
import { comparer, TYPES } from '../comparaison.js';
import { lecteurEspace, libelles } from '../lieux.js';
import { rendusEcrans } from './vues-ecrans.js';
import { vuesDroits } from './vues-droits.js';
import { libelleParDefaut } from '../resolution.js';
import { tableDesTypes, typeVuDuModule } from '../operations-types.js';
import { phraseAbonnement, phraseElement } from '../phrases-primitives.js';
import { lireExpression, REPLI_EXPRESSION } from '../maquettes/lecture.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';

const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const CARDINALITES = { manyToOne: 'plusieurs vers une', oneToMany: 'une vers plusieurs', manyToMany: 'plusieurs vers plusieurs', oneToOne: 'une vers une' };

/** Texte d'une boîte ou d'un libellé de wf-flow : flèches, « : », « @ », « | » et marques de tête neutralisés. */
export function texteFlux(v) {
  return String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/>/g, '›').replace(/:/g, '∶').replace(/[@|]/g, (c) => `\\${c}`).replace(/^[*+!\\]+/, '').trim();
}

const domaines = (espace) => [...espace.fichiers].filter(([f]) => /^modules\/[^/]+\/domain\.json$/.test(f)).map(([f, doc]) => [f.split('/')[1], doc]);

/** Changements (résumés de la plateforme) rangés par fichier et pointeur. */
function indexChangements(changements) {
  return (fichier, prefixe, { exact = false } = {}) => changements
    .filter((c) => c.fichier === fichier && (exact ? c.chemin === prefixe : c.chemin === prefixe || c.chemin.startsWith(`${prefixe}/`)))
    .map((c) => c.resume);
}

function marque(avant, apres) {
  if (avant === undefined) return 'ajout';
  if (apres === undefined) return 'suppression';
  return egal(avant, apres) ? null : 'modification';
}

/**
 * Liste qu'un attribut propose : liste de référence (entité « referenceList ») ou liste de valeurs
 * (énumération), avec ses libellés ; null pour un attribut libre.
 */
function listeAttribut(lire, Lx, module, d) {
  if (d?.type === 'reference') return { sorte: 'reference', libelle: Lx.entite(module, d.reference) };
  if (d?.type !== 'enum' || typeof d.enum !== 'string') return null;
  const [m, n] = d.enum.includes(':') ? d.enum.split(':') : [module, d.enum];
  const e = lire(`modules/${m}/domain.json`)?.enums?.[n];
  const valeurs = Array.isArray(e) ? e : (e?.values ?? []).map((v) => v.label ?? v.code);
  return { sorte: 'valeurs', libelle: (Array.isArray(e) ? null : e?.label) ?? n, valeurs: valeurs.map(String) };
}

/**
 * Ce qui valide une entité : ses contraintes (domaine) et les règles nommées d'usage « validation » qui la
 * visent (rules.json des fonctionnalités du module), qui s'appliquent d'office.
 */
export function reglesDeLEntite(espace, module, nom) {
  const def = espace.fichiers.get(`modules/${module}/domain.json`)?.entities?.[nom];
  const contraintes = (Array.isArray(def?.constraints) ? def.constraints : []).map((c) => ({
    sorte: 'contrainte', regle: String(c.rule ?? ''), texte: typeof c.message === 'string' && c.message ? c.message : String(c.rule ?? ''),
  }));
  const regles = [];
  for (const f of espace.fichiers.get(`modules/${module}/module.json`)?.features ?? []) {
    for (const [n, r] of Object.entries(espace.fichiers.get(`modules/${module}/features/${f}/rules.json`)?.rules ?? {})) {
      if (r?.usage !== 'validation' || (r.entity !== nom && r.entity !== `${module}:${nom}`)) continue;
      regles.push({
        sorte: 'regle', nom: n, fonctionnalite: f, texte: r.label ?? n, message: typeof r.message === 'string' ? r.message : null,
        niveau: r.toImplement ? 'à implémenter' : r.rule ? 'prédéfinie' : 'expression',
      });
    }
  }
  return [...contraintes, ...regles];
}

/** Entité visée par une relation, qualifiée par son module : de quoi relier deux objets dans un schéma. */
const cibleDe = (module, cible) => (typeof cible !== 'string' ? null : cible.includes(':') ? cible : `${module}:${cible}`);

function ficheEntite(module, nom, a, b, L, Lavant, resumes, lires = {}, ancien = null) {
  const fichier = `modules/${module}/domain.json`;
  const base = `/entities/${nom}`;
  const def = b ?? a;
  const lignes = (cle, decrire) => {
    const noms = [...Object.keys(b?.[cle] ?? {}), ...Object.keys(a?.[cle] ?? {}).filter((n) => !Object.hasOwn(b?.[cle] ?? {}, n))];
    return noms.map((n) => {
      const x = a?.[cle]?.[n];
      const y = b?.[cle]?.[n];
      const m = b === undefined ? 'suppression' : a === undefined ? 'ajout' : marque(x, y);
      // Une définition illisible (null, dans un projet invalide que le validateur signale) se lit comme vide.
      const d = (y ?? x) && typeof (y ?? x) === 'object' ? (y ?? x) : {};
      return { nom: n, label: d.label ?? libelleParDefaut(n), ...decrire(d, y ? L : Lavant, y ? lires.apres : lires.avant), obligatoire: Boolean(d.required), marque: m, details: m === 'modification' ? resumes(fichier, `${base}/${cle}/${n}`) : [] };
    });
  };
  return {
    module,
    entite: nom,
    label: def.label?.singular ?? nom,
    // Entité renommée (ancien : son nom d'avant) : une seule fiche, marquée « Renommée », ses champs comparés à ceux
    // de l'entité d'avant, plutôt qu'une entité supprimée et une autre ajoutée champ par champ.
    nature: ancien ? 'renommage' : marque(a, b),
    ...(ancien ? { ancien } : {}),
    referenceList: Boolean(def.referenceList),
    affichage: def.display ?? null,
    // Affichage dit par le libellé de l'attribut (« Intitulé »), jamais par sa clé technique.
    affichageLabel: typeof def.display === 'string' ? (def.attributes?.[def.display]?.label ?? def.display) : null,
    attributs: lignes('attributes', (d, Lx, lire) => ({ type: Lx.typeDe(module, d, TYPES), liste: lire ? listeAttribut(lire, Lx, module, d) : null })),
    relations: lignes('relations', (d, Lx) => ({ type: `${CARDINALITES[d.kind] ?? d.kind ?? ''} → ${Lx.entite(module, d.target)}`, genre: d.kind ?? null, cible: cibleDe(module, d.target), cibleLabel: Lx.entite(module, d.target) })),
    // Changements de l'entité elle-même (libellé, affichage, contraintes, comportements…).
    proprietes: a && b ? resumes(fichier, base, { exact: true }) : [],
  };
}

/** Contenu d'une entité où son propre nom est remplacé (relations vers elle-même, références qualifiées). */
const sansSonNom = (def, module, nom) => JSON.stringify(def ?? null).replaceAll(`"${module}:${nom}"`, '"\u0000"').replaceAll(`"${nom}"`, '"\u0000"');

/**
 * Entités renommées entre deux espaces, par module : Map(module → Map(nouveau → ancien)). D'abord les renommages
 * du journal des opérations (`renommages` : opérations `renommer` de genre `entite`), puis, à défaut, une entité
 * retirée et une entité ajoutée du même module dont le contenu est le même, au nom près.
 */
export function entitesRenommees(avant, apres, renommages = []) {
  const parModule = new Map();
  const noter = (module, ancien, nouveau) => {
    if (!parModule.has(module)) parModule.set(module, new Map());
    parModule.get(module).set(nouveau, ancien);
  };
  for (const [module, da] of domaines(avant)) {
    const db = apres.fichiers.get(`modules/${module}/domain.json`);
    const ea = da?.entities ?? {};
    const eb = db?.entities ?? {};
    const retirees = Object.keys(ea).filter((n) => !Object.hasOwn(eb, n));
    const ajoutees = new Set(Object.keys(eb).filter((n) => !Object.hasOwn(ea, n)));
    for (const op of renommages) {
      if (op?.genre !== 'entite' || op.module !== module || !retirees.includes(op.ancien) || !ajoutees.has(op.nouveau)) continue;
      noter(module, op.ancien, op.nouveau);
      ajoutees.delete(op.nouveau);
    }
    for (const ancien of retirees) {
      if ([...(parModule.get(module)?.values() ?? [])].includes(ancien)) continue;
      const contenu = sansSonNom(ea[ancien], module, ancien);
      const egale = [...ajoutees].find((n) => sansSonNom(eb[n], module, n) === contenu);
      if (egale) { noter(module, ancien, egale); ajoutees.delete(egale); }
    }
  }
  return parModule;
}

/**
 * Fiches des entités ajoutées, retirées ou modifiées entre deux espaces. Avec `tout` (vues de l'état seul,
 * avant = après), toutes les entités, avec ce qui les valide (contraintes et règles de validation). `filtre(module,
 * entité)` restreint à certaines entités (fiche d'un élément, docs/conception-studio-echelle.md, section 6).
 */
export function fichesEntites(avant, apres, changements = comparer(avant, apres), { tout = false, filtre = null, renommages = [] } = {}) {
  const resumes = indexChangements(changements);
  const lires = { avant: lecteurEspace(avant), apres: lecteurEspace(apres) };
  // Libellés lus aussi dans le catalogue : une relation vers rh-socle:Agent se dit « → Agent ».
  const L = libelles(lecteurAvecCatalogue(apres));
  const Lavant = libelles(lecteurAvecCatalogue(avant));
  const modules = new Map([...domaines(avant).map(([m, d]) => [m, { avant: d }])]);
  for (const [m, d] of domaines(apres)) modules.set(m, { ...modules.get(m), apres: d });
  const fiches = [];
  const renommees = tout ? new Map() : entitesRenommees(avant, apres, renommages);
  for (const [module, { avant: da, apres: db }] of modules) {
    const ea = da?.entities ?? {};
    const eb = db?.entities ?? {};
    const parNouveau = renommees.get(module) ?? new Map();
    const anciens = new Set(parNouveau.values());
    for (const nom of [...Object.keys(eb), ...Object.keys(ea).filter((n) => !Object.hasOwn(eb, n))]) {
      if (filtre && !filtre(module, nom)) continue;
      if (anciens.has(nom) && !Object.hasOwn(eb, nom)) continue; // dite par la fiche de son nouveau nom
      const ancien = parNouveau.get(nom) ?? null;
      const a = ancien ? ea[ancien] : ea[nom];
      if (!tout && !ancien && egal(ea[nom], eb[nom])) continue;
      const fiche = ficheEntite(module, nom, a, eb[nom], L, Lavant, resumes, lires, ancien);
      if (tout && eb[nom]) fiche.regles = reglesDeLEntite(apres, module, nom);
      fiches.push(fiche);
    }
  }
  return fiches;
}

/** Workflows d'un espace : [fichier, document]. */
const workflows = (espace) => [...espace.fichiers].filter(([f, doc]) => /^modules\/[^/]+\/features\/[^/]+\/[^/]+\.json$/.test(f) && doc?.type === 'workflow');

/** États d'un workflow : codes ordonnés (énumération de l'attribut d'état), libellés. */
function etatsDuWorkflow(espace, fichier, w) {
  const module = fichier.split('/')[1];
  const domaine = espace.fichiers.get(`modules/${module}/domain.json`);
  const attribut = domaine?.entities?.[w.entity]?.attributes?.[w.stateField];
  const enumeration = attribut?.type === 'enum' ? domaine?.enums?.[attribut.enum] : null;
  const valeurs = Array.isArray(enumeration) ? enumeration.map((c) => ({ code: c, label: c })) : (enumeration?.values ?? []);
  const codes = [...new Set([...valeurs.map((v) => v.code), ...(w.transitions ?? []).flatMap((t) => [...[].concat(t.from ?? []), t.to])])].filter(Boolean);
  const labels = new Map(valeurs.map((v) => [v.code, v.label ?? v.code]));
  return { codes, label: (c) => labels.get(c) ?? c };
}

/**
 * Texte wf-flow d'un workflow. `marques` : { etatsNouveaux, etatsEnAvant (Set de codes), transitions
 * (Map id → 'ajout' | 'modification' | 'suppression') }. Les états sont déclarés d'abord, depuis l'état
 * initial, pour fixer l'ordre des boîtes.
 */
function flux(espace, fichier, w, { etatsNouveaux = new Set(), etatsEnAvant = new Set(), transitions = new Map() } = {}) {
  const { codes, label } = etatsDuWorkflow(espace, fichier, w);
  const departs = new Set((w.transitions ?? []).flatMap((t) => [].concat(t.from ?? [])));
  const finals = new Set([...(w.final ?? []), ...codes.filter((c) => !departs.has(c))]);
  const boite = (c) => `${etatsNouveaux.has(c) ? '+' : ''}${etatsEnAvant.has(c) ? '*' : ''}${finals.has(c) ? '!' : ''}${texteFlux(label(c))}`;
  const ordre = [w.initial, ...codes.filter((c) => c !== w.initial)].filter((c) => codes.includes(c));
  const lignes = ordre.map(boite);
  for (const t of w.transitions ?? []) {
    const m = transitions.get(t.id);
    const fleche = m === 'ajout' ? '~>' : m ? '=>' : '>';
    for (const f of [].concat(t.from ?? [])) lignes.push(`${boite(f)} ${fleche} ${boite(t.to)} : ${texteFlux(t.label ?? t.id)}`);
  }
  return lignes.join('\n');
}

/**
 * Garde d'une transition ou condition d'une étape : règle nommée (son libellé), ou expression dite en phrase par
 * lireExpression des maquettes, sur le modèle résolu que garde l'aperçu partagé (docs/conception-studio-echelle.md,
 * section 9). Sans modèle résolu (modèle qui ne se résout pas), la phrase de repli : jamais de JSON à l'écran.
 */
export function texteCondition(L, module, when, { modele = null, entite = null } = {}) {
  if (when === undefined || when === null) return null;
  if (when && typeof when === 'object' && !Array.isArray(when) && typeof when.rule === 'string' && Object.keys(when).length === 1) return `règle « ${L.regle(module, when.rule)} »`;
  return modele ? lireExpression(when, { modele, entite, module, repli: REPLI_EXPRESSION }) : REPLI_EXPRESSION;
}

/** Approbateur d'une étape : rôle, règle, ou expression dite en phrase (même lecture que les gardes). */
function texteApprobateur(L, module, a, { modele = null, entite = null } = {}) {
  if (a && typeof a.role === 'string') return `rôle « ${L.role(module, a.role)} »`;
  if (a && typeof a.rule === 'string') return `règle « ${L.regle(module, a.rule)} »`;
  if (modele && a && typeof a === 'object' && (a.expr !== undefined || a.var !== undefined)) return lireExpression(a.expr ?? a, { modele, entite, module, repli: REPLI_EXPRESSION });
  return REPLI_EXPRESSION;
}

/**
 * Ce que dit une transition, en termes métier : qui la déclenche (rôles, sinon tout rôle qui modifie
 * l'entité ; circuit d'approbation), sa garde, les champs exigés et son circuit d'approbation.
 */
function detailTransition(espace, fichier, w, t, modele = null) {
  const module = fichier.split('/')[1];
  const L = libelles(lecteurEspace(espace));
  // Entité du cycle, qualifiée comme dans le modèle résolu (variables de l'expression).
  const lecture = { modele, entite: typeof w.entity === 'string' ? (w.entity.includes(':') ? w.entity : `${module}:${w.entity}`) : null };
  // Libellé du domaine, sinon celui que l'application affiche (libellé par défaut du nom).
  const membre = (n) => { const l = L.membre(module, w.entity, n); return l === n ? libelleParDefaut(n) : l; };
  const a = typeof t.approval === 'string' ? w.approvals?.[t.approval] : null;
  return {
    qui: Array.isArray(t.roles) && t.roles.length ? t.roles.map((r) => L.role(module, r)) : [],
    garde: texteCondition(L, module, t.when, lecture),
    exigences: (Array.isArray(t.requires) ? t.requires : []).map((n) => String(membre(n))),
    approbation: a ? {
      label: a.label ?? t.approval,
      mode: a.mode === 'parallel' ? 'en parallèle' : 'l\'une après l\'autre',
      etapes: (Array.isArray(a.steps) ? a.steps : []).map((e) => ({ label: e.label ?? null, approbateur: texteApprobateur(L, module, e.approver, lecture), condition: texteCondition(L, module, e.when, lecture) })),
    } : null,
  };
}

/**
 * Diagrammes d'états (avant, après) des workflows touchés, avec la liste des transitions marquées. Avec
 * `tout` (vues de l'état seul), tous les workflows.
 */
export function diagrammesWorkflows(avant, apres, changements = comparer(avant, apres), { tout = false, filtre = null, modeles = {} } = {}) {
  const resumes = indexChangements(changements);
  const wa = new Map(workflows(avant));
  const wb = new Map(workflows(apres));
  const resultats = [];
  for (const fichier of [...new Set([...wa.keys(), ...wb.keys()])]) {
    if (filtre && !filtre(fichier)) continue;
    const a = wa.get(fichier);
    const b = wb.get(fichier);
    const ea = a ? etatsDuWorkflow(avant, fichier, a) : { codes: [] };
    const eb = b ? etatsDuWorkflow(apres, fichier, b) : { codes: [] };
    if (!tout && egal(a, b) && egal(ea.codes, eb.codes)) continue;
    const ta = new Map((a?.transitions ?? []).map((t, i) => [t.id, { t, i }]));
    const tb = new Map((b?.transitions ?? []).map((t, i) => [t.id, { t, i }]));
    const transitions = new Map();
    const liste = [];
    for (const [id, { t, i }] of tb) {
      const m = !a ? 'ajout' : marque(ta.get(id)?.t, t);
      if (m) transitions.set(id, m);
      liste.push({ id, label: t.label ?? id, de: [].concat(t.from ?? []), vers: t.to, deLibelles: [].concat(t.from ?? []).map(eb.label), versLibelle: eb.label(t.to), marque: m, details: m === 'modification' ? resumes(fichier, `/transitions/${i}`) : [], ...(m === 'modification' ? { ancien: { de: [].concat(ta.get(id).t.from ?? []), vers: ta.get(id).t.to } } : {}), ...detailTransition(apres, fichier, b, t, modeles.apres) });
    }
    for (const [id, { t }] of ta) {
      if (tb.has(id)) continue;
      transitions.set(id, 'suppression');
      liste.push({ id, label: t.label ?? id, de: [].concat(t.from ?? []), vers: t.to, deLibelles: [].concat(t.from ?? []).map(ea.label), versLibelle: ea.label(t.to), marque: 'suppression', details: [], ...detailTransition(avant, fichier, a, t, modeles.avant) });
    }
    const nouveaux = new Set(eb.codes.filter((c) => !ea.codes.includes(c)));
    const retires = new Set(ea.codes.filter((c) => !eb.codes.includes(c)));
    const touches = (ts, garder) => new Set([...ts].filter(([, x]) => garder(x)).flatMap(([id]) => {
      const t = (tb.get(id) ?? ta.get(id)).t;
      return [...[].concat(t.from ?? []), t.to];
    }));
    const enAvantApres = new Set([...touches(transitions, (m) => m !== 'suppression')].filter((c) => !nouveaux.has(c)));
    const enAvantAvant = new Set([...touches(transitions, (m) => m !== 'ajout'), ...retires]);
    resultats.push({
      fichier,
      module: fichier.split('/')[1],
      fonctionnalite: fichier.split('/')[3],
      label: (b ?? a).label ?? fichier.split('/').at(-1),
      entite: (b ?? a).entity ?? null,
      schema: etatsMarques(a, b, ea, eb),
      etats: (b ? eb : ea).codes.map((c) => ({ code: c, label: (b ? eb : ea).label(c), initial: c === (b ?? a).initial })),
      nature: marque(a, b),
      avant: a ? flux(avant, fichier, a, { etatsEnAvant: enAvantAvant, transitions: new Map([...transitions].filter(([, m]) => m !== 'ajout')) }) : null,
      apres: b ? flux(apres, fichier, b, { etatsNouveaux: a ? nouveaux : new Set(eb.codes), etatsEnAvant: enAvantApres, transitions: new Map([...transitions].filter(([, m]) => m !== 'suppression')) }) : null,
      transitions: liste,
      etatsAjoutes: [...nouveaux].map((c) => eb.label(c)),
      etatsRetires: [...retires].map((c) => ea.label(c)),
      autres: resumes(fichier, '', { exact: true }).concat(changements.filter((c) => c.fichier === fichier && c.chemin.startsWith('/approvals')).map((c) => c.resume)),
    });
  }
  return resultats;
}

/**
 * États d'un cycle de vie dans ses deux versions, en une seule liste : de quoi dessiner un schéma où l'ajout, la
 * modification et le retrait sont marqués. `depart` et `final` disent la version d'après, ou celle d'avant pour un
 * état retiré.
 */
function etatsMarques(a, b, ea, eb) {
  const lire = (w, e, code) => {
    if (!w || !e.codes.includes(code)) return undefined;
    const departs = (w.transitions ?? []).flatMap((t) => [].concat(t.from ?? []));
    return { label: e.label(code), depart: code === w.initial, final: (w.final ?? []).includes(code) || !departs.includes(code) };
  };
  return [...new Set([...eb.codes, ...ea.codes])].map((code) => {
    const avant = lire(a, ea, code);
    const apres = lire(b, eb, code);
    // Un état qui n'est plus final parce qu'une transition en part n'est pas modifié : c'est la transition qui l'est.
    const m = avant && apres ? (avant.label === apres.label && avant.depart === apres.depart ? null : 'modification') : marque(avant, apres);
    return { code, ...(apres ?? avant), marque: m };
  });
}

/** Éléments typés des fonctionnalités, autres que les workflows (job, service…) : [fichier, document]. */
function elementsTypes(espace) {
  return [...espace.fichiers].filter(([f, d]) => /^modules\/[^/]+\/features\/[^/]+\/[^/]+\.json$/.test(f) && typeof d?.type === 'string' && d.type !== 'workflow'
    && !/\/(feature|rules|scenarios|subscriptions)\.json$/.test(f));
}

/**
 * Automatismes (docs/conception-primitives.md, sections 9.4 et 14.3) : chaque élément typé autre qu'un
 * workflow (traitement planifié, service externe…) lu par sa phrase, celle de son type (resumer), le JSON en
 * dépliant ; puis les abonnements que ne recompose aucune de ces phrases (réactions aux événements des cycles
 * de vie), chacun en une phrase. Avec `tout` (vues de l'état seul), tous ; sinon ceux qui changent.
 */
export function automatismes(avant, apres, changements = comparer(avant, apres), { tout = false, filtre = null } = {}) {
  const resumes = indexChangements(changements);
  const table = tableDesTypes(apres.catalogue ?? avant.catalogue);
  const ea = new Map(elementsTypes(avant));
  const eb = new Map(elementsTypes(apres));
  const elements = [];
  for (const fichier of [...new Set([...ea.keys(), ...eb.keys()])].sort()) {
    if (filtre && !filtre(fichier)) continue;
    const a = ea.get(fichier);
    const b = eb.get(fichier);
    if (!tout && egal(a, b)) continue;
    const doc = b ?? a;
    const espace = b ? apres : avant;
    const [, module, , fonctionnalite, nomFichier] = fichier.split('/');
    const type = typeVuDuModule(table, espace, module, doc.type);
    elements.push({
      fichier, module, fonctionnalite, nom: nomFichier.replace(/\.json$/, ''), type: doc.type,
      typeLabel: type?.label ?? doc.type, label: doc.label ?? nomFichier.replace(/\.json$/, ''), description: doc.description ?? null,
      phrase: phraseElement(espace, table, module, doc) ?? `Élément de type « ${doc.type} » : son type ne fournit pas de résumé.`,
      document: JSON.stringify(doc, null, 2),
      nature: marque(a, b),
      details: resumes(fichier, '', { exact: true }),
    });
  }
  // Abonnements recomposés ailleurs : ceux d'un événement émis par un traitement planifié (phrase du job), ou
  // par l'issue d'un appel (phrase de l'abonnement qui appelle le service).
  const couverts = (espace) => {
    const evts = new Set();
    for (const [f, d] of elementsTypes(espace)) if (d.type === 'job' && d.emit) evts.add(`${f.split('/')[1]}:${d.emit}`);
    for (const [f, d] of espace.fichiers) {
      if (!f.endsWith('/subscriptions.json')) continue;
      for (const abo of d?.subscriptions ?? []) {
        const appel = abo.reaction?.callService;
        for (const evt of [appel?.onSuccess?.emit, appel?.onFailure?.emit]) if (evt) evts.add(`${f.split('/')[1]}:${evt}`);
      }
    }
    return evts;
  };
  const reactions = [];
  const listes = (espace) => [...espace.fichiers].filter(([f]) => /^modules\/[^/]+\/features\/[^/]+\/subscriptions\.json$/.test(f));
  const deja = couverts(apres);
  for (const [fichier, d] of listes(apres)) {
    const [, module, , fonctionnalite] = fichier.split('/');
    const avantDoc = avant.fichiers.get(fichier);
    (d.subscriptions ?? []).forEach((abo, i) => {
      const qualifie = abo.event?.includes(':') ? abo.event : `${module}:${abo.event}`;
      if (deja.has(qualifie)) return;
      const ancien = (avantDoc?.subscriptions ?? []).find((x) => x.id === abo.id);
      if (!tout && egal(ancien, abo)) return;
      reactions.push({ fichier, module, fonctionnalite, id: abo.id, label: abo.label ?? abo.id, evenement: abo.event, phrase: phraseAbonnement(apres, module, abo), nature: marque(ancien, abo), details: resumes(fichier, `/subscriptions/${i}`) });
    });
  }
  return { elements, reactions };
}

/**
 * Vues métier d'un changement entre deux espaces : fiches d'entité, cycles de vie, écrans (rendu wf avant et
 * après, src/studio/vues-ecrans.js) et droits (src/studio/vues-droits.js). Seuls les fichiers des modules
 * (domaine, workflows, écrans, rôles, descripteurs) sont lus : jamais le jeu d'essai ni ses scénarios.
 * `modeles` : { avant, apres }, modèles résolus des deux espaces (aperçu partagé), qui disent en phrase les gardes
 * et conditions écrites en expression ; absents, ces expressions prennent la phrase de repli.
 */
export function vuesMetier(avant, apres, { modeles = {}, journal = [] } = {}) {
  // Journal des opérations (renommages) : un renommage est dit comme tel, ses références mises à jour sous lui.
  const changements = comparer(avant, apres, { journal });
  const renommages = journal.map((j) => j.operation).filter((o) => o?.op === 'renommer');
  return {
    entites: fichesEntites(avant, apres, changements, { renommages }),
    workflows: diagrammesWorkflows(avant, apres, changements, { modeles }),
    ecrans: rendusEcrans(avant, apres, changements, { statique: true }),
    droits: vuesDroits(avant, apres),
    // Automatismes (éléments typés autres que les workflows, réactions aux événements) : présents s'il y en a.
    ...avecAutomatismes(automatismes(avant, apres, changements)),
  };
}

const avecAutomatismes = (a) => (a.elements.length || a.reactions.length ? { automatismes: a } : {});

/**
 * Vues de l'état seul d'un espace (groupe « Modèle » du studio) : les mêmes calculs que les vues d'un
 * changement, l'espace étant à la fois l'avant et l'après, et tous les éléments gardés. Rien n'y est marqué ;
 * le diagramme « avant » et le rendu « avant » des écrans, identiques, sont retirés.
 * @param {{ modele?: object }} options modèle résolu de l'espace, pour dire les expressions en phrase
 */
export function vuesEtat(espace, { modele = null } = {}) {
  return {
    entites: fichesEntites(espace, espace, [], { tout: true }),
    // Modèle résolu (facultatif) : gardes et conditions d'étape dites en phrase (lireExpression), sinon la phrase de repli.
    workflows: diagrammesWorkflows(espace, espace, [], { tout: true, modeles: { avant: modele, apres: modele } }).map(({ avant, ...w }) => w),
    ecrans: rendusEcrans(espace, espace, [], { tout: true }).map(({ avant, ...e }) => e),
    droits: vuesDroits(espace, espace, { tout: true }),
    automatismes: automatismes(espace, espace, [], { tout: true }),
  };
}
