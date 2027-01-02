// Comparaison sémantique de deux espaces de travail et résumés en français, calculés à partir des
// métadonnées (jamais rédigés par l'IA) et déterministes : c'est ce que le studio montre à l'analyste
// (voir docs/edition.md).
//
// Changement = {
//   nature: 'ajout' | 'suppression' | 'modification' | 'renommage', bloc, fichier,
//   chemin : pointeur JSON de l'élément concerné,
//   resume : phrase pour l'analyste, en termes du modèle (libellés, jamais de pointeur),
//   details? : phrases qui complètent le résumé sans le répéter (ex. lieux d'un renommage),
//   technique? : différences brutes « /pointeur ajouté | retiré | modifié », pour le détail technique,
// }.
import { partiesQuiCitent, renommerCodeDansEspace } from './codes.js';
import { cyclesQuiPortent, renommerDansLesCycles } from './cycles.js';
import { clonerEspace } from './espace.js';
import { renommerDansEspace, sorteDeFichier } from './references.js';
import { pointeur } from './anomalies.js';
import { migrerElementsDuType, tableDesTypes, typeVuDuModule } from './operations-types.js';
import { lecteur } from './lexique.js';
import { phrasesDeLAction } from './phrases-actions.js';
import { phraseAbonnement, phraseElement } from './phrases-primitives.js';
import { CAPACITES_DU_NOYAU, activeeDansLeNoyau } from './capacites.js';
import { SORTES_DE_RESSOURCES, decrireExtraction, extraireRessource, sorteDeRessource } from './ressources.js';
import { ROUTES_GARDEES } from './fabrication/bon-capacites.js';
import { lireCatalogueDisponible } from './projet.js';
import { explicationNiveau, lecteurAvecCatalogue, texteChemin, texteCondition, textePortee } from './phrases-cloisonnement.js';
import { contexteDesSources, phraseAvecArticle, phraseDesRangees } from './phrases-documents.js';
import { attenteChangee } from './etapes-scenario.js';
import {
  lexiqueDesSources, phraseDeLaReprise, phraseDeLaSource, phraseDeColonne, phraseDeValeurFixe, phraseDesEtats, phraseDeLIdentite,
  phraseDeLExistant, phraseDesCircuits, phrasesDesExemptions,
} from './phrases-reprises.js';
import {
  accord, contexteComposant, decrireComposant, decrireLieu, entiteDuComposant, enumerer, estNoeud, guillemets, lecteurEspace, libelles,
  nomComposant, pluriel, proprietesNoeud, typeNoeud,
} from './lieux.js';

const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const premiereMajuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const TYPES = {
  text: 'texte', integer: 'nombre entier', decimal: 'nombre décimal', amount: 'montant', date: 'date',
  datetime: 'date et heure', time: 'heure', boolean: 'oui/non', email: 'adresse e-mail', phone: 'téléphone',
  url: 'adresse web', file: 'fichier', image: 'image',
};
const CARDINALITES = { manyToOne: 'plusieurs vers une', oneToMany: 'une vers plusieurs', manyToMany: 'plusieurs vers plusieurs', oneToOne: 'une vers une' };
const ACCES = { read: 'lecture', write: 'lecture et écriture', none: 'aucun accès' };
const USAGES = { validation: 'validation', computation: 'calcul', condition: 'condition', approver: 'approbateur', filter: 'filtre' };
// « Renommage de l'entité… », « du rôle… » : complément du nom, article contracté compris.
const GENRES = { entite: "de l'entité", membre: "de l'attribut", role: 'du rôle', regle: 'de la règle', parametre: 'du paramètre applicatif', document: 'du document', transition: 'de la transition', circuit: 'du circuit', etape: 'de l\'étape', fonctionnalite: 'de la fonctionnalité' };
const DES_CYCLES = new Set(['transition', 'circuit', 'etape']);

// Noms des propriétés en clair, avec leur genre (m, f, mp, fp) pour accorder « ajouté », « retiré »…
const COMMUNES = { label: ['libellé', 'm'], description: ['description', 'f'], title: ['titre', 'm'], name: ['nom', 'm'], version: ['version', 'f'] };
const OPTIONS = {
  ...COMMUNES, maxLength: ['longueur maximale', 'f'], min: ['minimum', 'm'], max: ['maximum', 'm'], default: ['valeur par défaut', 'f'],
  precision: ['précision', 'f'], scale: ['nombre de décimales', 'm'], currency: ['devise', 'f'], pattern: ['motif de saisie', 'm'],
  multiline: ['plusieurs lignes', 'fp'], notInPast: ['pas dans le passé', 'm'], help: ['aide', 'f'], accept: ['types acceptés', 'mp'],
  maxSize: ['taille maximale', 'f'],
};
const PROPRIETES_RELATION = {
  ...COMMUNES, kind: ['cardinalité', 'f'], target: ['entité cible', 'f'], inverse: ['relation inverse', 'f'], composition: ['composition', 'f'],
  maxItems: ['nombre de lignes au plus', 'm'], default: ['valeur par défaut', 'f'], onDelete: ['effet d\'une suppression', 'm'],
};
/** Valeurs d'un membre au journal des modifications (historyValues, docs/conception-journal-probant.md, J4). */
const phraseAuJournal = (a, b) => { const dire = (v) => (v === false ? 'seulement qu\'il a changé' : 'avant et après'); return `au journal des modifications : ${dire(a)} → ${dire(b)}`; };
const PROPRIETES_REGLE = {
  ...COMMUNES, usage: ['usage', 'm'], entity: ['entité', 'f'], expr: ['expression', 'f'], message: ['message', 'm'],
  rule: ['règle appelée', 'f'], with: ['paramètres', 'mp'], params: ['paramètres attendus', 'mp'],
};
const PROPRIETES_EVENEMENT = { ...COMMUNES, entity: ['entité', 'f'], payload: ['charge utile', 'f'], delivery: ['livraison', 'f'] };
const PROPRIETES_DROITS = {
  access: ['accès', 'm'], filter: ['filtre', 'm'], attributes: ['droits par attribut', 'mp'], operations: ['opérations permises', 'fp'],
  history: ['lecture des modifications', 'f'], create: ['droit de créer', 'm'], update: ['droit de modifier', 'm'], delete: ['droit de supprimer', 'm'],
};
const PROPRIETES_ENTITE = {
  ...COMMUNES, display: ['attribut d\'affichage', 'm'], key: ['clé', 'f'], referenceList: ['liste de référence', 'f'],
  behaviors: ['comportements', 'mp'], constraints: ['contraintes', 'fp'],
};
const PROPRIETES_DIVERSES = {
  ...COMMUNES, event: ['événement', 'm'], reaction: ['réaction', 'f'], blocking: ['en même temps', 'm'], when: ['condition', 'f'], operation: ['opération', 'f'],
  entity: ['entité', 'f'], fields: ['champs', 'mp'], visibility: ['visibilité', 'f'], screen: ['écran', 'm'], icon: ['icône', 'f'],
  category: ['catégorie', 'f'], transition: ['transition', 'f'], filter: ['filtre', 'm'],
  exports: ['éléments exportés', 'mp'], uses: ['éléments utilisés', 'mp'], dependsOn: ['dépendances', 'fp'], features: ['fonctionnalités', 'fp'],
  modules: ['modules', 'mp'], elementTypes: ['types d\'éléments', 'mp'], notifications: ['notifications', 'fp'], personas: ['personnes d\'essai', 'fp'],
  clock: ['horloge', 'f'], steps: ['étapes', 'fp'], given: ['situation de départ', 'f'], covers: ['éléments couverts', 'mp'], holdout: ['tenu à l\'écart', 'm'],
};
const PROPRIETES_NOTIFICATION = {
  ...COMMUNES, entity: ['entité', 'f'], channels: ['canaux', 'mp'], subject: ['objet', 'm'], body: ['texte', 'm'], screen: ['écran ouvert', 'm'], to: ['destinataires', 'mp'],
};
const PROPRIETES_ECRAN = { ...COMMUNES, template: ['gabarit', 'm'], entity: ['entité', 'f'], id: ['identifiant', 'm'], roles: ['rôles autorisés', 'mp'] };
const PROPRIETES_EN_TETE = { reference: ['référence de l\'en-tête', 'f'], subtitle: ['sous-titre de l\'en-tête', 'm'], values: ['valeurs mises en avant', 'fp'], marks: ['marques de l\'en-tête', 'fp'] };
const PROPRIETES_COMPOSANT = {
  ...COMMUNES, subtitle: ['sous-titre', 'm'], content: ['texte', 'm'], hint: ['indication', 'f'], placeholder: ['texte indicatif', 'm'],
  bind: ['donnée affichée', 'f'], transition: ['transition', 'f'], operation: ['opération', 'f'], screen: ['écran ouvert', 'm'],
  views: ['vues', 'fp'], open: ['ouverture des lignes', 'f'], roles: ['rôles autorisés', 'mp'], when: ['condition d\'affichage', 'f'], filter: ['filtre', 'm'], sort: ['tri', 'm'], search: ['recherche', 'f'],
  filters: ['filtres', 'mp'], entity: ['entité', 'f'], relation: ['relation', 'f'], required: ['obligatoire', 'm'], readOnly: ['lecture seule', 'f'],
  primary: ['style principal', 'm'], danger: ['style danger', 'm'], empty: ['message si vide', 'm'], selectable: ['sélection des lignes', 'f'],
  cols: ['nombre de colonnes', 'm'], icon: ['icône', 'f'], variant: ['variante', 'f'], rows: ['nombre de lignes', 'm'], value: ['valeur', 'f'],
};
const PROPRIETES_WORKFLOW = {
  ...COMMUNES, entity: ['entité', 'f'], stateField: ['attribut d\'état', 'm'], initial: ['état initial', 'm'], final: ['états finaux', 'mp'],
  editableStates: ['états modifiables', 'mp'],
};
const PROPRIETES_TRANSITION = { ...COMMUNES, id: ['identifiant', 'm'] };
const PROPRIETES_CIRCUIT = {
  ...COMMUNES, mode: ['mode', 'm'], onReject: ['transition en cas de refus', 'f'], onNoApprover: ['conduite sans approbateur', 'f'], delegation: ['remplacement d\'un approbateur absent', 'm'], excludeApprovers: ['personnes écartées des approbateurs', 'fp'], steps: ['étapes', 'fp'],
};
const PROPRIETES_ETAPE = {
  ...COMMUNES, approver: ['approbateur', 'm'], timeout: ['délai', 'm'], onTimeout: ['conduite à l\'échéance', 'f'], when: ['condition', 'f'],
  name: ['nom cité par les documents', 'm'],
};

/**
 * Filtre de droits en clair : la règle par son libellé ; une règle de la plateforme sans libellé (currentUser)
 * par la description du filtre, s'il en a une ; jamais la clé technique quand mieux existe.
 */
function filtreEnClair(L, module, f) {
  if (f.rule === 'expr') return typeof f.description === 'string' && f.description ? `filtrées (${f.description})` : 'filtrées par une expression';
  const nom = String(f.rule);
  const label = L.regle(module, nom);
  if (label === nom && typeof f.description === 'string' && f.description) return `filtrées (${f.description})`;
  return `filtrées par la règle ${guillemets(label)}`;
}

/** Un filtre dans « filtre : « A » → « B » » : la règle par son libellé, à défaut la description ; sinon tel quel (« filtre modifié »). */
function filtreLisible(L, module, f) {
  const nom = String(f.rule);
  const label = f.rule === 'expr' ? nom : L.regle(module, nom);
  if (label !== nom) return label;
  return typeof f.description === 'string' && f.description ? f.description : f;
}

/**
 * Droits d'un rôle sur une entité en clair : « lecture et écriture (création, modification, suppression) »,
 * « lecture et écriture, sans suppression », exceptions par attribut et filtre.
 */
