// Circuits gardés de la version précédente (docs/conception-mise-a-jour.md, M7) : une demande en cours finit selon les
// visas de la version qui a ouvert son circuit. Ce fichier dit si c'est encore possible, et écrit la définition gardée
// avec les noms d'aujourd'hui. Fonctions pures.
//
// Gardé : le circuit entier (étapes, approbateurs, conditions, délais, personnes écartées,
// remplaçants admis), l'action qu'il franchit et
// l'action de refus, avec leurs effets. Suivent la nouvelle version : le libellé des actions et les champs qu'elles
// exigent (l'écran les demande), le contenu des règles citées et la valeur des paramètres.
import { notificationsDesRemplacements } from '../resolution.js';
import { traducteur } from './noms.js';
import { lireMesure } from '../operateurs.js';

const dit = (x) => `« ${x} »`;

/** Action du modèle de départ, avec les noms d'aujourd'hui ; son libellé et ses champs exigés sont ceux d'aujourd'hui. */
function actionTraduite(noms, w, t, aujourdHui) {
  const membre = (m) => noms.suivreChemin(w.entity, [m])[0];
  const effet = (a) => ({
    ...noms.traduire(a, w.entity),
    ...(a.set ? { set: { ...a.set, field: membre(a.set.field), value: noms.traduire(a.set.value, w.entity) } } : {}),
    ...(a.assign ? { assign: membre(a.assign) } : {}),
    ...(a.run ? { run: noms.suivi.actions.get(a.run) ?? a.run } : {}),
    ...(a.produce ? { produce: { ...a.produce, document: noms.suivi.documents.get(a.produce.document) ?? a.produce.document, attachTo: membre(a.produce.attachTo) } } : {}),
  });
  return {
    ...t, label: aujourdHui.label, requires: aujourdHui.requires ?? [],
    from: t.from.map((e) => noms.etatDe(w, e)), to: noms.etatDe(w, t.to),
    ...('when' in t ? { when: noms.traduire(t.when, w.entity) } : {}),
    onComplete: (t.onComplete ?? []).map(effet),
  };
}

const actionDe = (w, id) => w?.transitions.find((t) => t.id === id);

/** Définition gardée d'un circuit, telle que le modèle livré la porte sous `formerCircuits`. */
function definition(noms, w, t, apres, version) {
  const nouveau = apres.workflows.find((x) => x.id === w.id);
  const approval = noms.circuitTraduit(w, t.approval);
  const refus = approval.onReject && actionDe(w, approval.onReject);
  return {
    version, workflow: w.id, transition: actionTraduite(noms, w, t, actionDe(nouveau, t.id)),
    reject: refus ? actionTraduite(noms, w, refus, actionDe(nouveau, refus.id)) : null, approval,
  };
}

/** Règles citées par une définition : celles qui désignent un approbateur et celles des conditions. */
function reglesCitees(valeur, trouvees = new Set()) {
  if (Array.isArray(valeur)) valeur.forEach((v) => reglesCitees(v, trouvees));
  else if (valeur && typeof valeur === 'object') {
    for (const [cle, v] of Object.entries(valeur)) {
      const nom = cle === 'rule' && (Array.isArray(v) ? v[0] : v);
      if (typeof nom === 'string') trouvees.add(nom);
      reglesCitees(v, trouvees);
    }
  }
  return trouvees;
}

/** Pourquoi un circuit ouvert ne peut plus finir comme prévu dans le nouveau modèle, en quelques mots chacun ; vide s'il le peut. */
export function obstacles(noms, w, t, apres) {
  const { avant } = noms;
  const nouveau = apres.workflows.find((x) => x.id === w.id);
  if (!nouveau) return ['le cycle de vie est retiré'];
  const circuit = w.approvals[t.approval];
  const refus = circuit.onReject && actionDe(w, circuit.onReject);
  const absentes = [t, refus].filter((x) => x && !actionDe(nouveau, x.id));
  if (absentes.length) return absentes.map((x) => `l'action ${dit(x.label ?? x.id)} n'existe plus`);
  const d = definition(noms, w, t, apres, null);
  const manques = new Set();
  const existe = (table, ref, mot, ancienne = {}) => { if (ref && !(ref in (table ?? {}))) manques.add(`${mot} ${dit(ancienne?.[ref]?.label ?? ref)} n'existe plus`); };
  const entite = noms.entiteDe(w.entity);
  const anciens = new Set(Object.keys(avant.entities[w.entity].members).map((m) => noms.suivreChemin(w.entity, [m])[0]));
  const chemin = (texte, depart = entite) => {
    let ici = depart;
    for (const [i, m] of texte.split('.').entries()) {
      if (m === 'id' || (i === 0 && depart === entite && !anciens.has(m))) return;
      const membre = apres.entities[ici]?.members[m];
      if (!membre) { manques.add(`le champ ${dit(texte)} n'existe plus`); return; }
      if (!membre.target) return;
      ici = membre.target;
    }
  };
  const parcourir = (v, mesuree) => {
    if (Array.isArray(v)) v.forEach((x) => parcourir(x, mesuree));
    else if (v && typeof v === 'object') {
      for (const [cle, x] of Object.entries(v)) {
        const mesure = cle === 'measure' ? lireMesure(x) : null;
        if (mesure) {
          existe(apres.entities, mesure.entite, 'l\'objet', avant.entities);
          if (apres.entities[mesure.entite] && mesure.champ) chemin(mesure.champ, mesure.entite);
          if (apres.entities[mesure.entite]) parcourir(mesure.condition, mesure.entite);
        } else if (cle === 'var' && typeof x === 'string') chemin(x, mesuree);
        else if (cle === 'self' && typeof x === 'string') chemin(x);
        else if (cle === 'setting' && typeof x === 'string') existe(apres.settings, x, 'le paramètre', avant.settings);
        else if (cle === 'role' && typeof x === 'string') existe(apres.moduleRoles, x, 'le rôle', avant.moduleRoles);
        else parcourir(x, mesuree);
      }
    }
  };
  parcourir(d);
  for (const r of reglesCitees(d)) existe(apres.rules, r, 'la règle', avant.rules);
  for (const m of d.approval.excludeApprovers ?? []) chemin(m);
  const etats = new Set((apres.enums[apres.entities[entite]?.members[nouveau.stateField]?.enum]?.values ?? []).map((v) => v.code));
  for (const action of [d.transition, d.reject].filter(Boolean)) {
    if (!etats.has(action.to)) manques.add(`l'état ${dit(action.to)} n'existe plus`);
    for (const a of action.onComplete) {
      existe(apres.notifications, a.notify?.template, 'le modèle de notification', avant.notifications);
      existe(apres.events, a.emit, 'l\'événement', avant.events);
      existe(apres.documents, a.produce?.document, 'le document');
      existe(apres.actions, a.run, 'l\'action', avant.actions);
      for (const m of [a.set?.field, a.assign, a.produce?.attachTo]) if (m) chemin(m);
    }
  }
  return [...manques];
}

