// Dossier de l'application à imprimer (docs/refonte-studio-defar.md, section 6.2) : des phrases tirées du modèle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { modeleResolu } from '../src/studio/apercu.js';
import { cheminOrdinaire, dossierDeLApplication } from '../src/studio/dossier.js';

const catalogue = fileURLToPath(new URL('../examples/catalogue', import.meta.url));
const espaceDe = (projet) => ouvrirEspace(fileURLToPath(new URL(`../examples/${projet}`, import.meta.url)), { catalogue });
const dossier = async (projet) => { const e = espaceDe(projet); return dossierDeLApplication(e, { modele: await modeleResolu(e, catalogue) }); };

test('le dossier de gestion-salles dit les objets, le circuit et les règles', async () => {
  const d = await dossier('gestion-salles');
  assert.equal(d.chapeau, 'L\'application compte 3 objets, 1 circuit d\'approbation et 3 rôles.');
  const reservation = d.modules[0].objets.find((o) => o.label === 'Réservation');
  assert.deepEqual(reservation.liens, ['Salle', 'Demandeur (agent)']);
  const [c] = d.cycles;
  assert.deepEqual([c.chemin, c.issues], [['Brouillon', 'Soumise', 'Validée'], ['Rejetée', 'Annulée']]);
  assert.equal(c.circuits[0].phrase, 'Pour passer de « Soumise » à « Validée », ces accords, l\'un après l\'autre :');
  assert.deepEqual(c.circuits[0].etapes, ['Chef de service (chef de service du demandeur), relance après 2 jours', 'Gestionnaire des salles', 'Directeur, si Participants dépasse 50']);
  assert.equal(c.circuits[0].refus, 'Un refus mène à « Rejetée ».');
  assert.ok(d.regles[0].textes.includes('La fin doit être après le début'));
});

test('les droits disent les limites, les gestes et les accords, sans répéter un accès déjà compris', async () => {
  const { droits } = await dossier('conges');
  const ligne = droits.lignes.find((l) => l.objet === 'Demande de congé');
  const rang = (nom) => droits.roles.findIndex((r) => r.label === nom);
  assert.deepEqual(ligne.cases[rang('Agent')], { acces: [{ texte: 'Consulte, crée, modifie et supprime', limites: ['Un agent ne voit que ses demandes', 'Ne modifie pas : « Motif du refus »'] }], gestes: ['Soumettre', 'Annuler la demande'], decide: [] });
  assert.deepEqual(droits.lignes.find((l) => l.objet === 'Jour férié').cases[rang('DRH')].acces, [{ texte: 'Consulte, crée, modifie et supprime', limites: [] }]);
});

test('un sigle garde ses capitales, un geste du système se dit, une hypothèse à confirmer reste à décider', async () => {
  const d = await dossier('conges');
  assert.equal(d.cycles[0].gestes.find((g) => g.label === 'Refuser').qui, 'DRH');
  assert.equal(d.cycles[0].gestes.find((g) => g.label === 'Classer sans suite').qui, 'le système, sans personne');
  assert.ok(d.decisions.includes('Un refus est définitif.'));
});

test('structures et montants se lisent', async () => {
  const cloisonne = await dossier('epreuve-cloisonnement');
  assert.ok(cloisonne.droits.roles.flatMap((r) => r.notes).includes('Réservé à « Site Nord » et en dessous : demandeur du site Nord.'));
  const achats = await dossier('suivi-achats');
  assert.match(achats.cycles[0].circuits[0].etapes[1], /seuil : 500\u202f000.*confié plus haut à « Directeur » après 3 jours/);
});

test('aucun mot de l\'atelier ne passe dans un dossier : ni entité, ni persona, ni code, ni condition indicible', async () => {
  for (const p of ['gestion-salles', 'suivi-achats', 'conges', 'epreuve-cloisonnement', 'epreuve-documents', 'pilote-formulaires', 'guichet-epreuve']) {
    const { modules, decisions: _d, ...reste } = await dossier(p);
    const phrases = JSON.stringify([reste, modules.map((m) => m.objets.map(({ id: _i, ...o }) => o))]);
    assert.doesNotMatch(phrases, /\bentité|persona|ne sait pas encore dire|\[object|undefined|« «/i, p);
  }
});

test('un projet vide ou en erreur a quand même son dossier', () => {
  const vide = dossierDeLApplication({ fichiers: new Map([['app.json', { name: 'vide', label: 'Vide' }]]), catalogue: null });
  assert.equal(vide.chapeau, 'L\'application ne contient encore rien.');
  assert.ok(dossierDeLApplication(espaceDe('suivi-achats'), { modele: null }).cycles.length);
});

test('le chemin ordinaire évite les issues et ne revient pas en arrière', () => {
  const etats = ['A', 'B', 'X', 'C'].map((code, i) => ({ code, depart: i === 0 }));
  const t = (de, vers) => ({ de, vers });
  assert.deepEqual(cheminOrdinaire(etats, [t(['A'], 'B'), t(['A', 'B'], 'X'), t(['X'], 'A'), t(['B'], 'C')]), ['A', 'B', 'C']);
  assert.deepEqual(cheminOrdinaire([], []), []);
});

test('une condition citée se lit avec son seuil, et le besoin dit ce que rien ne tient ni ne prouve', async () => {
  const achats = await dossier('suivi-achats');
  const textes = achats.regles.find((r) => r.objet === 'Demande d\'achat').textes;
  assert.ok(textes.includes('Devis à joindre : Total est au moins 1\u202f000\u202f000 et Devis est vide'), textes.join('\n'));
  const e = espaceDe('gestion-salles');
  e.fichiers.set('requirements.json', { requirements: [
    { id: 'E1', text: 'Réserver', realizedBy: ['reservations:entities.Reservation'], verifiedBy: ['reservations:reservation-validee'] },
    { id: 'E2', text: 'Compter', realizedBy: ['reservations:entities.Salle'] }, { id: 'E3', text: 'Rappeler' }] });
  const d = dossierDeLApplication(e, { modele: await modeleResolu(espaceDe('gestion-salles'), catalogue) });
  assert.deepEqual(d.besoin.exigences.map((x) => x.manque ?? null), [null, 'sans-preuve', 'ouverte']);
});

test('un champ calculé ou numéroté par l\'application le dit', async () => {
  const notes = (await dossier('epreuve-documents')).modules.flatMap((m) => m.objets.flatMap((o) => o.champs.map((c) => c.note))).filter(Boolean);
  assert.ok(notes.includes('numéro donné par l\'application'));
});
