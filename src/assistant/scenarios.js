// Scénarios joués par l'assistant de cadrage (outil MCP scenarios_jouer) : sur le moteur de référence,
// à partir d'un espace en mémoire (le projet tel qu'il est, ou tel qu'une proposition le laisserait).
//
// Les scénarios tenus à l'écart (holdout) restent cachés à l'IA : ils ne sont ni joués ni montrés ici,
// ni rendus par projet_lire (masquerTenusAEcart), et une opération générique ne peut pas réécrire un
// fichier de scénarios en bloc (ils seraient écrasés sans que l'IA le sache).
import { chargerProjet } from '../projet.js';
import { verifierProjet } from '../validateur.js';
import { resoudreProjet } from '../resolution.js';
import { systemeDeFichiers } from '../espace.js';
import { creerMoteur } from '../execution/moteur.js';
import { creerApi } from '../execution/api.js';
import { chargerImplementations } from '../execution/implementations.js';
import { jouerScenarios, transportLocal } from '../execution/scenarios.js';
import { avecLieux } from '../anomalies.js';
import { decrireLieu, lecteurEspace, pluriel } from '../lieux.js';
import { appliquerOperations, ErreurEdition } from '../edition.js';

/** Opérations réservées à l'analyste : ressources et approbation des documents. */
const OPERATIONS_DE_L_ANALYSTE = new Set(['deposerGabarit', 'deposerLogo', 'deposerPolice', 'deposerFichierDEssai', 'deposerFichierDImport', 'retirerRessource', 'approuverDocument', 'ajouterIcone', 'modifierIcone', 'supprimerIcone']);

/** Sans la forme des opérations que verifierPourAssistant refuse toujours : l'assistant ne lit que ce qu'il peut proposer. */
export const sansCellesDeLAnalyste = (schema) => ({
  ...schema,
  oneOf: schema.oneOf.filter(({ properties: { op } }) => !OPERATIONS_DE_L_ANALYSTE.has(op.const) && !['confirmerHypothese', 'rejeterHypothese'].includes(op.const)),
});

/** Opérations qui désignent un scénario existant par son identifiant (`module`, `scenario`). */
export const OPERATIONS_SUR_UN_SCENARIO = ['ajouterEtape', 'modifierScenario', 'supprimerScenario', 'modifierEtape', 'deplacerEtape', 'retirerEtape'];

const court = (id) => (typeof id === 'string' ? id.split(':').pop() : id);
const designe = (voulu, id) => voulu === id || voulu === court(id);

/**
 * Joue les scénarios ordinaires d'un espace sur le moteur de référence : tous, ceux d'une fonctionnalité
 * ou un seul. Rend un bilan lisible : réussis, échecs avec l'étape et l'écart, parties à implémenter
 * absentes (leur comportement par défaut du mode essai a servi), nombre de scénarios tenus à l'écart
 * non joués. Un projet invalide n'est pas joué : le bilan donne ses erreurs.
 */
