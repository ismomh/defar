// Studio : flux poussé (GET /api/flux, Server-Sent Events). Accès par ticket à usage unique ou en-tête,
// événements de la conversation, des propositions, du brouillon et du projet (écritures du studio, d'une
// autre session, ou à la main sur le disque), rien que la page ne puisse déjà lire, fermeture propre.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { creerTickets } from '../src/studio/flux.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { DEMANDE, PERIMETRE, OPERATIONS, SCRIPT_ASSISTANT } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const HOLDOUTS = ['creneaux-qui-se-suivent', 'reservations-closes-ne-bloquent-pas']; // gestion-salles
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-flux-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

async function ouvrir(nom, options = {}) {
  const dossier = copie(nom);
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', optionsMoteur: { script: () => SCRIPT_ASSISTANT }, ...options });
  const appeler = async (methode, chemin, corps, entetes = { 'x-defar-jeton': studio.jeton }) => {
    const r = await fetch(studio.base + chemin, { method: methode, headers: { ...entetes, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  return { dossier, studio, appeler };
}

/** Client SSE minimal : lit le flux, garde les événements { type, donnees }, attend ceux qu'on veut. */
async function ecouter(studio, { ticket = null, entetes = {} } = {}) {
  const arret = new AbortController();
  const r = await fetch(`${studio.base}/api/flux${ticket ? `?ticket=${encodeURIComponent(ticket)}` : ''}`, { headers: entetes, signal: arret.signal });
  const flux = { status: r.status, type: r.headers.get('content-type'), evenements: [], brut: '', termine: false, attentes: [] };
  if (r.status !== 200) { await r.body?.cancel(); return flux; }
  const verifier = () => { flux.attentes = flux.attentes.filter((a) => !a()); };
  flux.lecture = (async () => {
    const decodeur = new TextDecoder();
    let tampon = '';
    try {
      for await (const morceau of r.body) {
        const texte = decodeur.decode(morceau, { stream: true });
        flux.brut += texte;
        tampon += texte;
        let i;
        while ((i = tampon.indexOf('\n\n')) >= 0) {
          const bloc = tampon.slice(0, i);
          tampon = tampon.slice(i + 2);
          const type = /^event: (.*)$/m.exec(bloc)?.[1];
          const data = /^data: (.*)$/m.exec(bloc)?.[1];
          if (type) flux.evenements.push({ type, donnees: data ? JSON.parse(data) : null });
        }
        verifier();
      }
    } catch { /* interrompu par le client */ }
    flux.termine = true;
    verifier();
  })();
  /** Attend un événement qui satisfait `pred` (parmi ceux déjà reçus ou à venir). */
  flux.attendre = (pred, delai = 5000) => new Promise((ok, ko) => {
    const minuterie = setTimeout(() => ko(new Error(`événement attendu non reçu ; reçus : ${JSON.stringify(flux.evenements.map((e) => [e.type, e.donnees?.type, e.donnees?.id]))}`)), delai);
    const essai = () => {
      const e = flux.evenements.find(pred);
      if (e) { clearTimeout(minuterie); ok(e); return true; }
      if (flux.termine) { clearTimeout(minuterie); ko(new Error('flux terminé')); return true; }
      return false;
    };
    if (!essai()) flux.attentes.push(essai);
  });
  flux.fermer = async () => { arret.abort(); await flux.lecture; };
  return flux;
}

const ticketDe = async (appeler) => (await appeler('POST', '/api/flux/ticket', {})).corps.ticket;
const est = (type, sorte, id) => (e) => e.type === type && (sorte === undefined || e.donnees?.type === sorte) && (id === undefined || e.donnees?.id === id);
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const connexions = (serveur) => new Promise((ok) => { serveur.getConnections((_, n) => ok(n)); });

describe('flux poussé : accès', () => {
  test('tickets à usage unique, qui expirent', async () => {
    const t = creerTickets({ duree: 30, max: 2 });
    const { ticket, expire } = t.emettre();
    assert.equal(typeof ticket, 'string');
    assert.ok(ticket.length >= 32);
    assert.equal(expire, 0);
    assert.equal(t.consommer(ticket), true);
    assert.equal(t.consommer(ticket), false, 'une seule fois');
    const vieux = t.emettre().ticket;
    await pause(50);
    assert.equal(t.consommer(vieux), false, 'expiré');
    const [a, b, c] = [t.emettre().ticket, t.emettre().ticket, t.emettre().ticket];
    assert.equal(t.consommer(a), false, 'au plus deux en circulation : le plus ancien est oublié');
    assert.equal(t.consommer(b) && t.consommer(c), true);
    assert.equal(t.consommer(undefined), false);
  });

  test('refus sans jeton ni ticket valable ; ticket, puis en-tête', async () => {
    const { studio, appeler } = await ouvrir('acces');
    try {
      assert.equal((await ecouter(studio)).status, 401, 'rien');
      assert.equal((await ecouter(studio, { ticket: 'faux' })).status, 401, 'ticket inventé');
      // Le jeton du studio n'est pas accepté dans l'adresse du flux (connexion durable, adresse journalisée).
      const r = await fetch(`${studio.base}/api/flux?jeton=${studio.jeton}`);
      assert.equal(r.status, 401);
      assert.match((await r.json()).erreur, /ticket/);
      assert.equal((await appeler('POST', '/api/flux/ticket', {}, {})).status, 401, 'pas de ticket sans le jeton');
      assert.equal((await appeler('POST', '/api/flux', {})).status, 405);
      assert.equal(studio.flux.nombre(), 0);

      const ticket = await ticketDe(appeler);
      const f = await ecouter(studio, { ticket });
      assert.equal(f.status, 200);
      assert.match(f.type, /^text\/event-stream/);
      await f.attendre(est('bonjour'));
      assert.equal((await ecouter(studio, { ticket })).status, 401, 'ticket déjà utilisé');
      const g = await ecouter(studio, { entetes: { 'x-defar-jeton': studio.jeton } });
      assert.equal(g.status, 200, 'l\'en-tête suffit (clients autres que la page)');
      assert.equal(studio.flux.nombre(), 2);
      assert.equal(studio.veille.active(), true, 'la veille tourne tant qu\'une page écoute');
      await f.fermer();
      await g.fermer();
      await pause(100);
      assert.equal(studio.flux.nombre(), 0);
      assert.equal(studio.veille.active(), false, 'plus personne : la veille s\'arrête');
    } finally { await studio.fermer(); }
  });

  test('nombre de flux borné, battement régulier', async () => {
    const { studio, appeler } = await ouvrir('bornes', { flux: { maxAbonnes: 1, battement: 40 } });
    try {
      const f = await ecouter(studio, { ticket: await ticketDe(appeler) });
      assert.equal((await f.attendre(est('bonjour'))).donnees.battement, 40);
      assert.equal((await ecouter(studio, { ticket: await ticketDe(appeler) })).status, 503);
      await f.attendre((e) => f.evenements.filter((x) => x.type === 'battement').length >= 2);
      await f.fermer();
    } finally { await studio.fermer(); }
  });
});

describe('flux poussé : événements', () => {
  test('conversation, propositions, brouillon (étapes, retour, abandon, publication) et projet', async () => {
    const { studio, appeler } = await ouvrir('evenements');
    const f = await ecouter(studio, { ticket: await ticketDe(appeler) });
    try {
      await f.attendre(est('bonjour'));
      // Conversation avec le moteur simulé : début, progression, propositions, questions, fin.
      assert.equal((await appeler('POST', '/api/conversation', { demande: DEMANDE })).status, 202);
      const fin = await f.attendre(est('conversation', 'fin'));
      const conv = f.evenements.filter((e) => e.type === 'conversation').map((e) => e.donnees);
      assert.equal(conv[0].type, 'debut');
      assert.equal(conv[0].conversation.statut, 'en cours');
      const progression = conv.filter((d) => d.type === 'progression');
      assert.deepEqual(progression.map((d) => d.rang), progression.map((_, i) => i + 1), 'rangs consécutifs');
      assert.ok(progression.some((d) => d.evenement.type === 'outil' && d.evenement.outil === 'proposer'));
      assert.deepEqual(conv.find((d) => d.type === 'propositions').propositions, ['p1']);
      assert.match(conv.find((d) => d.type === 'questions').questions[0].question, /motif « autre »/);
      // La fiche poussée à la fin est celle que lit la page.
      assert.deepEqual(fin.donnees.conversation, (await appeler('GET', '/api/conversation')).corps.conversation);
      assert.equal(fin.donnees.conversation.statut, 'terminée');
      assert.deepEqual((await f.attendre(est('propositions', 'nouvelle', 'p1'))).donnees, { type: 'nouvelle', id: 'p1', statut: 'en attente', source: 'assistant' });

      // Acceptation dans un brouillon : il s'ouvre, l'étape 1 est enregistrée, la proposition est décidée.
      assert.equal((await appeler('POST', '/api/propositions/p1/accepter', { brouillon: true })).status, 200);
      assert.deepEqual((await f.attendre(est('brouillon', 'ouvert'))).donnees, { type: 'ouvert', id: 'b1', etape: 0 });
      assert.deepEqual((await f.attendre(est('brouillon', 'etape'))).donnees, { type: 'etape', id: 'b1', etape: 1 });
      assert.deepEqual((await f.attendre(est('propositions', 'decidee', 'p1'))).donnees, { type: 'decidee', id: 'p1', statut: 'acceptée' });
      const ouverture = (await f.attendre(est('projet', 'modifie'))).donnees;
      assert.deepEqual([ouverture.type, ouverture.cible], ['modifie', 'brouillon']);
      // Les fichiers changés (décision 14 du chantier 14) : ceux que touche la proposition acceptée.
      assert.ok(ouverture.fichiers.includes('modules/reservations/domain.json'), JSON.stringify(ouverture.fichiers));

      // Une proposition du studio, acceptée : étape 2 ; retour à l'étape 1 : elle repasse « en attente ».
      const p2 = (await appeler('POST', '/api/propositions', { demande: 'Ligne restante', perimetre: PERIMETRE, operations: [OPERATIONS[5]] })).corps.id;
      await f.attendre(est('propositions', 'nouvelle', p2));
      await appeler('POST', `/api/propositions/${p2}/accepter`, {});
      await f.attendre(est('brouillon', 'etape', 'b1'));
      await f.attendre((e) => est('brouillon', 'etape')(e) && e.donnees.etape === 2);
      assert.equal((await appeler('POST', '/api/brouillon/revenir', { etape: 1 })).status, 200);
      assert.deepEqual((await f.attendre(est('brouillon', 'retour'))).donnees, { type: 'retour', id: 'b1', etape: 1 });
      assert.deepEqual((await f.attendre(est('propositions', 'reprise', p2))).donnees, { type: 'reprise', id: p2, statut: 'en attente' });

      // Abandon : la proposition remise en attente, préparée sur le brouillon, n'écrit que roles.json, que le brouillon
      // n'avait pas changé : sur le projet, elle reste en attente (péremption par fichiers, conception-edition-directe.md,
      // section 12).
      await appeler('POST', '/api/brouillon/abandonner', { motif: 'essai' });
      assert.deepEqual((await f.attendre(est('brouillon', 'abandonne'))).donnees, { type: 'abandonne', id: 'b1', etape: 1 });
      await f.attendre((e) => est('projet', 'modifie')(e) && e.donnees.cible === 'projet');
      assert.equal((await appeler('GET', '/api/propositions')).corps.find((p) => p.id === p2).statut, 'en attente');
      assert.ok(!f.evenements.some((e) => est('propositions', 'perimee', p2)(e)), 'aucun « perimee » tant que son fichier n\'a pas changé');

      // Publication d'un second brouillon. p3 y écrit roles.json : l'événement « perimee » de p2 est émis quand son
      // statut calculé change.
      const p3 = (await appeler('POST', '/api/propositions', { demande: 'Accès', perimetre: PERIMETRE, operations: [OPERATIONS[5]] })).corps.id;
      await appeler('POST', `/api/propositions/${p3}/accepter`, { brouillon: true });
      await f.attendre(est('brouillon', 'ouvert', 'b2'));
      assert.deepEqual((await f.attendre(est('propositions', 'perimee', p2))).donnees, { type: 'perimee', id: p2, statut: 'périmée' });
      assert.equal((await appeler('POST', '/api/brouillon/publier', {})).status, 200);
      assert.deepEqual((await f.attendre(est('brouillon', 'publie'))).donnees, { type: 'publie', id: 'b2', etape: 1 });

      // Rien que la page ne puisse lire : des identifiants, des statuts, des numéros ; aucun scénario.
      await appeler('POST', '/api/scenarios/jouer', {});
      await pause(200);
      const cles = { propositions: ['type', 'id', 'statut', 'source'], brouillon: ['type', 'id', 'etape'], projet: ['type', 'cible', 'fichiers'] };
      for (const e of f.evenements.filter((x) => cles[x.type])) {
        for (const k of Object.keys(e.donnees)) assert.ok(cles[e.type].includes(k), `${e.type}.${k}`);
      }
      for (const nom of HOLDOUTS) assert.ok(!f.brut.includes(nom), `scénario tenu à l'écart ${nom} absent du flux`);
      assert.deepEqual([...new Set(f.evenements.map((e) => e.type))].sort(), ['bonjour', 'brouillon', 'conversation', 'projet', 'propositions']);
    } finally {
      await f.fermer();
      await studio.fermer();
    }
  });

  test('écritures hors du studio : autre session (serveur MCP), fichier modifié à la main', async () => {
    const { dossier, studio, appeler } = await ouvrir('externe');
    const f = await ecouter(studio, { ticket: await ticketDe(appeler) });
    try {
      await f.attendre(est('bonjour'));
      const assistant = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
      const p = await assistant.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) });
      assert.deepEqual((await f.attendre(est('propositions', 'nouvelle', p.id))).donnees, { type: 'nouvelle', id: p.id, statut: 'en attente', source: 'assistant' });
      const fichier = join(dossier, 'modules/reservations/domain.json');
      const domaine = JSON.parse(readFileSync(fichier, 'utf8'));
      domaine.entities.Salle.label = { singular: 'Pièce', plural: 'Pièces' };
      writeFileSync(fichier, `${JSON.stringify(domaine, null, 2)}\n`);
      assert.deepEqual((await f.attendre(est('projet', 'modifie'))).donnees, { type: 'modifie', cible: 'projet', fichiers: ['modules/reservations/domain.json'] });
      await f.attendre(est('propositions', 'perimee', p.id));
      // Une écriture qui ne change rien de ce que lit la page (hors du modèle et du registre) ne pousse rien.
      const avant = f.evenements.length;
      writeFileSync(join(dossier, '.defar', 'note.txt'), 'x');
      await pause(300);
      assert.equal(f.evenements.slice(avant).filter((e) => e.type !== 'battement').length, 0, 'une écriture sans effet visible ne pousse rien');
    } finally {
      await f.fermer();
      await studio.fermer();
    }
  });
});

describe('flux poussé : arrêt', () => {
  test('fermeture propre : « fin », flux terminés, aucune connexion ouverte après studio.fermer()', async () => {
    const { studio, appeler } = await ouvrir('arret', { optionsMoteur: { script: () => [{ attente: 5000 }, { reponse: 'trop tard' }] } });
    const flux = [];
    for (let i = 0; i < 3; i += 1) flux.push(await ecouter(studio, { ticket: await ticketDe(appeler) }));
    await Promise.all(flux.map((f) => f.attendre(est('bonjour'))));
    // Une conversation en cours à l'arrêt : elle est arrêtée, sa fin est poussée avant « fin ».
    await appeler('POST', '/api/conversation', { demande: 'longue' });
    await flux[0].attendre(est('conversation', 'debut'));
    assert.ok(await connexions(studio.serveur) >= 3);
    await studio.fermer();
    await Promise.all(flux.map((f) => f.lecture));
    for (const f of flux) {
      assert.equal(f.termine, true, 'le flux est terminé côté client');
      assert.equal(f.evenements.at(-1).type, 'fin');
      assert.equal(f.evenements.at(-2).donnees.type, 'fin', 'fin de la conversation avant celle du flux');
      assert.equal(f.evenements.at(-2).donnees.conversation.statut, 'arrêtée');
    }
    assert.equal(studio.flux.nombre(), 0);
    assert.equal(studio.veille.active(), false);
    assert.equal(await connexions(studio.serveur), 0);
    assert.equal(studio.serveur.listening, false);
    await assert.rejects(fetch(`${studio.base}/api/projet`), 'le studio n\'écoute plus');
  });

  test('liaison coupée : le flux se rouvre avec un nouveau ticket', async () => {
    const { studio, appeler } = await ouvrir('coupure');
    try {
      const f = await ecouter(studio, { ticket: await ticketDe(appeler) });
      await f.attendre(est('bonjour'));
      studio.flux.deconnecter();
      await f.lecture;
      assert.equal(f.termine, true);
      assert.ok(!f.evenements.some((e) => e.type === 'fin'), 'une coupure n\'annonce pas d\'arrêt');
      assert.equal(studio.flux.nombre(), 0);
      const g = await ecouter(studio, { ticket: await ticketDe(appeler) });
      await g.attendre(est('bonjour'));
      await appeler('POST', '/api/propositions', { demande: 'après la coupure', perimetre: PERIMETRE, operations: [OPERATIONS[5]] });
      await g.attendre(est('propositions', 'nouvelle', 'p1'));
      await g.fermer();
    } finally { await studio.fermer(); }
  });
});

test('veille : un événement qui regroupe une saisie notée et l\'écriture d\'un autre processus n\'est pas marqué de la saisie (relecture de l\'étape 9)', async () => {
  const { creerVeille } = await import('../src/studio/flux.js');
  const { appliquerOperations } = await import('../src/edition.js');
  const { clonerEspace, ecrireEspace, fichiersRetires, ouvrirEspace } = await import('../src/espace.js');
  const { empreinteDocument } = await import('../src/empreintes.js');
  const dossier = copie('veille-marque');
  const ecrire = (ops, ecrivain) => {
    const a = ouvrirEspace(dossier, { catalogue: CATALOGUE });
    const { espace: b } = appliquerOperations(a, ops);
    ecrireEspace(clonerEspace(b), { supprimer: fichiersRetires(a, b), ecrivain });
    return b;
  };
  const evenements = [];
  const veille = creerVeille(dossier, { catalogue: CATALOGUE, publier: (type, d) => evenements.push({ type, ...d }), delai: 10_000 });
  try {
    veille.demarrer();
    veille.verifier();
    evenements.length = 0;
    const DOM = 'modules/reservations/domain.json';
    const b = ecrire([{ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label: 'Places' } }], 'studio');
    veille.noterEcriture('e1', { [DOM]: empreinteDocument(b.fichiers.get(DOM)) });
    // Dans la même fenêtre, un autre processus écrit roles.json.
    ecrire([{ op: 'modifierRole', module: 'reservations', role: 'gestionnaire', changements: { description: 'écrit ailleurs' } }], 'assistant lancé à part');
    veille.verifier();
    const projet = evenements.filter((e) => e.type === 'modifie' && e.fichiers);
    assert.equal(projet.length, 1, JSON.stringify(evenements));
    assert.deepEqual(projet[0].fichiers, [DOM, 'modules/reservations/roles.json']);
    assert.equal(projet[0].ecriture, undefined, 'l\'événement n\'est pas ignorable par la page qui a saisi');
    // Seule la saisie notée : l'événement est marqué.
    evenements.length = 0;
    const c = ecrire([{ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label: 'Places assises' } }], 'studio');
    veille.noterEcriture('e2', { [DOM]: empreinteDocument(c.fichiers.get(DOM)) });
    veille.verifier();
    assert.equal(evenements.find((e) => e.fichiers)?.ecriture, 'e2');
    // Le même fichier réécrit par un autre après la saisie (empreinte différente) : pas de marque.
    evenements.length = 0;
    const d = ecrire([{ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label: 'Places (studio)' } }], 'studio');
    veille.noterEcriture('e3', { [DOM]: empreinteDocument(d.fichiers.get(DOM)) });
    ecrire([{ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut: 'capacite', changements: { label: 'Places (ailleurs)' } }], 'assistant lancé à part');
    veille.verifier();
    assert.equal(evenements.find((e) => e.fichiers)?.ecriture, undefined);
  } finally { veille.arreter(); }
});
