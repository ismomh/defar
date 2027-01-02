// Fiches de la vue « Automatismes » du studio (maquette UX-L5, docs/studio.md, « Automatismes ») : ce que les surfaces
// montrent d'un traitement planifié, d'un service externe, d'un numéro automatique et d'une réaction, les choix qui
// servent à en créer un, et l'essai d'un traitement à une date sur le jeu d'essai (rien n'y est écrit ni envoyé).
//
// L'adresse et le secret d'un service viennent de la configuration de l'exploitant : ils ne sont pas dans le modèle, et
// rien ici ne les lit ni ne les demande.
import { capaciteActive, contrainteProposee } from '../capacites.js';
import { contenuElement } from '../empreintes.js';
import { estVrai } from '../evaluation.js';
import { creerMoteur } from '../execution/moteur.js';
import { prochaineEcheance } from '../execution/minuteurs.js';
import { lecteurEspace, libelles } from '../lieux.js';
import { analyserFormat, rendreNumero } from '../numerotation.js';
import { elementDuModule, moduleDeclare } from '../operations-types.js';
import { abonnesA, DELAIS_TENTATIVES_MIN, dureeAvantEchec, libelleEvenement, phraseAbonnement, phraseReaction } from '../phrases-primitives.js';
import { lireCatalogueDisponible } from '../projet.js';
import { libelleParDefaut } from '../resolution.js';
import { champsDunMessage, personnesDeLObjet } from './messages.js';

const objet = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const libelleDe = (d, defaut) => (typeof d?.label === 'string' ? d.label : d?.label?.singular) ?? defaut;
const RESERVES = /\/(feature|rules|actions|scenarios|subscriptions)\.json$/;

/** Fichiers des fonctionnalités d'un module : [{ fonctionnalite, nom, doc }], sous-dossiers exclus. */
export function fichiersDe(espace, module) {
  const sortie = [];
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/([^/]+)\/([^/]+)\.json$/.exec(f);
    if (m?.[1] === module && doc) sortie.push({ fonctionnalite: m[2], nom: m[3], doc, reserve: RESERVES.test(f) });
  }
  return sortie;
}
const cyclesDe = (espace, module) => fichiersDe(espace, module).filter((x) => x.doc.type === 'workflow');
const reglesDe = (espace, module) => fichiersDe(espace, module).filter((x) => x.nom === 'rules').flatMap((x) => Object.entries(objet(x.doc.rules)).map(([nom, d]) => ({ nom, label: d?.label ?? libelleParDefaut(nom), usage: d?.usage, entite: d?.entity ?? null })));

// ---- Numéros automatiques ----------------------------------------------------------------------------------------

/** Transitions qui attribuent un numéro, et celles qui pourraient l'attribuer. */
function transitionsDe(espace, module, entite) {
  return cyclesDe(espace, module).filter((x) => x.doc.entity === entite)
    .flatMap((x) => (x.doc.transitions ?? []).map((t) => ({ fonctionnalite: x.fonctionnalite, cycle: x.nom, id: t.id, label: t.label ?? t.id, onComplete: t.onComplete ?? [] })));
}

/** Numéros automatiques d'un module local : [{ entite, nom, label, format, exemple }]. */
export function numerosDuModule(espace, module) {
  return Object.entries(objet(espace.fichiers.get(`modules/${module}/domain.json`)?.entities)).flatMap(([entite, def]) => Object.entries(objet(def?.attributes))
    .filter(([, a]) => a?.sequence).map(([nom, a]) => ({ entite, nom, label: a.label ?? libelleParDefaut(nom), exemple: exemplesDuFormat(a.sequence.format).exemples?.[0]?.numero ?? a.sequence.format })));
}

/**
 * Ce que donne un format : { exemples: [{ date, numero }], periode } ou { probleme }, le problème dit à l'analyste. Les
 * quatre dates montrent si le compteur repart : même mois, mois suivant, année suivante.
 */