export async function jouerScenariosEspace(espace, { fonctionnalite, scenario } = {}) {
  const projet = await chargerProjet(espace.dossier, { catalogue: espace.catalogue ?? undefined, fs: systemeDeFichiers(espace) });
  const { valide, anomalies } = verifierProjet(projet);
  if (!valide) {
    return { valide: false, erreurs: masquerAnomalies(avecLieux(anomalies.filter((a) => a.gravite === 'erreur'), lecteurEspace(espace)), espace), message: 'le projet est invalide : corrigez ses erreurs avant de jouer les scénarios' };
  }
  const { modele, essai, ressources } = resoudreProjet(projet);
  if (!essai) throw new ErreurEdition('le projet n\'a pas de jeu d\'essai (trial.json) : il faut des personas pour jouer des scénarios');
  const ordinaires = (essai.scenarios ?? []).filter((s) => !s.holdout);
  let choisis = ordinaires;
  if (fonctionnalite) {
    choisis = choisis.filter((s) => designe(fonctionnalite, s.feature));
    if (!choisis.length) throw new ErreurEdition(`aucun scénario pour la fonctionnalité « ${fonctionnalite} »`);
  }
  if (scenario) {
    choisis = choisis.filter((s) => designe(scenario, s.id));
    if (!choisis.length) throw new ErreurEdition(`scénario inconnu : « ${scenario} »`);
  }
  const { implementations, absentes } = await chargerImplementations(projet, modele);
  const moteur = creerMoteur(modele, { implementations, essai, ressources });
  moteur.reinitialiser();
  const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(creerApi(moteur)), scenarios: choisis, ressources });
  const echecs = bilan.resultats.filter((r) => !r.ok).map((r) => {
    const etape = r.etapes.find((e) => !e.ok);
    return {
      scenario: r.id,
      label: r.label,
      fonctionnalite: r.feature ?? null,
      ...(r.erreur ? { erreur: r.erreur } : {}),
      ...(etape ? { etape: { numero: etape.index, ...(etape.label ? { label: etape.label } : {}), action: etape.action, ...(etape.as ? { persona: etape.as } : {}) }, ecarts: etape.erreurs } : {}),
    };
  });
  const lignes = [`${bilan.total} scénario(s) joué(s) sur le moteur de référence : ${bilan.reussis} réussi(s), ${echecs.length} en échec.`];
  for (const e of echecs) {
    lignes.push(`✘ ${e.scenario} — ${e.label}`);
    if (e.erreur) lignes.push(`    ${e.erreur}`);
    if (e.etape) {
      lignes.push(`    étape ${e.etape.numero}${e.etape.label ? ` (${e.etape.label})` : ''} — ${e.etape.action}${e.etape.persona ? `, ${e.etape.persona}` : ''}`);
      for (const ecart of e.ecarts) lignes.push(`      ${ecart}`);
    }
  }
  if (absentes.length) lignes.push(`Parties à implémenter sans implémentation (comportement par défaut du mode essai) : ${absentes.join(', ')}.`);
  return {
    valide: true,
    joues: bilan.total,
    reussis: bilan.resultats.filter((r) => r.ok).map((r) => r.id),
    echecs,
    partiesAbsentes: absentes,
    bilan: lignes.join('\n'),
  };
}

export const estFichierScenarios = (fichier) => typeof fichier === 'string' && /(^|\/)modules\/[^/]+\/features\/[^/]+\/scenarios\.json$/.test(fichier);

/**
 * Contenu d'un fichier tel que l'IA peut le lire : sans les scénarios tenus à l'écart. Ni leur nom, ni
 * leur contenu, ni leur nombre : seulement le fait que le fichier en contient.
 */
export function masquerTenusAEcart(fichier, document, espace = null) {
  if (fichier === 'requirements.json' && espace) return masquerBesoin(document, idsTenusAEcart(espace));
  if (fichier === 'signoffs.json' && espace) return masquerApprobations(document, idsTenusAEcart(espace));
  if (!estFichierScenarios(fichier) || !Array.isArray(document?.scenarios)) return document;
  const ordinaires = document.scenarios.filter((s) => !s.holdout);
  if (ordinaires.length === document.scenarios.length) return document;
  return { ...document, scenarios: ordinaires, _tenusAEcart: 'ce fichier contient aussi des scénarios tenus à l\'écart, masqués' };
}

/**
 * Ressources masquées à l'IA (docs/conception-documents.md, section 9, « Assistant ») : celles que seuls des scénarios
 * tenus à l'écart citent, comme ces scénarios. Une ressource est citée par son chemin (depuis la racine du projet, ou
 * depuis son module dans un fichier du module : « templates/… », « data/files/… » ; par son seul nom pour un fichier
 * d'import d'essai, dans une étape import) ou par l'empreinte de son contenu
 * (image d'un spécimen dans un constat de document). Une ressource que rien ne cite n'est pas masquée.
 */
