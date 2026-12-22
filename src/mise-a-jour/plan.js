// Plan de mise à jour (docs/conception-mise-a-jour.md, M3) : ce que devient une application en service, et ses données,
// quand elle passe d'un modèle résolu à un autre. Fonction pure : deux modèles et les renommages faits entre les deux
// donnent des lignes, une par changement, chacune avec un élément du modèle, une phrase et un effet. Rien ici ne
// connaît SQL ni une cible : chacune traduit les lignes.
//
//   none        rien ne change dans les données
//   automatic   appliqué sans perte
//   decision    l'analyste doit dire ce qu'il veut
//   loss        des valeurs disparaissent ; jamais produit ici, seulement par une décision qui le demande
//
// Ce qui n'est pas reconnu demande une décision (« changement-non-reconnu ») : un oubli de ce fichier se voit, il ne
// passe pas pour un changement sans effet.
import { isDeepStrictEqual as egal } from 'node:util';

export const FORMAT_PLAN = 'defar-mise-a-jour/1';
export const EFFETS = ['decision', 'loss', 'automatic', 'none'];

const dit = (x) => `« ${x} »`;
const singulier = (e) => e.label?.singular ?? e.name;
const lib = (m) => m.label ?? m.name;
const liste = (xs) => xs.map(dit).join(', ');
const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
const cleDeRenommage = (r) => JSON.stringify([r.genre, r.module, r.entite ?? r.enumeration ?? null, r.circuit ?? null, r.ancien, r.nouveau]);

/** Renommages faits depuis une version : ceux de la trace courante que la sienne ne contenait pas (ils se comptent). */
export function renommagesDepuis(avant, apres) {
  const connus = new Map();
  for (const r of avant) connus.set(cleDeRenommage(r), (connus.get(cleDeRenommage(r)) ?? 0) + 1);
  return apres.filter((r) => {
    const reste = connus.get(cleDeRenommage(r)) ?? 0;
    if (reste) connus.set(cleDeRenommage(r), reste - 1);
    return !reste;
  });
}

/**
 * Suit chaque élément du modèle de départ à travers les renommages, dans l'ordre : une chaîne (A → B → C), un nom
 * réutilisé et deux noms échangés donnent le bon élément. Un nom d'arrivée déjà porté par un autre élément veut dire
 * que celui-ci avait été supprimé.
 * @returns {{ entites: Map, membres: Map, parametres: Map, documents: Map, codes: Map }} ancienne clé → clé dans le nouveau modèle
 */
function suivre(avant, renommages) {
  const entites = new Map(Object.keys(avant.entities).map((k) => [k, k]));
  const membres = new Map(Object.entries(avant.entities).map(([k, e]) => [k, new Map(Object.keys(e.members).map((m) => [m, m]))]));
  const parametres = new Map(Object.keys(avant.settings ?? {}).map((k) => [k, k]));
  const documents = new Map(Object.keys(avant.documents ?? {}).map((k) => [k, k]));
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
    else if (r.genre === 'code') { const table = codes.get(`${r.module}:${r.enumeration}`); if (table) appliquer(table, r.ancien, r.nouveau); } else if (r.genre === 'membre') {
      const entite = [...entites].find(([, courant]) => courant === `${r.module}:${r.entite}`)?.[0];
      if (entite) appliquer(membres.get(entite), r.ancien, r.nouveau);
    }
  }
  return { entites, membres, parametres, documents, codes };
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

/** Propriétés d'un membre qui ne touchent pas les valeurs déjà saisies : présentation, ou contrôle à la prochaine modification. */
const PRESENTATION = ['label', 'help', 'description', 'multiline', 'readOnly', 'hidden', 'unit'];
const CONTROLES = ['maxLength', 'minLength', 'min', 'max', 'pattern', 'accept', 'maxSize', 'notInPast', 'notInFuture'];
const TRAITEES = ['kind', 'name', 'type', 'enum', 'state', 'required', 'unique', 'default', 'computed', 'sequence', 'renderOnly', 'relation', 'target', 'composition', 'inverse', 'reference', 'scale', 'precision', 'currency'];

/**
 * Plan de mise à jour.
 * @param {{ avant: object, apres: object, renommages?: object[] }} entree modèles résolus de départ et d'arrivée, et
 *   renommages faits entre les deux (format « defar-renommages/1 », dans l'ordre)
 * @returns {{ format, application, from, to, summary, lines: { code, kind, element, effect, text, module?, from? }[] }}
 */
