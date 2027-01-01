// Essai immédiat d'une règle pendant qu'on la compose (docs/conception-regles-avancees.md, section 4) : l'arbre de la page
// est jugé sur chaque enregistrement du jeu d'essai par le moteur de référence, le même que l'application essayée. Rien
// n'est écrit : ni le projet, ni le jeu d'essai. Le vocabulaire (objets, champs, paramètres, règles) vient d'ici aussi.
import { estVrai, operateursNonTraduisibles } from '../evaluation.js';
import { lireExpression } from '../maquettes/lecture.js';
import { reecritures } from '../primitives.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { resoudre } from '../references.js';
import { libelleParDefaut } from '../resolution.js';
import { creerApi } from '../execution/api.js';
import { creerMoteur } from '../execution/moteur.js';
import { contexteDExecution } from './apercu.js';
import { blocs, complet, expressionDe, estObjet, utile } from './composeur-regle.js';
import { DemandeInvalide } from './creation-ecran.js';
import { bibliothequeDuModule } from './fiches-saisie.js';
import { etapesDesGestes, noterLesGestes } from './gestes-essai.js';
import { verificationPartagee } from './verification.js';

const NOM = /^[A-Za-z0-9_-]{1,120}$/;
const REF = /^([A-Za-z0-9_-]{1,120}:)?[A-Za-z0-9_-]{1,120}$/;
const ARBRE_MAX = 60_000;
const ESSAIS_MAX = 200;
const VERS_UN = new Set(['manyToOne', 'oneToOne']);
const minuscule = (t) => t.charAt(0).toLowerCase() + t.slice(1);

// ---- Vocabulaire --------------------------------------------------------------------------------------------------

const valeursDe = (d) => (Array.isArray(d) ? d.map((c) => ({ code: String(c), label: String(c) })) : (d?.values ?? []).map((v) => ({ code: v?.code, label: v?.label ?? v?.code })));

/**
 * Mots dont une règle de cet objet dispose (forme : src/studio/composeur-regle.js, « Vocabulaire »). Lu dans les fichiers
 * du projet : il sert même quand le modèle a des erreurs.
 */