export function decrireDroits(L, module, entite, d) {
  let texte = ACCES[d.access] ?? d.access;
  if (d.access === 'write') {
    const retires = [['create', 'création'], ['update', 'modification'], ['delete', 'suppression']].filter(([k]) => d[k] === false).map(([, n]) => n);
    const gardes = [['create', 'création'], ['update', 'modification'], ['delete', 'suppression']].filter(([k]) => d[k] !== false).map(([, n]) => n);
    const liste = (l, conj) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} ${conj} ${l.at(-1)}` : l[0]);
    texte += retires.length ? (gardes.length ? ` (${liste(gardes, 'et')}, sans ${liste(retires, 'ni')})` : ' (ni création, ni modification, ni suppression)') : ' (création, modification et suppression)';
  }
  const exceptions = Object.entries(d.attributes ?? {}).map(([a, n]) => `${L.membre(module, entite, a)} : ${ACCES[n] ?? n}`);
  if (exceptions.length) texte += `, sauf ${exceptions.join(', ')}`;
  if (d.filter) texte += `, ${filtreEnClair(L, module, d.filter)}`;
  if (d.history) texte += ', avec la lecture des modifications (anciennes valeurs comprises)';
  return texte;
}

/** Valeur simple en clair (texte entre guillemets, oui/non…), ou null pour une valeur composée. */
function valeurSimple(v) {
  if (v === undefined || v === null) return '—';
  if (typeof v === 'string') return guillemets(v);
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (Array.isArray(v) && v.every((x) => ['string', 'number'].includes(typeof x))) return v.length ? v.map(valeurSimple).join(', ') : 'aucun';
  return null;
}

/**
 * Phrase d'une propriété changée : « aide « … » ajoutée », « longueur maximale : 200 → 250 »,
 * « expression modifiée ». lisible(cle, valeur) peut traduire une valeur en libellé.
 */
function phrasePropriete(noms, cle, avant, apres, lisible = (c, v) => v) {
  const [nom, genre] = noms[cle] ?? [`propriété ${guillemets(cle)}`, 'f'];
  const a = avant === undefined ? undefined : lisible(cle, avant);
  const b = apres === undefined ? undefined : lisible(cle, apres);
  const ouiNon = (v) => (v === undefined ? 'non précisé' : v ? 'oui' : 'non');
  if (typeof avant === 'boolean' || typeof apres === 'boolean') return `${nom} : ${ouiNon(avant)} → ${ouiNon(apres)}`;
  if (avant === undefined) return valeurSimple(b) === null ? `${nom} ${accord('ajouté', genre)}` : `${nom} ${valeurSimple(b)} ${accord('ajouté', genre)}`;
  if (apres === undefined) return `${nom} ${accord('retiré', genre)}`;
  // Deux listes de valeurs simples : ce qui entre et ce qui sort, plutôt que les deux listes entières.
  const simples = (l) => Array.isArray(l) && l.length && l.every((x) => ['string', 'number'].includes(typeof x));
  if (simples(avant) && simples(apres) && Array.isArray(a) && Array.isArray(b) && a.length === avant.length && b.length === apres.length) {
    const plus = apres.flatMap((x, i) => (avant.includes(x) ? [] : [String(b[i])]));
    const moins = avant.flatMap((x, i) => (apres.includes(x) ? [] : [String(a[i])]));
    const morceaux = [plus.length && `ajout de ${enumerer(plus)}`, moins.length && `retrait de ${enumerer(moins)}`].filter(Boolean);
    return `${nom} : ${morceaux.length ? morceaux.join(', ') : 'ordre modifié'}`;
  }
  const [va, vb] = [valeurSimple(a), valeurSimple(b)];
  // Deux valeurs différentes au libellé identique : on ne montre pas « X → X ».
  if (va !== null && vb !== null && va !== vb) return `${nom} : ${va} → ${vb}`;
  return `${nom} ${accord('modifié', genre)}`;
}

/** « … : phrase ; phrase » ; sans phrase (seule l'écriture a changé), on le dit plutôt que rien. */
const deuxPoints = (phrases) => (phrases.length ? ` : ${phrases.join(' ; ')}` : ' (écriture modifiée, même sens)');

/** Phrases des propriétés qui diffèrent entre deux objets (clés de « ignorer » exclues). */
function phrasesProprietes(noms, avant = {}, apres = {}, { ignorer = [], lisible } = {}) {
  const cles = [...new Set([...Object.keys(avant ?? {}), ...Object.keys(apres ?? {})])].filter((c) => !ignorer.includes(c) && c !== '$schema');
  return cles.filter((c) => !egal(avant?.[c], apres?.[c])).map((c) => phrasePropriete(noms, c, avant?.[c], apres?.[c], lisible));
}

/**
 * Aligne deux listes : rend des opérations { egal | paire, i, j }, { ajout, j }, { suppression, i }.
 * Plus longue sous-suite commune sur cle(x) ; entre deux éléments communs, les éléments restants sont
 * appariés dans l'ordre quand appariables(x, y), sinon ajoutés ou retirés.
 */
function aligner(a = [], b = [], cle = (x) => JSON.stringify(x), appariables = () => true) {
  const ka = a.map(cle);
  const kb = b.map(cle);
  const t = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) t[i][j] = ka[i] === kb[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  }
  const ops = [];
  let restesA = [];
  let restesB = [];
  const vider = () => {
    while (restesA.length && restesB.length && appariables(a[restesA[0]], b[restesB[0]])) ops.push({ op: 'paire', i: restesA.shift(), j: restesB.shift() });
    for (const i of restesA) ops.push({ op: 'suppression', i });
    for (const j of restesB) ops.push({ op: 'ajout', j });
    restesA = [];
    restesB = [];
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (ka[i] === kb[j]) {
      vider();
      ops.push({ op: egal(a[i], b[j]) ? 'egal' : 'paire', i, j });
      i += 1;
      j += 1;
    } else if (t[i + 1][j] >= t[i][j + 1]) restesA.push(i++);
    else restesB.push(j++);
  }
  while (i < a.length) restesA.push(i++);
  while (j < b.length) restesB.push(j++);
  vider();
  return ops;
}

const cleParId = (x) => (x && typeof x === 'object' && x.id !== undefined ? `#${x.id}` : JSON.stringify(x));
const sansId = (x, y) => !(x?.id !== undefined || y?.id !== undefined);

/** Différences brutes entre deux valeurs (« /chemin ajouté | retiré | modifié ») : le détail technique. */
function cheminsDifferents(avant, apres, chemin = []) {
  if (egal(avant, apres)) return [];
  const objets = avant && apres && typeof avant === 'object' && typeof apres === 'object' && Array.isArray(avant) === Array.isArray(apres);
  if (!objets) {
    const quoi = avant === undefined ? 'ajouté' : apres === undefined ? 'retiré' : 'modifié';
    return [`${pointeur(...chemin) || '/'} ${quoi}`];
  }
  if (Array.isArray(avant)) {
    return aligner(avant, apres, cleParId, (x, y) => sansId(x, y) && typeNoeud(x) === typeNoeud(y)).flatMap((o) => {
      if (o.op === 'egal') return [];
      if (o.op === 'ajout') return [`${pointeur(...chemin, o.j)} ajouté`];
      if (o.op === 'suppression') return [`${pointeur(...chemin, o.i)} retiré`];
      return cheminsDifferents(avant[o.i], apres[o.j], [...chemin, o.j]);
    });
  }
  return [...new Set([...Object.keys(avant), ...Object.keys(apres)])].flatMap((k) => cheminsDifferents(avant[k], apres[k], [...chemin, k]));
}

/** Détail technique d'un élément situé en « base » (segments). */
const technique = (avant, apres, ...base) => cheminsDifferents(avant, apres, base);

/** Options d'un attribut, en clair (obligatoire, unique…). */
function options(def) {
  const o = [];
  if (def.required) o.push('obligatoire');
  if (def.unique) o.push('unique');
  if (def.readOnly) o.push('lecture seule');
  if (def.computed) o.push(def.computed.toImplement ? 'calculé (à développer)' : 'calculé');
  if (def.maxLength) o.push(`${def.maxLength} caractères au plus`);
  if (def.min !== undefined) o.push(`minimum ${def.min}`);
  if (def.max !== undefined) o.push(`maximum ${def.max}`);
  if (def.default !== undefined) o.push(`par défaut ${valeurSimple(def.default) ?? 'calculée'}`);
  return o;
}

const BOOLEENS = {
  required: ['devient obligatoire', "n'est plus obligatoire"], unique: ['devient unique', "n'est plus unique"],
  readOnly: ['passe en lecture seule', "n'est plus en lecture seule"], composition: ['devient une composition', "n'est plus une composition"],
};

/** Différences de propriétés d'un attribut, en clair. */
function differencesAttribut(L, module, avant, apres) {
  const d = [];
  for (const cle of new Set([...Object.keys(avant), ...Object.keys(apres)])) {
    if (egal(avant[cle], apres[cle])) continue;
    if (BOOLEENS[cle]) d.push(apres[cle] ? BOOLEENS[cle][0] : BOOLEENS[cle][1]);
    else if (cle === 'type' || cle === 'enum' || cle === 'reference') d.push(`type : ${L.typeDe(module, avant, TYPES)} → ${L.typeDe(module, apres, TYPES)}`);
    else if (cle === 'computed') d.push(avant.computed === undefined ? 'devient calculé' : apres.computed === undefined ? "n'est plus calculé" : 'calcul modifié');
    // Spécimen de signature (docs/conception-documents.md, décision 8).
    else if (cle === 'renderOnly') {
      d.push(avant.renderOnly === undefined ? `devient un spécimen de signature, réservé au rendu des documents (titulaire : ${guillemets(apres.renderOnly?.holder)})`
        : apres.renderOnly === undefined ? "n'est plus réservé au rendu des documents" : `titulaire du spécimen : ${guillemets(avant.renderOnly?.holder)} → ${guillemets(apres.renderOnly?.holder)}`);
    }
    // Référence séquentielle (docs/conception-documents.md, section 5).
    else if (cle === 'sequence') {
      d.push(avant.sequence === undefined ? `devient une référence séquentielle, numérotée par le moteur (format ${guillemets(apres.sequence?.format)})`
        : apres.sequence === undefined ? "n'est plus une référence séquentielle"
          : `format de la référence séquentielle : ${guillemets(avant.sequence?.format)} → ${guillemets(apres.sequence?.format)} (les numéros déjà attribués restent tels quels)`);
    }
    else if (cle === 'historyValues') d.push(phraseAuJournal(avant[cle], apres[cle]));
    else d.push(phrasePropriete(OPTIONS, cle, avant[cle], apres[cle]));
  }
  return [...new Set(d)];
}

/** Compare deux objets indexés par clé : appelle ajout / suppression / modification. */
function parCle(avant = {}, apres = {}, { ajout, suppression, modification }) {
  for (const cle of Object.keys(apres ?? {})) if (!Object.hasOwn(avant ?? {}, cle)) ajout(cle, apres[cle]);
  for (const cle of Object.keys(avant ?? {})) {
    if (!Object.hasOwn(apres ?? {}, cle)) suppression(cle, avant[cle]);
    else if (!egal(avant[cle], apres[cle])) modification(cle, avant[cle], apres[cle]);
  }
}

const parId = (liste = []) => Object.fromEntries((liste ?? []).map((x, i) => [x.id ?? `#${i}`, x]));
const indiceDe = (liste = [], id) => (liste ?? []).findIndex((x) => x.id === id);
const nomFonctionnalite = (fichier) => /\/features\/([^/]+)\//.exec(fichier)?.[1];

// ---------------------------------------------------------------- cloisonnement par structure (docs/conception-cloisonnement.md, section 9)

/** Entité sans son chemin de cloisonnement (dit à part) : behaviors vidé de dataScope, retiré s'il ne reste rien. */
function sansCloisonnement(e) {
  if (!e?.behaviors || !Object.hasOwn(e.behaviors, 'dataScope')) return e;
  const { dataScope, ...reste } = e.behaviors;
  return { ...e, behaviors: Object.keys(reste).length ? reste : undefined };
}

/**
 * Phrases du chemin de cloisonnement d'une entité modifiée : cloisonnée, décloisonnée, ou par un autre chemin. Les
 * détails disent ce que le chemin implique (historique qui suit la personne, ou structure figée) et ce qu'il exige.
 */
function phrasesCloisonnement(lire, module, nom, libelle, a, b, emettre) {
  const [x, y] = [a.behaviors?.dataScope, b.behaviors?.dataScope];
  if (egal(x, y)) return;
  const chemin = pointeur('entities', nom, 'behaviors', 'dataScope');
  const tech = [`${chemin} ${x === undefined ? 'ajouté' : y === undefined ? 'retiré' : 'modifié'}`];
  const qui = `Les enregistrements de ${guillemets(libelle)}`;
  if (y === undefined) {
    emettre({ nature: 'suppression', chemin, technique: tech,
      resume: `${qui} ne sont plus cloisonnés par structure : chaque rôle les voit selon ses seuls droits et filtres.` });
    return;
  }
  const suivant = texteChemin(lire, module, nom, y);
  const details = [String(y).includes('.')
    ? 'Par un chemin, la structure suit la personne réaffectée : l\'ancien responsable perd la vue des anciens enregistrements, le nouveau voit le passé.'
    : 'Par une relation directe, la structure est figée ; à la création, elle prend par défaut la structure de l\'utilisateur.'];
  if (x === undefined) {
    details.push('Chaque rôle qui lit, écrit ou est désigné sur cette entité doit déclarer sa portée ; seuls les rôles de portée « toutes les structures » voient les enregistrements sans structure.');
    emettre({ nature: 'ajout', chemin, technique: tech, details, resume: `${qui} sont désormais cloisonnés par structure, suivant ${suivant}.` });
  } else {
    emettre({ nature: 'modification', chemin, technique: tech, details,
      resume: `${qui} sont désormais cloisonnés suivant ${suivant} (au lieu de ${texteChemin(lire, module, nom, x)}).` });
  }
}

/** Phrases de la condition de rattachement (for) et de la portée (scope) d'un rôle modifié. */
function phrasesRoleCloisonne(lire, nom, libelle, a, b, emettre) {
  const role = `Le rôle ${guillemets(libelle)}`;
  if (!egal(a.for, b.for)) {
    const chemin = pointeur('roles', nom, 'for');
    const tech = technique(a.for, b.for, 'roles', nom, 'for');
    if (b.for === undefined) {
      emettre({ nature: 'suppression', chemin, technique: tech, resume: `${role} n'est plus réservé à une structure : il vaut pour toute personne qui le porte.` });
    } else {
      emettre({ nature: a.for === undefined ? 'ajout' : 'modification', chemin, technique: tech,
        resume: `${role} est désormais réservé aux personnes rattachées à ${texteCondition(b.for)}${a.for === undefined ? '' : ` (au lieu de ${texteCondition(a.for)})`} : pour les autres, il n'existe pas.`,
        details: ['La clé de la structure est une donnée de l\'application : aucun renommage ne la suit ; le validateur la cherche dans le jeu d\'essai, et l\'application avertit au démarrage si elle est absente de la base.'] });
    }
  }
  if (!egal(a.scope, b.scope)) {
    const chemin = pointeur('roles', nom, 'scope');
    const tech = technique(a.scope, b.scope, 'roles', nom, 'scope');
    if (b.scope === undefined) {
      emettre({ nature: 'suppression', chemin, technique: tech, resume: `${role} n'a plus de portée : il ne voit plus aucun enregistrement cloisonné.` });
    } else {
      const niveau = explicationNiveau(b.scope, lire);
      emettre({ nature: a.scope === undefined ? 'ajout' : 'modification', chemin, technique: tech,
        resume: `${role} voit désormais les enregistrements cloisonnés de ${textePortee(b.scope, lire)}${a.scope === undefined ? '' : ` (au lieu de ${textePortee(a.scope, lire)})`}.`,
        ...(niveau ? { details: [niveau] } : {}) });
    }
  }
}

/** Comparateurs par sorte de fichier. */
// ---------------------------------------------------------------- entité : comportements et contraintes (docs/conception-edition-directe.md, section 8)

const COMPORTEMENTS = {
  audit: ['auteur et date des modifications', true], softDelete: ['suppression logique', true],
  optimisticLock: ['verrou optimiste', true], history: ['trace des modifications', false],
};

/** Comportements d'une entité changés, un par un : « suppression logique : oui (par défaut) → non ». */
function phrasesComportements(avant = {}, apres = {}) {
  const v = (x, defaut) => (x === undefined ? `${defaut ? 'oui' : 'non'} (par défaut)` : x ? 'oui' : 'non');
  return [...new Set([...Object.keys(avant ?? {}), ...Object.keys(apres ?? {})])].filter((c) => !egal(avant?.[c], apres?.[c])).map((c) => {
    const [nom, defaut] = COMPORTEMENTS[c] ?? [`comportement ${guillemets(c)}`, false];
    return `${nom} : ${v(avant?.[c], defaut)} → ${v(apres?.[c], defaut)}`;
  });
}

const PROPRIETES_CONTRAINTE = {
  rule: ['sorte de contrainte', 'f'], field: ['attribut', 'm'], than: ['attribut de comparaison', 'm'], value: ['valeur de comparaison', 'f'],
  min: ['minimum', 'm'], max: ['maximum', 'm'], when: ['condition', 'f'], fields: ['attributs', 'mp'], expr: ['expression', 'f'],
  message: ['message', 'm'], description: ['description', 'f'],
};

/** Contrainte en clair : « « Fin » après « Début » », « « Commentaire » obligatoire si « Statut » est « Rejetée » ». */
export function decrireContrainte(L, module, entite, c) {
  const m = (n) => guillemets(L.membre(module, entite, n));
  const val = (x) => (typeof x === 'boolean' ? (x ? 'oui' : 'non') : valeurSimple(x) ?? 'une valeur calculée');
  const borne = c.than !== undefined ? m(c.than) : val(c.value);
  const condition = (w) => {
    const op = typeNoeud(w);
    if (op !== '==' && op !== '!=') return null;
    const [g, d] = Array.isArray(w[op]) ? w[op] : [];
    if (typeof g?.var !== 'string' || (d !== null && typeof d === 'object')) return null;
    const lu = typeof d === 'string' ? guillemets(L.valeur(module, entite, g.var, d)) : val(d);
    return `${m(g.var)} ${op === '==' ? 'est' : 'n\'est pas'} ${lu}`;
  };
  switch (c?.rule) {
    case 'after': return `${m(c.field)} après ${borne}`;
    case 'before': return `${m(c.field)} avant ${borne}`;
    case 'greaterThan': return `${m(c.field)} supérieur à ${borne}`;
    case 'lessThan': return `${m(c.field)} inférieur à ${borne}`;
    case 'between': return `${m(c.field)} entre ${val(c.min)} et ${val(c.max)}`;
    case 'requiredIf': {
      const si = condition(c.when);
      return `${m(c.field)} obligatoire ${si ? `si ${si}` : 'sous condition'}`;
    }
    case 'unique': return `combinaison unique de ${enumerer((c.fields ?? []).map((n) => L.membre(module, entite, n)))}`;
    case 'expr': return c.description ? guillemets(c.description) : c.message ? `en expression (${guillemets(c.message)})` : 'en expression';
    default: return guillemets(c?.message ?? String(c?.rule));
  }
}

/** Contraintes d'une entité ajoutées, retirées ou modifiées (listes alignées) : une phrase chacune. */
function phrasesContraintes(L, module, entite, avant = [], apres = []) {
  const [a, b] = [Array.isArray(avant) ? avant : [], Array.isArray(apres) ? apres : []];
  if (egal(a, b)) return [];
  const ops = aligner(a, b).filter((o) => o.op !== 'egal');
  const phrases = ops.map((o) => {
    if (o.op === 'ajout') return `contrainte ${decrireContrainte(L, module, entite, b[o.j])} ajoutée`;
    if (o.op === 'suppression') return `contrainte ${decrireContrainte(L, module, entite, a[o.i])} retirée`;
    const lisible = (k, v) => (['field', 'than'].includes(k) ? L.membre(module, entite, v) : k === 'fields' && Array.isArray(v) ? v.map((x) => L.membre(module, entite, x)) : v);
    return `contrainte ${decrireContrainte(L, module, entite, a[o.i])} modifiée (${phrasesProprietes(PROPRIETES_CONTRAINTE, a[o.i], b[o.j], { lisible }).join(', ')})`;
  });
  // Mêmes contraintes dans un autre ordre.
  if (!phrases.length) phrases.push('ordre des contraintes modifié');
  return phrases;
}

const SORTES_CITEES = {
  entities: ["l'entité", (L, m, n) => L.entite(m, n)], enums: ["l'énumération", (L, m, n) => n], rules: ['la règle', (L, m, n) => L.regle(m, n)],
  roles: ['le rôle', (L, m, n) => L.role(m, n)], screens: ["l'écran", (L, m, n) => n], events: ["l'événement", (L, m, n) => L.evenement(m, n)],
  features: ['la fonctionnalité', (L, m, n) => L.fonctionnalite(m, n)], subscriptions: ["l'abonnement", (L, m, n) => n],
  api: ["le point d'entrée", (L, m, n) => n], actions: ["l'action", (L, m, n) => L.action(m, n)], settings: ['le paramètre applicatif', (L, m, n) => L.parametre(m, n)],
};

/** Élément cité par une exigence (« module:entities.Nom ») en clair : « l'entité « Réservation » (reservations) ». */
function elementEnClair(L, ref) {
  const [, m, sorte, n] = /^([^:]+):([a-z]+)\.(.+)$/.exec(String(ref)) ?? [];
  const cycle = sorte === 'features' && /^([^.]+)\.[^.]+(?:\.(transitions|approvals)\.(.+))?$/.exec(n);
  if (cycle) return cycle[2] ? `${cycle[2] === 'approvals' ? 'le circuit' : 'la transition'} ${guillemets(cycle[3])} du cycle de vie de ${guillemets(L.fonctionnalite(m, cycle[1]) ?? cycle[1])} (${m})` : `le cycle de vie de ${guillemets(L.fonctionnalite(m, cycle[1]) ?? cycle[1])} (${m})`;
  const def = SORTES_CITEES[sorte];
  if (!def) return guillemets(ref);
  return `${def[0]} ${guillemets(def[1](L, m, n) ?? n)} (${m})`;
}

/** Libellé d'un document du module, lu dans l'espace (son nom à défaut). */
function libelleDocument(espace, module, nom) {
  return espace?.fichiers.get(`modules/${module}/documents.json`)?.documents?.[nom]?.label ?? nom;
}

const COMPARATEURS = {
  // Besoin et traçabilité : exigences et hypothèses, comparées par identifiant.
  requirements(L, module, fichier, avant, apres, sortie) {
    const bloc = 'besoin';
    const court = (t) => guillemets(t && t.length > 90 ? `${t.slice(0, 88)}…` : t);
    if (!egal(avant.statement, apres.statement)) sortie({ bloc, fichier, nature: avant.statement === undefined ? 'ajout' : apres.statement === undefined ? 'suppression' : 'modification', chemin: '/statement', resume: `Texte du besoin ${avant.statement === undefined ? 'ajouté' : apres.statement === undefined ? 'retiré' : 'modifié'}.` });
    // Ordre des exigences, lu sur celles qui restent.
    const ids = (a, b) => (a.requirements ?? []).map((x) => x.id).filter((id) => (b.requirements ?? []).some((x) => x.id === id));
    if (!egal(ids(avant, apres), ids(apres, avant))) sortie({ bloc, fichier, nature: 'modification', chemin: '/requirements', resume: 'Ordre des exigences modifié.' });
    const ex = (liste) => Object.fromEntries((liste ?? []).map((x) => [x.id, x]));
    parCle(ex(avant.requirements), ex(apres.requirements), {
      ajout: (id, e) => sortie({ bloc, fichier, nature: 'ajout', chemin: `/requirements/${indiceDe(apres.requirements, id)}`, resume: `Ajout de l'exigence ${id} : ${court(e.text)}.` }),
      suppression: (id, e) => sortie({ bloc, fichier, nature: 'suppression', chemin: `/requirements/${indiceDe(avant.requirements, id)}`, resume: `Suppression de l'exigence ${id} : ${court(e.text)}.` }),
      modification: (id, a, b) => {
        const quoi = [];
        if (!egal(a.text, b.text)) quoi.push('texte');
        if (!egal(a.realizedBy, b.realizedBy)) {
          // Liens nommés (opérations lierExigence, delierExigence) ; les scénarios restent anonymes plus bas
          // (un scénario tenu à l'écart ne doit pas se lire dans un résumé montré à l'assistant).
          const [ra, rb] = [a.realizedBy ?? [], b.realizedBy ?? []];
          const plus = rb.filter((r) => !ra.includes(r));
          const moins = ra.filter((r) => !rb.includes(r));
          const et = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} et ${xs.at(-1)}`);
          quoi.push(...[plus.length && `réalisée désormais par ${et(plus.map((r) => elementEnClair(L, r)))}`,
            moins.length && `plus réalisée par ${et(moins.map((r) => elementEnClair(L, r)))}`].filter(Boolean));
          if (!plus.length && !moins.length) quoi.push('ordre des éléments qui la réalisent');
        }
        if (!egal(a.verifiedBy, b.verifiedBy)) quoi.push('scénarios qui la vérifient');
        if (!egal(a.note, b.note)) quoi.push('note');
        sortie({ bloc, fichier, nature: 'modification', chemin: `/requirements/${indiceDe(apres.requirements, id)}`, resume: `Exigence ${id} modifiée (${quoi.join(' ; ')}).`, technique: technique(a, b, 'requirements', id) });
      },
    });
    parCle(ex(avant.assumptions), ex(apres.assumptions), {
      ajout: (id, h) => sortie({ bloc, fichier, nature: 'ajout', chemin: `/assumptions/${indiceDe(apres.assumptions, id)}`, resume: `Ajout de l'hypothèse ${id}, ${{ confirmed: 'confirmée', rejected: 'rejetée' }[h.status] ?? 'à confirmer'} : ${court(h.text)}.` }),
      suppression: (id, h) => sortie({ bloc, fichier, nature: 'suppression', chemin: `/assumptions/${indiceDe(avant.assumptions, id)}`, resume: `Hypothèse ${id} retirée du besoin : ${court(h.text)}.` }),
      modification: (id, a, b) => {
        const chemin = `/assumptions/${indiceDe(apres.assumptions, id)}`;
        if (a.status !== b.status && egal({ ...a, status: null, rejectionReason: null }, { ...b, status: null, rejectionReason: null })) {
          const quoi = { confirmed: 'confirmée', rejected: `rejetée${b.rejectionReason ? ` (motif : ${court(b.rejectionReason)})` : ''}` }[b.status] ?? 'de nouveau à confirmer';
          sortie({ bloc, fichier, nature: 'modification', chemin, resume: `Hypothèse ${id} ${quoi} : ${court(b.text)}.`, technique: [`${chemin}/status : ${a.status} → ${b.status}`] });
        } else sortie({ bloc, fichier, nature: 'modification', chemin, resume: `Hypothèse ${id} modifiée : ${court(b.text)}.`, technique: technique(a, b, 'assumptions', id) });
      },
    });
  },
  domain(L, module, fichier, avant, apres, sortie, ctx = {}) {
    const bloc = 'domaine';
    const emettre = (c) => sortie({ bloc, fichier, ...c });
    // Chemins de cloisonnement : libellés lus aussi dans le catalogue (le chemin traverse souvent rh-socle:Agent).
    const lireCat = lecteurAvecCatalogue(ctx.espace);
    parCle(avant.entities, apres.entities, {
      ajout: (nom, e) => emettre({ nature: 'ajout', chemin: pointeur('entities', nom),
        resume: `Ajout de l'entité ${guillemets(e.label?.singular ?? nom)}${e.referenceList ? ', liste de référence' : ''}, ${pluriel(Object.keys(e.attributes ?? {}).length, 'attribut')}${typeof e.behaviors?.dataScope === 'string' ? `, cloisonnée par structure suivant ${texteChemin(lireCat, module, nom, e.behaviors.dataScope)}` : ''}.` }),
      suppression: (nom, e) => emettre({ nature: 'suppression', chemin: pointeur('entities', nom), resume: `Suppression de l'entité ${guillemets(e.label?.singular ?? nom)}.` }),
      modification: (nom, a, b) => {
        const libelle = b.label?.singular ?? nom;
        parCle(a.attributes, b.attributes, {
          ajout: (n, def) => emettre({ nature: 'ajout', chemin: pointeur('entities', nom, 'attributes', n),
            resume: `Ajout de l'attribut ${guillemets(def.label ?? n)} à ${guillemets(libelle)} : ${[L.typeDe(module, def, TYPES), ...options(def)].join(', ')}.` }),
          suppression: (n, def) => emettre({ nature: 'suppression', chemin: pointeur('entities', nom, 'attributes', n),
            resume: `Suppression de l'attribut ${guillemets(def.label ?? n)} de ${guillemets(libelle)}.` }),
          modification: (n, x, y) => emettre({ nature: 'modification', chemin: pointeur('entities', nom, 'attributes', n),
            resume: `Modification de l'attribut ${guillemets(y.label ?? n)} de ${guillemets(libelle)} : ${differencesAttribut(L, module, x, y).join(' ; ')}.`,
            technique: technique(x, y, 'entities', nom, 'attributes', n) }),
        });
        parCle(a.relations, b.relations, {
          ajout: (n, r) => emettre({ nature: 'ajout', chemin: pointeur('entities', nom, 'relations', n),
            resume: `Ajout de la relation ${guillemets(r.label ?? n)} de ${guillemets(libelle)} vers ${guillemets(L.entite(module, r.target))} (${CARDINALITES[r.kind] ?? r.kind}${r.composition ? ', composition' : ''}${r.maxItems ? `, ${pluriel(r.maxItems, 'ligne')} au plus` : ''}${r.required ? ', obligatoire' : ''}).` }),
          suppression: (n, r) => emettre({ nature: 'suppression', chemin: pointeur('entities', nom, 'relations', n),
            resume: `Suppression de la relation ${guillemets(r.label ?? n)} de ${guillemets(libelle)}.` }),
          modification: (n, x, y) => {
            const phrases = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((c) => !egal(x[c], y[c])).map((c) => {
              if (BOOLEENS[c]) return y[c] ? BOOLEENS[c][0] : BOOLEENS[c][1];
              if (c === 'historyValues') return phraseAuJournal(x[c], y[c]);
              return phrasePropriete(PROPRIETES_RELATION, c, x[c], y[c], (k, v) => (k === 'kind' ? CARDINALITES[v] ?? v : k === 'target' ? L.entite(module, v) : v));
            });
            emettre({ nature: 'modification', chemin: pointeur('entities', nom, 'relations', n),
              resume: `Modification de la relation ${guillemets(y.label ?? n)} de ${guillemets(libelle)} : ${phrases.join(' ; ')}.`,
              technique: technique(x, y, 'entities', nom, 'relations', n) });
          },
        });
        phrasesCloisonnement(lireCat, module, nom, libelle, a, b, emettre);
        const proprietes = phrasesProprietes(PROPRIETES_ENTITE, sansCloisonnement(a), sansCloisonnement(b), { ignorer: ['attributes', 'relations', 'label', 'behaviors', 'constraints'] });
        // Comportements un par un, et contraintes une par une (opérations modifierEntite, ajouterContrainte…).
        proprietes.push(...phrasesComportements(sansCloisonnement(a).behaviors, sansCloisonnement(b).behaviors));
        proprietes.push(...phrasesContraintes(L, module, nom, a.constraints, b.constraints));
        if (!egal(a.label, b.label)) {
          const [sa, sb, pa, pb] = [a.label?.singular, b.label?.singular, a.label?.plural, b.label?.plural];
          if (sa !== sb) proprietes.unshift(phrasePropriete(COMMUNES, 'label', sa, sb));
          if (pa !== pb) proprietes.splice(sa !== sb ? 1 : 0, 0, phrasePropriete({ plural: ['libellé au pluriel', 'm'] }, 'plural', pa, pb));
        }
        if (proprietes.length) {
          emettre({ nature: 'modification', chemin: pointeur('entities', nom), resume: `Modification de l'entité ${guillemets(libelle)} : ${proprietes.join(' ; ')}.`,
            technique: technique({ ...sansCloisonnement(a), attributes: undefined, relations: undefined }, { ...sansCloisonnement(b), attributes: undefined, relations: undefined }, 'entities', nom) });
        }
      },
    });
    const libelleListe = (nom, d) => (Array.isArray(d) ? nom : d?.label ?? nom);
    parCle(avant.enums, apres.enums, {
      ajout: (nom, d) => emettre({ nature: 'ajout', chemin: pointeur('enums', nom), resume: `Ajout de la liste ${guillemets(libelleListe(nom, d))}.` }),
      suppression: (nom, d) => emettre({ nature: 'suppression', chemin: pointeur('enums', nom), resume: `Suppression de la liste ${guillemets(libelleListe(nom, d))}.` }),
      modification: (nom, a, b) => {
        // Forme courte : chaque code est son propre libellé (une forme courte réécrite en longue ne change que ce qui change).
        const valeurs = (d) => (Array.isArray(d) ? d.map((code) => ({ code, label: code })) : d?.values ?? []);
        const [va, vb] = [valeurs(a), valeurs(b)];
        const libelleValeur = (v) => guillemets(v.label ?? v.code);
        const phrases = [];
        if (!Array.isArray(a) && !Array.isArray(b)) phrases.push(...phrasesProprietes(COMMUNES, a, b, { ignorer: ['values'] }));
        for (const v of vb) {
          const x = va.find((w) => w.code === v.code);
          if (!x) phrases.push(`valeur ${libelleValeur(v)} ajoutée`);
          else if (!egal(x, v)) {
            const p = phrasesProprietes(COMMUNES, x, v, { ignorer: ['code'] });
            phrases.push(`valeur ${libelleValeur(x)} modifiée${p.length ? ` (${p.join(', ')})` : ''}`);
          }
        }
        for (const v of va) if (!vb.some((w) => w.code === v.code)) phrases.push(`valeur ${libelleValeur(v)} retirée`);
        const codes = (l) => l.map((v) => v.code);
        const memes = codes(va).length === codes(vb).length && codes(va).every((c) => codes(vb).includes(c));
        if (memes && !egal(codes(va), codes(vb))) phrases.push('ordre des valeurs modifié');
        emettre({ nature: 'modification', chemin: pointeur('enums', nom), resume: `Modification de la liste ${guillemets(libelleListe(nom, b))}${deuxPoints(phrases)}.`, technique: technique(a, b, 'enums', nom) });
      },
    });
  },

  roles(L, module, fichier, avant, apres, sortie, ctx = {}) {
    const bloc = 'roles';
    const emettre = (c) => sortie({ bloc, fichier, ...c });
    const lireCat = lecteurAvecCatalogue(ctx.espace);
    parCle(avant.roles, apres.roles, {
      ajout: (nom, r) => {
        const parametres = Object.keys(r.settings ?? {}).length;
        let enPlus = parametres ? `, peut modifier ${pluriel(parametres, 'paramètre applicatif', 'paramètres applicatifs')}` : '';
        // Cloisonnement : condition de rattachement et portée (docs/conception-cloisonnement.md, section 9).
        if (r.for !== undefined) enPlus += `, réservé aux personnes rattachées à ${texteCondition(r.for)}`;
        if (r.scope !== undefined) enPlus += `, voit les enregistrements cloisonnés de ${textePortee(r.scope, lireCat)}`;
        emettre({ nature: 'ajout', chemin: pointeur('roles', nom), resume: `Ajout du rôle ${guillemets(r.label ?? nom)}, accès à ${pluriel((r.features ?? []).length, 'fonctionnalité')}${enPlus}.` });
      },
      suppression: (nom, r) => emettre({ nature: 'suppression', chemin: pointeur('roles', nom), resume: `Suppression du rôle ${guillemets(r.label ?? nom)}.` }),
      modification: (nom, a, b) => {
        const libelle = b.label ?? nom;
        for (const f of (b.features ?? []).filter((x) => !(a.features ?? []).includes(x))) {
          emettre({ nature: 'ajout', chemin: pointeur('roles', nom, 'features', b.features.indexOf(f)), resume: `Le rôle ${guillemets(libelle)} a désormais accès à ${guillemets(L.fonctionnalite(module, f))}.` });
        }
        for (const f of (a.features ?? []).filter((x) => !(b.features ?? []).includes(x))) {
          emettre({ nature: 'suppression', chemin: pointeur('roles', nom, 'features', a.features.indexOf(f)), resume: `Le rôle ${guillemets(libelle)} n'a plus accès à ${guillemets(L.fonctionnalite(module, f))}.` });
        }
        const detail = (d) => (typeof d === 'string' ? { access: d } : d ?? {});
        parCle(a.entities, b.entities, {
          ajout: (e, d) => emettre({ nature: 'ajout', chemin: pointeur('roles', nom, 'entities', e), resume: `Droits du rôle ${guillemets(libelle)} sur ${guillemets(L.entite(module, e))} : ${decrireDroits(L, module, e, detail(d))}.` }),
          suppression: (e) => emettre({ nature: 'suppression', chemin: pointeur('roles', nom, 'entities', e), resume: `Le rôle ${guillemets(libelle)} n'a plus de droits sur ${guillemets(L.entite(module, e))}.` }),
          modification: (e, x, y) => {
            const [dx, dy] = [detail(x), detail(y)];
            const resume = dx.access !== dy.access
              ? `Droits du rôle ${guillemets(libelle)} sur ${guillemets(L.entite(module, e))} : ${decrireDroits(L, module, e, dx)} → ${decrireDroits(L, module, e, dy)}.`
              : `Droits du rôle ${guillemets(libelle)} sur ${guillemets(L.entite(module, e))}${deuxPoints(phrasesProprietes(PROPRIETES_DROITS, dx, dy, { ignorer: ['access'], lisible: (k, v) => (k === 'filter' && v && typeof v === 'object' ? filtreLisible(L, module, v) : v) }))}.`;
            emettre({ nature: 'modification', chemin: pointeur('roles', nom, 'entities', e), resume, technique: technique(x, y, 'roles', nom, 'entities', e) });
          },
        });
        // Droit de modifier un paramètre applicatif (rubrique settings, seul write existe).
        parCle(a.settings, b.settings, {
          ajout: (n) => emettre({ nature: 'ajout', chemin: pointeur('roles', nom, 'settings', n), resume: `Le rôle ${guillemets(libelle)} peut désormais modifier le paramètre ${guillemets(L.parametre(module, n))}.` }),
          suppression: (n) => emettre({ nature: 'suppression', chemin: pointeur('roles', nom, 'settings', n), resume: `Le rôle ${guillemets(libelle)} ne peut plus modifier le paramètre ${guillemets(L.parametre(module, n))}.` }),
          modification: (n, x, y) => emettre({ nature: 'modification', chemin: pointeur('roles', nom, 'settings', n),
            resume: `Droit du rôle ${guillemets(libelle)} sur le paramètre ${guillemets(L.parametre(module, n))} : ${valeurSimple(x)} → ${valeurSimple(y)}.` }),
        });
        phrasesRoleCloisonne(lireCat, nom, libelle, a, b, emettre);
        // Documents obtenus à la demande (rubrique documents, docs/conception-documents.md, décision 7).
        for (const d of (b.documents ?? []).filter((x) => !(a.documents ?? []).includes(x))) {
          emettre({ nature: 'ajout', chemin: pointeur('roles', nom, 'documents', b.documents.indexOf(d)), resume: `Le rôle ${guillemets(libelle)} obtient désormais le document ${guillemets(libelleDocument(ctx.espace, module, d))} à la demande.` });
        }
        for (const d of (a.documents ?? []).filter((x) => !(b.documents ?? []).includes(x))) {
          emettre({ nature: 'suppression', chemin: pointeur('roles', nom, 'documents', a.documents.indexOf(d)), resume: `Le rôle ${guillemets(libelle)} n'obtient plus le document ${guillemets(libelleDocument(ctx.espace, module, d))} à la demande.` });
        }
        // Reprises que le rôle lance (rubrique imports, docs/conception-reprise.md, décision 8).
        const libelleReprise = (n) => lecteurAvecCatalogue(ctx.espace)(`modules/${module}/imports.json`)?.imports?.[n]?.label ?? n;
        for (const d of (b.imports ?? []).filter((x) => !(a.imports ?? []).includes(x))) {
          emettre({ nature: 'ajout', chemin: pointeur('roles', nom, 'imports', b.imports.indexOf(d)), resume: `Le rôle ${guillemets(libelle)} peut désormais lancer la reprise ${guillemets(libelleReprise(d))}.` });
        }
        for (const d of (a.imports ?? []).filter((x) => !(b.imports ?? []).includes(x))) {
          emettre({ nature: 'suppression', chemin: pointeur('roles', nom, 'imports', a.imports.indexOf(d)), resume: `Le rôle ${guillemets(libelle)} ne peut plus lancer la reprise ${guillemets(libelleReprise(d))}.` });
        }
        // Remplacements d'approbateurs que le rôle gère (rubrique replacements, docs/conception-remplacements.md, D5).
        if (Boolean(a.replacements) !== Boolean(b.replacements)) {
          emettre({ nature: b.replacements ? 'ajout' : 'suppression', chemin: pointeur('roles', nom, 'replacements'),
            resume: `Le rôle ${guillemets(libelle)} ${b.replacements ? 'peut désormais nommer un remplaçant à la place d\'une personne absente' : 'ne peut plus nommer de remplaçant à la place d\'une personne absente'}.` });
        }
        const proprietes = phrasesProprietes(COMMUNES, a, b, { ignorer: ['features', 'entities', 'settings', 'for', 'scope', 'documents', 'imports', 'replacements'] });
        if (proprietes.length) {
          const sans = (r) => ({ ...r, features: undefined, entities: undefined, settings: undefined, for: undefined, scope: undefined, documents: undefined, imports: undefined, replacements: undefined });
          emettre({ nature: 'modification', chemin: pointeur('roles', nom), resume: `Modification du rôle ${guillemets(libelle)} : ${proprietes.join(' ; ')}.`,
            technique: technique(sans(a), sans(b), 'roles', nom) });
        }
      },
    });
  },

  // Documents d'un enregistrement (documents.json ; docs/conception-documents.md, section 6) : par document, sa
  // définition, puis chaque champ du gabarit (lié à une source, délié, laissé vide).
  documents(L, module, fichier, avant, apres, sortie, ctx = {}) {
    const bloc = 'documents';
    const emettre = (c) => sortie({ bloc, fichier, ...c });
    // Mêmes phrases que la fiche du document (src/phrases-documents.js) : libellés de l'étape et de son circuit, de
    // la transition, du chemin de valeur ; lus dans l'espace d'après (celui d'avant pour une source qui n'y est plus).
    const phrases = (nom, def) => {
      const apresCtx = ctx.espace ? contexteDesSources(ctx.espace, module, def, nom) : null;
      return (x) => (apresCtx ? phraseAvecArticle(x, apresCtx) : phraseAvecArticle(x, { lc: () => undefined, module, entite: null, etapes: new Map(), transitions: new Map() }));
    };
    parCle(avant.documents, apres.documents, {
      ajout: (nom, d) => emettre({ nature: 'ajout', chemin: pointeur('documents', nom),
        resume: `Ajout du document ${guillemets(d.label ?? nom)} sur ${guillemets(L.entite(module, d.entity))}, gabarit ${guillemets(d.template)}${d.specimens ? `, signatures tirées du registre ${guillemets(d.specimens)}` : ''}${Object.keys(d.fields ?? {}).length ? `, ${pluriel(Object.keys(d.fields).length, 'champ lié', 'champs liés')}` : ''}${Object.entries(d.rows ?? {}).map(([, r]) => `, ${pluriel(r.count, 'rangée de lignes', 'rangées de lignes')}`).join('')}${(d.blank ?? []).length ? `, ${pluriel(d.blank.length, 'champ laissé vide', 'champs laissés vides')}` : ''}.` }),
      suppression: (nom, d) => emettre({ nature: 'suppression', chemin: pointeur('documents', nom), resume: `Suppression du document ${guillemets(d.label ?? nom)}.` }),
      modification: (nom, a, b) => {
        const D = guillemets(b.label ?? nom);
        if (!egal(a.label, b.label)) emettre({ nature: 'modification', chemin: pointeur('documents', nom, 'label'), resume: `Le document ${guillemets(a.label ?? nom)} s'appelle désormais ${D}.` });
        if (!egal(a.description, b.description)) emettre({ nature: 'modification', chemin: pointeur('documents', nom, 'description'), resume: `Document ${D} : description ${b.description === undefined ? 'retirée' : a.description === undefined ? 'ajoutée' : 'modifiée'}.` });
        if (!egal(a.template, b.template)) emettre({ nature: 'modification', chemin: pointeur('documents', nom, 'template'), resume: `Document ${D} : gabarit ${guillemets(a.template)} → ${guillemets(b.template)}.` });
        if (!egal(a.specimens, b.specimens)) {
          emettre({ nature: 'modification', chemin: pointeur('documents', nom, 'specimens'),
            resume: b.specimens === undefined ? `Document ${D} : plus de registre des spécimens de signature.` : `Document ${D} : signatures tirées du registre ${guillemets(b.specimens)}${a.specimens ? ` (au lieu de ${guillemets(a.specimens)})` : ''}.` });
        }
        if (!egal(a.entity, b.entity)) emettre({ nature: 'modification', chemin: pointeur('documents', nom, 'entity'), resume: `Document ${D} : entité ${guillemets(L.entite(module, a.entity))} → ${guillemets(L.entite(module, b.entity))}.` });
        const phraseSource = phrases(nom, b);
        parCle(a.fields, b.fields, {
          ajout: (champ, x) => emettre({ nature: 'ajout', chemin: pointeur('documents', nom, 'fields', champ), resume: `Document ${D} : le champ ${guillemets(champ)} montre ${phraseSource(x)}.` }),
          suppression: (champ) => {
            if ((b.blank ?? []).includes(champ)) return; // dit par « laissé vide » ci-dessous
            emettre({ nature: 'suppression', chemin: pointeur('documents', nom, 'fields', champ), resume: `Document ${D} : le champ ${guillemets(champ)} n'est plus lié.` });
          },
          modification: (champ, x, y) => emettre({ nature: 'modification', chemin: pointeur('documents', nom, 'fields', champ), resume: `Document ${D} : le champ ${guillemets(champ)} montre désormais ${phraseSource(y)} (au lieu de ${phraseSource(x)}).` }),
        });
        const ctxLignes = ctx.espace ? contexteDesSources(ctx.espace, module, b, nom) : null;
        const lignes = (r) => (ctxLignes ? phraseDesRangees(r, ctxLignes) : `les lignes de ${guillemets(r.relation)}`);
        parCle(a.rows, b.rows, {
          ajout: (prefixe, r) => emettre({ nature: 'ajout', chemin: pointeur('documents', nom, 'rows', prefixe), resume: `Document ${D} : les champs ${guillemets(`${prefixe}.…`)} montrent ${lignes(r)}.` }),
          suppression: (prefixe) => emettre({ nature: 'suppression', chemin: pointeur('documents', nom, 'rows', prefixe), resume: `Document ${D} : les champs ${guillemets(`${prefixe}.…`)} ne montrent plus de lignes.` }),
          modification: (prefixe, x, y) => emettre({ nature: 'modification', chemin: pointeur('documents', nom, 'rows', prefixe), resume: `Document ${D} : les champs ${guillemets(`${prefixe}.…`)} montrent désormais ${lignes(y)} (au lieu de ${lignes(x)}).` }),
        });
        for (const champ of (b.blank ?? []).filter((x) => !(a.blank ?? []).includes(x))) {
          emettre({ nature: 'modification', chemin: pointeur('documents', nom, 'blank', b.blank.indexOf(champ)), resume: `Document ${D} : le champ ${guillemets(champ)} est laissé vide.` });
        }
        for (const champ of (a.blank ?? []).filter((x) => !(b.blank ?? []).includes(x))) {
          if (Object.hasOwn(b.fields ?? {}, champ)) continue; // dit par « montre » ci-dessus
          emettre({ nature: 'modification', chemin: pointeur('documents', nom, 'blank'), resume: `Document ${D} : le champ ${guillemets(champ)} n'est plus déclaré vide.` });
        }
      },
    });
  },

  // Reprises de données (imports.json ; docs/conception-reprise.md, section 13) : mêmes phrases que la fiche du studio et
  // le bon (src/phrases-reprises.js), par reprise puis par colonne, valeur fixe, état admis, exemption et option.
  imports(L, module, fichier, avant, apres, sortie, ctx = {}) {
    const bloc = 'reprises';
    const emettre = (c) => sortie({ bloc, fichier, ...c });
    const lire = lecteurAvecCatalogue(ctx.espace);
    parCle(avant.imports, apres.imports, {
      ajout: (nom, r) => emettre({ nature: 'ajout', chemin: pointeur('imports', nom), resume: `Ajout de la reprise ${guillemets(r.label ?? nom)}, qui ${phraseDeLaReprise(lexiqueDesSources(lire, module, r.entity), r)}.` }),
      suppression: (nom, r) => emettre({ nature: 'suppression', chemin: pointeur('imports', nom), resume: `Suppression de la reprise ${guillemets(r.label ?? nom)}.` }),
      modification: (nom, a, b) => {
        const lx = lexiqueDesSources(lire, module, b.entity);
        const R = `Reprise ${guillemets(b.label ?? nom)}`;
        const p = (...c) => pointeur('imports', nom, ...c);
        if (!egal(a.label, b.label)) emettre({ nature: 'modification', chemin: p('label'), resume: `La reprise ${guillemets(a.label ?? nom)} s'appelle désormais ${guillemets(b.label ?? nom)}.` });
        if (!egal(a.description, b.description)) emettre({ nature: 'modification', chemin: p('description'), resume: `${R} : description ${b.description === undefined ? 'retirée' : a.description === undefined ? 'ajoutée' : 'modifiée'}.` });
        if (!egal(a.entity, b.entity)) emettre({ nature: 'modification', chemin: p('entity'), resume: `${R} : entité ${guillemets(a.entity)} → ${guillemets(b.entity)}.` });
        if (!egal(a.source, b.source)) emettre({ nature: 'modification', chemin: p('source'), resume: `${R} : ${phraseDeLaSource(a.source)} → ${phraseDeLaSource(b.source)}.` });
        if (!egal(a.match, b.match)) emettre({ nature: 'modification', chemin: p('match'), resume: `${R} : ${phraseDeLIdentite(lx, b.match)}` });
        if (!egal(a.onExisting, b.onExisting)) emettre({ nature: 'modification', chemin: p('onExisting'), resume: `${R} : ${phraseDeLExistant(b.onExisting)}` });
        if (!egal(a.unscoped, b.unscoped)) emettre({ nature: 'modification', chemin: p('unscoped'), resume: b.unscoped ? `${R} : une ligne sans structure est admise (réserve au bon).` : `${R} : une ligne sans structure est de nouveau refusée.` });
        if (!egal(a.correctClosed, b.correctClosed)) emettre({ nature: 'modification', chemin: p('correctClosed'), resume: b.correctClosed ? `${R} : correction historique exceptionnelle des enregistrements clos, motif : ${b.correctClosed.reason} (réserve au bon).` : `${R} : plus de correction historique des enregistrements clos.` });
        parCle(a.columns, b.columns, {
          ajout: (h, c) => emettre({ nature: 'ajout', chemin: p('columns', h), resume: `${R} : ${phraseDeColonne(lx, h, c)}` }),
          suppression: (h) => emettre({ nature: 'suppression', chemin: p('columns', h), resume: `${R} : la colonne ${guillemets(h)} n'est plus liée (elle sera ignorée).` }),
          modification: (h, x, y) => emettre({ nature: 'modification', chemin: p('columns', h), resume: `${R} : ${phraseDeColonne(lx, h, y)} (au lieu de : ${phraseDeColonne(lx, h, x).replace(/\.$/, '')})` }),
        });
        parCle(a.constants, b.constants, {
          ajout: (n, v) => emettre({ nature: 'ajout', chemin: p('constants', n), resume: `${R} : ${phraseDeValeurFixe(lx, n, v)}` }),
          suppression: (n) => emettre({ nature: 'suppression', chemin: p('constants', n), resume: `${R} : plus de valeur fixe pour ${guillemets(lx.membre(n)?.label ?? n)}.` }),
          modification: (n, x, y) => emettre({ nature: 'modification', chemin: p('constants', n), resume: `${R} : ${phraseDeValeurFixe(lx, n, y)}` }),
        });
        parCle(a.states, b.states, {
          ajout: (n, e) => emettre({ nature: 'ajout', chemin: p('states', n), resume: `${R} : ${phraseDesEtats(lx, n, e)}` }),
          suppression: (n) => emettre({ nature: 'suppression', chemin: p('states', n), resume: `${R} : aucun état admis pour ${guillemets(lx.membre(n)?.label ?? n)}.` }),
          modification: (n, x, y) => emettre({ nature: 'modification', chemin: p('states', n), resume: `${R} : ${phraseDesEtats(lx, n, y)}` }),
        });
        if (!egal(a.openCircuits, b.openCircuits)) emettre({ nature: 'modification', chemin: p('openCircuits'), resume: b.openCircuits ? `${R} : ${phraseDesCircuits(lx, b.openCircuits)}` : `${R} : les circuits d'approbation ne s'ouvrent plus à la reprise.` });
        if (!egal(a.exempt, b.exempt)) {
          const libelleRegle = (r) => r;
          const avantX = new Set(phrasesDesExemptions(lx, a.exempt, libelleRegle));
          const apresX = phrasesDesExemptions(lx, b.exempt, libelleRegle);
          for (const x of apresX.filter((y) => !avantX.has(y))) emettre({ nature: 'ajout', chemin: p('exempt'), resume: `${R} : ${x.replace(/\.$/, '')} (réserve au bon).` });
          for (const x of [...avantX].filter((y) => !apresX.includes(y))) emettre({ nature: 'suppression', chemin: p('exempt'), resume: `${R} : exemption levée : ${x}` });
        }
      },
    });
  },

  // Approbations des documents (signoffs.json, à la racine ; décision 9) : écrites par l'analyste, depuis le studio.
  signoffs(L, module, fichier, avant, apres, sortie, ctx = {}) {
    const bloc = 'documents';
    const emettre = (c) => sortie({ bloc, fichier, ...c });
    const D = (ref) => {
      const [m, n] = String(ref).split(':');
      return guillemets(n === undefined ? ref : libelleDocument(ctx.espace, m, n));
    };
    const sur = (x) => `sur le rendu de ${guillemets(x.record)} à la fin du scénario ${guillemets(x.scenario)}, pour ${guillemets(x.persona)}`;
    parCle(avant.documents, apres.documents, {
      ajout: (ref, x) => emettre({ nature: 'ajout', chemin: pointeur('documents', ref), resume: `Approbation du rendu du document ${D(ref)} par ${x.by}, ${sur(x)}.` }),
      suppression: (ref) => emettre({ nature: 'suppression', chemin: pointeur('documents', ref), resume: `Le rendu du document ${D(ref)} n'est plus approuvé.` }),
      modification: (ref, a, b) => emettre({ nature: 'modification', chemin: pointeur('documents', ref), resume: `Nouvelle approbation du rendu du document ${D(ref)} par ${b.by}, ${sur(b)}.` }),
    });
  },
  // Icônes du projet (icons.json, docs/icones.md).
  icons(L, module, fichier, avant, apres, sortie) {
    const emettre = (nature, nom, resume) => sortie({ bloc: 'projet', fichier, nature, chemin: pointeur('icons', nom), resume });
    parCle(objet(avant.icons), objet(apres.icons), {
      ajout: (nom, x) => emettre('ajout', nom, `Icône ${guillemets(x.label)} ajoutée au projet.`),
      suppression: (nom, x) => emettre('suppression', nom, `Icône ${guillemets(x.label)} retirée du projet.`),
      modification: (nom, a, b) => {
        const dessin = ({ label: _l, ownColors: _c, ...d }) => d;
        const phrases = [
          ...(a.label === b.label ? [] : [`s'appelle désormais ${guillemets(b.label)}`]),
          ...(Boolean(a.ownColors) === Boolean(b.ownColors) ? [] : [b.ownColors ? 'garde ses couleurs' : 'prend la couleur de l\'application']),
          ...(egal(dessin(a), dessin(b)) ? [] : ['a un nouveau dessin']),
        ];
        emettre('modification', nom, `L'icône ${guillemets(a.label)} ${phrases.join(', ')}.`);
      },
    });
  },
  // Modèles de cycle de vie du projet : ils ne changent aucune application, seulement ce que « Générer… » propose.
  modelesDeCycle(L, module, fichier, avant, apres, sortie) {
    const emettre = (c) => sortie({ bloc: 'autre', fichier, ...c });
    parCle(avant.templates, apres.templates, {
      ajout: (nom, m) => emettre({ nature: 'ajout', chemin: pointeur('templates', nom), resume: `Nouveau modèle de cycle de vie ${guillemets(m.label)} : ${m.states.map((e) => e.label).join(', ')}.` }),
      suppression: (nom, m) => emettre({ nature: 'suppression', chemin: pointeur('templates', nom), resume: `Modèle de cycle de vie ${guillemets(m.label)} supprimé. Les cycles déjà créés ne changent pas.` }),
      modification: (nom, a, b) => emettre({ nature: 'modification', chemin: pointeur('templates', nom), resume: `Modèle de cycle de vie ${guillemets(b.label)} modifié. Les cycles déjà créés ne changent pas.`, technique: technique(a, b, `templates/${nom}`) }),
    });
  },
  // Trace des renommages (renames.json) : comparer n'appelle ce comparateur que pour une ligne retirée ou réécrite (une
  // ligne ajoutée ne se dit pas, le renommage lui-même est déjà résumé) : à la mise à jour, les données de l'élément ne suivraient plus son nom.
  renames(L, module, fichier, avant, apres, sortie) {
    const a = avant.renames ?? [];
    const b = apres.renames ?? [];
    sortie({ nature: 'modification', bloc: 'autre', fichier, chemin: '/renames',
      resume: 'Trace des renommages réécrite : à la mise à jour d\'une application en service, des données pourraient ne plus suivre leur nouveau nom.', technique: technique(a, b, 'renames') });
  },
  // Paramètres applicatifs (settings.json ; docs/conception-parametres.md, section 10) : défaut livré, bornes, type.
  settings(L, module, fichier, avant, apres, sortie) {
    const bloc = 'parametres';
    const unite = (d) => (d?.unit ? ` ${d.unit}` : '');
    const valeur = (d, v) => {
      if (v === undefined || v === null) return '—';
      if (typeof v === 'boolean') return v ? 'oui' : 'non';
      if (d?.type === 'enum') return guillemets(L.codeEnumeration(module, d.enum, v));
      return `${v}${unite(d)}`;
    };
    const bornes = (d) => {
      if (d?.min !== undefined && d?.max !== undefined) return `de ${d.min} à ${d.max}${unite(d)}`;
      if (d?.min !== undefined) return `au moins ${d.min}${unite(d)}`;
      if (d?.max !== undefined) return `au plus ${d.max}${unite(d)}`;
      return null;
    };
    const typeDe = (d) => L.typeDe(module, d, { ...TYPES, enum: 'liste' });
    const nomDe = (nom, d) => guillemets(d?.label ?? nom);
    parCle(avant.settings, apres.settings, {
      ajout: (nom, d) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('settings', nom),
        resume: `Ajout du paramètre applicatif ${nomDe(nom, d)} (${[typeDe(d), `défaut ${valeur(d, d.default)}`, bornes(d)].filter(Boolean).join(', ')}).` }),
      suppression: (nom, d) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('settings', nom),
        resume: `Suppression du paramètre applicatif ${nomDe(nom, d)} (sa valeur en service est oubliée).` }),
      modification: (nom, a, b) => {
        const phrases = [];
        if (!egal(a.type, b.type) || !egal(a.enum, b.enum)) phrases.push(`type passé de ${guillemets(typeDe(a))} à ${guillemets(typeDe(b))}`);
        if (!egal(a.default, b.default)) phrases.push(`défaut passé de ${valeur(a, a.default)} à ${valeur(b, b.default)}`);
        for (const [cle, nomBorne] of [['min', 'minimum'], ['max', 'maximum']]) {
          if (egal(a[cle], b[cle])) continue;
          if (a[cle] === undefined) phrases.push(`${nomBorne} ajouté : ${b[cle]}${unite(b)}`);
          else if (b[cle] === undefined) phrases.push(`${nomBorne} retiré (il valait ${a[cle]}${unite(a)})`);
          else phrases.push(`${nomBorne} passé de ${a[cle]} à ${b[cle]}${unite(b)}`);
        }
        phrases.push(...phrasesProprietes({ ...COMMUNES, unit: ['unité', 'f'] }, a, b, { ignorer: ['type', 'enum', 'default', 'min', 'max'] }));
        // Décision 9 : une valeur en service devenue invalide revient au défaut à la mise à jour.
        const compare = (x, y) => (typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y) : Number(x) - Number(y));
        const resserre = !egal(a.type, b.type) || !egal(a.enum, b.enum)
          || (b.min !== undefined && (a.min === undefined || compare(b.min, a.min) > 0))
          || (b.max !== undefined && (a.max === undefined || compare(b.max, a.max) < 0));
        sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('settings', nom), resume: `Modification du paramètre applicatif ${nomDe(nom, b)}${deuxPoints(phrases)}.`,
          technique: technique(a, b, 'settings', nom),
          ...(resserre ? { details: ['Une valeur changée en service qui sort de la nouvelle définition revient au défaut à la mise à jour, journalisée « Système ».'] } : {}) });
      },
    });
  },

  rules(L, module, fichier, avant, apres, sortie) {
    const bloc = 'regles';
    const decrire = (nom, r) => `${guillemets(r.label ?? nom)} (${USAGES[r.usage] ?? r.usage}${r.toImplement ? ', à développer' : ''})`;
    parCle(avant.rules, apres.rules, {
      ajout: (nom, r) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('rules', nom), resume: `Ajout de la règle ${decrire(nom, r)}.` }),
      suppression: (nom, r) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('rules', nom), resume: `Suppression de la règle ${decrire(nom, r)}.` }),
      modification: (nom, a, b) => {
        const phrases = [];
        if (!egal(a.toImplement, b.toImplement)) phrases.push(b.toImplement ? 'devient à développer' : "n'est plus à développer");
        phrases.push(...phrasesProprietes(PROPRIETES_REGLE, a, b, {
          ignorer: ['toImplement'],
          lisible: (k, v) => (k === 'usage' ? USAGES[v] ?? v : k === 'entity' ? L.entite(module, v) : v),
        }));
        sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('rules', nom), resume: `Modification de la règle ${decrire(nom, b)}${deuxPoints(phrases)}.`,
          technique: technique(a, b, 'rules', nom) });
      },
    });
  },

  // Actions en phrases (docs/conception-actions-metier.md) : ce que fait chaque étape, telle que l'analyste la relira.
  actions(L, module, fichier, avant, apres, sortie, ctx = {}) {
    const bloc = 'regles';
    const x = ctx.espace ? lecteur(ctx.espacePhrases ?? ctx.espace) : null;
    const etapes = (a) => (x ? { details: phrasesDeLAction(x, module, a).map(premiereMajuscule) } : {});
    parCle(avant.actions, apres.actions, {
      ajout: (nom, a) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('actions', nom), resume: `Ajout de l'action ${guillemets(a.label ?? nom)}, qui part d'une fiche ${guillemets(L.entite(module, a.entity))}.`, ...etapes(a) }),
      suppression: (nom, a) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('actions', nom), resume: `Suppression de l'action ${guillemets(a.label ?? nom)}.` }),
      modification: (nom, a, b) => {
        const phrases = phrasesProprietes(PROPRIETES_DIVERSES, a, b, { ignorer: ['steps'], lisible: (k, v) => (k === 'entity' ? L.entite(module, v) : v) });
        const [n, m] = [(a.steps ?? []).length, (b.steps ?? []).length];
        if (!egal(a.steps, b.steps)) phrases.push(n === m ? `${pluriel(a.steps.filter((e, i) => !egal(e, b.steps[i])).length, 'étape modifiée', 'étapes modifiées')}` : `${pluriel(m, 'étape')} au lieu de ${n}`);
        sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('actions', nom), resume: `Modification de l'action ${guillemets(b.label ?? nom)}${deuxPoints(phrases)}.`, technique: technique(a, b, 'actions', nom), ...(egal(a.steps, b.steps) ? {} : etapes(b)) });
      },
    });
  },

  events(L, module, fichier, avant, apres, sortie) {
    const bloc = 'evenements';
    parCle(avant.events, apres.events, {
      ajout: (nom, e) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('events', nom),
        resume: `Ajout de l'événement ${guillemets(e.label ?? nom)}${e.entity ? ` sur ${guillemets(L.entite(module, e.entity))}` : ', sans entité'}.` }),
      suppression: (nom, e) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('events', nom), resume: `Suppression de l'événement ${guillemets(e.label ?? nom)}.` }),
      modification: (nom, a, b) => {
        const phrases = phrasesProprietes(PROPRIETES_EVENEMENT, a, b, { ignorer: ['payload'], lisible: (k, v) => (k === 'entity' ? L.entite(module, v) : v) });
        parCle(a.payload, b.payload, {
          ajout: (c) => phrases.push(`champ ${guillemets(c)} ajouté à la charge utile`),
          suppression: (c) => phrases.push(`champ ${guillemets(c)} retiré de la charge utile`),
          modification: (c) => phrases.push(`champ ${guillemets(c)} de la charge utile modifié`),
        });
        const alerte = a.version === b.version && !egal(a.payload, b.payload) ? ' (charge utile modifiée sans changement de version)' : '';
        sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('events', nom),
          resume: `Modification de l'événement ${guillemets(b.label ?? nom)}${deuxPoints(phrases)}${alerte}.`, technique: technique(a, b, 'events', nom) });
      },
    });
  },

  subscriptions(L, module, fichier, avant, apres, sortie, ctx = {}) {
    const bloc = 'evenements';
    const lisible = (k, v) => (k === 'event' ? L.evenement(module, v) : v);
    // Phrase recomposée (section 9.4 de docs/conception-primitives.md) : ce que fait l'abonnement, suites comprises.
    const phrase = (a) => (ctx.espace ? { details: [phraseAbonnement(ctx.espacePhrases ?? ctx.espace, module, a)] } : {});
    parCle(parId(avant.subscriptions), parId(apres.subscriptions), {
      ajout: (id, a) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('subscriptions', indiceDe(apres.subscriptions, id)), resume: `Ajout de l'abonnement ${guillemets(a.label ?? id)} à ${guillemets(L.evenement(module, a.event))}.`, ...phrase(a) }),
      suppression: (id, a) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('subscriptions', indiceDe(avant.subscriptions, id)), resume: `Suppression de l'abonnement ${guillemets(a.label ?? id)}.` }),
      modification: (id, a, b) => {
        const i = indiceDe(apres.subscriptions, id);
        sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('subscriptions', i),
          resume: `Modification de l'abonnement ${guillemets(b.label ?? id)}${deuxPoints(phrasesProprietes(PROPRIETES_DIVERSES, a, b, { lisible }))}.`, technique: technique(a, b, 'subscriptions', i), ...phrase(b) });
      },
    });
  },

  feature(L, module, fichier, avant, apres, sortie) {
    const bloc = 'fonctionnalites';
    const nom = apres.label ?? apres.name ?? avant.label ?? avant.name;
    if (!avant.name || !apres.name) {
      const ajout = !avant.name;
      const d = ajout ? apres : avant;
      sortie({ nature: ajout ? 'ajout' : 'suppression', bloc, fichier, chemin: '',
        resume: ajout ? `Ajout de la fonctionnalité ${guillemets(nom)}${d.menu?.length ? `, ${pluriel(d.menu.length, 'entrée', 'entrées')} de menu` : ''}.` : `Suppression de la fonctionnalité ${guillemets(nom)}.` });
      return;
    }
    const liste = (cle, libelle, decrireAjout) => parCle(parId(avant[cle]), parId(apres[cle]), {
      ajout: (id, e) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur(cle, indiceDe(apres[cle], id)), resume: decrireAjout(id, e) }),
      suppression: (id, e) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur(cle, indiceDe(avant[cle], id)), resume: `Suppression ${libelle} ${guillemets(e.label ?? id)} de ${guillemets(nom)}.` }),
      modification: (id, a, b) => {
        const i = indiceDe(apres[cle], id);
        sortie({ nature: 'modification', bloc, fichier, chemin: pointeur(cle, i),
          resume: `Modification ${libelle} ${guillemets(b.label ?? id)} de ${guillemets(nom)}${deuxPoints(phrasesProprietes(PROPRIETES_DIVERSES, a, b))}.`, technique: technique(a, b, cle, i) });
      },
    });
    liste('menu', "de l'entrée de menu", (id, e) => `Ajout de l'entrée de menu ${guillemets(e.label ?? id)} dans ${guillemets(nom)}.`);
    liste('api', "de l'API", (id, a) => `Ajout de l'API ${guillemets(a.label ?? id)} (${a.operation}${a.visibility === 'external' ? ', externe' : ''}) dans ${guillemets(nom)}.`);
    const proprietes = phrasesProprietes(PROPRIETES_DIVERSES, avant, apres, { ignorer: ['menu', 'api'] });
    if (proprietes.length) {
      sortie({ nature: 'modification', bloc, fichier, chemin: '', resume: `Modification de la fonctionnalité ${guillemets(nom)} : ${proprietes.join(' ; ')}.`,
        technique: technique({ ...avant, menu: undefined, api: undefined }, { ...apres, menu: undefined, api: undefined }) });
    }
  },

  notifications(L, module, fichier, avant, apres, sortie) {
    const bloc = 'notifications';
    parCle(avant.notifications, apres.notifications, {
      ajout: (nom, n) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('notifications', nom), resume: `Ajout de la notification ${guillemets(n.label ?? nom)}${n.entity ? ` sur ${guillemets(L.entite(module, n.entity))}` : ''}.` }),
      suppression: (nom, n) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('notifications', nom), resume: `Suppression de la notification ${guillemets(n.label ?? nom)}.` }),
      modification: (nom, a, b) => sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('notifications', nom),
        resume: `Modification de la notification ${guillemets(b.label ?? nom)}${deuxPoints(phrasesProprietes(PROPRIETES_NOTIFICATION, a, b, { lisible: (k, v) => (k === 'entity' ? L.entite(module, v) : v) }))}.`,
        technique: technique(a, b, 'notifications', nom) }),
    });
  },

  data(L, module, fichier, avant, apres, sortie) {
    const bloc = 'donnees';
    const nom = guillemets(fichier.split('/').at(-1).replace(/\.json$/, ''));
    const sorteDe = (d) => (d.kind === 'sample' ? 'données d\'essai' : 'données de référence');
    const entite = (d) => guillemets(L.entite(module, d.entity));
    if (!avant.entity || !apres.entity) {
      const ajout = !avant.entity;
      const d = ajout ? apres : avant;
      sortie({ nature: ajout ? 'ajout' : 'suppression', bloc, fichier, chemin: '',
        resume: ajout ? `Ajout des ${sorteDe(d)} ${nom} sur ${entite(d)}, ${pluriel((d.rows ?? []).length, 'ligne')}.` : `Suppression des ${sorteDe(d)} ${nom}.` });
      return;
    }
    const proprietes = phrasesProprietes({ ...COMMUNES, entity: ['entité', 'f'], kind: ['sorte', 'f'] }, avant, apres, { ignorer: ['rows', '$schema'], lisible: (k, v) => (k === 'kind' ? sorteDe({ kind: v }) : k === 'entity' ? L.entite(module, v) : v) });
    if (proprietes.length) sortie({ nature: 'modification', bloc, fichier, chemin: '', resume: `Données ${nom} : ${proprietes.join(' ; ')}.`, technique: technique({ ...avant, rows: undefined }, { ...apres, rows: undefined }) });
    decrireLignes(L, module, avant.entity, avant.rows, apres.rows, ['rows'], `des ${sorteDe(apres)} ${nom}`, (c) => sortie({ bloc, fichier, ...c }));
  },

  trial(L, module, fichier, avant, apres, sortie) {
    const bloc = 'projet';
    const emettre = (c) => sortie({ bloc, fichier, ...c });
    const roles = (p) => enumerer(p.roles ?? []);
    if (!avant.personas && apres.personas && !Object.keys(apres.personas).length && !apres.data && !apres.clock) {
      emettre({ nature: 'ajout', chemin: '', resume: 'Création du jeu d\'essai, encore sans personne.' });
      return;
    }
    if (!egal(avant.clock, apres.clock)) {
      emettre({ nature: avant.clock === undefined ? 'ajout' : 'modification', chemin: '/clock', resume: `Horloge du jeu d'essai : ${avant.clock ?? 'non fixée'} → ${apres.clock ?? 'non fixée'}.` });
    }
    parCle(avant.personas, apres.personas, {
      ajout: (id, p) => emettre({ nature: 'ajout', chemin: pointeur('personas', id), resume: `Ajout de la personne d\'essai ${guillemets(p.label ?? id)}${p.login ? ` (connexion ${guillemets(p.login)})` : ''}, rôles ${roles(p) || 'aucun'}.` }),
      suppression: (id, p) => emettre({ nature: 'suppression', chemin: pointeur('personas', id), resume: `Suppression de la personne d\'essai ${guillemets(p.label ?? id)}.` }),
      modification: (id, a, b) => emettre({ nature: 'modification', chemin: pointeur('personas', id),
        resume: `Modification de la personne d\'essai ${guillemets(b.label ?? id)}${deuxPoints(phrasesProprietes({ ...COMMUNES, login: ['connexion', 'f'], roles: ['rôles', 'mp'] }, a, b))}.`, technique: technique(a, b, 'personas', id) }),
    });
    // Données propres du jeu d'essai, par entité.
    const parEntite = (d) => Object.fromEntries((d.data ?? []).map((j, i) => [j.entity, { ...j, i }]));
    parCle(parEntite(avant), parEntite(apres), {
      ajout: (e, j) => emettre({ nature: 'ajout', chemin: pointeur('data', j.i), resume: `Données propres du jeu d'essai : ${pluriel(j.rows.length, 'ligne ajoutée', 'lignes ajoutées')} pour ${guillemets(L.entite(null, e))}.` }),
      suppression: (e, j) => emettre({ nature: 'suppression', chemin: pointeur('data', j.i), resume: `Données propres du jeu d'essai : plus aucune ligne pour ${guillemets(L.entite(null, e))}.` }),
      modification: (e, a, b) => decrireLignes(L, null, e, a.rows, b.rows, ['data', b.i, 'rows'], `des données propres du jeu d'essai (${guillemets(L.entite(null, e))})`, emettre),
    });
    // Réponses simulées des services externes (essai : aucun appel ne sort), par service puis par opération.
    const reponse = (r) => [].concat(r).map((x) => (x?.timeout ? 'délai dépassé' : `statut ${x?.status}`)).join(', puis ');
    for (const service of [...new Set([...Object.keys(avant.services ?? {}), ...Object.keys(apres.services ?? {})])]) {
      parCle(avant.services?.[service], apres.services?.[service], {
        ajout: (op, r) => emettre({ nature: 'ajout', chemin: pointeur('services', service, op), resume: `En essai, le service ${guillemets(service)} répond à ${guillemets(op)} : ${reponse(r)}.` }),
        suppression: (op) => emettre({ nature: 'suppression', chemin: pointeur('services', service, op), resume: `Simulation de ${guillemets(op)} du service ${guillemets(service)} retirée.` }),
        modification: (op, a, b) => emettre({ nature: 'modification', chemin: pointeur('services', service, op), resume: `En essai, le service ${guillemets(service)} répond désormais à ${guillemets(op)} : ${reponse(b)}.`, technique: technique(a, b, 'services', service, op) }),
      });
    }
  },

  scenarios(L, module, fichier, avant, apres, sortie) {
    const bloc = 'scenarios';
    parCle(parId(avant.scenarios), parId(apres.scenarios), {
      ajout: (id, s) => sortie({ nature: 'ajout', bloc, fichier, chemin: pointeur('scenarios', indiceDe(apres.scenarios, id)),
        resume: `Ajout du scénario ${guillemets(s.label ?? id)}, ${pluriel((s.steps ?? []).length, 'étape')}${s.holdout ? ', tenu à l\'écart' : ''}.` }),
      suppression: (id, s) => sortie({ nature: 'suppression', bloc, fichier, chemin: pointeur('scenarios', indiceDe(avant.scenarios, id)), resume: `Suppression du scénario ${guillemets(s.label ?? id)}.` }),
      modification: (id, a, b) => {
        const i = indiceDe(apres.scenarios, id);
        const phrases = phrasesProprietes(PROPRIETES_DIVERSES, a, b, { ignorer: ['steps'] });
        if (!egal(a.steps, b.steps)) {
          const ops = aligner(a.steps, b.steps).filter((o) => o.op !== 'egal');
          // Une étape retirée d'un rang et retrouvée telle quelle à un autre est déplacée.
          const ajouts = ops.filter((o) => o.op === 'ajout');
          const retraits = ops.filter((o) => o.op === 'suppression');
          const deplacees = retraits.filter((o) => {
            const k = ajouts.findIndex((x) => egal(a.steps[o.i], b.steps[x.j]));
            if (k >= 0) ajouts.splice(k, 1);
            return k >= 0;
          }).length;
          const paires = ops.filter((o) => o.op === 'paire');
          const attentes = paires.filter((o) => attenteChangee(a.steps[o.i], b.steps[o.j])).map((o) => o.j + 1);
          phrases.push(...[ajouts.length && pluriel(ajouts.length, 'étape ajoutée', 'étapes ajoutées'),
            retraits.length - deplacees && pluriel(retraits.length - deplacees, 'étape retirée', 'étapes retirées'),
            deplacees && pluriel(deplacees, 'étape déplacée', 'étapes déplacées'),
            paires.length && pluriel(paires.length, 'étape modifiée', 'étapes modifiées'),
            attentes.length && `ce qu'on attend change ${attentes.length > 1 ? 'aux étapes' : 'à l\'étape'} ${attentes.join(', ')}`].filter(Boolean));
        }
        sortie({ nature: 'modification', bloc, fichier, chemin: pointeur('scenarios', i), resume: `Modification du scénario ${guillemets(b.label ?? id)}${deuxPoints(phrases)}.`, technique: technique(a, b, 'scenarios', i) });
      },
    });
  },
};