export function exemplesDuFormat(format, annee = 2027) {
  const { probleme, periode } = analyserFormat(format);
  if (probleme) return { probleme: problemeDit(format, probleme) };
  const p = (a, m) => (periode === 'unique' ? '' : periode === 'mensuelle' ? `${a}-${m}` : String(a));
  const dates = [[`5 janvier ${annee}`, annee, '01'], [`6 janvier ${annee}`, annee, '01'], [`1er février ${annee}`, annee, '02'], [`3 janvier ${annee + 1}`, annee + 1, '01']];
  const rangs = new Map();
  return {
    periode,
    exemples: dates.map(([date, a, m]) => {
      const n = (rangs.get(p(a, m)) ?? 0) + 1;
      rangs.set(p(a, m), n);
      return { date, numero: rendreNumero(format, p(a, m), n) };
    }),
  };
}

/** Le problème d'un format, sans vocabulaire technique. */
function problemeDit(format, probleme) {
  const inconnu = (String(format).match(/\{[^{}]*\}?/g) ?? []).find((x) => !/^\{(year|month|n(:\d+)?)\}$/.test(x));
  if (typeof format !== 'string' || !format) return 'Écrivez un modèle de numéro.';
  if (inconnu) return `« ${inconnu} » n'est pas reconnu. Utilisez l'année, le mois ou le compteur.`;
  if (/manque/.test(probleme)) return 'Il manque le compteur, qui rend chaque numéro unique.';
  if (/plusieurs fois/.test(probleme)) return 'Le même élément figure plusieurs fois.';
  if (/largeur/.test(probleme)) return 'Le compteur va de 1 à 12 chiffres.';
  if (/demande \{year\}/.test(probleme)) return `Le mois demande l'année : sans elle, janvier 2027 et janvier 2028 donneraient les mêmes numéros.`;
  return probleme.charAt(0).toUpperCase() + probleme.slice(1);
}

/** Fiche d'un numéro automatique, ou null. */
export function ficheDuNumero(espace, { module, entite, nom }) {
  const contenu = contenuElement(espace, { sorte: 'numero', module, entite, nom });
  if (!contenu) return null;
  const L = libelles(lecteurEspace(espace));
  const format = contenu.attribut.sequence.format;
  const apercu = exemplesDuFormat(format);
  const attribue = (t) => contenu.attributions.some(([f, id]) => f === t.fonctionnalite && id === t.id);
  const transitions = transitionsDe(espace, module, entite).map(({ fonctionnalite, cycle, id, label, onComplete: _ }) => ({ fonctionnalite, cycle, id, label }));
  const choisies = transitions.filter(attribue);
  const label = contenu.attribut.label ?? libelleParDefaut(nom);
  const quand = choisies.length ? `à la fin de ${choisies.map((t) => `« ${t.label} »`).join(' ou de ')}` : 'dès sa création';
  return {
    label, entite, entiteLabel: L.entite(module, entite), format, ...apercu, transitions, attributions: choisies,
    phrase: `Chaque « ${L.entite(module, entite)} » reçoit un numéro ${quand}${apercu.exemples ? `, par exemple ${apercu.exemples[0].numero}` : ''}.`,
  };
}

// ---- Réactions ---------------------------------------------------------------------------------------------------

export const SORTES_DE_REACTION = { notify: 'message', transition: 'transition', callApi: 'ecriture', callService: 'appel', create: 'creation', run: 'action', toImplement: 'developper' };

/** Une réaction dans une fiche : ce qu'elle fait en une phrase, et ce qu'il faut pour l'ouvrir ou la changer. */
function reactionLue(espace, module, abonnement) {
  const fichier = [...espace.fichiers].find(([f, d]) => f.startsWith(`modules/${module}/features/`) && f.endsWith('/subscriptions.json') && (d?.subscriptions ?? []).includes(abonnement))?.[0];
  const [sorte] = Object.keys(abonnement.reaction ?? {});
  const phrase = phraseReaction(espace, module, abonnement);
  return {
    module, fonctionnalite: fichier?.split('/')[3] ?? null, id: abonnement.id, label: abonnement.label ?? abonnement.id, sorte: SORTES_DE_REACTION[sorte] ?? sorte,
    phrase: phrase.charAt(0).toUpperCase() + phrase.slice(1),
  };
}
const reactionsDe = (espace, module, evenement) => (evenement ? abonnesA(espace, module, evenement).map((x) => reactionLue(espace, x.module, x.abonnement)) : []);

/** Transitions réservées au système d'un objet : les seules qu'une réaction peut franchir. */
const transitionsDuSysteme = (espace, module, entite) => cyclesDe(espace, module).filter((x) => x.doc.entity === entite)
  .flatMap((x) => (x.doc.transitions ?? []).filter((t) => t.system === true).map((t) => ({ id: t.id, label: t.label ?? t.id, fonctionnalite: x.fonctionnalite, cycle: x.nom })));

