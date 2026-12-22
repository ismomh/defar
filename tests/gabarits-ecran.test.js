// Gabarits d'écran (docs/conception-ecrans-scenarios.md, étape 2) : les six formes, avec leurs choix de départ, sur chaque
// objet de chaque projet d'exemple, sans anomalie nouvelle ; puis les corrections R1 à R6 de la maquette.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace, systemeDeFichiers } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { FORMES, choixDeDepart, composerEcran, nomDEcran, objetPourUnEcran } from '../src/gabarits-ecran.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const catalogue = join(racine, 'examples/catalogue');
const ouvrir = (projet) => ouvrirEspace(join(racine, 'examples', projet), { catalogue });
const anomalies = async (espace) => {
  const projet = await chargerProjet(espace.dossier, { catalogue, fs: systemeDeFichiers(espace) });
  return verifierProjet(projet).anomalies.map((a) => `${a.gravite} ${a.code} ${a.fichier} ${a.message}`);
};
const RESERVER = { module: 'reservations', fonctionnalite: 'reserver-salle', entite: 'Reservation' };
const composer = (espace, forme, plus = {}, choix = {}) => {
  const o = objetPourUnEcran(espace, plus.module ?? RESERVER.module, plus.entite ?? RESERVER.entite);
  return composerEcran(espace, { ...RESERVER, forme, titre: `Essai ${forme}`, ...plus, choix: { ...choixDeDepart(o, forme), ...choix } });
};
const contenu = (r) => r.operations.find((x) => x.op === 'ajouterEcran' && x.ecran === r.ecran).contenu;
const refuse = (f, motif, champ) => assert.throws(f, (e) => { assert.equal(e.code, 'choix-invalide', e.stack); assert.match(e.message, motif); if (champ) assert.equal(e.champ, champ); return true; });