/** Lignes d'un jeu de données ajoutées, retirées ou modifiées (alignées par nom, clé métier ou contenu). */
function decrireLignes(L, module, entite, avant = [], apres = [], base, deQuoi, emettre) {
  const cle = (x) => (x?._ref !== undefined ? `@${x._ref}` : JSON.stringify(x));
  const designer = (l) => {
    if (l?._ref) return guillemets(l._ref);
    const valeurs = Object.entries(l ?? {}).filter(([k, v]) => k !== '_ref' && ['string', 'number'].includes(typeof v)).slice(0, 2).map(([, v]) => String(v));
    return valeurs.length ? guillemets(valeurs.join(', ')) : 'sans nom';
  };
  for (const o of aligner(avant, apres, cle, (x, y) => x?._ref !== undefined && x._ref === y?._ref)) {
    const [a, b] = [avant[o.i], apres[o.j]];
    if (o.op === 'egal') continue;
    if (o.op === 'ajout') emettre({ nature: 'ajout', chemin: pointeur(...base, o.j), resume: `Ligne ${designer(b)} ajoutée ${deQuoi}.` });
    else if (o.op === 'suppression') emettre({ nature: 'suppression', chemin: pointeur(...base, o.i), resume: `Ligne ${designer(a)} retirée ${deQuoi}.` });
    else emettre({ nature: 'modification', chemin: pointeur(...base, o.j), resume: `Ligne ${designer(b)} modifiée ${deQuoi}${deuxPoints(phrasesProprietes({}, a, b))}.`, technique: technique(a, b, ...base, o.j) });
  }
}

