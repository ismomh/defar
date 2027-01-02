// Ce que le bon de livraison dit des capacités activables (docs/conception-capacites.md, section 10 ;
// docs/fabrication.md, « Capacités du projet ») : le relevé du validateur repris tel quel (bon.capacites,
// bon.differees), les phrases d'exploitation des capacités utilisées, une réserve par notion sans effet et
// par lieu, et les lignes de « Hors du champ » propres au projet : système de design au-delà des couleurs, du logo et
// de la police (docs/conception-documents.md, section 7), livraison décrite par le manifeste, routes gardées par une
// capacité désactivée (décision 9).
// Tout se déduit du projet chargé et du relevé ; rien n'est relu sur le disque.
import { CAPACITES_DU_NOYAU, NOTIONS_DIFFEREES } from '../capacites.js';
import { extraireRessource } from '../ressources.js';

/**
 * Routes que l'application fabriquée garde quand une capacité du noyau est désactivée (décision 9 ;
 * docs/contrat-api.md) : désactiver interdit la capacité dans le modèle, sans rien retirer de l'application.
 */
export const ROUTES_GARDEES = {
  notifications: ['GET /api/notifications', 'GET /api/notifications/count', 'POST /api/notifications/{id}/read', 'la page des notifications du client'],
  aggregates: ['GET /api/data/{module}/{Entité}/aggregate'],
  files: ['POST /api/files', 'GET /api/files/{id}'],
  externalApi: ['/api/external/v{version}/… (aucune API n\'y est servie)'],
  // Aucune : /api/settings… et la page /parametres ne sont servies que si le modèle déclare un paramètre, ce
  // qu'une capacité désactivée interdit (docs/conception-parametres.md, section 8) ; rien n'en reste.
  settings: [],
  // Aucune : un rôle réservé à une structure n'ouvre aucune route ; l'organigramme est servi par les routes de
  // données du module qui le déclare (docs/conception-cloisonnement.md).
  organization: [],
  // Aucune : …/_documents/{nom} et /api/documents/verification/{code} ne sont servies que si le modèle déclare un
  // document, ce qu'une capacité désactivée interdit (docs/conception-documents.md, section 6) ; rien n'en reste.
  documents: [],
  // Aucune : /api/imports… et la page « Reprise de données » ne sont servies que si le modèle déclare une reprise, ce
  // qu'une capacité désactivée interdit (docs/conception-reprise.md, décision 19) ; le journal des lots reste en base.
  import: [],
  // Aucune : une référence séquentielle est un attribut servi comme un texte, sans route propre
  // (docs/conception-documents.md, section 5) ; rien n'en reste.
  sequences: [],
  // Aucune : …/_changes n'est servie que si une entité est suivie (behaviors.history), ce qu'une capacité désactivée
  // interdit (docs/conception-journal-probant.md, J2) ; le journal déjà écrit reste en base.
  changes: [],
  // Aucune : une action part d'un passage ou d'un événement, jamais d'une route (docs/conception-actions-metier.md).
  actions: [],
};

const NIVEAUX = { core: 'cœur', default: 'par défaut', onDemand: 'au besoin' };
const SOURCES = { niveau: 'par son niveau', activations: 'par activations d\'app.json', 'modules.catalog': 'par modules.catalog d\'app.json' };

/** Phrase générique de la police dans l'exploitation des documents, remplacée par la police déclarée (section 7). */
const PHRASE_POLICE = /^La police embarquée est celle du projet/;

/**
 * La police embarquée dans les documents, en clair : celle du système de design (chemin et famille lue dans le fichier),
 * dont le dépôt vaut déclaration de l'analyste que sa licence permet l'embarquement, ou DejaVu Sans, fournie par le socle.
 */
function phraseDeLaPolice(projet) {
  const rel = projet?.app?.designSystem?.font;
  if (typeof rel !== 'string') {
    return 'La police embarquée est DejaVu Sans, fournie avec le socle (licence Bitstream Vera, qui en permet l\'embarquement) : le système de design n\'en déclare pas.';
  }
  const r = projet.ressources?.get(rel);
  const famille = r ? extraireRessource(r.octets).famille : null;
  return `La police embarquée est celle du projet, « ${rel} »${famille ? ` (famille « ${famille} »)` : ''} : son dépôt vaut déclaration de l'analyste que sa licence en permet l'embarquement.`;
}