export function ressourcesMasquees(espace) {
  const masquees = new Set();
  const ressources = espace?.ressources ?? new Map();
  if (!ressources.size) return masquees;
  const cite = (valeur, cles) => {
    if (typeof valeur === 'string') return cles.has(valeur);
    if (Array.isArray(valeur)) return valeur.some((v) => cite(v, cles));
    if (valeur && typeof valeur === 'object') return Object.values(valeur).some((v) => cite(v, cles));
    return false;
  };
  for (const [rel, r] of ressources) {
    const module = /^modules\/([^/]+)\//.exec(rel)?.[1] ?? null;
    let ordinaire = false;
    let tenu = false;
    for (const [fichier, doc] of espace.fichiers) {
      const cles = new Set([rel, ...(r?.empreinte ? [r.empreinte] : [])]);
      if (module && fichier.startsWith(`modules/${module}/`)) cles.add(rel.slice(`modules/${module}/`.length));
      // Fichier d'import d'essai : une étape import le cite par son seul nom (docs/conception-reprise.md, section 12).
      if (/^modules\/[^/]+\/imports\/[^/]+$/.test(rel)) cles.add(rel.split('/').at(-1));
      if (estFichierScenarios(fichier) && Array.isArray(doc?.scenarios)) {
        for (const sc of doc.scenarios) if (cite(sc, cles)) { if (sc?.holdout) tenu = true; else ordinaire = true; }
        if (cite({ ...doc, scenarios: [] }, cles)) ordinaire = true;
      } else if (cite(doc, cles)) ordinaire = true;
      if (ordinaire) break;
    }
    if (tenu && !ordinaire) masquees.add(rel);
  }
  return masquees;
}

/** Identifiants qualifiés (« module:id ») des scénarios tenus à l'écart d'un espace. */
export function idsTenusAEcart(espace) {
  const ids = new Set();
  for (const [fichier, doc] of espace?.fichiers ?? []) {
    if (!estFichierScenarios(fichier) || !Array.isArray(doc?.scenarios)) continue;
    const module = fichier.split('/')[1];
    for (const s of doc.scenarios) if (s?.holdout) ids.add(`${module}:${s.id}`);
  }
  return ids;
}

/**
 * Approbations (signoffs.json) telles que l'IA peut les lire : une approbation faite à la fin d'un scénario tenu à
 * l'écart (le validateur le signale, scenario-tenu-a-l-ecart) garderait dans `values` l'état final de ce scénario
 * (noms, dates, issues) : elle est réduite à { scenario: « (tenu à l'écart) » }, ni son nom, ni son rendu.
 */
function masquerApprobations(document, tenus) {
  if (!tenus.size || !document?.documents || typeof document.documents !== 'object') return document;
  let masque = false;
  const documents = Object.fromEntries(Object.entries(document.documents).map(([ref, a]) => {
    if (!tenus.has(a?.scenario)) return [ref, a];
    masque = true;
    return [ref, { scenario: '(tenu à l\'écart)' }];
  }));
  return masque ? { ...document, documents } : document;
}

/**
 * Besoin (requirements.json) tel que l'IA peut le lire : les références aux scénarios tenus à l'écart
 * (verifiedBy des exigences et des hypothèses) sont retirées, leur nom aussi est caché.
 */
function masquerBesoin(document, tenus) {
  if (!tenus.size || !document || typeof document !== 'object') return document;
  let masque = false;
  const filtrer = (liste) => (liste ?? []).map((x) => {
    if (!Array.isArray(x?.verifiedBy) || !x.verifiedBy.some((id) => tenus.has(id))) return x;
    masque = true;
    return { ...x, verifiedBy: x.verifiedBy.filter((id) => !tenus.has(id)) };
  });
  const r = { ...document };
  if (Array.isArray(document.requirements)) r.requirements = filtrer(document.requirements);
  if (Array.isArray(document.assumptions)) r.assumptions = filtrer(document.assumptions);
  return masque ? { ...r, _tenusAEcart: 'des scénarios tenus à l\'écart vérifient aussi certaines exigences : leurs références sont masquées (elles restent dans le fichier)' } : document;
}

/** Rangs des scénarios tenus à l'écart, par fichier de scénarios d'un espace. */
function rangsTenusAEcart(espace) {
  const rangs = new Map();
  for (const [fichier, doc] of espace?.fichiers ?? []) {
    if (!estFichierScenarios(fichier) || !Array.isArray(doc?.scenarios)) continue;
    const indices = new Set(doc.scenarios.flatMap((s, i) => (s?.holdout ? [i] : [])));
    if (indices.size) rangs.set(fichier, indices);
  }
  return rangs;
}

const RANG = /^\/scenarios\/(\d+)(\/|$)/;
const surTenuAEcart = (rangs, fichier, chemin) => {
  const m = typeof chemin === 'string' ? RANG.exec(chemin) : null;
  return Boolean(m && rangs.get(fichier)?.has(Number(m[1])));
};