// ---- Écrans ---------------------------------------------------------------------------------------

/** Changements d'un écran : propriétés de l'écran, puis composants ajoutés, retirés ou modifiés. */
function comparerEcran(L, module, fichier, avant, apres, sortie, ctx = {}) {
  const bloc = 'ecrans';
  // ctx.marquer(nature, noeudAvant, noeudApres, resume) : composants concernés par chaque changement, pour
  // les mettre en évidence dans le rendu de l'écran (vue métier « écran » du studio).
  const marquer = ctx.marquer ?? (() => {});
  const titre = titreEcran(apres.title ? apres : avant, fichier, ctx);
  const lisibleEcran = (k, v) => (k === 'entity' ? L.entite(module, v) : k === 'roles' && Array.isArray(v) ? v.map((r) => L.role(module, r)) : v);
  // L'en-tête d'une fiche, partie par partie, ses attributs par leur libellé.
  const membreDeLEcran = (doc) => (x) => (doc.entity ? L.membre(module, doc.entity, x) : x);
  const lisibleEnTete = (_k, v) => (Array.isArray(v) ? v.map(membreDeLEcran(apres.entity ? apres : avant)) : membreDeLEcran(apres.entity ? apres : avant)(v));
  const proprietes = [
    ...phrasesProprietes(PROPRIETES_ECRAN, avant, apres, { ignorer: ['content', 'header'], lisible: lisibleEcran }),
    ...phrasesProprietes(PROPRIETES_EN_TETE, avant.header, apres.header, { lisible: lisibleEnTete }),
  ];
  if (proprietes.length) {
    sortie({ nature: 'modification', bloc, fichier, chemin: '', resume: `Écran ${titre} : ${proprietes.join(' ; ')}.`,
      technique: technique({ ...avant, content: undefined }, { ...apres, content: undefined }) });
  }

  // « dans la carte « Détail » de l'écran « … » » ; « de la carte… » pour un composant retiré.
  const lieu = (ecran, ancetres, preposition = 'dans') => {
    const ctx = contexteComposant(L, module, ecran, ancetres, preposition);
    const ecranSeul = preposition === 'de' ? `de l'écran ${titre}` : `dans l'écran ${titre}`;
    return ctx ? `${ctx} de l'écran ${titre}` : ecranSeul;
  };
  const lisibleComposant = (ecran, ancetres) => (k, v) => {
    if (k === 'bind') {
      const entite = entiteDuComposant(L, module, ecran, ancetres);
      const membre = (x) => (entite ? L.membre(module, entite, x) : x);
      return Array.isArray(v) ? v.map(membre) : membre(v);
    }
    if (k === 'roles' && Array.isArray(v)) return v.map((r) => L.role(module, r));
    if (k === 'filter' && typeof v === 'string') return L.regle(module, v, [nomFonctionnalite(fichier)].filter(Boolean));
    if (k === 'entity') return L.entite(module, v);
    return v;
  };

  const sousListes = (n) => {
    const p = proprietesNoeud(n);
    const l = {};
    if (Array.isArray(p.content)) l.content = p.content;
    for (const [s, v] of Object.entries(p.slots ?? {})) if (Array.isArray(v)) l[`slots/${s}`] = v;
    return l;
  };
  // Ce que contient un composant ajouté ou retiré (ses enfants directs), pour ne rien taire.
  const contenu = (ecran, noeud, ancetres) => {
    const enfants = Object.values(sousListes(noeud)).flat().filter(estNoeud);
    if (!enfants.length) return '';
    const noms = enfants.map((n) => decrireComposant(L, module, ecran, n, [...ancetres, noeud]));
    const montres = noms.length > 4 ? [...noms.slice(0, 3), `${pluriel(noms.length - 3, 'autre composant', 'autres composants')}`] : noms;
    return ` (avec ${montres.length > 1 ? `${montres.slice(0, -1).join(', ')} et ${montres.at(-1)}` : montres[0]})`;
  };

  // Identité d'un composant d'une version à l'autre : l'attribut relié, la transition ou l'opération
  // déclenchée, sinon le libellé. Sert à apparier un composant modifié avec sa nouvelle version.
  const identite = (n) => {
    const p = proprietesNoeud(n);
    const v = p.bind ?? p.transition ?? (p.operation !== undefined ? `${p.operation}/${p.screen ?? ''}` : undefined)
      ?? p.title ?? p.label ?? (typeof p.content === 'string' ? p.content : undefined);
    return v === undefined ? null : `${typeNoeud(n)}:${JSON.stringify(v)}`;
  };
  // Deux composants du même type sans identité commune ne sont appariés que s'ils ne relient pas
  // chacun un attribut différent : un champ « Objet » remplacé par un champ « Fin » est un retrait et un ajout.
  const remplacement = (x, y) => typeof proprietesNoeud(x).bind === 'string' && typeof proprietesNoeud(y).bind === 'string'
    && proprietesNoeud(x).bind !== proprietesNoeud(y).bind;

  // Ajouts, retraits et modifications dans l'ordre de parcours ; les déplacements (même composant
  // retiré ici, ajouté là) sont reconnus à la fin, sur tout l'écran.
  const evenements = [];

  function comparerListe(la = [], lb = [], ancetresA, ancetresB, base) {
    const ops = aligner(la, lb, (x) => JSON.stringify(x), () => false);
    const retraits = ops.filter((o) => o.op === 'suppression').map((o) => o.i);
    const ajouts = ops.filter((o) => o.op === 'ajout').map((o) => o.j);
    const paires = [];
    const apparier = (accepte) => {
      for (const j of [...ajouts]) {
        if (retraits.some((i) => egal(la[i], lb[j]))) continue; // déplacement au sein de la liste
        const i = retraits.find((k) => typeNoeud(la[k]) === typeNoeud(lb[j]) && accepte(la[k], lb[j]));
        if (i === undefined) continue;
        paires.push({ i, j });
        retraits.splice(retraits.indexOf(i), 1);
        ajouts.splice(ajouts.indexOf(j), 1);
      }
    };
    apparier((x, y) => identite(x) !== null && identite(x) === identite(y));
    apparier((x, y) => !remplacement(x, y));
    const suite = [
      ...paires.map((p) => ({ ...p, rang: p.j, op: 'paire' })),
      ...retraits.map((i) => ({ i, rang: i, op: 'suppression' })),
      ...ajouts.map((j) => ({ j, rang: j, op: 'ajout' })),
    ].sort((u, v) => u.rang - v.rang || (u.op === 'suppression' ? -1 : 1));
    for (const o of suite) {
      if (o.op === 'paire') comparerNoeud(la[o.i], lb[o.j], ancetresA, ancetresB, `${base}/${o.j}`);
      else {
        const ajout = o.op === 'ajout';
        evenements.push({ op: o.op, base, noeud: ajout ? lb[o.j] : la[o.i], ecran: ajout ? apres : avant, ancetres: ajout ? ancetresB : ancetresA,
          chemin: `${base}/${ajout ? o.j : o.i}` });
      }
    }
  }

  function comparerNoeud(x, y, ancetresA, ancetresB, chemin) {
    const type = typeNoeud(y);
    if (!estNoeud(x) || !estNoeud(y)) {
      const resume = `Contenu modifié ${lieu(apres, ancetresB)}.`;
      evenements.push({ op: 'direct', changement: { nature: 'modification', bloc, fichier, chemin, resume, technique: technique(x, y, ...chemin.slice(1).split('/')) } });
      // Sans composant parent (texte placé directement dans l'écran) : le changement est détaillé sans pastille.
      marquer('modification', ancetresA.at(-1) ?? null, ancetresB.at(-1) ?? null, resume);
      return;
    }
    const [px, py] = [proprietesNoeud(x), proprietesNoeud(y)];
    const ignorer = ['slots', ...(Array.isArray(px.content) || Array.isArray(py.content) ? ['content'] : [])];
    const phrases = phrasesProprietes(PROPRIETES_COMPOSANT, px, py, { ignorer, lisible: lisibleComposant(apres, [...ancetresB, y]) });
    if (phrases.length) {
      const [, genre] = nomComposant(type);
      const sansEnfants = (n) => ({ ...proprietesNoeud(n), content: Array.isArray(proprietesNoeud(n).content) ? undefined : proprietesNoeud(n).content, slots: undefined });
      const resume = `${premiereMajuscule(decrireComposant(L, module, avant, x, ancetresA))} ${accord('modifié', genre)} ${lieu(apres, ancetresB)} (${phrases.join(' ; ')}).`;
      evenements.push({ op: 'direct', changement: { nature: 'modification', bloc, fichier, chemin, resume,
        technique: technique(sansEnfants(x), sansEnfants(y), ...chemin.slice(1).split('/'), type) } });
      marquer('modification', x, y, resume);
    }
    const [sx, sy] = [sousListes(x), sousListes(y)];
    for (const cle of new Set([...Object.keys(sx), ...Object.keys(sy)])) {
      comparerListe(sx[cle], sy[cle], [...ancetresA, x], [...ancetresB, y], `${chemin}/${type}/${cle}`);
    }
  }

  comparerListe(Array.isArray(avant.content) ? avant.content : [], Array.isArray(apres.content) ? apres.content : [], [], [], '/content');

  // Un composant retiré à un endroit et ajouté tel quel ailleurs a été déplacé.
  const deplaces = new Map();
  for (const r of evenements.filter((e) => e.op === 'suppression')) {
    const a = evenements.find((e) => e.op === 'ajout' && !deplaces.has(e) && egal(e.noeud, r.noeud));
    if (a) { deplaces.set(a, r); deplaces.set(r, a); }
  }
  for (const e of evenements) {
    if (e.op === 'direct') { sortie(e.changement); continue; }
    let [, genre] = nomComposant(typeNoeud(e.noeud));
    let quoi = premiereMajuscule(decrireComposant(L, module, e.ecran, e.noeud, e.ancetres));
    if (deplaces.has(e)) {
      if (e.op === 'ajout') continue;
      const a = deplaces.get(e);
      const dansA = contexteComposant(L, module, avant, e.ancetres, 'dans');
      const dansB = contexteComposant(L, module, apres, a.ancetres, 'dans');
      // Dans une même liste, l'opération dit quel composant a bougé (deux voisins échangés : l'alignement peut
      // désigner l'autre).
      const voulus = ctx.deplacements?.get(fichier) ?? [];
      const voulu = dansA === dansB && voulus.length && !voulus.some((n) => egal(n, e.noeud)) ? voulus[0] : null;
      if (voulu) {
        [, genre] = nomComposant(typeNoeud(voulu));
        quoi = premiereMajuscule(decrireComposant(L, module, e.ecran, voulu, e.ancetres));
      }
      const deA = contexteComposant(L, module, avant, e.ancetres, 'de');
      const ou = dansA === dansB
        ? `au sein ${deA ? `${deA} ` : ''}de l'écran ${titre}`
        : `${deA ?? 'du corps'} ${dansB ? dansB.replace(/^dans /, 'vers ') : 'vers le corps'} de l'écran ${titre}`;
      const resume = `${quoi} ${accord('déplacé', genre)} ${ou}.`;
      sortie({ nature: 'modification', bloc, fichier, chemin: a.chemin, resume, technique: [`${e.chemin} retiré`, `${a.chemin} ajouté`] });
      marquer('deplacement', e.noeud, a.noeud, resume);
      continue;
    }
    const ajout = e.op === 'ajout';
    const resume = `${quoi} ${accord(ajout ? 'ajouté' : 'retiré', genre)} ${lieu(e.ecran, e.ancetres, ajout ? 'dans' : 'de')}${contenu(e.ecran, e.noeud, e.ancetres)}.`;
    sortie({ nature: e.op, bloc, fichier, chemin: e.chemin, resume, technique: [`${e.chemin} ${ajout ? 'ajouté' : 'retiré'}`] });
    marquer(e.op, ajout ? null : e.noeud, ajout ? e.noeud : null, resume);
  }
}

