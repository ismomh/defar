// Choix des surfaces de saisie de l'étape 8 du chantier 13 (docs/conception-edition-directe.md, sections 6, 7 et 14) :
// composants d'un écran (arbre aplati, avec leur pointeur et le composant attendu de chacun), chemins qu'un champ
// peut lier (y compris à travers une relation), membres d'un objet avec leur type (phrase guidée), règles de la
// bibliothèque qu'un module peut appeler avec leurs paramètres (plateforme, puis modules dont il dépend). Rien n'est
// inventé : ce qui ne se lit pas est omis ; les fiches (fiches.js) portent ces choix, jamais montrés tels quels.
import { libelles } from '../lieux.js';
import { libelleParDefaut } from '../resolution.js';
import { resoudre } from '../references.js';
import { REGLES_PLATEFORME } from '../regles.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { decomposer } from '../maquettes/ecran.js';
import { nomDeRegle, objetPourUnEcran } from '../gabarits-ecran.js';
import { readFileSync } from 'node:fs';

const REGISTRE = JSON.parse(readFileSync(new URL('../wf-registre.json', import.meta.url), 'utf8'));

/** Libellés des règles de la plateforme, dans les mots de l'analyste. */
const LIBELLES_PLATEFORME = { currentUser: 'L\'utilisateur connecté', roleMembers: 'Les membres d\'un rôle' };

const valeursDeListe = (d) => (Array.isArray(d) ? d.map((c) => ({ code: String(c), label: String(c) })) : (d?.values ?? []).map((v) => ({ code: v?.code, label: v?.label ?? v?.code })));

/**
 * Membres d'un objet (attributs puis relations) avec leur type, et les valeurs d'une liste : [{ nom, label, type,
 * valeurs? }]. `ref` : nom de l'entité dans le module, ou « module:Entité ». Vide si l'entité ne se lit pas.
 */
export function membresDeLEntite(espace, module, ref) {
  if (typeof ref !== 'string' || !ref) return [];
  const lc = lecteurAvecCatalogue(espace);
  const e = resoudre(ref, module);
  const def = lc(`modules/${e.module}/domain.json`)?.entities?.[e.nom];
  if (!def) return [];
  const attributs = Object.entries(def.attributes ?? {}).map(([nom, d]) => {
    const liste = d?.type === 'enum' && typeof d.enum === 'string' ? resoudre(d.enum, e.module) : null;
    const valeurs = liste ? valeursDeListe(lc(`modules/${liste.module}/domain.json`)?.enums?.[liste.nom]) : null;
    return { nom, label: d?.label ?? libelleParDefaut(nom), type: d?.type ?? null, ...(valeurs?.length ? { valeurs } : {}) };
  });
  const relations = Object.entries(def.relations ?? {}).map(([nom, d]) => ({ nom, label: d?.label ?? libelleParDefaut(nom), type: 'relation' }));
  return [...attributs, ...relations];
}

/**
 * Chemins qu'un champ d'écran peut lier (section 7) : les attributs de l'objet de l'écran, ses relations vers un seul
 * élément, et les attributs de l'objet qu'elles visent (`salle.nom`) : [{ chemin, label }].
 */
export function cheminsDeLEcran(espace, module, ref) {
  if (typeof ref !== 'string' || !ref) return [];
  const lc = lecteurAvecCatalogue(espace);
  const L = libelles(lc);
  const e = resoudre(ref, module);
  const def = lc(`modules/${e.module}/domain.json`)?.entities?.[e.nom];
  if (!def) return [];
  const sortie = Object.entries(def.attributes ?? {}).map(([nom, d]) => ({ chemin: nom, label: d?.label ?? libelleParDefaut(nom) }));
  for (const [nom, d] of Object.entries(def.relations ?? {})) {
    if (d?.kind !== 'manyToOne' && d?.kind !== 'oneToOne') continue;
    const label = d.label ?? libelleParDefaut(nom);
    sortie.push({ chemin: nom, label });
    if (typeof d.target !== 'string') continue;
    const t = resoudre(d.target, e.module);
    const cible = lc(`modules/${t.module}/domain.json`)?.entities?.[t.nom];
    for (const [a, x] of Object.entries(cible?.attributes ?? {})) sortie.push({ chemin: `${nom}.${a}`, label: `${label} › ${x?.label ?? libelleParDefaut(a)}`, via: L.entite(t.module, t.nom) });
  }
  return sortie;
}