const ANOMALIE_MASQUEE = 'un scénario tenu à l\'écart ne correspond plus au modèle (détail masqué : l\'analyste le voit dans le studio ou par npm run valider)';

/** Identifiants courts et libellés des scénarios tenus à l'écart d'un ou plusieurs espaces. */
function marquesTenusAEcart(espaces) {
  const ids = new Set();
  const libelles = new Set();
  for (const espace of espaces) {
    for (const [fichier, doc] of espace?.fichiers ?? []) {
      if (!estFichierScenarios(fichier) || !Array.isArray(doc?.scenarios)) continue;
      for (const s of doc.scenarios) {
        if (!s?.holdout) continue;
        if (typeof s.id === 'string' && s.id) ids.add(s.id);
        if (typeof s.label === 'string' && s.label) libelles.add(s.label);
      }
    }
  }
  return { ids, libelles };
}

const echapperMotif = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Vrai si l'anomalie cite un scénario tenu à l'écart par son identifiant (mot entier, qualifié ou non) ou
 * son libellé, où que ce soit (message, lieu, chemin…) : par exemple une exigence de requirements.json dont
 * le verifiedBy vise un scénario tenu à l'écart supprimé.
 */
function citeTenuAEcart(anomalie, { ids, libelles }) {
  if (!ids.size && !libelles.size) return false;
  const texte = Object.values(anomalie ?? {}).filter((v) => typeof v === 'string').join('\n');
  for (const l of libelles) if (texte.includes(l)) return true;
  for (const id of ids) if (new RegExp(`(^|[^A-Za-z0-9_-])${echapperMotif(id)}($|[^A-Za-z0-9_-])`).test(texte)) return true;
  return false;
}

/**
 * Anomalies telles que l'IA (ou le relecteur d'une page de revue) peut les lire : celles qui portent sur un
 * scénario tenu à l'écart de `espace` (par leur lieu), ou qui en citent un de `espace` ou de `autres` (par
 * leur identifiant ou leur libellé : un scénario supprimé n'existe plus dans l'espace d'après), sont
 * remplacées par une seule mention générique par gravité (sans nom, contenu ni nombre).
 */
export function masquerAnomalies(anomalies, espace, autres = []) {
  if (!Array.isArray(anomalies)) return anomalies;
  const rangs = rangsTenusAEcart(espace);
  const marques = marquesTenusAEcart([espace, ...autres]);
  if (!rangs.size && !marques.ids.size && !marques.libelles.size) return anomalies;
  const sortie = [];
  const graves = new Set();
  for (const a of anomalies) {
    if (!surTenuAEcart(rangs, a.fichier, a.chemin) && !citeTenuAEcart(a, marques)) sortie.push(a);
    else if (!graves.has(a.gravite)) {
      graves.add(a.gravite);
      sortie.push({ gravite: a.gravite, code: 'scenario-tenu-a-ecart', message: ANOMALIE_MASQUEE });
    }
  }
  return sortie;
}

/**
 * Proposition telle que l'IA peut la lire : les changements, détails techniques et anomalies qui
 * portent sur des scénarios tenus à l'écart (un renommage les met à jour) sont masqués. `avant` est
 * l'espace d'origine, `apres` l'espace tel que la proposition le laisserait.
 */
