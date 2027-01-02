// Modèles de test du socle pour les actions métier en phrases (docs/conception-actions-metier.md, étape 2), résolus dans
// socle/src/test/resources/defar/ depuis les mêmes copies que tests/execution-actions.test.js (tests/projets/actions.js) :
//  - actions-achats : suivi-achats dont le budget est engagé par une action, en même temps que l'approbation, et refusé
//    quand le disponible de la ligne ne suffit pas (ActionsSimultaneesTest) ;
//  - actions-salles : gestion-salles dont la soumission d'une réservation lance l'action « essai », et cas.json : pour
//    chaque suite d'étapes, les requêtes jouées et la réponse du moteur de référence, que le socle doit rendre à
//    l'identique (ActionsALEssaiTest). « @<objet>/<clé> » désigne une fiche, dont l'identifiant diffère d'un moteur à l'autre.
// Appelé par outils/modeles-de-test.sh.
//
//   node cibles/spring-react/outils/modeles-actions.mjs <dossier des ressources de test>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { demarrer } from '../../../src/execution/demarrage.js';
import { validerProjet } from '../../../src/validateur.js';
import { formaterAnomalies } from '../../../src/anomalies.js';
import { CATALOGUE, ENGAGER, achatsAvecAction, copie } from '../../../tests/projets/actions.js';

const sortie = process.argv[2];
if (!sortie) {
  console.error('Usage : node cibles/spring-react/outils/modeles-actions.mjs <dossier des ressources de test>');
  process.exit(2);
}
const ecrire = (dossier, nom, v) => {
  mkdirSync(join(sortie, dossier), { recursive: true });
  writeFileSync(join(sortie, dossier, nom), `${JSON.stringify(v, null, 2)}\n`);
};
const self = (nom) => ({ self: nom });
const v = (nom) => ({ var: nom });

/** Projet vérifié puis démarré dans le moteur de référence ; la copie est effacée. */
async function ouvrir(p) {
  try {
    const { valide, anomalies } = await validerProjet(p.dossier, { catalogue: CATALOGUE });
    if (!valide) {
      console.error(formaterAnomalies(anomalies));
      process.exit(1);
    }
    return await demarrer(p.dossier, { catalogue: CATALOGUE });
  } finally {
    p.effacer();
  }
}

const [deja, trouver, engager] = ENGAGER.steps;
const achats = await ouvrir(achatsAvecAction({ action: { ...ENGAGER, steps: [
  deja, trouver,
  { check: { if: { '<': [{ found: 'ligne.disponible' }, self('total')] }, then: { refuse: 'Le budget disponible ne suffit pas' } } },
  engager,
] } }));
ecrire('actions-achats', 'modele.json', achats.modele);
ecrire('actions-achats', 'essai.json', achats.essai);

const SALLES = 'modules/reservations/features/reserver-salle';
const SCHEMA = 'https://fabrique.local/schemas/actions/v1.json';
const RESERVATION = '/api/data/reservations/Reservation';
const ACTE = ['kind', 'transition', 'to', 'by.label', 'source', 'action', 'actionLabel', 'roles'];

