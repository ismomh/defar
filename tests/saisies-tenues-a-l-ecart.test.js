// Scénarios tenus à l'écart et journal des saisies (docs/conception-ecrans-scenarios.md, section 8) : ce que l'assistant
// reçoit des saisies de l'analyste (message de la conversation, réponses du serveur MCP) ne dit ni le titre, ni
// l'identifiant, ni le contenu d'un scénario tenu à l'écart, que la marque soit posée avant, pendant ou après la saisie.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession } from '../src/assistant/outils.js';
import { creerOutils, executerOutil } from '../src/assistant/outils-mcp.js';
import { lireJournal, saisiesDepuis, texteDesSaisies } from '../src/assistant/saisies.js';
import { brouillonOuvert } from '../src/assistant/brouillon.js';
import { SAISIE_MASQUEE } from '../src/assistant/scenarios.js';
import { empreinteElement } from '../src/empreintes.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const catalogue = join(racine, 'examples/catalogue');
const FONCTIONNALITE = { sorte: 'fonctionnalite', module: 'reservations', nom: 'reserver-salle' };
const FICHIER = 'modules/reservations/features/reserver-salle/scenarios.json';
const secret = (plus = {}) => ({
  id: 'secret-chef', label: 'Secret : le chef refuse', holdout: true,
  steps: [{ as: 'awa', list: { entity: 'Reservation' }, expect: { count: 0 } }], ...plus,
});
const FUITE = /secret|le chef refuse/i;

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-tenus-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
function nouvelleSession() {
  n += 1;
  const dossier = join(temporaire, `projet-${n}`);
  cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return { dossier, session: ouvrirSession(dossier, { catalogue, enregistrer: true }) };
}
const saisir = (session, operation, element = FONCTIONNALITE) => session.saisir({ operation, element, empreinteElement: empreinteElement(session.espace, element) });
const ajouter = (scenario) => ({ op: 'ajouterScenario', module: 'reservations', fonctionnalite: 'reserver-salle', scenario });

test('un scénario tenu à l\'écart créé, relié, annulé puis refait : l\'assistant sait qu\'il y a eu une saisie, pas laquelle', async () => {
  const { dossier, session } = nouvelleSession();
  const outils = creerOutils(session, { decision: false });
  const dits = [];
  const lire = (repere = null) => { const s = session.saisiesDepuis(repere); dits.push(texteDesSaisies(s) ?? ''); return s; };

  const r = await saisir(session, ajouter(secret()));
  assert.equal(r.ecrit, true);
  assert.match(r.resumes.join(), /Secret/, 'l\'analyste, lui, lit le titre');
  const premiere = lire();
  assert.deepEqual(premiere.lignes, [SAISIE_MASQUEE]);

  const element = { sorte: 'besoin' };
  await saisir(session, { op: 'ajouterExigence', identifiant: 'R1', texte: 'Un chef peut refuser une réservation' }, element);
  const suite = lire();
  await saisir(session, { op: 'lierExigence', identifiant: 'R1', scenario: 'reservations:secret-chef' }, element);
  assert.deepEqual(lire({ brouillon: suite.brouillon, rang: suite.rang }).lignes, [SAISIE_MASQUEE]);
  await session.annulerSaisie();
  await session.annulerSaisie();
  await session.annulerSaisie();
  const annulee = lire({ brouillon: premiere.brouillon, rang: premiere.rang });
  assert.deepEqual(annulee.lignes, [`saisie annulée : ${SAISIE_MASQUEE}`], 'le scénario n\'existe plus : la ligne reste masquée');
  await session.refaireSaisie();
  assert.deepEqual(lire({ brouillon: premiere.brouillon, rang: annulee.rang }).lignes, [`saisie refaite : ${SAISIE_MASQUEE}`]);

  const reponse = await executerOutil(outils, 'proposer', {
    demande: 'préciser', operations: [{ op: 'modifierAttribut', module: 'reservations', entite: 'Reservation', attribut: 'objet', changements: { help: 'En quelques mots' }, pourquoi: 'aider' }],
  });
  dits.push(JSON.stringify(reponse));
  assert.match(JSON.stringify(reponse), /tenu à l'écart/, 'la réponse de proposer joint le journal');
  assert.doesNotMatch(dits.join('\n'), FUITE);
  assert.ok(!('resumesAssistant' in session.journalDesSaisies().lignes[0]), 'la page ne reçoit pas la version masquée');
  assert.match(JSON.stringify(lireJournal(dossier, brouillonOuvert(dossier))), FUITE, 'le journal gardé, lui, est complet');
});

test('un scénario ordinaire reste dit en clair', async () => {
  const { session } = nouvelleSession();
  await saisir(session, ajouter(secret({ holdout: undefined, label: 'Liste vide au départ', id: 'liste-vide' })));
  assert.match(texteDesSaisies(session.saisiesDepuis(null)), /Liste vide au départ/);
});

test('la marque posée après coup masque les saisies d\'avant ; retirée, elle laisse masquées celles faites sous elle', () => {
  const espace = (scenario) => ({ fichiers: new Map([[FICHIER, { scenarios: [scenario] }]]) });
  const element = { sorte: 'scenario', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'secret-chef' };
  const ligne = (numero, plus) => ({ numero, rang: numero, rangActif: numero, statut: 'active', date: '2026-12-22T10:00:00Z', libelle: 'x', operation: {}, ...plus });
  const journal = {
    brouillon: 'b1', lignes: [
      ligne(1, { element, resumes: ['Titre du scénario « Ancien nom » modifié.'] }),
      ligne(2, { element: { sorte: 'besoin' }, resumes: ['Exigence R1 vérifiée par « Secret : le chef refuse ».'] }),
      ligne(3, { element: { sorte: 'entite', module: 'reservations', nom: 'Salle' }, resumes: ['Libellé de la salle modifié.'] }),
    ],
  };
  assert.deepEqual(saisiesDepuis(journal, null, { espace: espace(secret()) }).lignes, [SAISIE_MASQUEE, SAISIE_MASQUEE, 'Libellé de la salle modifié.']);
  journal.lignes = [ligne(1, { element, resumes: ['Secret : le chef refuse'], resumesAssistant: [SAISIE_MASQUEE] })];
  assert.deepEqual(saisiesDepuis(journal, null, { espace: espace(secret({ holdout: undefined })) }).lignes, [SAISIE_MASQUEE]);
});
