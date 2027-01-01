// Étape d'un scénario en formulaire (docs/conception-ecrans-scenarios.md, section 6), calcul pur : ouvrir puis
// enregistrer sans rien changer rend la même étape, pour chaque étape modifiable des projets d'exemple.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { decrireEtape, avecConstats } from '../src/studio/etape-scenario.js';
import { gesteDe, GESTES_ECRITS } from '../src/studio/phrases-scenario.js';
import { vocabulaireDuScenario } from '../src/studio/vocabulaire-scenario.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const EXEMPLES = readdirSync(join(racine, 'examples')).filter((p) => existsSync(join(racine, 'examples', p, 'app.json')));
const ouvrir = (p) => ouvrirEspace(join(racine, 'examples', p), { catalogue: CATALOGUE });
/** Ce que rend le formulaire une fois relu : chaque champ montré, tel qu'il est dessiné, puis les réponses données. */
const relire = (ctx, reponses = {}) => {
  let lues = { ...reponses };
  for (let i = 0; i < 6; i += 1) {
    const r = decrireEtape(ctx, (n, d) => (Object.hasOwn(lues, n) ? lues[n] : d));
    lues = { ...Object.fromEntries(r.groupes.flatMap((g) => g.champs.map((c) => [c.nom, c.valeur ?? null]))), ...reponses };
  }
  return decrireEtape(ctx, (n, d) => (Object.hasOwn(lues, n) ? lues[n] : d));
};

for (const projet of EXEMPLES) {
  test(`${projet} : une étape ouverte puis enregistrée sans rien changer reste la même`, () => {
    const espace = ouvrir(projet);
    let vues = 0;
    for (const [f, doc] of espace.fichiers) {
      const module = /^modules\/([^/]+)\/features\/[^/]+\/scenarios\.json$/.exec(f)?.[1];
      if (!module) continue;
      const voc = vocabulaireDuScenario(espace, module);
      for (const scenario of doc.scenarios) scenario.steps.forEach((etape, position) => {
        if (!GESTES_ECRITS.includes(gesteDe(etape))) return;
        vues += 1;
        const r = relire({ voc, module, scenario, position });
        assert.deepEqual(r.etape, etape, `${scenario.id}, étape ${position + 1}`);
        assert.equal(r.erreur, undefined, `${scenario.id}, étape ${position + 1} : ${r.erreur}`);
        for (const c of r.groupes.flatMap((g) => g.champs)) assert.ok(c.label && !/undefined/.test(c.label), `${scenario.id} : ${c.nom}`);
      });
    }
    assert.ok(vues);
  });
}

test('écrire : créer, déclencher, attendre un décideur ; changer de geste repart de zéro', () => {
  const espace = ouvrir('gestion-salles');
  const voc = vocabulaireDuScenario(espace, 'reservations');
  const vide = { voc, module: 'reservations', scenario: { steps: [] }, position: 0, nouvelle: true };
  const creer = relire(vide, { qui: 'awa', objet: 'Reservation', nom: 'Réunion d\'équipe', v_Reservation_objet: 'Point', xm_0: 'statut', xv_0_statut: 'BROUILLON' });
  assert.deepEqual(creer.etape, { as: 'awa', create: 'Reservation', name: 'reunion-d-equipe', with: { objet: 'Point' }, expect: { values: { statut: 'BROUILLON' } } });
  const scenario = { steps: [creer.etape] };
  const soumettre = relire({ ...vide, scenario, position: 1 }, { transition: 'soumettre', decideurs: 'exact', decideur: ['moussa'], avis: 'personne', peut_update: 'cannot' });
  assert.deepEqual(soumettre.etape, { as: 'awa', transition: 'soumettre', on: 'reunion-d-equipe', expect: { awaiting: ['moussa'], notified: [], cannot: ['update'] } });
  assert.match(relire({ ...vide, scenario, position: 1 }, { transition: null }).erreur, /action/);
  const attendre = relire({ voc, module: 'reservations', scenario, position: 0 }, { geste: 'wait', duree: 3 });
  assert.deepEqual(attendre.etape, { wait: 'P3D' });
  assert.match(relire(vide, { nom: scenario.steps[0].name, qui: 'awa' }).erreur ?? '', /^$/);
  assert.match(relire({ ...vide, scenario, position: 1 }, { geste: 'create', objet: 'Reservation', nom: 'reunion d equipe' }).erreur, /désigne déjà/);
});

test('un constat coché s\'ajoute à l\'attente, sans rien remplacer', () => {
  assert.deepEqual(avecConstats({ as: 'awa', read: 'x', expect: { values: { a: 1 }, can: ['update'] } }, [{ values: { b: 2 } }, { can: ['delete'] }, { awaiting: [] }]).expect, { values: { a: 1, b: 2 }, can: ['update', 'delete'], awaiting: [] });
});

test('un refus se choisit parmi les raisons de l\'objet visé, contraintes comprises', () => {
  const voc = vocabulaireDuScenario(ouvrir('suivi-achats'), 'achats');
  const refus = (objet) => relire({ voc, module: 'achats', scenario: { steps: [] }, position: 0, nouvelle: true }, { geste: 'create', objet }).groupes.find((g) => g.cle === 'attendu-refus').champs[0].options;
  const dits = refus('DemandeAchat').map((x) => x.libelle);
  assert.ok(dits.includes('La livraison ne peut pas être prévue avant la soumission de la demande'));
  assert.ok(dits.some((x) => x.includes('Demande chiffrée')));
  assert.equal(refus('DemandeAchat').at(-1).valeur, true);
  // Une règle d'un autre objet ferait un scénario qui échoue toujours.
  assert.ok(!refus('Fournisseur').some((x) => /Demande chiffrée/.test(x.libelle)));
});
