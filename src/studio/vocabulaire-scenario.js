// Ce qu'on peut dire dans l'étape d'un scénario (docs/conception-ecrans-scenarios.md, section 6) : qui agit, les objets
// d'un module et de ses dépendances avec leurs champs, leurs actions et leurs enregistrements d'essai, les avis et les
// raisons d'un refus. Lecture seule, servie à la page par GET /api/scenarios/vocabulaire ; les scénarios n'y sont pas.
import { libelleParDefaut } from '../resolution.js';
import { resoudre } from '../references.js';
import { decrireContrainte } from '../comparaison.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { libelles } from '../lieux.js';
import { champsDe, enregistrementsDe, nommant, objetsDuJeuDEssai } from './fiche-application.js';
import { lexiqueDuScenario, RAISONS_DE_REFUS } from './phrases-scenario.js';

const objet = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const SIMPLES = new Set(['manyToOne', 'oneToOne']);

/** Membres dont un scénario peut attendre la valeur : ceux de l'objet (calculés et état compris), puis un cran plus loin. */
function membresDe(lire, module, nom, champs) {
  const definition = (m, n) => lire(`modules/${m}/domain.json`)?.entities?.[n];
  const attributs = (m, n) => Object.entries(objet(definition(m, n)?.attributes)).filter(([, a]) => !['file', 'image'].includes(a?.type) && !a?.renderOnly);
  const codes = (m, ref) => {
    const e = resoudre(ref, m);
    const liste = lire(`modules/${e.module}/domain.json`)?.enums?.[e.nom];
    return (Array.isArray(liste) ? liste.map((x) => ({ code: x })) : liste?.values ?? []).map((v) => ({ valeur: v.code, libelle: v.label ?? v.code }));
  };
  const membre = (m, a, d) => ({ nom: a, label: d.label ?? libelleParDefaut(a), type: d.type, ...(d.type === 'enum' ? { options: codes(m, d.enum) } : {}) });
  const parNom = new Map(champs.map((c) => [c.nom, c]));
  // Une relation (ou une référence) reprend le champ de saisie, avec ses choix ; `champ` évite de les servir deux fois.
  const propres = attributs(module, nom).map(([a, d]) => (d.type === 'reference' ? { nom: a, champ: a } : membre(module, a, d)));
  const relations = Object.entries(objet(definition(module, nom)?.relations)).filter(([, r]) => SIMPLES.has(r?.kind));
  const plusLoin = relations.flatMap(([r, d]) => {
    const t = resoudre(String(d.target ?? ''), module);
    return attributs(t.module, t.nom).filter(([, a]) => a.type !== 'reference').map(([a, x]) => ({ ...membre(t.module, a, x), nom: `${r}.${a}`, label: `${d.label ?? libelleParDefaut(r)} › ${x.label ?? libelleParDefaut(a)}` }));
  });
  return [...propres, ...relations.filter(([r]) => parNom.has(r)).map(([r]) => ({ nom: r, champ: r })), ...plusLoin];
}

/** Refus propres à un objet : ses contraintes, sous le code que rend l'application, puis les règles qui le contrôlent. */
function refusDe(L, module, nom, definition, regles) {
  const parCode = new Map();
  for (const c of definition?.constraints ?? []) parCode.set(c.rule, [...(parCode.get(c.rule) ?? []), (c.message ?? decrireContrainte(L, module, nom, c)).replace(/\.$/, '')]);
  return [...[...parCode].map(([valeur, phrases]) => ({ valeur, libelle: phrases.join(', ou ') })), ...regles];
}

/**
 * Vocabulaire des étapes d'un scénario du module : { personas, objets, avis, raisons, noms }.
 * `personas` : [{ valeur, libelle, roles (rôles du module qu'elle porte) }] ; `objets` : [{ ref (tel qu'il s'écrit dans le scénario), cle, label, champs, membres, transitions, enregistrements, refus (raisons propres à l'objet) }] ;
 * `noms` : tous les noms donnés par le jeu d'essai, pour qu'une étape n'en reprenne pas un.
 */
