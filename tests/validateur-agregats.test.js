// Validateur des agrégats d'écran (src/validateur-agregats.js) et de la clé métier date
// (src/validateur-execution.js) : chaque cas part de l'application conges chargée en mémoire, y introduit
// une seule incohérence et vérifie qu'elle produit exactement l'anomalie attendue (docs/validateur.md).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const conges = await chargerProjet(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });

const ECRAN = 'modules/conges/features/tableau-de-bord/screens/tableau-absences.json';
const DOMAINE = 'modules/conges/domain.json';
const FERIES = 'modules/conges/data/jours-feries.json';
const SCENARIOS = 'modules/conges/features/tableau-de-bord/scenarios.json';
const mod = (p) => p.modules.get('conges');
const ecran = (p) => mod(p).features.get('tableau-de-bord').screens.get('tableau-absences').document;
const dom = (p) => mod(p).domain.entities;
// Composants du tableau de bord (chemins JSON dans l'écran).
const APS = '/content/2/columns/content/0/card/content/0/table'; // absences par service (tableau)
const JPS = '/content/2/columns/content/1/card/content/0/chart'; // jours par service (graphique)
const DETAIL = '/content/3/card/content/0/table'; // détail des absences (tableau lié, non agrégé)
const DPE = '/content/4/columns/content/0/card/content/0/chart'; // demandes par état (graphique)
const JPT = '/content/4/columns/content/1/card/content/0/table'; // jours par type et par année (tableau)
const KPI = '/content/1/columns/content/1/kpi'; // agents absents (indicateur agrégé)
/** Corps du composant à un chemin JSON de l'écran. */
const noeud = (p, chemin) => chemin.split('/').slice(1).reduce((n, k) => n[k], ecran(p));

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

function deroulerCas(cas, reference = conges) {
  for (const [nom, mutation, code, fichier, chemin, gravite = 'erreur'] of cas) {
    test(gravite === 'erreur' ? nom : `${nom} : ${gravite}`, () => attendre(verifier(reference, mutation), { code, fichier, chemin, gravite }));
  }
}

test('conges : aucune anomalie', () => {
  assert.deepEqual(verifierProjet(conges).anomalies, []);
});