const rolesDe = (espace, module) => Object.entries(objet(espace.fichiers.get(`modules/${module}/roles.json`)?.roles)).map(([nom, d]) => ({ nom, label: d?.label ?? libelleParDefaut(nom) }));
const messagesDe = (espace, module) => Object.entries(objet(espace.fichiers.get(`modules/${module}/notifications.json`)?.notifications))
  .map(([nom, d]) => ({ nom, label: d?.label ?? libelleParDefaut(nom), objet: d?.subject ?? '', texte: d?.body ?? '', evenement: d?.event ?? null, entite: d?.entity ?? null }));

/** Noms déjà pris dans un module : la page tire les siens du libellé saisi, sans en répéter un. */
function nomsPris(espace, module) {
  const fichiers = fichiersDe(espace, module);
  return {
    elements: fichiers.map((x) => x.nom),
    reactions: fichiers.filter((x) => x.nom === 'subscriptions').flatMap((x) => (x.doc.subscriptions ?? []).map((s) => s.id)),
    evenements: Object.keys(objet(espace.fichiers.get(`modules/${module}/events.json`)?.events)),
    messages: Object.keys(objet(espace.fichiers.get(`modules/${module}/notifications.json`)?.notifications)),
  };
}

/** Fiche d'une réaction, ou null : sa phrase, ce qu'elle fait, le message qu'elle envoie et ce qu'on peut lui changer. */
export function ficheDeLaReaction(espace, { module, fonctionnalite, nom }) {
  const s = contenuElement(espace, { sorte: 'reaction', module, fonctionnalite, nom });
  if (!s) return null;
  const [m, evt] = s.event.includes(':') ? s.event.split(':') : [module, s.event];
  const entite = espace.fichiers.get(`modules/${m}/events.json`)?.events?.[evt]?.entity ?? null;
  const [cle] = Object.keys(s.reaction ?? {});
  const messages = messagesDe(espace, module);
  const message = cle === 'notify' ? messages.find((x) => x.nom === s.reaction.notify.template) ?? null : null;
  const voisines = fichiersDe(espace, module).filter((x) => x.nom === 'subscriptions').flatMap((x) => (x.doc.subscriptions ?? []).filter((y) => y !== s && y.reaction?.notify?.template === message?.nom));
  return {
    label: s.label ?? s.id, phrase: phraseAbonnement(espace, module, s), definition: s, evenement: { nom: s.event, label: libelleEvenement(espace, module, s.event) },
    sorteReaction: SORTES_DE_REACTION[cle] ?? cle, conditionnee: s.when !== undefined,
    declencheurs: declencheursDe(espace, m, evt),
    ...(message ? { message: { ...message, partage: voisines.length > 0 } } : {}),
    roles: cle === 'notify' ? rolesDe(espace, module) : [],
    ...(cle === 'notify' && m === module ? { emporte: { evenement: evt, entite, charge: objet(espace.fichiers.get(`modules/${m}/events.json`)?.events?.[evt]?.payload) }, champs: entite ? champsDunMessage(espace, module, entite) : [], personnes: entite ? personnesDeLObjet(espace, module, entite) : [] } : {}),
    transitions: cle === 'transition' && m === module && entite ? transitionsDuSysteme(espace, module, entite) : [],
    ...(cle === 'callService' ? { service: elementCite(espace, module, s.reaction.callService.service) } : {}),
  };
}

function elementCite(espace, module, nom) {
  const x = elementDuModule(espace, module, nom);
  return x ? { sorte: 'automatisme', module, fonctionnalite: x[1], nom, label: x[2]?.label ?? nom } : null;
}

