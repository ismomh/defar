// Modèle résolu : un seul document JSON, déduit d'un projet valide, où tout est explicite — références
// qualifiées (« module:Nom »), valeurs par défaut posées, formes courtes développées, workflows et
// règles rattachés à leurs entités. C'est ce que lisent le moteur d'exécution de référence, le
// générateur de maquettes et les cibles : aucun d'eux ne relit les fichiers du projet.
// Format décrit dans docs/modele-resolu.md.
import { REGLES_PLATEFORME } from './regles.js';
import { traducteurCharge } from './types.js';
import { lireEtape } from './actions.js';
import { libelleParDefaut } from './noms.js';
import { extensionDuTransport } from './ressources.js';
import { dessinsDuModele } from './icones/index.js';
import { champsDesRangees, cheminDuGabarit, inventaireDe, inventaireResolu } from './documents.js';
import {
  qualifier, reecritures, contexteDeTraduction, traduireElement, versionDeLElement, empreinte, empreinteDesLectures,
  nomDeConfig, capacitesRequises,
} from './primitives.js';

/** Format du modèle résolu sans primitive nouvelle ; avec des capacités requises, FORMAT_MODELE_2. */
export const FORMAT_MODELE = 'defar-modele/1';
export const FORMAT_MODELE_2 = 'defar-modele/2';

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

/** Modèles intégrés de plus pour un modèle qui admet des remplaçants (docs/conception-remplacements.md, D12). */
export const NOTIFICATIONS_DES_REMPLACEMENTS = {
  'replacement-started': {
    label: 'Début d\'un remplacement',
    channels: ['inApp', 'email'],
    subject: 'Vous remplacez {{_absent}}',
    body: 'Du {{_from}} au {{_to}}, vous pouvez décider à la place de {{_absent}}. Demandes déjà en attente : {{_pending}}.',
  },
  'replacement-changed': {
    label: 'Remplacement déclaré ou arrêté',
    channels: ['inApp', 'email'],
    subject: 'Remplacement de {{_absent}} par {{_replacement}}',
    body: '{{_change}} par {{_by}}. Période prévue : du {{_from}} au {{_to}}.',
  },
};

const modeleIntegre = (nom) => Object.hasOwn(NOTIFICATIONS_INTEGREES, nom) || Object.hasOwn(NOTIFICATIONS_DES_REMPLACEMENTS, nom);

const A_UN = new Set(['manyToOne', 'oneToOne']);
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sansVide = (objet) => Object.fromEntries(Object.entries(objet).filter(([, v]) => v !== undefined));

