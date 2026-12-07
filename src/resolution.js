// Modèle résolu : un seul document JSON, déduit d'un projet valide, où tout est explicite — références
// qualifiées (« module:Nom »), valeurs par défaut posées, formes courtes développées, workflows et
// règles rattachés à leurs entités. C'est ce que lisent le moteur d'exécution de référence, le
// générateur de maquettes et les cibles : aucun d'eux ne relit les fichiers du projet.
// Format décrit dans docs/modele-resolu.md.
import { REGLES_PLATEFORME } from './regles.js';

export const FORMAT_MODELE = 'defar-modele/1';

/** Notifications fournies par le moteur de workflow (modèles par défaut, sans fichier). */
export const NOTIFICATIONS_INTEGREES = {
  'approval-requested': {
    label: "Demande d'approbation",
    channels: ['inApp', 'email'],
    subject: 'Votre décision est attendue : {{_display}}',
    body: 'Étape « {{_step}} » — {{_entity}} « {{_display}} ».',
  },
  'approval-reminder': {
    label: "Relance d'approbation",
    channels: ['inApp', 'email'],
    subject: 'Relance : votre décision est attendue pour {{_display}}',
    body: 'Étape « {{_step}} » — {{_entity}} « {{_display}} », en attente depuis le {{_since}}.',
  },
};

const A_UN = new Set(['manyToOne', 'oneToOne']);
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const qualifier = (module, nom) => (nom.includes(':') ? nom : `${module}:${nom}`);
const sansVide = (objet) => Object.fromEntries(Object.entries(objet).filter(([, v]) => v !== undefined));

/** « nomComplet » → « Nom complet » : libellé d'un membre qui n'en déclare pas. */
export function libelleParDefaut(nom) {
  const mots = nom.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return mots.charAt(0).toUpperCase() + mots.slice(1);
}

export class ErreurResolution extends Error {
  constructor(message) {
    super(message);
    this.name = 'ErreurResolution';
  }
}

/**
 * Résout un projet chargé (chargerProjet) et valide (verifierProjet sans erreur).
 * Rend { modele, essai } : le modèle de l'application, et le jeu d'essai (horloge, personas, données
 * d'essai, scénarios) qui ne fait pas partie de l'application livrée.
 */