/**
 * Champs qu'un en-tête de fiche peut montrer (docs/conception-en-tete-de-fiche.md) : les attributs et relations de
 * l'objet qui se lisent en une ligne, et les chemins à travers une relation qu'il montre déjà (écrits par l'assistant) ;
 * `marque` : un « oui ou non », seul admis parmi les marques.
 */
export function cheminsDeLEnTete(espace, module, ref, header) {
  const lc = lecteurAvecCatalogue(espace);
  const e = resoudre(ref, module);
  const domaine = (x) => lc(`modules/${x.module}/domain.json`)?.entities?.[x.nom];
  const attributs = domaine(e)?.attributes ?? {};
  const propres = cheminsDeLEcran(espace, module, ref).filter(({ chemin }) => !chemin.includes('.')).flatMap(({ chemin, label }) => {
    const a = attributs[chemin];
    return a && (a.type === 'file' || a.type === 'image' || a.multiline) ? [] : [{ chemin, label, marque: a?.type === 'boolean' }];
  });
  const libelleDe = (chemin) => {
    let ici = e;
    return chemin.split('.').map((nom) => {
      const def = ici && domaine(ici);
      const membre = def?.relations?.[nom] ?? def?.attributes?.[nom];
      const cible = def?.relations?.[nom]?.target;
      const label = membre?.label ?? libelleParDefaut(nom);
      ici = typeof cible === 'string' ? resoudre(cible, ici.module) : null;
      return label;
    }).join(' › ');
  };
  const montres = [header?.reference, ...(header?.subtitle ?? []), ...(header?.values ?? [])].filter((c) => typeof c === 'string' && c.includes('.'));
  return [...propres, ...[...new Set(montres)].map((chemin) => ({ chemin, label: libelleDe(chemin), marque: false }))];
}

/** Paramètres d'une règle en champs : [{ nom, description, requis, champ }]. */
const parametresDe = (params) => Object.entries(params ?? {}).map(([nom, p]) => ({ nom, description: p?.description ?? null, requis: p?.required === true, champ: p?.field === true }));

/**
 * Règles de la bibliothèque qu'un module peut appeler (section 6, « Règle ») : celles de la plateforme, puis celles
 * qu'exportent les modules dont il dépend (rh-socle:managerOf, business-lifecycle:awaitingDecision), avec leur usage
 * et leurs paramètres : [{ ref, label, usage, source, description, params }].
 */
export function bibliothequeDuModule(espace, module) {
  const lc = lecteurAvecCatalogue(espace);
  const sortie = Object.entries(REGLES_PLATEFORME).map(([nom, d]) => ({ ref: nom, label: LIBELLES_PLATEFORME[nom] ?? nom, usage: d.usage, source: null, description: d.description ?? null, params: parametresDe(d.params) }));
  const vus = new Set();
  for (const dep of lc(`modules/${module}/module.json`)?.dependsOn ?? []) {
    const m = dep?.module;
    if (typeof m !== 'string' || vus.has(m)) continue;
    vus.add(m);
    const desc = lc(`modules/${m}/module.json`);
    for (const r of desc?.exports?.rules ?? []) {
      const def = (desc.features ?? []).map((f) => lc(`modules/${m}/features/${f}/rules.json`)?.rules?.[r]).find(Boolean);
      if (def) sortie.push({ ref: `${m}:${r}`, label: def.label ?? r, usage: def.usage ?? null, source: m, description: def.description ?? null, params: parametresDe(def.params) });
    }
  }
  return sortie;
}

/**
 * Approbateurs qu'une règle du catalogue trouve à partir d'une personne de l'objet (« le responsable hiérarchique de
 * Demandeur ») : [{ label, rule, with, existante }]. `existante` : la règle du module qui le dit déjà.
 */
export function responsablesDe(espace, module, entite, personnes) {
  const regles = [...espace.fichiers].filter(([f]) => f.startsWith(`modules/${module}/features/`) && f.endsWith('/rules.json')).flatMap(([, d]) => Object.entries(d?.rules ?? {}));
  return bibliothequeDuModule(espace, module).filter((r) => r.source && r.usage === 'approver').flatMap((r) => {
    const requis = r.params.filter((p) => p.requis);
    if (requis.length !== 1 || requis[0].champ) return [];
    return personnes.map((p) => {
      const avec = { [requis[0].nom]: { var: p.nom } };
      const existante = regles.find(([, d]) => d?.usage === 'approver' && d.entity === entite && d.rule === r.ref && JSON.stringify(d.with) === JSON.stringify(avec))?.[0];
      return { label: `${r.label} : ${p.label}`, rule: r.ref, with: avec, ...(existante ? { existante } : {}) };
    });
  });
}