// ---- Workflow --------------------------------------------------------------------------------------

/** Changements d'un workflow : transitions, circuits d'approbation et propriétés du cycle de vie. */
function comparerWorkflow(L, module, fichier, avant, apres, sortie, ctx = {}) {
  const bloc = 'elements';
  const emettre = (c) => sortie({ bloc, fichier, ...c });
  const entite = apres.entity ?? avant.entity;
  const champ = apres.stateField ?? avant.stateField;
  const fonctionnalites = [nomFonctionnalite(fichier)].filter(Boolean);
  const etat = (code) => guillemets(L.valeur(module, entite, champ, code));
  const etats = (v, conj = 'ou') => enumerer((Array.isArray(v) ? v : [v]).filter((x) => x !== undefined).map((c) => L.valeur(module, entite, champ, c)), conj);
  const membres = (l) => enumerer(l.map((m) => L.membre(module, entite, m)));
  const roles = (l) => `${l.length > 1 ? 'aux rôles' : 'au rôle'} ${enumerer(l.map((r) => L.role(module, r)))}`;
  const circuit = (nom) => guillemets((apres.approvals?.[nom] ?? avant.approvals?.[nom])?.label ?? nom);
  const condition = (w) => (w?.rule ? `la règle ${guillemets(L.regle(module, w.rule, fonctionnalites))}` : 'une condition');
  const action = (a) => {
    if (a?.run) return `l'action ${guillemets(L.action(module, a.run))}`;
    if (a?.emit) return `l'événement ${guillemets(L.evenement(module, a.emit))}`;
    if (a?.notify) return `la notification ${guillemets(L.notification(module, a.notify.template))}`;
    if (a?.assign !== undefined) return `l'attribution d'un numéro à ${guillemets(L.membre(module, entite, a.assign))} (s'il est vide)`;
    if (a?.produce) {
      const [m, n] = String(a.produce.document).includes(':') ? String(a.produce.document).split(':') : [module, a.produce.document];
      return `la production figée du document ${guillemets(libelleDocument(ctx.espace, m, n))}, jointe à ${guillemets(L.membre(module, entite, a.produce.attachTo))}`;
    }
    return null;
  };
  const libelleWf = guillemets(apres.label ?? avant.label ?? fichier.split('/').at(-1));

  // Transitions, par identifiant.
  parCle(parId(avant.transitions), parId(apres.transitions), {
    ajout: (id, t) => {
      const i = indiceDe(apres.transitions, id);
      const precisions = [t.from === undefined ? `vers ${etat(t.to)}` : `de ${etats(t.from)} vers ${etat(t.to)}`];
      if (t.roles?.length) precisions.push(`permise ${roles(t.roles)}`);
      if (t.requires?.length) precisions.push(`exige ${membres(t.requires)}`);
      if (t.approval) precisions.push(`circuit d'approbation ${circuit(t.approval)}`);
      if (t.bulk) precisions.push('possible sur plusieurs dossiers à la fois');
      emettre({ nature: 'ajout', chemin: pointeur('transitions', i), resume: `Ajout de la transition ${guillemets(t.label ?? id)} au workflow ${libelleWf} (${precisions.join(', ')}).`, technique: [`${pointeur('transitions', i)} ajouté`] });
    },
    suppression: (id, t) => {
      const i = indiceDe(avant.transitions, id);
      emettre({ nature: 'suppression', chemin: pointeur('transitions', i), resume: `Suppression de la transition ${guillemets(t.label ?? id)} du cycle de vie ${libelleWf}.`, technique: [`${pointeur('transitions', i)} retiré`] });
    },
    modification: (id, a, b) => {
      const i = indiceDe(apres.transitions, id);
      const T = `La transition ${guillemets(b.label ?? id)}`;
      const emettreT = (cle, resume, nature = 'modification') => emettre({ nature, chemin: pointeur('transitions', i, cle), resume, technique: technique(a[cle], b[cle], 'transitions', i, cle) });
      for (const cle of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (egal(a[cle], b[cle])) continue;
        if (cle === 'requires' || cle === 'roles') {
          const plus = (b[cle] ?? []).filter((x) => !(a[cle] ?? []).includes(x));
          const moins = (a[cle] ?? []).filter((x) => !(b[cle] ?? []).includes(x));
          if (cle === 'requires') {
            if (plus.length) emettreT(cle, `${T} exige désormais ${membres(plus)}.`, 'ajout');
            if (moins.length) emettreT(cle, `${T} n'exige plus ${membres(moins)}.`, 'suppression');
          } else {
            if (plus.length) emettreT(cle, `${T} est désormais permise ${roles(plus)}.`, 'ajout');
            if (moins.length) emettreT(cle, `${T} n'est plus permise ${roles(moins)}.`, 'suppression');
          }
          if (!plus.length && !moins.length) emettreT(cle, `${T} : ordre ${cle === 'requires' ? 'des champs exigés' : 'des rôles'} modifié.`);
        } else if (cle === 'from') emettreT(cle, `${T} part désormais de ${etats(b.from)} (au lieu de ${etats(a.from)}).`);
        else if (cle === 'to') emettreT(cle, `${T} mène désormais à ${etat(b.to)} (au lieu de ${etat(a.to)}).`);
        else if (cle === 'label') emettreT(cle, `La transition ${guillemets(a.label ?? id)} s'appelle désormais ${guillemets(b.label ?? id)}.`);
        else if (cle === 'when') {
          if (a.when === undefined) emettreT(cle, `${T} est désormais soumise à ${condition(b.when)}.`, 'ajout');
          else if (b.when === undefined) emettreT(cle, `${T} n'est plus soumise à ${condition(a.when)}.`, 'suppression');
          else if (b.when?.rule && b.when.rule !== a.when?.rule) emettreT(cle, `${T} est désormais soumise à ${condition(b.when)} (au lieu de ${condition(a.when)}).`);
          else emettreT(cle, `La condition de la transition ${guillemets(b.label ?? id)} est modifiée.`);
        } else if (cle === 'approval') {
          if (a.approval === undefined) emettreT(cle, `${T} passe désormais par le circuit d'approbation ${circuit(b.approval)}.`, 'ajout');
          else if (b.approval === undefined) emettreT(cle, `${T} ne passe plus par le circuit d'approbation ${circuit(a.approval)}.`, 'suppression');
          else emettreT(cle, `${T} passe désormais par le circuit d'approbation ${circuit(b.approval)} (au lieu de ${circuit(a.approval)}).`);
        } else if (cle === 'bulk') {
          if (Boolean(a.bulk) !== Boolean(b.bulk)) emettreT(cle, b.bulk ? `${T} peut désormais se faire sur plusieurs dossiers à la fois.` : `${T} ne se fait plus que dossier par dossier.`, b.bulk ? 'ajout' : 'suppression');
        } else if (cle === 'onComplete') {
          const decrites = (l) => (l ?? []).map(action);
          const [da, db] = [decrites(a.onComplete), decrites(b.onComplete)];
          const plus = db.filter((x) => x && !da.includes(x));
          const moins = da.filter((x) => x && !db.includes(x));
          if (plus.length) emettreT(cle, `${T} déclenche désormais ${plus.join(' et ')}.`, 'ajout');
          if (moins.length) emettreT(cle, `${T} ne déclenche plus ${moins.join(' et ')}.`, 'suppression');
          if (!plus.length && !moins.length) emettreT(cle, `Les actions de fin de la transition ${guillemets(b.label ?? id)} sont modifiées.`);
        } else emettreT(cle, `Transition ${guillemets(b.label ?? id)} : ${phrasePropriete(PROPRIETES_TRANSITION, cle, a[cle], b[cle])}.`);
      }
    },
  });

  // Mêmes transitions dans un autre ordre (ordre des boutons d'action).
  const ids = (l) => (l ?? []).map((t) => t.id);
  const [ia, ib] = [ids(avant.transitions), ids(apres.transitions)];
  if (!egal(ia, ib) && ia.length === ib.length && ia.every((x) => ib.includes(x))) {
    const libelleT = (id) => (apres.transitions ?? []).find((t) => t.id === id)?.label ?? id;
    emettre({ nature: 'modification', chemin: '/transitions', resume: `Cycle de vie ${libelleWf} : ordre des transitions modifié (${enumerer(ib.map(libelleT))}).` });
  }

  // Circuits d'approbation, par nom ; leurs étapes, par libellé.
  parCle(avant.approvals, apres.approvals, {
    ajout: (nom, c) => emettre({ nature: 'ajout', chemin: pointeur('approvals', nom), resume: `Ajout du circuit d'approbation ${guillemets(c.label ?? nom)} (${pluriel((c.steps ?? []).length, 'étape')}).` }),
    suppression: (nom, c) => emettre({ nature: 'suppression', chemin: pointeur('approvals', nom), resume: `Suppression du circuit d'approbation ${guillemets(c.label ?? nom)}.` }),
    modification: (nom, a, b) => {
      const C = guillemets(b.label ?? nom);
      const lisible = (k, v) => (k === 'onReject' ? (apres.transitions ?? []).find((t) => t.id === v)?.label ?? v
        : k === 'delegation' ? (v?.role ? `par le rôle ${guillemets(L.role(module, v.role))}` : v ? 'par tout utilisateur' : 'non admis')
        : k === 'excludeApprovers' ? (v ?? []).map((r) => L.membre(module, entite, r)) : v);
      const proprietes = phrasesProprietes(PROPRIETES_CIRCUIT, a, b, { ignorer: ['steps'], lisible });
      if (proprietes.length) {
        emettre({ nature: 'modification', chemin: pointeur('approvals', nom), resume: `Circuit d'approbation ${C} : ${proprietes.join(' ; ')}.`,
          technique: technique({ ...a, steps: undefined }, { ...b, steps: undefined }, 'approvals', nom) });
      }
      const cle = (s, i) => s?.label ?? `#${i}`;
      const etapes = (l) => (l ?? []).map((s, i) => ({ ...s, id: cle(s, i) }));
      const [ea, eb] = [etapes(a.steps), etapes(b.steps)];
      const approbateur = (s) => (s.approver?.role ? `rôle ${guillemets(L.role(module, s.approver.role))}` : s.approver?.rule ? `règle ${guillemets(L.regle(module, s.approver.rule, fonctionnalites))}` : null);
      // Une étape retirée et une étape ajoutée au même rang, avec le même approbateur : étape renommée.
      const ajoutees = eb.filter((s) => !ea.some((x) => x.id === s.id));
      const retirees = ea.filter((s) => !eb.some((x) => x.id === s.id));
      const renommees = new Map();
      for (const r of retirees) {
        const n = ajoutees.find((s) => !renommees.has(s) && indiceDe(eb, s.id) === indiceDe(ea, r.id) && egal(s.approver, r.approver));
        if (n) { renommees.set(n, r); renommees.set(r, n); }
      }
      const modifierEtape = (x, y, i, renommage) => {
        const { id: _x, label: lx, ...sx } = x;
        const { id: _y, label: ly, ...sy } = y;
        const phrases = phrasesProprietes(PROPRIETES_ETAPE, sx, sy);
        const debut = renommage ? `L'étape ${guillemets(lx ?? x.id)} du circuit d'approbation ${C} s'appelle désormais ${guillemets(ly ?? y.id)}`
          : `Étape ${guillemets(ly ?? y.id)} du circuit d'approbation ${C}`;
        emettre({ nature: 'modification', chemin: pointeur('approvals', nom, 'steps', i),
          resume: renommage ? `${debut}${phrases.length ? ` (${phrases.join(' ; ')})` : ''}.` : `${debut}${deuxPoints(phrases)}.`,
          technique: technique({ ...sx, label: lx }, { ...sy, label: ly }, 'approvals', nom, 'steps', i) });
      };
      parCle(parId(ea), parId(eb), {
        ajout: (id, s) => {
          if (renommees.has(s)) { modifierEtape(renommees.get(s), s, indiceDe(eb, id), true); return; }
          emettre({ nature: 'ajout', chemin: pointeur('approvals', nom, 'steps', indiceDe(eb, id)),
            resume: `Ajout de l'étape ${guillemets(s.label ?? id)} au circuit d'approbation ${C}${approbateur(s) ? ` (approbateur : ${approbateur(s)})` : ''}.` });
        },
        suppression: (id, s) => {
          if (renommees.has(s)) return;
          emettre({ nature: 'suppression', chemin: pointeur('approvals', nom, 'steps', indiceDe(ea, id)), resume: `Retrait de l'étape ${guillemets(s.label ?? id)} du circuit d'approbation ${C}.` });
        },
        modification: (id, x, y) => modifierEtape(x, y, indiceDe(eb, id), false),
      });
      if (!egal(ea.map((s) => s.id), eb.map((s) => s.id)) && ea.length === eb.length && ea.every((s) => eb.some((t) => t.id === s.id))) {
        emettre({ nature: 'modification', chemin: pointeur('approvals', nom, 'steps'), resume: `Circuit d'approbation ${C} : ordre des étapes modifié (${enumerer(eb.map((s) => s.id))}).` });
      }
    },
  });

  // Propriétés du cycle de vie.
  const lisible = (k, v) => {
    if (k === 'initial') return L.valeur(module, entite, champ, v);
    if ((k === 'final' || k === 'editableStates') && Array.isArray(v)) return v.map((c) => L.valeur(module, entite, champ, c));
    if (k === 'entity') return L.entite(module, v);
    if (k === 'stateField') return L.membre(module, entite, v);
    return v;
  };
  const proprietes = phrasesProprietes(PROPRIETES_WORKFLOW, avant, apres, { ignorer: ['transitions', 'approvals', 'type'], lisible });
  if (proprietes.length) {
    emettre({ nature: 'modification', chemin: '', resume: `Cycle de vie ${libelleWf} : ${proprietes.join(' ; ')}.`,
      technique: technique({ ...avant, transitions: undefined, approvals: undefined }, { ...apres, transitions: undefined, approvals: undefined }) });
  }
}

