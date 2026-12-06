// Agrégats du moteur de référence (docs/contrat-api.md, « Agrégat » ; docs/execution.md) :
// 1. les vecteurs de conformité (tests/vecteurs/agregats.json), que toute cible rejoue ;
// 2. la route GET /api/data/{module}/{Entité}/aggregate sur conges : ordre des erreurs, droits
//    (« lisible partout », cloisonnement), cohérence avec les listes, composants retirés de /api/meta/app.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { creerMoteur } from '../src/execution/moteur.js';
import { agreger } from '../src/execution/agregats.js';
import { creerApi } from '../src/execution/api.js';
import { demarrer } from '../src/execution/demarrage.js';
import { composantParId } from '../src/agregats.js';
import { modeleDesVecteurs } from './vecteurs/modele-agregats.js';

const VECTEURS = JSON.parse(readFileSync(new URL('./vecteurs/agregats.json', import.meta.url), 'utf8'));
const PROJET = fileURLToPath(new URL('../examples/conges', import.meta.url));
const CATALOGUE = fileURLToPath(new URL('../examples/catalogue', import.meta.url));

/** Égalité JSON des vecteurs : nombres par valeur, relation comparée par id et _display. */
function egal(attendu, obtenu) {
  if (attendu === null || typeof attendu !== 'object') return attendu === (obtenu ?? null);
  if (obtenu === null || typeof obtenu !== 'object') return false;
  if (Array.isArray(attendu)) return Array.isArray(obtenu) && attendu.length === obtenu.length && attendu.every((x, i) => egal(x, obtenu[i]));
  return Object.entries(attendu).every(([k, v]) => egal(v, obtenu[k]));
}

describe('vecteurs de conformité des agrégats', () => {
  test('les noms sont uniques', () => {
    const noms = VECTEURS.vecteurs.map((v) => v.nom);
    assert.equal(new Set(noms).size, noms.length);
  });
  for (const v of VECTEURS.vecteurs) {
    test(v.nom, () => {
      const moteur = creerMoteur(modeleDesVecteurs(VECTEURS, v.fuseau ?? 'UTC'));
      for (const [entite, lignes] of Object.entries(v.donnees)) for (const l of lignes) moteur.magasin.inserer(`vecteurs:${entite}`, structuredClone(l));
      const r = agreger(moteur, moteur.SYSTEME, 'vecteurs:Ligne', v.requete);
      assert.ok(egal(v.rangees, r.rows), `rangées attendues ${JSON.stringify(v.rangees)}, obtenues ${JSON.stringify(r.rows)}`);
      assert.equal(r.total, v.total);
      assert.equal(r.truncated, v.tronque);
      if (v.colonnes) assert.deepEqual(r.columns, v.colonnes);
    });
  }
});