/**
 * Écrans de saisie de l'objet d'un cycle, avec la place où poser un bouton du cycle : juste après les boutons déjà là,
 * sinon à la fin. [{ nom, titre, fonctionnalite, transitions (celles qu'un bouton montre), place }].
 */
export function ecransDuCycle(espace, module, entite) {
  const sortie = [];
  for (const [fichier, doc] of espace.fichiers) {
    const m = new RegExp(`^modules/${module}/features/([^/]+)/screens/([^/]+)\\.json$`).exec(fichier);
    if (!m || !['form', 'masterDetail'].includes(doc?.template) || typeof doc.entity !== 'string') continue;
    const o = resoudre(doc.entity, module);
    if (o.module !== module || o.nom !== entite) continue;
    const transitions = [];
    let place = null;
    const lire = (liste, parent, slot) => (Array.isArray(liste) ? liste : []).forEach((n, i) => {
      const type = n && typeof n === 'object' ? Object.keys(n)[0] : null;
      const corps = type && n[type];
      if (!corps || typeof corps !== 'object') return;
      const ici = `${parent ? parent.pointeur : ''}/${parent ? `${Object.keys(parent.noeud)[0]}/` : ''}${slot ? `slots/${slot}` : 'content'}/${i}`;
      if (type === 'button' && corps.transition) transitions.push(corps.transition);
      if (type === 'button' && (corps.transition || corps.operation === 'save')) place = { position: i + 1, ...(parent ? { parent: parent.pointeur, parentAttendu: parent.noeud } : {}), ...(slot ? { slot } : {}) };
      const moi = { pointeur: ici, noeud: n };
      lire(corps.content, moi);
      for (const s of Object.keys(corps.slots ?? {})) lire(corps.slots[s], moi, s);
    });
    lire(doc.content, null);
    sortie.push({ nom: m[2], titre: doc.title ?? m[2], fonctionnalite: m[1], transitions, place: place ?? { position: (doc.content ?? []).length } });
  }
  return sortie;
}

/** Règle appelée par une règle de bibliothèque : l'entrée de la bibliothèque, ou celle d'une règle du module. */
export function regleAppelee(espace, module, ref) {
  if (typeof ref !== 'string') return null;
  const b = bibliothequeDuModule(espace, module).find((x) => x.ref === ref);
  if (b) return b;
  const lc = lecteurAvecCatalogue(espace);
  const r = resoudre(ref, module);
  const desc = lc(`modules/${r.module}/module.json`);
  const def = (desc?.features ?? []).map((f) => lc(`modules/${r.module}/features/${f}/rules.json`)?.rules?.[r.nom]).find(Boolean);
  return def ? { ref, label: def.label ?? r.nom, usage: def.usage ?? null, source: r.module === module ? null : r.module, description: def.description ?? null, params: parametresDe(def.params) } : null;
}

// ---- Plan d'un écran (docs/conception-ecrans-scenarios.md, section 5) ----------------------------------------------

/**
 * Ce que le plan d'un écran sait ajouter, d'après son objet : { boutons: [{ label, button }], lignes: [{ relation, label,
 * colonnes }], filtrables, etats: [{ label, regle } | { label, nom, definition }] }. `etats` : « Quand l'état est « Refusée » », par
 * la règle qui le dit déjà, sinon par celle à créer dans la même saisie.
 */
