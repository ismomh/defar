// Chaîne de fabrication (docs/fabrication.md) : un programme ordinaire, sans IA, qui mène un projet du
// modèle à l'application vérifiée et écrit le bon de livraison. Chaque rang est un contrôle ; un rang
// non exécuté compte comme non vérifié, et le bon le dit.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { chargerProjet } from '../projet.js';
import { verifierProjet } from '../validateur.js';
import { resoudreProjet } from '../resolution.js';
import { creerMoteur } from '../execution/moteur.js';
import { creerApi } from '../execution/api.js';
import { chargerImplementations } from '../execution/implementations.js';
import { jouerScenarios, transportHttp, transportLocal } from '../execution/scenarios.js';
import { chargerCible, cibleDeReference, fichiersDeLIlot } from './cibles.js';
import { jouerControles } from './controles.js';
import { bonEnMarkdown } from './bon.js';
import { decrirePrimitives, variablesDuService } from './bon-primitives.js';
import { decrireCapacites } from './bon-capacites.js';
import { decrireParametres } from './bon-parametres.js';
import { decrireCloisonnement } from './bon-cloisonnement.js';
import { HORS_CHAMP_ENVOI, HORS_CHAMP_REMISE, decrireCourriels } from './bon-courriels.js';
import { decrireHistorique } from './bon-historique.js';
import { decrireJournal } from './bon-journal.js';
import { decrireActionsGroupees } from './bon-actions-groupees.js';
import { decrireRemplacements } from './bon-remplacements.js';
import { decrireDocuments } from './bon-documents.js';
import { decrireReprise } from './bon-reprise.js';
import { decrireMiseAJour } from './bon-mise-a-jour.js';
import { reserveDeRelecture } from './relecture-des-parties.js';
import { jouerMiseAJour } from '../mise-a-jour/scenarios.js';
import { lecteurDeProjet } from '../approbation.js';
import { controlesDeLExigence, couvertureExigence } from '../tracabilite.js';
import { ouvrirEspace } from '../espace.js';
import { chargerTableDesTypes } from '../operations-types.js';
import { phrasesDuProjet } from '../phrases-primitives.js';

export const FORMAT_BON = 'defar-bon/1';

export const RANGS = [
  { rang: 0, titre: 'Modèle valide' },
  { rang: 1, titre: 'Scénarios sur l\'exécution de référence' },
  { rang: 2, titre: 'Assemblage, construction et démarrage de l\'application' },
  { rang: 3, titre: 'Scénarios rejoués par l\'API de l\'application' },
  { rang: 4, titre: 'Contrôles dérivés du modèle' },
  { rang: 5, titre: 'Parties à implémenter' },
];

const HORS_CHAMP = [
  'Performances et tenue en charge.',
  'Sécurité de l\'infrastructure et configuration réelle du fournisseur d\'identité (les contrôles se font en mode essai).',
  'Rendu des écrans dans le navigateur : il est vérifié par les tests de l\'interface générique, une fois pour toutes les applications.',
  HORS_CHAMP_ENVOI,
  'Contraintes que ni un scénario ni un contrôle dérivé n\'exerce (formes de texte, bornes de dates, contraintes entre attributs).',
];

const empreinte = (texte) => createHash('sha256').update(texte).digest('hex');
const versionDeLaFabrique = () => JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;

/** Les échecs d'un bilan de scénarios, en clair. */
function echecsDeScenarios(bilan) {
  return bilan.resultats.filter((r) => !r.ok).map((r) => {
    const etape = r.etapes.find((e) => !e.ok);
    const ou = etape ? `étape ${etape.index}${etape.label ? ` (${etape.label})` : ''} : ${etape.erreurs.join(' ; ')}` : r.erreur ?? 'scénario interrompu';
    return `${r.id} — ${ou}`;
  });
}

/**
 * Fabrique et vérifie une application.
 * @param {object} options
 * @param {string} options.dossierProjet dossier du projet (app.json)
 * @param {string} [options.catalogue] dossier du catalogue de modules
 * @param {string} [options.cible] nom de la cible (« reference » par défaut : rien n'est construit)
 * @param {string} [options.sortie] dossier où l'application est assemblée et le bon écrit
 * @param {number} [options.jusquA] dernier rang à exécuter (5 par défaut)
 * @param {(evenement: object) => void} [options.suivre] reçoit l'avancement ({ rang, titre, statut, resume })
 * @param {() => Date} [options.maintenant] horloge (pour les essais)
 * @returns {Promise<object>} le bon de livraison (format « defar-bon/1 »)
 */