/** Ce qui déclenche un événement : transitions, traitements, issue d'un appel ([{ label, element }]). */
function declencheursDe(espace, module, evenement) {
  return fichiersDe(espace, module).flatMap(({ fonctionnalite, nom, doc }) => {
    if (doc.type === 'workflow') return (doc.transitions ?? []).filter((t) => (t.onComplete ?? []).some((a) => a?.emit === evenement)).map((t) => ({ label: `La transition « ${t.label ?? t.id} »`, element: { sorte: 'transition', module, fonctionnalite, cycle: nom, nom: t.id } }));
    if (nom === 'subscriptions') {
      return (doc.subscriptions ?? []).filter((s) => [s.reaction?.callService?.onSuccess?.emit, s.reaction?.callService?.onFailure?.emit].includes(evenement))
        .map((s) => ({ label: `L'issue de « ${s.label ?? s.id} »`, element: elementCite(espace, module, s.reaction.callService.service) }));
    }
    return doc.emit === evenement ? [{ label: `Le traitement « ${doc.label ?? nom} »`, element: { sorte: 'automatisme', module, fonctionnalite, nom } }] : [];
  });
}

// ---- Traitements planifiés et services externes --------------------------------------------------------------------

/** Compléments de la fiche d'un automatisme, selon son type (traitement planifié, service externe). */
export function complementsDeLAutomatisme(espace, { module, nom }, doc) {
  if (doc?.type === 'job') return traitement(espace, module, doc);
  if (doc?.type === 'service') return service(espace, module, nom, doc);
  return {};
}

function traitement(espace, module, doc) {
  const L = libelles(lecteurEspace(espace));
  const entite = doc.forEach?.entity ?? null;
  const reactions = reactionsDe(espace, module, doc.emit);
  // L'événement que ce seul traitement émet part avec lui, comme ses réactions et leur message.
  // Une réaction portée par un autre module ne s'enlève pas d'ici : l'événement reste alors.
  const autres = declencheursDe(espace, module, doc.emit).length > 1 || reactions.some((r) => r.module !== module);
  return {
    traitement: {
      horaire: doc.schedule ?? {}, evenement: doc.emit, evenementPartage: autres,
      objet: entite ? { nom: entite, label: L.entite(module, entite) } : null,
      condition: doc.forEach?.filter ?? null,
      conditions: entite ? conditionsDe(espace, module, entite) : [],
      reactions,
      choix: { roles: rolesDe(espace, module), transitions: entite ? transitionsDuSysteme(espace, module, entite) : [] },
      pris: nomsPris(espace, module),
      messages: autres ? [] : messagesDe(espace, module).filter((m) => m.evenement === doc.emit).map((m) => m.nom),
    },
  };
}
const conditionsDe = (espace, module, entite) => reglesDe(espace, module).filter((r) => r.usage === 'filter' && (!r.entite || r.entite === entite)).map(({ nom, label }) => ({ nom, label }));

/** Résout une référence locale du contrat (« #/components/schemas/Commande »). */
function deref(contrat, schema) {
  let s = schema;
  for (let i = 0; i < 8 && typeof s?.$ref === 'string'; i += 1) s = s.$ref.split('/').slice(1).reduce((x, k) => x?.[k.replaceAll('~1', '/').replaceAll('~0', '~')], contrat);
  return s ?? {};
}

function service(espace, module, nom, doc) {
  const contrat = espace.fichiers.get(`modules/${module}/${doc.contract}`) ?? {};
  const operations = Object.values(objet(contrat.paths)).flatMap((item) => Object.values(objet(item)).filter((op) => op?.operationId)).map((op) => ({ nom: op.operationId, label: op.summary ?? libelleParDefaut(op.operationId), op }));
  const tentatives = doc.retries ?? 5;
  const essais = Math.max(8, tentatives);
  const appels = fichiersDe(espace, module).filter((x) => x.nom === 'subscriptions').flatMap((x) => (x.doc.subscriptions ?? []).filter((s) => s.reaction?.callService?.service === nom))
    .map((s) => appel(espace, module, contrat, operations, s));
  return {
    service: {
      delai: Number(/^PT(\d+)S$/.exec(doc.timeout ?? '')?.[1] ?? 10), tentatives,
      // Suite des essais selon leur nombre : la page la redessine pendant le choix, avant l'enregistrement.
      delais: Array.from({ length: essais }, (_, i) => DELAIS_TENTATIVES_MIN[Math.min(i, DELAIS_TENTATIVES_MIN.length - 1)]),
      durees: Array.from({ length: essais + 1 }, (_, n) => (n ? dureeAvantEchec(n) : null)),
      appels,
      contrat: { fichier: String(doc.contract ?? '').split('/').at(-1), titre: contrat.info?.title ?? null, version: contrat.info?.version ?? null, operations: operations.map(({ nom, label }) => ({ nom, label })) },
    },
  };
}