export function masquerProposition(p, avant, apres) {
  const rangsAvant = rangsTenusAEcart(avant);
  const rangsApres = rangsTenusAEcart(apres);
  if (!rangsAvant.size && !rangsApres.size) return p;
  // (Les anomalies sont masquées en regardant les deux espaces : voir masquerAnomalies.)
  const surTenu = (fichier, chemin) => surTenuAEcart(rangsAvant, fichier, chemin) || surTenuAEcart(rangsApres, fichier, chemin);
  // « fichier /pointeur … » : une ligne du détail technique.
  const technique = (t) => {
    const m = /^(\S+) (\/\S*)/.exec(t);
    return !(m && surTenu(m[1], m[2]));
  };
  // Lieux décrits (« Scénario « … », étape n° 2 ») des scénarios tenus à l'écart, avant et après.
  const lieux = new Set();
  for (const [espace, rangs] of [[avant, rangsAvant], [apres, rangsApres]]) {
    for (const [fichier, indices] of rangs) for (const i of indices) lieux.add(decrireLieu(fichier, `/scenarios/${i}`, lecteurEspace(espace)));
  }
  const detail = (d) => ![...lieux].some((l) => d === l || d.startsWith(`${l},`));
  const lignes = (p.lignes ?? []).map((l) => {
    const changements = [];
    let masque = false;
    for (const c of l.changements ?? []) {
      const rangs = c.nature === 'suppression' ? rangsAvant : rangsApres;
      if (surTenuAEcart(rangs, c.fichier, c.chemin)) {
        if (!masque) changements.push({ nature: 'modification', bloc: 'scenarios', resume: 'Mise à jour de scénarios tenus à l\'écart (détail masqué).' });
        masque = true;
        continue;
      }
      const d = { ...c };
      if (Array.isArray(c.technique)) d.technique = c.technique.filter(technique);
      if (Array.isArray(c.details)) d.details = c.details.filter(detail);
      // Le compte des références d'un renommage ne dit pas combien de scénarios tenus à l'écart en portaient.
      if (c.nature === 'renommage' && Array.isArray(d.technique) && d.technique.length !== c.technique.length) {
        d.resume = c.resume.replace(/\(\d+ références? mises? à jour\)/, `(${pluriel(d.technique.length, 'référence mise à jour', 'références mises à jour')}, et des scénarios tenus à l'écart)`);
      }
      changements.push(d);
    }
    const sensibles = l.sensibles?.filter((x) => !x.tenu);
    return { ...l, changements, ...(sensibles ? { sensibles } : {}) };
  });
  return { ...p, lignes, introduites: masquerAnomalies(p.introduites, apres, [avant]), corrigees: masquerAnomalies(p.corrigees, avant, [apres]) };
}

/** Ce que l'assistant lit à la place d'une saisie qui porte sur un scénario tenu à l'écart. */
export const SAISIE_MASQUEE = 'saisie sur un scénario tenu à l\'écart (détail masqué)';

/** Vrai si une valeur d'une opération (à toute profondeur) désigne un des scénarios `ids` (« id » ou « module:id »). */
function designeUnScenario(valeur, ids) {
  if (typeof valeur === 'string') return ids.has(valeur);
  if (valeur && typeof valeur === 'object') return Object.values(valeur).some((v) => designeUnScenario(v, ids));
  return false;
}

/**
 * Résumés d'une saisie de l'analyste tels que l'IA peut les lire, d'après ses changements (comparer) entre `avant` et
 * `apres` : ceux qui portent sur un scénario tenu à l'écart avant ou après elle, ou qui en citent un, sont masqués.
 * Rend null quand rien n'est à masquer.
 */
export function resumesPourLAssistant(changements, avant, apres) {
  const marques = marquesTenusAEcart([avant, apres]);
  if (!marques.ids.size) return null;
  const visibles = changements.map((c) => {
    const [vu] = masquerProposition({ lignes: [{ changements: [c] }] }, avant, apres).lignes[0].changements;
    const cache = (vu.bloc === 'scenarios' && vu.resume !== c.resume) || citeTenuAEcart({ resume: vu.resume }, marques);
    return cache ? SAISIE_MASQUEE : vu.resume;
  });
  return visibles.every((r, i) => r === changements[i].resume) ? null : [...new Set(visibles)];
}

/**
 * Rend une fonction ligne du journal → résumés que l'IA peut lire dans l'état courant `espace` : ceux masqués à la
 * saisie le restent (la marque a pu être retirée depuis) ; une saisie faite avant que la marque soit posée se masque
 * aussi, par l'élément ou l'opération qui désigne le scénario, ou par son nom cité.
 */
export function lecteurDeSaisies(espace) {
  const marques = marquesTenusAEcart([espace]);
  const ids = new Set([...marques.ids, ...(espace ? idsTenusAEcart(espace) : [])]);
  return (l) => {
    const resumes = l.resumesAssistant ?? (l.resumes?.length ? l.resumes : [`modification de « ${l.libelle} »`]);
    if (!ids.size) return resumes;
    if (designeUnScenario([l.element, l.operation, l.suite], ids)) return [SAISIE_MASQUEE];
    return [...new Set(resumes.map((r) => (citeTenuAEcart({ resume: r }, marques) ? SAISIE_MASQUEE : r)))];
  };
}

