#!/usr/bin/env node
// Scénario de mise à jour de bout en bout (docs/conception-mise-a-jour.md, M11) : gestion-salles en service en 0.1.0, puis
// un visa de plus au circuit et un état renommé en 0.2.0. Les deux applications sont construites et démarrées, la base
// passe de l'une à l'autre par les vraies migrations. Selon la réponse de l'analyste, la demande soumise avant garde ses
// visas ou recommence ; le même scénario doit donc passer dans un cas et échouer dans l'autre.
//
// Puis deux projets montent ensemble d'une version de rh-socle qui a renommé un champ (renames.json du catalogue, M2) : la
// colonne garde ses valeurs, une demande en cours finit, et epreuve-documents produit son bon de sortie après la mise à jour.
//
//   node cibles/spring-react/outils/mise-a-jour-bout-en-bout.mjs
//
// Base : grappe locale (outils/postgres-local.sh), réglages DEFAR_PG_BIN, DEFAR_PG_PORT et DEFAR_PG_UTILISATEUR.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ouvrirSession } from '../../../src/assistant/outils.js';
import { transportHttp } from '../../../src/execution/scenarios.js';
import { jouerMiseAJour } from '../../../src/mise-a-jour/scenarios.js';
import { declarerEnService, deciderMiseAJour, preparerVersion } from '../../../src/mise-a-jour/versions.js';
import { chargerProjet } from '../../../src/projet.js';
import { resoudreProjet } from '../../../src/resolution.js';
import cible from '../cible.js';

const RACINE = resolve(import.meta.dirname, '../../..');
const temporaire = mkdtempSync(join(tmpdir(), 'defar-mise-a-jour-'));
let projet = join(temporaire, 'projet');
let catalogue = join(RACINE, 'examples/catalogue');

