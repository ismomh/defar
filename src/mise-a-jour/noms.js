// Noms d'une application d'une version à la suivante (docs/conception-mise-a-jour.md, M5) : suit chaque élément du modèle
// de départ à travers les renommages, et réécrit ses définitions avec les noms d'aujourd'hui. Fonctions pures, partagées
// par le plan (./plan.js) et par les circuits gardés de la version précédente (./circuits.js).
import { lireMesure } from '../operateurs.js';

/**
 * Suit chaque élément du modèle de départ à travers les renommages, dans l'ordre : une chaîne (A → B → C), un nom
 * réutilisé et deux noms échangés donnent le bon élément. Un nom d'arrivée déjà porté par un autre élément veut dire
 * que celui-ci avait été supprimé.
 * @returns {{ entites: Map, membres: Map, parametres: Map, documents: Map, actions: Map, codes: Map }} ancienne clé → clé dans le nouveau modèle
 */
function suivre(avant, renommages) {
  const entites = new Map(Object.keys(avant.entities).map((k) => [k, k]));
  const membres = new Map(Object.entries(avant.entities).map(([k, e]) => [k, new Map(Object.keys(e.members).map((m) => [m, m]))]));
  const parametres = new Map(Object.keys(avant.settings ?? {}).map((k) => [k, k]));
  const documents = new Map(Object.keys(avant.documents ?? {}).map((k) => [k, k]));
  const actions = new Map(Object.keys(avant.actions ?? {}).map((k) => [k, k]));
  const codes = new Map(Object.entries(avant.enums).map(([k, e]) => [k, new Map(e.values.map((v) => [v.code, v.code]))]));
  const appliquer = (table, de, vers) => {
    const suivi = [...table].find(([, courant]) => courant === de)?.[0];
    for (const [k, courant] of table) if (courant === vers) table.set(k, null);
    if (suivi !== undefined) table.set(suivi, vers);
  };
  for (const r of renommages) {
    const [de, vers] = [`${r.module}:${r.ancien}`, `${r.module}:${r.nouveau}`];
    if (r.genre === 'entite') appliquer(entites, de, vers);
    else if (r.genre === 'parametre') appliquer(parametres, de, vers);
    else if (r.genre === 'document') appliquer(documents, de, vers);
    else if (r.genre === 'action') appliquer(actions, de, vers);
    else if (r.genre === 'code') { const table = codes.get(`${r.module}:${r.enumeration}`); if (table) appliquer(table, r.ancien, r.nouveau); } else if (r.genre === 'membre') {
      const entite = [...entites].find(([, courant]) => courant === `${r.module}:${r.entite}`)?.[0];
      if (entite) appliquer(membres.get(entite), r.ancien, r.nouveau);
    }
  }
  return { entites, membres, parametres, documents, actions, codes };
}

/**
 * Modèle de départ dont les cycles de vie et les automatismes portent l'identifiant d'aujourd'hui, qui contient le nom
 * de leur fonctionnalité, et les fonctionnalités renommées qui en portent un (la base ne garde le nom que de celles-là).
 */
function suivreLesFonctionnalites(livre, renommages) {
  const faits = renommages.filter((r) => r.genre === 'fonctionnalite');
  if (!faits.length) return { avant: livre, renommees: [] };
  const suivi = (feature) => faits.reduce((f, r) => (f === `${r.module}:${r.ancien}` ? `${r.module}:${r.nouveau}` : f), feature);
  const suivre = (x, id) => `${suivi(x.feature)}${id.slice(x.feature.length)}`;
  const traduire = (x) => ({ ...x, feature: suivi(x.feature), ...(x.origin ? { origin: { ...x.origin, element: suivre(x, x.origin.element) } } : {}) });
  const parIdentifiant = (x) => ({ ...traduire(x), id: suivre(x, x.id) });
  return {
    avant: {
      ...livre,
      workflows: livre.workflows.map(parIdentifiant),
      ...(livre.timers ? { timers: livre.timers.map(parIdentifiant) } : {}),
      ...(livre.services ? { services: Object.fromEntries(Object.entries(livre.services).map(([k, s]) => [k, traduire(s)])) } : {}),
    },
    renommees: [...new Set([...livre.workflows, ...(livre.timers ?? [])].map((x) => x.feature))].map((f) => ({ ancien: f, nouveau: suivi(f), label: livre.features?.[f]?.label ?? f })).filter((f) => f.ancien !== f.nouveau),
  };
}