// ---- Autres fichiers -------------------------------------------------------------------------------

/** Titre d'un écran entre guillemets, suivi de son identifiant quand un autre écran du module a le même titre. */
function titreEcran(doc, fichier, ctx = {}) {
  const id = fichier.split('/').at(-1).replace(/\.json$/, '');
  return `${guillemets(doc?.title ?? id)}${ctx.titresEnDouble?.has(fichier) ? ` (${id})` : ''}`;
}

/** Écrans dont le titre est porté par un autre écran du même module, avant ou après le changement. */
function titresEnDouble(...espaces) {
  const doubles = new Set();
  for (const espace of espaces) {
    const parTitre = new Map();
    for (const [f, doc] of espace.fichiers) {
      const m = /^modules\/([^/]+)\/features\/[^/]+\/screens\/[^/]+\.json$/.exec(f);
      if (!m || typeof doc?.title !== 'string') continue;
      const cle = `${m[1]}|${doc.title}`;
      parTitre.set(cle, [...(parTitre.get(cle) ?? []), f]);
    }
    for (const fichiers of parTitre.values()) if (fichiers.length > 1) fichiers.forEach((f) => doubles.add(f));
  }
  return doubles;
}

/** Menu et authentification du manifeste, dits en clair (opérations ajouterGroupeMenu, definirAuthentification). */
function phrasesManifeste(avant, apres) {
  const phrases = [];
  const liste = (xs) => xs.map(guillemets).join(', ');
  const groupes = (app) => new Map((Array.isArray(app.menu) ? app.menu : []).map((g) => [g?.group, g]));
  const ga = groupes(avant);
  const gb = groupes(apres);
  const contenu = (g) => (g.from ? `toutes les entrées du module ${guillemets(g.from)}` : `entrées ${liste(g.items ?? [])}`);
  for (const [nom, g] of gb) {
    const a = ga.get(nom);
    if (!a) phrases.push(`groupe du menu ${guillemets(nom)} ajouté (${contenu(g)})`);
    else if (!egal(a, g)) {
      const ajoutees = (g.items ?? []).filter((x) => !(a.items ?? []).includes(x));
      const retirees = (a.items ?? []).filter((x) => !(g.items ?? []).includes(x));
      const detail = [...(ajoutees.length ? [`${ajoutees.length > 1 ? 'entrées ajoutées' : 'entrée ajoutée'} ${liste(ajoutees)}`] : []),
        ...(retirees.length ? [`${retirees.length > 1 ? 'entrées retirées' : 'entrée retirée'} ${liste(retirees)}`] : []),
        ...(a.icon === g.icon ? [] : [g.icon ? `icône ${guillemets(g.icon)}` : 'sans icône'])];
      phrases.push(`groupe du menu ${guillemets(nom)} modifié${detail.length ? ` (${detail.join(', ')})` : ''}`);
    }
  }
  for (const nom of ga.keys()) if (!gb.has(nom)) phrases.push(`groupe du menu ${guillemets(nom)} retiré`);
  // Rôles applicatifs (opérations modifierRoleApplication, supprimerRoleApplication) : un par un.
  const roleEnClair = (r) => {
    const [m, n] = String(r).split(':');
    return n === undefined ? r : `${n} (${m})`;
  };
  parCle(objet(avant.roles), objet(apres.roles), {
    ajout: (nom, r) => phrases.push(`rôle applicatif ${guillemets(r?.label ?? nom)} ajouté${(r?.includes ?? []).length ? ` (inclut ${enumerer((r.includes ?? []).map(roleEnClair))})` : ''}`),
    suppression: (nom, r) => phrases.push(`rôle applicatif ${guillemets(r?.label ?? nom)} retiré`),
    modification: (nom, x, y) => {
      const detail = [];
      if (!egal(x?.label, y?.label)) detail.push(phrasePropriete(COMMUNES, 'label', x?.label, y?.label));
      if (!egal(x?.description, y?.description)) detail.push(phrasePropriete(COMMUNES, 'description', x?.description, y?.description));
      const [ia, ib] = [x?.includes ?? [], y?.includes ?? []];
      const plus = ib.filter((r) => !ia.includes(r));
      const moins = ia.filter((r) => !ib.includes(r));
      if (plus.length) detail.push(`inclut désormais ${enumerer(plus.map(roleEnClair))}`);
      if (moins.length) detail.push(`n'inclut plus ${enumerer(moins.map(roleEnClair))}`);
      if (!detail.length) detail.push('ordre des rôles inclus modifié');
      phrases.push(`rôle applicatif ${guillemets(y?.label ?? nom)} modifié (${detail.join(', ')})`);
    },
  });
  // Jetons minimaux du thème (designSystem, docs/conception-documents.md, décision 16) : un par un.
  const JETONS = { primaryColor: ['couleur principale', 'e'], secondaryColor: ['couleur secondaire', 'e'], logo: ['logo', ''], font: ['police', 'e'] };
  const [da, db] = [objet(avant.designSystem), objet(apres.designSystem)];
  if (!egal(da.theme, db.theme)) phrases.push(db.theme === undefined ? 'thème d\'organisation retiré : celui de l\'installation par défaut' : `thème d'organisation : ${da.theme === undefined ? '' : `${guillemets(da.theme)} → `}${guillemets(db.theme)}`);
  for (const [cle, [nom, e]] of Object.entries(JETONS)) {
    if (egal(da[cle], db[cle])) continue;
    phrases.push(db[cle] === undefined ? `${nom} du thème retiré${e}`
      : da[cle] === undefined ? `${nom} du thème : ${guillemets(db[cle])}` : `${nom} du thème : ${guillemets(da[cle])} → ${guillemets(db[cle])}`);
  }
  // Contenu des courriels (email.content, docs/conception-courriels.md, C5) : une phrase sur ce qui sort de l'application.
  const [ca, cb] = [avant.email?.content ?? 'full', apres.email?.content ?? 'full'];
  if (ca !== cb) phrases.push(cb === 'notice' ? 'les courriels ne citent plus aucune donnée de la demande' : 'les courriels reprennent le texte des notifications, données de la demande comprises');
  else if (!egal(avant.email, apres.email)) phrases.push('contenu des courriels écrit autrement, sans effet');
  if (!egal(avant.auth, apres.auth)) {
    const a = apres.auth;
    if (!a) phrases.push('authentification retirée');
    else {
      const qui = a.user ? `, utilisateurs ${guillemets(a.user.entity)} (connexion par ${guillemets(a.user.login)}${a.user.email ? `, e-mail ${guillemets(a.user.email)}` : ''})` : '';
      phrases.push(`authentification : fournisseur ${guillemets(a.provider)}${qui}${a.params ? ', paramètres précisés' : ''}`);
    }
  }
  return phrases;
}

