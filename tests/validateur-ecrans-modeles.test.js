// Validateur des modèles d'écran calendrier et assistant (src/validateur-ecrans-modeles.js) : chaque cas
// part d'une application de référence chargée en mémoire (planning des salles, calendrier des absences,
// assistant de demande d'achat), y introduit une seule incohérence et vérifie qu'elle produit exactement
// l'anomalie attendue (docs/validateur.md).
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
const conges = await chargerProjet(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
const achats = await chargerProjet(join(racine, 'examples/suivi-achats'), { catalogue: CATALOGUE });

const PLANNING = 'modules/reservations/features/valider-reservation/screens/planning-salles.json';
const ABSENCES = 'modules/conges/features/tableau-de-bord/screens/calendrier-absences.json';
const ASSISTANT = 'modules/achats/features/demander-achat/screens/demande-assistant.json';
const DETAIL_ACHAT = 'modules/achats/features/demander-achat/screens/demande-detail.json';
const TABLEAU_CONGES = 'modules/conges/features/tableau-de-bord/screens/tableau-absences.json';

const ecranDe = (p, module, feature, id) => p.modules.get(module).features.get(feature).screens.get(id).document;
const planning = (p) => ecranDe(p, 'reservations', 'valider-reservation', 'planning-salles');
const calPlanning = (p) => planning(p).content[1].calendar;
const absences = (p) => ecranDe(p, 'conges', 'tableau-de-bord', 'calendrier-absences');
const calAbsences = (p) => absences(p).content[1].calendar;
const assistant = (p) => ecranDe(p, 'achats', 'demander-achat', 'demande-assistant');
const wizard = (p) => assistant(p).content[2].wizard;
const etape = (p, i) => wizard(p).content[i].step;
const CAL = '/content/1/calendar';
const WIZ = '/content/2/wizard';

function verifier(reference, mutation) {
  const projet = structuredClone(reference);
  mutation(projet);
  return verifierProjet(projet);
}

function attendre({ anomalies }, { code, fichier, chemin, gravite = 'erreur' }) {
  assert.equal(anomalies.length, 1, `une seule anomalie attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  const [a] = anomalies;
  assert.deepEqual({ code: a.code, fichier: a.fichier, chemin: a.chemin, gravite: a.gravite }, { code, fichier, chemin, gravite }, formaterAnomalies(anomalies));
}

function deroulerCas(reference, cas) {
  for (const [nom, mutation, code, fichier, chemin, gravite = 'erreur'] of cas) {
    test(gravite === 'erreur' ? nom : `${nom} : ${gravite}`, () => attendre(verifier(reference, mutation), { code, fichier, chemin, gravite }));
  }
}

test('les trois applications de référence : aucune anomalie', () => {
  for (const p of [salles, conges, achats]) assert.deepEqual(verifierProjet(p).anomalies, []);
});

describe('calendrier (gestion-salles)', () => {
  deroulerCas(salles, [
    ['from sur un texte', (p) => { calPlanning(p).from = 'objet'; }, 'periode-invalide', PLANNING, `${CAL}/from`],
    ['from à travers une relation', (p) => { calPlanning(p).from = 'salle.nom'; }, 'periode-invalide', PLANNING, `${CAL}/from`],
    ['from inconnu', (p) => { calPlanning(p).from = 'commence'; }, 'reference-inconnue', PLANNING, `${CAL}/from`],
    ['from date-heure et to date', (p) => {
      p.modules.get('reservations').domain.entities.Reservation.attributes.jour = { type: 'date' };
      calPlanning(p).to = 'jour';
    }, 'periode-invalide', PLANNING, `${CAL}/to`],
    ['to identique à from', (p) => { calPlanning(p).to = 'debut'; }, 'periode-invalide', PLANNING, `${CAL}/to`],
    ['couleur sur une relation', (p) => { calPlanning(p).color = 'salle'; }, 'couleur-invalide', PLANNING, `${CAL}/color`],
    ['ligne sur une date-heure', (p) => { calPlanning(p).lane = 'debut'; }, 'couloir-invalide', PLANNING, `${CAL}/lane`],
    ['ligne sur un texte long', (p) => {
      p.modules.get('reservations').domain.entities.Reservation.attributes.commentaire.multiline = true;
      calPlanning(p).lane = 'commentaire';
    }, 'couloir-invalide', PLANNING, `${CAL}/lane`],
    ['ligne inconnue au-delà d\'une relation', (p) => { calPlanning(p).lane = 'salle.etage'; }, 'reference-inconnue', PLANNING, `${CAL}/lane`],
    ['vue inconnue', (p) => { calPlanning(p).view = 'day'; }, 'vue-invalide', PLANNING, `${CAL}/view`],
    ['tri sur un calendrier', (p) => { calPlanning(p).sort = ['debut']; }, 'calendrier-composant', PLANNING, `${CAL}/sort`],
    ['recherche sur un calendrier', (p) => { calPlanning(p).search = ['objet']; }, 'calendrier-composant', PLANNING, `${CAL}/search`],
    ['quatre valeurs dans le texte d\'un élément', (p) => { calPlanning(p).bind = ['objet', 'salle', 'statut', 'participants']; }, 'calendrier-composant', PLANNING, `${CAL}/bind`],
    ['from sur un tableau', (p) => { ecranDe(p, 'reservations', 'valider-reservation', 'reservation-validation').content[1].columns.content[0].table.from = 'debut'; },
      'calendrier-composant', 'modules/reservations/features/valider-reservation/screens/reservation-validation.json', '/content/1/columns/content/0/table/from'],
    ['deux calendriers dans l\'écran', (p) => { planning(p).content.push({ calendar: { from: 'debut' } }); }, 'calendrier-absent', PLANNING, '/content/2/calendar'],
    ['écran calendar sans calendrier', (p) => {
      planning(p).content[1] = { table: { bind: ['objet'], filter: 'reservationsPlanifiees' } };
      // Les scénarios qui lisent ce calendrier sont retirés : ils produiraient leurs propres anomalies (composant-introuvable).
      const sc = p.modules.get('reservations').features.get('valider-reservation').scenarios.document;
      sc.scenarios = sc.scenarios.filter((s) => !s.steps.some((e) => e.calendar));
    }, 'calendrier-absent', PLANNING, '/content'],
    ['attribut de maquette ignoré', (p) => { calPlanning(p).today = '2027-01-04'; }, 'valeur-ignoree', PLANNING, `${CAL}/today`, 'avertissement'],
    ['début illisible par le directeur', (p) => {
      p.modules.get('reservations').roles.roles.directeur.entities.Reservation = { access: 'read', attributes: { debut: 'none' } };
    }, 'calendrier-illisible', PLANNING, `${CAL}/from`, 'avertissement'],
  ]);
});

describe('calendrier (conges)', () => {
  deroulerCas(conges, [
    ['calendrier dans un tableau de bord sans entité', (p) => {
      const ecran = ecranDe(p, 'conges', 'tableau-de-bord', 'tableau-absences');
      ecran.content.push({ calendar: { from: 'dateDebut' } });
    }, 'calendrier-sans-entite', TABLEAU_CONGES, `/content/${ecranDe(conges, 'conges', 'tableau-de-bord', 'tableau-absences').content.length}/calendar`],
    ['ligne illisible par tous les rôles d\'un chef de service', (p) => {
      p.modules.get('conges').domain.entities.DemandeConge.attributes.service = { type: 'text' };
      calAbsences(p).lane = 'service';
      const roles = p.modules.get('conges').roles.roles;
      roles.demandeur.entities.DemandeConge.attributes = { ...roles.demandeur.entities.DemandeConge.attributes, service: 'none' };
      roles.responsable.entities.DemandeConge.attributes = { service: 'none' };
    }, 'calendrier-illisible', ABSENCES, `${CAL}/lane`, 'avertissement'],
    ['couleur à travers une relation vers un texte', (p) => { calAbsences(p).color = 'agent.nomComplet'; }, 'couleur-invalide', ABSENCES, `${CAL}/color`],
    ['calendrier dans un formulaire', (p) => {
      ecranDe(p, 'conges', 'valider-demandes', 'demande-fiche').content.push({ calendar: { from: 'dateDebut' } });
    }, 'calendrier-composant', 'modules/conges/features/valider-demandes/screens/demande-fiche.json', `/content/${ecranDe(conges, 'conges', 'valider-demandes', 'demande-fiche').content.length}/calendar`],
  ]);
});

describe('assistant (suivi-achats)', () => {
  deroulerCas(achats, [
    ['étape dans des onglets', (p) => {
      ecranDe(p, 'achats', 'demander-achat', 'demande-detail').content.push({ tabs: { content: [{ step: { label: 'Égarée', content: 'texte' } }] } });
    }, 'assistant-structure', DETAIL_ACHAT, `/content/${ecranDe(achats, 'achats', 'demander-achat', 'demande-detail').content.length}/tabs/content/0/step`],
    ['onze étapes', (p) => { for (let i = 0; i < 7; i++) wizard(p).content.push(structuredClone(wizard(p).content[3])); }, 'assistant-structure', ASSISTANT, WIZ],
    ['étape sans nom', (p) => { delete etape(p, 3).label; }, 'assistant-structure', ASSISTANT, `${WIZ}/content/3/step`],
    ['étape vide', (p) => { etape(p, 2).content = []; }, 'assistant-structure', ASSISTANT, `${WIZ}/content/2/step`],
    ['autre chose qu\'une étape dans l\'assistant', (p) => { wizard(p).content.push({ note: { content: 'égarée' } }); }, 'assistant-structure', ASSISTANT, `${WIZ}/content/4/note`],
    ['deux assistants', (p) => { assistant(p).content.push({ wizard: { label: 'Autre', content: [] } }); }, 'assistant-structure', ASSISTANT, '/content/3/wizard'],
    ['assistant dans un formulaire', (p) => {
      ecranDe(p, 'achats', 'demander-achat', 'demande-detail').content.push({ wizard: { content: [] } });
    }, 'assistant-structure', DETAIL_ACHAT, `/content/${ecranDe(achats, 'achats', 'demander-achat', 'demande-detail').content.length}/wizard`],
    ['rôles sur une étape', (p) => { etape(p, 2).roles = ['demandeur']; }, 'assistant-etape-roles', ASSISTANT, `${WIZ}/content/2/step/roles`],
    ['champ lié hors des étapes', (p) => { assistant(p).content.splice(2, 0, { field: { bind: 'objet' } }); }, 'champ-hors-etape', ASSISTANT, '/content/2/field'],
    ['bouton save hors du slot actions', (p) => { etape(p, 3).content.push({ button: { content: 'Enregistrer', operation: 'save' } }); }, 'assistant-action-mal-placee', ASSISTANT, `${WIZ}/content/3/step/content/3/button`],
    ['suppression dans les actions', (p) => { wizard(p).slots.actions.push({ button: { content: 'Supprimer', operation: 'delete' } }); }, 'assistant-action-mal-placee', ASSISTANT, `${WIZ}/slots/actions/3/button/operation`],
    ['actions sans bouton de fin', (p) => { wizard(p).slots.actions.splice(1, 2); }, 'assistant-sans-fin', ASSISTANT, WIZ],
    ['catégorie saisie dans aucune étape', (p) => { etape(p, 0).content.splice(1, 1); etape(p, 3).content[0].columns.content.splice(1, 1); }, 'assistant-membre-absent', ASSISTANT, WIZ, 'avertissement'],
    ['transition viser dans les actions', (p) => { wizard(p).slots.actions[2].button.transition = 'viser'; }, 'assistant-transition-initiale', ASSISTANT, `${WIZ}/slots/actions/2/button/transition`, 'avertissement'],
    ['transition qui ne part pas de l\'état initial', (p) => { wizard(p).slots.actions[2].button.transition = 'annuler'; }, 'assistant-transition-initiale', ASSISTANT, `${WIZ}/slots/actions/2/button/transition`, 'avertissement'],
    ['étape courante de maquette ignorée', (p) => { wizard(p).current = 2; }, 'valeur-ignoree', ASSISTANT, `${WIZ}/current`, 'avertissement'],
    ['condition d\'étape inconnue', (p) => { etape(p, 3).when = 'devisDemande'; }, 'regle-inconnue', ASSISTANT, `${WIZ}/content/3/step/when`],
  ]);
});