describe('agrégats d\'écran', () => {
  deroulerCas([
    ['somme d\'une énumération', (p) => { noeud(p, JPT).measure = 'sum:statut'; }, 'mesure-invalide', ECRAN, `${JPT}/measure`],
    ['granularité sur une énumération', (p) => { noeud(p, DPE).group = 'month:type'; }, 'regroupement-invalide', ECRAN, `${DPE}/group`],
    ['date-heure regroupée sans granularité', (p) => {
      dom(p).DemandeConge.attributes.creeLe = { type: 'datetime' };
      noeud(p, DPE).group = 'creeLe';
    }, 'regroupement-invalide', ECRAN, `${DPE}/group`],
    ['regroupement sur un texte long', (p) => { noeud(p, DPE).group = 'motif'; }, 'regroupement-invalide', ECRAN, `${DPE}/group`],
    ['membre inconnu', (p) => { noeud(p, APS).group = 'service'; }, 'reference-inconnue', ECRAN, `${APS}/group`],
    ['chemin qui traverse un attribut', (p) => { noeud(p, APS).group = 'type.code'; }, 'reference-inconnue', ECRAN, `${APS}/group`],
    ['mesure inconnue dans une liste de mesures', (p) => { noeud(p, APS).measure = ['count', 'countDistinct:agent', 'sum:jours']; }, 'reference-inconnue', ECRAN, `${APS}/measure/2`],
    ['tri sur une colonne absente de l\'agrégat', (p) => { noeud(p, JPT).sort = ['-year:dateDebut', 'statut']; }, 'tri-hors-agregat', ECRAN, `${JPT}/sort/1`],
    ['tri préfixé sur un tableau non agrégé', (p) => { noeud(p, DETAIL).sort = ['count']; }, 'tri-hors-agregat', ECRAN, `${DETAIL}/sort/0`],
    ['deux composants de même id', (p) => { ecran(p).content[0].heading.id = 'entete'; noeud(p, DETAIL).id = 'entete'; }, 'id-composant-en-double', ECRAN, `${DETAIL}/id`],
    ['secteurs à deux regroupements', (p) => { Object.assign(noeud(p, JPS), { kind: 'pie', group: ['agent.structure', 'type'] }); }, 'agregat-composant', ECRAN, `${JPS}/group`],
    ['limit sur un graphique à deux regroupements', (p) => { Object.assign(noeud(p, JPS), { group: ['agent.structure', 'type'], limit: 5 }); }, 'agregat-composant', ECRAN, `${JPS}/limit`],
    ['graphique sans regroupement', (p) => { delete noeud(p, JPS).group; }, 'agregat-composant', ECRAN, `${JPS}/measure`],
    ['indicateur avec un regroupement', (p) => { noeud(p, KPI).group = 'type'; }, 'agregat-composant', ECRAN, `${KPI}/group`],
    ['indicateur à deux mesures', (p) => { noeud(p, KPI).measure = ['count', 'countDistinct:agent']; }, 'agregat-composant', ECRAN, `${KPI}/measure`],
    ['agrégat sur un composant qui n\'en affiche pas', (p) => { ecran(p).content[0].heading.measure = 'count'; }, 'agregat-composant', ECRAN, '/content/0/heading/measure'],
    ['exploration d\'un groupe (screen) sur un tableau agrégé', (p) => { noeud(p, APS).screen = 'demande-fiche'; }, 'agregat-composant', ECRAN, `${APS}/screen`],
    ['graphique agrégé sans entité', (p) => { delete noeud(p, JPS).entity; }, 'agregat-sans-entite', ECRAN, `${JPS}/measure`],
    ['valeur d\'un indicateur agrégé ignorée', (p) => { noeud(p, KPI).value = '12'; }, 'valeur-ignoree', ECRAN, `${KPI}/value`, 'avertissement'],
    ['en-têtes en nombre différent des colonnes', (p) => { noeud(p, APS).columns = ['Service', 'Demandes']; }, 'valeur-ignoree', ECRAN, `${APS}/columns`, 'avertissement'],
    ['attribut regroupé fermé à un rôle qui a accès à l\'écran', (p) => {
      mod(p).roles.roles.responsable.entities.DemandeConge.attributes = { ...mod(p).roles.roles.responsable.entities.DemandeConge.attributes, type: 'none' };
    }, 'agregat-illisible', ECRAN, `${JPT}/measure`, 'avertissement'],
    ['scénario qui cite un composant absent', (p) => {
      mod(p).features.get('tableau-de-bord').scenarios.document.scenarios[3].steps[0].aggregate.component = 'inconnu';
    }, 'composant-introuvable', SCENARIOS, '/scenarios/3/steps/0/aggregate/component'],
    ['scénario qui cite un composant non agrégé', (p) => {
      noeud(p, DETAIL).id = 'detail';
      mod(p).features.get('tableau-de-bord').scenarios.document.scenarios[3].steps[0].aggregate.component = 'detail';
    }, 'composant-introuvable', SCENARIOS, '/scenarios/3/steps/0/aggregate/component'],
  ]);

  test('un chemin traverse les relations vers un seul enregistrement, jusque dans un autre module', () => {
    assert.deepEqual(verifier(conges, (p) => { noeud(p, APS).group = 'agent.structure.parent'; }).anomalies, []);
  });

  deroulerCas([
    ['chemin vers plusieurs enregistrements', (p) => {
      const f = p.modules.get('reservations').features.get('gerer-salles').screens.get('salle-list').document;
      f.content.push({ kpi: { label: 'Demandeurs', entity: 'Salle', measure: 'countDistinct:reservations' } });
    }, 'chemin-vers-plusieurs', 'modules/reservations/features/gerer-salles/screens/salle-list.json', '/content/2/kpi/measure'],
  ], salles);
});

describe('clé métier date', () => {
  test('une date obligatoire et unique est une clé métier ; les jours fériés sont des données de référence', () => {
    assert.equal(conges.modules.get('conges').domain.entities.JourFerie.key, 'date');
    assert.deepEqual(verifierProjet(conges).anomalies, []);
  });
  deroulerCas([
    ['clé métier date-heure refusée', (p) => {
      const r = p.modules.get('reservations').domain.entities.Reservation;
      r.attributes.debut.unique = true;
      r.key = 'debut';
    }, 'cle-invalide', 'modules/reservations/domain.json', '/entities/Reservation/key'],
  ], salles);
  deroulerCas([
    ['date impossible dans un jeu de données', (p) => { mod(p).data.get('jours-feries').document.rows[0].date = '2027-02-30'; },
      'valeur-invalide', FERIES, '/rows/0/date'],
  ]);
  test('le message de cle-invalide dit quoi faire', () => {
    const r = verifier(conges, (p) => { dom(p).JourFerie.attributes.date.unique = false; });
    const a = r.anomalies.find((x) => x.code === 'cle-invalide');
    assert.match(a.message, /obligatoire et unique de type text, integer ou date ; pour désigner autrement .* _ref/);
  });
});