/** Règles que cite un circuit et dont le contenu change : une demande en cours suit la nouvelle. */
export function reglesChangees(noms, w, t, apres) {
  const cite = [...reglesCitees(w.approvals[t.approval])];
  return cite.filter((r) => noms.avant.rules[r] && apres.rules[r]
    && JSON.stringify(noms.traduire(noms.avant.rules[r], w.entity)) !== JSON.stringify(apres.rules[r])).map((r) => apres.rules[r].label ?? r);
}

/** Le modèle de départ, où un circuit gardé d'une version encore plus ancienne reprend sa place. */
function avecLeCircuit(modele, { workflow, transition, reject, approval }) {
  return {
    ...modele, workflows: modele.workflows.map((w) => (w.id !== workflow ? w : {
      ...w, transitions: w.transitions.map((t) => (t.id === transition.id ? transition : t.id === reject?.id ? reject : t)),
      approvals: { ...w.approvals, [transition.approval]: approval },
    })),
  };
}

/** Nom d'un circuit gardé dans une ligne du plan et dans sa décision. */
export const elementGarde = (g) => `${g.workflow}.${g.transition.id}@${g.version}`;

/**
 * Circuits gardés des versions d'avant celle de départ : leur définition sous les noms d'aujourd'hui, et ce qui les
 * empêche désormais de finir.
 */
export function circuitsHerites({ avant, apres, renommages, gardes }) {
  return gardes.map((g) => {
    const noms = traducteur(avecLeCircuit(avant, g), renommages);
    // L'identifiant du cycle et celui de l'action ont pu changer : l'ordre, lui, est gardé.
    const w = noms.avant.workflows[avant.workflows.findIndex((x) => x.id === g.workflow)];
    const t = w.transitions[avant.workflows.find((x) => x.id === g.workflow).transitions.findIndex((x) => x.id === g.transition.id)];
    const empeche = obstacles(noms, w, t, apres);
    return { workflow: w.id, transition: { id: t.id }, version: g.version, label: g.approval.label ?? t.label ?? t.id, empeche, definition: empeche.length ? null : definition(noms, w, t, apres, g.version) };
  });
}

/**
 * Définitions que le modèle livré garde pour ses demandes en cours : celles des versions d'avant encore utiles, puis
 * celles de la version de départ que l'analyste laisse finir comme prévu.
 * @param {{ avant: object, apres: object, renommages: object[], gardes: object[], decisions: object[] }} entree
 *   gardes : `formerCircuits` de la version de départ
 */
export function circuitsGardes({ avant, apres, renommages, gardes, decisions }) {
  const choix = new Map(decisions.filter((d) => d.code === 'circuit-change').map((d) => [d.element, d.choice]));
  const herites = circuitsHerites({ avant, apres, renommages, gardes })
    .filter((h) => h.definition && choix.get(`${h.workflow}.${h.transition.id}`) !== 'restart').map((h) => h.definition);
  const noms = traducteur(avant, renommages);
  const finis = noms.avant.workflows.flatMap((w) => w.transitions.filter((t) => t.approval && choix.get(`${w.id}.${t.id}`) === 'finish')
    .map((t) => definition(noms, w, t, apres, avant.app.version)));
  return [...herites, ...finis];
}

/**
 * Modèle à livrer : le modèle résolu et, s'il y en a, les circuits gardés, avec les capacités qui les exécutent. Un
 * circuit gardé peut employer une option que plus aucun circuit du nouveau modèle n'emploie : elle est requise aussi.
 */
export function avecCircuitsGardes(modele, gardes) {
  if (!gardes.length) return modele;
  const { format, capabilities = [], ...reste } = modele;
  const porte = (option) => gardes.some((g) => g.approval[option]);
  const requises = new Set([...capabilities, 'formerCircuits/1']);
  if (porte('excludeApprovers')) requises.add('excludedApprovers/1');
  if (porte('delegation')) {
    requises.add('delegation/1');
    reste.notifications = { ...notificationsDesRemplacements(), ...reste.notifications };
  }
  return { format: 'defar-modele/2', capabilities: [...requises].sort(), ...reste, formerCircuits: gardes };
}
