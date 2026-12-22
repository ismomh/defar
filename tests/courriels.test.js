// Courriels dans la référence (docs/conception-courriels.md, étape 1) : vecteurs du message, journal d'essai, lecture
// d'une notification par son identifiant, constat emailed, email.content et avertissement du validateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { adresseValable, composerCourriel } from '../src/courriels.js';
import { creerApi } from '../src/execution/api.js';
import { demarrer } from '../src/execution/demarrage.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { verifierProjet } from '../src/validateur.js';

const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const SALLES = fileURLToPath(new URL('../examples/gestion-salles', import.meta.url));
const vecteurs = JSON.parse(readFileSync(new URL('vecteurs/courriels.json', import.meta.url), 'utf8'));
const NOTIFICATIONS = 'modules/reservations/notifications.json';

test('vecteurs : adresses et messages', () => {
  for (const v of vecteurs.adresses) assert.equal(adresseValable(v.valeur), v.valable, v.nom);
  for (const v of vecteurs.messages) assert.deepEqual(composerCourriel(v), v.attendu, v.nom);
});

/** Moteur d'un projet modifié en mémoire, sur le jeu d'essai. */
async function salles(modifier = () => {}) {
  const projet = await chargerProjet(SALLES, { catalogue: CATALOGUE });
  modifier(projet);
  const { valide, anomalies } = verifierProjet(projet);
  assert.ok(valide, JSON.stringify(anomalies));
  const { modele, essai } = resoudreProjet(projet);
  const moteur = creerMoteur(modele, { essai });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appel = (persona, methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  const ok = (...args) => { const r = appel(...args); assert.ok(r.status < 400, JSON.stringify(r.corps)); return r.corps; };
  /** Une réservation d'Awa soumise ; rend les courriels composés. */
  const reserver = () => {
    const salle = ok('awa', 'GET', '/api/data/reservations/Salle').items[0].id;
    ok('awa', 'POST', '/api/data/reservations/Reservation', { objet: 'Comité confidentiel', salle, debut: '2027-01-11T09:00', fin: '2027-01-11T10:00', participants: 5 }, { transition: 'soumettre' });
    return ok(null, 'GET', '/api/essai/courriels').items;
  };
  return { modele, essai, api, moteur, appel, ok, reserver };
}

test('une demande soumise donne le courriel de sa notification, à l\'adresse de la fiche, avec le lien', async () => {
  const s = await salles();
  const [c, ...autres] = s.reserver();
  assert.equal(autres.length, 0);
  const [n] = s.ok(null, 'GET', '/api/essai/notifications').items.filter((x) => x.channels.includes('email'));
  assert.deepEqual([c.notification, c.to, c.template, c.at, c.status], [n.id, n.to, 'approval-requested', n.at, 'composed']);
  assert.match(c.address, /^[a-z.]+@exemple\.org$/);
  assert.equal(c.subject, n.subject);
  assert.ok(c.text.startsWith(`${n.body}\n\n`) && c.text.includes(`https://application.example/notifications/${n.id}\n`));
  assert.deepEqual(s.ok(null, 'GET', '/api/essai/courriels', null, { depuis: '1' }), { items: [], total: 1 });
});

test('GET /api/notifications/{id} : à son destinataire, y compris au seul canal email ; 404 pour tout autre', async () => {
  const s = await salles((p) => {
    for (const n of Object.values(p.modules.get('reservations').notifications.notifications)) if (n.channels) n.channels = ['email'];
  });
  const [c] = s.reserver();
  const persona = Object.entries(s.essai.personas).find(([, p]) => p.login === c.to)[0];
  const n = s.ok(persona, 'GET', `/api/notifications/${c.notification}`);
  assert.deepEqual(n, s.ok(persona, 'GET', '/api/notifications').items[0], 'même forme que la liste');
  assert.equal(s.appel('mariama', 'GET', `/api/notifications/${c.notification}`).status, 404);
  assert.equal(s.appel(persona, 'GET', '/api/notifications/inconnue').status, 404);
  // Validation : le message au demandeur ne va que par courriel ; la liste l'ignore, la lecture par identifiant le sert.
  const tache = s.ok(persona, 'GET', '/api/tasks').items[0];
  s.ok(persona, 'POST', `/api/data/reservations/Reservation/${tache.record.id}/transitions/${tache.transition}`, {});
  const recu = s.ok(null, 'GET', '/api/essai/courriels').items.find((x) => x.to === 'A001');
  assert.equal(s.ok('awa', 'GET', '/api/notifications').total, 0);
  assert.equal(s.ok('awa', 'GET', `/api/notifications/${recu.notification}`).id, recu.notification);
});

test('email.content "notice" : ni l\'objet ni le texte ne citent la demande ; sans la clé, le modèle résolu ne change pas', async () => {
  assert.equal(Object.hasOwn((await salles()).modele.app, 'email'), false);
  const s = await salles((p) => { p.app.email = { content: 'notice' }; });
  assert.deepEqual(s.modele.app.email, { content: 'notice' });
  const [c] = s.reserver();
  assert.equal(c.subject, 'Une notification vous attend');
  assert.doesNotMatch(c.text, /confidentiel|Chef|Réservation/);
});

test('sans attribut d\'adresse, ou sans adresse valable sur la fiche : no-address, et rien n\'est composé', async () => {
  const sans = await salles((p) => { delete p.app.auth.user.email; });
  const vide = { status: 'no-address', address: null, subject: null, text: null };
  const { status, address, subject, text } = sans.reserver()[0];
  assert.deepEqual({ status, address, subject, text }, vide);
  const mauvaise = await salles((p) => { for (const r of p.modules.get('rh-socle').data.get('agents').document.rows) r.email = 'pas une adresse'; });
  assert.equal(mauvaise.reserver()[0].status, 'no-address');
});

test('constat emailed : exact, et non rejoué sur une cible qui n\'envoie pas', async () => {
  const s = await demarrer(SALLES, { catalogue: CATALOGUE, environnement: {} });
  const scenario = s.essai.scenarios.find((x) => x.steps.some((e) => e.expect?.emailed?.length));
  assert.ok(scenario, 'un scénario de l\'exemple constate un courriel');
  const jouer = (sc, options = {}) => jouerScenarios({ modele: s.modele, essai: s.essai, transport: transportLocal(s.api), scenarios: [sc], ...options });
  assert.equal((await jouer(scenario)).ok, true);
  const faux = structuredClone(scenario);
  faux.steps.find((e) => e.expect?.emailed?.length).expect.emailed = [];
  const bilan = await jouer(faux);
  assert.equal(bilan.ok, false);
  assert.match(bilan.resultats[0].etapes.at(-1).erreurs[0], /^courriels attendus : aucun ; composés : /);
  const ignore = await jouer(faux, { courriels: false });
  assert.deepEqual([ignore.ok, ignore.courrielsNonRejoues], [true, 2]);
});

test('à l\'essai, un serveur de courriel configuré fait refuser le démarrage', async () => {
  await assert.rejects(demarrer(SALLES, { catalogue: CATALOGUE, environnement: { DEFAR_COURRIEL_SERVEUR: 'smtp.exemple.org' } }), /DEFAR_COURRIEL_SERVEUR/);
});

test('validateur : message adressé à un rôle qui ne lit pas un membre cité, constat d\'un message sans courriel', async () => {
  const reference = await chargerProjet(SALLES, { catalogue: CATALOGUE });
  const juger = (modifier) => {
    const projet = structuredClone(reference);
    modifier(projet.modules.get('reservations'), projet.app);
    return verifierProjet(projet).anomalies.map((a) => [a.gravite, a.code, a.fichier, a.chemin]);
  };
  const adresserAuRole = (m) => {
    for (const f of m.features.values()) {
      for (const { document: w } of f.elements?.values?.() ?? []) {
        for (const t of w.transitions ?? []) {
          for (const a of t.onComplete ?? []) if (a.notify?.template === 'reservation-rejetee') a.notify.to = { role: 'demandeur' };
        }
      }
    }
    m.roles.roles.demandeur.entities.Reservation.attributes = { commentaire: 'none' };
  };
  const attendu = [['avertissement', 'courriel-revele-membre', NOTIFICATIONS, '/notifications/reservation-rejetee/body']];
  const courriels = (l) => l.filter(([, code]) => code.startsWith('courriel-'));
  assert.deepEqual(courriels(juger(adresserAuRole)), attendu);
  assert.deepEqual(courriels(juger((m, app) => { adresserAuRole(m); app.email = { content: 'notice' }; })), []);
  assert.deepEqual(courriels(juger((m) => { adresserAuRole(m); m.notifications.notifications['reservation-rejetee'].channels = ['inApp']; })), []);
  const [erreur] = courriels(juger((m) => {
    const s = [...m.features.values()].flatMap((f) => f.scenarios?.document.scenarios ?? []).find((x) => x.steps.some((e) => e.expect));
    s.steps.find((e) => e.expect).expect.emailed = [{ to: 'awa', template: 'preparer-salle' }];
  }));
  assert.deepEqual(erreur.slice(0, 2), ['erreur', 'courriel-sans-canal']);
});