const objet = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/**
 * Versions des modules du catalogue changées (opération modifierVersionCatalogue) : une phrase par module ;
 * rend aussi les déclarations « après » ramenées aux versions d'avant, pour que « modules modifiés » ne se
 * dise que s'il reste autre chose.
 */
function versionsDuCatalogue(modulesAvant, modulesApres) {
  const [ca, cb] = [modulesAvant?.catalog, modulesApres?.catalog];
  if (!Array.isArray(ca) || !Array.isArray(cb)) return { phrases: [], apres: modulesApres };
  const avantPar = new Map(ca.map((c) => [c?.name, c]));
  const phrases = [];
  const catalog = cb.map((c) => {
    const a = avantPar.get(c?.name);
    if (!a || a.version === c?.version) return c;
    phrases.push(`version du module du catalogue ${guillemets(c.name)} : ${a.version === undefined ? 'non précisée' : guillemets(a.version)} → ${c.version === undefined ? 'non précisée' : guillemets(c.version)}`);
    return { ...c, version: a.version };
  });
  return { phrases, apres: phrases.length ? { ...modulesApres, catalog } : modulesApres };
}

/** Même chose pour les dépendances d'un descripteur de module (dependsOn) : version changée, le reste à part. */
function versionsDesDependances(avant, apres) {
  const [da, db] = [avant?.dependsOn, apres?.dependsOn];
  if (!Array.isArray(da) || !Array.isArray(db)) return { phrases: [], apres };
  const avantPar = new Map(da.map((d) => [d?.module, d]));
  const phrases = [];
  const dependsOn = db.map((d) => {
    const a = avantPar.get(d?.module);
    if (!a || a.version === d?.version || !egal({ ...a, version: null }, { ...d, version: null })) return d;
    phrases.push(`version de la dépendance ${guillemets(d.module)} : ${a.version === undefined ? 'non précisée' : guillemets(a.version)} → ${d.version === undefined ? 'non précisée' : guillemets(d.version)}`);
    // Même ordre des clés que la déclaration : seule la version est ramenée à celle d'avant.
    const ramenee = { ...d };
    if (a.version === undefined) delete ramenee.version;
    else ramenee.version = a.version;
    return ramenee;
  });
  return { phrases, apres: phrases.length ? { ...apres, dependsOn } : apres };
}

const NIVEAUX_CAPACITE = { core: 'cœur', default: 'par défaut', onDemand: 'au besoin' };

/**
 * Capacités activées ou désactivées entre deux versions du manifeste (docs/conception-capacites.md, section 9),
 * tirées de la différence d'état quelle que soit l'opération (activerCapacite, desactiverCapacite,
 * ajouterDependance) : activations pour le noyau, modules.catalog pour un module du catalogue qui porte un bloc
 * activation (descripteurs lus dans le dossier du catalogue). Rend { phrases, details, modules } :
 * - phrases : « capacité « Traitements planifiés » activée », « capacité « Notifications » désactivée » ;
 * - details : par capacité, sa description, ses capacités d'exécution, ses phrases d'exploitation et ce que
 *   dira le bon de livraison ;
 * - modules : modules d'avant et d'après sans les déclarations de capacités ajoutées ou retirées, pour que
 *   « modules modifiés » ne se dise que s'il reste autre chose.
 */
export function capacitesDuManifeste(avant = {}, apres = {}, catalogue = null) {
  const phrases = [];
  const details = [];
  const decrire = (label, nom, level, origine, description) => `Capacité ${guillemets(label ?? nom)} (${nom}), ${NIVEAUX_CAPACITE[level] ?? level}, ${origine === 'noyau' ? 'du noyau' : 'du catalogue'}${description ? ` : ${description.replace(/\.$/, '')}` : ''}.`;
  const activee = (def, nom, origine) => {
    const execution = def.execution ?? [];
    details.push(decrire(def.label, nom, def.level, origine, def.description));
    if (execution.length) details.push(`Capacités d'exécution que son usage peut requérir de la cible : ${execution.join(', ')}.`);
    for (const e of def.exploitation ?? []) details.push(`Exploitation : ${e}`);
    details.push(`Le bon de livraison la reprend dans « Capacités du projet » (état, usages, capacités d'exécution${(def.exploitation ?? []).length ? ', et ces phrases d\'exploitation dès qu\'elle est utilisée' : ''}).`);
  };
  for (const [nom, def] of Object.entries(CAPACITES_DU_NOYAU)) {
    const a = activeeDansLeNoyau(avant ?? {}, nom);
    const b = activeeDansLeNoyau(apres ?? {}, nom);
    const ecriteAvant = avant?.activations?.[nom];
    const ecriteApres = apres?.activations?.[nom];
    if (a !== b) {
      phrases.push(`capacité ${guillemets(def.label)} ${b ? 'activée' : 'désactivée'}`);
      if (b) activee(def, nom, 'noyau');
      else {
        if (ROUTES_GARDEES[nom]?.length) {
          details.push(`Capacité ${guillemets(def.label)} (${nom}) désactivée : interdite dans le modèle ; l'application fabriquée garde ses routes (${ROUTES_GARDEES[nom].join(' ; ')}).`);
          details.push('Le bon de livraison la dit désactivée dans « Capacités du projet » et l\'ajoute à « Hors du champ » : ces routes restent servies, désactiver interdit la capacité dans le modèle sans la retirer de l\'application (décision 9).');
        } else {
          details.push(`Capacité ${guillemets(def.label)} (${nom}) désactivée : interdite dans le modèle ; rien n'en reste dans l'application fabriquée, dont les routes n'existent que si le modèle l'utilise.`);
        }
      }
    } else if (ecriteAvant !== ecriteApres) {
      phrases.push(`activation de la capacité ${guillemets(def.label)} ${ecriteApres === undefined ? 'retirée' : `écrite (${ecriteApres})`}, sans changement : ${b ? 'activée' : 'désactivée'}${ecriteApres === undefined ? ' par son niveau' : ''}`);
    }
  }
  const catalogueDe = (app) => (Array.isArray(app?.modules?.catalog) ? app.modules.catalog : []);
  const nomsAvant = new Set(catalogueDe(avant).map((c) => c?.name));
  const nomsApres = new Set(catalogueDe(apres).map((c) => c?.name));
  const changes = [...nomsApres].filter((n) => !nomsAvant.has(n)).concat([...nomsAvant].filter((n) => !nomsApres.has(n)));
  const disponibles = changes.length ? lireCatalogueDisponible(catalogue) : {};
  const capacites = new Set();
  for (const nom of changes) {
    const activation = Object.hasOwn(disponibles, nom) ? disponibles[nom].activation : null;
    if (!activation) continue;
    capacites.add(nom);
    const ajoutee = nomsApres.has(nom);
    phrases.push(`capacité ${guillemets(activation.label)} ${ajoutee ? 'activée' : 'désactivée'}`);
    if (ajoutee) activee(activation, nom, 'catalogue');
    else details.push(`Capacité ${guillemets(activation.label)} (${nom}) désactivée : son module quitte le projet ; les éléments de ses types qui restent deviennent des anomalies.`);
  }
  const sansCapacites = (app) => (app?.modules && capacites.size
    ? { ...app.modules, ...(Array.isArray(app.modules.catalog) ? { catalog: app.modules.catalog.filter((c) => !capacites.has(c?.name)) } : {}) }
    : app?.modules);
  return { phrases, details, modules: { avant: sansCapacites(avant), apres: sansCapacites(apres) } };
}

/**
 * Bloc organization d'un descripteur de module (docs/conception-cloisonnement.md, décision 4 ; un module du catalogue
 * seulement, mais la comparaison le dit où qu'il soit) : déclaré, retiré ou modifié.
 */
function phrasesOrganisation(L, module, avant, apres) {
  const [a, b] = [avant?.organization, apres?.organization];
  if (egal(a, b)) return [];
  if (b === undefined) return ['organisation retirée : le module ne déclare plus l\'arbre des structures'];
  const decrire = (o) => `structures ${guillemets(L.entite(module, o.entity))} reliées par ${guillemets(L.membre(module, o.entity, o.parent))}`
    + `${o.level ? `, niveau ${guillemets(L.membre(module, o.entity, o.level))}` : ''}, personnes ${guillemets(L.entite(module, o.members?.entity))} rattachées par ${guillemets(L.membre(module, o.members?.entity, o.members?.structure))}`;
  return [a === undefined ? `organisation déclarée : ${decrire(b)}` : `organisation modifiée : ${decrire(b)} (au lieu de : ${decrire(a)})`];
}

