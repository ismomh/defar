// « Pourquoi ? » depuis l'essai (src/studio/pourquoi.js) : la réponse est celle du moteur, et la correction, recalculée par
// le studio, est une saisie ordinaire du brouillon qui s'annule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appliquerOperations } from '../src/edition.js';
import { ouvrirEspace } from '../src/espace.js';
import { demarrer } from '../src/execution/demarrage.js';
import { pourLaPage, pourquoi, QuestionInvalide } from '../src/studio/pourquoi.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const CATALOGUE = 'examples/catalogue';
const FICHE = 'reservations:reservation-detail';
const ROLES = 'modules/reservations/roles.json';
const ECRAN = 'modules/reservations/features/reserver-salle/screens/reservation-detail.json';
/** Copie de l'exemple, avec ces changements : { fichier: (json) => void }. */
function copie(t, changements = {}) {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-pourquoi-'));
  cpSync('examples/gestion-salles', dossier, { recursive: true });
  rmSync(join(dossier, '.defar'), { recursive: true, force: true });
  for (const [f, changer] of Object.entries(changements)) { const d = JSON.parse(readFileSync(join(dossier, f), 'utf8')); changer(d); writeFileSync(join(dossier, f), JSON.stringify(d, null, 2)); }
  t.after(() => rmSync(dossier, { recursive: true, force: true }));
  return dossier;
}
async function ouvrir(t, changements) {
  const dossier = copie(t, changements);
  const contexte = await demarrer(dossier, { catalogue: CATALOGUE });
  const espace = ouvrirEspace(dossier, { catalogue: CATALOGUE });
  const fiche = (statut) => contexte.moteur.magasin.tous('reservations:Reservation').find((x) => x.statut === statut).id;
  return { contexte, espace, fiche, demander: (q) => pourquoi(contexte, espace, { ecran: FICHE, personne: 'awa', ...q }) };
}
const sansSalle = { [ROLES]: (d) => { delete d.roles.demandeur.entities.Salle; } };
const rates = (r) => r.controles.filter((c) => c.ok === false).map((c) => c.phrase);

