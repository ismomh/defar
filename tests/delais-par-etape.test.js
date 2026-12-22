// Délais par étape (docs/conception-rapports.md, décision R6 ; docs/execution.md, « Délais par étape ») : validateur,
// capacité stepDurations/1, calcul du moteur de référence sur suivi-achats, famille de contrôles « delais » et ses mutants.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { resoudreProjet } from '../src/resolution.js';
import { composantParId } from '../src/agregats.js';
import { dureeEnClair } from '../src/delais.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { decrireHistorique, LIGNE_CONSERVATION, LIGNE_DES_DELAIS } from '../src/fabrication/bon-historique.js';
import { jouerControles } from '../src/fabrication/controles.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const projet = await chargerProjet(join(racine, 'examples/suivi-achats'), { catalogue: join(racine, 'examples/catalogue') });
const { modele, essai } = resoudreProjet(structuredClone(projet));
const { implementations } = await chargerImplementations(projet, modele);

const DEMANDE = '/api/data/achats/DemandeAchat';
const PILOTAGE = 'modules/achats/features/traiter-commandes/screens/pilotage-achats.json';
const COMPOSANT = 'delais-d-approbation';

function demarrer(m = modele) {
  const moteur = creerMoteur(m, { implementations, essai });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appel = (persona, methode, chemin, { corps = null, requete = {} } = {}) => api.traiter({ methode, chemin, corps, requete, identifiant: persona });
  return { moteur, api, appel };
}

/** Une demande visée par le chef au bout de 5 h 30, puis refusée par la contrôleuse un jour plus tard. */
function jouerUneDemande({ moteur, appel }) {
  const cle = (ref, code) => moteur.parCle(ref, code).id;
  const ok = (r) => { assert.ok(r.status < 300, JSON.stringify(r.corps)); return r.corps; };
  const { id } = ok(appel('awa', 'POST', DEMANDE, { corps: {
    objet: 'Imprimante', categorie: cle('achats:CategorieAchat', 'INFO'), dateBesoin: '2027-03-01',
    lignes: [{ designation: 'Imprimante laser', quantite: 1, unite: cle('achats:UniteMesure', 'U'), prixUnitaire: 750000 }],
  } }));
  const agir = (persona, transition, values = {}) => ok(appel(persona, 'POST', `${DEMANDE}/${id}/transitions/${transition}`, { corps: { values } }));
  const attendre = (avancer) => ok(appel(undefined, 'POST', '/api/essai/horloge', { corps: { avancer } }));
  agir('awa', 'soumettre');
  attendre('PT5H30M');
  agir('moussa', 'viser');
  attendre('P1D');
  agir('mariama', 'viser');
  return id;
}

describe('validateur', () => {
  const verifier = (mutation) => { const p = structuredClone(projet); mutation(p); return verifierProjet(p).anomalies; };
  const ecran = (p) => p.modules.get('achats').features.get('traiter-commandes').screens.get('pilotage-achats').document;
  const tableau = (p) => composantParId(ecran(p).content, COMPOSANT).corps ?? composantParId(ecran(p).content, COMPOSANT);
  const codes = (anomalies) => anomalies.map((a) => [a.code, a.fichier]);

  test('l\'exemple est valide', () => assert.deepEqual(verifier(() => {}), []));
  test('entité sans circuit : source-sans-circuit', () => {
    const anomalies = verifier((p) => { Object.assign(tableau(p), { entity: 'Fournisseur', filters: ['decidedAt'] }); });
    assert.deepEqual(codes(anomalies).filter(([, f]) => f === PILOTAGE), [['source-sans-circuit', PILOTAGE]], formaterAnomalies(anomalies));
  });
  test('membre de l\'objet qui porte le nom d\'un membre d\'une étape : source-ambigue', () => {
    const anomalies = verifier((p) => { p.modules.get('achats').domain.entities.DemandeAchat.attributes.round = { type: 'integer' }; });
    assert.deepEqual([...new Set(anomalies.map((a) => a.code))], ['source-ambigue'], formaterAnomalies(anomalies));
  });
  test('sans source, un membre d\'une étape est inconnu ; un délai ne se regroupe pas', () => {
    assert.ok(verifier((p) => { delete tableau(p).source; }).every((a) => ['reference-inconnue', 'composant-introuvable'].includes(a.code)));
    assert.ok(verifier((p) => { tableau(p).group = ['circuit', 'duration']; }).some((a) => a.code === 'regroupement-invalide'));
  });
});