/**
 * Modèle de départ dont les transitions, circuits et étapes portent leurs noms d'aujourd'hui : la comparaison ne voit
 * plus que les vrais changements. Une ligne par nom changé, avec son premier et son dernier nom.
 */
function suivreLesCycles(livre, renommages) {
  if (!renommages.some((r) => ['transition', 'circuit', 'etape'].includes(r.genre))) return { avant: livre, renommes: [] };
  const avant = structuredClone(livre);
  const entites = new Map(Object.keys(avant.entities).map((k) => [k, k]));
  const renommes = [];
  const EXISTE = {
    transition: (r) => (w) => w.transitions.some((t) => t.id === r.nouveau),
    circuit: (r) => (w) => Boolean(w.approvals?.[r.nouveau]),
    etape: (r) => (w) => Boolean(w.approvals?.[r.circuit]?.steps.some((s) => s.name === r.nouveau)),
  };
  const garder = (r, entite, label) => {
    const deja = renommes.find((x) => x.genre === r.genre && x.entite === entite && x.nouveau === r.ancien && x.circuit === r.circuit);
    if (deja) deja.nouveau = r.nouveau;
    else renommes.push({ genre: r.genre, entite, ...(r.circuit ? { circuit: r.circuit } : {}), ancien: r.ancien, nouveau: r.nouveau, label: label ?? r.ancien });
  };
  for (const r of renommages) {
    if (r.genre === 'entite') {
      for (const [k, courant] of entites) if (courant === `${r.module}:${r.ancien}`) entites.set(k, `${r.module}:${r.nouveau}`);
      continue;
    }
    if (!EXISTE[r.genre]) continue;
    const entite = [...entites].find(([, courant]) => courant === `${r.module}:${r.entite}`)?.[0];
    for (const w of avant.workflows.filter((x) => x.entity === entite)) {
      const champs = Object.values(avant.documents ?? {}).filter((d) => d.entity === entite).flatMap((d) => Object.values(d.fields ?? {}));
      if (r.genre === 'transition') {
        const t = w.transitions.find((x) => x.id === r.ancien);
        if (!t) continue;
        t.id = r.nouveau;
        for (const c of Object.values(w.approvals ?? {})) if (c.onReject === r.ancien) c.onReject = r.nouveau;
        for (const s of champs) if (s.transition === r.ancien) s.transition = r.nouveau;
        garder(r, entite, t.label);
      } else if (r.genre === 'circuit') {
        const c = w.approvals?.[r.ancien];
        if (!c) continue;
        w.approvals = Object.fromEntries(Object.entries(w.approvals).map(([k, v]) => [k === r.ancien ? r.nouveau : k, v]));
        if (c.id === r.ancien) c.id = r.nouveau;
        for (const t of w.transitions) if (t.approval === r.ancien) t.approval = r.nouveau;
        for (const s of champs) if (s.step?.startsWith?.(`${r.ancien}.`)) s.step = `${r.nouveau}${s.step.slice(r.ancien.length)}`;
        for (const x of renommes) if (x.genre === 'etape' && x.entite === entite && x.circuit === r.ancien) x.circuit = r.nouveau;
        garder(r, entite, c.label);
      } else {
        const s = w.approvals?.[r.circuit]?.steps.find((x) => x.name === r.ancien);
        if (!s) continue;
        s.name = r.nouveau;
        for (const x of champs) if (x.step === `${r.circuit}.${r.ancien}`) x.step = `${r.circuit}.${r.nouveau}`;
        garder(r, entite, s.label);
      }
    }
  }
  return { avant, renommes: renommes.filter((r) => r.ancien !== r.nouveau).map((r) => ({ ...r, existe: EXISTE[r.genre](r) })) };
}

