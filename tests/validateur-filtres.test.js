// Filtres du modèle hors du sous-ensemble traduisible en requête (src/validateur-filtres.js ;
// docs/conception-exclusion-approbateurs.md, partie B) : une incohérence par mutation, l'anomalie attendue, et les
// filtres qui restent admis.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const primitives = await chargerProjet(join(racine, 'examples/epreuve-primitives'), { catalogue: CATALOGUE });
const ROLES = 'modules/reservations/roles.json';
const REGLES = 'modules/reservations/features/reserver-salle/rules.json';
const FILTRE = '/roles/directeur/entities/Reservation/filter';
const res = (p) => p.modules.get('reservations');
const regles = (p) => res(p).features.get('reserver-salle').rules.document.rules;
const filtrerLeDirecteur = (p, filter) => { res(p).roles.roles.directeur.entities.Reservation = { access: 'read', filter }; };
const filtre = (p, suite) => { regles(p).mesReservations = { label: 'Mes réservations', usage: 'filter', entity: 'Reservation', ...suite }; };
/** Un comité : la réservation porte la liste de ses membres. */
const avecMembres = (p) => { res(p).domain.entities.Reservation.relations.membres = { kind: 'manyToMany', target: 'rh-socle:Agent' }; };
const calculer = (p) => { res(p).domain.entities.Reservation.attributes.double = { type: 'integer', computed: { description: 'Le double', expr: { '*': [{ var: 'participants' }, 2] } } }; };

function erreurs(mutation, base = salles) {
  const p = structuredClone(base);
  mutation(p);
  const { anomalies } = verifierProjet(p);
  return { liste: anomalies.filter((a) => a.gravite === 'erreur').map(({ code, fichier, chemin }) => [code, fichier, chemin]), texte: formaterAnomalies(anomalies) };
}