export function calculerPlan({ avant: livre, apres, renommages = [] }) {
  const { avant: suiviDesFonctionnalites, renommees } = suivreLesFonctionnalites(livre, renommages);
  const { avant, renommes } = suivreLesCycles(suiviDesFonctionnalites, renommages);
  const lignes = [];
  const ligne = (code, kind, element, effect, text, plus = {}) => lignes.push({ code, kind, element, effect, text, ...plus });
  const suivi = suivre(avant, renommages);
  const entiteDe = (k) => suivi.entites.get(k) ?? k;

  // ---- Modules du catalogue ----
  for (const [nom, m] of Object.entries(apres.modules)) {
    const ancien = avant.modules[nom];
    if (m.origin !== 'local' && ancien && ancien.version !== m.version) ligne('module-du-catalogue', 'module', nom, 'none', `Le module ${dit(m.label ?? nom)} du catalogue passe de la version ${ancien.version} à la ${m.version}.`);
  }

  // ---- Énumérations (les états d'un cycle de vie en sont une) ----
  const etats = new Set(avant.workflows.map((w) => avant.entities[w.entity]?.members[w.stateField]?.enum).filter(Boolean));
  for (const [cle, ancienne] of Object.entries(avant.enums)) {
    const nouvelle = apres.enums[cle];
    // Une liste retirée : ce sont les champs qui la portaient qui le disent.
    if (!nouvelle) continue;
    const mot = etats.has(cle) ? 'L\'état' : 'La valeur';
    const codes = (e) => new Map(e.values.map((v) => [v.code, v.label ?? v.code]));
    const [a, b] = [codes(ancienne), codes(nouvelle)];
    const vus = new Set();
    for (const [code, label] of a) {
      const courant = suivi.codes.get(cle).get(code);
      if (courant) vus.add(courant);
      if (courant && courant !== code && b.has(courant)) ligne('code-renomme', etats.has(cle) ? 'state' : 'enumValue', `${cle}.${courant}`, 'automatic', `${mot} ${dit(label)} de ${dit(ancienne.label ?? cle)} change de code (${code} devient ${courant}) : les enregistrements suivent.`, { from: `${cle}.${code}` });
      else if (!courant || !b.has(courant)) ligne(etats.has(cle) ? 'etat-retire' : 'code-retire', etats.has(cle) ? 'state' : 'enumValue', `${cle}.${code}`, 'decision', `${mot} ${dit(label)} de ${dit(ancienne.label ?? cle)} est ${etats.has(cle) ? 'retiré' : 'retirée'} : où vont les enregistrements qui l'ont ?`);
    }
    for (const [code, label] of b) if (!vus.has(code)) ligne('code-ajoute', etats.has(cle) ? 'state' : 'enumValue', `${cle}.${code}`, 'automatic', `${mot} ${dit(label)} s'ajoute à ${dit(nouvelle.label ?? cle)}.`);
  }

  // ---- Entités et membres ----
  const arrivees = new Set();
  for (const [cle, ancienne] of Object.entries(avant.entities)) {
    const courante = suivi.entites.get(cle);
    const nouvelle = courante && apres.entities[courante];
    if (!nouvelle) {
      ligne('entite-retiree', 'entity', cle, 'decision', `${dit(singulier(ancienne))} n'existe plus : que deviennent ses enregistrements ?`);
      continue;
    }
    arrivees.add(courante);
    if (courante !== cle) ligne('entite-renommee', 'entity', courante, 'automatic', `${dit(singulier(ancienne))} change de nom technique (${ancienne.name} devient ${nouvelle.name}) : ses enregistrements suivent.`, { from: cle });
    comparerEntite({ cle, courante, ancienne, nouvelle });
  }
  for (const [cle, e] of Object.entries(apres.entities)) if (!arrivees.has(cle)) ligne('entite-ajoutee', 'entity', cle, 'automatic', `${dit(singulier(e))} s'ajoute, sans enregistrement.`);

  function comparerEntite({ cle, courante, ancienne, nouvelle }) {
    const nom = dit(singulier(nouvelle));
    const membreDe = (m) => suivi.membres.get(cle).get(m);
    const vus = new Set();
    for (const [m, ancien] of Object.entries(ancienne.members)) {
      const courant = membreDe(m);
      const nouveau = courant && nouvelle.members[courant];
      if (!nouveau) {
        // Le lien d'une composition est tenu par la relation du parent, qui le dit déjà.
        if (!ancien.hidden && !ancien.computed) ligne('membre-retire', 'member', `${cle}.${m}`, 'decision', `Le champ ${dit(lib(ancien))} de ${nom} est retiré : que deviennent ses valeurs ?`);
        continue;
      }
      vus.add(courant);
      if (courant !== m) ligne('membre-renomme', 'member', `${courante}.${courant}`, 'automatic', `Le champ ${dit(lib(ancien))} de ${nom} change de nom technique (${m} devient ${courant}) : ses valeurs suivent.`, { from: `${cle}.${m}` });
      comparerMembre({ ancien, nouveau, nom, element: `${courante}.${courant}` });
    }
    for (const [m, membre] of Object.entries(nouvelle.members)) {
      if (vus.has(m) || membre.hidden) continue;
      const element = `${courante}.${m}`;
      if (membre.required && !membre.computed && membre.relation !== 'oneToMany') ligne('membre-obligatoire-ajoute', 'member', element, 'decision', `Le champ obligatoire ${dit(lib(membre))} s'ajoute à ${nom} : quelle valeur pour les enregistrements existants ?`);
      else ligne('membre-ajoute', 'member', element, 'automatic', `Le champ ${dit(lib(membre))} s'ajoute à ${nom}${membre.computed || membre.relation === 'oneToMany' ? '' : ', vide pour les enregistrements existants'}.`);
    }

    // Comportements
    const [a, b] = [ancienne.behaviors ?? {}, nouvelle.behaviors ?? {}];
    if (a.softDelete && !b.softDelete) ligne('suppression-logique-retiree', 'entity', courante, 'decision', `${nom} ne garde plus ses enregistrements supprimés : faut-il les supprimer pour de bon, ou les rendre visibles ?`);
    else if (!a.softDelete && b.softDelete) ligne('suppression-logique-ajoutee', 'entity', courante, 'automatic', `${nom} garde désormais ses enregistrements supprimés.`);
    const chemin = (c) => c && suivreChemin(cle, c);
    if (b.dataScope && !a.dataScope) ligne('entite-cloisonnee', 'entity', courante, 'decision', `${nom} n'est plus visible que dans sa structure : à quelle structure vont les enregistrements qui n'en ont pas ?`);
    else if (b.dataScope && !egal(chemin(a.dataScope), b.dataScope)) ligne('cloisonnement-change', 'entity', courante, 'decision', `La structure de ${nom} se lit autrement (${b.dataScope.join('.')}) : les enregistrements visibles de chacun changent.`);
    else if (a.dataScope && !b.dataScope) ligne('entite-decloisonnee', 'entity', courante, 'none', `${nom} n'est plus limité à une structure : chaque rôle voit ce que son filtre laisse voir, dans toutes les structures.`);

    // Unicité : contraintes à plusieurs champs. Les autres contraintes valent à la prochaine modification.
    const uniques = (e, traduire = (x) => x) => (e.constraints ?? []).filter((c) => c.rule === 'unique').map((c) => [...c.fields].map(traduire).sort());
    const anciennes = uniques(ancienne, membreDe);
    for (const champs of uniques(nouvelle)) {
      if (!anciennes.some((c) => egal(c, champs))) ligne('unicite-ajoutee', 'constraint', courante, 'decision', `${nom} ne doit plus avoir deux enregistrements avec les mêmes ${liste(champs.map((c) => lib(nouvelle.members[c] ?? { name: c })))} : les doublons se corrigent avant la mise à jour.`);
    }
    const autres = (e) => (e.constraints ?? []).filter((c) => c.rule !== 'unique');
    if (JSON.stringify(autres(ancienne)) !== JSON.stringify(autres(nouvelle)) || !egal(ancienne.validations, nouvelle.validations)) ligne('controles-changes', 'constraint', courante, 'none', `Les contrôles de ${nom} changent : un enregistrement existant n'est rejugé que lorsqu'on le modifie.`);
  }

  /** Chemin de relations de l'ancien modèle, avec les noms d'aujourd'hui. */
  function suivreChemin(entite, chemin) {
    let ici = entite;
    return chemin.map((m) => {
      const courant = suivi.membres.get(ici)?.get(m) ?? m;
      ici = avant.entities[ici]?.members[m]?.target;
      return courant;
    });
  }

  /** Expression de l'ancien modèle avec les noms d'aujourd'hui : un renommage n'est pas un changement de règle. */
  function traduire(valeur, entite) {
    if (Array.isArray(valeur)) return valeur.map((v) => traduire(v, entite));
    if (!valeur || typeof valeur !== 'object') return valeur;
    return Object.fromEntries(Object.entries(valeur).map(([cle, v]) => {
      if (cle === 'var' && typeof v === 'string') return [cle, suivreChemin(entite, v.split('.')).join('.')];
      if (cle === 'setting' && typeof v === 'string') return [cle, suivi.parametres.get(v) ?? v];
      return [cle, traduire(v, entite)];
    }));
  }

  function comparerMembre({ ancien, nouveau, nom, element }) {
    const champ = `Le champ ${dit(lib(nouveau))} de ${nom}`;
    const dire = (code, effect, text) => ligne(code, 'member', element, effect, `${champ} ${text}`);
    if (ancien.computed && !nouveau.computed) dire('calcul-retire', 'decision', 'n\'est plus calculé : quelle valeur pour les enregistrements existants ?');
    else if (!ancien.computed && nouveau.computed) dire('calcul-ajoute', 'decision', 'est désormais calculé : ses valeurs saisies ne servent plus.');
    else if (!egal(ancien.computed, nouveau.computed)) dire('calcul-change', 'none', 'se calcule autrement, à la prochaine lecture.');
    if (ancien.kind !== nouveau.kind || ancien.type !== nouveau.type) { ligne('type-change', 'member', element, 'decision', `${champ} change de type (${ancien.type ?? 'relation'} devient ${nouveau.type ?? 'relation'}) : comment convertir ses valeurs ?`, { type: ancien.type }); return; }
    if (ancien.enum !== nouveau.enum) dire('liste-changee', 'decision', 'prend ses valeurs dans une autre liste : comment remplacer les anciennes ?');
    if (ancien.relation !== nouveau.relation || Boolean(ancien.composition) !== Boolean(nouveau.composition)) dire('relation-changee', 'decision', 'relie les enregistrements autrement : que deviennent les liens existants ?');
    else if (nouveau.target && entiteDe(ancien.target) !== nouveau.target) dire('cible-changee', 'decision', `désigne maintenant ${dit(singulier(apres.entities[nouveau.target]))} : que deviennent les liens existants ?`);
    if (['scale', 'precision', 'currency'].some((p) => ancien[p] !== nouveau[p])) dire('format-de-nombre-change', 'decision', 'change de précision ou de devise : ses valeurs gardent-elles leur sens ?');
    if (!ancien.required && nouveau.required) dire('devenu-obligatoire', 'decision', 'devient obligatoire : quelle valeur pour les enregistrements où il est vide ?');
    else if (ancien.required && !nouveau.required) dire('devenu-facultatif', 'none', 'devient facultatif.');
    if (!ancien.unique && nouveau.unique) dire('devenu-unique', 'decision', 'ne doit plus avoir deux fois la même valeur : les doublons se corrigent avant la mise à jour.');
    else if (ancien.unique && !nouveau.unique) dire('plus-unique', 'automatic', 'peut avoir plusieurs fois la même valeur.');
    if (!egal(ancien.sequence, nouveau.sequence)) dire('numerotation-changee', ancien.sequence && nouveau.sequence ? 'none' : 'automatic', nouveau.sequence ? 'est numéroté autrement pour les prochains enregistrements ; les numéros déjà donnés restent.' : 'n\'est plus numéroté ; les numéros déjà donnés restent.');
    if (!egal(ancien.renderOnly, nouveau.renderOnly)) dire('reserve-au-rendu-change', 'automatic', nouveau.renderOnly ? 'ne se lit plus qu\'à travers un document.' : 'n\'est plus réservé au rendu d\'un document.');
    if (!egal(ancien.default, nouveau.default)) dire('defaut-change', 'none', 'change de valeur par défaut, pour les prochains enregistrements.');
    if (CONTROLES.some((p) => !egal(ancien[p], nouveau[p]))) dire('controle-change', 'none', 'est contrôlé autrement, à la prochaine modification.');
    const connues = new Set([...PRESENTATION, ...CONTROLES, ...TRAITEES]);
    const inconnues = [...new Set([...Object.keys(ancien), ...Object.keys(nouveau)])].filter((p) => !connues.has(p) && !egal(ancien[p], nouveau[p]));
    if (inconnues.length) dire('changement-non-reconnu', 'decision', `change d'une façon que l'outil ne sait pas juger (${inconnues.join(', ')}) : à examiner.`);
  }

  // ---- Cycles de vie et circuits ----
  for (const f of renommees) {
    if (apres.features[f.nouveau]) ligne('fonctionnalite-renommee', 'feature', f.nouveau, 'automatic', `La fonctionnalité ${dit(f.label)} change de nom technique (${f.ancien} devient ${f.nouveau}) : les demandes en cours et les automatismes suivent.`, { from: f.ancien });
  }
  const NOMS_DE_CYCLE = { transition: 'L\'action', circuit: 'Le circuit', etape: 'L\'étape' };
  for (const r of renommes) {
    const w = apres.workflows.find((x) => x.entity === entiteDe(r.entite));
    if (w && r.existe(w)) ligne(`${r.genre}-renomme${r.genre === 'circuit' ? '' : 'e'}`, r.genre === 'transition' ? 'transition' : 'approval', `${w.id}.${r.circuit ? `${r.circuit}.` : ''}${r.nouveau}`, 'automatic',
      `${NOMS_DE_CYCLE[r.genre]} ${dit(r.label)} change de nom technique (${r.ancien} devient ${r.nouveau}) : les demandes en cours et l'historique suivent.`, { from: r.ancien });
  }
  const libelleEtat = (modele, w, code) => modele.enums[modele.entities[w.entity]?.members[w.stateField]?.enum]?.values.find((v) => v.code === code)?.label ?? code;
  for (const ancien of avant.workflows) {
    const nouveau = apres.workflows.find((w) => w.id === ancien.id);
    const circuits = ancien.transitions.filter((t) => t.approval);
    if (!nouveau) {
      // Avec l'entité, la question de ses enregistrements couvre celle de leurs demandes.
      if (apres.entities[suivi.entites.get(ancien.entity)]) ligne('cycle-retire', 'workflow', ancien.id, 'decision', `Le cycle de vie ${dit(ancien.label ?? ancien.id)} est retiré : que deviennent les demandes en cours ?`);
      continue;
    }
    for (const t of circuits) {
      const element = `${ancien.id}.${t.id}`;
      const suivante = nouveau.transitions.find((x) => x.id === t.id);
      const nom = dit(ancien.approvals[t.approval].label ?? t.label ?? t.id);
      const change = !suivante ? `l'action ${dit(t.label ?? t.id)} n'existe plus`
        : suivante.approval !== t.approval || !nouveau.approvals?.[t.approval] ? 'l\'action suit un autre circuit, ou n\'en suit plus'
          : t.from.some((e) => !suivante.from.includes(e)) ? `l'action ne part plus de ${liste(t.from.filter((e) => !suivante.from.includes(e)).map((e) => libelleEtat(avant, ancien, e)))}`
            : differenceDeCircuit(circuitTraduit(ancien, t.approval), nouveau.approvals[t.approval]);
      if (change) ligne('circuit-change', 'approval', element, 'decision', `Le circuit ${nom} change (${change}) : les demandes en cours finissent-elles comme prévu, ou recommencent-elles ?`);
    }
    for (const t of nouveau.transitions.filter((x) => x.approval && !circuits.some((y) => y.id === x.id))) ligne('circuit-ajoute', 'approval', `${nouveau.id}.${t.id}`, 'automatic', `L'action ${dit(t.label ?? t.id)} passe désormais par un circuit, pour les prochaines demandes.`);
    const reste = (w, m) => JSON.stringify([w.initial, w.final, w.editableStates, w.transitions.map(({ label, ...t }) => t), m]);
    if (reste(ancien) !== reste(nouveau)) ligne('cycle-change', 'workflow', nouveau.id, 'none', `Le cycle de vie ${dit(nouveau.label ?? nouveau.id)} change : les actions possibles suivent la nouvelle version, l'état de chaque enregistrement reste.`);
    const sansSortie = (w) => new Set(Object.keys(etatsDe(w === nouveau ? apres : avant, w)).filter((e) => !w.final.includes(e) && !w.transitions.some((t) => t.from.includes(e))));
    // Seuls les états qui existaient déjà peuvent porter des enregistrements.
    const [avantBloques, connus] = [sansSortie(ancien), etatsDe(avant, ancien)];
    for (const e of sansSortie(nouveau)) if (e in connus && !avantBloques.has(e)) ligne('etat-sans-sortie', 'state', `${nouveau.id}.${e}`, 'decision', `Plus aucune action ne part de l'état ${dit(libelleEtat(apres, nouveau, e))} : que deviennent les enregistrements qui y sont ?`);
  }
  function circuitTraduit(w, id) {
    const c = traduire(w.approvals[id], w.entity);
    return { ...c, ...(c.excludeApprovers ? { excludeApprovers: c.excludeApprovers.map((m) => suivreChemin(w.entity, [m])[0]) } : {}) };
  }
  for (const w of apres.workflows) if (!avant.workflows.some((x) => x.id === w.id)) ligne('cycle-ajoute', 'workflow', w.id, 'automatic', `Le cycle de vie ${dit(w.label ?? w.id)} s'ajoute.`);

  // ---- Paramètres, documents, minuteurs, services ----
  comparerNommes({ kind: 'setting', a: avant.settings, b: apres.settings, vers: (k) => suivi.parametres.get(k), mot: 'Le paramètre',
    retire: 'n\'existe plus ; sa valeur reste en base, sans servir.', renomme: 'change de nom technique : sa valeur et son journal suivent.', ajoute: 's\'ajoute, à sa valeur par défaut.',
    change: (x, y) => (['type', 'enum', 'min', 'max', 'pattern', 'maxLength', 'scale'].some((p) => !egal(x[p], y[p])) ? ['automatic', 'n\'admet plus les mêmes valeurs : si celle en service ne convient plus, elle revient au défaut.'] : !egal(x.default, y.default) ? ['none', 'change de valeur par défaut ; la valeur en service reste.'] : null) });
  comparerNommes({ kind: 'document', a: avant.documents, b: apres.documents, vers: (k) => suivi.documents.get(k), mot: 'Le document',
    retire: 'n\'est plus produit ; ceux déjà figés restent.', renomme: 'change de nom technique : ceux déjà figés suivent.', ajoute: 's\'ajoute.', retireEffet: 'none',
    change: (x, y) => {
      const champs = Object.fromEntries(Object.entries(x.fields ?? {}).map(([champ, s]) => [champ, typeof s.value === 'string' ? { ...s, value: suivreChemin(x.entity, s.value.split('.')).join('.') } : s]));
      const specimens = x.specimens && { entity: entiteDe(x.specimens.entity), attribute: suivreChemin(x.specimens.entity, [x.specimens.attribute])[0] };
      if (egal(champs, y.fields ?? {}) && egal(specimens, y.specimens) && ['template', 'blank'].every((p) => egal(x[p], y[p]))) return null;
      const produit = avant.workflows.some((w) => JSON.stringify(w.transitions).includes(JSON.stringify(cleDocument(x))));
      return produit ? ['decision', 'change de gabarit ou de contenu : les demandes en cours sortiront-elles sur le nouveau ? Ceux déjà figés restent tels quels.'] : ['none', 'change de gabarit ou de contenu, à la prochaine édition.'];
    } });
  const parId = (xs) => Object.fromEntries((Array.isArray(xs) ? xs : Object.values(xs ?? {})).map((x) => [x.id, x]));
  comparerNommes({ kind: 'timer', a: parId(avant.timers), b: parId(apres.timers), mot: 'L\'automatisme', retire: 'ne se déclenche plus.', retireEffet: 'none', ajoute: 's\'ajoute.',
    change: (x, y) => (x.fingerprint === y.fingerprint ? null : ['automatic', 'change : une échéance passée pendant l\'arrêt est sautée.']) });
  comparerNommes({ kind: 'service', a: parId(avant.services), b: parId(apres.services), mot: 'Le service', retire: 'n\'est plus appelé : un appel encore en attente échouera.', ajoute: 's\'ajoute : ses variables sont à renseigner.',
    change: (x, y) => (egal(x, y) ? null : ['automatic', 'change : un appel déjà en attente part tel quel.']) });

  function comparerNommes({ kind, a = {}, b = {}, vers = (k) => k, mot, retire, retireEffet = 'automatic', renomme, ajoute, change }) {
    const vus = new Set();
    for (const [k, x] of Object.entries(a ?? {})) {
      const courant = vers(k);
      const y = courant && b?.[courant];
      if (!y) { ligne(`${kind}-retire`, kind, k, retireEffet, `${mot} ${dit(lib(x))} ${retire}`); continue; }
      vus.add(courant);
      if (courant !== k) ligne(`${kind}-renomme`, kind, courant, 'automatic', `${mot} ${dit(lib(x))} ${renomme}`, { from: k });
      const c = change(x, y);
      if (c) ligne(`${kind}-change`, kind, courant, c[0], `${mot} ${dit(lib(y))} ${c[1]}`);
    }
    for (const [k, y] of Object.entries(b ?? {})) if (!vus.has(k)) ligne(`${kind}-ajoute`, kind, k, 'automatic', `${mot} ${dit(lib(y))} ${ajoute}`);
  }

  // ---- Ce qui ne touche pas les données : une ligne par sorte ----
  for (const [cle, un, plusieurs] of [['screens', 'écran'], ['roles', 'rôle applicatif', 'rôles applicatifs'], ['moduleRoles', 'rôle de module', 'rôles de module'], ['rules', 'règle'], ['notifications', 'modèle de notification', 'modèles de notification'], ['subscriptions', 'réaction']]) {
    const table = (m) => (Array.isArray(m[cle]) ? parId(m[cle]) : m[cle] ?? {});
    const [a, b] = [table(avant), table(apres)];
    const n = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !egal(a[k], b[k])).length;
    if (n) ligne(`${cle}-changes`, cle, null, 'none', `${pluriel(n, un, plusieurs)} ${n > 1 ? 'changent' : 'change'}.`);
  }
  if ((avant.app.locale?.language ?? null) !== (apres.app.locale?.language ?? null)) ligne('langue-changee', 'app', null, 'decision', 'La langue de l\'application change : les textes déjà saisis ne sont pas traduits, et le classement alphabétique change.');
  if ((avant.app.locale?.timezone ?? null) !== (apres.app.locale?.timezone ?? null)) ligne('fuseau-change', 'app', null, 'none', 'Le fuseau horaire change : les dates et heures enregistrées restent, leur affichage suit.');

  // Provenance : un changement venu d'un module du catalogue monté de version le dit (MIG-04).
  for (const l of lignes) {
    const module = l.element?.includes(':') ? l.element.split(':')[0] : null;
    const [a, b] = [avant.modules[module], apres.modules[module]];
    if (b && b.origin !== 'local' && a && a.version !== b.version) l.module = `${module} ${a.version} → ${b.version}`;
  }
  const compte = (e) => lignes.filter((l) => l.effect === e).length;
  return {
    format: FORMAT_PLAN, application: apres.app.name, from: avant.app.version, to: apres.app.version,
    summary: { decision: compte('decision'), loss: compte('loss'), automatic: compte('automatic'), none: compte('none') },
    lines: [...lignes].sort((x, y) => EFFETS.indexOf(x.effect) - EFFETS.indexOf(y.effect)),
  };
}