/**
 * Modèle de départ sous les noms d'aujourd'hui.
 * @returns {{ avant: object, renommees: object[], renommes: object[], suivi: object, entiteDe: Function, suivreChemin: Function, traduire: Function, etatDe: Function, circuitTraduit: Function }}
 *   avant : cycles, circuits, étapes et automatismes renommés, entités et membres sous leur ancien nom ; suivi : où est
 *   passé chacun ; les fonctions réécrivent un chemin, une expression, un état ou un circuit
 */
export function traducteur(livre, renommages = []) {
  const { avant: suiviDesFonctionnalites, renommees } = suivreLesFonctionnalites(livre, renommages);
  const { avant, renommes } = suivreLesCycles(suiviDesFonctionnalites, renommages);
  const suivi = suivre(avant, renommages);
  const entiteDe = (k) => suivi.entites.get(k) ?? k;
  const codeDe = (liste, code) => suivi.codes.get(liste)?.get(code) ?? code;

  /** Chemin de relations de l'ancien modèle, avec les noms d'aujourd'hui. */
  function suivreChemin(entite, chemin) {
    let ici = entite;
    return chemin.map((m) => {
      const courant = suivi.membres.get(ici)?.get(m) ?? m;
      ici = avant.entities[ici]?.members[m]?.target;
      return courant;
    });
  }

  /** Liste de valeurs du membre que désigne « { "var": "…" } », ou undefined. */
  function listeDe(entite, expression) {
    if (typeof expression?.var !== 'string') return undefined;
    let ici = entite;
    let membre;
    for (const m of expression.var.split('.')) {
      membre = avant.entities[ici]?.members[m];
      ici = membre?.target;
    }
    return membre?.enum;
  }

  /** Expression de l'ancien modèle avec les noms d'aujourd'hui : un renommage n'est pas un changement de règle. */
  function traduire(valeur, entite, soi = null) {
    if (Array.isArray(valeur)) {
      // Un code comparé à un champ (« statut == SOUMISE », « statut dans […] ») suit son renommage.
      const liste = valeur.map((v) => listeDe(entite, v)).find(Boolean);
      const code = (v) => (liste && typeof v === 'string' ? codeDe(liste, v) : traduire(v, entite, soi));
      return valeur.map((v) => (liste && Array.isArray(v) ? v.map(code) : code(v)));
    }
    if (!valeur || typeof valeur !== 'object') return valeur;
    return Object.fromEntries(Object.entries(valeur).map(([cle, v]) => {
      if (cle === 'var' && typeof v === 'string') return [cle, suivreChemin(entite, v.split('.')).join('.')];
      if (cle === 'setting' && typeof v === 'string') return [cle, suivi.parametres.get(v) ?? v];
      if (cle === 'self' && soi && typeof v === 'string') return [cle, suivreChemin(soi, v.split('.')).join('.')];
      const mesure = cle === 'measure' ? lireMesure(v) : null;
      if (mesure) {
        // Condition d'une mesure : « var » y lit l'objet mesuré, « self » l'enregistrement où elle est écrite.
        const champ = mesure.champ ? `${mesure.fonction}:${suivreChemin(mesure.entite, mesure.champ.split('.')).join('.')}` : v[0];
        return [cle, [champ, entiteDe(mesure.entite), ...v.slice(2).map((x) => traduire(x, mesure.entite, entite))]];
      }
      return [cle, traduire(v, entite, soi)];
    }));
  }

  const etatDe = (w, code) => codeDe(avant.entities[w.entity]?.members[w.stateField]?.enum, code);

  function circuitTraduit(w, id) {
    const c = traduire(w.approvals[id], w.entity);
    return { ...c, ...(c.excludeApprovers ? { excludeApprovers: c.excludeApprovers.map((m) => suivreChemin(w.entity, [m])[0]) } : {}) };
  }

  return { avant, renommees, renommes, suivi, entiteDe, suivreChemin, traduire, etatDe, circuitTraduit };
}