describe('capacité stepDurations/1', () => {
  test('requise par le seul usage de la source, et sans elle le moteur refuse de démarrer', () => {
    assert.ok(modele.capabilities.includes('stepDurations/1'));
    const sans = structuredClone(modele);
    sans.capabilities = sans.capabilities.filter((c) => c !== 'stepDurations/1');
    assert.throws(() => creerMoteur(sans, { essai }), /stepDurations\/1.*achats:pilotage-achats/);
  });
});

test('le bon dit les limites des délais, dans le seul projet qui en mesure', () => {
  assert.deepEqual(decrireHistorique({ modele }).section.lignes, [LIGNE_CONSERVATION, LIGNE_DES_DELAIS]);
  assert.deepEqual(decrireHistorique({ modele: { ...modele, capabilities: [] } }).section.lignes, [LIGNE_CONSERVATION]);
});

describe('calcul de référence', () => {
  const delais = ({ appel }, persona, requete = {}) => appel(persona, 'GET', `${DEMANDE}/aggregate`, { requete: { source: 'steps', group: 'step', measure: 'count,avg:duration', ...requete } });

  test('étapes décidées seulement, durée en heures à deux décimales', () => {
    const essaiEnCours = demarrer();
    jouerUneDemande(essaiEnCours);
    const { corps } = delais(essaiEnCours, 'ibrahima');
    assert.deepEqual(corps.rows, [{ step: 'Chef de service', count: 1, 'avg:duration': 5.5 }, { step: 'Contrôle budgétaire', count: 1, 'avg:duration': 29.5 }]);
    const moyenne = corps.columns.find((c) => c.key === 'avg:duration');
    assert.deepEqual([moyenne.type, moyenne.scale, moyenne.unit], ['decimal', 2, 'hours']);
  });

  test('le filtre lit les membres de l\'étape, ceux de la demande et ses attributs calculés', () => {
    const essaiEnCours = demarrer();
    jouerUneDemande(essaiEnCours);
    const filtrer = (f) => delais(essaiEnCours, 'ibrahima', { measure: 'count', filter: JSON.stringify(f) }).corps.rows.map((r) => r.step);
    assert.deepEqual(filtrer({ and: [{ '>=': [{ var: 'duration' }, 24] }, { '==': [{ var: 'categorie.code' }, 'INFO'] }] }), ['Contrôle budgétaire']);
    assert.deepEqual(filtrer({ '>': [{ var: 'total' }, 700000] }), ['Chef de service', 'Contrôle budgétaire']);
    assert.deepEqual(filtrer({ '==': [{ var: 'categorie.code' }, 'FOUR'] }), []);
  });

  test('ouverture inconnue : l\'étape est comptée, son délai ne l\'est pas', () => {
    const essaiEnCours = demarrer();
    const id = jouerUneDemande(essaiEnCours);
    for (const n of essaiEnCours.moteur.magasin.tous('_history')) if (n.record === id && n.stepLabel === 'Chef de service') n.openedAt = null;
    assert.deepEqual(delais(essaiEnCours, 'ibrahima').corps.rows[0], { step: 'Chef de service', count: 1, 'avg:duration': null });
  });

  test('un enregistrement hors de la vue ne donne aucun délai ; la personne qui décide n\'est pas un membre', () => {
    const essaiEnCours = demarrer();
    const id = jouerUneDemande(essaiEnCours);
    for (const persona of Object.keys(essai.personas)) {
      const vue = essaiEnCours.appel(persona, 'GET', `${DEMANDE}/${id}`).status === 200;
      const r = delais(essaiEnCours, persona);
      assert.equal(r.corps.rows?.length ?? 0, vue ? 2 : 0, persona);
    }
    assert.equal(delais(essaiEnCours, 'ibrahima', { group: 'by' }).status, 400);
    assert.equal(delais(essaiEnCours, 'ibrahima', { filter: JSON.stringify({ '==': [{ var: 'by' }, 'moussa'] }) }).status, 400);
  });

  test('durée en clair', () => {
    assert.deepEqual([0, 0.75, 1, 5.5, 23.99, 24, 34.87, 76.2].map(dureeEnClair), ['0 min', '45 min', '1 h', '5 h 30', '23 h 59', '1 j', '1 j 11 h', '3 j 4 h']);
  });
});