export async function fabriquer({ dossierProjet, catalogue, cible: nomCible = cibleDeReference.nom, sortie = null, jusquA = 5, suivre = () => {}, maintenant = () => new Date() }) {
  const bon = {
    format: FORMAT_BON,
    date: maintenant().toISOString(),
    fabrique: { nom: 'defar', version: versionDeLaFabrique() },
    application: null,
    modele: null,
    cible: { nom: nomCible, description: null },
    rangs: [],
    ilots: [],
    reserves: [],
    horsChamp: [...HORS_CHAMP],
    verdict: 'non conforme',
  };
  let arret = null; // raison pour laquelle les rangs suivants ne sont pas exécutés

  /** Exécute un rang : fn rend { ok, resume, echecs?, details? }. */
  const rang = async (numero, fn) => {
    const { titre } = RANGS[numero];
    if (numero > jusquA) { bon.rangs.push({ rang: numero, titre, statut: 'non exécuté', resume: 'non demandé' }); return false; }
    if (arret) { bon.rangs.push({ rang: numero, titre, statut: 'non exécuté', resume: arret }); return false; }
    suivre({ rang: numero, titre, statut: 'en cours' });
    const debut = performance.now();
    let resultat;
    try {
      resultat = await fn();
    } catch (e) {
      resultat = { ok: false, resume: e.message, echecs: [e.message] };
    }
    const ligne = {
      rang: numero,
      titre,
      statut: resultat.ok ? 'réussi' : 'échoué',
      resume: resultat.resume,
      duree: Math.round(performance.now() - debut),
      ...(resultat.echecs?.length ? { echecs: resultat.echecs } : {}),
      ...(resultat.details ? { details: resultat.details } : {}),
    };
    bon.rangs.push(ligne);
    suivre(ligne);
    return resultat.ok;
  };

  let projet; let modele; let essai; let ressources; let cible; let application = null; let bilanCible = null; let nonImplementes = null;
  let controles = []; // rang 4, pour les exigences
  let misesAJour = { resultats: [] };
  let implementationsDeReference = null; let bilanReference = null; let releveDuProjet = null;
  // Ce qui vient d'un module du catalogue et que ce projet ne revérifie pas, par module.
  const catalogue_ = new Map();
  const duCatalogue = (module) => projet?.modules.get(module)?.origine !== 'local';
  const nonReverifies = (module) => {
    if (!catalogue_.has(module)) catalogue_.set(module, { fonctionnalites: [], parties: [] });
    return catalogue_.get(module);
  };

  // Rang 0 — le modèle est valide.
  const valide = await rang(0, async () => {
    projet = await chargerProjet(dossierProjet, { catalogue });
    const { valide: ok, anomalies, releve } = verifierProjet(projet);
    releveDuProjet = releve;
    const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
    const avertissements = anomalies.filter((a) => a.gravite !== 'erreur');
    bon.application = projet.app ? { name: projet.app.name, label: projet.app.label, version: projet.app.version } : null;
    // Une exigence sans scénario est reprise, avec son verdict, dans la section « Exigences » du bon.
    for (const a of avertissements.filter((x) => x.code !== 'exigence-sans-scenario')) bon.reserves.push(`Avertissement du validateur (${a.code}) — ${a.fichier}${a.chemin ? ` ${a.chemin}` : ''} : ${a.message}`);
    // Capacités activables (docs/conception-capacites.md, section 10) : le relevé passe au bon. Une notion sans
    // effet est une réserve, par lieu ; une notion bloquante est une erreur (notion-differee), qui fait échouer le rang.
    if (projet.app) {
      const capacites = decrireCapacites({ releve, projet });
      bon.capacites = capacites.capacites;
      bon.differees = capacites.differees;
      bon.reserves.push(...capacites.reserves);
      bon.horsChamp.push(...capacites.horsChamp);
    }
    if (!ok) return { ok: false, resume: `${erreurs.length} erreur(s)`, echecs: erreurs.map((a) => `${a.fichier}${a.chemin ? ` ${a.chemin}` : ''} : ${a.message} (${a.code})`) };
    ({ modele, essai, ressources } = resoudreProjet(projet));
    const texte = JSON.stringify(modele);
    bon.modele = {
      format: modele.format,
      empreinte: empreinte(texte),
      entites: Object.keys(modele.entities).length,
      ecrans: Object.keys(modele.screens).length,
      regles: Object.values(modele.rules).filter((r) => !r.platform).length,
      workflows: modele.workflows.length,
      scenarios: essai.scenarios.length,
      partiesAImplementer: modele.toImplement.length,
      // Primitives d'exécution (defar-modele/2) : seulement quand le modèle en requiert.
      ...(modele.capabilities ? { capacites: modele.capabilities, minuteurs: (modele.timers ?? []).length, services: Object.keys(modele.services ?? {}).length } : {}),
    };
    return { ok: true, resume: `aucune erreur, ${avertissements.length} avertissement(s)` };
  });
  if (!valide) arret = 'le modèle est invalide';

  // Rang 1 — les scénarios passent sur l'exécution de référence : le modèle dit bien ce que l'analyste attend.
  if (!await rang(1, async () => {
    if (!essai.scenarios.length) return { ok: false, resume: 'aucun scénario', echecs: ['le projet ne décrit aucun scénario : rien ne dit ce que l\'application doit faire'] };
    const { implementations, absentes } = await chargerImplementations(projet, modele);
    implementationsDeReference = implementations;
    const moteur = creerMoteur(modele, { implementations, essai, ressources });
    moteur.reinitialiser();
    const bilan = await jouerScenarios({ modele, essai, transport: transportLocal(creerApi(moteur)), ressources });
    bilanReference = bilan;
    const echecs = echecsDeScenarios(bilan);
    for (const element of absentes) echecs.push(`partie à implémenter sans implémentation de référence : ${element}`);
    return { ok: bilan.ok && !absentes.length, resume: `${bilan.reussis} scénario(s) sur ${bilan.total}`, echecs };
  }) && !arret) arret = 'les scénarios échouent sur l\'exécution de référence';

  // Rang 2 — l'application réelle est assemblée, construite et démarrée.
  if (!await rang(2, async () => {
    cible = await chargerCible(nomCible);
    bon.cible.description = cible.description ?? null;
    // Capacités requises par le modèle (defar-modele/2) : la cible doit toutes les exécuter, sinon rien
    // n'est assemblé (docs/conception-primitives.md, section 5.2). Une cible qui n'en déclare aucune
    // n'exécute que defar-modele/1.
    if (modele.capabilities) {
      const sait = new Set(cible.capacites ?? []);
      bon.cible.capacites = [...sait].sort();
      const manquantes = modele.capabilities.filter((c) => !sait.has(c));
      if (manquantes.length) {
        throw new Error(`la cible ${cible.nom} ne sait pas exécuter ${manquantes.join(', ')} : capacité${manquantes.length > 1 ? 's' : ''} requise${manquantes.length > 1 ? 's' : ''} par le modèle (${modele.format}) ; rien n'est assemblé`);
      }
    }
    if (cible.nom !== cibleDeReference.nom && !sortie) throw new Error('un dossier de sortie est nécessaire pour assembler l\'application (--sortie)');
    const etapes = {};
    const chrono = async (nom, fn) => { const t = performance.now(); const r = await fn(); etapes[nom] = Math.round(performance.now() - t); return r; };
    const dossier = sortie ? join(sortie, 'application') : null;
    const assemble = sortie ? await chrono('assemblage', () => cible.assembler({ dossierProjet, catalogue, sortie: dossier, essai: true })) : { dossier: null };
    // Migration de la base de production qui attend une décision humaine (« À DÉCIDER ») : l'application livrée ne
    // la passera pas telle quelle ; le bon le dit (docs/fabrication.md, contrat des cibles).
    const aDecider = assemble.migration?.aDecider ?? [];
    if (aDecider.length) {
      const fichier = assemble.migration.fichier ? `${basename(assemble.migration.fichier)} : ` : '';
      for (const d of aDecider) {
        const ou = /^V\d+__\S+\.sql : /.test(d) ? '' : fichier; // une cible peut nommer elle-même le fichier de chaque décision
        bon.reserves.push(`Migration de la base de production : décision « À DÉCIDER » en attente, à trancher avant de livrer — ${ou}${d}`);
      }
    }
    const construit = await chrono('construction', () => cible.construire({ dossier: assemble.dossier }));
    const voies = await chrono('refus', () => refusAvecAdresse({ cible, modele, dossier: assemble.dossier, dossierProjet, catalogue }));
    application = await chrono('demarrage', () => cible.demarrer({ dossier: assemble.dossier, dossierProjet, catalogue, port: 0, essai: true }));
    if (!voies.length) delete etapes.refus;
    return {
      ok: true,
      resume: `application ${cible.nom} démarrée en mode essai${voies.length ? ` ; elle refuse de démarrer avec l'adresse d'un service (voie${voies.length > 1 ? 's' : ''} ${voies.join(', ')})` : ''}`,
      details: {
        durees: etapes,
        ...(construit?.artefact ? { artefact: sortie ? relative(sortie, construit.artefact) : construit.artefact } : {}),
        ...(voies.length ? { refusAvecAdresse: voies } : {}),
      },
    };
  }) && !arret) arret = 'l\'application n\'a pas pu être assemblée, construite ou démarrée';

  try {
    // Rang 3 — les mêmes scénarios, en boîte noire, par l'API de l'application.
    await rang(3, async () => {
      bilanCible = await jouerScenarios({ modele, essai, transport: transportHttp(application.url), historique: cible.historique === true, courriels: cible.courriels === true, ressources });
      if (bilanCible.historiqueNonRejoue) {
        bon.reserves.push(`Historique : ${bilanCible.historiqueNonRejoue} constat(s) history des scénarios non rejoué(s) sur la cible « ${cible.nom} », qui ne déclare pas servir l'historique des actes du cycle de vie (contrat \`historique\` des cibles) ; ils sont vérifiés par la référence au rang 1.`);
      }
      if (bilanCible.courrielsNonRejoues) {
        bon.reserves.push(`Courriels : ${bilanCible.courrielsNonRejoues} constat(s) emailed des scénarios non rejoué(s) sur la cible « ${cible.nom} », qui ne déclare pas envoyer les courriels (contrat \`courriels\` des cibles) ; ils sont vérifiés par la référence au rang 1.`);
      }
      // Scénarios à cheval sur la version en service et celle-ci (releases/scenarios.json), sur une base à eux.
      misesAJour = await jouerMiseAJour({ cible, dossierProjet, catalogue, sortie: sortie && join(sortie, 'mise-a-jour'), modele, essai, ressources, transport: transportHttp });
      const n = misesAJour.resultats.length;
      const reussis = misesAJour.resultats.filter((r) => r.ok).length;
      return {
        ok: bilanCible.ok && reussis === n,
        resume: `${bilanCible.reussis} scénario(s) sur ${bilanCible.total}${n ? `, ${reussis} scénario(s) de mise à jour sur ${n}` : ''}`,
        echecs: [...echecsDeScenarios(bilanCible), ...echecsDeScenarios(misesAJour)],
      };
    });

    // Rang 4 — ce que le modèle implique sans qu'un analyste l'écrive.
    await rang(4, async () => {
      // Pour une vraie cible, l'exécution de référence du même modèle sert en plus d'oracle (famille « reference »).
      let oracle = null;
      if (cible.nom !== cibleDeReference.nom) {
        const moteur = creerMoteur(modele, { implementations: implementationsDeReference, essai, ressources });
        moteur.reinitialiser();
        oracle = transportLocal(creerApi(moteur));
      }
      const bilan = await jouerControles({ modele, essai, transport: transportHttp(application.url), oracle, ressources });
      controles = bilan.controles;
      return {
        ok: bilan.ok,
        resume: `${bilan.reussis} contrôle(s) sur ${bilan.total}`,
        echecs: bilan.controles.filter((c) => !c.ok).map((c) => `${c.description}${c.detail ? ` — ${c.detail}` : ''}`),
        details: { familles: bilan.familles },
      };
    });

    // Rang 5 — chaque partie à implémenter est présente et vérifiée par des scénarios, dont des scénarios tenus à l'écart.
    await rang(5, async () => {
      if (!bilanCible) throw new Error('les scénarios n\'ont pas été rejoués sur l\'application');
      const r = await transportHttp(application.url)('GET', '/api/essai/non-implementes');
      if (r.status !== 200) throw new Error(`l'application ne dit pas quelles parties à implémenter lui manquent (${r.status})`);
      nonImplementes = new Set((r.corps.items ?? []).map((x) => x.element));
      const echecs = [];
      for (const partie of modele.toImplement) {
        const { integree, fichiers } = fichiersDeLIlot(projet, partie.element, cible);
        const couvrent = bilanCible.resultats.filter((s) => s.covers.includes(partie.element));
        const ordinaires = couvrent.filter((s) => !s.holdout);
        const ecartes = couvrent.filter((s) => s.holdout);
        const absente = nonImplementes.has(partie.element);
        let verdict;
        if (absente) verdict = 'absente';
        else if (couvrent.some((s) => !s.ok)) verdict = 'échouée';
        else if (integree) verdict = 'fournie par la plateforme';
        else if (!couvrent.length) verdict = 'sans scénario';
        else if (!ecartes.length) verdict = 'sans scénario tenu à l\'écart';
        else verdict = 'vérifiée';
        const provenance = fichiers.length ? lireProvenance(fichiers[0], partie.element) : null;
        const empreintes = fichiers.map((f) => ({ fichier: relative(dossierProjet, f), empreinte: empreinte(readFileSync(f)) }));
        // Ce bon tient lieu de relecture : une implémentation retouchée après coup, sans trace, doit se voir.
        if (provenance?.empreinte && !empreintes.some((f) => f.empreinte === provenance.empreinte)) {
          bon.reserves.push(`L'implémentation de ${partie.element} a changé depuis ce que consigne sa provenance (${provenance.auteur ?? 'auteur inconnu'}${provenance.date ? `, ${provenance.date.slice(0, 10)}` : ''}) : qui l'a modifiée n'est pas consigné.`);
        }
        const aRelire = integree ? null : reserveDeRelecture(partie, provenance, empreintes);
        if (aRelire) bon.reserves.push(aRelire);
        bon.ilots.push({
          element: partie.element,
          usage: partie.usage,
          description: partie.description ?? null,
          fichiers: empreintes,
          ...(provenance ? { provenance } : {}),
          scenarios: ordinaires.map((s) => ({ id: s.id, ok: s.ok })),
          scenariosEcartes: ecartes.map((s) => ({ id: s.id, ok: s.ok })),
          verdict,
        });
        if (verdict === 'absente') echecs.push(`${partie.element} : aucune implémentation pour la cible ${cible.nom}`);
        if (verdict === 'échouée') echecs.push(`${partie.element} : ${couvrent.filter((s) => !s.ok).map((s) => s.id).join(', ')} en échec`);
        // Un module du catalogue se vérifie à sa publication, par ses propres scénarios : ici, on le constate seulement.
        if (duCatalogue(partie.module)) {
          if (verdict.startsWith('sans scénario')) nonReverifies(partie.module).parties.push(partie.element);
        } else if (verdict === 'sans scénario') bon.reserves.push(`La partie à implémenter ${partie.element} n'est vérifiée par aucun scénario.`);
        else if (verdict === 'sans scénario tenu à l\'écart') bon.reserves.push(`La partie à implémenter ${partie.element} n'a pas de scénario tenu à l'écart : rien ne la vérifie indépendamment de qui l'a écrite.`);
      }
      const verifiees = bon.ilots.filter((i) => ['vérifiée', 'fournie par la plateforme'].includes(i.verdict)).length;
      return { ok: echecs.length === 0, resume: `${verifiees} partie(s) vérifiée(s) sur ${modele.toImplement.length}`, echecs };
    });
  } finally {
    if (application) await application.arreter();
  }

  // Réserves qui tiennent au projet lui-même.
  if (modele && essai) {
    const couvertes = new Set(essai.scenarios.map((s) => s.feature));
    for (const [ref, f] of Object.entries(modele.features)) {
      if (couvertes.has(ref)) continue;
      if (duCatalogue(f.module)) nonReverifies(f.module).fonctionnalites.push(f.label);
      else bon.reserves.push(`La fonctionnalité « ${f.label} » (${ref}) n'a aucun scénario.`);
    }
    for (const [module, n] of catalogue_) {
      const quoi = [
        n.fonctionnalites.length ? `fonctionnalité(s) sans scénario dans ce projet : ${n.fonctionnalites.join(', ')}` : null,
        n.parties.length ? `partie(s) à implémenter que les scénarios du projet ne déclarent pas couvrir : ${n.parties.join(', ')}` : null,
      ].filter(Boolean).join(' ; ');
      bon.reserves.push(`Module du catalogue « ${module} » : il se vérifie à sa publication dans le catalogue, pas ici — ${quoi}.`);
    }
    // Primitives d'exécution : section « Services et traitements planifiés », réserves, hors du champ.
    // Les phrases du studio (section 9.4) : celles des types (resumer) et des abonnements, sur le modèle source.
    const phrases = (modele.timers?.length || Object.keys(modele.services ?? {}).length)
      ? phrasesDuProjet(ouvrirEspace(dossierProjet, { catalogue }), await chargerTableDesTypes(catalogue))
      : null;
    const primitives = decrirePrimitives({ modele, essai, projet, phrases });
    if (primitives.section) bon.primitives = primitives.section;
    bon.reserves.push(...primitives.reserves);
    bon.horsChamp.push(...primitives.horsChamp);
    // Paramètres applicatifs (docs/conception-parametres.md, section 11) : section, réserves, hors du champ.
    const parametres = decrireParametres({ modele, essai, releve: releveDuProjet });
    if (parametres.section) bon.parametres = parametres.section;
    bon.reserves.push(...parametres.reserves);
    bon.horsChamp.push(...parametres.horsChamp);
    // Cloisonnement par structure (docs/conception-cloisonnement.md, décision 5, sections 6, 10 et 13).
    const cloisonnement = decrireCloisonnement({ modele });
    if (cloisonnement.section) bon.cloisonnement = cloisonnement.section;
    bon.reserves.push(...cloisonnement.reserves);
    bon.horsChamp.push(...cloisonnement.horsChamp);
    // Historique des actes (docs/conception-documents.md, section 10) : ligne fixe dès qu'une entité a un cycle de vie.
    const historique = decrireHistorique({ modele });
    if (historique.section) bon.historique = historique.section;
    // Journal des modifications (docs/conception-journal-probant.md) : objets suivis, qui le lit, deux lignes fixes.
    const journal = decrireJournal({ modele });
    if (journal.section) bon.journal = journal.section;
    // Décisions permises sur plusieurs dossiers à la fois (docs/conception-actions-groupees.md, M1).
    const groupees = decrireActionsGroupees({ modele });
    if (groupees.section) bon.actionsGroupees = groupees.section;
    // Remplacements d'un approbateur absent (docs/conception-remplacements.md, section 7).
    const remplacements = decrireRemplacements({ modele, essai });
    if (remplacements.section) bon.remplacements = remplacements.section;
    bon.reserves.push(...remplacements.reserves);
    // Courriels (docs/conception-courriels.md, section 7) : section, réserves ; hors du champ, la remise.
    // Chaîne arrêtée avant le rang 2 : la cible n'est pas chargée, le bon ne dit pas si elle envoie.
    const cibleEnvoie = cible ? cible.courriels === true && nomCible !== cibleDeReference.nom : null;
    const courriels = decrireCourriels({ modele, essai, envoie: cibleEnvoie });
    if (courriels.section) bon.courriels = courriels.section;
    if (courriels.section && cibleEnvoie) bon.horsChamp = bon.horsChamp.map((h) => (h === HORS_CHAMP_ENVOI ? HORS_CHAMP_REMISE : h));
    bon.reserves.push(...courriels.reserves);
    // Documents d'un enregistrement (docs/conception-documents.md, décision 9, section 10) : section, approbations
    // recalculées (empreintes, puis rejeu du scénario de chaque approbation sur la référence), lignes fixes.
    if (Object.keys(modele.documents ?? {}).length) {
      const implementations = implementationsDeReference ?? (await chargerImplementations(projet, modele)).implementations;
      const documents = await decrireDocuments({ modele, lecteur: lecteurDeProjet(projet), execution: { modele, essai, ressources, implementations } });
      bon.documents = documents.section;
      bon.reserves.push(...documents.reserves);
      bon.horsChamp.push(...documents.horsChamp);
    }
    // Reprise de données (docs/conception-reprise.md, section 12) : section, réserves, lignes fixes, hors du champ.
    const reprise = decrireReprise({ modele, essai });
    if (reprise.section) bon.reprise = reprise.section;
    bon.reserves.push(...reprise.reserves);
    bon.horsChamp.push(...reprise.horsChamp);
    // Mise à jour de la version en service (docs/conception-mise-a-jour.md, M11) : section, réserves, hors du champ.
    const miseAJour = decrireMiseAJour({ dossierProjet, catalogue, modele, scenarios: misesAJour });
    if (miseAJour.section) bon.miseAJour = miseAJour.section;
    bon.reserves.push(...miseAJour.reserves);
    bon.horsChamp.push(...miseAJour.horsChamp);
    tracerLeBesoin(bon, projet, bilanCible ?? bilanReference, bilanCible ? 3 : 1, { controles, modele });
    if (nomCible === cibleDeReference.nom) bon.reserves.push('Cible « reference » : aucune application de production n\'a été fabriquée ; ce bon vaut pour le modèle et son aperçu.');
  }

  const executes = bon.rangs.filter((r) => r.statut !== 'non exécuté');
  if (executes.some((r) => r.statut === 'échoué')) bon.verdict = 'non conforme';
  else if (executes.length < RANGS.length) bon.verdict = 'incomplet';
  else bon.verdict = bon.reserves.length ? 'conforme avec réserves' : 'conforme';

  if (sortie) {
    mkdirSync(sortie, { recursive: true });
    writeFileSync(join(sortie, 'bon-de-livraison.json'), `${JSON.stringify(bon, null, 2)}\n`);
    writeFileSync(join(sortie, 'bon-de-livraison.md'), bonEnMarkdown(bon));
  }
  return bon;
}