export function vocabulaireDeRegle(espace, { module, entite } = {}) {
  if (!NOM.test(module ?? '') || !REF.test(entite ?? '')) throw new DemandeInvalide('règle : un module et un objet sont attendus');
  const lire = lecteurAvecCatalogue(espace);
  const objets = {};
  const depart = resoudre(entite, module);
  const file = [depart];
  const suivre = () => { while (file.length) {
    const e = file.shift();
    const ref = `${e.module}:${e.nom}`;
    const def = lire(`modules/${e.module}/domain.json`)?.entities?.[e.nom];
    if (!def || objets[ref]) continue;
    const label = def.label?.singular ?? (typeof def.label === 'string' ? def.label : libelleParDefaut(e.nom));
    const champs = Object.entries(def.attributes ?? {}).map(([nom, d]) => {
      const liste = d?.type === 'enum' && typeof d.enum === 'string' ? resoudre(d.enum, e.module) : null;
      const cible = d?.type === 'reference' && typeof d.reference === 'string' ? resoudre(d.reference, e.module) : null;
      if (cible) file.push(cible);
      return {
        nom, label: d?.label ?? libelleParDefaut(nom), type: d?.type ?? null, ...(d?.required || d?.default !== undefined ? { requis: true } : {}), ...(d?.computed ? { calcule: true } : {}),
        ...(liste ? { valeurs: valeursDe(lire(`modules/${liste.module}/domain.json`)?.enums?.[liste.nom]) } : {}), ...(cible ? { cible: `${cible.module}:${cible.nom}` } : {}),
      };
    });
    for (const [nom, d] of Object.entries(def.relations ?? {})) {
      if (typeof d?.target !== 'string') continue;
      const t = resoudre(d.target, e.module);
      file.push(t);
      champs.push({ nom, label: d.label ?? libelleParDefaut(nom), type: 'relation', cible: `${t.module}:${t.nom}`, ...(VERS_UN.has(d.kind) ? {} : { plusieurs: true }), ...(d.required ? { requis: true } : {}) });
    }
    objets[ref] = { label, pluriel: def.label?.plural ?? `${label}s`, champs };
  } };
  suivre();
  const ref = `${depart.module}:${depart.nom}`;
  if (!objets[ref]) throw new DemandeInvalide(`règle : l'objet « ${entite} » n'existe pas`, 404);
  const manifeste = lire(`modules/${module}/module.json`) ?? {};
  // Objets dont une règle peut mesurer les fiches : ceux du module, et ceux que ses dépendances exportent.
  const exportes = (manifeste.dependsOn ?? []).flatMap((x) => { const e = lire(`modules/${x.module}/module.json`)?.exports?.entities ?? []; return (Array.isArray(e) ? e.map((y) => (typeof y === 'string' ? y : y?.name)) : Object.keys(e)).filter(Boolean).map((nom) => ({ module: x.module, nom })); });
  const aMesurer = [...Object.keys(lire(`modules/${module}/domain.json`)?.entities ?? {}).map((nom) => ({ module, nom })), ...exportes];
  file.push(...aMesurer);
  suivre();
  const reglages = Object.entries(lire(`modules/${module}/settings.json`)?.settings ?? {}).map(([nom, d]) => ({ nom, label: d?.label ?? libelleParDefaut(nom), type: d?.type ?? null }));
  const duModule = (manifeste.features ?? []).flatMap((f) => Object.entries(lire(`modules/${module}/features/${f}/rules.json`)?.rules ?? {}).map(([nom, d]) => [nom, d, f]));
  const regles = duModule
    .filter(([, d]) => d?.entity && `${resoudre(d.entity, module).module}:${resoudre(d.entity, module).nom}` === ref && !Object.values(d.params ?? {}).some((p) => p?.required))
    .map(([nom, d, fonctionnalite]) => ({ ref: nom, label: d.label ?? nom, usage: d.usage ?? null, params: [], fonctionnalite, ...(d.expr !== undefined ? { expr: d.expr } : {}) }));
  const bibliotheque = bibliothequeDuModule(espace, module).map(({ ref: r, label, usage, description, params }) => ({ ref: r, label, usage, description, params }));
  const personne = lire('app.json')?.auth?.user?.entity ?? null;
  return {
    objet: ref, module, objets, mesurables: aMesurer.map((x) => `${x.module}:${x.nom}`).filter((x) => objets[x]), reglages, regles: [...regles, ...bibliotheque], prises: duModule.map(([nom]) => nom), personnes: typeof personne === 'string' ? personne : null,
    roles: Object.entries(lire(`modules/${module}/roles.json`)?.roles ?? {}).map(([nom, d]) => ({ nom, label: d?.label ?? nom })),
  };
}

// ---- Essai --------------------------------------------------------------------------------------------------------

function lireDemande(d) {
  if (!estObjet(d)) throw new DemandeInvalide('essai d\'une règle : une demande est attendue ({ module, entite, arbre })');
  if (!NOM.test(d.module ?? '') || !REF.test(d.entite ?? '')) throw new DemandeInvalide('essai d\'une règle : un module et un objet sont attendus');
  if (!estObjet(d.arbre) || JSON.stringify(d.arbre).length > ARBRE_MAX) throw new DemandeInvalide('essai d\'une règle : l\'arbre est illisible ou trop grand');
  for (const cle of ['enregistrement', 'persona']) if (d[cle] !== undefined && d[cle] !== null && typeof d[cle] !== 'string') throw new DemandeInvalide(`essai d'une règle : « ${cle} » est un texte`);
  if (d.modifs !== undefined && !estObjet(d.modifs)) throw new DemandeInvalide('essai d\'une règle : « modifs » est un objet');
  try { complet(d.arbre); utile(d.arbre); } catch { throw new DemandeInvalide('essai d\'une règle : l\'arbre est illisible'); }
  const e = resoudre(d.entite, d.module);
  return { ...d, modifs: d.modifs ?? {}, ref: `${e.module}:${e.nom}`, genre: typeof d.arbre.c === 'string' ? 'condition' : 'valeur' };
}

