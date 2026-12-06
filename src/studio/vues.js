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

function ficheEntite(module, nom, a, b, L, Lavant, resumes) {
  const fichier = `modules/${module}/domain.json`;
  const base = `/entities/${nom}`;
  const def = b ?? a;
  const lignes = (cle, decrire) => {
    const noms = [...Object.keys(b?.[cle] ?? {}), ...Object.keys(a?.[cle] ?? {}).filter((n) => !Object.hasOwn(b?.[cle] ?? {}, n))];
    return noms.map((n) => {
      const x = a?.[cle]?.[n];
      const y = b?.[cle]?.[n];
      const m = b === undefined ? 'suppression' : a === undefined ? 'ajout' : marque(x, y);
      return { nom: n, label: (y ?? x).label ?? n, ...decrire(y ?? x, y ? L : Lavant), obligatoire: Boolean((y ?? x).required), marque: m, details: m === 'modification' ? resumes(fichier, `${base}/${cle}/${n}`) : [] };
    });
  };
  return {
    module,
    entite: nom,
    label: def.label?.singular ?? nom,
    nature: marque(a, b),
    referenceList: Boolean(def.referenceList),
    affichage: def.display ?? null,
    attributs: lignes('attributes', (d, Lx) => ({ type: Lx.typeDe(module, d, TYPES) })),
    relations: lignes('relations', (d, Lx) => ({ type: `${CARDINALITES[d.kind] ?? d.kind ?? ''} → ${Lx.entite(module, d.target)}` })),
    // Changements de l'entité elle-même (libellé, affichage, contraintes, comportements…).
    proprietes: a && b ? resumes(fichier, base, { exact: true }) : [],
  };
}

/** Fiches des entités ajoutées, retirées ou modifiées entre deux espaces. */
export function fichesEntites(avant, apres, changements = comparer(avant, apres)) {
  const resumes = indexChangements(changements);
  const L = libelles(lecteurEspace(apres));
  const Lavant = libelles(lecteurEspace(avant));
  const modules = new Map([...domaines(avant).map(([m, d]) => [m, { avant: d }])]);
  for (const [m, d] of domaines(apres)) modules.set(m, { ...modules.get(m), apres: d });
  const fiches = [];
  for (const [module, { avant: da, apres: db }] of modules) {
    const ea = da?.entities ?? {};
    const eb = db?.entities ?? {};
    for (const nom of [...Object.keys(eb), ...Object.keys(ea).filter((n) => !Object.hasOwn(eb, n))]) {
      if (egal(ea[nom], eb[nom])) continue;
      fiches.push(ficheEntite(module, nom, ea[nom], eb[nom], L, Lavant, resumes));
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

/** Diagrammes d'états (avant, après) des workflows touchés, avec la liste des transitions marquées. */
export function diagrammesWorkflows(avant, apres, changements = comparer(avant, apres)) {
  const resumes = indexChangements(changements);
  const wa = new Map(workflows(avant));
  const wb = new Map(workflows(apres));
  const resultats = [];
  for (const fichier of [...new Set([...wa.keys(), ...wb.keys()])]) {
    const a = wa.get(fichier);
    const b = wb.get(fichier);
    const ea = a ? etatsDuWorkflow(avant, fichier, a) : { codes: [] };
    const eb = b ? etatsDuWorkflow(apres, fichier, b) : { codes: [] };
    if (egal(a, b) && egal(ea.codes, eb.codes)) continue;
    const ta = new Map((a?.transitions ?? []).map((t, i) => [t.id, { t, i }]));
    const tb = new Map((b?.transitions ?? []).map((t, i) => [t.id, { t, i }]));
    const transitions = new Map();
    const liste = [];
    for (const [id, { t, i }] of tb) {
      const m = !a ? 'ajout' : marque(ta.get(id)?.t, t);
      if (m) transitions.set(id, m);
      liste.push({ id, label: t.label ?? id, de: [].concat(t.from ?? []), vers: t.to, deLibelles: [].concat(t.from ?? []).map(eb.label), versLibelle: eb.label(t.to), marque: m, details: m === 'modification' ? resumes(fichier, `/transitions/${i}`) : [] });
    }
    for (const [id, { t }] of ta) {
      if (tb.has(id)) continue;
      transitions.set(id, 'suppression');
      liste.push({ id, label: t.label ?? id, de: [].concat(t.from ?? []), vers: t.to, deLibelles: [].concat(t.from ?? []).map(ea.label), versLibelle: ea.label(t.to), marque: 'suppression', details: [] });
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
 * Vues métier d'un changement entre deux espaces : fiches d'entité, cycles de vie, écrans (rendu wf avant et
 * après, src/studio/vues-ecrans.js) et droits (src/studio/vues-droits.js). Seuls les fichiers des modules
 * (domaine, workflows, écrans, rôles, descripteurs) sont lus : jamais le jeu d'essai ni ses scénarios.
 */
export function vuesMetier(avant, apres) {
  const changements = comparer(avant, apres);
  return {
    entites: fichesEntites(avant, apres, changements),
    workflows: diagrammesWorkflows(avant, apres, changements),
    ecrans: rendusEcrans(avant, apres, changements),
    droits: vuesDroits(avant, apres),
  };
}