export function resoudreProjet(projet) {
  if (!projet.app) throw new ErreurResolution('le manifeste app.json est absent ou invalide');
  const modules = [...projet.modules.values()];
  for (const m of modules) {
    if (!m.module || !m.domain) {
      throw new ErreurResolution(`les métadonnées du module « ${m.nom} » ne sont pas disponibles${m.origine === 'catalogue' ? ' : indiquer le dossier du catalogue' : ''}`);
    }
  }
  const app = projet.app;

  // Noms des règles de chaque module, pour distinguer une règle du module d'une règle de la plateforme.
  const reglesLocales = new Map(modules.map((m) => [m.nom, new Set(
    [...m.features.values()].flatMap((f) => Object.keys(f.rules?.document?.rules ?? {})),
  )]));
  const qualifierRegle = (module, ref) => {
    if (ref.includes(':')) return ref;
    if (!reglesLocales.get(module)?.has(ref) && Object.hasOwn(REGLES_PLATEFORME, ref)) return ref;
    return `${module}:${ref}`;
  };

  /** Qualifie les appels de règles et les rôles cités par une expression. */
  const expression = (module, expr) => {
    if (Array.isArray(expr)) return expr.map((e) => expression(module, e));
    if (!estObjet(expr)) return expr;
    const cles = Object.keys(expr);
    if (cles.length !== 1) return Object.fromEntries(cles.map((k) => [k, expression(module, expr[k])]));
    const [op] = cles;
    const args = expr[op];
    if (op === 'var') return expr;
    if (op === 'rule') {
      const [ref, params] = Array.isArray(args) ? args : [args];
      if (typeof ref !== 'string') return expr;
      const qualifiee = qualifierRegle(module, ref);
      return params === undefined ? { rule: qualifiee } : { rule: [qualifiee, parametres(module, ref, params)] };
    }
    if (op === 'hasRole') {
      const [role] = Array.isArray(args) ? args : [args];
      return { hasRole: typeof role === 'string' ? qualifier(module, role) : expression(module, role) };
    }
    return { [op]: expression(module, args) };
  };
  /** Paramètres d'un appel de règle : expressions, sauf les paramètres « field » et « role » (noms). */
  const parametres = (module, ref, params) => Object.fromEntries(Object.entries(params ?? {}).map(([nom, valeur]) => {
    if (ref === 'roleMembers' && nom === 'role' && typeof valeur === 'string') return [nom, qualifier(module, valeur)];
    return [nom, typeof valeur === 'string' ? valeur : expression(module, valeur)];
  }));

  const modele = {
    format: FORMAT_MODELE,
    app: sansVide({
      name: app.name,
      label: app.label,
      description: app.description,
      version: app.version,
      locale: { language: 'fr', timezone: 'UTC', ...app.locale },
      designSystem: app.designSystem ?? {},
      target: app.target,
      auth: sansVide({
        provider: app.auth?.provider ?? null,
        user: app.auth?.user ?? null,
        rolesClaim: app.auth?.rolesClaim,
      }),
    }),
    modules: {},
    roles: {},
    menu: [],
    enums: {},
    entities: {},
    rules: {},
    moduleRoles: {},
    features: {},
    screens: {},
    workflows: [],
    events: {},
    subscriptions: [],
    notifications: {},
    elements: [],
    seed: [],
    toImplement: [],
  };
  for (const [nom, def] of Object.entries(REGLES_PLATEFORME)) {
    modele.rules[nom] = { name: nom, platform: true, usage: def.usage, description: def.description, params: def.params, kind: 'platform' };
  }
  for (const [id, def] of Object.entries(NOTIFICATIONS_INTEGREES)) {
    modele.notifications[id] = { id, builtin: true, entity: null, event: null, screen: null, ...def };
  }

  const aImplementer = (partie) => modele.toImplement.push(sansVide(partie));
  const masques = new Set(); // éléments retirés par les personnalisations (« module:screens.id »…)
  for (const [nomModule, perso] of Object.entries(app.customizations ?? {})) {
    for (const element of perso.hide ?? []) masques.add(`${nomModule}:${element}`);
  }

  for (const m of modules) {
    const M = m.nom;
    modele.modules[M] = sansVide({ name: M, label: m.module.label ?? M, description: m.module.description, version: m.module.version, origin: m.origine === 'local' ? 'local' : 'catalog' });

    // ---- énumérations
    for (const [nom, def] of Object.entries(m.domain.enums ?? {})) {
      modele.enums[`${M}:${nom}`] = Array.isArray(def)
        ? { label: libelleParDefaut(nom), values: def.map((code) => ({ code, label: code })) }
        : sansVide({ label: def.label ?? libelleParDefaut(nom), description: def.description, values: def.values });
    }

    // ---- entités
    for (const [nom, e] of Object.entries(m.domain.entities ?? {})) {
      const ref = `${M}:${nom}`;
      const membres = {};
      for (const [nomAttribut, a] of Object.entries(e.attributes ?? {})) {
        const commun = sansVide({
          name: nomAttribut,
          label: a.label ?? libelleParDefaut(nomAttribut),
          description: a.description,
          help: a.help,
          required: a.required || undefined,
          readOnly: a.readOnly || undefined,
          default: estObjet(a.default) ? { expr: expression(M, a.default.expr) } : a.default,
        });
        if (a.type === 'reference') {
          membres[nomAttribut] = { kind: 'relation', relation: 'manyToOne', target: qualifier(M, a.reference), reference: true, ...commun };
          continue;
        }
        const { type, label, description, help, required, readOnly, default: _d, computed, reference, enum: enumeration, ...options } = a;
        const membre = { kind: 'attribute', type, ...commun, ...options };
        if (a.unique) membre.unique = true;
        if (enumeration) membre.enum = qualifier(M, enumeration);
        if (computed) {
          if (computed.toImplement) {
            const element = `${M}:entities.${nom}.attributes.${nomAttribut}`;
            membre.computed = { toImplement: true, element, description: computed.description };
            aImplementer({ element, module: M, kind: 'computed', usage: 'computation', entity: ref, description: computed.description });
          } else {
            membre.computed = { expr: expression(M, computed.expr), description: computed.description };
          }
        }
        membres[nomAttribut] = membre;
      }
      for (const [nomRelation, r] of Object.entries(e.relations ?? {})) {
        membres[nomRelation] = sansVide({
          kind: 'relation',
          relation: r.kind,
          target: qualifier(M, r.target),
          name: nomRelation,
          label: r.label ?? libelleParDefaut(nomRelation),
          description: r.description,
          required: r.required || undefined,
          readOnly: r.readOnly || undefined,
          composition: r.composition || undefined,
          inverse: r.inverse,
          default: r.default ? { expr: expression(M, r.default.expr) } : undefined,
        });
      }
      modele.entities[ref] = sansVide({
        module: M,
        name: nom,
        label: e.label,
        description: e.description,
        display: e.display ?? null,
        key: e.key ?? null,
        referenceList: Boolean(e.referenceList),
        behaviors: { audit: true, softDelete: true, optimisticLock: true, history: false, ...e.behaviors },
        members: membres,
        constraints: (e.constraints ?? []).map((c) => sansVide({
          ...c,
          expr: c.expr === undefined ? undefined : expression(M, c.expr),
          when: c.when === undefined ? undefined : expression(M, c.when),
        })),
        validations: [],
        workflows: [],
      });
    }

    // ---- rôles du module
    for (const [nom, role] of Object.entries(m.roles?.roles ?? {})) {
      const entites = {};
      for (const [nomEntite, droits] of Object.entries(role.entities ?? {})) {
        const d = typeof droits === 'string' ? { access: droits } : droits;
        let filtre = null;
        if (d.filter) {
          const { rule, description, expr, ...params } = d.filter;
          if (rule === 'expr') filtre = { expr: expression(M, expr) };
          else if (rule === 'toImplement') {
            const element = `${M}:roles.${nom}.${nomEntite}`;
            filtre = { toImplement: true, element, description };
            aImplementer({ element, module: M, kind: 'roleFilter', usage: 'filter', entity: `${M}:${nomEntite}`, description });
          } else filtre = { rule: qualifierRegle(M, rule), with: parametres(M, rule, params) };
        }
        const ecriture = d.access === 'write';
        entites[`${M}:${nomEntite}`] = {
          access: d.access,
          create: ecriture && d.create !== false,
          update: ecriture && d.update !== false,
          delete: ecriture && d.delete !== false,
          attributes: d.attributes ?? {},
          filter: filtre,
        };
      }
      modele.moduleRoles[`${M}:${nom}`] = sansVide({
        module: M, name: nom, label: role.label, description: role.description,
        // Une fonctionnalité masquée n'existe pas dans le modèle résolu : les rôles ne la citent plus.
        features: (role.features ?? []).filter((f) => !masques.has(`${M}:features.${f}`)).map((f) => `${M}:${f}`),
        entities: entites,
      });
    }

    // ---- événements
    const exportes = new Set(m.module.exports?.events ?? []);
    for (const [nom, ev] of Object.entries(m.events?.events ?? {})) {
      modele.events[`${M}:${nom}`] = sansVide({
        module: M, name: nom, label: ev.label ?? nom, description: ev.description, version: ev.version,
        entity: ev.entity ? `${M}:${ev.entity}` : null,
        payload: ev.payload,
        lifecycle: ev.lifecycle ?? null,
        exported: exportes.has(nom),
        external: Boolean(ev.external),
        delivery: ev.delivery,
      });
    }

    // ---- modèles de notification
    for (const [id, n] of Object.entries(m.notifications?.notifications ?? {})) {
      modele.notifications[`${M}:${id}`] = sansVide({
        module: M, id, label: n.label ?? id, description: n.description,
        entity: n.entity ? qualifier(M, n.entity) : null,
        event: n.event ? qualifier(M, n.event) : null,
        channels: n.channels ?? ['inApp'],
        subject: n.subject,
        body: n.body ?? '',
        screen: n.screen ? `${M}:${n.screen}` : null,
      });
    }

    // ---- données de référence
    for (const jeu of m.data.values()) {
      if (jeu.document?.kind === 'seed') modele.seed.push({ entity: `${M}:${jeu.document.entity}`, rows: jeu.document.rows });
    }

    // ---- fonctionnalités : règles, écrans, workflows, abonnements
    for (const [nomFeature, f] of m.features) {
      if (!f.document) throw new ErreurResolution(`la fonctionnalité « ${M}:${nomFeature} » est invalide`);
      const F = `${M}:${nomFeature}`;
      if (masques.has(`${M}:features.${nomFeature}`)) continue;

      for (const [nom, r] of Object.entries(f.rules?.document?.rules ?? {})) {
        const ref = `${M}:${nom}`;
        const regle = sansVide({
          module: M, name: nom, feature: F, usage: r.usage,
          entity: r.entity ? qualifier(M, r.entity) : null,
          label: r.label ?? libelleParDefaut(nom), description: r.description, message: r.message,
          params: r.params, source: r.source,
        });
        if (r.toImplement) {
          regle.kind = 'toImplement';
          regle.element = `${M}:rules.${nom}`;
          aImplementer({ element: regle.element, module: M, kind: 'rule', usage: r.usage, entity: regle.entity, description: r.description, params: r.params, source: r.source, message: r.message });
        } else if (r.expr !== undefined) {
          regle.kind = 'expr';
          regle.expr = expression(M, r.expr);
        } else {
          regle.kind = 'call';
          regle.rule = qualifierRegle(M, r.rule);
          regle.with = parametres(M, r.rule, r.with);
        }
        modele.rules[ref] = regle;
      }

      const ecrans = [];
      for (const [id, s] of f.screens) {
        if (!s.document) throw new ErreurResolution(`l'écran « ${M}:${id} » est invalide`);
        if (masques.has(`${M}:screens.${id}`)) continue;
        ecrans.push(`${M}:${id}`);
        modele.screens[`${M}:${id}`] = sansVide({
          module: M, feature: F, id, title: s.document.title, description: s.document.description,
          template: s.document.template,
          entity: s.document.entity ? `${M}:${s.document.entity}` : null,
          content: contenuEcran(s.document.content, M, qualifierRegle),
        });
      }

      modele.features[F] = sansVide({
        module: M, name: nomFeature, label: f.document.label, description: f.document.description,
        screens: ecrans,
        menu: (f.document.menu ?? []).filter((e) => !masques.has(`${M}:screens.${e.screen}`)).map((e) => sansVide({
          id: `${M}:${e.id}`, label: e.label, icon: e.icon, category: e.category, screen: `${M}:${e.screen}`, feature: F,
        })),
        api: (f.document.api ?? []).map((a) => sansVide({
          ...a,
          id: `${M}:${a.id}`,
          entity: a.entity ? `${M}:${a.entity}` : undefined,
          filter: a.filter ? qualifierRegle(M, a.filter) : undefined,
          visibility: a.visibility ?? 'internal',
        })),
      });
      for (const a of f.document.api ?? []) {
        if (a.operation === 'custom') {
          aImplementer({ element: `${M}:api.${a.id}`, module: M, kind: 'api', usage: 'api', description: a.description, inputs: a.inputs, outputs: a.outputs });
        }
      }

      for (const [nomFichier, el] of f.elements) {
        const doc = el.document;
        if (!doc) throw new ErreurResolution(`l'élément « ${el.fichier} » est illisible`);
        if (doc.type === 'workflow') {
          modele.workflows.push(workflow(doc, M, F, nomFichier.replace(/\.json$/, ''), { expression, qualifierRegle, parametres }));
        } else {
          modele.elements.push({ module: M, feature: F, file: nomFichier, type: doc.type ?? null, document: doc });
        }
      }

      for (const a of f.subscriptions?.document?.subscriptions ?? []) {
        const { reaction } = a;
        let resolue;
        if (reaction.notify) {
          const { to, template } = reaction.notify;
          const versRole = estObjet(to) && Object.keys(to).length === 1 && typeof to.role === 'string';
          resolue = { notify: { to: versRole ? { role: `${M}:${to.role}` } : expression(M, to), template: `${M}:${template}` } };
        } else if (reaction.create) {
          resolue = { create: { entity: `${M}:${reaction.create.entity}`, set: Object.fromEntries(Object.entries(reaction.create.set).map(([k, v]) => [k, expression(M, v)])) } };
        } else if (reaction.callApi) {
          resolue = { callApi: `${M}:${reaction.callApi}` };
        } else {
          const element = `${M}:subscriptions.${a.id}`;
          resolue = { toImplement: true, element, description: reaction.toImplement };
          aImplementer({ element, module: M, kind: 'reaction', usage: 'reaction', event: qualifier(M, a.event), description: reaction.toImplement });
        }
        modele.subscriptions.push(sansVide({
          id: `${M}:${a.id}`, module: M, feature: F, label: a.label,
          event: qualifier(M, a.event),
          when: a.when === undefined ? undefined : expression(M, a.when),
          reaction: resolue,
        }));
      }
    }
  }

  // ---- rattachements : validations d'office, workflows, attribut d'état, relations inverses
  for (const [ref, regle] of Object.entries(modele.rules)) {
    if (regle.usage === 'validation' && regle.entity && modele.entities[regle.entity]) modele.entities[regle.entity].validations.push(ref);
  }
  for (const w of modele.workflows) {
    const entite = modele.entities[w.entity];
    if (!entite) continue;
    entite.workflows.push(w.id);
    if (entite.members[w.stateField]) entite.members[w.stateField].state = true;
  }
  for (const [ref, entite] of Object.entries(modele.entities)) {
    for (const [nom, membre] of Object.entries(entite.members)) {
      if (membre.kind !== 'relation' || membre.relation !== 'oneToMany' || membre.inverse) continue;
      // Relation vers plusieurs sans inverse déclarée : la cible porte un lien technique vers son parent.
      const cible = modele.entities[membre.target];
      if (!cible) continue;
      const lien = `_${entite.name}_${nom}`;
      cible.members[lien] = { kind: 'relation', relation: 'manyToOne', target: ref, name: lien, label: entite.label.singular, hidden: true, inverse: nom };
      membre.inverse = lien;
    }
  }

  // ---- rôles applicatifs et menu
  for (const [nom, role] of Object.entries(app.roles ?? {})) {
    modele.roles[nom] = sansVide({ name: nom, label: role.label ?? libelleParDefaut(nom), description: role.description, includes: role.includes });
  }
  const entrees = new Map(Object.values(modele.features).flatMap((f) => f.menu.map((e) => [e.id, e])));
  for (const groupe of app.menu ?? []) {
    const items = groupe.from
      ? [...entrees.values()].filter((e) => e.id.startsWith(`${groupe.from}:`))
      : (groupe.items ?? []).map((id) => entrees.get(id)).filter(Boolean);
    if (items.length) modele.menu.push(sansVide({ group: groupe.group, icon: groupe.icon, items }));
  }

  return { modele, essai: jeuDEssai(projet, modele, { qualifierRegle }) };
}

