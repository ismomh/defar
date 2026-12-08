// Capacités activables par projet (docs/conception-capacites.md, décisions validées le 8 décembre 2026).
//
// Une capacité est ce que le projet active : une notion du noyau, décrite ici (CAPACITES_DU_NOYAU),
// ou un module du catalogue qui porte un bloc « activation » dans son module.json. À ne pas confondre
// avec une capacité d'exécution (timers/1…, CAPACITES_D_EXECUTION de primitives.js), exigence du
// modèle résolu envers la cible.
//
// - Disponible : toute capacité du noyau ; toute capacité du catalogue présente dans le dossier du
//   catalogue (projet.catalogueDisponible, lu par chargerProjet).
// - Activée : par le projet ; activations d'app.json pour le noyau (une clé absente laisse la capacité à
//   son niveau), modules.catalog pour le catalogue (déclarée ou non).
// - Utilisée : par le modèle ; releverCapacites relève les usages sur le projet chargé.
//
// Ce fichier est pur (aucun accès au disque) : le relevé ne lit que le projet chargé.
import { pointeur } from './anomalies.js';

/**
 * Capacités du noyau hors cœur, dans l'ordre d'affichage. Mêmes champs que le bloc activation d'un module
 * du catalogue (schemas/module.schema.json, $defs/activation), plus les chemins qui détectent un usage :
 * - fichier : sorte de fichier d'un module (domaine, notifications, fonctionnalite, abonnements, ecran) ;
 * - motif : pointeur dont un segment « * » vaut une clé ou un indice quelconque et « ** » zéro, une ou
 *   plusieurs ;
 * - valeurs : valeurs admises au bout du motif (sinon toute valeur) ;
 * - lieu : « parent » pour citer l'objet qui porte la clé plutôt que la clé (un composant agrégé, un
 *   attribut, une API), ce qui fond en un seul usage plusieurs clés d'un même objet.
 * La liste des noms est celle de l'énumération d'activations (schemas/app.schema.json) ; un test les garde
 * d'accord. Une capacité du noyau ne devient jamais plus stricte (niveau, requires : décision 8).
 */
export const CAPACITES_DU_NOYAU = {
  notifications: {
    label: 'Notifications',
    level: 'default',
    description: 'Prévenir un utilisateur par un message de l\'application (et un courriel quand la cible l\'envoie).',
    execution: [],
    exploitation: [],
    requires: [],
    usages: [
      { fichier: 'notifications', motif: '/notifications/*' },
      { fichier: 'abonnements', motif: '/subscriptions/*/reaction/notify' },
    ],
  },
  aggregates: {
    label: 'Agrégats',
    level: 'default',
    description: 'Compter, sommer et regrouper dans un tableau, un indicateur ou un graphique.',
    execution: [],
    exploitation: [],
    requires: [],
    usages: [
      { fichier: 'ecran', motif: '/**/measure', lieu: 'parent' },
      { fichier: 'ecran', motif: '/**/group', lieu: 'parent' },
      { fichier: 'ecran', motif: '/**/chart' },
      { fichier: 'ecran', motif: '/**/wf-chart' },
    ],
  },
  files: {
    label: 'Fichiers',
    level: 'default',
    description: 'Joindre des fichiers et des images à un enregistrement.',
    execution: [],
    exploitation: [],
    requires: [],
    usages: [
      { fichier: 'domaine', motif: '/entities/*/attributes/*/type', valeurs: ['file', 'image'], lieu: 'parent' },
    ],
  },
  externalApi: {
    label: 'API externes',
    level: 'default',
    description: 'Exposer une API aux partenaires (visibilité « external »).',
    execution: [],
    exploitation: [],
    requires: [],
    usages: [
      { fichier: 'fonctionnalite', motif: '/api/*/visibility', valeurs: ['external'], lieu: 'parent' },
    ],
  },
};

const estObjet = (x) => x !== null && typeof x === 'object';

/** Correspondances d'un motif dans un document : liste de { segments, valeur }. */
export function correspondances(document, motif) {
  const attendus = motif.split('/').slice(1);
  const trouves = [];
  const parcourir = (valeur, i, segments) => {
    if (i === attendus.length) { trouves.push({ segments, valeur }); return; }
    const attendu = attendus[i];
    if (attendu === '**') {
      parcourir(valeur, i + 1, segments); // zéro segment
      if (!estObjet(valeur)) return;
      for (const [k, v] of Object.entries(valeur)) parcourir(v, i, [...segments, Array.isArray(valeur) ? Number(k) : k]);
      return;
    }
    if (!estObjet(valeur)) return;
    if (attendu === '*') {
      for (const [k, v] of Object.entries(valeur)) parcourir(v, i + 1, [...segments, Array.isArray(valeur) ? Number(k) : k]);
      return;
    }
    if (Object.hasOwn(valeur, attendu)) parcourir(valeur[attendu], i + 1, [...segments, attendu]);
  };
  parcourir(document, 0, []);
  return trouves;
}

