// Page « Besoin » du studio : exigences de requirements.json avec leur couverture (scénarios verts ou
// rouges sur le moteur de référence), hypothèses du cadrage avec leur statut, scénarios à jouer. Même
// lecture que le bon de livraison (src/fabrication/chaine.js, tracerLeBesoin), mais sur l'espace courant
// du studio (le projet, ou son brouillon) et à la demande de l'analyste. L'analyste voit aussi les
// scénarios tenus à l'écart (ils sont cachés à l'IA, pas à lui).
import { chargerProjet } from '../projet.js';
import { verifierProjet } from '../validateur.js';
import { resoudreProjet } from '../resolution.js';
import { systemeDeFichiers } from '../espace.js';
import { creerMoteur } from '../execution/moteur.js';
import { creerApi } from '../execution/api.js';
import { chargerImplementations } from '../execution/implementations.js';
import { jouerScenarios, transportLocal } from '../execution/scenarios.js';
import { decrireLieu, lecteurEspace } from '../lieux.js';
import { couvertureExigence } from '../tracabilite.js';

const ORIGINES = { assistant: 'assistant', analyst: 'analyste' };
const STATUTS = { toConfirm: 'à confirmer', confirmed: 'confirmée', rejected: 'rejetée' };

/** Scénarios de l'espace, sans les jouer : « module:id » → { id, label, fonctionnalite, holdout }. */
export function scenariosDeLEspace(espace) {
  const tous = new Map();
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/([^/]+)\/scenarios\.json$/.exec(f);
    if (!m) continue;
    for (const s of doc?.scenarios ?? []) tous.set(`${m[1]}:${s.id}`, { id: `${m[1]}:${s.id}`, label: s.label ?? s.id, fonctionnalite: m[2], holdout: Boolean(s.holdout) });
  }
  return tous;
}

/**
 * Joue les scénarios de l'espace sur le moteur de référence (tous, tenus à l'écart compris, ou un seul).
 * Rend { valide, resultats: Map id → { ok, erreur?, etape?, ecarts?, etapes? }, absentes, erreurs? } ; `detail` : le
 * compte rendu détaillé de chaque étape (`etapes`).
 */
export async function jouerLesScenarios(espace, { scenario, detail = false } = {}) {
  const projet = await chargerProjet(espace.dossier, { catalogue: espace.catalogue ?? undefined, fs: systemeDeFichiers(espace) });
  const { valide, anomalies } = verifierProjet(projet);
  if (!valide) return { valide: false, resultats: new Map(), absentes: [], erreurs: anomalies.filter((a) => a.gravite === 'erreur').map((a) => a.message) };
  const { modele, essai, ressources } = resoudreProjet(projet);
  if (!essai) return { valide: true, resultats: new Map(), absentes: [], erreurs: ['le projet n\'a pas de jeu d\'essai (trial.json)'] };
  const choisis = (essai.scenarios ?? []).filter((s) => (Array.isArray(scenario) ? scenario.includes(s.id) : !scenario || s.id === scenario || s.id.split(':').pop() === scenario));
  const { implementations, absentes } = await chargerImplementations(projet, modele);
  const moteur = creerMoteur(modele, { implementations, essai, ressources });
  moteur.reinitialiser();
  const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(creerApi(moteur)), scenarios: choisis, ressources, detail });
  const resultats = new Map(bilan.resultats.map((r) => {
    const etape = r.etapes?.find((e) => !e.ok);
    return [r.id, { ok: r.ok, ...(r.erreur ? { erreur: r.erreur } : {}), ...(etape ? { etape: etape.index, ecarts: etape.erreurs } : {}), ...(detail ? { etapes: r.etapes } : {}) }];
  }));
  return { valide: true, resultats, absentes };
}