const cleDocument = (d) => `${d.module}:${d.name}`;
const etatsDe = (modele, w) => Object.fromEntries((modele.enums[modele.entities[w.entity]?.members[w.stateField]?.enum]?.values ?? []).map((v) => [v.code, v]));

/** Ce qui change dans un circuit pour une demande en cours, en quelques mots ; null si rien. Un libellé de circuit seul n'y compte pas. */
function differenceDeCircuit(a, b) {
  const nom = (e, i) => e.label ?? e.name ?? `étape ${i + 1}`;
  const [avant, apres] = [a.steps.map(nom), b.steps.map(nom)];
  const ajoutees = apres.filter((x) => !avant.includes(x));
  const retirees = avant.filter((x) => !apres.includes(x));
  if (ajoutees.length || retirees.length) return [ajoutees.length ? `visa ajouté : ${liste(ajoutees)}` : '', retirees.length ? `visa retiré : ${liste(retirees)}` : ''].filter(Boolean).join(' ; ');
  if (!egal(avant, apres)) return 'l\'ordre des visas change';
  const changees = a.steps.map((e, i) => (egal(e, b.steps[i]) ? null : avant[i])).filter(Boolean);
  if (changees.length) return `le visa ${liste(changees)} n'a plus le même approbateur, la même condition ou le même délai`;
  const conduite = ({ steps, label, id, description, ...reste }) => reste;
  return egal(conduite(a), conduite(b)) ? null : 'ses règles de décision changent';
}