describe('route aggregate sur conges', async () => {
  const ref = await demarrer(PROJET, { catalogue: CATALOGUE });
  const appel = (persona, chemin, requete = {}) => ref.api.traiter({ methode: 'GET', chemin, requete, identifiant: persona });
  const DEMANDES = '/api/data/conges/DemandeConge/aggregate';
  const refus = (persona, chemin, requete) => { const r = appel(persona, chemin, requete); return [r.status, r.corps?.code, r.corps?.detail]; };

  test('erreurs dans l\'ordre : entité inconnue, accès, forme, sens, lisibilité, filtre', () => {
    assert.equal(refus('A010', '/api/data/conges/Inconnue/aggregate', { measure: 'count' })[0], 404);
    // Sans accès à l'entité, même une requête mal formée est refusée pour l'accès.
    assert.equal(refus('A001', '/api/data/rh-socle/Structure/aggregate', { measure: 'sum:inconnu', group: 'a,b,c' })[0], 403);
    const malformees = [
      [{}, /au moins une mesure/],
      [{ measure: 'count', group: 'type,statut,agent' }, /au plus 2 regroupements/],
      [{ measure: 'count,count' }, /en double/],
      [{ measure: 'total:joursOuvres' }, /mesure « total:joursOuvres »/],
      [{ measure: 'count', limit: '0' }, /limit/],
      [{ measure: 'count', limit: '501' }, /limit/],
      [{ measure: 'count', group: 'type', sort: 'statut' }, /tri/],
    ];
    for (const [requete, motif] of malformees) {
      const [status, , detail] = refus('A010', DEMANDES, requete);
      assert.equal(status, 400, JSON.stringify(requete));
      assert.match(detail, motif, JSON.stringify(requete));
    }
    const semantiques = [
      [{ measure: 'count', group: 'service' }, /service/],
      [{ measure: 'count', group: 'type.code' }, /type/],
      [{ measure: 'sum:statut' }, /somme/],
      [{ measure: 'count', group: 'month:type' }, /granularité/],
      [{ measure: 'count', group: 'motif' }, /texte long/],
    ];
    for (const [requete, motif] of semantiques) {
      const [status, , detail] = refus('A010', DEMANDES, requete);
      assert.equal(status, 400, JSON.stringify(requete));
      assert.match(detail, motif, JSON.stringify(requete));
    }
    // Un chemin traverse les relations vers un seul enregistrement, jusqu'à une autre entité.
    assert.equal(appel('A010', DEMANDES, { measure: 'count', group: 'agent.structure.parent' }).status, 200);
    // Filtre de l'appelant : variable inconnue refusée.
    const [s] = refus('A010', DEMANDES, { measure: 'count', filter: JSON.stringify({ '==': [{ var: 'inconnu' }, 1] }) });
    assert.equal(s, 400);
    assert.equal(refus('A010', DEMANDES, { measure: 'count', filter: '{"==":' })[0], 400);
  });

  test('« lisible partout » : un rôle de l\'utilisateur qui ferme l\'attribut fait refuser l\'agrégat', () => {
    // La DRH lit les agents par rh-socle:lecteur, qui ferme « email ».
    const [status, code, detail] = refus('A010', '/api/data/rh-socle/Agent/aggregate', { measure: 'countDistinct:email' });
    assert.equal(status, 403);
    assert.equal(code, 'forbidden');
    assert.match(detail, /email/);
    assert.equal(appel('A010', '/api/data/rh-socle/Agent/aggregate', { measure: 'count', group: 'structure' }).status, 200);
    // Le refus vaut même si un autre rôle de l'utilisateur lit l'attribut.
    const modele = structuredClone(ref.modele);
    modele.moduleRoles['conges:drh'].entities['rh-socle:Agent'] = { access: 'read', create: false, update: false, delete: false, attributes: {}, filter: null };
    const moteur = creerMoteur(modele, { implementations: ref.moteur.implementations, essai: ref.essai });
    moteur.reinitialiser();
    const r = creerApi(moteur).traiter({ methode: 'GET', chemin: '/api/data/rh-socle/Agent/aggregate', requete: { measure: 'countDistinct:email' }, identifiant: 'A010' });
    assert.equal(r.status, 403);
    assert.equal(creerApi(moteur).traiter({ methode: 'GET', chemin: '/api/data/rh-socle/Agent', requete: { fields: 'email' }, identifiant: 'A010' }).status, 200, 'la liste, elle, sert l\'attribut');
  });

  test('chemins à travers les relations : chaque entité traversée est contrôlée', () => {
    // La DRH lit rh-socle:Agent par rh-socle:lecteur, qui ferme « email » : pas d'accès par un chemin non plus.
    for (const requete of [
      { measure: 'count', group: 'agent.email' },
      { measure: 'countDistinct:agent.email' },
      { measure: 'count', filter: JSON.stringify({ '==': [{ var: 'agent.email' }, 'x'] }) },
    ]) {
      const [status, , detail] = refus('A010', DEMANDES, requete);
      assert.equal(status, 403, JSON.stringify(requete));
      assert.match(detail, /agent\.email/);
    }
    // Un chef de service sans rôle sur rh-socle:Agent : relations et attribut d'affichage, rien d'autre.
    assert.equal(appel('A002', DEMANDES, { measure: 'count', group: 'agent.structure' }).status, 200);
    assert.equal(appel('A002', DEMANDES, { measure: 'count', group: 'agent.structure.libelle' }).status, 200);
    assert.equal(appel('A002', DEMANDES, { measure: 'count', group: 'agent.nomComplet' }).status, 200);
    assert.equal(refus('A002', DEMANDES, { measure: 'count', group: 'agent.matricule' })[0], 403);
    assert.equal(refus('A002', DEMANDES, { measure: 'count', filter: JSON.stringify({ '==': [{ var: 'agent.matricule' }, 'x'] }) })[0], 403);
    // Membre inconnu au-delà d'une relation, dans le filtre : 400, comme au premier niveau.
    const [s, , d] = refus('A010', DEMANDES, { measure: 'count', filter: JSON.stringify({ '==': [{ var: 'agent.inconnu' }, 1] }) });
    assert.equal(s, 400);
    assert.match(d, /« inconnu » n'est pas un attribut de « Agent »/);
    // Les listes suivent la même règle (au moins un rôle qui lit) : filtre et tri refusés, champ omis.
    const LISTE = '/api/data/conges/DemandeConge';
    assert.equal(refus('A002', LISTE, { filter: JSON.stringify({ '==': [{ var: 'agent.matricule' }, 'x'] }) })[0], 403);
    assert.equal(refus('A002', LISTE, { sort: 'agent.matricule' })[0], 403);
    const item = appel('A002', LISTE, { fields: 'agent,agent.matricule,agent.nomComplet', size: 1 }).corps.items[0];
    assert.ok(item.agent.nomComplet);
    assert.equal('matricule' in item.agent, false);
  });

  test('cloisonnement : chaque chef de service agrège les demandes qu\'il voit', () => {
    const parService = (persona) => appel(persona, DEMANDES, { measure: 'count', group: 'agent.structure' }).corps.rows.map((r) => [r['agent.structure']._display, r.count]);
    assert.deepEqual(parService('A010'), [['Service des études', 4], ['Service logistique', 3]]);
    assert.deepEqual(parService('A002'), [['Service des études', 4]]);
    assert.deepEqual(parService('A003'), [['Service logistique', 3]]);
    // Un agent n'agrège que ses propres demandes.
    assert.deepEqual(appel('A001', DEMANDES, { measure: 'count' }).corps.rows, [{ count: 3 }]);
  });

  test('la somme des comptes d\'un regroupement est le total de la liste de même filtre', () => {
    for (const persona of ['A010', 'A002', 'A003', 'A001']) {
      for (const filtre of [null, 'conges:absencesDuMois', 'conges:demandesValidees']) {
        const filter = filtre ? JSON.stringify({ rule: filtre }) : undefined;
        const agregat = appel(persona, DEMANDES, { measure: 'count', group: 'type', filter }).corps;
        const liste = appel(persona, '/api/data/conges/DemandeConge', { size: 1, filter }).corps;
        assert.equal(agregat.rows.reduce((t, r) => t + r.count, 0), liste.total, `${persona} ${filtre}`);
      }
    }
  });

  test('filtre de l\'appelant combiné à une règle, comme une liste', () => {
    const filter = JSON.stringify({ and: [{ rule: 'conges:absencesDuMois' }, { '==': [{ var: 'type' }, 'ANNUEL'] }] });
    const r = appel('A010', DEMANDES, { measure: 'count,sum:joursOuvres', group: 'agent.structure', filter }).corps;
    assert.deepEqual(r.rows.map((x) => [x['agent.structure']._display, x.count, x['sum:joursOuvres']]), [['Service logistique', 1, 6]]);
  });

  test('/api/meta/app retire un composant agrégé que l\'utilisateur ne pourrait pas calculer', async () => {
    const meta = (moteur, login) => creerApi(moteur).traiter({ methode: 'GET', chemin: '/api/meta/app', requete: {}, identifiant: login }).corps;
    const ecran = (m) => m.screens['conges:tableau-absences'];
    assert.ok(composantParId(ecran(meta(ref.moteur, 'A002')).content, 'absences-par-service'));
    // Le même modèle où le rôle responsable ferme « joursOuvres » : les composants qui le somment disparaissent pour Moussa.
    const modele = structuredClone(ref.modele);
    modele.moduleRoles['conges:responsable'].entities['conges:DemandeConge'].attributes.joursOuvres = 'none';
    const moteur = creerMoteur(modele, { implementations: ref.moteur.implementations, essai: ref.essai });
    moteur.reinitialiser();
    const servi = ecran(meta(moteur, 'A002')).content;
    assert.equal(composantParId(servi, 'absences-par-service'), null);
    assert.equal(composantParId(servi, 'jours-par-service'), null);
    assert.ok(composantParId(servi, 'demandes-par-etat'), 'un compte par état reste calculable');
    assert.ok(composantParId(ecran(meta(moteur, 'A010')).content, 'absences-par-service'), 'la DRH garde le sien');
  });

  test('une partie à implémenter absente à l\'essai est signalée comme pour une liste', async () => {
    const sans = await demarrer(PROJET, { catalogue: CATALOGUE });
    sans.moteur.implementations.delete('conges:rules.absencesDuMois');
    const filter = JSON.stringify({ rule: 'conges:absencesDuMois' });
    const liste = sans.api.traiter({ methode: 'GET', chemin: '/api/data/conges/DemandeConge', requete: { filter }, identifiant: 'A010' });
    const agregat = sans.api.traiter({ methode: 'GET', chemin: DEMANDES, requete: { measure: 'count', filter }, identifiant: 'A010' });
    assert.equal(agregat.status, liste.status);
    assert.equal(agregat.corps?.code, liste.corps?.code);
  });
});
