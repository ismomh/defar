// Revue sensible et scénarios (maquette UX-C) : rejeu des scénarios sur les choix faits, cause de chaque échec, effet
// sur le jeu d'essai. Le relevé des changements sensibles : tests/sensibles.test.js.
// Les parcours : clients/studio/e2e/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-revue-sensible-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = () => {
  n += 1;
  const d = join(temporaire, `cloisonnement-${n}`);
  cpSync(join(racine, 'examples/epreuve-cloisonnement'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

// Lignes : 0 attribut, 1 portée élargie, 2 règle assouplie (se sert de 0), 3 droit élargi, 4 scénario (se sert de 0).
const PROPOSITION = {
  demande: 'Une demande urgente doit pouvoir partir pour le lendemain.',
  perimetre: [{ module: 'acces' }],
  operations: [
    { op: 'ajouterAttribut', module: 'acces', entite: 'DemandeAcces', attribut: 'urgente', definition: { type: 'boolean', label: 'Urgente', default: false }, pourquoi: 'Demandes urgentes.' },
    { op: 'definirPortee', module: 'acces', role: 'responsable-materiel', portee: 'all', pourquoi: 'Suivre tous les sites.' },
    { op: 'modifierRegle', module: 'acces', regle: 'prevenanceRespectee', changements: { expr: { or: [{ var: 'urgente' }, { '>=': [{ daysBetween: [{ today: [] }, { var: 'dateAcces' }] }, { setting: 'delaiPrevenance' }] }] } }, pourquoi: 'Partir le lendemain.' },
    { op: 'modifierDroits', module: 'acces', role: 'responsable-materiel', entite: 'Equipement', acces: 'write', pourquoi: 'Suivre les équipements.' },
    { op: 'ajouterScenario', module: 'acces', fonctionnalite: 'demander-acces', pourquoi: 'Vérifier la dérogation.', scenario: { id: 'urgente-demain', label: 'Une demande urgente est acceptée', steps: [{ as: 'lea', create: 'DemandeAcces', name: 'fuite', with: { objet: 'Fuite', zone: 'SALLE_SERVEURS', dateAcces: '2027-01-05', urgente: true }, expect: { values: { statut: 'BROUILLON' } } }] } },
  ],
};

async function avecStudio(fn) {
  const dossier = copie();
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  try { return await fn({ appeler, studio, dossier }); } finally { await studio.fermer(); }
}

test('rejeu : scénarios rouges avec leur étape et le choix en cause ; tout passe quand il est écarté', async () => {
  await avecStudio(async ({ appeler }) => {
    const p = (await appeler('POST', '/api/propositions', PROPOSITION)).corps;
    assert.deepEqual(p.lignes.map((l) => (l.sensibles ?? []).map((x) => x.nature)), [[], ['portee'], ['condition'], ['droit'], []]);
    const tout = (await appeler('GET', `/api/propositions/${p.id}/scenarios?indices=0,1,2,3,4`)).corps;
    assert.equal(tout.jouables, true);
    assert.equal(tout.total, 23);
    assert.equal(tout.reussis, 17);
    assert.equal(tout.rouges.length, 6);
    for (const r of tout.rouges) {
      assert.deepEqual(r.cause, { indice: 1, gardee: true }, r.id);
      assert.ok(r.etape >= 1 && r.attendu && r.obtenu, r.id);
    }
    assert.deepEqual(tout.nouveaux.map((x) => [x.nom, x.ok]), [['urgente-demain', true]]);
    const sans = (await appeler('GET', `/api/propositions/${p.id}/scenarios?indices=0,2,3,4`)).corps;
    assert.equal(sans.reussis, 23);
    assert.deepEqual(sans.rouges, []);
  });
});

test('rejeu : un choix qui laisse le modèle incomplet est nommé ; rien n\'est écrit dans le projet', async () => {
  await avecStudio(async ({ appeler, dossier }) => {
    const avant = readFileSync(join(dossier, 'modules/acces/domain.json'), 'utf8');
    const p = (await appeler('POST', '/api/propositions', PROPOSITION)).corps;
    const r = (await appeler('GET', `/api/propositions/${p.id}/scenarios?indices=1,2,3,4`)).corps;
    assert.equal(r.jouables, false);
    assert.deepEqual(r.cause, { indice: 0, gardee: false });
    assert.ok(r.erreurs.some((m) => /urgente/.test(m)));
    assert.equal(readFileSync(join(dossier, 'modules/acces/domain.json'), 'utf8'), avant);
    assert.equal((await appeler('GET', '/api/propositions/p99/scenarios?indices=0')).status, 400);
  });
});

test('effet sur le jeu d\'essai : enregistrements visibles par personne, avant et après chaque changement de portée ou de droit', async () => {
  await avecStudio(async ({ appeler }) => {
    const p = (await appeler('POST', '/api/propositions', PROPOSITION)).corps;
    const { effets } = (await appeler('GET', `/api/propositions/${p.id}/effets`)).corps;
    const demandes = effets[1].find((o) => /Demandes? de matériel/.test(o.objet));
    assert.deepEqual(demandes.personnes.map((x) => [x.nom, x.avant, x.apres]), [['Inès Robert', 4, 6], ['Marc Lefèvre', 2, 6]]);
    assert.deepEqual(effets[3], [], 'écrire ne rend rien de plus visible');
    assert.equal(effets[2], undefined, 'pas d\'effet calculé pour une règle');
  });
});

test('effet sur le jeu d\'essai : un rôle né dans la proposition et réuni dans un rôle existant, sans quoi la ligne ne s\'applique pas seule', async () => {
  await avecStudio(async ({ appeler }) => {
    const p = (await appeler('POST', '/api/propositions', {
      demande: 'Consulter les demandes', perimetre: [{ module: 'acces' }, { module: 'acces', role: 'archiviste' }, { application: true }],
      operations: [
        { op: 'ajouterRole', module: 'acces', role: 'archiviste', label: 'Archiviste', entites: { DemandeMateriel: 'read' }, pourquoi: 'essai' },
        { op: 'definirPortee', module: 'acces', role: 'archiviste', portee: 'all', pourquoi: 'essai' },
        { op: 'exporter', module: 'acces', genre: 'role', element: 'archiviste', pourquoi: 'essai' },
        { op: 'modifierRoleApplication', role: 'correspondant-moyens', inclure: ['acces:archiviste'], pourquoi: 'essai' },
      ],
    })).corps;
    const { effets } = (await appeler('GET', `/api/propositions/${p.id}/effets`)).corps;
    const demandes = effets[3].find((o) => /Demandes? de matériel/.test(o.objet));
    assert.deepEqual(demandes.personnes.map((x) => [x.nom, x.apres]), [['Théo Picard', 6], ['Véra Lemoine', 6]]);
  });
});

test('page exportée : avant et après d\'un changement sensible, sans aucun résultat de scénario', async () => {
  await avecStudio(async ({ appeler, dossier }) => {
    const p = (await appeler('POST', '/api/propositions', PROPOSITION)).corps;
    const r = (await appeler('POST', `/api/propositions/${p.id}/revue`, {})).corps;
    const html = readFileSync(join(dossier, '.defar/revues', r.fichier), 'utf8');
    for (const t of ['Portée élargie', 'Règle assouplie', 'Droit élargi', '<strong>Avant :</strong>', '<strong>Après :</strong>', 'À regarder de près (3)']) assert.ok(html.includes(t), t);
    assert.doesNotMatch(html, /réussis sur|Ne passent plus/);
  });
});

