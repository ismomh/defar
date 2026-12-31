// Application d'office et annulation d'une proposition (docs/conception-application-d-office.md).
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { appliquerOperations } from '../src/edition.js';
import { brouillonOuvert, etapesActives } from '../src/assistant/brouillon.js';
import { moteurSimule } from '../src/assistant/moteurs/simule.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { empreinteEspace } from '../src/assistant/propositions.js';
import { defaireChangement } from '../src/defaire.js';
import { ouvrirEspace } from '../src/espace.js';
import { composerRevue } from '../src/studio/blocs-revue.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-office-')); });
after(() => rmSync(temporaire, { recursive: true, force: true }));
let n = 0;
const copie = () => {
  const d = join(temporaire, `projet-${n += 1}`);
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const session = (d = copie()) => ouvrirSession(d, { catalogue: CATALOGUE, enregistrer: true });
const M = { module: 'reservations' };
const attribut = (nom, entite = 'Salle', reste = {}) => ({ op: 'ajouterAttribut', ...M, entite, attribut: nom, definition: { type: 'text', label: nom, maxLength: 100 }, pourquoi: 'essai', ...reste });
const demande = (nom, ...operations) => ({ demande: nom, perimetre: [M], operations });
const ECRAN = { ...M, fonctionnalite: 'reserver-salle', ecran: 'reservation-detail' };
const champ = (nom) => ({ op: 'ajouterComposant', ...ECRAN, parent: '/content/1/tabs/content/0', composant: { field: { bind: nom } }, pourquoi: 'essai' });
const proposerEtAppliquer = async (s, d) => { const { id } = await s.proposer(d); return { id, ...(await s.appliquer(id)) }; };

describe('appliquer d\'office', () => {
  test('ce qui ne demande pas de relecture va dans le brouillon, jamais dans le projet, avec ses hypothèses à confirmer', async () => {
    const d = copie();
    const s = session(d);
    const avant = empreinteEspace(ouvrirEspace(d));
    const r = await proposerEtAppliquer(s, demande('Une note', attribut('note'), attribut('remarque', 'Salle', { hypothese: true })));
    assert.equal(r.appliquee, true, JSON.stringify(r.raisons));
    assert.equal(r.hypotheses, 1);
    assert.equal(empreinteEspace(ouvrirEspace(d)), avant, 'le projet n\'a pas bougé');
    const p = s.proposition(r.id);
    assert.equal(p.statut, 'acceptée');
    assert.equal(p.decision.office, true);
    assert.deepEqual(etapesActives(brouillonOuvert(d)).map((e) => e.office), [{ hypotheses: 1 }]);
  });

  test('réunir un rôle neuf dans un rôle applicatif existant attend un accord, qui nomme ce rôle et les personnes concernées', async () => {
    const s = session();
    const r = await proposerEtAppliquer(s, {
      demande: 'Consulter les salles', perimetre: [M, { ...M, role: 'consultant' }, { application: true }],
      operations: [
        { op: 'ajouterRole', ...M, role: 'consultant', label: 'Consultant', entites: { Salle: 'read' }, pourquoi: 'essai' },
        { op: 'exporter', ...M, genre: 'role', element: 'consultant', pourquoi: 'essai' },
        { op: 'modifierRoleApplication', role: 'directeur', inclure: ['reservations:consultant'], pourquoi: 'essai' },
      ],
    });
    assert.equal(r.appliquee, false);
    assert.match(r.raisons.join(), /un droit/);
    const p = s.proposition(r.id);
    const q = composerRevue(s.actualiser(), p).questions[2];
    assert.equal(q.question, '« Directeur » réunit aussi le rôle « Consultant » : est-ce voulu ?');
    assert.equal(q.precision, 'Ce rôle est porté par Ibrahima Sow dans le jeu d\'essai.');
  });

  test('une version que l\'IA corrige d\'elle-même ne se dit pas demandée par la personne', async () => {
    const s = session();
    const { id } = await s.proposer(demande('Une note', attribut('note')));
    await s.proposer({ ...demande('Une note', attribut('remarque')), remplace: id });
    const seule = await s.appliquer(id);
    assert.equal(seule.appliquee, false);
    assert.match(seule.raisons.join(), /version corrigée par l'assistant/);
    assert.doesNotMatch(seule.raisons.join(), /vous avez demandée/);
    await s.demanderRetouche(id, { texte: 'Plus court' });
    await s.proposer({ ...demande('Une note', attribut('rem')), remplace: id });
    assert.match((await s.appliquer(id)).raisons.join(), /retouche que vous avez demandée/);
    await s.proposer({ ...demande('Une note', attribut('mot')), remplace: id });
    assert.match((await s.appliquer(id)).raisons.join(), /version corrigée par l'assistant/, 'une retouche déjà faite ne couvre pas la version suivante');
  });

  test('un droit, une suppression, un débordement ou une erreur attendent quelqu\'un, et la liste dit pourquoi', async () => {
    const s = session();
    const cas = [
      [demande('Droits', { op: 'accorderFonctionnalite', ...M, role: 'demandeur', fonctionnalite: 'gerer-salles', pourquoi: 'essai' }), /un droit/],
      [demande('Retrait', { op: 'supprimerAttribut', ...M, entite: 'Reservation', attribut: 'commentaire', pourquoi: 'essai' }), /supprime/],
      [{ ...demande('Débordement', attribut('note')), perimetre: [{ ...M, entite: 'Reservation' }] }, /au-delà de la demande/],
      [demande('Erreur', { op: 'ajouterRelation', ...M, entite: 'Salle', relation: 'inconnue', definition: { kind: 'manyToOne', target: 'Absente', label: 'Absente' }, pourquoi: 'essai' }), /erreur dans le modèle/],
    ];
    for (const [d, motif] of cas) {
      const r = await proposerEtAppliquer(s, d);
      assert.equal(r.appliquee, false, d.demande);
      assert.match(r.raisons.join(' ; '), motif);
      assert.match(s.propositions().find((p) => p.id === r.id).retenue.join(' ; '), motif);
    }
    assert.equal(s.brouillon(), null, 'aucun brouillon ouvert pour rien');
  });

  test('un scénario qui ne passerait plus retient la proposition', async () => {
    // Un attribut obligatoire que les scénarios ne saisissent pas.
    const r = await proposerEtAppliquer(session(), demande('Obligatoire', { op: 'ajouterAttribut', ...M, entite: 'Reservation', attribut: 'service', definition: { type: 'text', label: 'Service', required: true }, pourquoi: 'essai' }));
    assert.equal(r.appliquee, false);
    assert.match(r.raisons.join(), /scénario|vérification|erreur/);
  });

  test('une proposition annulée une fois ne revient jamais d\'office', async () => {
    const s = session();
    const r = await proposerEtAppliquer(s, demande('Une note', attribut('note')));
    await s.annuler(r.id);
    assert.match((await s.appliquer(r.id)).raisons.join(), /déjà été annulée/);
    await s.accepter(r.id, null, { brouillon: true });
    assert.equal(s.proposition(r.id).statut, 'acceptée', 'une personne peut toujours la garder');
  });
});

describe('annuler une proposition acceptée', () => {
  // Chaque lot est une proposition ; annuler la k-ième doit donner le modèle qu'on aurait eu sans elle.
  const LOTS = [
    [attribut('note')],
    [attribut('etage'), { op: 'modifierAttribut', ...M, entite: 'Salle', attribut: 'nom', changements: { help: 'Nom affiché sur la porte' }, pourquoi: 'essai' }],
    [attribut('consigne', 'Reservation'), champ('consigne')],
    [attribut('remarque', 'Reservation'), champ('remarque')],
    [{ op: 'ajouterEntite', ...M, entite: 'Motif', definition: { label: { singular: 'Motif', plural: 'Motifs' }, display: 'libelle', attributes: { libelle: { type: 'text', required: true } } }, pourquoi: 'essai' }],
  ];
  for (const k of LOTS.keys()) {
    test(`la ${k + 1}e de ${LOTS.length} : le reste demeure, à l'identique`, async () => {
      const d = copie();
      const s = session(d);
      const ids = [];
      for (const [i, ops] of LOTS.entries()) { const { id } = await s.proposer(demande(`Lot ${i + 1}`, ...ops)); await s.accepter(id, null, { brouillon: true }); ids.push(id); }
      const r = await s.annuler(ids[k]);
      const attendu = appliquerOperations(ouvrirEspace(d), LOTS.filter((_, i) => i !== k).flat().map(({ pourquoi, ...op }) => op)).espace;
      assert.equal(empreinteEspace(s.actualiser()), empreinteEspace(attendu));
      assert.equal(r.etape, LOTS.length + 1, 'l\'annulation est une étape de plus');
      const fiche = brouillonOuvert(d);
      assert.equal(fiche.etapes[k].defaite, r.etape);
      assert.ok(!fiche.propositions.includes(ids[k]));
      assert.match(s.proposition(ids[k]).statut, /^(en attente|périmée)$/, 'de nouveau à relire');
    });
  }

  test('refusée, sans rien écrire, si la suite s\'appuie dessus ou a touché la même chose', async () => {
    const s = session();
    const passer = async (d) => { const { id } = await s.proposer(d); await s.accepter(id, null, { brouillon: true }); return id; };
    const consigne = await passer(demande('Consigne', attribut('consigne', 'Reservation')));
    await passer(demande('Montrer la consigne', champ('consigne')));
        await assert.rejects(s.annuler(consigne), (e) => e.code === 'annulation-en-conflit' && /s'appuient dessus/.test(e.message) && /étape 0/.test(e.message));
    const aide = (help) => demande('Aide', { op: 'modifierAttribut', ...M, entite: 'Salle', attribut: 'nom', changements: { help }, pourquoi: 'essai' });
    const premiere = await passer(aide('Première'));
    await passer(aide('Seconde'));
    await assert.rejects(s.annuler(premiere), (e) => e.code === 'annulation-en-conflit' && /touché la même chose/.test(e.message) && /Salle/.test(e.message));
    const note = await passer(demande('Note', attribut('note')));
    await passer(demande('Renommer', { op: 'renommer', ...M, genre: 'membre', entite: 'Salle', ancien: 'note', nouveau: 'memo', pourquoi: 'essai' }));
    await assert.rejects(s.annuler(note), /renommé depuis/);
    assert.equal(s.proposition(consigne).statut, 'acceptée');
    assert.ok(!brouillonOuvert(s.dossier).etapes.some((e) => e.annule), 'aucune étape d\'annulation');
  });

  test('revenir avant une annulation remet la proposition dans le brouillon', async () => {
    const s = session();
    const a = await proposerEtAppliquer(s, demande('Note', attribut('note')));
    const b = await proposerEtAppliquer(s, demande('Étage', attribut('etage')));
    const plein = empreinteEspace(s.actualiser());
    await s.annuler(a.id);
    await s.revenirBrouillon(2);
    assert.equal(empreinteEspace(s.actualiser()), plein);
    assert.equal(s.proposition(a.id).statut, 'acceptée');
    assert.equal(s.proposition(a.id).decision.office, true);
    assert.deepEqual([...brouillonOuvert(s.dossier).propositions].sort(), [a.id, b.id].sort());
    // Et revenir avant tout remet les deux en attente, même après une nouvelle annulation.
    await s.annuler(a.id);
    await s.revenirBrouillon(0);
    for (const { id } of [a, b]) assert.match(s.proposition(id).statut, /^(en attente|périmée)$/);
    assert.deepEqual(brouillonOuvert(s.dossier).propositions, []);
  });

  test('publiée : le refus dit quoi faire', async () => {
    const s = session();
    const r = await proposerEtAppliquer(s, demande('Note', attribut('note')));
    await s.publierBrouillon();
    await assert.rejects(s.annuler(r.id), /déjà publiée ; repartez plutôt d'une version antérieure/);
  });
});

test('fusion : éléments sans nom, ordre et conflits', () => {
  const espace = (x) => ({ fichiers: new Map([['f.json', x]]), ressources: new Map() });
  const defaire = (depuis, courant, cible) => { const r = defaireChangement(espace(depuis), espace(courant), espace(cible)); return r.conflits.length ? 'conflit' : r.fichiers.get('f.json'); };
  const c = (bind) => ({ field: { bind } });
  // Ajouté par le changement ; autour, un voisin retiré et un autre ajouté depuis.
  assert.deepEqual(defaire([c('a'), c('b'), c('c')], [c('b'), c('c'), c('d')], [c('a'), c('c')]), [c('c'), c('d')]);
  // Retiré par le changement : il revient à sa place.
  assert.deepEqual(defaire([c('a'), c('c')], [c('a'), c('c'), c('d')], [c('a'), c('b'), c('c')]), [c('a'), c('b'), c('c'), c('d')]);
  assert.deepEqual(Object.keys(defaire({ a: 1, c: 1 }, { a: 1, c: 1, d: 1 }, { a: 1, b: 1, c: 1 })), ['a', 'b', 'c', 'd']);
  // Un même contenant changé des deux côtés, à deux endroits, puis au même.
  assert.deepEqual(defaire([{ card: { title: 'B', note: 1 } }], [{ card: { title: 'B', note: 2 } }], [{ card: { title: 'A', note: 1 } }]), [{ card: { title: 'A', note: 2 } }]);
  assert.equal(defaire([{ card: { title: 'B' } }], [{ card: { title: 'C' } }], [{ card: { title: 'A' } }]), 'conflit');
  // Ajouté par le changement puis modifié depuis : rien n'est décidé à la place de la personne.
  assert.equal(defaire([c('a'), { card: { title: 'x' } }], [c('a'), { card: { title: 'y' } }], [c('a')]), 'conflit');
  assert.equal(defaire({ a: { x: 1 } }, { a: { x: 2 } }, {}), 'conflit');
  // Ajouté par le changement puis retiré depuis : plus rien à défaire.
  assert.deepEqual(defaire(['a', 'b'], ['a', 'z'], ['a']), ['a', 'z']);
});

test('assistant du studio : autorisé pour une conversation, il applique, laisse les variantes, et annule son travail', async () => {
  const d = copie();
  const script = [
    { outil: 'proposer', entree: demande('Une note', attribut('note')) },
    { outil: 'proposer', entree: { ...demande('Une variante', attribut('variante')), aRelire: true } },
    { outil: 'proposer', entree: demande('À défaire', attribut('erreur')) },
    { outil: 'annuler', entree: { id: 'p3' } },
    { reponse: 'Fait.' },
  ];
  const studio = await demarrerStudio(d, { catalogue: CATALOGUE, moteur: moteurSimule({ script }) });
  const api = async (chemin, corps) => { const r = await fetch(`http://127.0.0.1:${studio.port}${chemin}`, { method: corps ? 'POST' : 'GET', headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps && JSON.stringify(corps) }); return { status: r.status, corps: await r.json() }; };
  const attendre = async () => { for (;;) { const { corps: { conversation: c } } = await api('/api/conversation'); if (c.statut !== 'en cours') return c; await new Promise((ok) => { setTimeout(ok, 30); }); } };
  try {
    await api('/api/conversation', { demande: 'Trois choses', office: true });
    const c = await attendre();
    assert.equal(c.office, true);
    const etat = async () => Object.fromEntries((await api('/api/propositions')).corps.map((p) => [p.id, p.statut === 'périmée' ? 'en attente' : p.statut]));
    assert.deepEqual(await etat(), { p1: 'acceptée', p2: 'en attente', p3: 'en attente' }, JSON.stringify(c.evenements.filter((e) => e.erreur)));
    // Sur demande : tout ce qui attend, sauf ce qui a déjà été annulé.
    const r = await api('/api/propositions/appliquer', { ids: ['p3', 'p2', 'p9'] });
    assert.deepEqual(r.corps.resultats.map((x) => [x.id, x.appliquee]), [['p2', true], ['p3', false], ['p9', false]]);
    assert.equal((await api('/api/propositions/appliquer', { ids: [] })).status, 400);
    // Annulée depuis le studio ; le projet, lui, n'a jamais changé.
    assert.equal((await api('/api/propositions/p1/annuler', {})).status, 200);
    assert.deepEqual(await etat(), { p1: 'en attente', p2: 'acceptée', p3: 'en attente' });
    assert.equal((await api('/api/propositions/p1/annuler', {})).status, 400, 'déjà annulée');
    assert.equal(readFileSync(join(d, 'modules/reservations/domain.json'), 'utf8').includes('variante'), false);

    // Sans autorisation, rien ne change : ni application, ni outil annuler.
    await api('/api/conversation', { demande: 'Sans autorisation' });
    const sans = await attendre();
    assert.equal(sans.office, undefined);
    assert.ok(sans.evenements.some((e) => e.type === 'resultat' && e.outil === 'annuler' && e.erreur));
    assert.equal(Object.values(await etat()).filter((x) => x === 'acceptée').length, 1);
  } finally { await studio.fermer(); }
});
