// Minuteurs du moteur de référence (docs/execution.md, « Minuteurs » ; docs/conception-primitives.md,
// sections 7.3 à 7.5). Deux parties : les vecteurs de conformité tests/vecteurs/minuteurs.json (échéances
// d'une périodicité dans un fuseau, état d'un minuteur), que toute cible doit passer, puis le moteur sur le
// projet de test tests/projets/primitives.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  derniereEcheance, prochaineEcheance, etatInitial, etatApresPassage, etatRecale,
} from '../src/execution/minuteurs.js';

const V = JSON.parse(readFileSync(new URL('./vecteurs/minuteurs.json', import.meta.url), 'utf8'));
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');

describe('vecteurs des minuteurs (tests/vecteurs/minuteurs.json)', () => {
  for (const v of V.echeances) {
    test(v.nom, () => {
      const ms = Date.parse(v.instant);
      assert.equal(iso(derniereEcheance(v.schedule, ms, v.fuseau)), v.derniere, 'dernière échéance');
      assert.equal(iso(prochaineEcheance(v.schedule, ms, v.fuseau)), v.prochaine, 'prochaine échéance');
    });
  }
  for (const v of V.etats) {
    test(v.nom, () => {
      let etat = null;
      v.etapes.forEach((e, i) => {
        const minuteur = e.minuteur ?? v.minuteur;
        const ms = Date.parse(e.instant);
        let executer;
        if (e.action === 'initialiser') etat = etatInitial(minuteur, ms, v.fuseau);
        else if (e.action === 'recaler') etat = etatRecale(etat, minuteur, ms, v.fuseau);
        else ({ etat, executer } = etatApresPassage(etat, minuteur, ms, v.fuseau));
        const lu = { fingerprint: etat.fingerprint, last: iso(etat.last), runs: etat.runs, executer };
        for (const [cle, attendu] of Object.entries(e.attendu)) assert.deepEqual(lu[cle], attendu, `étape ${i + 1} (${e.action}) : ${cle}`);
      });
    });
  }
});

describe('tenue des vecteurs des minuteurs', () => {
  test('les noms sont uniques', () => {
    const noms = Object.values(V).flat().map((v) => v.nom);
    assert.deepEqual(noms.filter((n, i) => noms.indexOf(n) !== i), []);
  });
  test('la prochaine échéance est elle-même une échéance, et rien ne tombe entre les deux', () => {
    for (const v of V.echeances) {
      const p = Date.parse(v.prochaine);
      assert.equal(iso(derniereEcheance(v.schedule, p, v.fuseau)), v.prochaine, v.nom);
      assert.equal(iso(derniereEcheance(v.schedule, p - 1, v.fuseau)), v.derniere, v.nom);
    }
  });
});

// ---------------------------------------------------------------- moteur (tests/projets/primitives)

import { demarrer } from '../src/execution/demarrage.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';

const PROJET = new URL('./projets/primitives', import.meta.url).pathname;
const CATALOGUE = new URL('../examples/catalogue', import.meta.url).pathname;
const { modele: MODELE, essai: ESSAI } = await demarrer(PROJET, { catalogue: CATALOGUE });
const CLASSEMENT = 'dossiers:suivre-dossiers/classement';
const RAPPEL = 'dossiers:suivre-dossiers/rappel';
const DOSSIER = 'dossiers:Dossier';

/** Moteur d'essai sur le modèle résolu, éventuellement modifié ; données d'essai ajoutées. */
function monter({ muter, donnees = [] } = {}) {
  const modele = structuredClone(MODELE);
  muter?.(modele);
  const moteur = creerMoteur(modele, { essai: ESSAI });
  const refs = Object.fromEntries(moteur.reinitialiser({ donnees }));
  const api = creerApi(moteur);
  const t = (methode, chemin, o = {}) => api.traiter({ methode, chemin, ...o });
  const journal = (nom) => t('GET', `/api/essai/${nom}`).corps.items;
  const minuteur = (id) => journal('minuteurs').find((m) => m.id === id);
  const statut = (ref) => moteur.magasin.lire(DOSSIER, refs[ref].id).statut;
  const avancer = (duree) => { const r = t('POST', '/api/essai/horloge', { corps: { avancer: duree } }); assert.equal(r.status, 200, JSON.stringify(r.corps)); };
  return { moteur, refs, t, journal, minuteur, statut, avancer };
}
const dossiers = (n, echeance, prefixe = 'd') => [{ entity: DOSSIER, rows: Array.from({ length: n }, (_, i) => ({ _ref: `${prefixe}${i}`, reference: `${prefixe.toUpperCase()}-${i}`, echeance })) }];
const deuxDossiers = [{ entity: DOSSIER, rows: [{ _ref: 'vieux', reference: 'D1', echeance: '2027-01-03' }, { _ref: 'prochain', reference: 'D2', echeance: '2027-01-10' }] }];

