// Surfaces de saisie des écrans, des règles, des fonctionnalités et du besoin (étape 8 de
// docs/conception-edition-directe.md, sections 6, 7, 8 et 14) : choix portés par les fiches (composants avec leur
// pointeur et leur forme attendue, chemins liables à travers une relation, bibliothèque de règles, champs typés),
// saisies gardées par la fiche de leur sorte (écran, règle, fonctionnalité, module, besoin).
// Les parcours : clients/studio/e2e/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { dossierBrouillon } from '../src/assistant/brouillon.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-surfaces-ecrans-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = (exemple) => {
  n += 1;
  const d = join(temporaire, `${exemple}-${n}`);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
/** Un fichier du projet tel que le brouillon le tient (le projet tant que le brouillon n'est pas ouvert). */
const lire = (dossier, f) => lireJson(existsSync(join(dossierBrouillon(dossier), f)) ? join(dossierBrouillon(dossier), f) : join(dossier, f));
const existe = (dossier, f) => existsSync(join(dossierBrouillon(dossier), f));

async function avecStudio(dossier, fn, options = {}) {
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule', ...options });
  const appeler = async (methode, chemin, corps) => {
    const r = await fetch(`${studio.base}${chemin}`, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch { /* page */ }
    return { status: r.status, corps: json };
  };
  const fiche = async (e) => {
    const q = new URLSearchParams(Object.entries(e).filter(([, v]) => v !== undefined));
    const f = await appeler('GET', `/api/modele/element?${q}`);
    assert.equal(f.status, 200, JSON.stringify(f.corps));
    return f.corps;
  };
  const empreinte = async (element) => (element.sorte === 'besoin' ? (await appeler('GET', '/api/besoin')).corps.empreinteElement : (await fiche(element)).empreinteElement);
  const saisir = async (element, operation) => appeler('POST', '/api/saisies', { element, empreinteElement: await empreinte(element), operation });
  try { return await fn({ studio, appeler, fiche, saisir }); } finally { await studio.fermer(); }
}

const ECRAN = { sorte: 'ecran', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'reservation-detail' };
const FICHIER_ECRAN = 'modules/reservations/features/reserver-salle/screens/reservation-detail.json';
const REGLES = 'modules/reservations/features/reserver-salle/rules.json';

test('fiches : composants d\'un écran (pointeur, forme attendue), chemins à travers une relation, bibliothèque de règles, règle et ses paramètres', async () => {
  await avecStudio(copie('gestion-salles'), async ({ fiche }) => {
    const e = await fiche(ECRAN);
    assert.equal(e.titreEcrit, 'Réservation');
    assert.equal(e.entiteLocale, 'Reservation');
    const objet = e.composants.find((c) => c.attendu.field?.bind === 'objet');
    assert.deepEqual(objet, { pointeur: '/content/1/tabs/content/0/tab/content/0', freres: objet.freres, attendu: { field: { bind: 'objet' } }, cleLibelle: 'label', libelleDomaine: 'Objet' });
    assert.ok(e.composants.find((c) => c.pointeur === '/content/1/tabs/content/0').conteneur, 'un onglet reçoit des champs');
    assert.deepEqual(e.chemins.find((c) => c.chemin === 'salle.nom'), { chemin: 'salle.nom', label: 'Salle › Nom', via: 'Salle' }, 'un champ se lie à travers une relation');
    assert.deepEqual(e.reglesCondition.map((r) => r.nom), ['capaciteMax']);
    const f = await fiche({ sorte: 'fonctionnalite', module: 'reservations', nom: 'reserver-salle' });
    assert.deepEqual(f.bibliotheque.map((r) => r.ref), ['currentUser', 'roleMembers', 'rh-socle:managerOf', 'rh-socle:sameStructureAs', 'rh-socle:myStructure', 'business-lifecycle:awaitingDecision']);
    assert.deepEqual(f.bibliotheque[0].params, [{ nom: 'field', description: 'Attribut ou relation de l\'entité qui désigne un agent', requis: true, champ: true }]);
    const statut = f.entitesModule.find((x) => x.nom === 'Reservation').membres.find((m) => m.nom === 'statut');
    assert.equal(statut.type, 'enum');
    assert.ok(statut.valeurs.some((v) => v.code === 'VALIDEE'), 'les valeurs d\'une liste, pour la phrase guidée');
    const r = await fiche({ sorte: 'regle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'chefDuDemandeur' });
    assert.deepEqual(r.definition.with, { of: { var: 'demandeur' } });
    assert.equal(r.appelee.ref, 'rh-socle:managerOf');
    assert.ok(r.membres.some((m) => m.nom === 'demandeur' && m.type === 'relation'));
  });
});

test('saisies gardées par la fiche de leur sorte : écran et composants, règle, fonctionnalité, module, besoin ; hors de l\'élément refusé', async () => {
  const dossier = copie('gestion-salles');
  await avecStudio(dossier, async ({ fiche, saisir, appeler }) => {
    const ok = async (element, operation) => {
      const r = await saisir(element, operation);
      assert.equal(r.status, 200, `${operation.op} : ${JSON.stringify(r.corps)}`);
      return r.corps;
    };
    const base = { module: 'reservations', ecran: 'reservation-detail' };
    let e = await fiche(ECRAN);
    const onglet = e.composants.find((c) => c.pointeur === '/content/1/tabs/content/0');
    const objet = e.composants.find((c) => c.attendu.field?.bind === 'objet');
    // Un champ lié à travers une relation, ajouté dans l'onglet (conteneur attendu).
    await ok(ECRAN, { op: 'ajouterComposant', ...base, parent: onglet.pointeur, parentAttendu: onglet.attendu, composant: { field: { bind: 'salle.nom' } } });
    assert.deepEqual(lire(dossier, FICHIER_ECRAN).content[1].tabs.content[0].tab.content.at(-1), { field: { bind: 'salle.nom' } });
    // Libellé, rôles et condition d'un composant ; puis le même geste avec l'ancienne forme est refusé.
    await ok(ECRAN, { op: 'modifierComposant', ...base, composant: objet.pointeur, attendu: objet.attendu, changements: { label: 'Objet de la réunion', roles: ['demandeur'], when: 'capaciteMax' } });
    assert.deepEqual(lire(dossier, FICHIER_ECRAN).content[1].tabs.content[0].tab.content[0], { field: { bind: 'objet', label: 'Objet de la réunion', roles: ['demandeur'], when: 'capaciteMax' } });
    const perime = await saisir(ECRAN, { op: 'retirerComposant', ...base, composant: objet.pointeur, attendu: objet.attendu });
    assert.equal(perime.status, 400);
    assert.equal(perime.corps.code, 'position-perimee');
    e = await fiche(ECRAN);
    const apres = e.composants.find((c) => c.pointeur === objet.pointeur);
    assert.deepEqual(apres.attendu.field.roles, ['demandeur']);
    await ok(ECRAN, { op: 'deplacerComposant', ...base, composant: apres.pointeur, attendu: apres.attendu, parent: onglet.pointeur, parentAttendu: onglet.attendu, position: 1 });
    assert.equal(lire(dossier, FICHIER_ECRAN).content[1].tabs.content[0].tab.content[1].field.bind, 'objet');
    await ok(ECRAN, { op: 'modifierEcran', ...base, changements: { title: 'Ma réservation', description: 'Fiche d\'une réservation.' } });
    assert.equal(lire(dossier, FICHIER_ECRAN).title, 'Ma réservation');
    // Une règle créée depuis la condition d'un composant : dans la fonctionnalité de l'écran seulement.
    const definition = { label: 'Réservation validée', usage: 'condition', entity: 'Reservation', expr: { '==': [{ var: 'statut' }, 'VALIDEE'] } };
    await ok(ECRAN, { op: 'ajouterRegle', module: 'reservations', fonctionnalite: 'reserver-salle', regle: 'reservationValidee', definition });
    const ailleurs = await saisir(ECRAN, { op: 'ajouterRegle', module: 'reservations', fonctionnalite: 'gerer-salles', regle: 'autre', definition });
    assert.deepEqual([ailleurs.status, ailleurs.corps.code], [400, 'operation-hors-element']);
    // Fiche d'une règle : libellé, phrase, paramètre ; une autre règle est hors de l'élément ; supprimer.
    const regle = { sorte: 'regle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'reservationValidee' };
    await ok(regle, { op: 'modifierRegle', module: 'reservations', regle: 'reservationValidee', changements: { label: 'Validée', expr: { '!=': [{ var: 'statut' }, 'VALIDEE'] } } });
    assert.deepEqual(lire(dossier, REGLES).rules.reservationValidee.expr, { '!=': [{ var: 'statut' }, 'VALIDEE'] });
    const autre = await saisir(regle, { op: 'modifierRegle', module: 'reservations', regle: 'capaciteMax', changements: { label: 'x' } });
    assert.deepEqual([autre.status, autre.corps.code], [400, 'operation-hors-element']);
    const chef = { sorte: 'regle', module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'chefDuDemandeur' };
    await ok(chef, { op: 'modifierRegle', module: 'reservations', regle: 'chefDuDemandeur', changements: { with: { of: { var: 'demandeur' } }, description: 'Le chef.' } });
    const sup = await ok(regle, { op: 'supprimerRegle', module: 'reservations', regle: 'reservationValidee' });
    assert.equal(sup.fiche, null);
    assert.equal(lire(dossier, REGLES).rules.reservationValidee, undefined);
    // Fonctionnalité créée depuis son module, puis son libellé.
    await ok({ sorte: 'module', module: 'reservations' }, { op: 'ajouterFonctionnalite', module: 'reservations', fonctionnalite: 'suivre-salles', label: 'Suivre les salles' });
    await ok({ sorte: 'fonctionnalite', module: 'reservations', nom: 'suivre-salles' }, { op: 'modifierFonctionnalite', module: 'reservations', fonctionnalite: 'suivre-salles', changements: { description: 'Suivi.' } });
    assert.ok(existe(dossier, 'modules/reservations/features/suivre-salles/feature.json'));
    // Besoin : gestion-salles n'en décrit pas ; la première exigence le crée. Liens vers un élément et un scénario tenu à
    // l'écart, hypothèse ; une saisie sur une empreinte périmée est refusée.
    const besoin = { sorte: 'besoin' };
    const avant = (await appeler('GET', '/api/besoin')).corps.empreinteElement;
    await ok(besoin, { op: 'ajouterExigence', identifiant: 'E1', texte: 'Un agent réserve une salle.' });
    await ok(besoin, { op: 'lierExigence', identifiant: 'E1', element: 'reservations:entities.Reservation' });
    await ok(besoin, { op: 'lierExigence', identifiant: 'E1', scenario: 'reservations:creneaux-qui-se-suivent' });
    await ok(besoin, { op: 'modifierExigence', identifiant: 'E1', changements: { note: 'Cadré avec le service.' } });
    await ok(besoin, { op: 'ajouterHypothese', identifiant: 'H1', texte: 'Une salle se réserve à l\'heure.' });
    await ok(besoin, { op: 'delierExigence', identifiant: 'E1', element: 'reservations:entities.Reservation' });
    assert.deepEqual(lire(dossier, 'requirements.json').requirements, [{ id: 'E1', text: 'Un agent réserve une salle.', verifiedBy: ['reservations:creneaux-qui-se-suivent'], note: 'Cadré avec le service.' }]);
    assert.equal(lire(dossier, 'requirements.json').assumptions[0].status, 'toConfirm');
    const b = (await appeler('GET', '/api/besoin')).corps;
    assert.equal(b.exigences[0].scenarios[0].holdout, true, 'un scénario tenu à l\'écart se lie');
    const vieille = await appeler('POST', '/api/saisies', { element: besoin, empreinteElement: avant, operation: { op: 'ajouterHypothese', identifiant: 'H2', texte: 'x' } });
    assert.deepEqual([vieille.status, vieille.corps.code], [409, 'element-change']);
    const horsBesoin = await saisir(besoin, { op: 'modifierRegle', module: 'reservations', regle: 'capaciteMax', changements: { label: 'x' } });
    assert.deepEqual([horsBesoin.status, horsBesoin.corps.code], [400, 'operation-hors-element']);
  });
});

const statut = async (page) => page.locator('[data-statut-saisie]').first().textContent();