/** Libellé lisible d'un élément « module:entities.X.attributes.y » (repli : la référence brute). */
export function libelleElement(espace, reference) {
  const i = reference.indexOf(':');
  const module = reference.slice(0, i);
  const chemin = reference.slice(i + 1).split('.');
  const lire = lecteurEspace(espace);
  if (chemin[0] === 'entities' || chemin[0] === 'enums') {
    return decrireLieu(`modules/${module}/domain.json`, `/${chemin.join('/')}`, lire) || reference;
  }
  const [sorte, nom] = chemin;
  const prefixe = `modules/${module}/`;
  const fichiers = [...espace.fichiers].filter(([f]) => f.startsWith(prefixe));
  const libelle = (v) => (typeof v === 'string' ? v : v?.singular ?? v?.fr ?? null);
  if (sorte === 'features' && chemin.length > 2) {
    const w = espace.fichiers.get(`${prefixe}features/${nom}/${chemin[2]}.json`);
    if (chemin[3] === 'transitions') return `Transition « ${libelle((w?.transitions ?? []).find((t) => t?.id === chemin[4])?.label) ?? chemin[4]} »`;
    if (chemin[3] === 'approvals') return `Circuit « ${libelle(w?.approvals?.[chemin[4]]?.label) ?? chemin[4]} »`;
    return `Cycle de vie « ${libelle(w?.label) ?? nom} »`;
  }
  if (sorte === 'features') {
    const l = libelle(espace.fichiers.get(`${prefixe}features/${nom}/feature.json`)?.label);
    return `Fonctionnalité « ${l ?? nom} »`;
  }
  if (sorte === 'screens') {
    const ecran = fichiers.find(([f]) => f.startsWith(`${prefixe}features/`) && f.endsWith(`/screens/${nom}.json`))?.[1];
    return `Écran « ${libelle(ecran?.title) ?? nom} »`;
  }
  if (sorte === 'roles') return `Rôle « ${libelle(espace.fichiers.get(`${prefixe}roles.json`)?.roles?.[nom]?.label) ?? nom} »`;
  if (sorte === 'rules') {
    const regle = fichiers.map(([f, doc]) => (f.endsWith('rules.json') ? doc?.rules?.[nom] : null)).find(Boolean);
    return `Règle « ${libelle(regle?.label) ?? nom} »`;
  }
  if (sorte === 'settings') return `Paramètre « ${libelle(espace.fichiers.get(`${prefixe}settings.json`)?.settings?.[nom]?.label) ?? nom} »`;
  if (sorte === 'documents') return `Document « ${libelle(espace.fichiers.get(`${prefixe}documents.json`)?.documents?.[nom]?.label) ?? nom} »`;
  if (sorte === 'events') return `Événement « ${libelle(espace.fichiers.get(`${prefixe}events.json`)?.events?.[nom]?.label) ?? nom} »`;
  if (sorte === 'actions') return `Action « ${libelle(fichiers.map(([f, doc]) => (f.endsWith('/actions.json') ? doc?.actions?.[nom] : null)).find(Boolean)?.label) ?? nom} »`;
  const dans = (fichier, cle) => fichiers.flatMap(([f, doc]) => (f.endsWith(`/${fichier}.json`) ? doc?.[cle] ?? [] : [])).find((x) => x?.id === nom);
  if (sorte === 'subscriptions') return `Réaction « ${libelle(dans('subscriptions', 'subscriptions')?.label) ?? nom} »`;
  if (sorte === 'api') return `Point d'accès « ${libelle(dans('feature', 'api')?.label) ?? nom} »`;
  return reference;
}

const SORTES_CITEES = { entities: 'entite', enums: 'enumeration', roles: 'role', features: 'fonctionnalite', settings: 'parametre', screens: 'ecran', rules: 'regle', events: 'evenement', subscriptions: 'reaction', documents: 'document' };
/** Élément qui a une fiche derrière une référence du besoin, ou null (référence d'une autre sorte, élément retiré). */
function elementCite(espace, reference) {
  const i = reference.indexOf(':');
  const module = reference.slice(0, i);
  const [categorie, nom, partie, membre] = reference.slice(i + 1).split('.');
  const sorte = SORTES_CITEES[categorie];
  if (i < 0 || !sorte || !nom) return null;
  if (sorte === 'fonctionnalite' && partie) {
    const [, , cycle, suite, x] = reference.slice(i + 1).split('.');
    return suite ? { sorte: suite === 'approvals' ? 'circuit' : 'transition', module, fonctionnalite: nom, cycle, nom: x } : { sorte: 'cycle', module, fonctionnalite: nom, nom: cycle };
  }
  if (sorte === 'entite' && (partie === 'attributes' || partie === 'relations') && membre) return { sorte: 'membre', module, entite: nom, nom: membre };
  if (!['ecran', 'regle', 'reaction'].includes(sorte)) return { sorte, module, nom };
  for (const [f, doc] of espace.fichiers) {
    const [, m, fonctionnalite, ecran, fichier] = /^modules\/([^/]+)\/features\/([^/]+)\/(?:screens\/([^/]+)|(rules|subscriptions))\.json$/.exec(f) ?? [];
    if (m !== module) continue;
    const trouve = ecran ? sorte === 'ecran' && ecran === nom
      : fichier === 'rules' ? sorte === 'regle' && Object.hasOwn(doc?.rules ?? {}, nom)
        : sorte === 'reaction' && doc?.subscriptions?.some((x) => x.id === nom);
    if (trouve) return { sorte, module, fonctionnalite, nom };
  }
  return null;
}

