// Échéance d'une étape, tour d'un circuit, ordre et filtre de l'historique dans le moteur de référence
// (docs/conception-suivi-contrat.md, écarts E3, E5 et E6) : dueAt et late d'une étape attendue de _approval et
// des tâches, run et round dans _approval et les entrées step et closed, paramètres order et kind de _history.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';

const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const ACHATS = fileURLToPath(new URL('../examples/suivi-achats', import.meta.url));
const DEMANDES = '/api/data/achats/DemandeAchat';
const DEBUT = '2027-01-04T08:00:00.000Z';

async function achats() {
  const ctx = await demarrer(ACHATS, { catalogue: CATALOGUE });
  const appel = (persona, methode, chemin, corps = null, requete = {}) => ctx.api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  const ok = (persona, methode, chemin, corps, requete) => {
    const r = appel(persona, methode, chemin, corps, requete);
    assert.ok(r.status < 400, `${methode} ${chemin} : ${r.status} ${JSON.stringify(r.corps)}`);
    return r.corps;
  };
  ok(null, 'POST', '/api/essai/horloge', { instant: DEBUT });
  const cle = (entity, key) => ok(null, 'POST', '/api/essai/resoudre', { entity, key }).id;
  // 6 000 000 F CFA : les deux étapes du visa (parallèle) sont attendues, puis les deux de la décision.
  const demande = ok('awa', 'POST', DEMANDES, {
    objet: 'Écrans fictifs', categorie: cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-02-01',
    lignes: [{ designation: 'Écran', quantite: 40, unite: cle('achats:UniteMesure', 'U'), prixUnitaire: 150000 }],
  });
  const lire = (persona = 'awa') => ok(persona, 'GET', `${DEMANDES}/${demande.id}`);
  const historique = (requete = {}, persona = 'awa') => ok(persona, 'GET', `${DEMANDES}/${demande.id}/_history`, null, requete);
  return { ...ctx, appel, ok, demande, lire, historique };
}

const plus = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString().replace('.000Z', 'Z');
const JOUR = 24 * 3600 * 1000;

describe('échéance d’une étape (E3)', () => {
  test('dueAt et late sur une étape attendue qui déclare un délai, avant, à et après l’échéance', async () => {
    const s = await achats();
    s.ok('awa', 'POST', `${DEMANDES}/${s.demande.id}/transitions/soumettre`, {});
    let etapes = s.lire()._approval.steps;
    assert.deepEqual(etapes.map((e) => [e.label, e.status, e.dueAt, e.late]), [
      ['Chef de service', 'pending', plus(etapes[0].since, 2 * JOUR), false],
      ['Contrôle budgétaire', 'pending', plus(etapes[1].since, 3 * JOUR), false],
    ]);
    // Ordre des clés : dueAt et late après since, avant approvers.
    assert.deepEqual(Object.keys(etapes[0]), ['label', 'status', 'since', 'dueAt', 'late', 'approvers']);
    s.ok(null, 'POST', '/api/essai/horloge', { avancer: 'PT47H59M' });
    assert.deepEqual(s.lire()._approval.steps.map((e) => e.late), [false, false]);
    s.ok(null, 'POST', '/api/essai/horloge', { avancer: 'PT1M' });
    etapes = s.lire()._approval.steps;
    assert.deepEqual(etapes.map((e) => e.late), [true, false], 'à l’instant de l’échéance, l’étape est en retard');
    // Les tâches portent la même échéance, et late comme avant.
    const tache = s.ok('moussa', 'GET', '/api/tasks').items.find((t) => t.record.id === s.demande.id);
    assert.equal(tache.dueAt, etapes[0].dueAt);
    assert.equal(tache.late, true);
  });

  test('une étape sans délai ne porte ni dueAt ni late ; une tâche sans délai garde late à faux', async () => {
    const s = await achats();
    s.ok('awa', 'POST', `${DEMANDES}/${s.demande.id}/transitions/soumettre`, {});
    s.ok('moussa', 'POST', `${DEMANDES}/${s.demande.id}/transitions/viser`, {});
    s.ok('mariama', 'POST', `${DEMANDES}/${s.demande.id}/transitions/viser`, {});
    const approbation = s.lire()._approval;
    assert.equal(approbation.circuit, 'decision');
    for (const e of approbation.steps) {
      assert.equal(e.dueAt, undefined);
      assert.equal(e.late, undefined);
    }
    for (const t of s.ok('ibrahima', 'GET', '/api/tasks').items.filter((x) => x.record.id === s.demande.id)) {
      assert.equal(t.dueAt, undefined);
      assert.equal(t.late, false);
    }
  });
});