/** Fichiers d'un module chargé, par sorte : [{ sorte, document, fichier }] (documents invalides écartés). */
function fichiersDuModule(m) {
  const fichiers = [];
  if (m.domain) fichiers.push({ sorte: 'domaine', document: m.domain, fichier: m.fichiers.domain });
  if (m.notifications) fichiers.push({ sorte: 'notifications', document: m.notifications, fichier: m.fichiers.notifications });
  for (const f of m.features.values()) {
    if (f.document) fichiers.push({ sorte: 'fonctionnalite', document: f.document, fichier: f.fichier });
    if (f.subscriptions?.document) fichiers.push({ sorte: 'abonnements', document: f.subscriptions.document, fichier: f.subscriptions.fichier });
    for (const e of f.screens.values()) if (e.document) fichiers.push({ sorte: 'ecran', document: e.document, fichier: e.fichier });
  }
  return fichiers;
}

/** Usages d'une capacité du noyau dans un module chargé : [{ fichier, chemin }], sans doublon. */
export function usagesDuNoyau(capacite, m) {
  const def = CAPACITES_DU_NOYAU[capacite];
  const usages = [];
  const vus = new Set();
  for (const { sorte, document, fichier } of fichiersDuModule(m)) {
    for (const u of def.usages) {
      if (u.fichier !== sorte) continue;
      for (const { segments, valeur } of correspondances(document, u.motif)) {
        if (u.valeurs && !u.valeurs.includes(valeur)) continue;
        const chemin = pointeur(...(u.lieu === 'parent' ? segments.slice(0, -1) : segments));
        const cle = `${fichier}#${chemin}`;
        if (vus.has(cle)) continue;
        vus.add(cle);
        usages.push({ fichier, chemin });
      }
    }
  }
  return usages;
}

/**
 * Module du catalogue qui fournit un type d'élément à un module, parmi ses dépendances chargées, ou null
 * (aucun, plusieurs : le validateur le signale par ailleurs).
 */
function fournisseurDuType(projet, m, type) {
  const candidats = (m.module.dependsOn ?? [])
    .map((d) => projet.modules.get(d.module))
    .filter((c) => c?.module && c.valide && c.module.elementTypes?.[type]);
  return candidats.length === 1 ? candidats[0] : null;
}

/** Capacité du catalogue (nom du module porteur d'un bloc activation) qui fournit le type, ou null. */
function capaciteDuType(projet, m, type) {
  const fournisseur = fournisseurDuType(projet, m, type);
  return fournisseur?.origine === 'catalogue' && fournisseur.module.activation ? fournisseur.nom : null;
}

/**
 * Usages des capacités du catalogue dans un module chargé : Map capacité → [{ fichier, chemin }].
 * - un élément typé compte pour la capacité qui fournit son type ;
 * - une réaction du noyau compte pour la capacité de l'élément qu'elle vise : callService pour celle du
 *   service appelé (élément <service>.json d'une fonctionnalité du module), transition pour celle de
 *   l'élément qui porte l'état de l'entité de l'événement (champ stateField, le workflow).
 */
export function usagesDuCatalogue(projet, m) {
  const usages = new Map();
  const noter = (capacite, fichier, chemin) => {
    if (!capacite) return;
    if (!usages.has(capacite)) usages.set(capacite, []);
    usages.get(capacite).push({ fichier, chemin });
  };
  const elements = []; // { nom, document, fichier, capacite }
  for (const f of m.features.values()) {
    for (const [nomFichier, { document, fichier }] of f.elements ?? new Map()) {
      if (!estObjet(document) || typeof document.type !== 'string') continue;
      const capacite = capaciteDuType(projet, m, document.type);
      elements.push({ nom: nomFichier.slice(0, -'.json'.length), document, fichier, capacite });
      noter(capacite, fichier, '');
    }
  }
  const entiteDeLEvenement = (nom) => {
    const [prefixe, local] = nom.includes(':') ? nom.split(':') : [m.nom, nom];
    if (prefixe !== m.nom) return null;
    return m.events?.events?.[local]?.entity ?? null;
  };
  for (const f of m.features.values()) {
    const abonnements = f.subscriptions?.document?.subscriptions ?? [];
    abonnements.forEach((a, i) => {
      const r = a.reaction ?? {};
      if (r.callService) {
        const service = elements.find((e) => e.nom === r.callService.service);
        noter(service?.capacite, f.subscriptions.fichier, pointeur('subscriptions', i, 'reaction', 'callService'));
      }
      if (r.transition !== undefined) {
        const entite = typeof a.event === 'string' ? entiteDeLEvenement(a.event) : null;
        const porteur = entite && elements.find((e) => e.document.entity === entite && e.document.stateField);
        noter(porteur?.capacite, f.subscriptions.fichier, pointeur('subscriptions', i, 'reaction', 'transition'));
      }
    });
  }
  return usages;
}

