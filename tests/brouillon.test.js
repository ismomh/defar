// Brouillon : étapes enregistrées et retour en arrière (src/assistant/brouillon.js, session de l'assistant)
// et API du studio (GET /api/brouillon avec ses étapes, POST /api/brouillon/revenir).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession } from '../src/assistant/outils.js';
import { brouillonOuvert, dossierBrouillon, etapeCourante, etapesActives, revenirAEtape } from '../src/assistant/brouillon.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { DEMANDE, OPERATIONS, PERIMETRE } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-brouillon-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

/** Contenu exact (octets) de tous les fichiers d'un dossier, sans les dossiers et fichiers cachés. */
function arbre(dossier, base = dossier, carte = new Map()) {
  for (const e of readdirSync(dossier, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) arbre(chemin, base, carte);
    else carte.set(relative(base, chemin), readFileSync(chemin));
  }
  return carte;
}
function memeArbre(a, b, message) {
  assert.deepEqual([...a.keys()].sort(), [...b.keys()].sort(), `${message} : mêmes fichiers`);
  for (const [f, octets] of a) assert.ok(octets.equals(b.get(f)), `${message} : ${f} identique octet pour octet`);
}

// Trois demandes successives, chacune une étape du brouillon.
const ETAPE_1 = { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) };
const ETAPE_2 = { demande: 'Préciser le commentaire', perimetre: [{ module: 'reservations', entite: 'Reservation' }], operations: [OPERATIONS[4]] };
const ETAPE_3 = { demande: 'Le demandeur consulte les salles', perimetre: [{ module: 'reservations', role: 'demandeur' }], operations: [OPERATIONS[5]] };

describe('nom du brouillon ouvert par une acceptation', () => {
  test('demande longue : coupée à un mot, avec des points de suspension ; courte : telle quelle', async () => {
    assert.ok(DEMANDE.length > 80, 'la demande d\'exemple dépasse 80 caractères');
    const dossier = copie('nom-long');
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    const p = await session.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) });
    await session.accepter(p.id, null, { brouillon: true });
    const nom = brouillonOuvert(dossier).nom;
    assert.ok(nom.endsWith('…'), nom);
    assert.ok(nom.length <= 80, `${nom.length} caractères`);
    assert.ok(DEMANDE.startsWith(nom.slice(0, -1)), 'début de la demande');
    assert.doesNotMatch(nom, /[\s,;:]…$/, 'ni espace ni ponctuation avant les points de suspension');
    const autre = copie('nom-court');
    const s2 = ouvrirSession(autre, { catalogue: CATALOGUE, enregistrer: true });
    const q = await s2.proposer({ ...ETAPE_2 });
    await s2.accepter(q.id, null, { brouillon: true });
    assert.equal(brouillonOuvert(autre).nom, 'Préciser le commentaire');
  });
});