/** Adresse factice d'un service, donnée à une application à l'essai qui doit refuser de démarrer. */
export const ADRESSE_FACTICE = 'https://service-factice.invalid';

/** Valeur factice d'une variable de configuration obligatoire autre que l'adresse (jeton, clé, identifiants). */
const valeurFactice = (nom) => (/__JETON_URL$/.test(nom) ? 'https://jeton-factice.invalid' : 'valeur-factice');

/**
 * À l'essai, une application n'appelle jamais un vrai service (docs/conception-primitives.md, section
 * 8.7) : démarrée avec l'adresse d'un service du modèle, fournie par chacune des voies de configuration
 * que déclare la cible, elle doit refuser de démarrer en nommant la variable. Pour que ce refus ne puisse
 * avoir aucune autre cause (port occupé, configuration de production incomplète), chaque voie est jouée
 * deux fois avec une configuration complète et factice : les secrets obligatoires seuls d'abord, avec
 * lesquels l'application doit démarrer (puis elle est arrêtée) ; les mêmes avec l'adresse ensuite, qu'elle
 * doit refuser en nommant la variable de l'adresse. Rend les voies vérifiées (aucune pour un modèle sans
 * service) ; lève si une voie manque ou si l'un des deux démarrages ne se passe pas comme attendu.
 */