export function ajoutsDeLEcran(espace, module, doc) {
  const ent = typeof doc?.entity === 'string' ? resoudre(doc.entity, module) : null;
  const o = ent && ent.module === module ? objetPourUnEcran(espace, module, ent.nom) : null;
  if (!o) return null;
  const present = JSON.stringify(doc.content ?? []);
  const deja = (cle, v) => present.includes(`${JSON.stringify(cle)}:${JSON.stringify(v)}`);
  const saisie = ['form', 'masterDetail', 'wizard'].includes(doc.template);
  const formulaire = o.ecrans.find((e) => e.forme === 'form');
  // Le geste attendu d'abord ; « Supprimer » en dernier, pour ne jamais le poser par mégarde.
  const boutons = [
    ...(saisie && !deja('operation', 'save') ? [{ label: 'Enregistrer', button: { content: 'Enregistrer', operation: 'save' } }] : []),
    ...(!saisie && formulaire && !deja('operation', 'create') ? [{ label: `Ajouter (ouvre « ${formulaire.titre} »)`, button: { primary: true, icon: 'plus', content: 'Ajouter', operation: 'create', screen: formulaire.id } }] : []),
    ...(saisie ? o.transitions.filter((t) => !deja('transition', t.id)).map((t) => ({ label: `${t.label} (cycle de vie)`, button: { content: t.label, transition: t.id } })) : []),
    ...(['form', 'masterDetail'].includes(doc.template) && !deja('operation', 'delete') ? [{ label: 'Supprimer', button: { ghost: true, content: 'Supprimer', operation: 'delete' } }] : []),
  ];
  const regles = new Map();
  for (const [f, d] of espace.fichiers) {
    if (f.startsWith(`modules/${module}/features/`) && f.endsWith('/rules.json')) for (const [nom, r] of Object.entries(d?.rules ?? {})) regles.set(nom, r);
  }
  const lc = lecteurAvecCatalogue(espace);
  const def = lc(`modules/${module}/domain.json`)?.entities?.[ent.nom]?.attributes?.[o.etat];
  const liste = def?.enum ? resoudre(def.enum, module) : null;
  const valeurs = liste ? lc(`modules/${liste.module}/domain.json`)?.enums?.[liste.nom]?.values ?? [] : [];
  const pris = new Set(regles.keys());
  const etats = valeurs.map((v) => {
    const code = typeof v === 'string' ? v : v?.code;
    const label = `Quand l'état est « ${v?.label ?? code} »`;
    const expr = { '==': [{ var: o.etat }, code] };
    const existante = [...regles].find(([, r]) => r?.usage === 'condition' && r.entity === ent.nom && JSON.stringify(r.expr) === JSON.stringify(expr));
    if (existante) return { label, regle: existante[0] };
    return { label, nom: nomDeRegle(`État ${v?.label ?? code}`, pris), definition: { label, usage: 'condition', entity: ent.nom, expr } };
  });
  const filtrables = o.champs.filter((c) => ['relation', 'reference', 'enum', 'boolean'].includes(c.type)).map((c) => c.chemin);
  return { boutons, filtrables, lignes: saisie ? o.lignes.map(({ relation, label, colonnes }) => ({ relation, label, colonnes })) : [], etats };
}

/** Objets du module qui ont un circuit d'approbation : [{ entite, label }], ceux dont un écran peut montrer les délais par étape. */
export function objetsACircuit(espace, module) {
  const domaine = espace.fichiers.get(`modules/${module}/domain.json`);
  const noms = new Set();
  for (const [f, d] of espace.fichiers) {
    if (f.startsWith(`modules/${module}/features/`) && d?.type === 'workflow' && Object.keys(d.approvals ?? {}).length && domaine?.entities?.[d.entity]) noms.add(d.entity);
  }
  return [...noms].map((entite) => ({ entite, label: domaine.entities[entite].label?.plural ?? domaine.entities[entite].label ?? entite }));
}

// ---- Composants d'un écran (section 7) ----------------------------------------------------------------------------

/** Conteneurs où un champ peut s'ajouter (leur contenu est une liste de composants). */
const CONTENEURS = new Set(['card', 'col', 'row', 'tab', 'accordion', 'modal', 'drawer', 'step', 'stack', 'section', 'form']);

/** Propriété qui porte le libellé d'un composant (field : label ; sinon title, label, ou le texte d'un bouton). */
function cleLibelle(type, corps) {
  if (type === 'field') return 'label';
  const attrs = REGISTRE.composants[`wf-${type}`]?.attributs ?? [];
  if (attrs.includes('title')) return 'title';
  if (attrs.includes('label')) return 'label';
  if ((type === 'button' || type === 'badge') && (corps.content === undefined || typeof corps.content === 'string')) return 'content';
  return null;
}

/** Composant attendu (décision 14) : même type et mêmes propriétés propres, ses enfants exceptés (formeDuComposant). */
function formeDuComposant(type, corps) {
  const { slots: _s, ...p } = corps;
  if (Array.isArray(p.content)) delete p.content;
  return { [type]: structuredClone(p) };
}

/**
 * Une liste d'enregistrements (docs/conception-vues-et-ouverture.md, section 3) peut porter des vues ; `ouvre` dit que
 * ses lignes mènent à une fiche, sans quoi une ouverture proposée ne ferait rien. Mêmes conditions que le validateur
 * (verifierVues, verifierOuverture). Rend { entite, ouvre? }, ou null.
 */
function listeOuverte(espace, module, doc, type, corps) {
  if (!['table', 'list'].includes(type) || !Array.isArray(corps.bind) || corps.relation !== undefined || corps.measure !== undefined) return null;
  if (![undefined, false, 'false'].includes(corps.selectable)) return null;
  const entite = corps.entity ?? doc?.entity;
  if (typeof entite !== 'string') return null;
  const vise = corps.screen === undefined ? null
    : [...espace.fichiers].find(([f, d]) => f.startsWith(`modules/${module}/features/`) && f.includes('/screens/') && d?.id === corps.screen)?.[1];
  const ouvre = corps.screen === undefined || (vise?.template === 'form' && vise.entity === entite);
  return { entite, ...(ouvre ? { ouvre: true } : {}) };
}