describe('étapes d\'un brouillon (bibliothèque)', () => {
  test('chaque acceptation est une étape ; revenir à l\'étape N rétablit exactement son état', async () => {
    const dossier = copie('etapes');
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const etat0 = arbre(dossier);

    const p1 = await session.proposer(ETAPE_1);
    const a1 = await session.accepter(p1.id, null, { brouillon: true });
    assert.equal(a1.cible, 'brouillon');
    assert.equal(a1.etape, 1);
    const etat1 = arbre(dossierBrouillon(dossier));
    const p2 = await session.proposer(ETAPE_2);
    assert.equal((await session.accepter(p2.id)).etape, 2);
    const etat2 = arbre(dossierBrouillon(dossier));
    const p3 = await session.proposer(ETAPE_3);
    assert.equal((await session.accepter(p3.id)).etape, 3);
    const p4 = await session.proposer({ demande: 'en attente', perimetre: [{ module: 'reservations' }], operations: [OPERATIONS[2]] });

    let fiche = brouillonOuvert(dossier);
    assert.deepEqual(fiche.etapes.map((e) => [e.numero, e.precedente, e.proposition, e.source, e.statut]), [[1, 0, p1.id, 'studio', 'active'], [2, 1, p2.id, 'studio', 'active'], [3, 2, p3.id, 'studio', 'active']]);
    assert.equal(fiche.etapes[0].demande, DEMANDE);
    assert.ok(fiche.etapes[0].changements.some((c) => /Motif de rejet/.test(c)), 'résumés de la plateforme');
    assert.ok(fiche.etapes[1].changements.length >= 1 && fiche.etapes[1].changements.every((c) => !/Motif de rejet/.test(c)), 'les résumés d\'une étape partent de la précédente');
    assert.ok(fiche.etapes.every((e) => e.date && /^[0-9a-f]{64}$/.test(e.empreinte)));
    assert.equal(etapeCourante(fiche), 3);
    assert.deepEqual(fiche.propositions, [p1.id, p2.id, p3.id]);
    assert.ok(!readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8').includes('MotifRejet'), 'le projet n\'est pas touché');

    // Retour à l'étape 1.
    const r = await session.revenirBrouillon(1);
    assert.equal(r.etape, 1);
    memeArbre(arbre(dossierBrouillon(dossier)), etat1, 'après retour à l\'étape 1');
    // Péremption par fichiers (conception-edition-directe.md, section 12) : p2, préparée sur l'état 1, et p3, préparée
    // sur l'état 2 mais qui n'écrit que roles.json, inchangé entre les états 1 et 2, sont toutes deux en attente.
    assert.deepEqual(r.annulees, [{ numero: 2, proposition: p2.id, statut: 'en attente' }, { numero: 3, proposition: p3.id, statut: 'en attente' }]);
    assert.deepEqual(r.validation, { valide: true, erreurs: 0, avertissements: r.validation.avertissements });
    fiche = brouillonOuvert(dossier);
    assert.deepEqual(fiche.etapes.map((e) => e.statut), ['active', 'annulée', 'annulée']);
    assert.deepEqual(fiche.etapes[1].annulee.retour, 1);
    assert.deepEqual(fiche.propositions, [p1.id]);
    assert.deepEqual(fiche.retours.map((x) => [x.etape, x.annulees]), [[1, [2, 3]]]);
    assert.equal(etapeCourante(fiche), 1);
    assert.ok(!existsSync(join(dossier, '.defar/brouillon/etapes/3')), 'l\'état d\'une étape annulée n\'est plus gardé');

    // Traçabilité du registre : la décision annulée est gardée ; le statut suit l'état rétabli.
    const enregistree = lireJson(join(dossier, '.defar/propositions', `${p2.id}.json`));
    assert.equal(enregistree.statut, 'en attente');
    assert.equal(enregistree.decision, undefined);
    assert.equal(enregistree.annulations.length, 1);
    assert.deepEqual({ ...enregistree.annulations[0], date: null, decision: null }, { date: null, brouillon: 'b1', etape: 2, retour: 1, decision: null });
    assert.equal(enregistree.annulations[0].decision.etape, 2);
    assert.equal(session.proposition(p2.id).statut, 'en attente', 'préparée sur l\'état 1 : de nouveau acceptable');
    assert.equal(session.proposition(p3.id).statut, 'en attente', 'roles.json, qu\'elle écrit, a l\'empreinte de sa préparation');
    assert.equal(session.proposition(p4.id).statut, 'en attente', 'préparée sur un état annulé, mais workflow.json, qu\'elle écrit, n\'a pas changé');
    assert.equal(session.proposition(p1.id).statut, 'acceptée');
    assert.equal(session.propositions().find((x) => x.id === p2.id).annulations, 1);

    // Rejouer l'étape annulée donne exactement le même état, sous un nouveau numéro.
    const a4 = await session.accepter(p2.id);
    assert.equal(a4.etape, 4);
    memeArbre(arbre(dossierBrouillon(dossier)), etat2, 'p2 acceptée de nouveau');
    fiche = brouillonOuvert(dossier);
    assert.deepEqual(etapesActives(fiche).map((e) => [e.numero, e.precedente]), [[1, 0], [4, 1]]);
    assert.equal(fiche.etapes.find((e) => e.numero === 4).empreinte, fiche.etapes.find((e) => e.numero === 2).empreinte);
    assert.equal(lireJson(join(dossier, '.defar/propositions', `${p2.id}.json`)).annulations.length, 1, 'l\'annulation reste tracée');

    // Retour à l'ouverture : le brouillon redevient la copie du projet.
    const r0 = await session.revenirBrouillon(0);
    assert.deepEqual(r0.annulees.map((e) => e.numero), [1, 4]);
    memeArbre(arbre(dossierBrouillon(dossier)), etat0, 'après retour à l\'étape 0');
    assert.deepEqual(brouillonOuvert(dossier).propositions, []);
    assert.equal(session.proposition(p1.id).statut, 'en attente');
    assert.equal(session.proposition(p2.id).statut, 'périmée', 'préparée sur l\'état 1, qui n\'est plus : domain.json, qu\'elle écrit, a changé');
    assert.match(session.proposition(p2.id).peremption.texte, /Domaine du module .* a changé depuis sa préparation/);
    assert.equal(session.proposition(p3.id).statut, 'en attente', 'roles.json n\'a pas changé depuis sa préparation');

    // Retours refusés.
    await assert.rejects(session.revenirBrouillon(0), /déjà à l'étape 0/);
    await assert.rejects(session.revenirBrouillon(2), /l'étape 2 est annulée/);
    await assert.rejects(session.revenirBrouillon(9), /pas d'étape 9/);
    await assert.rejects(session.revenirBrouillon(-1), /étape invalide/);
    await assert.rejects(session.revenirBrouillon('1'), /étape invalide/);
  });

  test('publier après un retour : le projet reçoit l\'état de l\'étape rétablie ; seules les étapes actives sont publiées', async () => {
    const dossier = copie('publication');
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p1 = await session.proposer(ETAPE_1);
    await session.accepter(p1.id, null, { brouillon: true });
    const etat1 = arbre(dossierBrouillon(dossier));
    const p2 = await session.proposer(ETAPE_2);
    await session.accepter(p2.id);
    await session.revenirBrouillon(1);
    const pub = await session.publierBrouillon();
    memeArbre(arbre(dossier), etat1, 'projet publié');
    assert.deepEqual(pub.fiche.etapes.map((e) => [e.numero, e.statut]), [[1, 'active'], [2, 'annulée']]);
    assert.deepEqual(pub.fiche.propositions, [p1.id]);
    const archive = lireJson(join(dossier, '.defar/brouillons/b1.json'));
    assert.equal(archive.etapes.length, 2);
    assert.equal(lireJson(join(dossier, '.defar/propositions', `${p1.id}.json`)).decision.publication.statut, 'publié');
    const p2Final = lireJson(join(dossier, '.defar/propositions', `${p2.id}.json`));
    assert.equal(p2Final.decision, undefined, 'une proposition annulée n\'est pas notée publiée');
    assert.equal(session.proposition(p2.id).statut, 'en attente', 'préparée sur l\'état 1, devenu celui du projet : acceptable de nouveau');
  });

  test('sans brouillon ouvert, ou sur l\'étape courante : refus', async () => {
    const dossier = copie('refus');
    assert.throws(() => revenirAEtape(dossier, 0), /aucun brouillon ouvert/);
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
    await session.ouvrirBrouillon('vide');
    assert.ok(existsSync(join(dossier, '.defar/brouillon/etapes/0/app.json')), 'l\'état d\'ouverture est gardé');
    await assert.rejects(session.revenirBrouillon(0), /déjà à l'étape 0/);
  });
});

describe('étapes d\'un brouillon (API du studio)', () => {
  test('GET /api/brouillon montre les étapes ; POST /api/brouillon/revenir ; 409 pendant une conversation', async () => {
    const dossier = copie('studio');
    // Le moteur simulé attend avant de répondre : la conversation reste « en cours » le temps du test.
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', optionsMoteur: { script: () => [{ attente: 3000 }, { reponse: 'fini' }] } });
    const appeler = async (methode, chemin, corps, jeton = studio.jeton) => {
      const r = await fetch(studio.base + chemin, { method: methode, headers: { 'x-defar-jeton': jeton, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
      return { status: r.status, corps: await r.json().catch(() => null) };
    };
    try {
      const p1 = (await appeler('POST', '/api/propositions', ETAPE_1)).corps.id;
      const a1 = await appeler('POST', `/api/propositions/${p1}/accepter`, { brouillon: true });
      assert.equal(a1.corps.etape, 1);
      const etat1 = arbre(dossierBrouillon(dossier));
      const p2 = (await appeler('POST', '/api/propositions', ETAPE_2)).corps.id;
      assert.equal((await appeler('POST', `/api/propositions/${p2}/accepter`, {})).corps.etape, 2);

      let b = (await appeler('GET', '/api/brouillon')).corps;
      assert.equal(b.etape, 2);
      assert.deepEqual(b.etapes.map((e) => [e.numero, e.proposition, e.statut]), [[1, p1, 'active'], [2, p2, 'active']]);
      assert.equal(b.etapes[1].demande, 'Préciser le commentaire');
      assert.ok(b.etapes[1].changements.length >= 1);

      // Sûreté : jeton exigé, corps JSON, numéro valide.
      assert.equal((await appeler('POST', '/api/brouillon/revenir', { etape: 1 }, 'faux')).status, 401);
      assert.equal((await appeler('POST', '/api/brouillon/revenir', { etape: 'un' })).status, 400);
      assert.equal((await appeler('POST', '/api/brouillon/revenir', { etape: 7 })).status, 400);

      // Une conversation en cours : refus 409, rien ne change.
      assert.equal((await appeler('POST', '/api/conversation', { demande: 'une demande' })).status, 202);
      const refus = await appeler('POST', '/api/brouillon/revenir', { etape: 1 });
      assert.equal(refus.status, 409);
      assert.match(refus.corps.erreur, /conversation de l'assistant est en cours/);
      assert.equal((await appeler('GET', '/api/brouillon')).corps.etape, 2);
      await appeler('POST', '/api/conversation/arreter', {});
      await studio.conversations.attendre();

      const r = await appeler('POST', '/api/brouillon/revenir', { etape: 1 });
      assert.equal(r.status, 200);
      assert.equal(r.corps.etape, 1);
      assert.deepEqual(r.corps.annulees, [{ numero: 2, proposition: p2, statut: 'en attente' }]);
      assert.equal(r.corps.validation.valide, true);
      memeArbre(arbre(dossierBrouillon(dossier)), etat1, 'brouillon après retour par l\'API');
      b = (await appeler('GET', '/api/brouillon')).corps;
      assert.equal(b.etape, 1);
      assert.deepEqual(b.etapes.map((e) => e.statut), ['active', 'annulée']);
      assert.ok(b.changements.some((c) => /Motif de rejet/.test(c.resume)));
      const vue = (await appeler('GET', `/api/propositions/${p2}`)).corps;
      assert.equal(vue.statut, 'en attente');
      assert.equal(vue.annulations[0].retour, 1);
      // Le studio montre l'état rétabli.
      assert.deepEqual((await appeler('GET', '/api/projet')).corps.brouillon.propositions, [p1]);
    } finally {
      await studio.fermer();
    }
  });
});

test('publier : un renommage accepté dans le brouillon met à jour la provenance du projet ; une clé changée aussi par l\'atelier fait refuser la publication (relecture de l\'étape 9)', async () => {
  const PROV = 'modules/reservations/implementations/dotnet-react/provenance.json';
  const renommage = { demande: 'renommer la règle', perimetre: [{ module: 'reservations' }], operations: [{ op: 'renommer', module: 'reservations', genre: 'regle', ancien: 'pasDeChevauchement', nouveau: 'sansChevauchement', pourquoi: 'nom' }] };
  // Cas simple : le projet n'a pas changé depuis l'ouverture ; la provenance publiée porte le nouveau nom.
  const d = copie('provenance-renommee');
  const S = ouvrirSession(d, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  const p = await S.proposer(renommage);
  await S.accepter(p.id, null, { brouillon: true, version: p.version });
  assert.ok('reservations:rules.sansChevauchement' in lireJson(join(dossierBrouillon(d), PROV)));
  const pub = await S.publierBrouillon();
  const prov = lireJson(join(d, PROV));
  assert.ok('reservations:rules.sansChevauchement' in prov, 'la provenance du projet suit le renommage');
  assert.ok(!('reservations:rules.pasDeChevauchement' in prov));
  assert.ok(pub.ecrits.includes(PROV));
  assert.ok(pub.fiche.changements.some((c) => c.includes('sansChevauchement') && c.includes('provenance.json')), pub.fiche.changements.join('\n'));

  // L'atelier écrit une autre clé de la provenance pendant le brouillon : elle est gardée, le renommage est reporté.
  const d2 = copie('provenance-fusionnee');
  const S2 = ouvrirSession(d2, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  const p2 = await S2.proposer(renommage);
  await S2.accepter(p2.id, null, { brouillon: true, version: p2.version });
  const atelier = lireJson(join(d2, PROV));
  const autre = Object.keys(atelier).find((k) => k !== 'reservations:rules.pasDeChevauchement');
  atelier[autre] = { ...atelier[autre], note: 'reprise par l\'atelier' };
  writeFileSync(join(d2, PROV), `${JSON.stringify(atelier, null, 2)}\n`);
  await S2.publierBrouillon();
  const fusion = lireJson(join(d2, PROV));
  assert.equal(fusion[autre].note, 'reprise par l\'atelier');
  assert.ok('reservations:rules.sansChevauchement' in fusion);
  assert.ok(!('reservations:rules.pasDeChevauchement' in fusion));

  // L'atelier change la clé même que le renommage retire : publication refusée, le fichier nommé, rien n'est écrit.
  const d3 = copie('provenance-conflit');
  const S3 = ouvrirSession(d3, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  const p3 = await S3.proposer(renommage);
  await S3.accepter(p3.id, null, { brouillon: true, version: p3.version });
  const conflit = lireJson(join(d3, PROV));
  conflit['reservations:rules.pasDeChevauchement'] = { ...conflit['reservations:rules.pasDeChevauchement'], note: 'atelier' };
  writeFileSync(join(d3, PROV), `${JSON.stringify(conflit, null, 2)}\n`);
  const avant = arbre(d3);
  await assert.rejects(S3.publierBrouillon(), (e) => e.code === 'implementation-changee' && e.message.includes(PROV));
  memeArbre(arbre(d3), avant, 'publication refusée');
  assert.ok(brouillonOuvert(d3), 'le brouillon reste ouvert');
});
