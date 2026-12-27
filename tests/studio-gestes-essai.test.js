// « En faire un scénario » (src/studio/gestes-essai.js) : les gestes notés pendant un essai, réécrits en étapes, refont
// la même chose. Le témoin : chaque scénario des exemples, joué comme un essai, noté, puis rejoué depuis ses gestes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrer } from '../src/execution/demarrage.js';
import { jouerScenarios, transportLocal } from '../src/execution/scenarios.js';
import { etapesDesGestes, fonctionnaliteDesGestes, GESTES_MAX, noterLesGestes } from '../src/studio/gestes-essai.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOGUE = join(racine, 'examples', 'catalogue');
const exemple = (nom) => demarrer(join(racine, 'examples', nom), { catalogue: CATALOGUE });
/** Gestes qu'une étape sait refaire, et qu'on fait dans l'application. */
const GESTE = ['create', 'update', 'delete', 'transition', 'wait', 'setting'];
const gesteDe = (e) => (e.create ? 'create' : GESTE.find((g) => e[g] !== undefined));
const forme = (e) => [e.wait ? null : e.as ?? null, gesteDe(e), e.create ?? e.transition ?? e.wait ?? e.setting ?? null, Boolean(e.expect?.refused)];

for (const nom of ['gestion-salles', 'suivi-achats', 'conges', 'epreuve-cloisonnement', 'epreuve-documents']) {
  test(`${nom} : chaque scénario, refait à la main puis noté, donne les mêmes gestes, et ils se rejouent`, async () => {
    const { modele, essai, ressources, api: brut } = await exemple(nom);
    const { api, gestes } = noterLesGestes(brut);
    let vus = 0;
    // Un service simulé en panne ne se choisit pas dans l'application à l'essai.
    for (const s of essai.scenarios.filter((x) => !x.services)) {
      await jouerScenarios({ modele, essai, ressources, transport: transportLocal(api), scenarios: [s] });
      const note = gestes();
      const attendus = s.steps.filter((e) => gesteDe(e) && e.update !== true);
      const etapes = etapesDesGestes(note.gestes, { module: '', noms: (s.given ?? []).flatMap((j) => j.rows.map((l) => l._ref).filter(Boolean)) });
      // Un geste sur un enregistrement que rien ne désigne se dit au lieu de se noter.
      if (note.ignores.length) continue;
      vus += 1;
      assert.deepEqual(etapes.map((e) => forme(e.etape)), attendus.map(forme), s.id);
      const rejoue = { ...s, steps: etapes.map((e) => e.etape) };
      const { resultats: [r] } = await jouerScenarios({ modele, essai, ressources, transport: transportLocal(brut), scenarios: [rejoue] });
      assert.ok(r.ok, `${s.id} : ${JSON.stringify(r.etapes.filter((e) => !e.ok))} ${JSON.stringify(rejoue.steps)}`);
    }
    assert.ok(vus >= essai.scenarios.length / 2, `${vus} scénarios sur ${essai.scenarios.length}`);
  });
}

const POSER = (api, qui) => (methode, chemin, corps = null, requete = {}) => api.traiter({ methode, chemin, corps, requete, identifiant: qui });

