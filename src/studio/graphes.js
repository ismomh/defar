// Schémas du studio (docs/refonte-studio-defar.md, sections 5 et 7.3) : les blocs et les liens d'une vue du modèle,
// calculés à partir de l'espace, sans position ni couleur (la disposition appartient à la page). Calcul pur : même modèle,
// même schéma.
import { TYPES } from '../comparaison.js';
import { rangEcran } from '../execution/workflow.js';
import { empreinteDocument } from '../empreintes.js';
import { lecteurEspace, libelles } from '../lieux.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { phraseReaction } from '../phrases-primitives.js';
import { resoudre } from '../references.js';
import { libelleParDefaut } from '../resolution.js';
import { entreesDeMenu } from './fiche-application.js';
import { fichiersDe, SORTES_DE_REACTION } from './fiche-automatisme.js';

export class SchemaInconnu extends Error {}

const cleDe = (module, nom) => `${module}:${nom}`;

/** Relations d'un domaine : [{ entite, nom, def, cible: { module, nom } }], celles dont la cible se lit. */
const relationsDe = (domaine, module) => Object.entries(domaine?.entities ?? {}).flatMap(([entite, e]) => Object.entries(e?.relations ?? {})
  .filter(([, d]) => typeof d?.target === 'string').map(([nom, def]) => ({ module, entite, nom, def, cible: resoudre(def.target, module) })));

/**
 * Une relation et son inverse déclarée sont un seul lien : on garde celle qui contient, sinon celle qui porte la
 * référence (« plusieurs vers une »), sinon la première.
 */
function sansInverses(relations) {
  const parCle = new Map(relations.map((r) => [`${cleDe(r.module, r.entite)}.${r.nom}`, r]));
  const rang = (r) => (r.def.composition ? 0 : r.def.kind === 'manyToOne' ? 1 : 2);
  return relations.filter((r) => {
    const autre = [...parCle.values()].find((x) => x !== r && x.module === r.cible.module && x.entite === r.cible.nom && x.cible.module === r.module && x.cible.nom === r.entite
      && (x.nom === r.def.inverse || x.def.inverse === r.nom));
    if (!autre) return true;
    return rang(r) !== rang(autre) ? rang(r) < rang(autre) : relations.indexOf(r) < relations.indexOf(autre);
  });
}

/**
 * Objets d'un module et leurs relations ; les objets d'un autre module qu'ils citent, ou qui les citent, sont des
 * voisins (`voisin: true`), sans leurs attributs. `modules` : ce qu'une relation nouvelle peut viser, module par module,
 * et ce qui manquerait pour l'atteindre (dépendance à déclarer, objet à mettre à disposition).
 */