/** Un champ, et les autres façons de le montrer. */
const LIES = new Set(['field', 'input', 'select', 'radio', 'segmented', 'checkbox', 'switch']);

/**
 * Composants d'un écran, en profondeur d'abord : [{ pointeur, freres, attendu, cleLibelle?, libelleDomaine?,
 * conteneur?, liste? (listeOuverte) }]. `pointeur` désigne le composant (« /content/1/card/content/0 ») ; son dernier segment est sa place
 * parmi `freres` éléments de la même liste, et ce qui le précède (« /content/1 », ou « /content/1/card/slots/footer »)
 * son conteneur et son emplacement. `attendu` est le composant sans ses enfants (décision 14) : type, libellé écrit
 * (`cleLibelle`), rôles, condition et lien s'y lisent.
 */
export function composantsDeLEcran(espace, module, doc) {
  const lc = lecteurAvecCatalogue(espace);
  const entite = typeof doc?.entity === 'string' ? doc.entity : null;
  const libelleChemin = (chemin, depart = entite) => {
    if (!depart || typeof chemin !== 'string') return null;
    let e = typeof depart === 'string' ? resoudre(depart, module) : depart;
    const morceaux = [];
    for (const seg of chemin.split('.')) {
      const def = lc(`modules/${e.module}/domain.json`)?.entities?.[e.nom];
      const m = def?.attributes?.[seg] ?? def?.relations?.[seg];
      if (!m) return chemin;
      morceaux.push(m.label ?? libelleParDefaut(seg));
      if (def?.relations?.[seg] && typeof m.target === 'string') e = resoudre(m.target, e.module);
    }
    return morceaux.join(' › ');
  };
  /** Objet dont un tableau montre les lignes : le sien, celui de sa relation, sinon celui de l'écran. */
  const objetDuTableau = (corps) => {
    if (typeof corps.entity === 'string') return corps.entity;
    if (typeof corps.relation !== 'string' || !entite) return entite;
    const e = resoudre(entite, module);
    const cible = lc(`modules/${e.module}/domain.json`)?.entities?.[e.nom]?.relations?.[corps.relation]?.target;
    return typeof cible === 'string' ? resoudre(cible, e.module) : null;
  };
  const sortie = [];
  const parcourir = (liste, base) => {
    if (!Array.isArray(liste)) return;
    liste.forEach((n, index) => {
      const d = typeof n === 'object' && n !== null && !Array.isArray(n) ? decomposer(n) : null;
      if (!d) return;
      const [type, corpsBrut] = d;
      const corps = corpsBrut && typeof corpsBrut === 'object' && !Array.isArray(corpsBrut) ? corpsBrut : {};
      const pointeur = `${base}/${index}`;
      const cle = cleLibelle(type, corps);
      const binds = [].concat(corps.bind ?? []).filter((b) => typeof b === 'string');
      const listeVues = listeOuverte(espace, module, doc, type, corps);
      // Le type, le libellé écrit, les rôles, la condition et le lien se lisent dans `attendu` (rien n'est dit deux fois :
      // cible de 22 Ko d'une fiche) ; le conteneur, la place et la profondeur, dans le pointeur.
      sortie.push({
        pointeur, freres: liste.length,
        attendu: formeDuComposant(type, corps),
        ...(cle ? { cleLibelle: cle } : {}),
        ...((type === 'table' || type === 'list') && binds.length ? { colonnes: binds.map((b) => libelleChemin(b, objetDuTableau(corps)) ?? b) } : {}),
        ...(listeVues ? { liste: listeVues } : {}),
        ...(LIES.has(type) && typeof corps.bind === 'string' ? { libelleDomaine: libelleChemin(binds[0]) } : {}),
        ...(CONTENEURS.has(type) && (corps.content === undefined || Array.isArray(corps.content)) ? { conteneur: true } : {}),
      });
      parcourir(corps.content, `${pointeur}/${type}/content`);
      for (const [s, v] of Object.entries(corps.slots && typeof corps.slots === 'object' ? corps.slots : {})) parcourir(v, `${pointeur}/${type}/slots/${s}`);
    });
  };
  parcourir(Array.isArray(doc?.content) ? doc.content : [], '/content');
  return sortie;
}