/**
 * Refuse, pour l'assistant, une opération qui toucherait aux scénarios tenus à l'écart :
 * - une opération générique qui écrirait un fichier de scénarios par un pointeur (l'IA ne voit pas les
 *   scénarios tenus à l'écart, elle les écraserait ou se tromperait de rang) ; les opérations typées
 *   (ajouterScenario, modifierEtape…) servent à cela ;
 * - une opération sur un scénario tenu à l'écart (OPERATIONS_SUR_UN_SCENARIO) : refusée comme pour un scénario inconnu ;
 * - la marque « tenu à l'écart » posée ou retirée (modifierScenario) ;
 * - un scénario tenu à l'écart écrit par l'IA : c'est l'analyste qui les tient ;
 * - la confirmation ou le rejet d'une hypothèse du besoin : c'est une décision de l'analyste ;
 * - un lien d'exigence vers un scénario tenu à l'écart (lierExigence, delierExigence) : refusé comme pour un
 *   scénario inconnu, puisque l'IA ne le voit pas ;
 * - une hypothèse ajoutée au nom de l'analyste (ajouterHypothese, origine autre que « assistant ») : l'assistant
 *   prend ses hypothèses à son nom, et elles naissent « à confirmer » (docs/conception-edition-directe.md, section 15).
 */
export function verifierPourAssistant(entree, espace = null) {
  const tenus = new Set();
  for (const [fichier, doc] of espace?.fichiers ?? []) {
    if (!estFichierScenarios(fichier)) continue;
    const module = fichier.split('/')[1];
    for (const s of doc?.scenarios ?? []) if (s?.holdout) tenus.add(`${module}|${s.id}`);
  }
  (entree?.operations ?? []).forEach((operation, indice) => {
    if (['ajouter', 'remplacer', 'supprimer'].includes(operation?.op) && estFichierScenarios(operation.fichier)) {
      throw new ErreurEdition(`les scénarios ne s'écrivent pas par l'opération générique « ${operation.op} » : utilisez les opérations de scénario (ajouterScenario, modifierScenario, supprimerScenario, ajouterEtape, modifierEtape, deplacerEtape, retirerEtape)`, { operation, indice });
    }
    if (OPERATIONS_SUR_UN_SCENARIO.includes(operation?.op) && tenus.has(`${operation.module}|${operation.scenario}`)) {
      throw new ErreurEdition(`le scénario « ${operation.scenario} » n'existe pas dans le module « ${operation.module} »`, { operation, indice });
    }
    // Ressources et approbation des documents : à l'analyste seul (docs/conception-documents.md, section 11).
    if (OPERATIONS_DE_L_ANALYSTE.has(operation?.op)) {
      throw new ErreurEdition(operation.op === 'approuverDocument'
        ? 'seul l\'analyste approuve le rendu d\'un document (fiche du document, « Approuver ce rendu ») : l\'assistant peut seulement le lui proposer'
        : /Icone$/.test(operation.op) ? 'seul l\'analyste importe, change ou retire une icône du projet, depuis le studio : l\'assistant choisit parmi celles de la bibliothèque (noms Tabler) et du projet'
        : 'seul l\'analyste dépose ou retire une ressource (gabarit, logo, police, fichier d\'essai, fichier d\'import d\'essai), depuis le studio ou la commande deposer : l\'assistant peut citer une ressource déjà déposée', { operation, indice, code: 'reserve-a-l-analyste' });
    }
    if (['confirmerHypothese', 'rejeterHypothese'].includes(operation?.op)) {
      throw new ErreurEdition('seul l\'analyste confirme ou rejette une hypothèse (page « Besoin » du studio) : l\'assistant peut seulement la lui signaler', { operation, indice });
    }
    if (['lierExigence', 'delierExigence'].includes(operation?.op) && typeof operation.scenario === 'string') {
      const [module, id] = operation.scenario.split(':');
      if (tenus.has(`${module}|${id}`)) {
        throw new ErreurEdition(`le scénario « ${id} » n'existe pas dans le module « ${module} »`, { operation, indice, code: 'reference-inconnue' });
      }
    }
    if (operation?.op === 'ajouterHypothese' && (operation.origine ?? 'analyst') !== 'assistant') {
      throw new ErreurEdition('l\'assistant prend ses hypothèses à son nom : ajouterHypothese avec origine « assistant » ; elles naissent « à confirmer », et seul l\'analyste les confirme ou les rejette', { operation, indice, code: 'parametres-invalides' });
    }
    if (operation?.op === 'modifierScenario' && Object.hasOwn(operation.changements ?? {}, 'holdout')) {
      throw new ErreurEdition('seul l\'analyste met un scénario à l\'écart, ou l\'en retire', { operation, indice, code: 'reserve-a-l-analyste' });
    }
    if (operation?.op === 'ajouterScenario' && operation.scenario?.holdout) {
      throw new ErreurEdition('l\'assistant n\'écrit pas de scénario tenu à l\'écart (holdout) : c\'est l\'analyste qui les tient', { operation, indice });
    }
  });
  verifierBesoinPourAssistant(entree, espace);
}