function schemaDesObjets(espace, module) {
  const lire = lecteurAvecCatalogue(espace);
  const app = espace.fichiers.get('app.json') ?? {};
  const locaux = app.modules?.local ?? [];
  const domaine = espace.fichiers.get(`modules/${module}/domain.json`);
  const L = libelles(lire);
  const objet = (m, nom) => {
    const e = lire(`modules/${m}/domain.json`)?.entities?.[nom];
    const label = e?.label?.singular ?? nom;
    return { module: m, nom, label, pluriel: e?.label?.plural ?? label };
  };
  const ici = relationsDe(domaine, module);
  const entrantes = locaux.filter((m) => m !== module).flatMap((m) => relationsDe(espace.fichiers.get(`modules/${m}/domain.json`), m).filter((r) => r.cible.module === module));
  const noeuds = Object.entries(domaine?.entities ?? {}).map(([nom, e]) => ({
    id: cleDe(module, nom), ...objet(module, nom),
    ...(e?.referenceList ? { liste: true } : {}),
    attributs: Object.entries(e?.attributes ?? {}).map(([n, d]) => ({
      nom: n, label: d?.label ?? libelleParDefaut(n), type: ['enum', 'reference'].includes(d?.type) ? 'liste' : L.typeDe(module, d ?? {}, TYPES),
      ...(d?.required ? { obligatoire: true } : {}), ...(d?.computed ? { calcule: true } : {}), ...(d?.sequence ? { numero: true } : {}), ...(e.display === n ? { affichage: true } : {}),
    })),
  }));
  const vus = new Set(noeuds.map((n) => n.id));
  const voisin = (m, nom) => {
    const id = cleDe(m, nom);
    if (vus.has(id)) return;
    vus.add(id);
    noeuds.push({ id, ...objet(m, nom), voisin: true, moduleLabel: L.module(m), attributs: [] });
  };
  for (const r of ici) voisin(r.cible.module, r.cible.nom);
  for (const r of entrantes) voisin(r.module, r.entite);
  const liens = sansInverses([...ici, ...entrantes]).map((r) => ({
    id: `${cleDe(r.module, r.entite)}.${r.nom}`, source: cleDe(r.module, r.entite), cible: cleDe(r.cible.module, r.cible.nom),
    module: r.module, entite: r.entite, nom: r.nom, label: r.def.label ?? libelleParDefaut(r.nom), sorte: r.def.kind,
    ...(r.def.composition ? { composition: true } : {}), ...(r.def.required ? { obligatoire: true } : {}),
  }));
  const dependances = new Set((espace.fichiers.get(`modules/${module}/module.json`)?.dependsOn ?? []).map((d) => d?.module));
  const cibles = (m, version) => {
    const exposees = lire(`modules/${m}/module.json`)?.exports?.entities ?? {};
    const noms = Object.keys(lire(`modules/${m}/domain.json`)?.entities ?? {});
    // Qui voit chaque objet du module : relier deux objets propose d'ouvrir le second à qui voit le premier.
    const roles = m === module ? Object.entries(lire(`modules/${m}/roles.json`)?.roles ?? {}) : [];
    const voient = (n) => roles.filter(([, r]) => { const d = r?.entities?.[n]; return (typeof d === 'string' ? d : d?.access ?? 'none') !== 'none'; }).map(([r]) => r);
    return {
      module: m, label: L.module(m), ...(version === undefined ? {} : { catalogue: true, version }),
      ...(m === module || dependances.has(m) ? {} : { aDeclarer: true }),
      // Un module du catalogue ne se modifie pas d'ici : seuls ses objets mis à disposition s'offrent.
      objets: noms.filter((n) => version === undefined || n in exposees).map((n) => { const { module: _m, ...o } = objet(m, n); return { ...o, ...(m === module ? { lecteurs: voient(n) } : n in exposees ? {} : { aExposer: true }) }; }),
    };
  };
  const modules = [...[module, ...locaux.filter((m) => m !== module)].map((m) => cibles(m)), ...(app.modules?.catalog ?? []).map((c) => cibles(c.name, c.version ?? null))].filter((m) => m.objets.length);
  return { noeuds, liens, modules };
}

/** Composants dont un clic mène à un écran (`screen`) : un bouton qui crée ou qui ouvre, une ligne, un élément de calendrier. */
const GESTES = { table: 'Ouvrir une ligne', list: 'Ouvrir une ligne', calendar: 'Ouvrir un élément' };
function ouvrants(contenu, base = '/content') {
  if (!Array.isArray(contenu)) return [];
  return contenu.flatMap((n, i) => {
    if (!n || typeof n !== 'object' || Array.isArray(n)) return [];
    const [cle] = Object.keys(n);
    const type = cle.replace(/^wf-/, '');
    const corps = n[cle];
    if (!corps || typeof corps !== 'object' || Array.isArray(corps)) return [];
    const pointeur = `${base}/${i}`;
    const bouton = type === 'button' && corps.transition === undefined && [undefined, 'create'].includes(corps.operation);
    // Une synthèse et les lignes d'une autre liste n'ouvrent rien d'elles-mêmes : seulement quand un écran est écrit.
    const ouvre = corps.screen !== undefined || bouton || (type in GESTES && corps.measure === undefined);
    const label = (type === 'button' && typeof corps.content === 'string' && corps.content) || GESTES[type] || corps.label || 'Ouvrir';
    return [
      ...(ouvre ? [{ pointeur, type, label, ...(typeof corps.screen === 'string' ? { vers: corps.screen } : {}) }] : []),
      ...ouvrants(corps.content, `${pointeur}/${type}/content`),
      ...Object.entries(corps.slots && typeof corps.slots === 'object' ? corps.slots : {}).flatMap(([s, v]) => ouvrants(v, `${pointeur}/${type}/slots/${s}`)),
    ];
  });
}

