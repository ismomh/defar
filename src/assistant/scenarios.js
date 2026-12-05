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
import { lecteurEspace } from '../lieux.js';
import { ErreurEdition } from '../edition.js';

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
    return { valide: false, erreurs: avecLieux(anomalies.filter((a) => a.gravite === 'erreur'), lecteurEspace(espace)), message: 'le projet est invalide : corrigez ses erreurs avant de jouer les scénarios' };
  }
  const { modele, essai } = resoudreProjet(projet);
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
  const moteur = creerMoteur(modele, { implementations, essai });
  moteur.reinitialiser();
  const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(creerApi(moteur)), scenarios: choisis });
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
    tenusAEcart: (essai.scenarios ?? []).length - ordinaires.length,
    bilan: lignes.join('\n'),
  };
}

const estFichierScenarios = (fichier) => typeof fichier === 'string' && /^modules\/[^/]+\/features\/[^/]+\/scenarios\.json$/.test(fichier);

/** Contenu d'un fichier tel que l'IA peut le lire : sans les scénarios tenus à l'écart. */
export function masquerTenusAEcart(fichier, document) {
  if (!estFichierScenarios(fichier) || !Array.isArray(document?.scenarios)) return document;
  const ordinaires = document.scenarios.filter((s) => !s.holdout);
  if (ordinaires.length === document.scenarios.length) return document;
  return { ...document, scenarios: ordinaires, _tenusAEcart: `${document.scenarios.length - ordinaires.length} scénario(s) tenu(s) à l'écart, masqué(s)` };
}

/**
 * Refuse, pour l'assistant, une opération générique qui écrirait un fichier de scénarios par un pointeur :
 * l'IA ne voit pas les scénarios tenus à l'écart, elle les écraserait ou se tromperait de rang. Les
 * opérations typées (ajouterScenario, ajouterEtape) servent à cela.
 */
export function verifierPourAssistant(entree) {
  (entree?.operations ?? []).forEach((operation, indice) => {
    if (['ajouter', 'remplacer', 'supprimer'].includes(operation?.op) && estFichierScenarios(operation.fichier)) {
      throw new ErreurEdition(`les scénarios ne s'écrivent pas par l'opération générique « ${operation.op} » : utilisez ajouterScenario ou ajouterEtape`, { operation, indice });
    }
  });
}
