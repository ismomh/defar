// Dossier de l'application (docs/refonte-studio-defar.md, section 6.2) : ce qu'elle gère, ses parcours, qui y fait quoi,
// ses règles et ce qui reste à décider, en phrases tirées du modèle, pour qui la valide sans ouvrir le studio. Lecture
// seule et calcul pur : rien n'y est rédigé, rien n'y est gardé.
import { decrireContrainte } from '../comparaison.js';
import { enumerer, guillemets, libelles, pluriel } from '../lieux.js';
import { lireExpression, REPLI_EXPRESSION } from '../maquettes/lecture.js';
import { lecteurAvecCatalogue, libellesDesStructures, texteCourtCondition, texteCourtPortee } from '../phrases-cloisonnement.js';
import { libelleParDefaut } from '../resolution.js';
import { schemaDuModele } from './graphes.js';
import { dureeLisible } from './phrases-scenario.js';
import { diagrammesWorkflows, reglesDeLEntite } from './vues.js';

const liste = (x) => (x === undefined || x === null ? [] : [].concat(x));
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/** En milieu de phrase ; un sigle (« DRH ») reste tel quel. */
const minuscule = (t) => (/^\p{Lu}(?!\p{Lu})/u.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
/** « règle « X » » au milieu d'une phrase ; une condition que rien ne sait dire ne s'écrit pas dans un dossier. */
const si = (condition) => (!condition ? null : condition === REPLI_EXPRESSION ? 'sous condition' : `si ${condition.replace(/^règle /, '').replace(/\d{5,}/g, (n) => n.replace(/\B(?=(\d{3})+$)/g, '\u202f'))}`);
/** « a, b et c » : des mots dans une phrase, là où `enumerer` cite des libellés. */
const enListe = (mots, conjonction = 'et') => (mots.length > 1 ? `${mots.slice(0, -1).join(', ')} ${conjonction} ${mots.at(-1)}` : mots[0] ?? '');

/**
 * Le chemin ordinaire d'un cycle : de l'état de départ, on avance vers l'état suivant qu'un seul état précède. Un état où
 * l'on arrive de plusieurs (« Annulée », « Refusée ») est une issue, pas une étape.
 */
export function cheminOrdinaire(etats, transitions) {
  const rang = new Map(etats.map((e, i) => [e.code, i]));
  const avant = (code) => new Set(transitions.filter((t) => t.vers === code).flatMap((t) => t.de).filter((d) => rang.get(d) < rang.get(code)));
  const depart = etats.find((e) => e.depart);
  if (!depart) return [];
  const chemin = [depart.code];
  for (;;) {
    const ici = chemin.at(-1);
    const suivants = [...new Set(transitions.filter((t) => t.de.includes(ici)).map((t) => t.vers))]
      .filter((v) => rang.get(v) > rang.get(ici) && avant(v).size === 1).sort((a, b) => rang.get(a) - rang.get(b));
    if (!suivants.length) return chemin;
    chemin.push(suivants[0]);
  }
}

/** Objets d'un module : leurs champs et leurs liens, avec de quoi dessiner le schéma. */
function objetsDuModule(espace, module) {
  const { noeuds, liens } = schemaDuModele(espace, { vue: 'objets', module });
  const parId = new Map(noeuds.map((n) => [n.id, n]));
  const objets = noeuds.filter((n) => !n.voisin).map((n) => ({
    id: n.id, label: n.label, pluriel: n.pluriel, ...(n.liste ? { liste: true } : {}),
    champs: n.attributs.map((a) => ({ label: a.label, type: a.type, ...(a.obligatoire ? { obligatoire: true } : {}), ...(a.calcule ? { note: 'calculé' } : a.numero ? { note: 'numéro donné par l\'application' } : {}) })),
    liens: liens.filter((l) => l.source === n.id).map((l) => {
      const cible = parId.get(l.cible);
      const plusieurs = /ToMany$/.test(l.sorte ?? '');
      const nom = cible ? (plusieurs ? cible.pluriel : cible.label) : l.cible;
      return `${l.label}${nom.toLowerCase() === l.label.toLowerCase() ? '' : ` (${minuscule(nom)})`}${plusieurs ? ', plusieurs possibles' : ''}`;
    }),
  }));
  return {
    objets,
    noeuds: noeuds.map((n) => ({ id: n.id, label: n.label, ...(n.voisin ? { voisin: n.moduleLabel } : {}), champs: n.attributs.map((a) => ({ label: a.label, type: a.type })) })),
    liens: liens.map((l) => ({ id: l.id, source: l.source, cible: l.cible, label: l.label })),
  };
}

/** Une étape d'un circuit en une phrase : qui décide, à quelle condition, et ce qui arrive s'il tarde. */
function phraseEtape(L, module, lue, def) {
  const qui = lue.approbateur === REPLI_EXPRESSION ? null : /« (.+) »$/.exec(lue.approbateur)?.[1] ?? lue.approbateur;
  const label = lue.label ?? qui ?? 'Étape';
  const morceaux = [label + (qui && qui.toLowerCase() !== label.toLowerCase() ? ` (${minuscule(qui)})` : '')];
  if (lue.condition) morceaux.push(si(lue.condition));
  if (def?.timeout) {
    const vers = def.escalateTo?.role ? ` à ${guillemets(L.role(module, def.escalateTo.role))}` : '';
    morceaux.push(def.onTimeout === 'escalate' ? `confié plus haut${vers} après ${dureeLisible(def.timeout)}` : def.onTimeout === 'remind' ? `relance après ${dureeLisible(def.timeout)}` : `à décider en ${dureeLisible(def.timeout)}`);
  }
  return morceaux.join(', ');
}

/** Cycles de vie du projet : états, qui fait avancer, circuits d'approbation. */
function cyclesDuProjet(espace, L, modele) {
  return diagrammesWorkflows(espace, espace, [], { tout: true, modeles: { avant: modele, apres: modele } }).map((d) => {
    const w = espace.fichiers.get(d.fichier);
    const etats = d.schema.map((e) => ({ code: e.code, label: e.label, depart: e.depart, final: e.final }));
    const chemin = cheminOrdinaire(etats, d.transitions);
    const nom = (code) => etats.find((e) => e.code === code)?.label ?? code;
    const systeme = new Set((w.transitions ?? []).filter((t) => t.system).map((t) => t.id));
    const gestes = d.transitions.filter((t) => !t.approbation).map((t) => ({
      label: t.label, trajet: `${enumerer(t.deLibelles, 'ou')} vers ${guillemets(t.versLibelle)}`,
      qui: systeme.has(t.id) ? 'le système, sans personne' : t.qui.length ? enListe(t.qui.map(minuscule), 'ou') : 'toute personne qui peut modifier la fiche',
      details: [si(t.garde), t.exigences.length ? `il faut renseigner ${enumerer(t.exigences)}` : null].filter(Boolean),
    }));
    const circuits = d.transitions.filter((t) => t.approbation).map((t) => {
      const def = w.approvals?.[w.transitions.find((x) => x.id === t.id)?.approval] ?? {};
      const etapes = t.approbation.etapes.map((e, i) => phraseEtape(L, d.module, e, def.steps?.[i]));
      const refus = def.onReject ? d.transitions.find((x) => x.id === def.onReject) : null;
      const ensemble = def.mode === 'parallel' && etapes.length > 1;
      return {
        label: t.approbation.label, ordre: !ensemble && etapes.length > 1,
        phrase: `Pour passer de ${enumerer(t.deLibelles, 'ou')} à ${guillemets(t.versLibelle)}, ${etapes.length > 1 ? (ensemble ? (def.quorum === 'any' ? 'un seul de ces accords suffit' : 'tous ces accords, demandés en même temps') : 'ces accords, l\'un après l\'autre') : 'cet accord'} :`,
        etapes, refus: refus ? `Un refus mène à ${guillemets(refus.versLibelle)}.` : null,
      };
    });
    return { module: d.module, label: d.label, objet: L.entite(d.module, d.entite), chemin: chemin.map(nom), issues: etats.filter((e) => !chemin.includes(e.code)).map((e) => e.label), gestes, circuits };
  });
}

/** Un accès que comprend déjà un autre, sans limite ou de mêmes limites, ne se répète pas. */
const sansDoublons = (acces) => acces.filter((a, i) => !acces.some((b, j) => i !== j && a.verbes.every((v) => b.verbes.includes(v)) && (!b.limites.length || String(a.limites) === String(b.limites))
  && (j < i || a.verbes.length < b.verbes.length || a.limites.length > b.limites.length)))
  .map((a) => ({ texte: majuscule(enListe(a.verbes)), limites: a.limites }));

const VERBES = [['create', 'crée'], ['update', 'modifie'], ['delete', 'supprime']];
/** Accès d'un rôle à un objet : « Consulte, crée et modifie », puis ses limites. */
function accesLu(L, module, ref, d) {
  const droit = typeof d === 'string' ? { access: d } : estObjet(d) ? d : {};
  if (!['read', 'write'].includes(droit.access)) return null;
  const verbes = ['consulte', ...(droit.access === 'write' ? VERBES.filter(([k]) => droit[k] !== false).map(([, v]) => v) : [])];
  const limites = [];
  if (droit.filter) limites.push(droit.filter.description || (droit.filter.rule && droit.filter.rule !== 'expr' && L.regle(module, String(droit.filter.rule)) !== droit.filter.rule ? `Seulement : ${minuscule(L.regle(module, droit.filter.rule))}` : 'Une partie seulement'));
  const membres = (niveau) => Object.entries(droit.attributes ?? {}).filter(([, n]) => n === niveau).map(([a]) => { const l = L.membre(module, ref, a); return l === a ? libelleParDefaut(a) : l; });
  const [caches, figes] = [membres('none'), droit.access === 'write' ? membres('read') : []];
  if (caches.length) limites.push(`Ne voit pas : ${enumerer(caches)}`);
  if (figes.length) limites.push(`Ne modifie pas : ${enumerer(figes)}`);
  return { verbes, limites };
}

/**
 * Qui fait quoi : les rôles que l'on donne aux personnes, objet par objet. Un rôle qui en réunit plusieurs a une ligne par
 * accès, car leurs limites ne se mélangent pas.
 */
function droitsDuProjet(espace, lire, L, idsObjets) {
  const app = espace.fichiers.get('app.json') ?? {};
  const structures = libellesDesStructures(espace);
  const roles = Object.entries(estObjet(app.roles) ? app.roles : {}).map(([nom, def]) => {
    const parObjet = new Map();
    const notes = [];
    const acces = (id) => { if (!parObjet.has(id)) parObjet.set(id, { acces: [], gestes: [], decide: [] }); return parObjet.get(id); };
    for (const inclus of liste(def?.includes)) {
      const [module, r] = String(inclus).split(':');
      const role = lire(`modules/${module}/roles.json`)?.roles?.[r];
      if (!role) continue;
      const restriction = texteCourtCondition(role.for, structures);
      if (restriction) notes.push(`${majuscule(restriction)} : ${minuscule(L.role(module, r))}.`);
      if (role.scope) notes.push(`Fiches vues en tant que ${guillemets(L.role(module, r))} : ${minuscule(texteCourtPortee(role.scope, lire))}.`);
      for (const [ref, d] of Object.entries(role.entities ?? {})) {
        const lu = accesLu(L, module, ref, d);
        const id = ref.includes(':') ? ref : `${module}:${ref}`;
        if (!lu || !idsObjets.has(id)) continue;
        acces(id).acces.push(lu);
      }
      for (const [fichier, w] of espace.fichiers) {
        if (w?.type !== 'workflow' || !fichier.startsWith(`modules/${module}/features/`)) continue;
        const id = String(w.entity).includes(':') ? w.entity : `${module}:${w.entity}`;
        if (!idsObjets.has(id)) continue;
        for (const t of w.transitions ?? []) if (!t.approval && liste(t.roles).includes(r)) acces(id).gestes.push(t.label ?? t.id);
        for (const c of Object.values(w.approvals ?? {})) if ((c.steps ?? []).some((e) => e.approver?.role === r)) acces(id).decide.push(c.label ?? 'le circuit');
      }
    }
    return { nom, label: def?.label ?? nom, notes: [...new Set(notes)], parObjet };
  });
  const lignes = [...idsObjets].map(([id, label]) => ({
    objet: label,
    cases: roles.map((r) => {
      const c = r.parObjet.get(id);
      return c ? { acces: sansDoublons(c.acces), gestes: [...new Set(c.gestes)], decide: [...new Set(c.decide)] } : null;
    }),
  })).filter((l) => l.cases.some(Boolean));
  return { roles: roles.map(({ label, notes }) => ({ label, notes })), lignes };
}

/** Ce que dit une règle nommée du modèle résolu : son expression en phrase, sinon sa description ; null si rien ne l'explique. */
function regleExpliquee(modele, module, nom, entite) {
  const r = modele?.rules?.[`${module}:${nom}`];
  const expr = r?.kind === 'expr' ? r.expr : r?.kind === 'call' ? { rule: [r.rule, ...(r.with && Object.keys(r.with).length ? [r.with] : [])] } : null;
  const lue = expr ? lireExpression(expr, { modele, entite: `${module}:${entite}`, module, repli: REPLI_EXPRESSION }) : null;
  if (lue && lue !== REPLI_EXPRESSION && lue !== 'pas encore composée') return lue;
  return r?.description ? r.description.replace(/\.$/, '') : null;
}

/**
 * Règles d'un objet : contraintes du domaine, règles de validation, puis les conditions que citent les circuits et les
 * gestes, chacune avec ce qu'elle veut dire : « si Montant élevé » ne se signe pas sans son seuil.
 */
function reglesDeLObjet(espace, L, module, nom, label, modele) {
  const contraintes = liste(espace.fichiers.get(`modules/${module}/domain.json`)?.entities?.[nom]?.constraints).map((c) => majuscule(c.message ?? decrireContrainte(L, module, nom, c)));
  const regles = reglesDeLEntite(espace, module, nom).filter((r) => r.sorte === 'regle').map((r) => {
    const dit = regleExpliquee(modele, module, r.nom, nom);
    const enPhrases = modele?.rules?.[`${module}:${r.nom}`]?.kind === 'toImplement';
    const message = r.message && r.message !== r.texte && !dit?.includes(r.message) ? `${enPhrases ? '. Message :' : ', sinon'} ${guillemets(r.message)}` : '';
    return `${r.texte}${dit && dit !== r.texte ? ` : ${dit}` : ''}${message}`;
  });
  const conditions = liste(espace.fichiers.get(`modules/${module}/module.json`)?.features).flatMap((f) => Object.entries(espace.fichiers.get(`modules/${module}/features/${f}/rules.json`)?.rules ?? {}))
    .filter(([, r]) => r?.usage === 'condition' && (r.entity === nom || r.entity === `${module}:${nom}`))
    .map(([n, r]) => { const dit = regleExpliquee(modele, module, n, nom); return dit ? `${r.label ?? n} : ${dit}` : null; }).filter(Boolean);
  const textes = [...new Set([...contraintes, ...regles, ...conditions])];
  return textes.length ? [{ objet: label, textes }] : [];
}

/** Ce qui manque à une demande du besoin : rien ne la réalise, ou rien ne la prouve ; null quand elle a les deux. */
const manqueDe = (e) => (!liste(e.realizedBy).length && !liste(e.verifiedBy).length ? 'ouverte' : !liste(e.verifiedBy).length ? 'sans-preuve' : null);

/** Le dossier d'un espace ; `modele` (résolu, ou null si le projet a des erreurs) sert à dire les conditions en phrase. */
export function dossierDeLApplication(espace, { modele = null } = {}) {
  const lire = lecteurAvecCatalogue(espace);
  const L = libelles(lire);
  const app = espace.fichiers.get('app.json') ?? {};
  const locaux = liste(app.modules?.local).filter((m) => espace.fichiers.has(`modules/${m}/domain.json`));
  const modules = locaux.map((module) => ({ module, label: L.module(module), ...objetsDuModule(espace, module) })).filter((m) => m.objets.length);
  const ids = new Map(modules.flatMap((m) => m.objets.map((o) => [o.id, o.label])));
  const cycles = cyclesDuProjet(espace, L, modele);
  const droits = droitsDuProjet(espace, lire, L, ids);
  const regles = modules.flatMap((m) => m.objets.flatMap((o) => reglesDeLObjet(espace, L, m.module, o.id.split(':')[1], o.label, modele)));
  const doc = espace.fichiers.get('requirements.json');
  const besoin = { enonce: doc?.statement ?? null, exigences: liste(doc?.requirements).map((e) => ({ id: e.id, texte: e.text, ...(manqueDe(e) ? { manque: manqueDe(e) } : {}) })) };
  const decisions = liste(doc?.assumptions).filter((h) => h.status === 'toConfirm').map((h) => h.text);
  const comptes = { objets: ids.size, circuits: cycles.reduce((n, c) => n + c.circuits.length, 0), roles: droits.roles.length };
  const parts = [[comptes.objets, 'objet'], [comptes.circuits, 'circuit d\'approbation', 'circuits d\'approbation'], [comptes.roles, 'rôle']].filter(([n]) => n).map(([n, ...mots]) => pluriel(n, ...mots));
  return {
    application: { label: app.label ?? app.name ?? 'Application', version: app.version ?? null, description: app.description ?? null },
    chapeau: parts.length ? `L'application compte ${enListe(parts)}.` : 'L\'application ne contient encore rien.',
    comptes, besoin, modules, cycles, droits, regles, decisions,
  };
}
