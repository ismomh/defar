// Une suppression propose de retirer, dans la même saisie, ce qui citait l'élément supprimé (menageDe de
// src/studio/corrections.js) ; la fiche d'un cycle dit où poser le bouton d'une transition et qui le catalogue sait
// trouver ; une condition non remplie cite sa règle à l'utilisateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirEspace, validerEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { demarrer } from '../src/execution/demarrage.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { menageDe } from '../src/studio/corrections.js';
import { ecransDuCycle, responsablesDe } from '../src/studio/fiches-saisie.js';

const CATALOGUE = { catalogue: 'examples/catalogue' };
const projet = (nom) => ouvrirEspace(`examples/${nom}`, CATALOGUE);
const faire = (espace, operations) => ({ ...appliquerOperations(espace, operations).espace, dossier: espace.dossier });
const erreurs = async (e) => (await validerEspace(e)).anomalies.filter((a) => a.gravite === 'erreur');
async function menage(espace, operation) {
  const apres = faire(espace, [operation]);
  const avant = new Set((await validerEspace(espace)).anomalies.map((a) => a.message));
  const introduites = (await validerEspace(apres)).anomalies.filter((a) => !avant.has(a.message));
  return { apres, m: await menageDe(apres, introduites, validerEspace) };
}

test('un attribut supprimé : ses champs, ses colonnes et ses valeurs d\'essai partent avec lui', async () => {
  const espace = projet('gestion-salles');
  const { apres, m } = await menage(espace, { op: 'supprimerAttribut', module: 'reservations', entite: 'Salle', attribut: 'localisation' });
  assert.ok((await erreurs(apres)).length, 'sans ménage, des références restent');
  assert.ok(m.lieux.some((l) => l.sorte === 'écran' && l.titre), JSON.stringify(m.lieux));
  // Un scénario qui cite l'attribut se relit à la main : il reste, et il est compté.
  const reste = await erreurs(faire(apres, m.operations));
  assert.equal(reste.length, m.restent.length);
  assert.ok(reste.every((a) => a.fichier.endsWith('scenarios.json')), JSON.stringify(reste));
});

test('une transition supprimée : son bouton part de l\'écran ; ce qui n\'est pas sûr reste compté', async () => {
  const espace = projet('gestion-salles');
  const ou = { module: 'reservations', fonctionnalite: 'reserver-salle' };
  const { apres, m } = await menage(espace, { op: 'supprimerTransition', ...ou, transition: 'annuler' });
  assert.ok(m.operations.every((o) => o.op === 'retirerComposant'));
  assert.equal((await erreurs(faire(apres, m.operations))).length, m.restent.length);
  assert.ok(ecransDuCycle(espace, 'reservations', 'Reservation').some((e) => e.transitions.includes('annuler')));
  assert.ok(!ecransDuCycle(faire(apres, m.operations), 'reservations', 'Reservation').some((e) => e.transitions.includes('annuler')));
});

test('rien à retirer : pas de ménage', async () => {
  const { m } = await menage(projet('gestion-salles'), { op: 'modifierEntite', module: 'reservations', entite: 'Salle', changements: { description: 'Salle' } });
  assert.equal(m, null);
});

test('le bouton d\'une transition nouvelle se pose après ceux qui sont là, et le modèle reste juste', async () => {
  const espace = projet('gestion-salles');
  const [e] = ecransDuCycle(espace, 'reservations', 'Reservation').filter((x) => x.transitions.length);
  const avant = e.transitions.length;
  const suite = faire(espace, [{ op: 'ajouterComposant', module: 'reservations', ecran: e.nom, composant: { button: { content: 'Annuler encore', transition: 'annuler' } }, ...e.place }]);
  assert.equal(ecransDuCycle(suite, 'reservations', 'Reservation').find((x) => x.nom === e.nom).transitions.length, avant + 1);
  assert.deepEqual(await erreurs(suite), []);
});

test('le responsable de la personne qui demande se propose, et la règle qui le dit déjà est reprise', async () => {
  const espace = projet('gestion-salles');
  const personnes = [{ nom: 'demandeur', label: 'Demandeur' }];
  const [r] = responsablesDe(espace, 'reservations', 'Reservation', personnes);
  assert.deepEqual(r, { label: 'Responsable hiérarchique : Demandeur', rule: 'rh-socle:managerOf', with: { of: { var: 'demandeur' } }, existante: 'chefDuDemandeur' });
  const sans = faire(espace, [{ op: 'remplacer', fichier: 'modules/reservations/features/reserver-salle/rules.json', chemin: '/rules/chefDuDemandeur/with/of', valeur: { var: 'x' } }]);
  assert.equal(responsablesDe(sans, 'reservations', 'Reservation', personnes)[0].existante, undefined);
  // La règle créée avec ce choix est un approbateur que le modèle accepte.
  const avec = faire(espace, [
    { op: 'ajouterRegle', module: 'reservations', fonctionnalite: 'reserver-salle', regle: 'responsable', definition: { label: r.label, usage: 'approver', entity: 'Reservation', rule: r.rule, with: r.with } },
  ]);
  assert.deepEqual(await erreurs(avec), []);
});

test('une condition non remplie cite la règle en cause, par son message ou par son libellé', async () => {
  const { modele, api } = await demarrer('examples/gestion-salles', CATALOGUE);
  const regle = Object.values(modele.rules).find((r) => r.name === 'capaciteMax');
  delete regle.message;
  // Une salle de douze places, une réservation de cinquante personnes : la garde refuse la soumission.
  const local = transportLocal(api);
  const awa = (methode, chemin, corps = null) => local(methode, chemin, { corps, persona: 'awa' });
  const salle = (await awa('GET', '/api/data/reservations/Salle')).corps.items.find((s) => s.nom === 'Baobab');
  const r = await awa('POST', '/api/data/reservations/Reservation', { objet: 'Séminaire', salle: salle.id, debut: '2027-01-11T09:00:00Z', fin: '2027-01-11T10:00:00Z', participants: 50 });
  const refus = await awa('POST', `/api/data/reservations/Reservation/${r.corps.id}/transitions/soumettre`, { version: r.corps._version });
  assert.equal(refus.status, 409, JSON.stringify(refus));
  assert.ok(JSON.stringify(refus.corps).includes(`Condition à remplir : ${regle.label}`), JSON.stringify(refus.corps));
});