test('écarter une création écarte ce qui en dépend ; une lecture, une vérification et une erreur de chemin ne se notent pas', async () => {
  const { api: brut, modele, moteur } = await exemple('gestion-salles');
  const { api, gestes } = noterLesGestes(brut);
  const awa = POSER(api, 'awa');
  const base = '/api/data/reservations/Reservation';
  const salle = moteur.magasin.tous('reservations:Salle').find((s) => s.nom === 'Baobab').id;
  const valeurs = { objet: 'Point', salle, debut: '2027-01-11T09:00', fin: '2027-01-11T10:00', participants: 4, commentaire: '' };
  awa('GET', base);
  awa('POST', `${base}/validate`, valeurs);
  awa('POST', '/api/rien');
  assert.equal(gestes().gestes.length, 0);
  const { id } = awa('POST', base, valeurs).corps;
  awa('PATCH', `${base}/${id}`, { ...valeurs, debut: '2027-01-11T09:00:00Z', fin: '2027-01-11T10:30:00Z', participants: 5 });
  awa('POST', `${base}/${id}/transitions/soumettre`, {});
  awa('POST', `${base}/${id}/transitions/valider`, {});
  const note = gestes();
  const lire = (sans) => etapesDesGestes(note.gestes, { module: 'reservations', sans: new Set(sans), libelle: (e) => modele.entities[e].label.singular, noms: ['reservation'] });
  assert.deepEqual(lire([]).map((e) => e.etape), [
    { as: 'awa', create: 'Reservation', name: 'reservation-2', with: { objet: 'Point', salle: 'Baobab', debut: '2027-01-11T09:00', fin: '2027-01-11T10:00', participants: 4 } },
    { as: 'awa', update: 'reservation-2', with: { fin: '2027-01-11T10:30', participants: 5 } },
    { as: 'awa', transition: 'soumettre', on: 'reservation-2' },
    { as: 'awa', transition: 'valider', on: 'reservation-2', expect: { refused: 'transition-forbidden' } },
  ]);
  assert.deepEqual(lire([0]).map((e) => [e.garde, e.manque]), [[false, undefined], [false, 0], [false, 0], [false, 0]]);
  assert.deepEqual(lire([1]).map((e) => e.garde), [true, false, true, true]);
  assert.deepEqual(fonctionnaliteDesGestes(note.gestes, modele), { module: 'reservations', fonctionnalite: 'reserver-salle' });
  // Remis à zéro, l'essai recommence ; trop long, il cesse d'être noté et le dit.
  api.traiter({ methode: 'POST', chemin: '/api/essai/reinitialiser', corps: {} });
  assert.deepEqual(gestes(), { gestes: [], ignores: [], trop: false });
  for (let i = 0; i <= GESTES_MAX; i += 1) awa('POST', base, {});
  assert.deepEqual([gestes().gestes.length, gestes().trop], [GESTES_MAX, true]);
});

test('le studio sert les gestes du dernier essai en étapes, avec ce qu\'il constate en les rejouant', async (t) => {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-gestes-'));
  cpSync(join(racine, 'examples', 'gestion-salles'), dossier, { recursive: true, filter: (s) => !s.includes('.defar') });
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, port: 0 });
  t.after(async () => { await studio.fermer(); rmSync(dossier, { recursive: true, force: true }); });
  const appeler = async (methode, chemin, corps) => { const r = await fetch(`${new URL(studio.adresse).origin}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, ...(corps ? { body: JSON.stringify(corps) } : {}) }); return { status: r.status, corps: await r.json() }; };
  assert.deepEqual((await appeler('GET', '/api/scenarios/essai')).corps, { gestes: 0 });
  const { corps: { url } } = await appeler('POST', '/api/essayer', {});
  const awa = (methode, chemin, corps) => fetch(`${url}${chemin}`, { method: methode, headers: { authorization: `Basic ${Buffer.from('awa:x').toString('base64')}`, 'content-type': 'application/json' }, ...(corps ? { body: JSON.stringify(corps) } : {}) }).then((r) => r.json());
  const salle = (await awa('GET', '/api/data/reservations/Salle')).items.find((s) => s.nom === 'Baobab').id;
  const base = '/api/data/reservations/Reservation';
  const { id } = await awa('POST', base, { objet: 'Point', salle, debut: '2027-01-11T09:00', fin: '2027-01-11T10:00', participants: 4 });
  await awa('POST', `${base}/${id}/transitions/soumettre`, {});
  assert.deepEqual((await appeler('GET', '/api/scenarios/essai')).corps, { gestes: 2, module: 'reservations', fonctionnalite: 'reserver-salle' });
  const { corps: r } = await appeler('GET', '/api/scenarios/essai?module=reservations&fonctionnalite=reserver-salle');
  assert.equal(r.empeche, undefined);
  assert.deepEqual(r.etapes.map((e) => [e.garde, e.ecart]), [[true, undefined], [true, undefined]]);
  assert.match(r.etapes[1].texte, /soumet/i);
  assert.ok(r.etapes[1].constats.some((c) => c.attente.values?.statut === 'SOUMISE'), JSON.stringify(r.etapes[1].constats));
  assert.ok(r.etapes[1].constats.some((c) => c.attente.awaiting?.[0] === 'moussa'));
  const { corps: sans } = await appeler('GET', '/api/scenarios/essai?module=reservations&fonctionnalite=reserver-salle&sans=0');
  assert.deepEqual(sans.etapes.map((e) => [e.garde, e.manque]), [[false, undefined], [false, 0]]);
  assert.equal((await appeler('GET', '/api/scenarios/essai?module=reservations&fonctionnalite=rien')).status, 404);
});