/** Phrases d'exploitation du descripteur d'une capacité (noyau, ou bloc activation du module chargé). */
function exploitationDe(projet, c) {
  if (c.origine === 'noyau') {
    const phrases = [...(CAPACITES_DU_NOYAU[c.capacite]?.exploitation ?? [])];
    return c.capacite === 'documents' ? phrases.map((p) => (PHRASE_POLICE.test(p) ? phraseDeLaPolice(projet) : p)) : phrases;
  }
  return [...(projet?.modules?.get(c.capacite)?.module?.activation?.exploitation ?? [])];
}

/**
 * Le système de design au-delà de ce que le client générique applique (couleur principale, logo, police), en clair
 * (« theme « institutionnel » »), ou null. La couleur secondaire y figure : elle est réservée à la mise en forme
 * standard des documents, qui n'existe pas encore (étape ultérieure du chantier 2).
 */
function designAuDelaDesJetons(app) {
  const parties = Object.entries(app?.designSystem ?? {}).filter(([cle]) => !['primaryColor', 'logo', 'font'].includes(cle))
    .map(([cle, valeur]) => (cle === 'theme' ? `theme « ${valeur} »` : cle));
  return parties.length ? parties.join(', ') : null;
}

/** La livraison décrite par le manifeste, en clair (« cibles compose, helm ; observabilité opentelemetry »), ou null. */
function livraison(app) {
  const d = app?.delivery;
  if (!d || !Object.keys(d).length) return null;
  return [d.targets?.length ? `cibles ${d.targets.join(', ')}` : null, d.observability ? `observabilité ${d.observability}` : null]
    .filter(Boolean).join(' ; ') || Object.keys(d).join(', ');
}

/**
 * Capacités du bon, réserves et lignes « Hors du champ », depuis le relevé de verifierProjet (rang 0).
 * - capacites : chaque entrée du relevé (capacite, label, level, origine, activee, source, verifiee,
 *   execution, usages), plus exploitation (phrases du descripteur, seulement si la capacité est utilisée)
 *   et, pour une capacité du noyau désactivée qui garde des routes (ROUTES_GARDEES non vide), routesGardees ;
 * - differees : les notions sans effet du relevé, par notion et par lieu, plus leur conséquence ;
 * - reserves : une par notion sans effet et par lieu ;
 * - horsChamp : designSystem au-delà de primaryColor, logo et font, delivery, et une ligne par capacité désactivée.
 * @returns {{ capacites: object[], differees: object[], reserves: string[], horsChamp: string[] }}
 */
export function decrireCapacites({ releve, projet }) {
  const capacites = (releve?.capacites ?? []).map((c) => ({
    ...c,
    exploitation: c.usages.length ? exploitationDe(projet, c) : [],
    ...(!c.activee && c.origine === 'noyau' && ROUTES_GARDEES[c.capacite]?.length ? { routesGardees: [...ROUTES_GARDEES[c.capacite]] } : {}),
  }));
  const differees = (releve?.differees ?? []).map((d) => ({ ...d, consequence: NOTIONS_DIFFEREES[d.notion]?.consequence ?? null }));

  const reserves = differees.map((d) => `Notion sans effet dans l'application de référence : « ${d.label ?? d.notion} » (${d.notion}) — ${d.fichier}${d.chemin ? ` ${d.chemin}` : ''}${d.consequence ? ` : ${d.consequence}` : ''}.`);

  const horsChamp = [];
  const app = projet?.app;
  const design = designAuDelaDesJetons(app);
  if (design) horsChamp.push(`Système de design du manifeste au-delà des couleurs, du logo et de la police (designSystem : ${design}) : le client générique applique la couleur principale, le logo et la police${app.designSystem.secondaryColor ? ' ; la couleur secondaire est réservée à la mise en forme standard des documents, qui n\'existe pas encore' : ''}${app.designSystem.theme ? ' ; le thème est celui de l\'installation, choisi par son nom : ses couleurs ne sont pas vérifiées ici, et sa marque, s\'il en fixe une, l\'emporte sur la couleur principale' : ''} (thème et design des cibles, chantier 16).`);
  const livre = livraison(app);
  if (livre) horsChamp.push(`Livraison décrite par le manifeste (delivery : ${livre}) : elle n'est pas recopiée dans le modèle résolu ; ni les cibles de déploiement ni l'observabilité qu'elle demande ne sont produites d'après elle ni vérifiées par cette chaîne (chantier 10).`);
  for (const c of capacites.filter((x) => x.routesGardees)) {
    horsChamp.push(`Capacité désactivée « ${c.label ?? c.capacite} » (${c.capacite}) : interdite dans le modèle, elle n'est pas retirée de l'application fabriquée, qui garde ses routes (${c.routesGardees.join(' ; ')}), toujours servies : désactiver interdit la capacité dans le modèle sans la retirer de l'application (décision 9).`);
  }
  return { capacites, differees, reserves, horsChamp };
}