/** Comparaison des fichiers sans comparateur dédié (écran, élément typé, manifeste, descripteur…). */
function comparaisonGenerique(L, sorte, module, fichier, avant, apres, sortie, ctx = {}) {
  const blocs = { screen: 'ecrans', element: 'elements', app: 'projet', module: 'module', trial: 'projet', data: 'donnees', notifications: 'notifications' };
  const bloc = blocs[sorte] ?? 'autre';
  const doc = apres ?? avant;
  const nomFichier = guillemets(fichier.split('/').slice(-2).join('/'));
  // « du » ou « de l' » selon le nom qui suit.
  const deNom = {
    screen: () => `de l'écran ${doc.title ? titreEcran(doc, fichier, ctx) : nomFichier}`,
    element: () => {
      if (doc.type === 'workflow') return `du cycle de vie ${guillemets(doc.label ?? nomFichier)}`;
      const type = ctx.table ? typeVuDuModule(ctx.table, ctx.espace, module, doc.type) : null;
      return `de l'élément ${guillemets(doc.label ?? nomFichier)} (${type ? type.label.charAt(0).toLowerCase() + type.label.slice(1) : `type ${doc.type}`})`;
    },
    app: () => 'du manifeste du projet',
    trial: () => "du jeu d'essai",
    module: () => `de la fiche du module ${guillemets(doc.label ?? module)}`,
    data: () => `des données de référence ${guillemets(fichier.split('/').at(-1).replace(/\.json$/, ''))}`,
    notifications: () => `des notifications du module ${guillemets(L.module(module))}`,
    scenarios: () => `des scénarios ${nomFichier}`,
  }[sorte]?.() ?? `du fichier ${guillemets(fichier)}`;
  // Élément typé autre qu'un workflow : la phrase de son type (resumer) complète le résumé ; une opération de
  // type qui a laissé un compte rendu (import d'un contrat) l'ajoute.
  const annexe = ctx.annexes?.get(fichier);
  const phraseType = sorte === 'element' && apres && apres.type !== 'workflow' && ctx.table ? phraseElement(ctx.espacePhrases ?? ctx.espace, ctx.table, module, apres) : null;
  const complement = [...(phraseType ? [phraseType] : []), ...(annexe?.element === fichier ? annexe.compteRendu ?? [] : [])];
  const enPlus = complement.length ? { details: complement } : {};
  if (annexe && annexe.element !== fichier) {
    // Fichier annexe écrit par une opération de type (contrat d'un service) : décrit par l'élément qui le cite.
    const element = ctx.espace?.fichiers.get(annexe.element);
    const qui = `${guillemets(element?.label ?? annexe.element.split('/').at(-1).replace(/\.json$/, ''))}`;
    sortie({ nature: avant === undefined ? 'ajout' : apres === undefined ? 'suppression' : 'modification', bloc: 'elements', fichier, chemin: '',
      resume: `${avant === undefined ? 'Ajout' : 'Remplacement'} du fichier ${nomFichier}, cité par l'élément ${qui}.`,
      ...(annexe.compteRendu?.length ? { details: annexe.compteRendu } : {}), technique: technique(avant ?? {}, apres ?? {}) });
    return;
  }
  if (avant === undefined) { sortie({ nature: 'ajout', bloc, fichier, chemin: '', resume: `Ajout ${deNom}.`, ...enPlus }); return; }
  if (apres === undefined) { sortie({ nature: 'suppression', bloc, fichier, chemin: '', resume: `Suppression ${deNom}.` }); return; }
  if (sorte === 'screen') { comparerEcran(L, module, fichier, avant, apres, sortie, ctx); return; }
  if (sorte === 'element' && apres.type === 'workflow' && avant.type === 'workflow') { comparerWorkflow(L, module, fichier, avant, apres, sortie, ctx); return; }
  const diff = technique(avant, apres);
  const objets = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const ignorer = sorte === 'app' ? ['menu', 'auth', 'activations', 'modules', 'roles', 'designSystem', 'email'] : sorte === 'module' ? ['organization'] : [];
  // Manifeste : les capacités activées ou désactivées sont dites à part (avec leurs détails) ; « modules
  // modifiés » ne se dit que s'il reste autre chose que leurs déclarations.
  const capacites = sorte === 'app' && objets(avant) && objets(apres) ? capacitesDuManifeste(avant, apres, ctx.espace?.catalogue ?? null) : null;
  // Versions des modules du catalogue (manifeste) et des dépendances (descripteur) : dites une à une.
  const versions = capacites ? versionsDuCatalogue(capacites.modules.avant, capacites.modules.apres) : { phrases: [], apres: null };
  const dependances = sorte === 'module' && objets(avant) && objets(apres) ? versionsDesDependances(avant, apres) : { phrases: [], apres };
  const phrases = objets(avant) && objets(apres)
    ? [...(sorte === 'app' ? phrasesManifeste(avant, apres) : []), ...(sorte === 'module' ? phrasesOrganisation(L, module, avant, apres) : []), ...(capacites?.phrases ?? []),
      ...versions.phrases, ...dependances.phrases,
      ...(capacites ? phrasesProprietes(PROPRIETES_DIVERSES, { modules: capacites.modules.avant }, { modules: versions.apres }) : []),
      ...phrasesProprietes(PROPRIETES_DIVERSES, avant, dependances.apres, { ignorer })]
    : [pluriel(diff.length, 'changement')];
  const details = [...(enPlus.details ?? []), ...(capacites?.details ?? [])];
  sortie({ nature: 'modification', bloc, fichier, chemin: '', resume: `Modification ${deNom}${deuxPoints(phrases)}.`, technique: diff, ...(details.length ? { details } : {}) });
}

/**
 * Composants d'un écran concernés par le changement entre deux versions du fichier (même appariement que
 * les résumés) : [{ nature: 'ajout' | 'suppression' | 'modification' | 'deplacement', avant, apres, resume }],
 * avant et apres étant les nœuds eux-mêmes (identité d'objet) dans chaque version, ou null.
 * Les libellés viennent de l'espace « après ».
 */
export function marquesEcran(apres, fichier, docAvant, docApres) {
  const marques = [];
  const { module } = sorteDeFichier(fichier);
  const L = libelles(lecteurEspace(apres));
  comparerEcran(L, module, fichier, docAvant, docApres, () => {}, { marquer: (nature, a, b, resume) => marques.push({ nature, avant: a, apres: b, resume }) });
  return marques;
}

/**
 * Libellés lus dans l'espace « après » ; un paramètre applicatif qui n'y existe plus (supprimé, et son droit
 * retiré en cascade) est nommé par son libellé de l'espace « avant ».
 */
function libellesAvecRepli(apres, avant) {
  // Libellés lus aussi dans le catalogue : une relation vers rh-socle:Agent se dit « vers « Agent » ».
  const L = libelles(lecteurAvecCatalogue(apres));
  const Lavant = libelles(lecteurAvecCatalogue(avant));
  const existe = (espace, module, nom) => {
    const [m, n] = nom.includes(':') ? nom.split(':') : [module, nom];
    return Boolean(espace.fichiers.get(`modules/${m}/settings.json`)?.settings?.[n]);
  };
  // Un élément qui n'existe plus après (renommé ou retiré) garde le libellé qu'il avait avant : « entité cible :
  // « Fiche agent » → « Dossier agent » », jamais son nom technique d'un côté et son libellé de l'autre.
  const repli = (f) => (module, nom, ...r) => {
    const x = L[f](module, nom, ...r);
    return x === nom ? Lavant[f](module, nom, ...r) : x;
  };
  return {
    ...L,
    entite: repli('entite'), role: repli('role'), regle: repli('regle'), fonctionnalite: repli('fonctionnalite'), evenement: repli('evenement'),
    membre: (module, entite, chemin) => {
      const x = L.membre(module, entite, chemin);
      return x === chemin ? Lavant.membre(module, entite, chemin) : x;
    },
    parametre: (module, nom) => (existe(apres, module, nom) || !existe(avant, module, nom) ? L.parametre(module, nom) : Lavant.parametre(module, nom)),
  };
}

/**
 * Compare deux espaces. Les renommages du journal (opérations « renommer ») sont présentés comme un
 * seul changement chacun : on les rejoue sur l'espace d'origine avant de comparer le reste.
 */
/** Rejoue une opération « renommer » sur un espace, sans ses contrôles, et rend ses modifications. */
export function rejouerRenommage(espace, operation) {
  if (operation.genre === 'code') return renommerCodeDansEspace(espace, operation).modifications;
  if (DES_CYCLES.has(operation.genre)) return renommerDansLesCycles(espace, operation).modifications;
  return renommerDansEspace(espace, operation);
}

/** Valeur au pointeur JSON `p` d'un document (undefined si absente). */
function noeudAuPointeur(doc, p) {
  let v = doc;
  for (const brut of p.split('/').slice(1)) {
    const cle = brut.replace(/~1/g, '/').replace(/~0/g, '~');
    if (v === null || typeof v !== 'object' || !Object.hasOwn(v, cle)) return undefined;
    v = v[cle];
  }
  return v;
}

export function comparer(avant, apres, { journal = [], phrasesSur = null } = {}) {
  const changements = [];
  // Le détail technique ne manque jamais : à défaut de différences calculées, le pointeur de l'élément.
  const QUOI = { ajout: 'ajouté', suppression: 'retiré', modification: 'modifié' };
  const sortie = (c) => changements.push(c.technique?.length || !QUOI[c.nature] ? c : { ...c, technique: [`${c.chemin || '/'} ${QUOI[c.nature]}`] });
  let reference = avant;
  const renommages = journal.filter((j) => j.operation.op === 'renommer');
  if (renommages.length) {
    reference = clonerEspace(avant);
    const lireApres = lecteurEspace(apres);
    for (const { operation, modifications } of renommages) {
      rejouerRenommage(reference, operation);
      const L = libelles(lecteurEspace(avant));
      let quoi = `${GENRES[operation.genre]} ${guillemets(operation.ancien)}`;
      if (operation.genre === 'membre') {
        const e = avant.fichiers.get(`modules/${operation.module}/domain.json`)?.entities?.[operation.entite];
        const genre = e?.relations?.[operation.ancien] ? 'de la relation' : "de l'attribut";
        quoi = `${genre} ${guillemets(operation.ancien)} de ${guillemets(L.entite(operation.module, operation.entite))}`;
      }
      const liste = modifications ?? [];
      const lieux = [...new Set(liste.map((m) => decrireLieu(m.fichier, pointeur(...m.chemin), lireApres)))];
      if (operation.genre === 'parametre') quoi = `du paramètre applicatif ${guillemets(L.parametre(operation.module, operation.ancien))}${L.parametre(operation.module, operation.ancien) === operation.ancien ? '' : ` (${operation.ancien})`}`;
      if (operation.genre === 'document') {
        const libelle = libelleDocument(avant, operation.module, operation.ancien);
        quoi = `du document ${guillemets(libelle)}${libelle === operation.ancien ? '' : ` (${operation.ancien})`}`;
      }
      if (operation.genre === 'fonctionnalite') {
        const libelle = L.fonctionnalite(operation.module, operation.ancien);
        quoi = `de la fonctionnalité ${guillemets(libelle)}${libelle === operation.ancien ? '' : ` (${operation.ancien})`}`;
      }
      if (operation.genre === 'code') {
        lieux.push(...partiesQuiCitent(avant.dossier, operation.ancien).map((f) => `À reprendre à la main : ${f}`));
        const def = avant.fichiers.get(`modules/${operation.module}/domain.json`)?.enums?.[operation.enumeration];
        const libelle = def?.values?.find((v) => v.code === operation.ancien)?.label;
        quoi = `du code ${guillemets(operation.ancien)}${libelle ? ` (${libelle})` : ''} de la liste ${guillemets(def?.label ?? operation.enumeration)}`;
      }
      if (DES_CYCLES.has(operation.genre)) {
        lieux.push(...partiesQuiCitent(avant.dossier, operation.ancien).map((f) => `À reprendre à la main : ${f}`));
        const doc = cyclesQuiPortent(avant, operation)[0]?.document;
        const libelle = { transition: () => doc?.transitions?.find((t) => t.id === operation.ancien)?.label, circuit: () => doc?.approvals?.[operation.ancien]?.label,
          etape: () => doc?.approvals?.[operation.circuit]?.steps?.find((s) => s.name === operation.ancien)?.label }[operation.genre]();
        quoi = `${GENRES[operation.genre]} ${guillemets(operation.ancien)}${libelle ? ` (${libelle})` : ''} de ${guillemets(L.entite(operation.module, operation.entite))}`;
      }
      sortie({ nature: 'renommage', bloc: { entite: 'domaine', membre: 'domaine', role: 'roles', regle: 'regles', parametre: 'parametres', document: 'documents', code: 'domaine', transition: 'elements', circuit: 'elements', etape: 'elements', fonctionnalite: 'fonctionnalites' }[operation.genre], fichier: '', chemin: '',
        resume: `Renommage ${quoi} en ${guillemets(operation.nouveau)} (${pluriel(liste.length, 'référence mise à jour', 'références mises à jour')}).`,
        ...(lieux.length ? { details: lieux } : {}),
        ...(liste.length ? { technique: liste.map((m) => `${m.fichier} ${pointeur(...m.chemin)} : ${m.avant} → ${m.apres}`) } : {}) });
    }
  }
  // Migrations d'éléments (opération migrerElements) : un changement chacune, rejouée sur l'espace d'origine.
  const migrations = journal.filter((j) => j.operation.op === 'migrerElements' && j.migrations?.length);
  const table = tableDesTypes(apres.catalogue);
  if (migrations.length) {
    if (reference === avant) reference = clonerEspace(avant);
    for (const { operation, migrations: liste, typeElement } of migrations) {
      migrerElementsDuType(reference, table, operation);
      const type = table.types.get(typeElement);
      const versions = [...new Set(liste.map((m) => m.de))].sort().join(', ');
      sortie({ nature: 'modification', bloc: 'elements', fichier: '', chemin: '',
        resume: `Migration de ${pluriel(liste.length, 'élément', 'éléments')} de type ${guillemets(type?.label ?? operation.type)} du module ${guillemets(operation.module)} vers la version ${type?.version ?? '?'} du type (depuis la version ${versions}).`,
        details: liste.map((m) => `${decrireLieu(m.fichier, '', lecteurEspace(apres))} : version ${m.de} → ${m.vers}`),
        technique: liste.map((m) => `${m.fichier} : $schema v${m.de} → v${m.vers}`) });
    }
  }
  const L = libellesAvecRepli(apres, avant);
  // Fichiers écrits par une opération de type : l'élément, et les annexes qu'il cite (contrat d'un service).
  const annexes = new Map();
  for (const j of journal) {
    if (!j.typeElement || !j.element) continue;
    // Le compte rendu va au fichier annexe écrit (contrat importé), sinon à l'élément.
    annexes.set(j.element, { element: j.element, compteRendu: j.fichiers?.length ? [] : j.compteRendu });
    for (const f of j.fichiers ?? []) annexes.set(f, { element: j.element, compteRendu: j.compteRendu });
  }
  // Phrases des abonnements et des éléments typés (section 9.4) : sur `phrasesSur` quand il est donné (l'état final
  // d'une proposition dont on compare une seule ligne : ses lignes suivantes peuvent ajouter un abonné).
  // Composants déplacés par une opération deplacerComposant du journal, désignés avant le déplacement : un échange de
  // deux voisins se lit sinon comme le déplacement de l'autre (relecture de l'étape 9).
  const deplacements = new Map();
  for (const { operation: o } of journal) {
    if (o.op !== 'deplacerComposant' || typeof o.composant !== 'string') continue;
    const fichier = [...reference.fichiers.keys()].find((f) => f.startsWith(`modules/${o.module}/features/`) && f.endsWith(`/screens/${o.ecran}.json`));
    const noeud = fichier ? noeudAuPointeur(reference.fichiers.get(fichier), o.composant) : undefined;
    if (noeud !== undefined) deplacements.set(fichier, [...(deplacements.get(fichier) ?? []), noeud]);
  }
  const ctx = { titresEnDouble: titresEnDouble(reference, apres), espace: apres, espacePhrases: phrasesSur ?? apres, table, annexes, deplacements };
  const fichiers = [...new Set([...reference.fichiers.keys(), ...apres.fichiers.keys()])].sort();
  for (const fichier of fichiers) {
    const a = reference.fichiers.get(fichier);
    const b = apres.fichiers.get(fichier);
    if (egal(a, b)) continue;
    const { sorte, module } = sorteDeFichier(fichier);
    if (sorte === 'renames' && b && (a?.renames ?? []).every((r, i) => egal(r, b.renames?.[i]))) continue; // renommages ajoutés : déjà dits
    const comparateur = COMPARATEURS[sorte];
    const avantFichier = changements.length;
    if (comparateur) comparateur(L, module, fichier, a ?? {}, b ?? {}, sortie, ctx);
    else comparaisonGenerique(L, sorte, module, fichier, a, b, sortie, ctx);
    // Un fichier créé sans contenu (domaine ou rôles d'un nouveau module) : une création, pas une modification de forme.
    if (changements.length === avantFichier && a === undefined) {
      sortie({ nature: 'ajout', bloc: 'autre', fichier, chemin: '', resume: `${decrireLieu(fichier, '', lecteurEspace(apres))} : fichier créé, encore vide.`, technique: ['/ ajouté'] });
    }
    // Le fichier a changé mais aucun comparateur n'a su le dire : on le signale quand même.
    if (changements.length === avantFichier) {
      sortie({ nature: 'modification', bloc: 'autre', fichier, chemin: '',
        resume: `${decrireLieu(fichier, '', lecteurEspace(apres))} : modification de forme (ordre ou écriture), voir le détail technique.`, technique: technique(a, b) });
    }
  }
  for (const c of comparerRessources(reference, apres)) sortie(c);
  return changements;
}

/**
 * Ressources (fichiers non JSON, docs/conception-documents.md, section 9, « Comparaison ») : une ressource ne se
 * modifie pas, elle se dépose, se remplace ou se retire. Chaque changement est dit depuis l'extraction (format,
 * dimensions d'une image, famille d'une police, lignes d'un CSV, taille), jamais depuis les octets ; les empreintes
 * avant et après vont dans le détail. L'inventaire des champs d'un gabarit s'y ajoutera avec les documents (étape 4).
 */
export function comparerRessources(avant, apres) {
  const ra = avant.ressources ?? new Map();
  const rb = apres.ressources ?? new Map();
  const sortie = [];
  for (const rel of [...new Set([...ra.keys(), ...rb.keys()])].sort()) {
    const a = ra.get(rel);
    const b = rb.get(rel);
    if (a?.empreinte === b?.empreinte) continue;
    const nomSorte = sorteDeRessource(rel);
    const libelle = SORTES_DE_RESSOURCES[nomSorte]?.libelle ?? 'fichier';
    const de = nomSorte === 'police' ? 'de la' : 'du';
    const module = /^modules\/([^/]+)\//.exec(rel)?.[1];
    const quoi = `${de} ${libelle} ${guillemets(rel.split('/').at(-1))}${module ? ` du module ${guillemets(module)}` : ''}`;
    const xa = a ? extraireRessource(a.octets) : null;
    const xb = b ? extraireRessource(b.octets) : null;
    const commun = { bloc: 'ressources', fichier: rel, chemin: '' };
    if (!a) {
      sortie.push({ ...commun, nature: 'ajout', resume: `Dépôt ${quoi} (${decrireExtraction(xb)}).`, details: [`empreinte : ${b.empreinte}`], technique: [`${rel} ajouté (sha256 ${b.empreinte})`] });
    } else if (!b) {
      sortie.push({ ...commun, nature: 'suppression', resume: `Retrait ${quoi} (${decrireExtraction(xa)}).`, details: [`empreinte : ${a.empreinte}`], technique: [`${rel} retiré (sha256 ${a.empreinte})`] });
    } else {
      const ta = decrireExtraction(xa);
      const tb = decrireExtraction(xb);
      sortie.push({ ...commun, nature: 'modification', resume: `Remplacement ${quoi} : ${ta === tb ? `${tb}, contenu différent` : `${ta} → ${tb}`}.`,
        details: [`empreinte avant : ${a.empreinte}`, `empreinte après : ${b.empreinte}`], technique: [`${rel} remplacé (sha256 ${a.empreinte} → ${b.empreinte})`] });
    }
  }
  return sortie;
}