const PROJETS = readdirSync(join(racine, 'examples'), { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'catalogue').map((d) => d.name);
for (const projet of PROJETS) {
  test(`${projet} : les six formes de chaque objet, sans anomalie nouvelle`, async () => {
    const depart = ouvrir(projet);
    const avant = new Set(await anomalies(depart));
    let espace = depart;
    let crees = 0;
    for (const [fichier, domaine] of depart.fichiers) {
      const m = /^modules\/([^/]+)\/domain\.json$/.exec(fichier);
      if (!m) continue;
      const module = m[1];
      const [fonctionnalite] = depart.fichiers.get(`modules/${module}/module.json`).features ?? [];
      if (!fonctionnalite) continue;
      for (const entite of Object.keys(domaine.entities ?? {})) {
        for (const forme of FORMES) {
          const o = objetPourUnEcran(espace, module, entite);
          if (o.formes.find((f) => f.id === forme).impossible) continue;
          const choix = choixDeDepart(o, forme);
          const r = composerEcran(espace, { module, fonctionnalite, entite, forme, titre: `Essai ${entite} ${forme}`, choix: { ...choix, ...(choix.ouvre ? { ouvre: { nouveau: true, titre: `Essai ${entite} ${forme} fiche` } } : {}) } });
          assert.ok(!r.remarques.some((x) => ['obligatoire-oublie', 'sans-enregistrement'].includes(x.code)), `${entite} ${forme} : ${JSON.stringify(r.remarques)}`);
          espace = appliquerOperations(espace, r.operations).espace;
          crees += 1;
        }
      }
    }
    assert.ok(crees > 0);
    assert.deepEqual((await anomalies(espace)).filter((a) => !avant.has(a)), []);
  });
}

test('R1 : un formulaire enregistre d\'office ; sans bouton, la remarque le dit et l\'écran se crée quand même', () => {
  const espace = ouvrir('gestion-salles');
  assert.match(JSON.stringify(contenu(composer(espace, 'form'))), /"content":"Enregistrer","operation":"save"/);
  const sans = composer(espace, 'form', {}, { enregistrer: false, transitions: [] });
  assert.ok(sans.remarques.some((r) => r.code === 'sans-enregistrement'));
  const oubli = composer(espace, 'form', {}, { sections: [{ titre: 'A', champs: ['objet', 'fin', 'salle'] }] });
  assert.deepEqual(oubli.remarques.find((r) => r.code === 'obligatoire-oublie').membres, ['debut']);
});

test('R2 : un assistant de saisie a deux étapes au moins, aucune vide, et un bouton de fin', () => {
  const espace = ouvrir('gestion-salles');
  const r = composer(espace, 'wizard');
  const { wizard } = contenu(r)[1];
  assert.equal(wizard.content.length, 2);
  assert.deepEqual(wizard.slots.actions.map((b) => b.button.operation ?? b.button.transition), ['cancel', 'save', 'soumettre']);
  refuse(() => composer(espace, 'wizard', {}, { etapes: [{ titre: 'Seule', champs: ['objet'] }] }), /de 2 à 10 étapes/, 'etapes');
  refuse(() => composer(espace, 'wizard', {}, { etapes: [{ titre: 'Une', champs: ['objet'] }, { titre: 'Deux', champs: [] }] }), /« Deux » est vide/, 'etapes');
});

test('formes impossibles : la raison est dite, et le refus la reprend', () => {
  const espace = ouvrir('gestion-salles');
  const salle = objetPourUnEcran(espace, 'reservations', 'Salle');
  assert.match(salle.formes.find((f) => f.id === 'calendar').impossible, /n'a pas de date/);
  refuse(() => composer(espace, 'calendar', { entite: 'Salle' }), /n'a pas de date/, 'forme');
  assert.equal(objetPourUnEcran(espace, 'reservations', 'Inconnue'), null);
});

test('R6 : titre déjà pris refusé dans la fonctionnalité, admis ailleurs avec un nom technique suffixé', () => {
  const espace = ouvrir('gestion-salles');
  refuse(() => composer(espace, 'list', { titre: 'mes réservations' }), /s'appelle déjà/, 'titre');
  assert.equal(composer(espace, 'list', { fonctionnalite: 'gerer-salles', titre: 'Reservation list' }).ecran, 'reservation-list-2');
  refuse(() => composer(espace, 'list', { nom: 'reservation-list' }), /déjà pris/, 'nom');
  assert.equal(nomDEcran('Été 2026 : à traiter', ['ete-2026-a-traiter']), 'ete-2026-a-traiter-2');
  assert.equal(nomDEcran('2026'), 'e-2026');
  assert.equal(nomDEcran('…'), null);
});

test('écran qui va avec : créé avant celui qui l\'ouvre, menu et accès dans le même geste', async () => {
  const espace = ouvrir('gestion-salles');
  const r = composer(espace, 'list', { titre: 'Suivi', menu: { libelle: 'Suivi', icone: 'list-check', groupe: 'Réservations' }, roles: ['directeur', 'demandeur'] }, { ouvre: { nouveau: true }, filtre: { miens: 'demandeur' } });
  assert.deepEqual(r.operations.map((o) => o.op), ['ajouterEcran', 'ajouterEcran', 'ajouterEntreeMenu', 'ajouterGroupeMenu', 'accorderFonctionnalite']);
  assert.equal(r.operations[0].ecran, r.compagnon);
  // La règle « Mes réservations » dit déjà « demandeur connecté » : elle est reprise, pas doublée.
  assert.equal(contenu(r)[1].table.filter, 'mesReservations');
  assert.equal(contenu(r)[1].table.screen, r.compagnon);
  // Un titre de fiche déjà pris dans la fonctionnalité (« Réservation ») en reçoit un autre.
  assert.equal(r.operations[0].titre, 'Fiche : réservation');
  const apres = appliquerOperations(espace, r.operations).espace;
  assert.deepEqual((await anomalies(apres)).filter((a) => a.startsWith('erreur')), []);
});

test('« les miens » crée la règle quand aucune ne la dit', async () => {
  const espace = ouvrir('gestion-salles');
  delete espace.fichiers.get('modules/reservations/features/reserver-salle/rules.json').rules.mesReservations;
  const r = composer(espace, 'masterDetail', {}, { filtre: { miens: 'demandeur' } });
  assert.equal(r.operations[0].op, 'ajouterRegle');
  assert.equal(r.operations[0].definition.rule, 'currentUser');
});

test('qui verra l\'écran : sans rôle, et rôle sans droit sur l\'objet, sont dits', () => {
  const espace = ouvrir('gestion-salles');
  const roles = espace.fichiers.get('modules/reservations/roles.json').roles;
  for (const r of Object.values(roles)) r.features = (r.features ?? []).filter((f) => f !== 'reserver-salle');
  assert.ok(composer(espace, 'list').remarques.some((r) => r.code === 'sans-acces'));
  delete roles.directeur.entities.Reservation;
  assert.deepEqual(composer(espace, 'list', { roles: ['directeur'] }).remarques.find((r) => r.code === 'role-sans-droit').roles, ['directeur']);
});

test('ligne d\'un parent : reconnue, et saisie dans le formulaire du parent', () => {
  const espace = ouvrir('suivi-achats');
  assert.deepEqual(objetPourUnEcran(espace, 'achats', 'LigneDemande').parents.map((p) => p.entite), ['DemandeAchat']);
  const r = composerEcran(espace, { module: 'achats', fonctionnalite: 'demander-achat', entite: 'DemandeAchat', forme: 'form', titre: 'Essai', choix: choixDeDepart(objetPourUnEcran(espace, 'achats', 'DemandeAchat'), 'form') });
  assert.match(JSON.stringify(contenu(r)), /"relation":"lignes"/);
});

test('un choix inconnu est refusé, jamais écrit', () => {
  const espace = ouvrir('gestion-salles');
  refuse(() => composer(espace, 'list', {}, { colonnes: ['inconnu'] }), /n'est pas un champ/, 'colonnes');
  refuse(() => composer(espace, 'list', {}, { colonnes: [] }), /au moins une colonne/, 'colonnes');
  refuse(() => composer(espace, 'list', {}, { filtre: 'capaciteMax' }), /ne choisit pas/, 'filtre');
  refuse(() => composer(espace, 'list', {}, { ouvre: { ecran: 'absent' } }), /n'existe pas/, 'ouvre');
  refuse(() => composer(espace, 'form', {}, { transitions: ['inventee'] }), /cycle de vie/, 'transitions');
  refuse(() => composer(espace, 'calendar', {}, { fin: 'debut' }), /autre date/, 'fin');
  refuse(() => composer(espace, 'dashboard', {}, { indicateurs: [] }), /au moins un indicateur/, 'indicateurs');
});