/**
 * Les opérations génériques peuvent écrire requirements.json (l'assistant y rédige le besoin lors du
 * cadrage), et deux opérations typées en retirer une exigence ou une hypothèse : elles ne doivent ni confirmer une hypothèse, ni retirer une hypothèse confirmée, ni retirer
 * la référence d'une exigence à un scénario tenu à l'écart (l'IA ne la voit pas, voir masquerBesoin).
 */
function verifierBesoinPourAssistant(entree, espace) {
  const generiques = (entree?.operations ?? []).map((operation, indice) => ({ operation, indice }))
    .filter(({ operation }) => (['ajouter', 'remplacer', 'supprimer'].includes(operation?.op) && operation.fichier === 'requirements.json') || ['supprimerExigence', 'supprimerHypothese'].includes(operation?.op));
  if (!generiques.length || !espace) return;
  let apres;
  try {
    ({ espace: apres } = appliquerOperations(espace, entree.operations.map(({ pourquoi, hypothese, ...op }) => op)));
  } catch {
    return; // l'erreur d'application est rendue par la préparation de la proposition
  }
  const { operation, indice } = generiques[0];
  const avant = espace.fichiers.get('requirements.json') ?? {};
  const besoin = apres.fichiers.get('requirements.json') ?? {};
  // Confirmer ou rejeter est une décision de l'analyste : l'assistant ne la prend pas, ne la défait pas et
  // n'efface pas l'hypothèse qui la porte (ni son motif de rejet).
  const decidees = new Set(['confirmed', 'rejected']);
  const precedentes = new Map((avant.assumptions ?? []).map((h) => [h?.id, h]));
  for (const h of besoin.assumptions ?? []) {
    const a = precedentes.get(h?.id);
    if (decidees.has(h?.status) && a?.status !== h.status) {
      throw new ErreurEdition(`seul l'analyste confirme ou rejette une hypothèse (page « Besoin » du studio) : l'hypothèse ${h.id} doit rester « toConfirm »`, { operation, indice });
    }
    if (decidees.has(a?.status) && (h.status !== a.status || h.rejectionReason !== a.rejectionReason)) {
      throw new ErreurEdition(`l'hypothèse ${h.id} a été ${a.status === 'confirmed' ? 'confirmée' : 'rejetée'} par l'analyste : l'assistant ne revient pas sur cette décision`, { operation, indice });
    }
  }
  const restantes = new Set((besoin.assumptions ?? []).map((h) => h?.id));
  for (const [id, a] of precedentes) {
    if (decidees.has(a?.status) && !restantes.has(id)) throw new ErreurEdition(`l'hypothèse ${id} est ${a.status === 'confirmed' ? 'confirmée' : 'rejetée'} par l'analyste : l'assistant ne la retire pas`, { operation, indice });
  }
  const tenus = idsTenusAEcart(espace);
  if (!tenus.size) return;
  const references = (doc) => new Set([...(doc.requirements ?? []), ...(doc.assumptions ?? [])].flatMap((x) => (x?.verifiedBy ?? []).filter((r) => tenus.has(r)).map((r) => `${x.id}|${r}`)));
  const gardees = references(besoin);
  if ([...references(avant)].some((r) => !gardees.has(r))) {
    throw new ErreurEdition('cette écriture retirerait de requirements.json des références masquées (scénarios tenus à l\'écart) : modifiez les éléments un par un (ajouter avec « - » à la fin d\'une liste) plutôt que de remplacer une liste entière', { operation, indice });
  }
}
