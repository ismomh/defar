#!/usr/bin/env node
// Scénario de mise à jour de bout en bout (docs/conception-mise-a-jour.md, M11) : gestion-salles en service en 0.1.0, puis
// un visa de plus au circuit et un état renommé en 0.2.0. Les deux applications sont construites et démarrées, la base
// passe de l'une à l'autre par les vraies migrations. Selon la réponse de l'analyste, la demande soumise avant garde ses
// visas ou recommence ; le même scénario doit donc passer dans un cas et échouer dans l'autre.
//
//   node cibles/spring-react/outils/mise-a-jour-bout-en-bout.mjs
//
// Base : grappe locale (outils/postgres-local.sh), réglages DEFAR_PG_BIN, DEFAR_PG_PORT et DEFAR_PG_UTILISATEUR.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const catalogue = join(RACINE, 'examples/catalogue');
const temporaire = mkdtempSync(join(tmpdir(), 'defar-mise-a-jour-'));
const projet = join(temporaire, 'projet');

const modifier = (fichier, f) => {
  const chemin = join(projet, fichier);
  const doc = JSON.parse(readFileSync(chemin, 'utf8'));
  f(doc);
  writeFileSync(chemin, `${JSON.stringify(doc, null, 2)}\n`);
};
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
  cpSync(join(RACINE, 'examples/gestion-salles'), projet, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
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
} finally {
  rmSync(temporaire, { recursive: true, force: true });
}