/**
 * Parcours des écrans d'un module : ses écrans, et ce qui mène de l'un à l'autre. `menu` : les groupes du menu qui
 * l'ouvrent ; `suivi` : il montre les fiches d'un objet soumis à une approbation ou à des messages, donc « Mes tâches » et
 * les notifications l'ouvrent ; `isole` : ni l'un ni l'autre, et aucun écran atteint n'y mène. `gestes` : les composants
 * qui peuvent ouvrir un écran, y compris ceux qui n'en ouvrent pas encore.
 */
function schemaDesEcrans(espace, module) {
  const L = libelles(lecteurEspace(espace));
  const prefixe = `modules/${module}/features/`;
  const menus = new Map(entreesDeMenu(espace).filter((e) => e.module === module).map((e) => [e.cle, e.groupes]));
  const ouvertsParMenu = new Map();
  const suivis = new Set();
  const documents = [];
  for (const [fichier, doc] of espace.fichiers) {
    if (!fichier.startsWith(prefixe) || !doc) continue;
    const [, , , fonctionnalite, dossier, nom] = fichier.split('/');
    if (dossier === 'feature.json') for (const e of doc.menu ?? []) ouvertsParMenu.set(e.screen, [...(ouvertsParMenu.get(e.screen) ?? []), ...(menus.get(`${module}:${e.id}`) ?? [])]);
    else if (dossier === 'screens') documents.push({ fonctionnalite, nom: nom.slice(0, -5), doc });
    else if (doc.type === 'workflow' && (Object.keys(doc.approvals ?? {}).length || JSON.stringify(doc.transitions ?? []).includes('"notify"'))) suivis.add(doc.entity);
  }
  // L'écran d'un enregistrement ouvert de l'extérieur : le mieux placé de son objet (rangEcran, src/execution/workflow.js).
  const suivi = new Set([...suivis].map((e) => documents.filter((d) => d.doc.entity === e).sort((a, b) => rangEcran(a.doc) - rangEcran(b.doc))[0]?.nom).filter(Boolean));
  const parId = new Map(documents.map((d) => [d.doc.id ?? d.nom, d.nom]));
  const liens = [];
  const noeuds = documents.map(({ fonctionnalite, nom, doc }) => {
    const gestes = ouvrants(doc.content);
    for (const g of gestes) {
      const cible = parId.get(g.vers);
      if (cible && cible !== nom) liens.push({ id: `${cleDe(module, nom)}#${g.pointeur}`, source: cleDe(module, nom), cible: cleDe(module, cible), label: g.label, type: g.type, pointeur: g.pointeur });
    }
    return {
      id: cleDe(module, nom), module, fonctionnalite, nom, label: doc.title ?? nom, fonctionnaliteLabel: L.fonctionnalite(module, fonctionnalite), modele: doc.template ?? null, entite: typeof doc.entity === 'string' ? doc.entity : null,
      menu: [...new Set(ouvertsParMenu.get(doc.id ?? nom) ?? [])], ...(suivi.has(nom) ? { suivi: true } : {}),
      gestes,
    };
  });
  const atteints = new Set(noeuds.filter((n) => n.menu.length || n.suivi).map((n) => n.id));
  for (let avant = -1; avant !== atteints.size;) { avant = atteints.size; for (const l of liens) if (atteints.has(l.source)) atteints.add(l.cible); }
  return { noeuds: noeuds.map((n) => (atteints.has(n.id) ? n : { ...n, isole: true })), liens };
}

const FAITS = { created: 'créé', updated: 'modifié', deleted: 'supprimé' };

/**
 * Chaîne des automatismes d'un module : ce qui déclenche chaque événement (transition, traitement planifié, enregistrement
 * créé, modifié ou supprimé), et ce qui se fait alors (réaction), avec les événements qu'une réaction signale à son tour :
 * issue d'un appel, ou transition qu'elle franchit. Un événement d'un autre module que celui-ci écoute, et une réaction
 * d'un autre module aux événements de celui-ci, sont des voisins (`voisin: true`).
 */