const cellule = (texte) => String(texte ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const USAGES_MONTRES = 3;

/** L'état d'une capacité, en clair. */
function etat(c) {
  if (!c.verifiee) return 'déclarée, non vérifiée : sans le catalogue, on ne sait pas si c\'est une capacité';
  if (!c.activee) return `**désactivée** ${SOURCES[c.source]} — interdite dans le modèle ; ${c.origine === 'noyau' && !c.routesGardees ? 'rien n\'en reste dans l\'application' : 'l\'application garde ses routes'}`;
  return `activée ${SOURCES[c.source]}`;
}

/** Les usages d'une capacité : leur nombre et les premiers lieux. */
function usages(c) {
  if (!c.usages.length) return c.verifiee ? 'inutilisée' : '—';
  const lieux = c.usages.slice(0, USAGES_MONTRES).map((u) => `\`${cellule(`${u.fichier}${u.chemin ? ` ${u.chemin}` : ''}`)}\``);
  const reste = c.usages.length - USAGES_MONTRES;
  return `${c.usages.length} : ${lieux.join('<br>')}${reste > 0 ? `<br>… et ${reste} autre(s)` : ''}`;
}

/** Les capacités d'exécution d'une capacité, chacune dite requise ou non par le modèle (requises : null si inconnu). */
function execution(c, requises) {
  if (!c.execution?.length) return '—';
  return c.execution.map((e) => `\`${e}\`${requises ? (requises.has(e) ? ' (requise par le modèle)' : ' (non requise)') : ''}`).join('<br>');
}

/** La section « Capacités du projet » en Markdown (lignes). */
export function capacitesEnMarkdown(bon) {
  const l = [];
  const liste = bon.capacites ?? [];
  l.push('## Capacités du projet');
  l.push('');
  if (!liste.length) {
    l.push('Le projet n\'utilise aucune capacité activable et n\'en écrit aucune activation.');
    l.push('');
  } else {
    l.push('Ce que le projet active (`activations` pour le noyau, `modules.catalog` pour le catalogue) et ce que le modèle en utilise. Une capacité désactivée est interdite dans le modèle, mais l\'application fabriquée garde ses routes.');
    l.push('');
    // Les capacités d'exécution requises ne sont connues que pour un modèle résolu (defar-modele/2 : bon.modele.capacites).
    const requises = bon.modele ? new Set(bon.modele.capacites ?? []) : null;
    l.push('| Capacité | Niveau | Origine | État | Usages | Capacités d\'exécution |');
    l.push('|---|---|---|---|---|---|');
    for (const c of liste) {
      const nom = c.label ? `**${cellule(c.label)}** (\`${c.capacite}\`)` : `\`${c.capacite}\``;
      l.push(`| ${nom} | ${c.level ? NIVEAUX[c.level] ?? c.level : '—'} | ${c.origine === 'noyau' ? 'noyau' : 'catalogue'} | ${etat(c)} | ${usages(c)} | ${execution(c, requises)} |`);
    }
    l.push('');
    const exploitation = liste.filter((c) => c.exploitation?.length);
    if (exploitation.length) {
      l.push('Ce que disent les capacités utilisées, pour l\'exploitation :');
      l.push('');
      for (const c of exploitation) for (const phrase of c.exploitation) l.push(`- **${cellule(c.label ?? c.capacite)}** : ${phrase}`);
      l.push('');
    }
    for (const c of liste.filter((x) => x.routesGardees?.length)) {
      l.push(`Capacité « ${cellule(c.label ?? c.capacite)} » désactivée : routes gardées par l'application — ${c.routesGardees.map(cellule).join(' ; ')}.`);
      l.push('');
    }
  }
  if (bon.differees?.length) {
    l.push(`${bon.differees.length} notion(s) acceptée(s) par le modèle sans effet dans l'application de référence, chacune en réserve : ${[...new Set(bon.differees.map((d) => `« ${d.label ?? d.notion} »`))].join(', ')}.`);
    l.push('');
  }
  return l;
}