describe('filtres refusés', () => {
  const ILLISIBLE = 'filtre-non-traduisible';
  const cas = [
    ['rôle : currentUser sur une liste de personnes', (p) => { avecMembres(p); filtrerLeDirecteur(p, { rule: 'currentUser', field: 'membres' }); }, ILLISIBLE, ROLES, `${FILTRE}/field`],
    ['rôle : expression à travers une liste', (p) => { avecMembres(p); filtrerLeDirecteur(p, { rule: 'expr', expr: { '==': [{ var: 'membres.matricule' }, 'A001'] } }); }, ILLISIBLE, ROLES, `${FILTRE}/expr/==/0/var`],
    ['rôle : attribut calculé', (p) => { calculer(p); filtrerLeDirecteur(p, { rule: 'expr', expr: { '>': [{ var: 'double' }, 10] } }); }, ILLISIBLE, ROLES, `${FILTRE}/expr/>/0/var`],
    ['rôle : attribut calculé à travers une règle filter', (p) => { calculer(p); filtre(p, { expr: { '>': [{ var: 'double' }, 10] } }); filtrerLeDirecteur(p, { rule: 'mesReservations' }); }, ILLISIBLE, ROLES, `${FILTRE}/rule`],
    ['rôle : condition qui emploie un opérateur hors du sous-ensemble', (p) => {
      regles(p).capaciteMax.expr = { '<=': [{ '+': [{ var: 'participants' }, 1] }, { var: 'salle.capacite' }] };
      filtrerLeDirecteur(p, { rule: 'capaciteMax' });
    }, ILLISIBLE, ROLES, `${FILTRE}/rule`],
    ['règle : currentUser sur une liste de personnes', (p) => { avecMembres(p); regles(p).mesReservations.with.field = 'membres'; }, ILLISIBLE, REGLES, '/rules/mesReservations/with/field'],
    ['règle : liste de membres lue par une variable', (p) => { avecMembres(p); filtre(p, { expr: { '==': [{ var: 'membres' }, { currentUser: [] }] } }); }, ILLISIBLE, REGLES, '/rules/mesReservations/expr/==/0/var'],
    ['règle : some sur une liste, une seule anomalie', (p) => { avecMembres(p); filtre(p, { expr: { some: [{ var: 'membres' }, { '==': [{ var: 'matricule' }, 'A001'] }] } }); }, ILLISIBLE, REGLES, '/rules/mesReservations/expr'],
    ['règle : opérateur calculé', (p) => { filtre(p, { expr: { '>': [{ '*': [{ var: 'participants' }, 2] }, 10] } }); }, ILLISIBLE, REGLES, '/rules/mesReservations/expr/>/0'],
    ['règle : appel d\'une validation à implémenter', (p) => { filtre(p, { rule: 'pasDeChevauchement' }); }, ILLISIBLE, REGLES, '/rules/mesReservations/rule'],
    ['règle : appel, dans l\'expression, d\'une condition hors du sous-ensemble', (p) => {
      regles(p).capaciteMax.expr = { '<=': [{ '+': [{ var: 'participants' }, 1] }, { var: 'salle.capacite' }] };
      filtre(p, { expr: { and: [{ rule: 'capaciteMax' }, true] } });
    }, ILLISIBLE, REGLES, '/rules/mesReservations/expr/and/0'],
    ['currentUser sur un attribut texte', (p) => { regles(p).mesReservations.with.field = 'objet'; }, 'champ-sans-personne', REGLES, '/rules/mesReservations/with/field'],
    ['currentUser sur une relation vers autre chose qu\'une personne', (p) => { filtrerLeDirecteur(p, { rule: 'currentUser', field: 'salle' }); }, 'champ-sans-personne', ROLES, `${FILTRE}/field`],
  ];
  for (const [nom, mutation, code, fichier, chemin] of cas) {
    test(nom, () => {
      const { liste, texte } = erreurs(mutation);
      assert.deepEqual(liste, [[code, fichier, chemin]], texte);
    });
  }

  test('minuteur forEach : attribut calculé dans sa règle filter', () => {
    const module = [...primitives.modules.values()].find((m) => [...m.features.values()].some((f) => [...f.elements.values()].some((e) => e.document?.forEach)));
    const element = [...module.features.values()].flatMap((f) => [...f.elements.values()]).find((e) => e.document?.forEach);
    const { entity, filter } = element.document.forEach;
    const { liste, texte } = erreurs((p) => {
      const m = p.modules.get(module.nom);
      m.domain.entities[entity].attributes.toujours = { type: 'boolean', computed: { description: 'Vrai', expr: { '==': [1, 1] } } };
      const f = [...m.features.values()].find((x) => x.rules?.document?.rules?.[filter]);
      f.rules.document.rules[filter].expr = { '==': [{ var: 'toujours' }, true] };
    }, primitives);
    assert.deepEqual(liste.map(([code]) => code), ['filtre-non-traduisible'], texte);
  });
});

describe('filtres admis', () => {
  const cas = [
    ['une condition hors du sous-ensemble, employée ailleurs que dans un filtre', (p) => { regles(p).capaciteMax.expr = { '<=': [{ '+': [{ var: 'participants' }, 1] }, { var: 'salle.capacite' }] }; }],
    ['le filtre d\'une liste sur un attribut calculé (évalué en mémoire)', (p) => { calculer(p); filtre(p, { expr: { '>': [{ var: 'double' }, 10] } }); }],
    ['une règle filter à implémenter', (p) => { filtre(p, { toImplement: true, description: 'Selon le calendrier' }); filtrerLeDirecteur(p, { rule: 'mesReservations' }); }],
    ['un paramètre de règle du même nom qu\'une liste', (p) => { avecMembres(p); filtre(p, { params: { membres: {} }, expr: { '>': [{ var: 'participants' }, { var: 'membres' }] } }); }],
    ['un chemin vers un enregistrement', (p) => { filtrerLeDirecteur(p, { rule: 'expr', expr: { '>': [{ var: 'salle.capacite' }, 50] } }); }],
  ];
  for (const [nom, mutation] of cas) {
    test(nom, () => { const { liste, texte } = erreurs(mutation); assert.deepEqual(liste, [], texte); });
  }
});