/** Contenu d'un écran : format wf conservé, ajouts de la plateforme qualifiés. */
function contenuEcran(contenu, module, qualifierRegle) {
  const noeud = (n) => {
    if (Array.isArray(n)) return n.map(noeud);
    if (!estObjet(n)) return n;
    const [nom] = Object.keys(n);
    const corps = n[nom];
    if (Array.isArray(corps)) return { [nom]: corps.map(noeud) };
    if (!estObjet(corps)) return n;
    const resolu = {};
    for (const [cle, valeur] of Object.entries(corps)) {
      if (cle === 'content') resolu.content = Array.isArray(valeur) ? valeur.map(noeud) : noeud(valeur);
      else if (cle === 'slots') resolu.slots = Object.fromEntries(Object.entries(valeur).map(([s, c]) => [s, Array.isArray(c) ? c.map(noeud) : noeud(c)]));
      else if (cle === 'screen') resolu.screen = `${module}:${valeur}`;
      else if (cle === 'entity') resolu.entity = `${module}:${valeur}`;
      else if (cle === 'roles') resolu.roles = valeur.map((r) => `${module}:${r}`);
      else if (cle === 'filter' || cle === 'when') resolu[cle] = qualifierRegle(module, valeur);
      else resolu[cle] = valeur;
    }
    return { [nom]: resolu };
  };
  return Array.isArray(contenu) ? contenu.map(noeud) : noeud(contenu);
}