describe('famille de contrôles « delais »', () => {
  /** Joue la famille ; muter(demande, réponse) remplace la réponse d'un agrégat de délais. */
  async function controler(muter = (_d, r) => r, m = modele) {
    const { api } = demarrer(m);
    const traiter = async (demande) => {
      const reponse = await api.traiter(demande);
      return demande.requete?.source === 'steps' && reponse.status === 200 ? muter(demande, structuredClone(reponse)) : reponse;
    };
    return jouerControles({ modele: m, essai, transport: transportLocal({ traiter }), familles: ['delais'] });
  }
  const echecs = (bilan) => bilan.controles.filter((c) => !c.ok);
  const surLesRangees = (f) => (_d, r) => { r.corps.rows = r.corps.rows.map(f); return r; };

  test('la référence passe, sur des accords et des refus', async () => {
    let decisions = 0;
    const bilan = await controler((_d, r) => { decisions = Math.max(decisions, r.corps.rows.reduce((n, l) => n + l.count, 0)); return r; });
    assert.deepEqual(echecs(bilan), []);
    assert.equal(bilan.total, Object.keys(essai.personas).length);
    assert.ok(decisions >= 3, `${decisions} décisions jouées`);
  });
  test('mutants : étape passée comptée, délai en jours, délais de tous servis à chacun', async () => {
    assert.ok(echecs(await controler(surLesRangees((l) => ({ ...l, count: l.count + 1 })))).length > 0);
    assert.ok(echecs(await controler(surLesRangees((l) => ({ ...l, 'avg:duration': l['avg:duration'] / 24 })))).length > 0);
    // Le mutant sert à chacun la réponse la plus large déjà vue.
    let large = null;
    const passe = (_d, r) => { if (!large || r.corps.rows.length > large.length) large = r.corps.rows; return r; };
    await controler(passe);
    const bilan = await controler((d, r) => (d.identifiant === 'awa' ? { ...r, corps: { ...r.corps, rows: [...large, { circuit: 'Autre', step: 'Hors de vue', count: 1, 'avg:duration': 1, 'max:duration': 1 }] } } : r));
    assert.deepEqual(echecs(bilan).map((c) => c.description.split(' ')[0]), ['awa']);
  });
  test('sans la capacité, rien n\'est joué', async () => {
    const p = structuredClone(projet);
    const { document } = p.modules.get('achats').features.get('traiter-commandes').screens.get('pilotage-achats');
    const retirer = (n) => (Array.isArray(n) ? n.filter((x) => x?.table?.source === undefined).map(retirer) : n && typeof n === 'object' ? Object.fromEntries(Object.entries(n).map(([k, v]) => [k, retirer(v)])) : n);
    document.content = retirer(document.content);
    const sans = resoudreProjet(p).modele;
    assert.ok(!sans.capabilities.includes('stepDurations/1'));
    assert.equal((await controler(undefined, sans)).total, 0);
  });
});