describe('tour d’un circuit (E5)', () => {
  test('run et round dans _approval ; deuxième tour après un refus ; un autre circuit a sa propre numérotation', async () => {
    const s = await achats();
    const id = s.demande.id;
    s.ok('awa', 'POST', `${DEMANDES}/${id}/transitions/soumettre`, {});
    const tour1 = s.lire()._approval;
    const circuits = () => s.moteur.magasin.tous('_approvals').filter((a) => a.record === id);
    assert.equal(tour1.run, circuits()[0].id);
    assert.equal(tour1.round, 1);
    assert.deepEqual(Object.keys(tour1).slice(0, 7), ['transition', 'transitionLabel', 'circuit', 'label', 'run', 'round', 'since']);
    s.ok('moussa', 'POST', `${DEMANDES}/${id}/transitions/refuser`, { values: { motifRefus: 'Préciser le besoin' } });
    s.ok('awa', 'POST', `${DEMANDES}/${id}/transitions/soumettre`, {});
    const tour2 = s.lire()._approval;
    assert.equal(tour2.circuit, 'visa');
    assert.equal(tour2.round, 2);
    assert.notEqual(tour2.run, tour1.run);
    s.ok('moussa', 'POST', `${DEMANDES}/${id}/transitions/viser`, {});
    s.ok('mariama', 'POST', `${DEMANDES}/${id}/transitions/viser`, {});
    const decision = s.lire()._approval;
    assert.equal(decision.circuit, 'decision');
    assert.equal(decision.round, 1, 'un autre circuit est numéroté à part');

    // L'historique : chaque entrée step et closed porte le round de son circuit ouvert, après run.
    const { items } = s.historique();
    const tours = items.filter((e) => e.kind === 'step' || e.kind === 'closed').map((e) => [e.kind, e.circuit, e.round, e.run === tour1.run ? 't1' : e.run === tour2.run ? 't2' : 'autre']);
    assert.ok(tours.length >= 4);
    for (const [, circuit, round, run] of tours) {
      if (run === 't1') assert.deepEqual([circuit, round], ['visa', 1]);
      else if (run === 't2') assert.deepEqual([circuit, round], ['visa', 2]);
      else assert.equal(round, 1);
    }
    const etape = items.find((e) => e.kind === 'step');
    assert.deepEqual(Object.keys(etape).slice(0, 5), ['kind', 'circuit', 'circuitLabel', 'run', 'round']);
    for (const e of items.filter((x) => x.kind === 'created' || x.kind === 'transition')) assert.equal(e.round, undefined);
    // Le journal stocké n'a pas de round : il reste en ajout seul.
    assert.ok(s.moteur.magasin.tous('_history').every((e) => e.round === undefined));
  });
});

