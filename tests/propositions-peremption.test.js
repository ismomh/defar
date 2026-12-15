// Péremption par fichiers et recalcul des propositions (docs/conception-edition-directe.md, décision 8, section 12,
// étape 3 de la section 17 ; tests de la section 19, « Péremption ») : empreintes des fichiers écrits enregistrées à la
// préparation, statut « périmée » toujours calculé et jamais écrit au registre, rejeu à l'ouverture de la revue,
// acceptation sur la version relue, recalcul sous le même identifiant, registres d'avant, serveur MCP lancé à part.
//
// Une « saisie » de l'analyste est simulée par l'écriture d'une opération typée dans le projet (ecrireEspace, sous le
// verrou commun) : la route des saisies directes n'existe qu'à l'étape 5 ; ce qui compte ici est qu'un fichier du
// projet change hors de la proposition.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession } from '../src/assistant/outils.js';
import { creerOutils, executerOutil } from '../src/assistant/outils-mcp.js';
import { appliquerOperations } from '../src/edition.js';
import { clonerEspace, ecrireEspace, fichiersRetires, ouvrirEspace } from '../src/espace.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
let temporaire;
let n = 0;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-peremption-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (projet = 'gestion-salles') => {
  n += 1;
  const d = join(temporaire, `${projet}-${n}`);
  cpSync(join(racine, 'examples', projet), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (dossier, f) => JSON.parse(readFileSync(join(dossier, f), 'utf8'));
const DOMAINE = 'modules/reservations/domain.json';

/** Saisie simulée : les opérations, appliquées et écrites dans le projet sous le verrou commun. */
function saisir(dossier, operations) {
  const avant = ouvrirEspace(dossier, { catalogue: CATALOGUE });
  const { espace: apres } = appliquerOperations(avant, operations);
  ecrireEspace(clonerEspace(apres), { supprimer: fichiersRetires(avant, apres), ecrivain: 'studio' });
}

const libelle = (attribut, label, entite = 'Salle') => ({ op: 'modifierAttribut', module: 'reservations', entite, attribut, changements: { label }, pourquoi: 'libellé' });
const proposition = (operations, demande = 'Une demande') => ({ demande, perimetre: [{ module: 'reservations' }], operations });
/** Statuts écrits au registre (fichiers .defar/propositions/p*.json). */
const statutsEcrits = (dossier) => readdirSync(join(dossier, '.defar/propositions')).filter((f) => /^p\d+\.json$/.test(f)).map((f) => lireJson(dossier, `.defar/propositions/${f}`).statut);

/** Studio sur une copie ; appeler(methode, chemin, corps) rend { status, corps }. */
async function studioSur(dossier) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(studio.base + chemin, { method: methode, headers: { 'x-defar-jeton': studio.jeton, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  return { studio, appeler };
}

describe('péremption par fichiers (statut calculé)', () => {
  test('la préparation enregistre l\'empreinte de chaque fichier écrit ; la page ni l\'assistant ne la reçoivent', async () => {
    const dossier = copie();
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await s.proposer(proposition([libelle('nom', 'Nom de la salle'), { op: 'accorderFonctionnalite', module: 'reservations', role: 'demandeur', fonctionnalite: 'gerer-salles', pourquoi: 'x' }]));
    assert.equal(p.empreintesEcrites, undefined, 'rien de plus dans la réponse de proposer');
    const enregistree = lireJson(dossier, `.defar/propositions/${p.id}.json`);
    assert.deepEqual(Object.keys(enregistree.empreintesEcrites), [DOMAINE, 'modules/reservations/roles.json']);
    assert.ok(Object.values(enregistree.empreintesEcrites).every((h) => /^[0-9a-f]{64}$/.test(h)));
    const lue = s.proposition(p.id);
    assert.equal(lue.empreintesEcrites, undefined);
    assert.equal(lue.version, enregistree.empreinte, 'la version relue est la base enregistrée');
  });

  test('une saisie sur un autre module laisse une proposition en attente ; sur le même fichier, elle la périme', async () => {
    const dossier = copie('suivi-achats');
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await s.proposer({ demande: 'Libellé', perimetre: [{ module: 'achats' }], operations: [{ op: 'modifierAttribut', module: 'achats', entite: 'DemandeAchat', attribut: 'objet', changements: { label: 'Objet de la demande' }, pourquoi: 'x' }] });
    saisir(dossier, [{ op: 'modifierAttribut', module: 'budget', entite: 'Engagement', attribut: 'objet', changements: { label: 'Objet de l\'engagement' } }]);
    assert.equal(s.propositions().find((x) => x.id === p.id).statut, 'en attente', 'saisie sur le module budget');
    assert.equal(s.proposition(p.id).peremption, undefined);
    saisir(dossier, [{ op: 'modifierAttribut', module: 'achats', entite: 'Fournisseur', attribut: 'code', changements: { label: 'Code fournisseur' } }]);
    const perimee = s.proposition(p.id);
    assert.equal(perimee.statut, 'périmée', 'saisie sur le domaine du module achats, que la proposition écrit');
    assert.deepEqual(perimee.peremption.fichiers.map((f) => f.fichier), ['modules/achats/domain.json']);
    assert.match(perimee.peremption.texte, /^Domaine du module « .+ » a changé depuis sa préparation$/);
    assert.match(s.propositions().find((x) => x.id === p.id).peremption, /a changé depuis sa préparation/, 'la liste dit pourquoi');
    assert.deepEqual(statutsEcrits(dossier), ['en attente'], '« périmée » n\'est pas écrit');
  });

  test('une hypothèse confirmée ne périme aucune proposition du modèle', async () => {
    const dossier = copie('conges');
    const { studio, appeler } = await studioSur(dossier);
    try {
      const p = await appeler('POST', '/api/propositions', { demande: 'Libellé', perimetre: [{ module: 'conges' }], operations: [{ op: 'modifierAttribut', module: 'conges', entite: 'JourFerie', attribut: 'date', changements: { label: 'Date du jour férié' }, pourquoi: 'x' }] });
      assert.equal(p.status, 201, JSON.stringify(p.corps));
      assert.equal((await appeler('POST', '/api/hypotheses/H1/confirmer', { motif: '' })).status, 200);
      assert.equal(lireJson(dossier, 'requirements.json').assumptions.find((h) => h.id === 'H1').status, 'confirmed');
      const liste = (await appeler('GET', '/api/propositions')).corps;
      assert.equal(liste.find((x) => x.id === p.corps.id).statut, 'en attente');
      // À l'ouverture de sa revue, elle est rejouée (même résumé) et sa base devient l'état courant : un seul clic.
      const lue = (await appeler('GET', `/api/propositions/${p.corps.id}`)).corps;
      assert.equal(lue.statut, 'en attente');
      assert.ok(lue.rejeu?.date, 'mise à jour sur l\'état actuel, lignes inchangées');
      const a = await appeler('POST', `/api/propositions/${p.corps.id}/accepter`, { version: lue.version });
      assert.equal(a.status, 200, JSON.stringify(a.corps));
    } finally { await studio.fermer(); }
  });
});

describe('rejeu et version relue', () => {
  test('le rejeu identique met à jour la base et les empreintes par fichier, sous le même identifiant', async () => {
    const dossier = copie();
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await s.proposer(proposition([libelle('nom', 'Nom de la salle')]));
    const avant = lireJson(dossier, `.defar/propositions/${p.id}.json`);
    saisir(dossier, [libelle('localisation', 'Emplacement')]);
    assert.equal(s.proposition(p.id).statut, 'périmée', 'domain.json a changé');
    const r = await s.rejouer(p.id);
    assert.equal(r.identique, true);
    const apres = lireJson(dossier, `.defar/propositions/${p.id}.json`);
    assert.equal(apres.id, p.id);
    assert.notEqual(apres.empreinte, avant.empreinte, 'base mise à jour');
    assert.notEqual(apres.empreintesEcrites[DOMAINE], avant.empreintesEcrites[DOMAINE], 'empreinte du fichier mise à jour');
    assert.equal(apres.statut, 'en attente');
    assert.ok(apres.rejeu.date);
    assert.equal(s.proposition(p.id).statut, 'en attente');
    assert.equal(s.proposition(p.id).version, apres.empreinte);
    await s.accepter(p.id, null, { version: apres.empreinte });
    assert.equal(lireJson(dossier, DOMAINE).entities.Salle.attributes.nom.label, 'Nom de la salle');
    assert.equal(lireJson(dossier, DOMAINE).entities.Salle.attributes.localisation.label, 'Emplacement', 'la saisie reste');
  });

  test('libellé changé des deux côtés : périmée, avec la ligne nommée ; rien n\'est écrit à l\'acceptation', async () => {
    const dossier = copie();
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await s.proposer(proposition([libelle('localisation', 'Emplacement'), libelle('nom', 'Nom de la salle')]));
    saisir(dossier, [libelle('nom', 'Désignation')]);
    const r = await s.rejouer(p.id);
    assert.equal(r.identique, false);
    assert.deepEqual(r.raisons.lignes.map((l) => l.indice), [1]);
    assert.match(r.raisons.lignes[0].avant.join(), /Nom de la salle/);
    assert.match(r.raisons.lignes[0].apres.join(), /Désignation.*Nom de la salle/);
    const lue = s.proposition(p.id);
    assert.equal(lue.statut, 'périmée');
    assert.match(lue.peremption.texte, /la ligne 2 ne donne plus le même changement/);
    const domaine = readFileSync(join(dossier, DOMAINE), 'utf8');
    await assert.rejects(s.accepter(p.id), (e) => e.code === 'proposition-perimee' && /périmée : .*la ligne 2 ne donne plus le même changement ; rien n'est écrit/.test(e.message));
    assert.equal(readFileSync(join(dossier, DOMAINE), 'utf8'), domaine, 'rien n\'est écrit');
    assert.deepEqual(statutsEcrits(dossier), ['en attente'], '« périmée » n\'est jamais écrit au registre');
  });

  test('un rejeu qui échoue nomme la ligne et son message', async () => {
    const dossier = copie();
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await s.proposer(proposition([libelle('nom', 'Nom de la salle'), libelle('localisation', 'Emplacement')]));
    saisir(dossier, [{ op: 'supprimerAttribut', module: 'reservations', entite: 'Salle', attribut: 'localisation' }]);
    const r = await s.rejouer(p.id);
    assert.equal(r.identique, false);
    assert.equal(r.raisons.echec.indice, 1);
    assert.match(r.raisons.echec.message, /localisation/);
    const lue = s.proposition(p.id);
    assert.equal(lue.statut, 'périmée');
    assert.match(lue.peremption.texte, /la ligne 2 ne s'applique plus \(.*localisation.*\)/);
    // Le recalcul échoue de même, en nommant la ligne : rien n'est écrit.
    await assert.rejects(s.recalculer(p.id), (e) => e.code === 'ligne-inapplicable' && e.indice === 1 && /^la ligne 2 ne s'applique plus à l'état actuel/.test(e.message));
    assert.equal(lireJson(dossier, `.defar/propositions/${p.id}.json`).recalculs, undefined);
  });

  test('le statut d\'un rejeu qui change les lignes est le même pour toutes les sessions et la veille du flux le publie', async () => {
    const dossier = copie();
    const studio = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    // Une autre session du même processus (celle de la veille du flux) et une session d'un autre écrivain.
    const autre = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio', tolerant: true });
    const publies = [];
    const { creerVeille } = await import('../src/studio/flux.js');
    const veille = creerVeille(dossier, { catalogue: CATALOGUE, publier: (type, d) => publies.push([type, d]) });
    veille.demarrer();
    try {
      const p = await studio.proposer(proposition([{ op: 'accorderFonctionnalite', module: 'reservations', role: 'demandeur', fonctionnalite: 'gerer-salles', pourquoi: 'x' }]));
      // Saisie qui retire la fonctionnalité de module.json : aucun fichier écrit par p (roles.json) ne change.
      saisir(dossier, [{ op: 'supprimer', fichier: 'modules/reservations/module.json', chemin: `/features/${lireJson(dossier, 'modules/reservations/module.json').features.indexOf('gerer-salles')}` }]);
      veille.verifier();
      publies.length = 0;
      assert.equal(autre.propositions()[0].statut, 'en attente', 'aucun fichier écrit n\'a changé');
      const r = await studio.rejouer(p.id);
      assert.equal(r.identique, false);
      assert.equal(studio.propositions()[0].statut, 'périmée');
      assert.equal(autre.propositions()[0].statut, 'périmée', 'même statut pour une autre session');
      assert.match(autre.proposition(p.id).peremption.texte, /la ligne 1/);
      assert.equal(lireJson(dossier, `.defar/propositions/${p.id}.json`).statut, 'en attente', '« périmée » n\'est pas écrit');
      veille.verifier();
      assert.deepEqual(publies.filter(([t]) => t === 'propositions'), [['propositions', { type: 'perimee', id: p.id, statut: 'périmée' }]]);
    } finally { veille.arreter(); }
  });

  test('acceptation refusée si la version relue diffère : version dépassée, puis état changé depuis la revue', async () => {
    const dossier = copie();
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await s.proposer(proposition([libelle('nom', 'Nom de la salle')]));
    const version = s.proposition(p.id).version;
    const domaine = readFileSync(join(dossier, DOMAINE), 'utf8');
    await assert.rejects(s.accepter(p.id, null, { version: 'f'.repeat(64) }), (e) => e.code === 'proposition-rejouee' && /relisez-la/.test(e.message));
    assert.equal(readFileSync(join(dossier, DOMAINE), 'utf8'), domaine);
    // L'état change après la revue : rejouée, rien n'est écrit ; la version montrée n'est plus la bonne.
    saisir(dossier, [libelle('localisation', 'Emplacement')]);
    const changeLe = readFileSync(join(dossier, DOMAINE), 'utf8');
    await assert.rejects(s.accepter(p.id, null, { version }), (e) => e.code === 'proposition-rejouee' && /rejouée sur l'état actuel, avec les mêmes lignes ; rien n'est écrit/.test(e.message));
    assert.equal(readFileSync(join(dossier, DOMAINE), 'utf8'), changeLe);
    await assert.rejects(s.accepter(p.id, null, { version }), (e) => e.code === 'proposition-rejouee', 'l\'ancienne version reste refusée');
    const nouvelle = s.proposition(p.id).version;
    assert.notEqual(nouvelle, version);
    const r = await s.accepter(p.id, null, { version: nouvelle });
    assert.equal(r.acceptees, 1);
  });

  test('mêmes résumés, une erreur introduite de plus : refusée, revue redessinée avec l\'anomalie marquée, second clic accepté', async () => {
    const dossier = copie();
    const { studio, appeler } = await studioSur(dossier);
    try {
      // Un champ lié à « localisation » sur la fiche d'une salle : la proposition n'écrit que l'écran.
      const p = await appeler('POST', '/api/propositions', proposition([{ op: 'ajouterComposant', module: 'reservations', ecran: 'salle-detail', parent: '/content/0', composant: { field: { bind: 'localisation' } }, pourquoi: 'x' }]));
      assert.equal(p.status, 201, JSON.stringify(p.corps));
      const relue = (await appeler('GET', `/api/propositions/${p.corps.id}`)).corps;
      assert.deepEqual(relue.introduites, []);
      // Saisie : l'attribut est retiré du domaine. La proposition, qui n'écrit pas domain.json, reste en attente.
      saisir(dossier, [{ op: 'supprimerAttribut', module: 'reservations', entite: 'Salle', attribut: 'localisation' }]);
      assert.equal((await appeler('GET', '/api/propositions')).corps[0].statut, 'en attente');
      const ecran = readFileSync(join(dossier, 'modules/reservations/features/gerer-salles/screens/salle-detail.json'), 'utf8');
      const refus = await appeler('POST', `/api/propositions/${p.corps.id}/accepter`, { version: relue.version });
      assert.equal(refus.status, 400);
      assert.equal(refus.corps.code, 'proposition-rejouee');
      assert.equal(readFileSync(join(dossier, 'modules/reservations/features/gerer-salles/screens/salle-detail.json'), 'utf8'), ecran, 'rien n\'est écrit');
      // La revue redessinée : mêmes lignes, une anomalie introduite de plus, marquée.
      const redessinee = (await appeler('GET', `/api/propositions/${p.corps.id}`)).corps;
      assert.deepEqual(redessinee.lignes.map((l) => l.changements.map((c) => c.resume)), relue.lignes.map((l) => l.changements.map((c) => c.resume)));
      assert.equal(redessinee.introduites.length, 1);
      assert.deepEqual(redessinee.rejeu.marques.introduites, [0]);
      assert.notEqual(redessinee.version, relue.version);
      const second = await appeler('POST', `/api/propositions/${p.corps.id}/accepter`, { version: redessinee.version });
      assert.equal(second.status, 200, JSON.stringify(second.corps));
      assert.equal(second.corps.valide, false, 'écrit avec son erreur, vue avant le second clic (principe 5)');
    } finally { await studio.fermer(); }
  });
});

describe('effet d\'une ligne : même résumé, autre endroit', () => {
  const LISTE = 'modules/reservations/features/gerer-salles/screens/salle-list.json';
  const ajouter = (chemin, valeur) => ({ op: 'ajouter', fichier: LISTE, chemin, valeur, pourquoi: 'essai' });
  const ordre = (dossier) => lireJson(dossier, LISTE).content.map((n) => Object.keys(n)[0]);

  test('un composant inséré qui ne tombe plus au même endroit : périmée, la ligne nommée ; recalculée, elle est marquée', async () => {
    const dossier = copie();
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const autre = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'assistant' });
    const avant = ordre(dossier);
    const p = await s.proposer(proposition([ajouter('/content/1', { text: { content: 'Aide : cliquez sur une salle' } })], 'Texte d\'aide sous le titre'));
    const q = await autre.proposer(proposition([ajouter('/content/0', { alert: { content: 'Salles fermées en août' } })], 'Alerte'));
    await autre.accepter(q.id);
    const r = await s.rejouer(p.id);
    assert.equal(r.identique, false, 'mêmes résumés, mais le texte ne tomberait plus sous le titre');
    assert.deepEqual(r.raisons.lignes.map((l) => [l.indice, l.effet]), [[0, true]]);
    assert.match(s.proposition(p.id).peremption.texte, /la ligne 1 ne donne plus le même changement \(même résumé/);
    await assert.rejects(s.accepter(p.id), (e) => e.code === 'proposition-perimee');
    assert.deepEqual(ordre(dossier), ['alert', ...avant], 'rien n\'est écrit');
    const recalcul = await s.recalculer(p.id);
    assert.deepEqual(recalcul.lignes, [0]);
    const lue = s.proposition(p.id);
    assert.equal(lue.statut, 'en attente');
    assert.equal(lue.lignes[0].changee.effet, true);
    assert.deepEqual(lue.lignes[0].changee.avant, lue.lignes[0].changements.map((c) => c.resume));
    assert.equal((await s.accepter(p.id)).acceptees, 1);
  });

  test('un ajout en fin de liste, un changement ailleurs dans le même fichier : lignes identiques', async () => {
    const dossier = copie();
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const autre = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'assistant' });
    const p = await s.proposer(proposition([ajouter('/content/-', { text: { content: 'Pied de page' } }), { op: 'accorderFonctionnalite', module: 'reservations', role: 'demandeur', fonctionnalite: 'gerer-salles', pourquoi: 'x' }]));
    const q = await autre.proposer(proposition([ajouter('/content/-', { alert: { content: 'Salles fermées en août' } }), { op: 'accorderFonctionnalite', module: 'reservations', role: 'demandeur', fonctionnalite: 'valider-reservation', pourquoi: 'x' }]));
    await autre.accepter(q.id);
    const r = await s.rejouer(p.id);
    assert.equal(r.identique, true, JSON.stringify(r.raisons ?? null));
    assert.equal((await s.accepter(p.id)).acceptees, 2);
    assert.deepEqual(ordre(dossier).slice(-2), ['alert', 'text']);
  });

  test('l\'effet de chaque ligne reste au registre : ni la page ni l\'assistant ne le reçoivent', async () => {
    const dossier = copie();
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await s.proposer(proposition([libelle('nom', 'Nom de la salle'), libelle('localisation', 'Emplacement')]));
    assert.equal(p.effets, undefined);
    assert.equal(s.proposition(p.id).effets, undefined);
    const enregistree = lireJson(dossier, `.defar/propositions/${p.id}.json`);
    assert.equal(enregistree.effets.length, 2);
    assert.notEqual(enregistree.effets[0], enregistree.effets[1]);
  });
});

describe('recalcul et registres d\'avant', () => {
  test('recalcul sous le même identifiant : lignes changées marquées, historique, revue gardée et notée', async () => {
    const dossier = copie();
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await s.proposer(proposition([libelle('localisation', 'Emplacement'), libelle('nom', 'Nom de la salle')]));
    await s.demanderRevue(p.id, { fichier: 'revue-p1.html' });
    await s.noterRetour(p.id, { auteur: 'Relecteur', texte: 'Bien' });
    saisir(dossier, [libelle('nom', 'Désignation')]);
    await s.rejouer(p.id);
    assert.equal(s.proposition(p.id).statut, 'périmée');
    const recalcul = await s.recalculer(p.id);
    assert.deepEqual(recalcul.lignes, [1]);
    const q = s.proposition(p.id);
    assert.equal(q.id, p.id);
    assert.equal(q.statut, 'en attente');
    assert.equal(q.lignes[0].changee, undefined, 'la ligne 1 ne change pas');
    assert.match(q.lignes[1].changee.avant.join(), /Nom de la salle/);
    assert.match(q.lignes[1].changements[0].resume, /Désignation.*Nom de la salle/);
    assert.equal(q.recalculs.length, 1);
    assert.equal(q.revue.demandes.length, 1, 'la demande de revue reste');
    assert.equal(q.revue.retours.length, 1, 'le retour reste');
    assert.ok(q.revue.demandes[0].date < q.recalculs[0].date, 'notée sur une version antérieure');
    assert.equal(q.version, s.proposition(p.id).version);
    assert.deepEqual(s.propositions().find((x) => x.id === p.id).recalculs, 1);
    // Un rejeu suivant (état inchangé) garde les marques ; l'acceptation écrit les lignes recalculées.
    await s.accepter(p.id, null, { version: q.version });
    assert.equal(lireJson(dossier, DOMAINE).entities.Salle.attributes.nom.label, 'Nom de la salle');
    assert.deepEqual(statutsEcrits(dossier), ['acceptée']);
  });

  test('recalcul par le studio : POST /api/propositions/:id/recalculer rend le recalcul et la proposition', async () => {
    const dossier = copie();
    const { studio, appeler } = await studioSur(dossier);
    try {
      const p = (await appeler('POST', '/api/propositions', proposition([libelle('nom', 'Nom de la salle')]))).corps;
      saisir(dossier, [libelle('nom', 'Désignation')]);
      const lue = (await appeler('GET', `/api/propositions/${p.id}`)).corps;
      assert.equal(lue.statut, 'périmée');
      assert.deepEqual(lue.peremption.lignes.map((l) => l.indice), [0]);
      const r = await appeler('POST', `/api/propositions/${p.id}/recalculer`, {});
      assert.equal(r.status, 200, JSON.stringify(r.corps));
      assert.deepEqual(r.corps.recalcul.lignes, [0]);
      assert.equal(r.corps.proposition.statut, 'en attente');
      assert.equal(r.corps.proposition.id, p.id);
      assert.equal((await appeler('POST', `/api/propositions/${p.id}/accepter`, { version: r.corps.proposition.version })).status, 200);
      // Une proposition décidée ne se recalcule pas.
      const refus = await appeler('POST', `/api/propositions/${p.id}/recalculer`, {});
      assert.equal(refus.status, 400);
      assert.match(refus.corps.erreur, /déjà acceptée/);
    } finally { await studio.fermer(); }
  });

  test('registre de l\'ancien format (« périmée » écrit, pas d\'empreintes par fichier) : lu « en attente », à revoir, puis recalculé au rejeu', async () => {
    const dossier = copie();
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await s.proposer(proposition([libelle('nom', 'Nom de la salle')]));
    const fichier = join(dossier, `.defar/propositions/${p.id}.json`);
    const { empreintesEcrites, ...ancien } = JSON.parse(readFileSync(fichier, 'utf8'));
    writeFileSync(fichier, `${JSON.stringify({ ...ancien, statut: 'périmée' }, null, 2)}\n`);
    // Base égale à l'état courant : en attente.
    assert.equal(s.proposition(p.id).statut, 'en attente');
    assert.equal(s.proposition(p.id).aRevoir, undefined);
    // L'état change ailleurs : sans empreintes par fichier, elle est « à revoir » dans la liste.
    saisir(dossier, [{ op: 'accorderFonctionnalite', module: 'reservations', role: 'demandeur', fonctionnalite: 'gerer-salles' }]);
    const abregee = s.propositions().find((x) => x.id === p.id);
    assert.equal(abregee.statut, 'en attente');
    assert.equal(abregee.aRevoir, true);
    const r = await s.rejouer(p.id);
    assert.equal(r.identique, true);
    const relue = JSON.parse(readFileSync(fichier, 'utf8'));
    assert.equal(relue.statut, 'en attente', 'le « périmée » d\'avant n\'est pas réécrit');
    assert.deepEqual(Object.keys(relue.empreintesEcrites), [DOMAINE]);
    assert.equal(s.propositions().find((x) => x.id === p.id).aRevoir, undefined);
    assert.equal((await s.accepter(p.id)).acceptees, 1);
  });
});

describe('serveur MCP lancé à part (décision 13)', () => {
  const SALLE_DETAIL = 'modules/reservations/features/gerer-salles/screens/salle-detail.json';
  /** Outils du serveur MCP lancé à part, dans ce processus ; outil(nom, entrée) rend le résultat lu. */
  async function serveurMcp(dossier) {
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'assistant' });
    await session.types();
    const outils = creerOutils(session);
    return async (nom, entree) => {
      const r = await executerOutil(outils, nom, entree);
      assert.equal(r.erreur, false, r.texte);
      return JSON.parse(r.texte);
    };
  }
  const champLocalisation = () => proposition([{ op: 'ajouterComposant', module: 'reservations', ecran: 'salle-detail', parent: '/content/1/columns/content/0', composant: { field: { bind: 'localisation' } }, pourquoi: 'afficher' }], 'Afficher la localisation');

  test('saisie, puis rejeu par le studio, puis accepter : rien n\'est écrit au premier appel, l\'anomalie nouvelle est marquée ; le second accepte', async () => {
    const dossier = copie();
    const outil = await serveurMcp(dossier);
    const p = await outil('proposer', champLocalisation());
    assert.equal(p.valide, true);
    assert.deepEqual(p.introduites, []);
    assert.equal(p.version, undefined, 'la version n\'est pas rendue à l\'assistant');
    // Saisie de l'analyste : l'attribut affiché est retiré (domain.json, pas l'écran que la proposition écrit).
    saisir(dossier, [{ op: 'supprimerAttribut', module: 'reservations', entite: 'Salle', attribut: 'localisation' }]);
    // L'analyste ouvre la revue dans le studio : rejeu identique, base mise à jour sur l'état actuel.
    const studio = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const rejeu = await studio.rejouer(p.id);
    assert.equal(rejeu.identique, true);
    assert.deepEqual(rejeu.marques.introduites, [0]);
    const ecran = readFileSync(join(dossier, SALLE_DETAIL), 'utf8');
    const premier = await outil('accepter', { id: p.id });
    assert.equal(premier.ecrit, false, 'rien n\'est écrit sur un état que l\'assistant n\'a pas vu');
    assert.equal(premier.statut, 'en attente');
    assert.equal(premier.valide, false);
    assert.equal(premier.introduites.length, 1);
    assert.match(premier.introduites[0].message, /localisation/);
    assert.deepEqual(premier.marques.introduites, [0]);
    assert.deepEqual(premier.marques.valide, { avant: true, apres: false });
    assert.equal(readFileSync(join(dossier, SALLE_DETAIL), 'utf8'), ecran);
    const second = await outil('accepter', { id: p.id });
    assert.equal(second.acceptees, 1);
    assert.equal(second.valide, false);
    assert.notEqual(readFileSync(join(dossier, SALLE_DETAIL), 'utf8'), ecran);
  });

  test('une proposition jamais montrée par cette session est d\'abord montrée, sans rien écrire', async () => {
    const dossier = copie();
    const studio = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await studio.proposer(proposition([libelle('nom', 'Nom de la salle')]));
    const outil = await serveurMcp(dossier);
    const domaine = readFileSync(join(dossier, DOMAINE), 'utf8');
    const premier = await outil('accepter', { id: p.id });
    assert.equal(premier.ecrit, false);
    assert.match(premier.message, /pas encore été montrée/);
    assert.match(premier.lignes[0].changements[0].resume, /Nom de la salle/);
    assert.equal(readFileSync(join(dossier, DOMAINE), 'utf8'), domaine);
    assert.equal((await outil('accepter', { id: p.id })).acceptees, 1);
    assert.equal(lireJson(dossier, DOMAINE).entities.Salle.attributes.nom.label, 'Nom de la salle');
  });

  test('acceptation après une saisie : rejouée et refusée, nouveaux résumés rendus, second appel accepté ; périmée sinon', async () => {
    const dossier = copie();
    const serveur = spawn(process.execPath, [join(racine, 'bin/assistant-mcp.js'), dossier, '--catalogue', CATALOGUE, '--avec-decision'], { stdio: ['pipe', 'pipe', 'inherit'] });
    let tampon = '';
    const attentes = new Map();
    serveur.stdout.on('data', (d) => {
      tampon += d;
      let i;
      while ((i = tampon.indexOf('\n')) >= 0) {
        const m = JSON.parse(tampon.slice(0, i)); tampon = tampon.slice(i + 1);
        attentes.get(m.id)?.(m); attentes.delete(m.id);
      }
    });
    let id = 0;
    const appeler = (method, params) => new Promise((ok) => { id += 1; attentes.set(id, ok); serveur.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
    const outil = async (name, args) => {
      const r = (await appeler('tools/call', { name, arguments: args })).result;
      return { erreur: r.isError === true, ...JSON.parse(r.isError ? JSON.stringify({ texte: r.content[0].text }) : r.content[0].text) };
    };
    try {
      await appeler('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
      serveur.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
      const p = await outil('proposer', proposition([libelle('nom', 'Nom de la salle')]));
      // Saisie de l'analyste sur le même fichier, ailleurs dans l'entité.
      saisir(dossier, [libelle('localisation', 'Emplacement')]);
      const domaine = readFileSync(join(dossier, DOMAINE), 'utf8');
      const premier = await outil('accepter', { id: p.id });
      assert.equal(premier.erreur, false);
      assert.equal(premier.ecrit, false);
      assert.equal(premier.statut, 'en attente');
      assert.match(premier.message, /rejouée sur l'état actuel/);
      assert.deepEqual(premier.lignes.map((l) => l.op), ['modifierAttribut']);
      assert.match(premier.lignes[0].changements[0].resume, /Nom de la salle/);
      assert.equal(premier.lignes[0].operation, undefined, 'les opérations ne sont pas répétées');
      assert.equal(readFileSync(join(dossier, DOMAINE), 'utf8'), domaine, 'rien n\'est écrit');
      const second = await outil('accepter', { id: p.id });
      assert.equal(second.acceptees, 1);
      assert.equal(lireJson(dossier, DOMAINE).entities.Salle.attributes.nom.label, 'Nom de la salle');
      assert.equal(lireJson(dossier, DOMAINE).entities.Salle.attributes.localisation.label, 'Emplacement');

      // Libellé changé des deux côtés : périmée, la ligne en cause nommée, rien n'est écrit, même au second appel.
      const q = await outil('proposer', proposition([libelle('capacite', 'Places')]));
      saisir(dossier, [libelle('capacite', 'Nombre de places')]);
      const avant = readFileSync(join(dossier, DOMAINE), 'utf8');
      for (let i = 0; i < 2; i += 1) {
        const r = await outil('accepter', { id: q.id });
        assert.equal(r.ecrit, false);
        assert.equal(r.statut, 'périmée');
        assert.deepEqual(r.lignesEnCause, [0]);
        assert.match(r.peremption, /la ligne 1 ne donne plus le même changement/);
      }
      assert.equal(readFileSync(join(dossier, DOMAINE), 'utf8'), avant);
      assert.ok(statutsEcrits(dossier).every((x) => x !== 'périmée'));
    } finally {
      serveur.stdin.end();
    }
  });
});

// Ressources (docs/conception-documents.md, section 9 et étape 7) : une ressource entre dans les empreintes par fichier
// par l'empreinte de son contenu ; une proposition qui en dépose une est périmée si une autre la remplace, et une
// proposition qui en cite une se rejoue sur l'état où elle a été retirée.
describe('péremption par une ressource changée', () => {
  const MAT = 'modules/materiel';
  const GABARIT = `${MAT}/templates/bon-de-sortie.pdf`;
  const ajoutFiche = { op: 'ajouterDocument', module: 'materiel', document: 'fiche', label: 'Fiche', entite: 'DemandeSortie', gabarit: 'templates/fiche.pdf', pourquoi: 'x' };
  const propositionDocuments = (operations) => ({ demande: 'Une fiche', perimetre: [{ module: 'materiel' }, { application: true }], operations });

  test('une proposition qui dépose un gabarit est périmée quand un autre écrivain en pose un autre au même endroit', async () => {
    const { deposer } = await import('../src/depots.js');
    const dossier = copie('epreuve-documents');
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const { depot } = deposer(dossier, readFileSync(join(dossier, GABARIT)), { sorte: 'gabarit', nom: 'fiche.pdf', module: 'materiel' });
    const p = await s.proposer(propositionDocuments([{ op: 'deposerGabarit', module: 'materiel', depot, nom: 'fiche.pdf', pourquoi: 'x' }, ajoutFiche]));
    assert.ok(Object.keys(lireJson(dossier, `.defar/propositions/${p.id}.json`).empreintesEcrites).includes(`${MAT}/templates/fiche.pdf`), 'la ressource déposée est un fichier écrit');
    assert.equal(s.proposition(p.id).statut, 'en attente');
    // Un autre gabarit (autres octets) est posé au même emplacement, hors de la proposition.
    writeFileSync(join(dossier, `${MAT}/templates/fiche.pdf`), Buffer.concat([readFileSync(join(dossier, GABARIT)), Buffer.from('\n% autre\n')]));
    const lue = s.proposition(p.id);
    assert.equal(lue.statut, 'périmée');
    assert.deepEqual(lue.peremption.fichiers.map((f) => f.fichier), [`${MAT}/templates/fiche.pdf`]);
  });

  test('une proposition qui cite un gabarit se rejoue : remplacé sans effet, identique ; retiré, périmée avec la ligne en cause', async () => {
    const dossier = copie('epreuve-documents');
    // Le gabarit cité est déjà dans le projet (déposé et accepté plus tôt).
    writeFileSync(join(dossier, `${MAT}/templates/fiche.pdf`), readFileSync(join(dossier, GABARIT)));
    const s = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await s.proposer(propositionDocuments([ajoutFiche, { op: 'lierChampDeDocument', module: 'materiel', document: 'fiche', champ: 'reference', source: { value: 'reference' }, pourquoi: 'x' }]));
    // Remplacé par un gabarit aux mêmes champs : la proposition n'écrit pas la ressource, elle reste en attente, et son
    // rejeu donne les mêmes lignes.
    writeFileSync(join(dossier, `${MAT}/templates/fiche.pdf`), Buffer.concat([readFileSync(join(dossier, GABARIT)), Buffer.from('\n% version 2\n')]));
    assert.equal(s.proposition(p.id).statut, 'en attente');
    assert.equal((await s.rejouer(p.id)).identique, true);
    // Retiré : le rejeu échoue sur la ligne qui le cite, et la proposition est périmée.
    rmSync(join(dossier, `${MAT}/templates/fiche.pdf`));
    const r = await s.rejouer(p.id);
    assert.equal(r.identique, false);
    assert.equal(r.raisons.echec.indice, 0);
    assert.match(r.raisons.echec.message, /templates\/fiche\.pdf.*déposez-le d'abord/);
    assert.equal(s.proposition(p.id).statut, 'périmée');
    await assert.rejects(s.accepter(p.id), (e) => e.code === 'proposition-perimee');
  });
});