const modifier = (fichier, f) => {
  const chemin = join(projet, fichier);
  const doc = JSON.parse(readFileSync(chemin, 'utf8'));
  f(doc);
  writeFileSync(chemin, `${JSON.stringify(doc, null, 2)}\n`);
};
const copier = (exemple) => cpSync(join(RACINE, 'examples', exemple), projet, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
/** Remplace un nom dans tous les fichiers JSON d'un dossier, comme l'a fait l'auteur du module, puis l'analyste du projet. */
function remplacer(dossier, ancien, nouveau) {
  for (const f of readdirSync(dossier, { recursive: true }).filter((n) => n.endsWith('.json') && !n.startsWith('releases'))) {
    const texte = readFileSync(join(dossier, f), 'utf8');
    if (texte.includes(ancien)) writeFileSync(join(dossier, f), texte.replaceAll(ancien, nouveau));
  }
}
async function renommer(operation) {
  const session = ouvrirSession(projet, { catalogue, enregistrer: true, source: 'studio' });
  const { id } = await session.proposer({ demande: 'Renommer', perimetre: [{ module: 'reservations' }], operations: [{ op: 'renommer', module: 'reservations', pourquoi: 'demande du métier', ...operation }] });
  await session.accepter(id);
}
async function jouer() {
  const resolu = resoudreProjet(await chargerProjet(projet, { catalogue }));
  const { resultats: [resultat], raison } = await jouerMiseAJour({ cible, dossierProjet: projet, catalogue, sortie: join(temporaire, 'sortie'), ...resolu, transport: transportHttp });
  assert.equal(raison, undefined);
  return resultat;
}

try {
  copier('gestion-salles');
  // Un renommage d'avant la version en service : sa migration ne doit pas le rejouer.
  await renommer({ genre: 'membre', entite: 'Salle', ancien: 'capacite', nouveau: 'places' });
  await preparerVersion(projet, { catalogue });
  declarerEnService(projet, '0.1.0');

  modifier('app.json', (a) => { a.version = '0.2.0'; });
  await renommer({ genre: 'code', enumeration: 'StatutReservation', ancien: 'VALIDEE', nouveau: 'ACCORDEE' });
  modifier('modules/reservations/features/reserver-salle/workflow.json', (w) => {
    Object.values(w.approvals)[0].steps.unshift({ label: 'Sécurité', approver: { role: 'gestionnaire' } });
  });
  const { plan } = await preparerVersion(projet, { catalogue });
  const question = plan.lines.find((l) => l.question && l.code === 'circuit-change');
  writeFileSync(join(projet, 'releases/scenarios.json'), `${JSON.stringify({
    from: '0.1.0',
    scenarios: [{
      id: 'demande-en-cours', module: 'reservations', label: 'Une demande soumise avant la mise à jour finit avec les visas de sa version', covers: [question.element],
      before: [
        { as: 'awa', create: 'Reservation', name: 'reunion', with: { objet: 'Réunion', salle: 'Baobab', debut: '2027-01-11T09:00', fin: '2027-01-11T10:30', participants: 8 } },
        { as: 'awa', transition: 'soumettre', on: 'reunion', expect: { awaiting: ['moussa'], values: { 'salle.places': 12 } } },
      ],
      after: [
        { as: 'moussa', transition: 'valider', on: 'reunion', expect: { awaiting: ['fatou'], notified: [{ to: 'fatou', template: 'approval-requested' }] } },
        { as: 'fatou', transition: 'valider', on: 'reunion', expect: { awaiting: [], values: { statut: 'ACCORDEE' } } },
      ],
    }],
  }, null, 2)}\n`);

  deciderMiseAJour(projet, { question: question.question, choix: 'finish', par: 'Awa Exemple' });
  const finit = await jouer();
  assert.ok(finit.ok, JSON.stringify(finit, null, 2));
  console.log('✔ la demande en cours finit avec les visas de sa version');

  deciderMiseAJour(projet, { question: question.question, choix: 'restart', par: 'Awa Exemple' });
  const recommence = await jouer();
  assert.deepEqual(recommence.etapes.map((e) => e.ok), [true, true, true, false], JSON.stringify(recommence, null, 2));
  console.log('✔ si elle recommence, le même scénario échoue au premier visa d\'après la mise à jour');

  // ---- rh-socle 1.7.0 renomme Agent.datePriseService : deux projets montent de version, chacun avec un visa de plus ----
  const PROJETS = {
    'pilote-formulaires': {
      module: 'formulaires', circuit: ['niveau-acces', 'validation'], visa: { label: 'Contrôle préalable', approver: { role: 'securite-nord' } },
      before: [
        { as: 'agent-nord-1', create: 'NiveauAcces', name: 'd', with: { motif: 'Inventaire du local technique', niveauDemande: 'N2', dateDebut: '2027-01-11', zones: [{ zone: 'Local technique', plage: 'JOUR' }] } },
        { as: 'agent-nord-1', transition: 'soumettre', on: 'd', expect: { awaiting: ['responsable-antenne'], values: { 'beneficiaire.datePriseService': '2020-01-06' } } },
      ],
      after: [
        { as: 'responsable-antenne', transition: 'valider', on: 'd', expect: { awaiting: ['securite-nord'], values: { 'beneficiaire.entreeEnFonction': '2020-01-06' } } },
        { as: 'securite-nord', transition: 'valider', on: 'd', expect: { awaiting: [], values: { statut: 'VALIDEE' } } },
      ],
    },
    'epreuve-documents': {
      module: 'materiel', circuit: ['demander-sortie', 'visas'], visa: { name: 'prealable', label: 'Contrôle préalable', approver: { role: 'magasinier' } },
      before: [
        { as: 'awa', create: 'DemandeSortie', transition: 'soumettre', name: 'sortie', with: { reference: 'DS-2027-0012', equipement: 'ECH-03', quantite: 3, dateSortie: '2027-01-19', motif: 'Inventaire fictif' }, expect: { awaiting: ['moussa'] } },
      ],
      after: [
        { as: 'moussa', transition: 'valider', on: 'sortie', expect: { awaiting: ['fatou'], values: { 'demandeur.entreeEnFonction': '2021-09-01' } } },
        { as: 'fatou', transition: 'valider', on: 'sortie', expect: { values: { statut: 'VALIDEE' }, document: { name: 'bon-de-sortie', produced: true, fields: { quantite: '3', visa_chef: { persona: 'moussa' }, visa_magasin: { persona: 'fatou' }, statut_document: 'Document définitif', code: { resolves: true } } } } },
      ],
    },
  };
  for (const [exemple, { module, circuit: [fonctionnalite, circuit], visa, before, after }] of Object.entries(PROJETS)) {
    projet = join(temporaire, exemple);
    catalogue = join(temporaire, `catalogue-${exemple}`);
    cpSync(join(RACINE, 'examples/catalogue'), catalogue, { recursive: true });
    copier(exemple);
    await preparerVersion(projet, { catalogue });
    declarerEnService(projet, '0.1.0');

    remplacer(join(catalogue, 'rh-socle'), 'datePriseService', 'entreeEnFonction');
    remplacer(projet, 'datePriseService', 'entreeEnFonction');
    writeFileSync(join(catalogue, 'rh-socle/renames.json'), `${JSON.stringify({ renames: [{ kind: 'member', module: 'rh-socle', entity: 'Agent', from: 'datePriseService', to: 'entreeEnFonction' }] }, null, 2)}\n`);
    remplacer(join(catalogue, 'rh-socle'), '"version": "1.7.0"', '"version": "1.8.0"');
    modifier('app.json', (a) => { a.version = '0.2.0'; });
    modifier(`modules/${module}/features/${fonctionnalite}/workflow.json`, (w) => { w.approvals[circuit].steps.unshift(visa); });

    const { plan: montee } = await preparerVersion(projet, { catalogue });
    const texte = JSON.stringify(montee.lines, null, 2);
    assert.ok(montee.lines.some((l) => l.code === 'membre-renomme' && l.element === 'rh-socle:Agent.entreeEnFonction'), texte);
    const questions = montee.lines.filter((l) => l.question);
    assert.deepEqual(questions.map((l) => l.code), ['circuit-change'], texte);
    deciderMiseAJour(projet, { question: questions[0].question, choix: 'finish', par: 'Awa Exemple' });
    writeFileSync(join(projet, 'releases/scenarios.json'), `${JSON.stringify({ from: '0.1.0', scenarios: [{ id: 'demande-en-cours', module, label: 'Une demande en cours finit après la montée de rh-socle', covers: [questions[0].element], before, after }] }, null, 2)}\n`);
    const resultat = await jouer();
    assert.ok(resultat.ok, JSON.stringify(resultat, null, 2));
    console.log(`✔ ${exemple} : rh-socle passe en 1.8.0, le champ renommé garde ses valeurs et la demande en cours finit`);
  }
} finally {
  rmSync(temporaire, { recursive: true, force: true });
}