async function refusAvecAdresse({ cible, modele, dossier, dossierProjet, catalogue }) {
  const services = Object.values(modele.services ?? {});
  if (!services.length) return [];
  const voies = cible.voiesDeConfiguration ?? [];
  if (!voies.length) throw new Error(`la cible ${cible.nom} ne déclare aucune voie de configuration (voiesDeConfiguration) : son refus de démarrer à l'essai avec l'adresse d'un service n'est pas vérifiable`);
  const adresses = Object.fromEntries(services.map((s) => [`${s.config}__URL`, ADRESSE_FACTICE]));
  const secrets = Object.fromEntries(services.flatMap((s) => variablesDuService(s))
    .filter((v) => v.obligatoire && !Object.hasOwn(adresses, v.nom)).map((v) => [v.nom, valeurFactice(v.nom)]));
  const noms = Object.keys(adresses).join(', ');
  const message = (e) => String(e?.message ?? e);
  for (const voie of voies) {
    // 1. Secrets factices, sans adresse : l'application démarre.
    let demarree = null;
    try {
      demarree = await cible.demarrer({ dossier, dossierProjet, catalogue, port: 0, essai: true, configuration: { [voie]: { ...secrets } } });
    } catch (e) {
      throw new Error(`sans adresse de service, avec les seuls secrets factices${Object.keys(secrets).length ? ` (${Object.keys(secrets).join(', ')})` : ''} fournis par la voie « ${voie} », l'application n'a pas démarré : son refus avec une adresse ne prouverait rien — ${message(e)}`);
    }
    await demarree.arreter();
    // 2. Les mêmes, avec l'adresse : l'application refuse de démarrer, en nommant la variable de l'adresse.
    demarree = null;
    try {
      demarree = await cible.demarrer({ dossier, dossierProjet, catalogue, port: 0, essai: true, configuration: { [voie]: { ...secrets, ...adresses } } });
    } catch (e) {
      // Un refus pour une autre raison (port, construction) ne prouve rien : il doit nommer la variable.
      if (!Object.keys(adresses).some((v) => message(e).includes(v))) {
        throw new Error(`avec l'adresse d'un service fournie par la voie « ${voie} », l'application n'a pas démarré, mais sans nommer la variable (${noms}) : ${message(e)}`);
      }
      continue;
    }
    await demarree.arreter();
    throw new Error(`l'application a démarré en mode essai avec l'adresse d'un service fournie par la voie « ${voie} » (${noms}), avec une configuration de production complète et factice : elle doit refuser de démarrer, aucun appel sortant ne part à l'essai`);
  }
  return voies;
}