test('un champ sans choix : le droit qui manque, et la correction d\'un clic', async (t) => {
  const { espace, demander } = await ouvrir(t, sansSalle);
  const r = demander({ sujet: 'champ', champ: 'salle' });
  assert.equal(r.question, 'Pourquoi « Salle » est-il vide ?');
  assert.match(r.reponse, /Awa Diop n'a pas le droit de lire la liste « Salles »/);
  assert.deepEqual(rates(r), ['Aucun rôle d\'Awa Diop ne lit l\'objet « Salle »']);
  assert.equal(r.geste.cle, 'lire-objet');
  assert.equal(r.geste.libelle, 'Laisser le rôle « Demandeur » lire « Salles »');
  assert.ok(r.ou.adresse.startsWith('#/modele/droits/reservations/demandeur'));
  assert.equal(appliquerOperations(espace, [r.geste.operation]).espace.fichiers.get(ROLES).roles.demandeur.entities.Salle, 'read');
  // La page apprend le nom de la correction, jamais l'opération.
  assert.deepEqual(Object.keys(pourLaPage(r).geste).sort(), ['cle', 'libelle', 'type']);
});

test('un champ : caché par les droits, calculé, état, ou simplement pas rempli', async (t) => {
  const { demander } = await ouvrir(t, { [ROLES]: (d) => { d.roles.demandeur.entities.Reservation.attributes = { commentaire: 'none' }; } });
  const cache = demander({ sujet: 'champ', champ: 'commentaire' });
  assert.match(cache.reponse, /droits d'Awa Diop cachent ce champ/);
  assert.deepEqual(cache.geste.operation.attributs, { commentaire: 'read' });
  assert.match(demander({ sujet: 'champ', champ: 'duree' }).reponse, /calculée/);
  assert.match(demander({ sujet: 'champ', champ: 'statut' }).reponse, /cycle de vie/);
  const salle = demander({ sujet: 'champ', champ: 'salle' });
  assert.match(salle.reponse, /ne l'a pas encore rempli/);
  assert.deepEqual(salle.geste, { type: 'champ', champ: 'salle', libelle: 'Aller au champ' });
});

test('un bouton : l\'état, puis la personne qui décide', async (t) => {
  const { demander, fiche } = await ouvrir(t);
  const brouillon = demander({ sujet: 'bouton', transition: 'valider', enregistrement: fiche('BROUILLON') });
  assert.match(brouillon.reponse, /« Brouillon ».*« Soumise »/);
  assert.equal(brouillon.geste, null);
  const soumise = demander({ sujet: 'bouton', transition: 'valider', enregistrement: fiche('SOUMISE') });
  assert.match(soumise.reponse, /attend la décision de Moussa Fall/);
  assert.deepEqual(soumise.geste, { type: 'personne', personne: 'moussa', libelle: 'Continuer comme Moussa Fall' });
  assert.match(demander({ sujet: 'bouton', transition: 'valider' }).reponse, /commence à l'état « Brouillon »/);
  // La condition du bouton, jugée sur la même fiche que l'application.
  assert.match(demander({ sujet: 'bouton', transition: 'soumettre', enregistrement: fiche('BROUILLON') }).question, /Soumettre/);
});

test('un bouton absent de l\'écran ou réservé à un rôle est nommé, et se pose d\'un clic', async (t) => {
  const { espace, demander, fiche } = await ouvrir(t, { [ECRAN]: (d) => {
    const boutons = d.content.at(-1).row.content;
    d.content.at(-1).row.content = boutons.filter((b) => b.button.transition !== 'annuler');
    boutons.find((b) => b.button.transition === 'rejeter').button.roles = ['gestionnaire'];
  } });
  const { absents } = demander({ sujet: 'ecran', enregistrement: fiche('SOUMISE') });
  assert.deepEqual(absents.map((x) => x.transition), ['rejeter', 'annuler']);
  const reserve = demander({ ...absents[0], enregistrement: fiche('SOUMISE') });
  assert.match(reserve.reponse, /« Gestionnaire des salles »/);
  assert.deepEqual(reserve.geste, { type: 'personne', personne: 'fatou', libelle: 'Continuer comme Fatou Ndiaye' });
  const pose = demander({ ...absents[1], enregistrement: fiche('SOUMISE') });
  assert.equal(pose.geste.cle, 'poser-bouton');
  const apres = appliquerOperations(espace, [pose.geste.operation]).espace.fichiers.get(ECRAN);
  assert.ok(JSON.stringify(apres.content.at(-1)).includes('"transition":"annuler"'), 'à côté des autres boutons');
});

test('une condition d\'affichage est dite avec ses mots', async (t) => {
  const { demander } = await ouvrir(t, {
    [ECRAN]: (d) => { d.content[1].tabs.content[1].tab.content[1].field.when = 'beaucoup'; },
    'modules/reservations/features/reserver-salle/rules.json': (d) => { d.rules.beaucoup = { label: 'Beaucoup de monde', usage: 'condition', entity: 'Reservation', expr: { '>': [{ var: 'participants' }, 20] } }; },
  });
  const r = demander({ sujet: 'champ', champ: 'commentaire', valeurs: { participants: 4, statut: 'BROUILLON', duree: 2 } });
  assert.match(r.reponse, /n'apparaît que lorsque : participants dépasse 20/);
  assert.match(r.ou.adresse, /regles\/reservations\/reserver-salle\/beaucoup/);
  assert.match(demander({ sujet: 'champ', champ: 'commentaire', valeurs: { participants: 40 } }).reponse, /Rien ne le bloque/);
});

test('un refus : les valeurs comparées, la fautive, et où la corriger', async (t) => {
  const { demander } = await ouvrir(t);
  const valeurs = { objet: 'Point', debut: '2027-02-10T10:00:00Z', fin: '2027-02-10T09:00:00Z' };
  const r = demander({ sujet: 'refus', champ: 'fin', message: 'La fin doit être après le début', valeurs });
  assert.deepEqual(r.controles.map((c) => [c.ok, c.phrase]), [[null, 'Début : 10 février 2027 à 10:00'], [false, 'Fin : 10 février 2027 à 09:00']]);
  assert.deepEqual(r.geste, { type: 'champ', champ: 'fin', libelle: 'Corriger « Fin »' });
  // La page envoie tout ce qu'elle montre, valeurs calculées et en lecture seule comprises.
  const vide = demander({ sujet: 'refus', champ: 'salle', message: '« Salle » est obligatoire', valeurs: { ...valeurs, fin: null, statut: 'BROUILLON', duree: null, demandeur: { id: 'x', _display: 'Awa Diop' } } });
  assert.equal(vide.controles[0].detail, 'Il est obligatoire');
});

test('une question qui ne vise rien est refusée', async (t) => {
  const { demander } = await ouvrir(t);
  for (const q of [{ sujet: 'champ', champ: 'inconnu' }, { sujet: 'rien' }, { sujet: 'champ', champ: 'salle', ecran: 'x:y' }, { sujet: 'champ', champ: 'salle', personne: 'personne' }]) assert.throws(() => demander(q), QuestionInvalide);
});

test('dans le studio : poser la question, corriger, voir l\'essai suivre, annuler ; jamais depuis une autre origine', async (t) => {
  const dossier = copie(t, sansSalle);
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, port: 0 });
  t.after(() => studio.fermer());
  const origine = new URL(studio.adresse).origin;
  const auStudio = async (methode, chemin, corps) => { const r = await fetch(`${origine}${chemin}`, { method: methode, headers: { 'content-type': 'application/json', origin: origine, ...(studio.jeton ? { 'x-defar-jeton': studio.jeton } : {}) }, body: corps ? JSON.stringify(corps) : undefined }); return { status: r.status, corps: await r.json() }; };
  const { url } = (await auStudio('POST', '/api/essayer', { base: '/' })).corps;
  const essai = new URL(url).origin;
  const appel = async (chemin, corps, venue = essai) => { const r = await fetch(`${essai}${chemin}`, { method: corps ? 'POST' : 'GET', headers: { authorization: `Basic ${btoa('awa:x')}`, 'content-type': 'application/json', origin: venue }, body: corps ? JSON.stringify(corps) : undefined }); return { status: r.status, corps: await r.json() }; };
  const roles = () => JSON.parse(readFileSync(join(dossier, '.defar/brouillon/projet', ROLES), 'utf8')).roles.demandeur.entities.Salle;
  assert.deepEqual((await appel('/api/meta/public')).corps.studio, { origine, base: '/' });
  const question = { sujet: 'champ', ecran: FICHE, champ: 'salle' };
  const r = await appel('/api/essai/pourquoi', question);
  assert.equal(r.status, 200, JSON.stringify(r.corps));
  assert.deepEqual(r.corps.geste, { type: 'corriger', cle: 'lire-objet', libelle: 'Laisser le rôle « Demandeur » lire « Salles »' });
  assert.equal((await appel('/api/data/reservations/Salle')).status, 403);
  assert.equal((await appel('/api/essai/corriger', { ...question, cle: 'lire-objet' }, 'http://ailleurs.test')).status, 403);
  assert.equal((await appel('/api/essai/corriger', { ...question, cle: 'autre' })).status, 409);
  const fait = await appel('/api/essai/corriger', { ...question, cle: 'lire-objet' });
  assert.equal(fait.status, 200, JSON.stringify(fait.corps));
  assert.equal(fait.corps.etat, 'suivi');
  assert.equal(roles(), 'read');
  assert.equal((await appel('/api/data/reservations/Salle')).status, 200, 'l\'essai suit aussitôt');
  const annule = await appel('/api/essai/annuler', fait.corps.annuler);
  assert.equal(annule.status, 200, JSON.stringify(annule.corps));
  assert.equal(roles(), undefined);
  assert.equal((await appel('/api/data/reservations/Salle')).status, 403);
});