function schemaDesAutomatismes(espace, module) {
  const lire = lecteurAvecCatalogue(espace);
  const L = libelles(lire);
  const locaux = (espace.fichiers.get('app.json')?.modules?.local ?? []);
  const noeuds = new Map();
  const liens = [];
  const poser = (n) => { if (!noeuds.has(n.id)) noeuds.set(n.id, { ...n, ...(n.module === module ? {} : { voisin: true, moduleLabel: L.module(n.module) }) }); return n.id; };
  const relier = (source, cible, sorte) => liens.push({ id: `${source}>${cible}:${sorte}`, source, cible, sorte });
  const evenement = (m, nom) => {
    const def = lire(`modules/${m}/events.json`)?.events?.[nom];
    return poser({ id: `evenement:${cleDe(m, nom)}`, sorte: 'evenement', module: m, nom, label: def?.label ?? nom, ...(def?.entity ? { entite: def.entity, entiteLabel: L.entite(m, def.entity) } : {}), ...(def?.external ? { externe: true } : {}), ...(def ? {} : { absent: true }) });
  };
  const fichiers = fichiersDe(espace, module);
  const transitions = fichiers.filter((x) => x.doc.type === 'workflow').flatMap((x) => (x.doc.transitions ?? []).map((t) => ({ t, fonctionnalite: x.fonctionnalite, cycle: x.nom, entite: x.doc.entity, signale: (t.onComplete ?? []).map((a) => a?.emit).filter(Boolean) })));
  const transition = ({ t, fonctionnalite, cycle }) => poser({ id: `transition:${module}:${fonctionnalite}/${cycle}/${t.id}`, sorte: 'transition', module, fonctionnalite, cycle, nom: t.id, label: t.label ?? t.id });

  for (const [nom, def] of Object.entries(espace.fichiers.get(`modules/${module}/events.json`)?.events ?? {})) {
    const id = evenement(module, nom);
    if (!def?.lifecycle || !def.entity) continue;
    const champs = (def.lifecycle.fields ?? []).map((c) => L.membre(module, def.entity, c));
    relier(poser({ id: `enregistrement:${module}:${def.entity}/${def.lifecycle.on}/${(def.lifecycle.fields ?? []).join('+')}`, sorte: 'enregistrement', module, nom: def.entity, label: L.entite(module, def.entity), fait: FAITS[def.lifecycle.on] ?? def.lifecycle.on, ...(champs.length ? { champs } : {}) }), id, 'declenche');
  }
  for (const x of transitions) for (const e of x.signale) relier(transition(x), evenement(module, e), 'declenche');
  for (const { fonctionnalite, nom, doc } of fichiers) {
    if (typeof doc.emit !== 'string') continue;
    relier(poser({ id: `automatisme:${module}:${fonctionnalite}/${nom}`, sorte: 'automatisme', module, fonctionnalite, nom, label: doc.label ?? nom }), evenement(module, doc.emit), 'declenche');
  }
  for (const m of [module, ...locaux.filter((x) => x !== module)]) {
    for (const { fonctionnalite, nom, doc } of m === module ? fichiers : fichiersDe(espace, m)) {
      if (nom !== 'subscriptions') continue;
      for (const s of doc.subscriptions ?? []) {
        const source = resoudre(s.event, m);
        if (!source || (m !== module && source.module !== module)) continue;
        const [cle] = Object.keys(s.reaction ?? {});
        const phrase = phraseReaction(espace, m, s, 3);
        const service = cle === 'callService' ? fichiersDe(espace, m).find((x) => x.nom === s.reaction.callService.service) : null;
        const id = poser({
          id: `reaction:${m}:${s.id}`, sorte: 'reaction', module: m, fonctionnalite, nom: s.id, label: phrase.charAt(0).toUpperCase() + phrase.slice(1), fait: SORTES_DE_REACTION[cle] ?? cle,
          ...(service ? { service: { fonctionnalite: service.fonctionnalite, nom: service.nom, label: service.doc.label ?? service.nom } } : {}),
        });
        relier(evenement(source.module, source.nom), id, 'reagit');
        if (m !== module) continue;
        const { onSuccess, onFailure } = s.reaction?.callService ?? {};
        if (onSuccess?.emit) relier(id, evenement(m, onSuccess.emit), 'succes');
        if (onFailure?.emit) relier(id, evenement(m, onFailure.emit), 'echec');
        // Une transition franchie par le système ne se montre que si elle signale un événement à son tour.
        const entite = lire(`modules/${source.module}/events.json`)?.events?.[source.nom]?.entity;
        const x = cle === 'transition' && transitions.find((y) => y.t.id === s.reaction.transition && y.entite === entite && y.signale.length);
        if (x) relier(id, transition(x), 'avance');
      }
    }
  }
  return { noeuds: [...noeuds.values()], liens: [...new Map(liens.map((l) => [l.id, l])).values()] };
}

