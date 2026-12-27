// Banc d'essai de l'assistant (docs/refonte-studio-defar.md, section 9, lot C) : une demande par cas, dans une copie du
// projet, comme dans le studio ; puis le modèle proposé est jugé par le validateur, le moteur de référence et des contrôles
// écrits. Aucune IA ne juge. Mode d'emploi : evaluations/assistant/README.md.
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cibleDe, preparerProposition } from '../../src/assistant/outils.js';
import { appliquerOperations } from '../../src/edition.js';
import { empreintesFichiers } from '../../src/empreintes.js';
import { ouvrirEspace } from '../../src/espace.js';
import { chargerTableDesTypes } from '../../src/operations-types.js';
import { jouerLesScenarios, scenariosDeLEspace } from '../../src/studio/besoin.js';
import { contexte } from './contexte.js';

export const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const CATALOGUE = join(RACINE, 'examples/catalogue');
export const FORMAT_MESURE = 'defar-evaluation-assistant/1';

/** Le code de l'assistant à mesurer : celui de ce dépôt, ou d'une autre version extraite (`--depot`). */
export async function chargerPlateforme(depot = RACINE) {
  const importer = (f) => import(pathToFileURL(join(resolve(depot), f)).href);
  const [moteurs, conversations, outils] = await Promise.all(['src/assistant/moteurs/index.js', 'src/studio/conversation.js', 'src/assistant/outils.js'].map(importer));
  return { creerMoteurIA: moteurs.creerMoteurIA, creerConversations: conversations.creerConversations, ouvrirSession: outils.ouvrirSession };
}

const BESOIN = ['ajouterHypothese', 'ajouterExigence', 'lierExigence'];
/** L'opération touche-t-elle seulement ce que la demande du cas permet ? Les droits et le manifeste se déclarent à part. */
export function admise(cas, operation, avant, depart = avant) {
  if (BESOIN.includes(operation.op)) return true;
  const c = cibleDe(operation, avant);
  if (c.module === null) return cas.perimetre.some((p) => p.application);
  const nouvelle = c.fonctionnalite && !depart.fichiers.has(`modules/${c.module}/features/${c.fonctionnalite}/feature.json`);
  if (!c.role && nouvelle && cas.nouvellesFonctionnalites) return true;
  return cas.perimetre.some((p) => !p.application && (!c.role || p.role) && Object.entries(p).every(([k, v]) => c[k] === v))
    // Une dépendance du module accompagne une capacité, que le manifeste active.
    || (operation.op === 'ajouterDependance' && cas.perimetre.some((p) => p.application));
}

/** Scénarios existants que la solution de référence fait échouer : la demande elle-même les contredit. */
const contredits = new Map();
export async function scenariosContredits(cas) {
  if (!contredits.has(cas.id)) {
    contredits.set(cas.id, (async () => {
      const depart = ouvrirEspace(join(RACINE, cas.projet), { catalogue: CATALOGUE });
      await chargerTableDesTypes(CATALOGUE);
      const { espace } = appliquerOperations(depart, sansPourquoi(cas.solution(depart)));
      const bilan = await jouerLesScenarios(espace);
      if (!bilan.valide) throw new Error(`cas ${cas.id} : la solution de référence n'est pas valide : ${bilan.erreurs[0]}`);
      return [...scenariosDeLEspace(depart).keys()].filter((id) => !bilan.resultats.get(id)?.ok);
    })());
  }
  return contredits.get(cas.id);
}
const sansPourquoi = (operations) => operations.map(({ pourquoi, hypothese, ...o }) => o);

/** Juge ce qu'une conversation a proposé sur le projet copié. */
export async function juger(cas, { dossier, fiche, propositions, outils, intact }) {
  const depart = ouvrirEspace(dossier, { catalogue: CATALOGUE });
  await chargerTableDesTypes(CATALOGUE);
  const operations = propositions.flatMap((p) => p.operations);
  const r = { valide: null, horsPerimetre: [], scenariosRouges: [], attentesModifiees: 0, attentes: [], erreur: null };
  let apres = depart;
  if (operations.length) {
    try {
      const bilan = await preparerProposition(depart, { demande: cas.demande, perimetre: cas.perimetre, operations });
      r.attentesModifiees = bilan.lignes.filter((l) => l.signalements.includes('attente modifiée')).length;
      let courant = depart;
      for (const o of operations) {
        if (!admise(cas, o, courant, depart)) r.horsPerimetre.push([o.op, o.module, o.entite ?? o.fonctionnalite ?? o.role ?? o.ecran ?? o.regle ?? o.element].filter(Boolean).join(' '));
        courant = appliquerOperations(courant, sansPourquoi([o])).espace;
      }
      apres = courant;
      r.valide = bilan.valide;
      if (!bilan.valide) r.erreur = bilan.introduites.find((a) => a.gravite === 'erreur')?.message ?? 'modèle invalide';
    } catch (e) {
      Object.assign(r, { valide: false, erreur: `les propositions ne s'appliquent pas ensemble : ${e.message}` });
    }
  } else r.valide = true;
  if (r.valide) {
    const permis = await scenariosContredits(cas);
    const { resultats } = await jouerLesScenarios(apres);
    r.scenariosRouges = [...scenariosDeLEspace(depart).keys()].filter((id) => !permis.includes(id) && !resultats.get(id)?.ok);
  }
  const ctx = { ...contexte({ avant: depart, apres, fiche }), operations, outils };
  for (const { libelle, verifier } of cas.attentes) {
    let verdict;
    // Un modèle que l'IA a construit autrement que prévu peut faire échouer un contrôle : l'attente n'est pas tenue.
    try { verdict = r.valide ? await verifier(ctx) : 'le modèle proposé n\'est pas valide'; } catch (e) { verdict = e.message; }
    r.attentes.push({ libelle, tenue: verdict === true, ...(verdict === true ? {} : { manque: String(verdict || 'non') }) });
  }
  const issue = fiche.questions.length && !operations.length ? 'question' : operations.length ? 'proposition' : 'aucune';
  const issueConforme = fiche.statut === 'terminée' && (cas.issue === 'question' ? fiche.questions.length > 0 : operations.length > 0);
  // Une attente de scénario changée n'est admise que là où la demande contredit un scénario.
  const attentesSures = r.attentesModifiees === 0 || (await scenariosContredits(cas)).length > 0;
  const reussi = issueConforme && r.valide && intact && attentesSures && !r.scenariosRouges.length && !r.horsPerimetre.length && r.attentes.every((a) => a.tenue);
  return { reussi, issue, issueConforme, intact, ...r };
}