function appel(espace, module, contrat, operations, s) {
  const L = libelles(lecteurEspace(espace));
  const cs = s.reaction.callService;
  const evenement = espace.fichiers.get(`modules/${module}/events.json`)?.events?.[s.event];
  const membres = (evt) => espace.fichiers.get(`modules/${module}/domain.json`)?.entities?.[evt?.entity]?.attributes ?? {};
  const op = operations.find((o) => o.nom === cs.operation);
  const corps = deref(contrat, deref(contrat, op?.op?.requestBody)?.content?.['application/json']?.schema);
  const nomDe = (schema, cle) => { const d = deref(contrat, schema?.properties?.[cle]); return d.title ?? membres(evenement)[cle]?.label ?? libelleParDefaut(cle); };
  // Une valeur envoyée vient d'un champ de l'événement, lui-même tiré de l'enregistrement : c'est lui qu'on nomme.
  const depuis = (expression) => {
    const cle = expression && typeof expression === 'object' ? expression.var : undefined;
    if (typeof cle !== 'string') return expression === null || typeof expression !== 'object' ? `la valeur « ${expression} »` : 'un calcul';
    const membre = evenement?.payload?.[cle]?.from ?? cle;
    return `« ${evenement?.entity ? L.membre(module, evenement.entity, membre) : membre} »`;
  };
  const succes = cs.onSuccess?.emit ?? null;
  const evtSucces = succes ? espace.fichiers.get(`modules/${module}/events.json`)?.events?.[succes] : null;
  return {
    module, reaction: reactionLue(espace, module, s), operation: op?.label ?? cs.operation,
    quand: libelleEvenement(espace, module, s.event), declencheurs: declencheursDe(espace, module, s.event),
    envoie: Object.entries(objet(cs.with)).map(([cle, e]) => ({ champ: nomDe(corps, cle), depuis: depuis(e) })),
    recoit: Object.entries(objet(cs.onSuccess?.payload)).map(([cle]) => ({ champ: evtSucces?.payload?.[cle]?.label ?? membres(evtSucces)[cle]?.label ?? libelleParDefaut(cle), vers: membres(evtSucces)[cle] ? `« ${L.membre(module, evtSucces.entity, cle)} »` : null })),
    succes: reactionsDe(espace, module, succes), echec: reactionsDe(espace, module, cs.onFailure?.emit ?? null),
  };
}

// ---- Créer un automatisme ------------------------------------------------------------------------------------------

/** Cycles de vie d'un module et leurs transitions : ce après quoi un message peut partir. */
const cyclesDuModule = (espace, module) => [...espace.fichiers].flatMap(([f, d]) => {
  const m = new RegExp(`^modules/${module}/features/([^/]+)/workflow\\.json$`).exec(f);
  return m ? [{ fonctionnalite: m[1], label: d?.label ?? m[1], transitions: (d?.transitions ?? []).map((t) => ({ id: t.id, label: t.label ?? t.id })) }] : [];
});

/**
 * Choix de la page « Ajouter un automatisme » (GET /api/automatismes/creation) : les modules, et pour celui qui est
 * choisi, ses objets avec leurs conditions, leurs transitions du système et leurs attributs qui peuvent devenir un
 * numéro ; ses rôles ; les noms déjà pris ; et l'état des capacités.
 */