/** La soumission d'une réservation de Moussa, puis ce qu'elle a laissé. */
const SOUMISSION = [
  { methode: 'POST', chemin: RESERVATION, persona: 'moussa', garder: 'r', voir: ['statut'], corps: { objet: 'Réunion fictive', salle: '@reservations:Salle/Baobab', debut: '2027-01-14T09:00', fin: '2027-01-14T10:00', participants: 5 } },
  { methode: 'POST', chemin: `${RESERVATION}/{r}/transitions/soumettre`, persona: 'moussa', corps: {}, voir: ['statut', 'code', 'title', 'detail'] },
  { methode: 'GET', chemin: `${RESERVATION}/{r}`, persona: 'moussa', voir: ['statut', 'objet', 'commentaire', 'participants', '_version'] },
  { methode: 'GET', chemin: `${RESERVATION}/{r}/_history`, persona: 'moussa', requete: { kind: 'created,transition' }, voir: ACTE },
  { methode: 'GET', chemin: '/api/data/reservations/Salle', persona: 'fatou', requete: { sort: 'nom', size: '100' }, voir: ['nom', 'localisation', 'capacite', '_version'] },
  { methode: 'GET', chemin: RESERVATION, persona: 'fatou', requete: { sort: 'objet', size: '100' }, voir: ['objet', 'statut', 'participants'] },
  { methode: 'GET', chemin: '/api/essai/echecs', persona: null, voir: ['message'] },
];
/** L'historique d'une autre fiche, retrouvée par son objet : l'acte y est au nom de la personne, avec l'action. */
const trace = (objet) => [
  { methode: 'GET', chemin: RESERVATION, persona: 'fatou', requete: { size: '100' }, choisir: objet, garder: 'r', voir: ['page'] },
  { methode: 'GET', chemin: `${RESERVATION}/{r}/_history`, persona: 'fatou', requete: { kind: 'created,transition' }, voir: ACTE },
];
const reservation = (objet, jour) => ({ create: { entity: 'Reservation', set: { objet, salle: self('salle'), debut: `2027-01-${jour}T09:00`, fin: `2027-01-${jour}T10:00`, demandeur: self('demandeur') } } });
const salleDe = (champ) => ({ '==': [v('id'), self(champ)] });

const CAS = [
  ['ce qui précède un refus est défait', [
    { update: { entity: 'Salle', where: { '>=': [v('capacite'), 1] }, set: { localisation: 'jamais' } } },
    { update: { on: 'self', set: { commentaire: 'écrit puis défait' } } },
    { check: { if: { '>': [self('participants'), 1] }, then: { refuse: 'Trop de monde' } } },
  ]],
  ['un contrôle de l\'objet créé refuse tout sans citer de valeur', [{ create: { entity: 'Salle', set: { nom: self('salle.nom'), type: self('salle.type'), capacite: 3 } } }]],
  ['stop garde ce qui précède', [
    { update: { on: 'self', set: { commentaire: 'gardé' } } },
    { check: { if: { '==': [self('participants'), 5] }, then: 'stop' } },
    { update: { on: 'self', set: { commentaire: 'jamais' } } },
  ]],
  ['la fiche de départ change en une seule transition', [
    { update: { on: 'self', set: { participants: { '+': [v('participants'), 1] } } } },
    { update: { on: 'self', set: { commentaire: { cat: ['participants : ', self('participants')] } } } },
  ]],
  ['var lit la fiche modifiée, self la fiche de départ', [{ update: { entity: 'Salle', where: salleDe('salle'), set: { capacite: { '+': [v('capacite'), self('participants')] } } } }]],
  ['une fiche trouvée, lue puis modifiée', [
    { find: { entity: 'Salle', as: 'salle', where: salleDe('salle'), orElse: 'stop' } },
    { update: { on: 'salle', set: { localisation: { cat: [{ found: 'salle.nom' }, ', ', { found: 'salle.type.libelle' }] } } } },
    { update: { on: 'self', set: { commentaire: { found: 'salle.localisation' } } } },
  ]],
  ['plusieurs fiches trouvées : refus', [
    { find: { entity: 'Salle', as: 'salle', where: { '>=': [v('capacite'), 1] }, orElse: 'stop' } },
    { update: { on: 'salle', set: { localisation: 'jamais' } } },
  ]],
  ['aucune fiche trouvée : arrêt', [
    { find: { entity: 'Salle', as: 'salle', where: { '==': [v('nom'), self('objet')] }, orElse: 'stop' } },
    { update: { on: 'salle', set: { localisation: 'jamais' } } },
  ]],
  ['aucune fiche trouvée : refus écrit par l\'analyste', [
    { find: { entity: 'Salle', as: 'salle', where: { '==': [v('nom'), self('objet')] }, orElse: { refuse: 'Aucune salle de ce nom' } } },
    { update: { on: 'salle', set: { localisation: 'jamais' } } },
  ]],
  ['une valeur vide ne correspond à rien', [{ update: { entity: 'Salle', where: { '==': [v('localisation'), self('commentaire')] }, set: { localisation: 'jamais' } } }]],
  ['une valeur vide ne correspond à rien, sous une négation', [{ update: { entity: 'Salle', where: { '!': [{ '==': [v('localisation'), self('commentaire')] }] }, set: { localisation: 'jamais' } } }]],
  ['créer deux fiches puis en supprimer une', [
    reservation('Suite fictive un', 21),
    reservation('Suite fictive deux', 22),
    { delete: { entity: 'Reservation', where: { '==': [v('objet'), 'Suite fictive deux'] } } },
  ], trace('Suite fictive un')],
  ['faire avancer d\'autres fiches', [{ advance: { entity: 'Reservation', where: { and: [{ '==': [v('objet'), 'Point projet SI'] }, { '==': [v('statut'), 'SOUMISE'] }] }, transition: 'annuler' } }], trace('Point projet SI')],
  ['une fiche visée n\'est pas dans l\'état attendu', [reservation('Suite fictive', 21), { advance: { entity: 'Reservation', where: { '==': [v('objet'), 'Suite fictive'] }, transition: 'annuler' } }]],
  ['la fiche en cours ne peut ni avancer ni disparaître', [{ delete: { entity: 'Reservation', where: { '==': [v('objet'), self('objet')] } } }]],
  ['une action qui se relance sans fin', [{ check: { if: { '==': [self('participants'), 0] }, then: 'stop' } }, reservation('Suite fictive', 21), { advance: { entity: 'Reservation', where: { and: [{ '==': [v('objet'), 'Suite fictive'] }, { '==': [v('statut'), 'BROUILLON'] }] }, transition: 'soumettre' } }]],
  ['existe : la condition lit la base', [
    { check: { exists: 'Salle', where: { and: [salleDe('salle'), { '>': [v('capacite'), 0] }] }, then: { refuse: 'La salle existe' } } },
  ]],
];