/** Une capacité du noyau est-elle activée par le projet (activations, sinon son niveau) ? */
export function activeeDansLeNoyau(app, capacite) {
  const ecrite = Object.hasOwn(app.activations ?? {}, capacite);
  return ecrite ? app.activations[capacite] === true : CAPACITES_DU_NOYAU[capacite].level !== 'onDemand';
}

/**
 * Relevé des capacités d'un projet chargé (décision 4 ; docs/validateur.md, « Capacités ») :
 * { capacites, differees }. Chaque capacité : { capacite, label, level, origine (noyau, catalogue), activee,
 * source (niveau, activations, modules.catalog), verifiee, execution, usages [{ fichier, chemin }] }.
 * Une capacité figure si elle est utilisée, ou si son activation est écrite (clé d'activations, module de
 * modules.catalog) : « activée et inutilisée » n'est montrée que pour une activation écrite. Un module du
 * catalogue déclaré mais non chargé (catalogue non fourni) y figure avec level null et verifiee false :
 * sans son descripteur, on ne sait pas si c'est une capacité. differees : notions acceptées sans effet
 * dans l'application de référence (étape 3 du chantier, vide d'ici là).
 * examinable(nom) : le module est-il chargé et valide (par défaut : métadonnées présentes et valides).
 */
export function releverCapacites(projet, { examinable } = {}) {
  const releve = { capacites: [], differees: [] };
  const app = projet.app;
  if (!app) return releve;
  const estExaminable = examinable ?? ((nom) => {
    const m = projet.modules.get(nom);
    return Boolean(m?.module && m.valide);
  });
  const modules = [...projet.modules.values()].filter((m) => estExaminable(m.nom));

  for (const [capacite, def] of Object.entries(CAPACITES_DU_NOYAU)) {
    const usages = modules.flatMap((m) => usagesDuNoyau(capacite, m));
    const ecrite = Object.hasOwn(app.activations ?? {}, capacite);
    if (!usages.length && !ecrite) continue;
    releve.capacites.push({
      capacite, label: def.label, level: def.level, origine: 'noyau', activee: activeeDansLeNoyau(app, capacite),
      source: ecrite ? 'activations' : 'niveau', verifiee: true, execution: [...def.execution], usages,
    });
  }

  const usagesCatalogue = new Map();
  for (const m of modules) {
    for (const [capacite, liste] of usagesDuCatalogue(projet, m)) {
      if (!usagesCatalogue.has(capacite)) usagesCatalogue.set(capacite, []);
      usagesCatalogue.get(capacite).push(...liste);
    }
  }
  for (const { name } of app.modules.catalog ?? []) {
    const m = projet.modules.get(name);
    if (releve.capacites.some((c) => c.capacite === name)) continue; // déclaré deux fois : signalé ailleurs
    if (!m?.module) {
      releve.capacites.push({
        capacite: name, label: null, level: null, origine: 'catalogue', activee: true, source: 'modules.catalog', verifiee: false, execution: [], usages: [],
      });
      continue;
    }
    const activation = m.module.activation;
    if (!activation || !m.valide) continue; // module de contenu
    releve.capacites.push({
      capacite: name, label: activation.label, level: activation.level, origine: 'catalogue', activee: true, source: 'modules.catalog',
      verifiee: true, execution: [...(activation.execution ?? [])], usages: usagesCatalogue.get(name) ?? [],
    });
  }
  return releve;
}

const NIVEAUX = { core: 'cœur', default: 'par défaut', onDemand: 'au besoin' };
const SOURCES = { niveau: 'par son niveau', activations: 'par activations d\'app.json', 'modules.catalog': 'par modules.catalog d\'app.json' };

/**
 * Met en forme le relevé pour la console (npm run valider), en lignes « Information » : il ne change ni le
 * code de sortie ni le compte des anomalies. Chaîne vide si le relevé est vide.
 */
export function formaterReleve(releve) {
  const lignes = [];
  for (const c of releve?.capacites ?? []) {
    const nom = c.label ? `${c.label} (${c.capacite})` : c.capacite;
    if (!c.verifiee) {
      lignes.push(`INFORMATION  Module du catalogue ${nom}\n  déclaré, non vérifié : sans le catalogue, on ne sait pas s'il est une capacité`);
      continue;
    }
    const etat = `${c.activee ? 'activée' : 'désactivée'} ${SOURCES[c.source]}`;
    const usage = c.usages.length ? `${c.usages.length} usage(s)` : 'inutilisée';
    const execution = c.execution.length ? ` ; capacités d'exécution possibles : ${c.execution.join(', ')}` : '';
    lignes.push(`INFORMATION  Capacité ${nom}, ${NIVEAUX[c.level] ?? c.level}, ${c.origine === 'noyau' ? 'du noyau' : 'du catalogue'}\n  ${etat}, ${usage}${execution}`);
  }
  for (const d of releve?.differees ?? []) {
    lignes.push(`INFORMATION  Notion sans effet dans l'application de référence : ${d.notion}\n  ${d.fichier}${d.chemin ? ` ${d.chemin}` : ''}`);
  }
  return lignes.join('\n');
}