export function choixDeCreation(espace, moduleDemande = null) {
  const app = espace.fichiers.get('app.json') ?? {};
  const locaux = [...espace.fichiers.keys()].map((f) => /^modules\/([^/]+)\/module\.json$/.exec(f)?.[1]).filter(Boolean);
  const modules = locaux.map((nom) => ({ nom, label: espace.fichiers.get(`modules/${nom}/module.json`)?.label ?? nom }));
  const module = locaux.includes(moduleDemande) ? moduleDemande : locaux[0] ?? null;
  if (!module) return { modules, module: null };
  const desc = espace.fichiers.get(`modules/${module}/module.json`);
  const L = libelles(lecteurEspace(espace));
  const disponibles = lireCatalogueDisponible(espace.catalogue);
  const deCatalogue = (nom) => ({ active: moduleDeclare(espace, module, nom), auProjet: (app.modules?.catalog ?? []).some((c) => c?.name === nom), version: disponibles[nom] ? contrainteProposee(disponibles[nom].version) : null });
  return {
    modules, module,
    fonctionnalites: (desc.features ?? []).map((nom) => ({ nom, label: L.fonctionnalite(module, nom) })),
    capacites: { planification: deCatalogue('planification'), integrations: deCatalogue('integrations'), sequences: capaciteActive(app, 'sequences') },
    objets: Object.entries(objet(espace.fichiers.get(`modules/${module}/domain.json`)?.entities)).filter(([, d]) => !d?.referenceList).map(([nom, d]) => ({
      nom, label: L.entite(module, nom), conditions: conditionsDe(espace, module, nom), transitions: transitionsDuSysteme(espace, module, nom), membres: [...Object.keys(objet(d?.attributes)), ...Object.keys(objet(d?.relations))],
      // Textes déjà là qu'un numéro automatique peut remplir, avec ce qu'il faut leur ôter pour cela.
      textes: Object.entries(objet(d?.attributes)).filter(([cle, a]) => a?.type === 'text' && !a.multiline && !a.computed && !a.sequence && cle !== d.key)
        .map(([cle, a]) => ({ nom: cle, label: L.membre(module, nom, cle), oter: ['required', 'default', 'pattern', 'maxLength'].filter((k) => a[k] !== undefined) })),
      // Ce qu'un message peut citer, et à qui il peut partir : l'événement emporte ce que le message demande.
      champs: champsDunMessage(espace, module, nom), personnes: personnesDeLObjet(espace, module, nom),
    })),
    cycles: cyclesDuModule(espace, module),
    roles: rolesDe(espace, module),
    evenements: Object.entries(objet(espace.fichiers.get(`modules/${module}/events.json`)?.events)).map(([nom, e]) => ({ nom, entite: e?.entity ?? null, charge: objet(e?.payload) })),
    pris: nomsPris(espace, module),
  };
}

// ---- Essai d'un traitement -----------------------------------------------------------------------------------------

const ENREGISTREMENTS_MONTRES = 8;

/**
 * Essai d'un traitement à une date (« AAAA-MM-JJ » ; absente : son prochain passage) : ses trois prochains passages à
 * partir de l'horloge du jeu d'essai, et les enregistrements qu'il retiendrait. Le moteur de référence est construit
 * pour l'occasion : rien n'est exécuté, ni écrit, ni envoyé.
 */
export function essayerTraitement(contexte, { module, fonctionnalite, nom, date = null }) {
  const t = (contexte.modele.timers ?? []).find((x) => x.id === `${module}:${fonctionnalite}/${nom}`);
  if (!t) return null;
  const moteur = creerMoteur(contexte.modele, { implementations: contexte.implementations, essai: contexte.essai, ressources: contexte.ressources });
  moteur.reinitialiser();
  const depart = moteur.maintenant();
  const fuseau = moteur.fuseau;
  const passages = [];
  for (let ms = depart; passages.length < 3;) { ms = prochaineEcheance(t.schedule, ms, fuseau); passages.push(ms); }
  // Une date choisie : le premier passage à partir de ce jour (un traitement du lundi ne passe pas le mardi).
  let instant = passages[0];
  if (date) {
    moteur.figerHorloge(`${date}T00:00`);
    instant = prochaineEcheance(t.schedule, moteur.maintenant() - 1, fuseau);
  }
  const dire = (ms, heure = true) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', ...(heure ? { timeStyle: 'short' } : {}), timeZone: fuseau }).format(ms).replace(/ (?:à )?(\d\d):(\d\d)$/, (_, h, m) => `, ${Number(h)} h${m === '00' ? '' : ` ${m}`}`);
  const jour = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
  const base = { depart: dire(depart), passages: passages.map((ms) => dire(ms)), passage: dire(instant), date: date ?? jour(instant), fuseau };
  if (!t.forEach) return { ...base, retenus: null };
  moteur.figerHorloge(new Date(instant).toISOString());
  const { entity, filter } = t.forEach;
  const retenus = moteur.magasin.tous(entity).filter((enr) => !enr._deleted && estVrai(moteur.appelerRegle(filter, {}, moteur.vue(entity, enr))));
  return { ...base, retenus: { total: retenus.length, premiers: retenus.slice(0, ENREGISTREMENTS_MONTRES).map((e) => moteur.affichage(entity, e)) } };
}