/** Workflow (type fourni par business-lifecycle) : formes développées, références qualifiées. */
function workflow(doc, M, F, nom, { expression, qualifierRegle, parametres }) {
  const approbateur = (a) => {
    if (!a) return undefined;
    if (a.role) return { role: `${M}:${a.role}` };
    if (a.user) return { user: a.user };
    const { rule, ...params } = a;
    return { rule: qualifierRegle(M, rule), with: parametres(M, rule, params) };
  };
  const action = (a) => {
    if (a.notify) {
      const { to, template } = a.notify;
      const versRole = estObjet(to) && Object.keys(to).length === 1 && typeof to.role === 'string';
      return { notify: { to: versRole ? { role: `${M}:${to.role}` } : expression(M, to), template: `${M}:${template}` } };
    }
    if (a.set) return { set: { field: a.set.field, value: expression(M, a.set.value) } };
    return { emit: `${M}:${a.emit}` };
  };
  return sansVide({
    id: `${F}/${nom}`,
    module: M,
    feature: F,
    label: doc.label,
    entity: `${M}:${doc.entity}`,
    stateField: doc.stateField,
    initial: doc.initial,
    final: doc.final ?? [],
    editableStates: doc.editableStates ?? [doc.initial],
    transitions: doc.transitions.map((t) => sansVide({
      id: t.id,
      label: t.label ?? libelleParDefaut(t.id),
      from: Array.isArray(t.from) ? t.from : [t.from],
      to: t.to,
      roles: (t.roles ?? []).map((r) => `${M}:${r}`),
      when: t.when === undefined ? undefined : expression(M, t.when),
      requires: t.requires ?? [],
      approval: t.approval ?? null,
      onComplete: (t.onComplete ?? []).map(action),
    })),
    approvals: Object.fromEntries(Object.entries(doc.approvals ?? {}).map(([id, c]) => [id, sansVide({
      id,
      label: c.label ?? id,
      mode: c.mode ?? 'sequential',
      quorum: c.quorum ?? 'all',
      onReject: c.onReject ?? null,
      onNoApprover: c.onNoApprover ?? 'block',
      allowSelfApproval: Boolean(c.allowSelfApproval),
      steps: c.steps.map((s) => sansVide({
        label: s.label,
        approver: approbateur(s.approver),
        when: s.when === undefined ? undefined : expression(M, s.when),
        timeout: s.timeout,
        onTimeout: s.onTimeout,
        escalateTo: approbateur(s.escalateTo),
      })),
    })])),
  });
}