/**
 * Carte du projet : ses modules, avec ce qu'ils contiennent, et ceux du catalogue qu'il emploie (`voisin: true`). Un lien
 * va d'un module à celui dont il dépend ; `usages` dit par où il s'en sert (relations, messages écoutés). Une dépendance
 * déclarée sans aucun de ces usages garde son lien, `usages` vide : elle peut servir à un droit, une règle ou un cycle.
 */
function schemaDesModules(espace) {
  const lire = lecteurAvecCatalogue(espace);
  const L = libelles(lire);
  const app = espace.fichiers.get('app.json') ?? {};
  const locaux = (app.modules?.local ?? []).filter((m) => lire(`modules/${m}/module.json`));
  const compte = (o) => Object.keys(o ?? {}).length;
  const noeuds = locaux.map((module) => {
    const prefixe = `modules/${module}/features/`;
    const siens = [...espace.fichiers.keys()].filter((f) => f.startsWith(prefixe));
    const doc = lire(`modules/${module}/module.json`);
    return {
      id: module, module, label: L.module(module), ...(doc.description ? { description: doc.description } : {}),
      objets: compte(lire(`modules/${module}/domain.json`)?.entities),
      fonctionnalites: siens.filter((f) => f.endsWith('/feature.json')).length, ecrans: siens.filter((f) => f.split('/')[4] === 'screens').length,
    };
  });
  for (const c of app.modules?.catalog ?? []) noeuds.push({ id: c.name, module: c.name, label: L.module(c.name), voisin: true, ...(c.version ? { version: c.version } : {}) });
  const connus = new Set(noeuds.map((n) => n.id));
  const liens = locaux.flatMap((module) => {
    const usages = new Map((lire(`modules/${module}/module.json`).dependsOn ?? []).map((d) => [d?.module, { relations: [], messages: [] }]));
    const noter = (cible, sorte, texte) => {
      if (!cible || cible === module || !connus.has(cible)) return;
      if (!usages.has(cible)) usages.set(cible, { relations: [], messages: [] });
      const l = usages.get(cible)[sorte];
      if (!l.includes(texte)) l.push(texte);
    };
    for (const r of relationsDe(lire(`modules/${module}/domain.json`), module)) noter(r.cible?.module, 'relations', `${L.entite(module, r.entite)} : ${r.def.label ?? libelleParDefaut(r.nom)}`);
    for (const { nom, doc } of fichiersDe(espace, module)) {
      if (nom !== 'subscriptions') continue;
      for (const s of doc.subscriptions ?? []) { const e = resoudre(s.event, module); if (e) noter(e.module, 'messages', lire(`modules/${e.module}/events.json`)?.events?.[e.nom]?.label ?? e.nom); }
    }
    return [...usages].filter(([cible]) => connus.has(cible)).map(([cible, u]) => ({ id: `${module}>${cible}`, source: module, cible, usages: u }));
  });
  return { noeuds, liens };
}

const VUES = { objets: schemaDesObjets, ecrans: schemaDesEcrans, automatismes: schemaDesAutomatismes };
/** Schéma d'une vue : { empreinte, noeuds, liens, … }. Jette SchemaInconnu pour une vue ou un module qui n'existe pas. */
export function schemaDuModele(espace, { vue, module }) {
  if (vue === 'modules') { const schema = schemaDesModules(espace); return { vue, empreinte: empreinteDocument(schema), ...schema }; }
  if (!Object.hasOwn(VUES, vue ?? '')) throw new SchemaInconnu(`vue de schéma inconnue : ${vue ?? 'aucune'} (${[...Object.keys(VUES), 'modules'].join(', ')})`);
  if (!module || !lecteurEspace(espace)(`modules/${module}/module.json`)) throw new SchemaInconnu(`module inconnu : ${module ?? 'aucun'}`);
  const schema = VUES[vue](espace, module);
  return { vue, module, empreinte: empreinteDocument(schema), ...schema };
}