/** Résultat sans le compte rendu de ses étapes, que la page « Besoin » ne montre pas. */
const sansDetail = (r) => { const { etapes, ...court } = r ?? { ok: null }; return court; };

/**
 * État du besoin pour la page : énoncé, exigences (éléments, scénarios et verdict), hypothèses, liste des
 * scénarios. `jeu` : résultats encore à jour (`aJour` de passages.js), ou null (rien n'a été joué).
 */
export function etatDuBesoin(espace, jeu = null) {
  const doc = espace.fichiers.get('requirements.json');
  const connus = scenariosDeLEspace(espace);
  const resultat = (id) => (jeu?.resultats.has(id) ? jeu.resultats.get(id) : null);
  const decrire = ({ id, ok }) => ({ id, label: connus.get(id)?.label ?? id, fonctionnalite: connus.get(id)?.fonctionnalite ?? null, holdout: connus.get(id)?.holdout ?? false, existe: connus.has(id), ok });
  const scenarios = (refs) => (refs ?? []).map((id) => decrire({ id, ok: resultat(id)?.ok ?? null }));
  const elements = (refs) => (refs ?? []).map((r) => ({ reference: r, libelle: libelleElement(espace, r), element: elementCite(espace, r) }));
  const exigences = (doc?.requirements ?? []).map((e) => {
    // Même calcul que le bon de livraison (src/tracabilite.js) ; « non jouée » tant que rien n'a été joué
    // sur le modèle actuel.
    const couverture = couvertureExigence(e.verifiedBy, (id) => resultat(id)?.ok ?? null);
    const liste = couverture.scenarios.map(decrire);
    const verdict = liste.length && !jeu ? 'non jouée' : couverture.verdict;
    return { id: e.id, texte: e.text, note: e.note ?? null, elements: elements(e.realizedBy), scenarios: liste, verdict };
  });
  const hypotheses = (doc?.assumptions ?? []).map((h) => ({
    id: h.id, texte: h.text, origine: ORIGINES[h.origin] ?? h.origin, statut: STATUTS[h.status] ?? h.status, confirmee: h.status === 'confirmed', rejetee: h.status === 'rejected', motif: h.rejectionReason ?? null,
    exigences: h.requirements ?? [], elements: elements(h.realizedBy), scenarios: scenarios(h.verifiedBy),
  }));
  return {
    present: Boolean(doc),
    enonce: doc?.statement ?? null,
    exigences,
    hypotheses,
    scenarios: [...connus.values()].map((s) => ({ ...s, ...sansDetail(resultat(s.id)) })),
    joue: jeu ? { date: jeu.date ?? null, valide: jeu.valide, erreurs: jeu.erreurs ?? [], absentes: jeu.absentes ?? [], partiel: jeu.partiel ?? false } : null,
    compteurs: {
      exigences: exigences.length,
      couvertes: exigences.filter((e) => e.verdict === 'couverte').length,
      enEchec: exigences.filter((e) => e.verdict === 'en échec').length,
      nonCouvertes: exigences.filter((e) => e.verdict === 'non couverte').length,
      hypotheses: hypotheses.length,
      aConfirmer: hypotheses.filter((h) => !h.confirmee && !h.rejetee).length,
      rejetees: hypotheses.filter((h) => h.rejetee).length,
    },
  };
}