export function vocabulaireDuScenario(espace, module) {
  const lire = lecteurAvecCatalogue(espace);
  const x = lexiqueDuScenario(espace, module);
  const dependances = (lire(`modules/${module}/module.json`)?.dependsOn ?? []).map((d) => d?.module);
  const modules = [module, ...dependances];
  const tous = objetsDuJeuDEssai(espace);
  const transitions = new Map();
  const etats = new Map(); // objet → attribut qui porte son état : il ne se saisit pas, sauf pour vérifier le refus
  for (const [f, d] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\//.exec(f)?.[1];
    if (d?.type !== 'workflow' || typeof d.entity !== 'string' || !modules.includes(m)) continue;
    const e = resoudre(d.entity, m);
    const cle = `${e.module}:${e.nom}`;
    if (typeof d.stateField === 'string') etats.set(cle, d.stateField);
    transitions.set(cle, [...(transitions.get(cle) ?? []), ...(d.transitions ?? []).filter((t) => t?.id && !t.system).map((t) => ({ valeur: t.id, libelle: t.label ?? libelleParDefaut(t.id) }))]);
  }
  const L = libelles(lire);
  const cleDe = (ref) => { const e = resoudre(ref, module); return `${e.module}:${e.nom}`; };
  // Les raisons d'un refus : celles du moteur, puis les règles nommées qui contrôlent ou conditionnent. Une règle qui porte
  // sur un objet ne se propose que pour lui : une raison sans rapport ferait un scénario qui échoue toujours.
  const regles = [...espace.fichiers].filter(([f]) => f.startsWith(`modules/${module}/features/`) && f.endsWith('/rules.json'))
    .flatMap(([, d]) => Object.entries(objet(d?.rules)).filter(([, r]) => ['validation', 'condition'].includes(r?.usage)).map(([n, r]) => ({ valeur: n, libelle: `la règle « ${x.regle(n)} » n'est pas respectée`, objet: r.entity ? cleDe(r.entity) : null })));
  const noms = [];
  const objets = tous.map((o) => {
    const def = lire(`modules/${o.module}/domain.json`)?.entities?.[o.nom];
    const lignes = enregistrementsDe(espace, o.module, o.nom).map((e) => e.valeurs);
    for (const v of lignes) if (v._ref) noms.push(v._ref);
    if (!modules.includes(o.module)) return null;
    const ref = o.module === module ? o.nom : `${o.module}:${o.nom}`;
    const champs = champsDe(espace, lire, o.module, o.nom, { cibles: true }).map((c) => (c.nom === etats.get(`${o.module}:${o.nom}`) ? { ...c, etat: true } : c));
    const enregistrements = lignes.flatMap((v) => {
      const cle = def?.key ? v[def.key] : undefined;
      const valeur = v._ref ?? (cle !== undefined ? { entity: ref, key: cle } : null);
      return valeur === null ? [] : [{ valeur, libelle: String(v[nommant(def)] ?? cle ?? v._ref) }];
    });
    return { ref, cle: `${o.module}:${o.nom}`, label: o.label, champs, membres: membresDe(lire, o.module, o.nom, champs), transitions: transitions.get(`${o.module}:${o.nom}`) ?? [], enregistrements, refus: refusDe(L, o.module, o.nom, def, regles.filter((r) => r.objet === `${o.module}:${o.nom}`).map(({ objet: _o, ...r }) => r)) };
  }).filter(Boolean);
  const avis = Object.entries(objet(lire(`modules/${module}/notifications.json`)?.notifications)).map(([n]) => ({ valeur: n, libelle: x.notification(n) }));
  // Les rôles du module que donne chaque personne : la page propose qui peut faire une action.
  const applicatifs = objet(lire('app.json')?.roles);
  const rolesDe = (p) => [...new Set((p?.roles ?? []).flatMap((r) => applicatifs[r]?.includes ?? []).filter((r) => r.startsWith(`${module}:`)).map((r) => r.slice(module.length + 1)))];
  return {
    personas: Object.entries(objet(lire('trial.json')?.personas)).map(([p, d]) => ({ valeur: p, libelle: x.persona(p), roles: rolesDe(d) })),
    objets, noms,
    avis: [...['approval-requested', 'approval-reminder'].map((v) => ({ valeur: v, libelle: x.notification(v) })), ...avis],
    raisons: [...RAISONS_DE_REFUS, ...regles.filter((r) => !r.objet).map(({ objet: _o, ...r }) => r), { valeur: true, libelle: 'quelle que soit la raison' }],
  };
}