describe('minuteurs : moteur de référence', () => {
  test('initialisation : dernière échéance passée, prochaine, aucune exécution', () => {
    const { journal } = monter();
    assert.deepEqual(journal('minuteurs'), [
      { id: CLASSEMENT, last: '2027-01-04T02:00:00Z', next: '2027-01-05T02:00:00Z', runs: 0 },
      { id: RAPPEL, last: '2027-01-04T08:00:00Z', next: '2027-01-11T08:00:00Z', runs: 0 },
    ]);
    assert.deepEqual(journal('evenements'), []);
  });

  test("pas de passage spontané : une lecture ou une action ne déclenche aucun minuteur", () => {
    const { t, journal, statut, refs } = monter({ donnees: deuxDossiers });
    assert.equal(t('GET', '/api/data/dossiers/Dossier', { identifiant: 'awa' }).status, 200);
    assert.equal(t('GET', `/api/data/dossiers/Dossier/${refs.vieux.id}`, { identifiant: 'awa' }).status, 200);
    assert.equal(statut('vieux'), 'OUVERT');
    assert.deepEqual(journal('evenements'), []);
  });

  test("avancer l'horloge déclenche les minuteurs échus : forEach sur les enregistrements retenus, réaction transition", () => {
    const { journal, statut, minuteur, refs, avancer } = monter({ donnees: deuxDossiers });
    avancer('P1D');
    assert.equal(statut('vieux'), 'CLASSE');
    assert.equal(statut('prochain'), 'OUVERT');
    const evs = journal('evenements');
    assert.deepEqual(evs.map((e) => [e.event, e.record]), [['dossiers:DossierPerime', refs.vieux.id]]);
    assert.deepEqual(evs[0].payload, { echeance: '2027-01-03' });
    assert.deepEqual(minuteur(CLASSEMENT), { id: CLASSEMENT, last: '2027-01-05T02:00:00Z', next: '2027-01-06T02:00:00Z', runs: 1 });
    assert.equal(minuteur(RAPPEL).runs, 0);
    assert.deepEqual(journal('echecs'), []);
  });

  test("horloge fixée par un instant : même passage", () => {
    const { t, statut } = monter({ donnees: deuxDossiers });
    assert.equal(t('POST', '/api/essai/horloge', { corps: { instant: '2027-01-05T03:00' } }).status, 200);
    assert.equal(statut('vieux'), 'CLASSE');
  });

  test('fusion : sept jours d\'un coup donnent une exécution par minuteur ; sans forEach, un événement sans enregistrement', () => {
    const { journal, minuteur, avancer } = monter();
    avancer('P7D');
    assert.equal(minuteur(CLASSEMENT).runs, 1);
    assert.equal(minuteur(CLASSEMENT).last, '2027-01-11T02:00:00Z');
    assert.deepEqual(minuteur(RAPPEL), { id: RAPPEL, last: '2027-01-11T08:00:00Z', next: '2027-01-18T08:00:00Z', runs: 1 });
    const rappels = journal('evenements').filter((e) => e.event === 'dossiers:RappelHebdomadaire');
    assert.deepEqual(rappels.map((e) => [e.record, e.payload, e.entity ?? null]), [[null, {}, null]]);
    assert.deepEqual(journal('notifications').map((n) => [n.to, n.template]), [['A001', 'dossiers:rappel']]);
  });

  test("horloge reculée : recalage sans exécution, puis nouvelle exécution en avançant", () => {
    const { t, minuteur, avancer } = monter();
    avancer('P2D');
    assert.equal(minuteur(CLASSEMENT).runs, 1);
    assert.equal(t('POST', '/api/essai/horloge', { corps: { instant: '2027-01-03T08:00' } }).status, 200);
    assert.deepEqual(minuteur(CLASSEMENT), { id: CLASSEMENT, last: '2027-01-03T02:00:00Z', next: '2027-01-04T02:00:00Z', runs: 1 });
    avancer('P1D');
    assert.deepEqual(minuteur(CLASSEMENT), { id: CLASSEMENT, last: '2027-01-04T02:00:00Z', next: '2027-01-05T02:00:00Z', runs: 2 });
  });

  test('empreinte changée : réinitialisation sans exécution', () => {
    const { moteur, minuteur, statut, avancer } = monter({ donnees: deuxDossiers });
    moteur.magasin.remplacer('_timers', { ...moteur.magasin.lire('_timers', CLASSEMENT), fingerprint: 'sha256:ancienne' });
    avancer('P1D');
    assert.equal(statut('vieux'), 'OUVERT');
    assert.deepEqual(minuteur(CLASSEMENT), { id: CLASSEMENT, last: '2027-01-05T02:00:00Z', next: '2027-01-06T02:00:00Z', runs: 0 });
    assert.equal(moteur.magasin.lire('_timers', CLASSEMENT).fingerprint, MODELE.timers[0].fingerprint);
    avancer('P1D');
    assert.equal(statut('vieux'), 'CLASSE');
  });

  test("un minuteur en échec est consigné, son échéance consommée, et n'empêche pas les autres", () => {
    const { journal, minuteur, statut, avancer } = monter({
      donnees: deuxDossiers,
      muter: (m) => { m.rules['dossiers:dossiersPerimes'].expr = { '<': [{ var: 'echeance' }, { '+': [{ var: 'reference' }, 1] }] }; },
    });
    avancer('P7D');
    const echecs = journal('echecs');
    assert.equal(echecs.length, 1, JSON.stringify(echecs));
    assert.equal(echecs[0].timer, CLASSEMENT);
    assert.equal(echecs[0].subscription, null);
    assert.equal(echecs[0].code, 'internal', JSON.stringify(echecs[0])); // comme une réaction en échec sur une erreur inattendue
    assert.equal(statut('vieux'), 'OUVERT');
    assert.equal(minuteur(CLASSEMENT).runs, 1);
    assert.equal(minuteur(RAPPEL).runs, 1);
    assert.deepEqual(journal('notifications').map((n) => n.template), ['dossiers:rappel']);
    assert.deepEqual(journal('evenements').map((e) => e.event), ['dossiers:RappelHebdomadaire']);
  });

  test('800 enregistrements retenus : 800 événements, chacun livré', () => {
    const { journal, moteur, avancer } = monter({ donnees: dossiers(800, '2027-01-01') });
    avancer('P1D');
    assert.equal(journal('evenements').filter((e) => e.event === 'dossiers:DossierPerime').length, 800);
    assert.equal(moteur.magasin.tous(DOSSIER).filter((d) => d.statut === 'CLASSE').length, 800);
    assert.deepEqual(journal('echecs'), []);
  });

  test('plus de 10 000 enregistrements retenus : le minuteur échoue sans rien émettre', () => {
    const { journal, moteur, minuteur, avancer } = monter({ donnees: dossiers(10_001, '2027-01-01') });
    avancer('P1D');
    const echecs = journal('echecs');
    assert.deepEqual(echecs.map((e) => [e.timer, e.code]), [[CLASSEMENT, 'trop-d-enregistrements']]);
    assert.deepEqual(journal('evenements'), []);
    assert.equal(moteur.magasin.tous(DOSSIER).filter((d) => d.statut === 'CLASSE').length, 0);
    assert.equal(minuteur(CLASSEMENT).runs, 1);
  });

  test("horloge réelle (--horloge-reelle) : l'état des minuteurs est initialisé à l'heure réelle, pas à l'horloge du jeu d'essai", async () => {
    // Sans cela, un jeu d'essai daté du passé faisait exécuter au premier passage des échéances fusionnées
    // à une heure non prévue (un rappel du lundi émis un mardi) ; daté du futur, last suivait next.
    const debut = Date.now();
    const { moteur } = await demarrer(PROJET, { catalogue: CATALOGUE, horlogeReelle: true });
    assert.equal(moteur.horlogeFigee, null);
    for (const t of MODELE.timers) {
      const last = Date.parse(moteur.magasin.lire('_timers', t.id).last);
      assert.ok(last <= Date.now(), `${t.id} : last ${iso(last)} postérieure à l'heure réelle`);
      assert.ok(prochaineEcheance(t.schedule, last, 'Africa/Dakar') > debut, `${t.id} : une échéance réelle reste à traiter après last ${iso(last)}`);
    }
    moteur.passage();
    assert.deepEqual(moteur.magasin.tous('_timers').map((l) => l.runs), [0, 0]);
    assert.deepEqual(moteur.magasin.tous('_events'), []);
  });

  test('hors de l\'essai : les minuteurs sont initialisés à l\'installation, sans exécution', () => {
    const moteur = creerMoteur(structuredClone(MODELE), { essai: null });
    moteur.installer();
    const lignes = moteur.magasin.tous('_timers');
    assert.deepEqual(lignes.map((l) => [l.id, l.runs]), [[CLASSEMENT, 0], [RAPPEL, 0]]);
    assert.deepEqual(moteur.magasin.tous('_events'), []);
  });
});