describe('ordre et filtre de l’historique (E6)', () => {
  async function avecJournal() {
    const s = await achats();
    const id = s.demande.id;
    s.ok('awa', 'POST', `${DEMANDES}/${id}/transitions/soumettre`, {});
    s.ok('moussa', 'POST', `${DEMANDES}/${id}/transitions/refuser`, { values: { motifRefus: 'Préciser le besoin' } });
    s.ok('awa', 'POST', `${DEMANDES}/${id}/transitions/soumettre`, {});
    s.ok('moussa', 'POST', `${DEMANDES}/${id}/transitions/viser`, {});
    return s;
  }

  test('sans paramètre, la réponse est celle d’avant ; order=asc est le défaut', async () => {
    const s = await avecJournal();
    assert.deepEqual(s.historique(), s.historique({ order: 'asc' }));
    const { items } = s.historique();
    assert.equal(items[0].kind, 'created');
  });

  test('order=desc : l’inverse exact, inversé avant la pagination', async () => {
    const s = await avecJournal();
    const asc = s.historique().items;
    const desc = s.historique({ order: 'desc' });
    assert.deepEqual(desc.items, [...asc].reverse());
    assert.equal(desc.total, asc.length);
    const page1 = s.historique({ order: 'desc', size: '2' });
    assert.deepEqual(page1.items, [...asc].reverse().slice(0, 2), 'la page 1 contient les actes les plus récents');
    assert.deepEqual(s.historique({ order: 'desc', size: '2', page: '2' }).items, [...asc].reverse().slice(2, 4));
  });

  test('kind : sous-ensemble ordonné, avant la pagination, total des seules retenues', async () => {
    const s = await avecJournal();
    const asc = s.historique().items;
    const retenues = asc.filter((e) => e.kind === 'step' || e.kind === 'closed');
    const filtre = s.historique({ kind: 'step,closed' });
    assert.deepEqual(filtre.items, retenues);
    assert.equal(filtre.total, retenues.length);
    assert.deepEqual(s.historique({ kind: ' closed , step ', order: 'desc', size: '1' }).items, [retenues.at(-1)]);
    assert.deepEqual(s.historique({ kind: 'created' }).items.map((e) => e.kind), ['created']);
  });

  test('order ou kind invalide : 400, avant tout contrôle d’accès', async () => {
    const s = await avecJournal();
    for (const requete of [{ order: 'recent' }, { kind: 'etape' }, { kind: '' }, { kind: 'step,inconnu' }]) {
      const r = s.appel('awa', 'GET', `${DEMANDES}/${s.demande.id}/_history`, null, requete);
      assert.equal(r.status, 400, JSON.stringify(requete));
      const inconnu = s.appel('awa', 'GET', `${DEMANDES}/enregistrement-inexistant/_history`, null, requete);
      assert.equal(inconnu.status, 400, `${JSON.stringify(requete)} sur un enregistrement inconnu`);
    }
  });
});

describe('OpenAPI', () => {
  test('schémas Approbation, Tache, EntreeHistorique et paramètres order et kind', async () => {
    const s = await achats();
    const doc = s.ok('awa', 'GET', '/api/openapi.json');
    const sc = doc.components.schemas;
    assert.ok(sc.Approbation.properties.run && sc.Approbation.properties.round);
    const etape = sc.Approbation.properties.steps.items.properties;
    assert.ok(etape.dueAt && etape.late);
    assert.ok(sc.Tache.properties.dueAt);
    assert.ok(sc.EntreeHistorique.properties.round);
    const op = Object.values(doc.paths).flatMap((p) => Object.values(p)).find((o) => o.operationId?.startsWith('historique.'));
    const parametre = (x) => (x.$ref ? doc.components.parameters[x.$ref.split('/').pop()] : x);
    const noms = op.parameters.map((x) => parametre(x).name);
    assert.deepEqual(noms, ['page', 'size', 'order', 'kind']);
    assert.deepEqual(parametre(op.parameters[2]).schema.enum, ['asc', 'desc']);
  });
});

describe('comparaison avec l’exécution de référence', () => {
  test('run, identifiant d’un circuit propre à chaque moteur, est ignoré comme id ; round est comparé', async () => {
    const { sansIdentifiants, premierEcart } = await import('../src/fabrication/controles/contexte.js');
    const lu = (run, round) => ({ id: '00000000-0000-4000-8000-000000000001', _approval: { circuit: 'visa', run, round } });
    const a = lu('00000000-0000-4000-8000-000000000001', 1);
    assert.equal(premierEcart(sansIdentifiants(a), sansIdentifiants(lu('af7df0f9-78ec-4a12-9edf-417001c8ecab', 1))), null);
    assert.match(premierEcart(sansIdentifiants(a), sansIdentifiants(lu('af7df0f9-78ec-4a12-9edf-417001c8ecab', 2))), /_approval\.round/);
    // Un run qui n'est pas un identifiant technique reste comparé.
    assert.ok(premierEcart(sansIdentifiants({ run: 'a' }), sansIdentifiants({ run: 'b' })));
  });
});
