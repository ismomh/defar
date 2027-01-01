// L'essai suit le modèle (src/studio/essai-suivi.js) : ce qui a été fait est repris, ou l'essai dit pourquoi il repart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resoudreProjet } from '../src/resolution.js';
import { chargerProjet } from '../src/projet.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { ouvrirEssai } from '../src/studio/essai-suivi.js';

const { modele, essai } = resoudreProjet(await chargerProjet('examples/gestion-salles', { catalogue: 'examples/catalogue' }));
const SALLE = 'reservations:Salle';
async function ouvrir() {
  const etat = { modele: structuredClone(modele), essai: structuredClone(essai) };
  const s = await ouvrirEssai({ demarrer: async () => { const moteur = creerMoteur(structuredClone(etat.modele), { essai: structuredClone(etat.essai) }); moteur.reinitialiser(); return { modele: moteur.modele, moteur, api: creerApi(moteur) }; }, studio: () => ({ origine: 'http://127.0.0.1:1' }) });
  const gestionnaire = Object.entries(essai.personas).find(([, p]) => p.roles.some((r) => /gestionnaire|admin/i.test(r)))[0];
  const appel = (methode, chemin, corps = null, requete = {}) => s.api.traiter({ methode, chemin: `/api/${chemin}`, corps, requete, identifiant: gestionnaire });
  return { etat, s, appel, lignes: () => appel('GET', 'data/reservations/Salle').corps.items };
}

test('rien n\'a été fait : l\'essai prend le nouveau modèle et ses données', async () => {
  const { etat, s, lignes } = await ouvrir();
  const n = lignes().length;
  etat.modele.entities[SALLE].label.singular = 'Pièce';
  assert.deepEqual(await s.suivre(), { etat: 'suivi' });
  assert.equal(lignes().length, n);
  assert.equal(s.modele.entities[SALLE].label.singular, 'Pièce');
  assert.deepEqual(s.api.traiter({ methode: 'GET', chemin: '/api/meta/public' }).corps.studio, { origine: 'http://127.0.0.1:1' });
});

test('ce qui a été saisi est repris : champ ajouté vide, champ retiré oublié, horloge et gestes gardés', async () => {
  const { etat, s, appel, lignes } = await ouvrir();
  const une = lignes()[0];
  const r = appel('PATCH', `data/reservations/Salle/${une.id}`, { nom: 'Salle renommée', _version: une._version });
  assert.equal(r.status, 200, JSON.stringify(r.corps));
  appel('POST', 'essai/horloge', { avancer: 'P1D' });
  const avant = appel('GET', 'essai/horloge').corps.instant;
  etat.modele.entities[SALLE].members.etage = { kind: 'attribute', type: 'integer', name: 'etage', label: 'Étage' };
  assert.deepEqual(await s.suivre(), { etat: 'suivi' });
  const apres = appel('GET', `data/reservations/Salle/${une.id}`).corps;
  assert.equal(apres.nom, 'Salle renommée');
  assert.equal(apres._version, r.corps._version);
  assert.equal(s.moteur.magasin.lire(SALLE, une.id).etage, null);
  assert.equal(appel('GET', 'essai/horloge').corps.instant, avant);
  assert.equal(s.gestes().gestes.length, 2, 'les gestes servent encore à faire un scénario');
  // Une deuxième saisie du modèle garde toujours ce qui a été fait.
  delete etat.modele.entities[SALLE].members.etage;
  assert.deepEqual(await s.suivre(), { etat: 'suivi' });
  assert.equal(appel('GET', `data/reservations/Salle/${une.id}`).corps.nom, 'Salle renommée');
  assert.ok(!('etage' in s.moteur.magasin.lire(SALLE, une.id)));
});

test('ce qui ne tient plus repart du départ, avec sa raison', async () => {
  for (const [raison, changer] of [
    ['Les données d\'essai ont changé.', (e) => { e.essai.personas.nouveau = structuredClone(Object.values(e.essai.personas)[0]); }],
    ['Un état du cycle de vie a disparu.', (e) => { const m = Object.values(e.modele.entities['reservations:Reservation'].members).find((x) => x.state); e.modele.enums[m.enum].values = e.modele.enums[m.enum].values.slice(0, 1); }],
  ]) {
    const { etat, s, appel, lignes } = await ouvrir();
    const une = lignes()[0];
    assert.equal(appel('PATCH', `data/reservations/Salle/${une.id}`, { nom: 'Salle renommée', _version: une._version }).status, 200);
    changer(etat);
    assert.deepEqual(await s.suivre().catch((e) => ({ etat: 'echec', raison: e.message })), { etat: 'reparti', raison });
    assert.equal(appel('GET', `data/reservations/Salle/${une.id}`).corps.nom, une.nom);
    assert.equal(s.gestes().gestes.length, 0);
  }
});