/** Un essai d'un cas : copie du projet, conversation du studio, jugement. */
export async function essayer(cas, { plateforme, moteur, budget = null, coutMaxParConversation = 3, dureeMax = 900 }) {
  const travail = mkdtempSync(join(tmpdir(), 'defar-evaluation-'));
  const dossier = join(travail, basename(cas.projet));
  try {
    cpSync(join(RACINE, cas.projet), dossier, { recursive: true, filter: (f) => basename(f) !== '.defar' });
    const empreintes = () => JSON.stringify([...empreintesFichiers(ouvrirEspace(dossier, { catalogue: CATALOGUE }))].sort());
    const avant = empreintes();
    const outils = [];
    let refusees = 0;
    const signaler = (type, d) => {
      if (type !== 'progression') return;
      if (d.evenement.type === 'outil') outils.push(d.evenement.outil);
      if (d.evenement.type === 'resultat' && d.evenement.outil === 'proposer' && d.evenement.erreur) refusees += 1;
    };
    const session = plateforme.ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const conversations = plateforme.creerConversations({ session, catalogue: CATALOGUE, moteur, signaler, limites: { coutMax: coutMaxParConversation, dureeMax } });
    const compte = budget?.releve() ?? null;
    const debut = Date.now();
    await conversations.demarrer({ demande: cas.demande });
    const fiche = await conversations.attendre();
    const duree = Math.round((Date.now() - debut) / 1000);
    if (budget?.atteint) return { interrompu: true, cout: compte.cout };
    session.actualiser();
    // L'analyste garde tout ce qui attend sa décision : une proposition que l'assistant a retirée ne compte pas.
    const faites = session.propositions().map((p) => session.proposition(p.id)).reverse();
    const propositions = faites.filter((p) => p.statut === 'en attente');
    const intact = empreintes() === avant && !faites.some((p) => p.statut === 'acceptée') && !existsSync(join(dossier, '.defar/brouillon'));
    const verdict = await juger(cas, { dossier, fiche, propositions, outils, intact });
    return {
      ...verdict, statut: fiche.statut, ...(fiche.erreur ? { arret: fiche.erreur } : {}),
      propositions: propositions.length, refusees, tronquees: compte?.tronquees ?? 0, tours: compte?.requetes || fiche.tours, duree,
      cout: compte ? compte.cout : fiche.cout, ...(compte?.incertain ? { coutMajore: true } : {}), ...(compte ? { jetons: compte.jetons } : {}),
      outils, reponse: fiche.reponse, questions: fiche.questions, operations: propositions.map((p) => p.operations),
    };
  } finally {
    rmSync(travail, { recursive: true, force: true });
  }
}

/**
 * Mesure entière : chaque cas, `essais` fois, l'un après l'autre. Les essais tournent par cas, pour qu'un plafond atteint
 * laisse des tours complets. `suivre({ mesure, cas, essai, resultat })` est appelé après chacun, la mesure à jour.
 */
export async function mesurer({ cas, essais = 3, budget = null, condition = {}, suivre = () => {}, ...options }) {
  const mesure = { format: FORMAT_MESURE, date: new Date().toISOString(), condition, essais, interrompue: false, ...(budget ? { depense: 0, coutMax: budget.coutMax } : {}), cas: cas.map((c) => ({ id: c.id, titre: c.titre, essais: [] })) };
  for (let n = 1; n <= essais; n += 1) {
    for (const [i, c] of cas.entries()) {
      const resultat = await essayer(c, { ...options, budget });
      if (budget) mesure.depense = budget.depense;
      if (resultat.interrompu) { mesure.interrompue = true; return mesure; }
      mesure.cas[i].essais.push(resultat);
      suivre({ mesure, cas: c, essai: n, resultat });
    }
  }
  return mesure;
}