/** Jeu d'essai : horloge, personas, données d'essai (des modules, puis propres au projet) et scénarios, références qualifiées. */
function jeuDEssai(projet, modele, { qualifierRegle }) {
  const essai = {
    clock: projet.trial?.document?.clock ?? null,
    personas: projet.trial?.document?.personas ?? {},
    data: [],
    scenarios: [],
  };
  for (const m of projet.modules.values()) {
    const M = m.nom;
    const q = (nom) => qualifier(M, nom);
    for (const jeu of m.data.values()) {
      if (jeu.document && jeu.document.kind !== 'seed') essai.data.push({ entity: q(jeu.document.entity), rows: jeu.document.rows });
    }
    const cible = (c) => (typeof c === 'string' ? c : { entity: q(c.entity), key: c.key });
    for (const [nomFeature, f] of m.features) {
      for (const s of f.scenarios?.document?.scenarios ?? []) {
        essai.scenarios.push(sansVide({
          ...s,
          id: `${M}:${s.id}`,
          module: M,
          feature: `${M}:${nomFeature}`,
          covers: s.covers?.map((c) => `${M}:${c}`),
          given: s.given?.map((g) => ({ entity: q(g.entity), rows: g.rows })),
          steps: s.steps.map((e) => {
            const etape = { ...e };
            for (const cle of ['create', 'list', 'emit']) if (etape[cle]) etape[cle] = q(etape[cle]);
            for (const cle of ['update', 'delete', 'read', 'on']) if (etape[cle] !== undefined) etape[cle] = cible(etape[cle]);
            if (etape.screen) etape.screen = `${M}:${etape.screen}`;
            if (etape.aggregate) {
              const a = { ...etape.aggregate };
              if (a.screen) a.screen = `${M}:${a.screen}`;
              if (a.entity) a.entity = q(a.entity);
              if (a.filter) a.filter = qualifierRegle(M, a.filter);
              etape.aggregate = a;
            }
            for (const cle of ['calendar', 'validate']) if (etape[cle]) etape[cle] = { ...etape[cle], screen: `${M}:${etape[cle].screen}` };
            if (etape.filter) etape.filter = qualifierRegle(M, etape.filter);
            if (etape.expect) {
              const x = { ...etape.expect };
              for (const cle of ['contains', 'excludes']) if (x[cle]) x[cle] = x[cle].map(cible);
              if (x.emitted) x.emitted = x.emitted.map(q);
              if (x.notified) x.notified = x.notified.map((n) => ({ to: n.to, template: Object.hasOwn(NOTIFICATIONS_INTEGREES, n.template) ? n.template : `${M}:${n.template}` }));
              etape.expect = x;
            }
            return etape;
          }),
        }));
      }
    }
  }
  // Annuaire et données propres au projet (trial.json), après ceux des modules : ils peuvent les citer.
  for (const jeu of projet.trial?.document?.data ?? []) essai.data.push({ entity: jeu.entity, rows: jeu.rows });
  return essai;
}

export { A_UN };