const ORIGINES = { assistant: 'assistant', analyst: 'analyste' };
const STATUTS = { toConfirm: 'à confirmer', confirmed: 'confirmée', rejected: 'rejetée' };

/**
 * Besoin et traçabilité (requirements.json) : chaque exigence avec les scénarios qui la vérifient et
 * leur résultat sur la cible, chaque hypothèse avec son statut. Une exigence qu'aucun scénario vert ne
 * vérifie, ou une hypothèse non confirmée, devient une réserve. Rien n'est ajouté au bon d'un projet
 * qui ne décrit pas son besoin. `controles` : ceux du rang 4, comptés à côté du verdict quand ils portent sur l'objet
 * ou le cycle de vie qui réalise l'exigence ; ils ne la couvrent jamais.
 */
function tracerLeBesoin(bon, projet, bilan, rang, { controles = [], modele = null } = {}) {
  const besoin = projet.requirements?.document;
  if (!besoin) return;
  // Les résultats viennent de la cible (rang 3) ; à défaut, du moteur de référence (rang 1), et le bon le dit.
  bon.tracabilite = { rang: bilan ? rang : null };
  const source = bilan && rang !== 3 ? ' sur le moteur de référence (rang 1), l\'application n\'ayant pas joué les scénarios' : '';
  const resultats = new Map((bilan?.resultats ?? []).map((r) => [r.id, r.ok]));
  const resultat = (id) => (resultats.has(id) ? resultats.get(id) : null);
  const objetDuCycle = (ref) => {
    const m = /^([^:]+):features\.([^.]+)\.([^.]+)/.exec(ref);
    return m ? modele?.workflows?.find((w) => w.id === `${m[1]}:${m[2]}/${m[3]}`)?.entity ?? null : null;
  };
  const scenarios = (refs) => (refs ?? []).map((id) => ({ id, ok: resultat(id) }));
  bon.exigences = (besoin.requirements ?? []).map((e) => {
    // Même calcul que la page « Besoin » du studio (src/tracabilite.js).
    const { scenarios: liste, verts, rouges, verdict } = couvertureExigence(e.verifiedBy, resultat);
    if (rouges.length) {
      bon.reserves.push(`Exigence ${e.id} en échec : ${rouges.join(', ')} échoue(nt)${verts ? ` (${verts} autre(s) scénario(s) vert(s) ne suffisent pas)` : ''}${source} — « ${e.text} »`);
    } else if (!verts) {
      bon.reserves.push(`Exigence ${e.id} non couverte : aucun scénario vert ne la vérifie${liste.length ? ` (${liste.map((s) => s.id).join(', ')} : non joués)` : ''} — « ${e.text} »`);
    }
    const n = verdict === 'non couverte' ? controlesDeLExigence(e.realizedBy, controles, objetDuCycle) : 0;
    return { id: e.id, texte: e.text, elements: e.realizedBy ?? [], scenarios: liste, verdict, ...(n ? { controles: n } : {}), ...(e.note ? { note: e.note } : {}) };
  });
  bon.hypotheses = (besoin.assumptions ?? []).map((h) => {
    const liste = scenarios(h.verifiedBy);
    const statut = STATUTS[h.status] ?? h.status;
    if (h.status === 'rejected') {
      const liens = [...(h.realizedBy ?? []), ...(h.verifiedBy ?? [])];
      if (liens.length) bon.reserves.push(`Hypothèse ${h.id} rejetée par l'analyste mais encore mise en œuvre (${liens.join(', ')}) — « ${h.text} »`);
    } else if (h.status !== 'confirmed') {
      const tenue = liste.length ? `tenue par ${liste.map((s) => `${s.id}${s.ok === false ? ' (en échec)' : ''}`).join(', ')}` : 'aucun scénario ne la tient';
      bon.reserves.push(`Hypothèse ${h.id} à confirmer par l'analyste (prise par ${h.origin === 'analyst' ? 'l\'analyste' : 'l\'assistant'} ; ${tenue}) — « ${h.text} »`);
    }
    return { id: h.id, texte: h.text, origine: ORIGINES[h.origin] ?? h.origin, statut, ...(h.rejectionReason ? { motif: h.rejectionReason } : {}), exigences: h.requirements ?? [], scenarios: liste };
  });
}

/** Qui a écrit une implémentation : consigné par l'atelier (implementer.js) à côté du fichier. */
function lireProvenance(fichier, element) {
  const registre = join(fichier, '..', 'provenance.json');
  if (!existsSync(registre)) return null;
  try {
    return JSON.parse(readFileSync(registre, 'utf8'))[element] ?? null;
  } catch {
    return null;
  }
}