const valeur = (objet, chemin) => chemin.split('.').reduce((o, c) => (o === null || o === undefined ? o : o[c]), objet);
const reduire = (corps, voir) => {
  const une = (x) => Object.fromEntries(voir.map((c) => [c, valeur(x, c) ?? null]));
  return Array.isArray(corps?.items) ? corps.items.map(une) : une(corps);
};

const cas = [];
for (const [nom, steps, suite = []] of CAS) {
  const p = copie('gestion-salles');
  p.ecrire(`${SALLES}/actions.json`, { $schema: SCHEMA, actions: { essai: { label: 'Essai fictif', entity: 'Reservation', steps } } });
  p.changer(`${SALLES}/workflow.json`, (w) => { w.transitions[0].onComplete = [{ run: 'essai' }]; });
  const { modele, essai, api } = await ouvrir(p);
  if (!cas.length) {
    ecrire('actions-salles', 'modele.json', modele);
    ecrire('actions-salles', 'essai.json', essai);
  }
  const identifiants = {};
  const resoudre = (texte) => {
    const m = /^@([^/]+)\/(.+)$/.exec(texte);
    return m ? api.traiter({ methode: 'POST', chemin: '/api/essai/resoudre', corps: { entity: m[1], key: m[2] } }).corps.id : texte;
  };
  const requetes = [...SOUMISSION, ...suite].map((r) => {
    const corps = r.corps && Object.fromEntries(Object.entries(r.corps).map(([k, x]) => [k, typeof x === 'string' ? resoudre(x) : x]));
    const reponse = api.traiter({ methode: r.methode, chemin: r.chemin.replace('{r}', identifiants.r), requete: r.requete ?? {}, identifiant: r.persona, corps });
    if (r.garder) identifiants[r.garder] = (r.choisir ? reponse.corps.items.find((x) => x.objet === r.choisir) : reponse.corps).id;
    return { ...r, attendu: { statut: reponse.status, corps: reduire(reponse.corps, r.voir) } };
  });
  cas.push({ nom, actions: modele.actions, requetes });
}
ecrire('actions-salles', 'cas.json', cas);
console.log(`Modèles des actions écrits dans ${sortie}`);