export { libelleParDefaut };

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

  // Réécritures des références (qualification des noms, des règles et des expressions), partagées avec
  // le contexte des traducteurs (primitives.js).
  const ecritures = reecritures(projet);
  const { qualifierRegle, expression, parametres } = ecritures;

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
      email: app.email,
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

  const primitives = { timers: [], services: {} }; // produites par les traducteurs (rubriques de defar-modele/2)
  const parametresApplicatifs = {}; // rubrique settings de defar-modele/2 (docs/conception-parametres.md, section 8)
  const documents = {}; // rubrique documents de defar-modele/2 (docs/conception-documents.md, section 8)
  const actions = {}; // rubrique actions de defar-modele/2 (docs/conception-actions-metier.md, section 4)
  const reprises = {}; // rubrique imports de defar-modele/2 (docs/conception-reprise.md, section 11)
  // Ressources (fichiers non JSON, docs/conception-documents.md, section 8) : celles que citent le modèle (gabarits,
  // logo et police du système de design) ou le jeu d'essai, par l'empreinte de leur contenu ; elles voyagent à côté du
  // modèle (ressources/<empreinte>.<extension>).
  const ressources = new Map();
  modele.app.designSystem = systemeDeDesign(projet, app.designSystem ?? {}, ressources);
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
        if (a.historyValues !== false) delete membre.historyValues; // valeurs gardées par défaut
        // Référence séquentielle (docs/modele-resolu.md) : unique et en lecture seule d'office.
        if (a.sequence) { membre.readOnly = true; membre.unique = true; }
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
          maxItems: r.maxItems,
          inverse: r.inverse,
          default: r.default ? { expr: expression(M, r.default.expr) } : undefined,
          historyValues: r.historyValues === false ? false : undefined,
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
        // dataScope (docs/conception-cloisonnement.md, section 8) : le chemin devient un tableau de segments.
        behaviors: { audit: true, softDelete: true, optimisticLock: true, history: false, ...e.behaviors, ...(e.behaviors?.dataScope ? { dataScope: e.behaviors.dataScope.split('.') } : {}) },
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

    // ---- paramètres applicatifs (settings.json) : définition, références qualifiées
    for (const [nom, p] of Object.entries(m.settings?.settings ?? {})) {
      parametresApplicatifs[`${M}:${nom}`] = sansVide({
        module: M, label: p.label, description: p.description, type: p.type, default: p.default,
        min: p.min, max: p.max, enum: p.enum ? qualifier(M, p.enum) : undefined, unit: p.unit,
      });
    }

    // ---- documents d'un enregistrement (documents.json) : gabarit par l'empreinte de son contenu, avec son inventaire
    for (const [nom, d] of Object.entries(m.documents?.documents ?? {})) {
      const rel = cheminDuGabarit(M, d.template);
      const r = projet.ressources?.get(rel);
      if (!r) throw new ErreurResolution(`gabarit introuvable : ${rel}`);
      ressources.set(r.empreinte, { octets: r.octets, mediaType: r.type, extension: extensionDuTransport(r.type) });
      const [entiteSpecimens, attributSpecimens] = d.specimens ? d.specimens.split('.') : [];
      documents[`${M}:${nom}`] = sansVide({
        module: M, name: nom, label: d.label, description: d.description,
        entity: `${M}:${d.entity}`,
        template: { resource: r.empreinte, name: rel.split('/').at(-1), inventory: inventaireResolu(inventaireDe(r.octets, r.empreinte)) },
        specimens: d.specimens ? { entity: `${M}:${entiteSpecimens}`, attribute: attributSpecimens } : undefined,
        fields: { ...structuredClone(d.fields ?? {}), ...Object.fromEntries(champsDesRangees(d).map((c) => [c.nom, { row: { relation: c.relation, index: c.rang }, ...structuredClone(c.source) }])) },
        rows: d.rows ? Object.fromEntries(Object.entries(d.rows).map(([prefixe, r]) => [prefixe, { relation: r.relation, count: r.count }])) : undefined,
        blank: [...(d.blank ?? [])],
      });
    }

    // ---- reprises de données (imports.json ; docs/conception-reprise.md, sections 0 et 11) : valeurs par défaut
    // explicites (encodage, séparateur, ligne d'en-tête, identité, onExisting), pour qu'une cible n'ait rien à supposer.
    for (const [nom, r] of Object.entries(m.imports?.imports ?? {})) {
      const entite = qualifier(M, r.entity);
      const [Me, Ne] = entite.split(':');
      const definition = projet.modules.get(Me)?.domain?.entities?.[Ne];
      reprises[`${M}:${nom}`] = sansVide({
        module: M, name: nom, label: r.label, description: r.description, entity: entite,
        source: { format: r.source.format, encoding: r.source.encoding ?? 'utf-8', separator: r.source.separator ?? ',', headerRow: r.source.headerRow ?? 1 },
        match: r.match ? [...r.match] : [definition?.key],
        onExisting: r.onExisting ?? 'reject',
        columns: structuredClone(r.columns),
        constants: r.constants ? structuredClone(r.constants) : undefined,
        states: r.states ? structuredClone(r.states) : undefined,
        openCircuits: r.openCircuits ? { author: r.openCircuits.author } : undefined,
        exempt: r.exempt ? sansVide({ notInPast: r.exempt.notInPast ? [...r.exempt.notInPast] : undefined, rules: r.exempt.rules ? r.exempt.rules.map((x) => qualifierRegle(M, x)) : undefined }) : undefined,
        unscoped: r.unscoped,
        correctClosed: r.correctClosed ? { reason: r.correctClosed.reason } : undefined,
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
          ...(d.history ? { history: true } : {}),
        };
      }
      modele.moduleRoles[`${M}:${nom}`] = sansVide({
        module: M, name: nom, label: role.label, description: role.description,
        // Condition de rattachement (docs/conception-cloisonnement.md, décision 8) : recopiée avec sa valeur
        // par défaut explicite, pour qu'une cible n'ait rien à supposer ; absente sinon.
        for: role.for ? { structure: role.for.structure, includeDescendants: role.for.includeDescendants === true } : undefined,
        // Portée sur les entités cloisonnées (décisions 1, 2 et 7) : recopiée telle quelle ; absente sinon.
        scope: role.scope === undefined ? undefined : typeof role.scope === 'string' ? role.scope : { level: role.scope.level },
        // Une fonctionnalité masquée n'existe pas dans le modèle résolu : les rôles ne la citent plus.
        features: (role.features ?? []).filter((f) => !masques.has(`${M}:features.${f}`)).map((f) => `${M}:${f}`),
        entities: entites,
        // Paramètres applicatifs que le rôle peut modifier (seulement s'il en déclare).
        settings: role.settings ? Object.fromEntries(Object.entries(role.settings).map(([p, droit]) => [`${M}:${p}`, droit])) : undefined,
        // Documents que le rôle obtient à la demande (seulement s'il en cite).
        documents: role.documents ? role.documents.map((d) => `${M}:${d}`) : undefined,
        // Reprises que le rôle peut contrôler et appliquer (seulement s'il en cite).
        imports: role.imports ? role.imports.map((r) => `${M}:${r}`) : undefined,
        // Remplacements d'autrui que le rôle déclare et arrête (retiré plus bas si aucun circuit du module n'en admet).
        replacements: role.replacements,
      });
    }

    // ---- événements
    const exportes = new Set(m.module.exports?.events ?? []);
    for (const [nom, ev] of Object.entries(m.events?.events ?? {})) {
      modele.events[`${M}:${nom}`] = sansVide({
        module: M, name: nom, label: ev.label ?? nom, description: ev.description, version: ev.version,
        entity: ev.entity ? `${M}:${ev.entity}` : null,
        payload: ev.payload ?? {},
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
          header: s.document.header,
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

      // Éléments typés, aiguillés par leur fournisseur résolu (section 6.6) : le workflow de business-lifecycle
      // va dans workflows, un type à traducteur est traduit en primitives, tout autre est recopié dans elements.
      for (const [nomFichier, el] of f.elements) {
        const doc = el.document;
        if (!doc) throw new ErreurResolution(`l'élément « ${el.fichier} » est illisible`);
        const fournisseur = fournisseurDuType(projet, m, doc.type, el.fichier);
        if (fournisseur.nom === 'business-lifecycle' && doc.type === 'workflow') {
          modele.workflows.push(workflow(doc, M, F, nomFichier.replace(/\.json$/, ''), { expression, qualifierRegle, parametres }));
          continue;
        }
        const type = fournisseur.types?.[doc.type];
        if (!type) throw new ErreurResolution(`le type « ${doc.type} » de « ${el.fichier} » n'a pas pu être chargé depuis « ${fournisseur.nom} »`);
        const version = versionDeLElement(doc, type);
        if (version.code) throw new ErreurResolution(`${el.fichier} : ${version.message}`);
        const traduire = type.traducteur && traducteurCharge(type.traducteur);
        if (!traduire) {
          modele.elements.push({ module: M, feature: F, file: nomFichier, type: doc.type, provider: fournisseur.nom, version: version.version, document: doc });
          continue;
        }
        const traduction = traduireElement(traduire, doc, (lus) => contexteDeTraduction({ charge: m, feature: nomFeature, fichier: nomFichier, version: type.version, ecritures, lus }));
        if (traduction.probleme) throw new ErreurResolution(`${el.fichier} : ${traduction.probleme.message} (${traduction.probleme.code})`);
        const origine = { type: `${fournisseur.nom}:${doc.type}`, version: type.version, element: `${F}/${nomFichier.replace(/\.json$/, '')}` };
        const { timers = [], services = {}, subscriptions = [] } = traduction.sortie;
        for (const t of timers) {
          // Empreinte (conception 7.2) : périodicité, événement, forEach et, pour une heure locale (daily,
          // weekly, monthly), le fuseau de l'application ; interval est compté en UTC, sans fuseau.
          const fuseau = t.schedule?.frequency === 'interval' ? undefined : modele.app.locale.timezone;
          primitives.timers.push({ ...t, fingerprint: empreinte(sansVide({ schedule: t.schedule, emit: t.emit, forEach: t.forEach, timezone: fuseau })), origin: origine });
        }
        const contrat = empreinteDesLectures(traduction.lus);
        for (const [id, service] of Object.entries(services)) {
          if (primitives.services[id]) throw new ErreurResolution(`le service « ${id} » est produit deux fois (${el.fichier})`);
          const { id: _id, module, feature, label, description, ...reste } = service;
          primitives.services[id] = sansVide({
            id, module, feature, label, description, config: nomDeConfig(module, id.slice(id.indexOf(':') + 1)), ...reste,
            origin: sansVide({ ...origine, contract: contrat }),
          });
        }
        for (const a of subscriptions) modele.subscriptions.push({ ...a, origin: origine });
      }

      for (const [nom, a] of Object.entries(f.actions?.document?.actions ?? {})) actions[`${M}:${nom}`] = actionResolue(a, { M, F, nom, expression });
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
        } else if (reaction.transition !== undefined) {
          resolue = { transition: reaction.transition };
        } else if (reaction.run !== undefined) {
          resolue = { run: `${M}:${reaction.run}` };
        } else if (reaction.callService) {
          const cs = reaction.callService;
          resolue = {
            callService: sansVide({
              service: `${M}:${cs.service}`,
              operation: cs.operation,
              with: Object.fromEntries(Object.entries(cs.with ?? {}).map(([k, v]) => [k, expression(M, v)])),
              onSuccess: cs.onSuccess ? sansVide({ emit: `${M}:${cs.onSuccess.emit}`, payload: cs.onSuccess.payload }) : undefined,
              onFailure: cs.onFailure ? { emit: `${M}:${cs.onFailure.emit}` } : undefined,
            }),
          };
        } else {
          const element = `${M}:subscriptions.${a.id}`;
          resolue = { toImplement: true, element, description: reaction.toImplement };
          aImplementer({ element, module: M, kind: 'reaction', usage: 'reaction', event: qualifier(M, a.event), description: reaction.toImplement });
        }
        modele.subscriptions.push(sansVide({
          id: `${M}:${a.id}`, module: M, feature: F, label: a.label,
          event: qualifier(M, a.event),
          when: a.when === undefined ? undefined : expression(M, a.when),
          blocking: a.blocking ? true : undefined,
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
  // Enfant d'une composition d'une entité cloisonnée : cloisonné d'office par <inverse>.<chemin du parent>
  // (décision 6), de proche en proche pour une composition de composition ; un enfant qui déclare son propre
  // dataScope le garde.
  for (let change = true; change;) {
    change = false;
    for (const entite of Object.values(modele.entities)) {
      const chemin = entite.behaviors.dataScope;
      if (!chemin) continue;
      for (const membre of Object.values(entite.members)) {
        if (membre.kind !== 'relation' || !membre.composition || !membre.inverse) continue;
        const enfant = modele.entities[membre.target];
        if (!enfant || enfant.behaviors.dataScope) continue;
        enfant.behaviors.dataScope = [membre.inverse, ...chemin];
        change = true;
      }
    }
  }

  // Enfant d'une composition d'une entité suivie : suivi avec elle, de proche en proche (docs/conception-journal-probant.md, J2).
  for (let change = true; change;) {
    change = false;
    for (const entite of Object.values(modele.entities)) {
      if (!entite.behaviors.history) continue;
      for (const membre of Object.values(entite.members)) {
        const enfant = membre.kind === 'relation' && membre.composition ? modele.entities[membre.target] : null;
        if (!enfant || enfant.behaviors.history) continue;
        enfant.behaviors.history = true;
        change = true;
      }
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

  // Dessins des seules icônes que l'application montre (docs/icones.md) : elle n'emporte pas la bibliothèque.
  const icones = dessinsDuModele(modele, projet.icons?.document?.icons);
  if (Object.keys(icones).length) modele.icons = icones;

  const essai = jeuDEssai(projet, modele, { qualifierRegle, ressources });
  completerLesRemplacements(modele);
  return { modele: formatMinimal(modele, primitives, parametresApplicatifs, organisation(modules), documents, reprises, actions), essai, ressources };
}

/**
 * Système de design résolu (docs/conception-documents.md, section 7) : couleurs et thème recopiés ; le logo et la police,
 * ressources du projet, deviennent { resource: <empreinte>, mediaType } et voyagent avec le modèle (jamais seulement
 * avec le jeu d'essai). Une citation absente ne se résout pas (le projet n'est pas valide).
 */
function systemeDeDesign(projet, design, ressources) {
  const sortie = {};
  for (const [cle, valeur] of Object.entries(design)) {
    if (cle !== 'logo' && cle !== 'font') {
      sortie[cle] = valeur;
      continue;
    }
    const r = projet.ressources?.get(valeur);
    if (!r) throw new ErreurResolution(`${cle === 'logo' ? 'logo' : 'police'} du système de design introuvable : ${valeur}`);
    ressources.set(r.empreinte, { octets: r.octets, mediaType: r.type, extension: extensionDuTransport(r.type) });
    sortie[cle] = { resource: r.empreinte, mediaType: r.type };
  }
  return sortie;
}

/**
 * Rubrique organization (docs/modele-resolu.md ; docs/conception-cloisonnement.md, section 8) : recopie du bloc
 * organization du module du catalogue qui le porte, entités qualifiées, ou null si aucun module n'en déclare.
 * Elle n'est émise que si organization/1 est requise (formatMinimal).
 */
function organisation(modules) {
  const m = modules.find((x) => x.origine === 'catalogue' && x.module.organization);
  if (!m) return null;
  const o = m.module.organization;
  const q = (nom) => (nom.includes(':') ? nom : `${m.nom}:${nom}`);
  return sansVide({
    module: m.nom, entity: q(o.entity), parent: o.parent, level: o.level,
    members: { entity: q(o.members.entity), structure: o.members.structure },
  });
}

/**
 * Remplacements (docs/conception-remplacements.md, D5 et D12) : les modèles de notification qui les annoncent n'existent
 * que si un circuit en admet, et un rôle ne garde la rubrique replacements que si un circuit de son module en admet ; un
 * modèle qui n'emploie pas l'option reste identique.
 */
function completerLesRemplacements(modele) {
  const modules = new Set(modele.workflows.filter((w) => Object.values(w.approvals).some((c) => c.delegation)).map((w) => w.module));
  for (const role of Object.values(modele.moduleRoles)) if (role.replacements && !modules.has(role.module)) delete role.replacements;
  if (modules.size) Object.assign(modele.notifications, notificationsDesRemplacements());
}

/** Les deux modèles de notification des remplacements, sous leur forme résolue. */
export function notificationsDesRemplacements() {
  return Object.fromEntries(Object.entries(NOTIFICATIONS_DES_REMPLACEMENTS)
    .map(([id, def]) => [id, { id, builtin: true, entity: null, event: null, screen: null, ...def }]));
}

/**
 * Format minimal (section 5.2) : defar-modele/1, inchangé, quand le modèle ne requiert aucune capacité ;
 * sinon defar-modele/2, avec capabilities (triées) après format, la rubrique organization après moduleRoles
 * si organization/1 est requise (un rôle porte for), et les rubriques timers et services après
 * subscriptions, puis settings s'il déclare un paramètre applicatif (settings/1), puis documents s'il déclare un
 * document (documents/1, docs/conception-documents.md, section 8), puis imports s'il déclare une reprise (import/1,
 * docs/conception-reprise.md, section 11), puis actions s'il déclare une action (actions/1, docs/conception-actions-metier.md).
 */
function formatMinimal(modele, primitives, parametresApplicatifs = {}, organization = null, documents = {}, reprises = {}, actions = {}) {
  const settings = Object.keys(parametresApplicatifs).length ? { settings: parametresApplicatifs } : {};
  if (Object.keys(documents).length) settings.documents = documents;
  if (Object.keys(reprises).length) settings.imports = reprises;
  if (Object.keys(actions).length) settings.actions = actions;
  const capacites = capacitesRequises({ ...modele, ...primitives, ...settings });
  if (!capacites.length) return modele;
  if (capacites.includes('organization/1') && !organization) {
    throw new ErreurResolution(capacites.includes('dataScope/1')
      ? 'une entité est cloisonnée (dataScope) ou un rôle porte une portée (scope), mais aucun module du catalogue ne déclare d\'organisation'
      : 'un rôle est réservé à une structure (for), mais aucun module du catalogue ne déclare d\'organisation');
  }
  const { format: _format, ...reste } = modele;
  const v2 = { format: FORMAT_MODELE_2, capabilities: capacites };
  for (const [cle, valeur] of Object.entries(reste)) {
    v2[cle] = valeur;
    if (cle === 'moduleRoles' && capacites.includes('organization/1')) v2.organization = organization;
    if (cle === 'subscriptions') Object.assign(v2, primitives, settings);
  }
  return v2;
}

/** Module qui fournit un type d'élément parmi les dépendances du module (une seule, le projet étant valide). */
function fournisseurDuType(projet, m, type, fichier) {
  const candidats = (m.module.dependsOn ?? []).map((d) => projet.modules.get(d.module)).filter((c) => c?.module?.elementTypes?.[type]);
  if (candidats.length !== 1) {
    throw new ErreurResolution(`le type « ${type} » de « ${fichier} » ${candidats.length ? `est fourni par plusieurs dépendances (${candidats.map((c) => c.nom).join(', ')})` : "n'est fourni par aucune dépendance"}`);
  }
  return candidats[0];
}

/** Action métier : références qualifiées ; une étape sur une fiche connue (on) porte aussi l'objet de cette fiche. */
function actionResolue(a, { M, F, nom, expression }) {
  const objets = { self: qualifier(M, a.entity) };
  const valeurs = (set) => (set ? Object.fromEntries(Object.entries(set).map(([k, v]) => [k, expression(M, v)])) : undefined);
  const etape = (e) => {
    const { sorte, corps } = lireEtape(e);
    const entity = corps.entity ? qualifier(M, corps.entity) : objets[corps.on];
    if (sorte === 'find') objets[corps.as] = entity;
    return { [sorte]: sansVide({
      ...corps,
      on: corps.on,
      entity,
      exists: corps.exists ? qualifier(M, corps.exists) : undefined,
      where: corps.where === undefined ? undefined : expression(M, corps.where),
      if: corps.if === undefined ? undefined : expression(M, corps.if),
      set: valeurs(corps.set),
    }) };
  };
  return sansVide({ id: `${M}:${nom}`, module: M, feature: F, label: a.label, description: a.description, entity: objets.self, steps: a.steps.map(etape) });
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
      else if (cle === 'views' && Array.isArray(valeur)) resolu.views = valeur.map((v) => (v.filter === undefined ? v : { ...v, filter: qualifierRegle(module, v.filter) }));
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
    if (a.produce) return { produce: { document: `${M}:${a.produce.document}`, attachTo: a.produce.attachTo } };
    if (a.assign !== undefined) return { assign: a.assign };
    if (a.run !== undefined) return { run: `${M}:${a.run}` };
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
      system: t.system ? true : undefined,
      roles: (t.roles ?? []).map((r) => `${M}:${r}`),
      when: t.when === undefined ? undefined : expression(M, t.when),
      requires: t.requires ?? [],
      approval: t.approval ?? null,
      // Action sur plusieurs enregistrements (business-lifecycle 2.8.0) : réglage d'écran, sans capacité d'exécution.
      bulk: t.bulk ? true : undefined,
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
      // Personnes écartées (business-lifecycle 2.6.0) : présent seulement si le circuit en déclare ; requiert excludedApprovers/1.
      excludeApprovers: c.excludeApprovers,
      // Remplacement d'un approbateur absent (2.7.0) : { role } si un rôle est exigé du remplaçant ; requiert delegation/1.
      delegation: !c.delegation ? undefined : c.delegation === true ? {} : { role: `${M}:${c.delegation.role}` },
      steps: c.steps.map((s) => sansVide({
        name: s.name,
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

/**
 * Étape d'un scénario du module M, références qualifiées. `qualifierRegle` vient des écritures du modèle ;
 * `citerFichierDImport(etape)` rend la reprise et le fichier d'une étape import.
 */
export function resoudreEtape(M, e, { qualifierRegle, citerFichierDImport }) {
  const q = (nom) => qualifier(M, nom);
  const cible = (c) => (typeof c === 'string' ? c : { entity: q(c.entity), key: c.key });
  const etape = { ...e };
  for (const cle of ['create', 'list', 'emit', 'setting']) if (etape[cle]) etape[cle] = q(etape[cle]);
  for (const cle of ['update', 'delete', 'read', 'on']) if (etape[cle] !== undefined) etape[cle] = cible(etape[cle]);
  if (etape.screen) etape.screen = `${M}:${etape.screen}`;
  if (etape.aggregate) {
    const a = { ...etape.aggregate };
    if (a.screen) a.screen = `${M}:${a.screen}`;
    if (a.entity) a.entity = q(a.entity);
    if (a.filter) a.filter = qualifierRegle(M, a.filter);
    etape.aggregate = a;
  }
  for (const cle of ['calendar', 'validate', 'export']) if (etape[cle]) etape[cle] = { ...etape[cle], screen: `${M}:${etape[cle].screen}` };
  if (etape.export?.filter) etape.export.filter = qualifierRegle(M, etape.export.filter);
  if (etape.filter) etape.filter = qualifierRegle(M, etape.filter);
  if (etape.import) Object.assign(etape, citerFichierDImport(etape));
  if (etape.expect) {
    const x = { ...etape.expect };
    for (const cle of ['contains', 'excludes']) if (x[cle]) x[cle] = x[cle].map(cible);
    if (x.emitted) x.emitted = x.emitted.map(q);
    if (x.called) x.called = x.called.map((c) => (c.service ? { ...c, service: q(c.service) } : c));
    for (const cle of ['notified', 'emailed']) {
      if (x[cle]) x[cle] = x[cle].map((n) => ({ to: n.to, template: modeleIntegre(n.template) ? n.template : `${M}:${n.template}` }));
    }
    etape.expect = x;
  }
  return etape;
}

/** Jeu d'essai : horloge, personas, données d'essai (des modules, puis propres au projet) et scénarios, références qualifiées. */
function jeuDEssai(projet, modele, { qualifierRegle, ressources }) {
  const citer = (entity, rows, base) => citerFichiersDEssai(projet, modele, ressources, entity, rows, base);
  const essai = {
    clock: projet.trial?.document?.clock ?? null,
    personas: projet.trial?.document?.personas ?? {},
    // Simulations des services (section 11), seulement si le jeu d'essai en déclare.
    ...(projet.trial?.document?.services ? { services: structuredClone(projet.trial.document.services) } : {}),
    data: [],
    scenarios: [],
  };
  for (const m of projet.modules.values()) {
    const M = m.nom;
    const q = (nom) => qualifier(M, nom);
    for (const jeu of m.data.values()) {
      if (jeu.document && jeu.document.kind !== 'seed') essai.data.push({ entity: q(jeu.document.entity), rows: citer(q(jeu.document.entity), jeu.document.rows, `modules/${M}/`) });
    }
    const citerFichierDImport = (e) => {
      // Reprise de données : le fichier d'import d'essai, rangé sous imports/ du module de la reprise, devient
      // { resource: <empreinte>, name, mediaType } ; ses octets voyagent avec l'essai (ressources).
      const reprise = q(e.import);
      const rel = `modules/${reprise.split(':')[0]}/imports/${e.file}`;
      const r = projet.ressources?.get(rel);
      if (!r) throw new ErreurResolution(`fichier d'import d'essai introuvable : ${rel}`);
      if (!ressources.has(r.empreinte)) ressources.set(r.empreinte, { octets: r.octets, mediaType: r.type, extension: extensionDuTransport(r.type), essaiSeulement: true });
      return { import: reprise, file: { resource: r.empreinte, name: e.file, mediaType: r.type } };
    };
    for (const [nomFeature, f] of m.features) {
      for (const s of f.scenarios?.document?.scenarios ?? []) {
        essai.scenarios.push(sansVide({
          ...s,
          id: `${M}:${s.id}`,
          module: M,
          feature: `${M}:${nomFeature}`,
          covers: s.covers?.map((c) => `${M}:${c}`),
          given: s.given?.map((g) => ({ entity: q(g.entity), rows: g.rows })),
          services: s.services ? Object.fromEntries(Object.entries(s.services).map(([k, v]) => [q(k), v])) : undefined,
          settings: s.settings ? Object.fromEntries(Object.entries(s.settings).map(([k, v]) => [q(k), v])) : undefined,
          steps: s.steps.map((e) => resoudreEtape(M, e, { qualifierRegle, citerFichierDImport })),
        }));
      }
    }
  }
  // Annuaire et données propres au projet (trial.json), après ceux des modules : ils peuvent les citer.
  for (const jeu of projet.trial?.document?.data ?? []) essai.data.push({ entity: jeu.entity, rows: citer(jeu.entity, jeu.rows, '') });
  return essai;
}

/**
 * Lignes d'un jeu d'essai dont les attributs file et image citent un fichier d'essai ({ resource: chemin }, relatif à
 * `base`) : la citation devient { resource: <empreinte>, name, mediaType }, et la ressource est ajoutée à `ressources`
 * (Map empreinte → { octets, mediaType, extension }). Compositions comprises. Les autres lignes sont rendues telles
 * quelles (même objet), pour ne rien copier sans besoin.
 */
function citerFichiersDEssai(projet, modele, ressources, entity, rows, base) {
  const ligne = (ref, l) => {
    const e = modele.entities[ref];
    if (!e || !l || typeof l !== 'object') return l;
    let copie = null;
    for (const [nom, v] of Object.entries(l)) {
      const m = e.members[nom];
      if (!m || v === null || v === undefined) continue;
      let nouvelle = v;
      if (m.kind === 'attribute' && (m.type === 'file' || m.type === 'image') && v && typeof v === 'object' && typeof v.resource === 'string') {
        const rel = `${base}${v.resource}`;
        const r = projet.ressources?.get(rel);
        if (!r) throw new ErreurResolution(`fichier d'essai introuvable : ${rel}`);
        const extension = extensionDuTransport(r.type);
        // essaiSeulement : citée par le seul jeu d'essai, elle ne voyage pas avec un modèle livré sans lui.
        if (!ressources.has(r.empreinte)) ressources.set(r.empreinte, { octets: r.octets, mediaType: r.type, extension, essaiSeulement: true });
        nouvelle = { resource: r.empreinte, name: rel.split('/').at(-1), mediaType: r.type };
      } else if (m.kind === 'relation' && m.composition && Array.isArray(v)) {
        const enfants = v.map((x) => ligne(m.target, x));
        if (enfants.some((x, i) => x !== v[i])) nouvelle = enfants;
      }
      if (nouvelle !== v) {
        copie ??= { ...l };
        copie[nom] = nouvelle;
      }
    }
    return copie ?? l;
  };
  const sortie = rows.map((l) => ligne(entity, l));
  return sortie.some((l, i) => l !== rows[i]) ? sortie : rows;
}

export { A_UN };