/** Écrit les valeurs comme l'application : libellé d'une liste, date en français, nom d'un enregistrement. */
function ecrivain(modele) {
  const { language = 'fr', timezone = 'UTC' } = modele.app.locale ?? {};
  const format = (options) => { try { return new Intl.DateTimeFormat(language, options); } catch { return new Intl.DateTimeFormat('fr', options); } };
  const jour = format({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const instant = format({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: timezone });
  const membre = (ref, chemin) => String(chemin).split('.').reduce(({ e }, s) => { const m = modele.entities[e]?.members?.[s]; return { m, e: m?.kind === 'relation' ? m.target : m?.reference ?? null }; }, { e: ref }).m;
  const dire = (v, m = null) => {
    if (v === null || v === undefined || v === '') return 'vide';
    if (typeof v === 'boolean') return v ? 'oui' : 'non';
    if (Array.isArray(v)) return v.length && !v.some(estObjet) ? v.map((x) => dire(x, m)).join(', ') : `${v.length} ligne${v.length > 1 ? 's' : ''}`;
    if (typeof v === 'object') return v._display ?? v.id ?? '…';
    if (m?.type === 'enum') return modele.enums?.[m.enum]?.values?.find((x) => x.code === v)?.label ?? v;
    if (typeof v === 'number') return (Math.round(v * 1e6) / 1e6).toLocaleString(language);
    if (/^\d{4}-\d\d-\d\d$/.test(v)) return jour.format(new Date(`${v}T00:00:00Z`));
    if (/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:?\d\d)$/.test(v)) return instant.format(new Date(v));
    return String(v);
  };
  return { dire, membre };
}

/** Opérations qui dépendent de qui est connecté : l'essai montre alors le choix de la personne. */
const lit = (expr, ops) => (Array.isArray(expr) ? expr.some((x) => lit(x, ops)) : estObjet(expr) && Object.entries(expr).some(([k, x]) => ops.has(k) || lit(x, ops)));

/** Expressions des règles qu'une expression appelle, de proche en proche, et noms des champs donnés en paramètre. */
function dependsDesRegles(expr, modele, vues = new Set()) {
  if (Array.isArray(expr)) return expr.flatMap((x) => dependsDesRegles(x, modele, vues));
  if (!estObjet(expr)) return [];
  return Object.entries(expr).flatMap(([k, x]) => {
    if (k !== 'rule') return dependsDesRegles(x, modele, vues);
    const [ref, avec] = Array.isArray(x) ? x : [x];
    const champs = Object.values(avec ?? {}).filter((v) => typeof v === 'string').map((nom) => ({ var: nom }));
    const def = modele.rules?.[ref];
    if (!def || vues.has(ref)) return champs;
    vues.add(ref);
    // Une règle sans expression (bibliothèque, à développer) peut dépendre de la personne : on ne sait pas dire que non.
    return [...champs, ...(def.expr === undefined ? [{ currentUser: [] }] : [def.expr, ...dependsDesRegles(def.expr, modele, vues)])];
  });
}
/** Champs de la fiche jugée que lit la condition d'une mesure (« self »). */
const soi = (expr) => (Array.isArray(expr) ? expr.flatMap(soi) : estObjet(expr) ? Object.entries(expr).flatMap(([k, x]) => (k === 'self' ? variables({ self: Array.isArray(x) ? x[0] : x }) : soi(x))) : []);
const variables = (expr) => (Array.isArray(expr) ? expr.flatMap(variables) : estObjet(expr) ? Object.entries(expr).flatMap(([k, x]) => ((k === 'var' || k === 'self') && typeof x === 'string' ? [x.split('.')[0]] : k === 'measure' && Array.isArray(x) ? soi(x[2]) : ['map', 'filter', 'reduce', 'some', 'all', 'none'].includes(k) && Array.isArray(x) ? variables(x[0]) : variables(x))) : []);

const PROCHE = { integer: 1, decimal: 1, amount: 1, percent: 1 };
const BUDGET_MS = 150;

/**
 * Essaie un arbre : { valide, phrase, verdicts, choisi, signaux }.
 * - verdicts : [{ id, titre, detail, verdict, texte }] ; verdict vrai, faux, ou null (incomplet ou en échec) ;
 * - choisi : { id, blocs: { chemin: { vrai } | { texte } }, si: [champ modifiable], bascules: [{ champ, texte, verdict }] }.
 */
export async function essayerRegle(espace, corps, { catalogue } = {}) {
  const d = lireDemande(corps);
  const catalogueLu = catalogue ?? espace.catalogue ?? undefined;
  const c = await contexteDExecution(espace, catalogueLu);
  if (!c.valide) return { valide: false, erreurs: c.erreurs };
  const { modele } = c;
  const entite = modele.entities[d.ref];
  if (!entite) throw new DemandeInvalide(`essai d'une règle : l'objet « ${d.entite} » n'existe pas`, 404);
  const { projet } = await verificationPartagee(espace, catalogueLu);
  const { expression } = reecritures(projet);
  const arbre = utile(d.arbre);
  const pret = arbre && !(arbre.c === 'groupe' && !arbre.lignes.length) ? arbre : null;
  let qualifiee = null;
  try { if (pret) qualifiee = expression(d.module, expressionDe(pret)); } catch { throw new DemandeInvalide('essai d\'une règle : l\'arbre est illisible'); }
  const phrase = qualifiee === null ? null : lireExpression(qualifiee, { modele, entite: d.ref, module: d.module, repli: 'Une règle que le studio ne sait pas encore dire en une phrase' });
  const appelees = qualifiee === null ? [] : dependsDesRegles(qualifiee, modele);
  const signaux = [];
  if (d.usage === 'filter' && qualifiee !== null && operateursNonTraduisibles(qualifiee).length) signaux.push({ code: 'filtre', ton: 'attention', texte: 'Cette règle choisit les données visibles : elle ne sait compter que des jours entre deux dates, et ne lit pas les lignes d\'une liste. Gardez des comparaisons simples.' });
  const base = { valide: true, phrase, signaux, personas: Object.entries(c.essai?.personas ?? {}).map(([id, p]) => ({ id, label: p.label ?? id })), selonLaPersonne: lit([qualifiee, ...appelees], new Set(['currentUser', 'hasRole'])) };
  const { moteur } = c;
  if (!moteur) return { ...base, verdicts: [], choisi: null };

  const session = d.persona && moteur.annuaire.has(c.essai.personas[d.persona]?.login ?? d.persona) ? moteur.session(d.persona) : base.personas[0] ? moteur.session(base.personas[0].id) : undefined;
  const { dire, membre } = ecrivain(modele);
  const tous = moteur.magasin.tous(d.ref).filter((x) => !x._deleted);
  const choisi = tous.find((x) => x.id === d.enregistrement) ?? tous[0] ?? null;
  // « Et si… » : les valeurs changées à l'essai, dans la forme où le moteur les garde ; une valeur illisible est écartée.
  const changes = {};
  for (const [nom, v] of Object.entries(d.modifs)) {
    const m = entite.members[nom];
    if (!m || m.computed || (m.kind === 'relation' && !VERS_UN.has(m.relation))) continue;
    if (v === null || v === '') { changes[nom] = null; continue; }
    if (m.kind === 'relation') { if (moteur.magasin.lire(m.target, v)) changes[nom] = v; continue; }
    try { changes[nom] = moteur.normaliser(d.ref, { [nom]: v })[nom]; } catch { /* une saisie en cours */ }
  }
  // Une mesure (« combien d'autres réservations ? ») parcourt les fiches telles que l'essai les change.
  let choisiChange = choisi && { ...choisi, ...changes };
  const vueDe = (enr, plus = {}) => { choisiChange = choisi && { ...choisi, ...changes, ...plus }; return essaye.vue(d.ref, enr === choisi ? choisiChange : enr, session); };
  const magasin = Object.create(moteur.magasin, { tous: { value: (ref) => (ref === d.ref && choisi ? moteur.magasin.tous(ref).map((x) => (x.id === choisi.id ? choisiChange : x)) : moteur.magasin.tous(ref)) } });
  const essaye = Object.create(moteur, { magasin: { value: magasin } });
  const calculer = (expr, vue) => { try { return { valeur: essaye.evaluer(expr, vue, session) }; } catch (e) { return { echec: e.message }; } };
  const juger = (vue) => {
    if (qualifiee === null) return { verdict: null, texte: 'à compléter' };
    const r = calculer(qualifiee, vue);
    if (r.echec) return { verdict: null, texte: 'ne se calcule pas', echec: r.echec };
    return d.genre === 'condition' ? { verdict: estVrai(r.valeur) } : { verdict: null, texte: Array.isArray(r.valeur) ? r.valeur.map((x) => dire(x)).join(', ') || 'personne' : dire(r.valeur, d.attribut ? entite.members[d.attribut] : null) };
  };

  // Champs que la règle lit, de proche en proche à travers les calculs : ce qu'on dit d'un essai, et ce qu'on peut changer.
  const racines = [...new Set(blocs(d.arbre).filter((b) => (b.relation === null && b.n.v === 'champ') || (b.n.v === 'ici' && b.relation?.startsWith('@'))).map((b) => b.n.chemin.split('.')[0]).concat(blocs(d.arbre).filter((b) => b.relation === null && (b.n.v === 'resume' || b.n.c === 'lignes')).map((b) => b.n.relation.split('.')[0])).concat(variables(appelees)))].filter((n) => entite.members[n]);
  const lus = [...new Set(racines.flatMap((n) => moteur.dependances(d.ref, n)))].filter((n) => entite.members[n]);
  const changeables = Object.entries(entite.members).filter(([, m]) => !m.computed && m.type !== 'file' && m.type !== 'image' && (m.kind === 'attribute' || VERS_UN.has(m.relation)));
  const aChanger = changeables.filter(([n]) => lus.includes(n));
  const detail = (vue) => (racines.length ? racines : Object.keys(entite.members).slice(0, 2)).slice(0, 4).map((n) => { let v; try { v = vue[n]; } catch { return null; } return `${entite.members[n].label} : ${dire(v, entite.members[n])}`; }).filter(Boolean).join(', ');
  const verdicts = tous.slice(0, ESSAIS_MAX).map((enr) => { const vue = vueDe(enr); return { id: enr.id, titre: moteur.affichage(d.ref, enr), detail: detail(vue), ...juger(vue) }; });
  if (choisi && !verdicts.some((v) => v.id === choisi.id)) verdicts.push({ id: choisi.id, titre: moteur.affichage(d.ref, choisi), detail: detail(vueDe(choisi)), ...juger(vueDe(choisi)) });

  const enEchec = verdicts.find((v) => v.echec);
  if (enEchec) signaux.push({ code: 'echec', ton: 'attention', texte: `« ${enEchec.titre} » ne se calcule pas : ${minuscule(enEchec.echec)}.` });
  if (qualifiee !== null && d.genre === 'condition' && verdicts.length && !enEchec) {
    if (verdicts.every((v) => v.verdict)) signaux.push({ code: 'tous-vrais', ton: 'attention', texte: d.usage === 'validation' ? 'Aucun essai n\'est refusé : rien ne montre encore que la règle sert.' : 'Vraie pour tous les essais : rien ne montre encore ce qu\'elle écarte.' });
    if (verdicts.every((v) => !v.verdict)) signaux.push({ code: 'tous-faux', ton: 'attention', texte: d.usage === 'validation' ? 'Tous les essais sont refusés : la règle est sans doute trop stricte.' : 'Fausse pour tous les essais : elle est sans doute trop stricte.' });
  }
  if (!complet(d.arbre)) signaux.push({ code: 'incomplet', ton: 'attention', texte: 'Une ligne reste à compléter : elle ne compte pas encore dans l\'essai.' });
  if (!choisi) return { ...base, verdicts, choisi: null };

  // Ligne par ligne, pour l'essai choisi : seuls les blocs qui lisent l'enregistrement lui-même ont une valeur.
  const vue = vueDe(choisi);
  const vus = {};
  for (const { chemin, n, relation } of blocs(d.arbre)) {
    if (relation !== null || n.v === 'constante' || n.v === 'liste' || !complet(n) || (n.c === 'groupe' && !n.lignes.length)) continue;
    let expr;
    try { expr = expression(d.module, expressionDe(n)); } catch { continue; }
    const r = calculer(expr, vue);
    if (r.echec) { vus[chemin] = { echec: r.echec }; continue; }
    vus[chemin] = n.c ? { vrai: estVrai(r.valeur) } : { texte: n.v === 'date' && n.op === 'datePart' ? String(r.valeur ?? 'vide') : dire(r.valeur, n.v === 'champ' ? membre(d.ref, n.chemin) : null), ...(typeof r.valeur === 'number' ? { nombre: r.valeur } : {}) };
  }
  const brute = { ...choisi, ...changes };
  const si = aChanger.map(([nom, m]) => ({
    nom, label: m.label, type: m.kind === 'relation' ? 'relation' : m.type, valeur: brute[nom] ?? null, change: Object.hasOwn(changes, nom),
    ...(m.type === 'enum' ? { valeurs: modele.enums[m.enum].values.map((x) => ({ code: x.code, label: x.label })) } : {}),
    ...(m.kind === 'relation' ? { valeurs: moteur.magasin.tous(m.target).filter((x) => !x._deleted).slice(0, 200).map((x) => ({ code: x.id, label: moteur.affichage(m.target, x) })) } : {}),
  }));
  return { ...base, verdicts, choisi: { id: choisi.id, blocs: vus, si, bascules: qualifiee === null ? [] : bascules() } };

  /** Le plus petit changement d'un champ qui change le verdict : autres valeurs d'une liste, puis de proche en proche. */
  function bascules() {
    const [v0, sortie, limite] = [juger(vue), [], performance.now() + BUDGET_MS];
    if (v0.echec) return [];
    const nombres = blocs(d.arbre).flatMap(({ n }) => (n.v === 'constante' && typeof n.valeur === 'number' ? [n.valeur] : [])).concat(Object.entries(vus).filter(([chemin]) => chemin).map(([, x]) => x.nombre).filter(Number.isFinite));
    const autre = (nom, v) => { const j = juger(vueDe(choisi, { [nom]: v })); return !j.echec && (j.verdict !== v0.verdict || j.texte !== v0.texte) ? j : null; };
    for (const [nom, m] of aChanger) {
      if (performance.now() > limite || sortie.length >= 8) break;
      const v = brute[nom] ?? null;
      const noter = (x, sens = null) => { const j = performance.now() > limite ? null : autre(nom, x); if (!j) return false; sortie.push({ champ: nom, label: m.label, sens, valeur: m.kind === 'relation' ? moteur.affichage(m.target, moteur.magasin.lire(m.target, x)) : dire(x, m), brut: x, verdict: j.verdict, ...(j.texte ? { texte: j.texte } : {}) }); return true; };
      if (m.kind === 'relation') { let n = 0; for (const x of moteur.magasin.tous(m.target).filter((y) => !y._deleted && y.id !== v).slice(0, 40)) if (noter(x.id)) { n += 1; if (n === 2) break; } continue; }
      if (m.type === 'enum') { for (const x of modele.enums[m.enum].values) if (x.code !== v) noter(x.code); continue; }
      if (m.type === 'boolean') { noter(!v); continue; }
      if (v === null) continue;
      const pas = PROCHE[m.type];
      if (pas) {
        for (const sens of [-1, 1]) {
          const proches = Array.from({ length: 40 }, (_, i) => v + sens * (i + 1));
          const seuils = nombres.flatMap((x) => [x - 1, x, x + 1]).filter((x) => (x - v) * sens > 40).sort((a, b) => (a - b) * sens);
          for (const x of [...proches, ...seuils]) if ((v < 0 || x >= 0) && noter(x, sens < 0 ? 'jusqu\'à' : 'à partir de')) break;
        }
      } else if (m.type === 'date' || m.type === 'datetime') {
        const [t0, saut, forme] = m.type === 'date' ? [Date.parse(v), 86_400_000, (t) => new Date(t).toISOString().slice(0, 10)] : [Date.parse(v), 900_000, (t) => new Date(t).toISOString()];
        if (!Number.isFinite(t0)) continue;
        for (const sens of [-1, 1]) for (let i = 1; i <= 60; i += 1) if (noter(forme(t0 + sens * i * saut), sens < 0 ? 'jusqu\'au' : 'à partir du')) break;
      }
    }
    return sortie;
  }
}

// ---- En faire un scénario -------------------------------------------------------------------------------------------

/**
 * Étape de scénario qui refait l'essai choisi : la création du même enregistrement, par une personne qui en a le droit,
 * jouée pour de bon dans un moteur neuf avec la règle enregistrée. { etape, refus, persona } ; rien n'est écrit.
 */
export async function scenarioDUneRegle(espace, corps, { catalogue } = {}) {
  const d = lireDemande({ ...corps, arbre: { c: 'groupe', mode: 'toutes', lignes: [] } });
  const c = await contexteDExecution(espace, catalogue);
  if (!c.valide || !c.moteur) throw new DemandeInvalide('Corrigez d\'abord les erreurs du modèle : aucun essai ne peut être joué.', 409);
  const enr = c.moteur.magasin.lire(d.ref, d.enregistrement ?? '');
  if (!enr || enr._deleted) throw new DemandeInvalide('Cet essai n\'existe plus : choisissez-en un autre.', 404);
  const entite = c.modele.entities[d.ref];
  const valeurs = {};
  for (const [nom, m] of Object.entries(entite.members)) {
    if (m.computed || m.readOnly || m.sequence || m.type === 'file' || m.type === 'image') continue;
    if (m.kind === 'relation' && !VERS_UN.has(m.relation)) {
      if (!m.composition) continue;
      const lignes = c.moteur.lies(d.ref, enr, nom, m);
      if (lignes.length) valeurs[nom] = lignes.map((l) => Object.fromEntries(Object.entries(c.modele.entities[m.target].members).filter(([n, x]) => n !== m.inverse && !x.computed && !x.readOnly && !x.sequence && (x.kind === 'attribute' ? !['file', 'image'].includes(x.type) : VERS_UN.has(x.relation)) && l[n] !== undefined && l[n] !== null).map(([n]) => [n, l[n]])));
      continue;
    }
    const v = Object.hasOwn(d.modifs, nom) ? d.modifs[nom] : enr[nom];
    if (v !== undefined && v !== null && v !== '') valeurs[nom] = v;
  }
  const [module, nomEntite] = d.ref.split(':');
  const retirerLeRefuse = (saisies, detail) => {
    const nom = Object.keys(saisies).find((n) => !Object.hasOwn(d.modifs, n) && String(detail).startsWith(`« ${entite.members[n].label} »`));
    return nom !== undefined && delete saisies[nom];
  };
  const ordre = [...(d.persona ? [d.persona] : []), ...Object.keys(c.essai.personas)];
  let refuse = null;
  for (const persona of [...new Set(ordre)]) {
    let note;
    let r;
    const saisies = { ...valeurs };
    // Un champ que l'application remplit elle-même (le numéro d'un bon de commande) ne se saisit pas : l'étape s'en passe.
    do {
      note = noterLesGestes(creerApi(creerMoteur(c.modele, { implementations: c.implementations, essai: c.essai, ressources: c.ressources })));
      r = note.api.traiter({ methode: 'POST', chemin: `/api/data/${module}/${nomEntite}`, requete: {}, corps: saisies, identifiant: persona });
    } while (r.corps?.code === 'attribute-not-writable' && retirerLeRefuse(saisies, r.corps.detail));
    if (r.status === 401 || r.status === 403 || r.status === 404) continue;
    const [lu] = etapesDesGestes(note.gestes().gestes, { module: d.module, libelle: (e) => c.modele.entities[e]?.label.singular ?? e });
    if (!lu) continue;
    const resultat = { etape: lu.etape, persona: c.essai.personas[persona].label ?? persona, refus: r.status >= 300 ? (r.corps?.errors ?? []).map((e) => e.message).join(' ; ') || r.corps?.message || 'refusé' : null };
    // Un refus pour une autre raison (champ fermé à cette personne…) laisse sa chance à la suivante.
    if (r.status >= 300 && d.regle && lu.etape.expect?.refused !== d.regle) { refuse ??= resultat; continue; }
    return resultat;
  }
  if (refuse) return refuse;
  throw new DemandeInvalide(`Personne, dans le jeu d'essai, n'a le droit de créer « ${entite.label.singular} ».`, 422);
}
