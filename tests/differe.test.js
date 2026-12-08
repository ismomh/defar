// Notions différées (docs/conception-capacites.md, section 8 ; étape 3 du chantier 15) : chaque entrée de
// NOTIONS_DIFFEREES a sa sonde, un test qui constate l'absence d'effet dans l'application de référence.
// Une sonde joue le même parcours sur gestion-salles avec et sans la notion (projet muté puis résolu, sans
// passer par le validateur, qui refuse dataScope) et constate qu'il rend la même chose, et ce que la
// notion promet n'arrive pas. Quand une notion devient exécutée, sa sonde échoue : le commit qui l'exécute
// retire l'entrée de la table et inverse la sonde (règle de retrait).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { NOTIONS_DIFFEREES, formaterReleve, modulesExamines, notionsDifferees } from '../src/capacites.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const base = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });

const res = (p) => p.modules.get('reservations');
const dom = (p) => res(p).domain.entities;
const workflow = (p) => res(p).features.get('reserver-salle').elements.get('workflow.json').document;
const evenement = (p) => res(p).events.events.ReservationValidee;
const RESERVATIONS = '/api/data/reservations/Reservation';
const SALLES = '/api/data/reservations/Salle';

/** Projet muté, résolu sans validation, et moteur de référence à l'essai (comme demarrer). */
async function demarrerMute(muter = () => {}) {
  const projet = structuredClone(base);
  muter(projet);
  const { modele, essai } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  const moteur = creerMoteur(modele, { implementations, essai });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appel = (methode, chemin, identifiant = null, corps = null, requete = {}) => api.traiter({ methode, chemin, identifiant, corps, requete });
  return { projet, modele, moteur, appel };
}

const ajouterComportement = (entite, comportement) => (p) => { dom(p)[entite].behaviors = { ...dom(p)[entite].behaviors, ...comportement }; };

// Abonnement dont la réaction (partie à implémenter) échoue toujours, sur l'événement de gestion-salles
// qui déclare retries et deadLetter.
const ID_ECHEC = 'sonde-reaction-en-echec';
const ajouterReactionEnEchec = (p) => {
  res(p).features.get('gerer-salles').subscriptions.document.subscriptions.push({
    id: ID_ECHEC, label: 'Sonde', event: 'ReservationValidee', reaction: { toImplement: 'Échoue toujours.' },
  });
};
const sansLivraison = (option) => (p) => { delete evenement(p).delivery[option]; };

/** Échecs consignés pour la réaction de la sonde après un événement, puis après un jour (nouvelle tentative ?). */
async function echecsDeLaReaction(muter) {
  const { moteur, appel, modele } = await demarrerMute((p) => { ajouterReactionEnEchec(p); muter(p); });
  const element = modele.toImplement.find((t) => t.element.endsWith(`.${ID_ECHEC}`)).element;
  let tentatives = 0;
  moteur.implementations.set(element, () => { tentatives += 1; throw new Error('panne simulée'); });
  const charge = { objet: 'Point', salle: 'Baobab', debut: '2027-01-12T09:00', fin: '2027-01-12T10:00', participants: 5 };
  assert.equal(appel('POST', '/api/essai/evenement', null, { event: 'reservations:ReservationValidee', payload: charge }).status, 202);
  const lire = () => appel('GET', '/api/essai/echecs').corps.items
    .filter((e) => e.subscription?.endsWith(ID_ECHEC)).map(({ subscription, event, code, message }) => ({ subscription, event, code, message }));
  const apresEvenement = lire();
  for (const avancer of ['PT1M', 'PT1H', 'P1D']) appel('POST', '/api/essai/horloge', null, { avancer });
  return { apresEvenement, apresUnJour: lire(), tentatives, modele };
}

/**
 * Sondes, par notion : avec (mutation qui écrit la notion), sans (mutation qui ne l'écrit pas) et
 * constater(), qui prouve l'absence d'effet. Pour retries et deadLetter, gestion-salles les écrit déjà.
 */
const SONDES = {
  'behaviors.dataScope': {
    avec: ajouterComportement('Reservation', { dataScope: 'demandeur' }),
    sans: () => {},
    async constater() {
      const lister = async (muter) => {
        const { appel, modele } = await demarrerMute(muter);
        return { modele, page: appel('GET', RESERVATIONS, 'fatou', null, { size: '200' }).corps };
      };
      const avec = await lister(this.avec);
      const sans = await lister(this.sans);
      assert.equal(avec.modele.entities['reservations:Reservation'].behaviors.dataScope, 'demandeur', 'la notion atteint le modèle résolu');
      assert.deepEqual(avec.page, sans.page);
      // Fatou lit des réservations rattachées à d'autres qu'elle : hors du périmètre que promet le cloisonnement.
      const autres = avec.page.items.filter((x) => x.demandeur?._display !== 'Fatou Ndiaye');
      assert.ok(autres.length >= 3, `réservations d'autres demandeurs lues : ${autres.map((x) => x.objet).join(', ')}`);
    },
  },

  'behaviors.history': {
    avec: ajouterComportement('Salle', { history: true }),
    sans: () => {},
    async constater() {
      const parcours = async (muter) => {
        const { appel, modele } = await demarrerMute(muter);
        const salle = appel('GET', SALLES, 'fatou', null, { size: '1' }).corps.items[0];
        const modifiee = appel('PATCH', `${SALLES}/${salle.id}`, 'fatou', { _version: salle._version, capacite: 14 });
        assert.equal(modifiee.status, 200, JSON.stringify(modifiee.corps));
        return {
          modele,
          reponses: [
            modifiee.corps,
            appel('GET', `${SALLES}/${salle.id}`, 'fatou').corps,
            appel('GET', `${SALLES}/${salle.id}/history`, 'fatou').status,
            appel('GET', `${SALLES}/${salle.id}/versions`, 'fatou').status,
          ],
        };
      };
      const avec = await parcours(this.avec);
      const sans = await parcours(this.sans);
      assert.equal(avec.modele.entities['reservations:Salle'].behaviors.history, true, 'la notion atteint le modèle résolu');
      assert.deepEqual(avec.reponses, sans.reponses);
      assert.deepEqual(avec.reponses.slice(2), [404, 404], 'aucun historique servi');
    },
  },

  'approval.delegation': {
    avec: (p) => { workflow(p).approvals['circuit-validation'].delegation = true; },
    sans: () => {},
    async constater() {
      const parcours = async (muter) => {
        const { appel, modele } = await demarrerMute(muter);
        const soumise = appel('GET', RESERVATIONS, 'moussa', null, { size: '200' }).corps.items.find((x) => x.objet === 'Point projet SI');
        return {
          modele,
          reponses: [
            soumise,
            appel('GET', '/api/tasks', 'moussa').corps,
            appel('POST', `${RESERVATIONS}/${soumise.id}/transitions/deleguer`, 'moussa', {}).status,
            appel('POST', `${RESERVATIONS}/${soumise.id}/delegate`, 'moussa', { to: 'A003' }).status,
          ],
        };
      };
      const avec = await parcours(this.avec);
      const sans = await parcours(this.sans);
      // La résolution ne recopie pas delegation dans le circuit : aucune cible ne peut la lire.
      const circuit = avec.modele.workflows.find((w) => w.approvals?.['circuit-validation']).approvals['circuit-validation'];
      assert.equal(circuit.delegation, undefined);
      assert.deepEqual(avec.reponses, sans.reponses);
      assert.ok(avec.reponses.slice(2).every((statut) => statut === 404 || statut === 405), `aucune délégation possible : ${avec.reponses.slice(2)}`);
    },
  },

  'events.delivery.retries': {
    avec: () => {},
    sans: sansLivraison('retries'),
    async constater() {
      const avec = await echecsDeLaReaction(this.avec);
      const sans = await echecsDeLaReaction(this.sans);
      assert.equal(avec.modele.events['reservations:ReservationValidee'].delivery.retries, 5, 'la notion atteint le modèle résolu');
      assert.equal(avec.apresEvenement.length, 1, 'la réaction en échec est consignée');
      assert.deepEqual(avec.apresUnJour, avec.apresEvenement, 'consignée une fois, sans nouvelle tentative');
      assert.equal(avec.tentatives, 1);
      assert.deepEqual([avec.apresUnJour, avec.tentatives], [sans.apresUnJour, sans.tentatives]);
    },
  },

  'events.delivery.deadLetter': {
    avec: () => {},
    sans: sansLivraison('deadLetter'),
    async constater() {
      const avec = await echecsDeLaReaction(this.avec);
      const sans = await echecsDeLaReaction(this.sans);
      assert.equal(avec.modele.events['reservations:ReservationValidee'].delivery.deadLetter, true, 'la notion atteint le modèle résolu');
      assert.equal(avec.apresUnJour.length, 1, 'consignée une fois');
      assert.deepEqual([avec.apresUnJour, avec.tentatives], [sans.apresUnJour, sans.tentatives], 'aucune file propre à l\'événement');
    },
  },

  customizations: {
    avec: (p) => { p.app.customizations['rh-socle'].add = ['entities.Agent.attributes']; },
    sans: () => {},
    async constater() {
      const resoudre = (muter) => {
        const projet = structuredClone(base);
        muter(projet);
        return resoudreProjet(projet);
      };
      assert.deepEqual(resoudre(this.avec), resoudre(this.sans), 'résolution identique avec et sans');
    },
  },
};

const muter = (mutation) => {
  const projet = structuredClone(base);
  mutation(projet);
  return projet;
};
const notionsDe = (projet) => notionsDifferees(projet, modulesExamines(projet));

describe('table des notions différées', () => {
  test('chaque entrée a sa sonde, et chaque sonde son entrée', () => {
    assert.deepEqual(Object.keys(SONDES).sort(), Object.keys(NOTIONS_DIFFEREES).sort());
  });

  test('chaque entrée est décrite : libellé, effet, preuve, sonde, conséquence (pour le bon), lieux', () => {
    for (const [notion, def] of Object.entries(NOTIONS_DIFFEREES)) {
      assert.ok(def.label && def.preuve && def.sonde && def.consequence, notion);
      assert.ok(['bloquante', 'sansEffet'].includes(def.effet), `${notion} : effet ${def.effet}`);
      assert.ok(def.lieux.length > 0, notion);
    }
    assert.deepEqual(Object.entries(NOTIONS_DIFFEREES).filter(([, d]) => d.effet === 'bloquante').map(([n]) => n), ['behaviors.dataScope']);
  });

  for (const [notion, sonde] of Object.entries(SONDES)) {
    test(`${notion} : la mutation de la sonde écrit la notion, et seulement elle`, () => {
      const avec = notionsDe(muter(sonde.avec)).filter((d) => d.notion === notion);
      const sans = notionsDe(muter(sonde.sans)).filter((d) => d.notion === notion);
      assert.equal(avec.length, 1, JSON.stringify(avec));
      assert.equal(sans.length, 0, JSON.stringify(sans));
    });

    test(`sonde ${notion} : ${NOTIONS_DIFFEREES[notion].sonde}`, () => sonde.constater());
  }
});

describe('validation et relevé', () => {
  test('gestion-salles : retries et deadLetter au relevé (section 8), sans anomalie', () => {
    const { anomalies, releve } = verifierProjet(base);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
    assert.deepEqual(releve.differees, [
      { notion: 'events.delivery.retries', label: 'Nouvelles tentatives d\'une réaction', fichier: 'modules/reservations/events.json', chemin: '/events/ReservationValidee/delivery/retries' },
      { notion: 'events.delivery.deadLetter', label: 'File d\'erreurs d\'un événement', fichier: 'modules/reservations/events.json', chemin: '/events/ReservationValidee/delivery/deadLetter' },
    ]);
  });

  test('dataScope : notion-differee sur le lieu de la notion, seule erreur', () => {
    const { anomalies, releve } = verifierProjet(muter(ajouterComportement('Salle', { dataScope: 'type' })));
    const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
    assert.deepEqual(erreurs.map((a) => [a.code, a.fichier, a.chemin]), [['notion-differee', 'modules/reservations/domain.json', '/entities/Salle/behaviors/dataScope']], formaterAnomalies(anomalies));
    assert.match(erreurs[0].message, /Cloisonnement des données.*chantier 4/);
    assert.ok(!releve.differees.some((d) => d.notion === 'behaviors.dataScope'), 'une notion bloquante n\'est pas au relevé');
  });

  test('dataScope sur un membre inconnu : seule reference-inconnue (pas de cascade)', () => {
    const { anomalies } = verifierProjet(muter(ajouterComportement('Salle', { dataScope: 'agence' })));
    assert.deepEqual(anomalies.map((a) => a.code), ['reference-inconnue'], formaterAnomalies(anomalies));
  });

  test('dataScope dans un module du catalogue : notion-differee sur sa déclaration dans app.json', () => {
    const { anomalies } = verifierProjet(muter((p) => {
      const agent = p.modules.get('rh-socle').domain.entities.Agent;
      agent.behaviors = { ...agent.behaviors, dataScope: 'structure' };
    }));
    const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
    assert.deepEqual(erreurs.map((a) => [a.code, a.fichier, a.chemin]), [['notion-differee', 'app.json', '/modules/catalog/0']], formaterAnomalies(anomalies));
    assert.match(erreurs[0].message, /« rh-socle »/);
  });

  test('notions sans effet : au relevé, par notion et par lieu, sans anomalie', () => {
    const projet = muter((p) => {
      ajouterComportement('Salle', { history: true })(p);
      ajouterComportement('Reservation', { history: true })(p);
      SONDES['approval.delegation'].avec(p);
      SONDES.customizations.avec(p);
    });
    const { anomalies, releve } = verifierProjet(projet);
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
    assert.deepEqual(releve.differees.map((d) => `${d.notion} ${d.fichier} ${d.chemin}`), [
      'behaviors.history modules/reservations/domain.json /entities/Salle/behaviors/history',
      'behaviors.history modules/reservations/domain.json /entities/Reservation/behaviors/history',
      'approval.delegation modules/reservations/features/reserver-salle/workflow.json /approvals/circuit-validation/delegation',
      'events.delivery.retries modules/reservations/events.json /events/ReservationValidee/delivery/retries',
      'events.delivery.deadLetter modules/reservations/events.json /events/ReservationValidee/delivery/deadLetter',
      'customizations app.json /customizations/rh-socle/add',
    ]);
  });

  test('valeurs qui ne promettent rien : history false, retries 0, deadLetter false, delegation false, hide', () => {
    const { anomalies, releve } = verifierProjet(muter((p) => {
      ajouterComportement('Salle', { history: false })(p);
      Object.assign(evenement(p).delivery, { retries: 0, deadLetter: false });
      workflow(p).approvals['circuit-validation'].delegation = false;
    }));
    assert.deepEqual(anomalies, [], formaterAnomalies(anomalies));
    assert.deepEqual(releve.differees, []);
  });

  test('npm run valider : une notion sans effet s\'affiche comme information, avec son libellé', () => {
    const { releve } = verifierProjet(base);
    assert.match(formaterReleve(releve), /INFORMATION {2}Notion sans effet dans l'application de référence : Nouvelles tentatives d'une réaction \(events\.delivery\.retries\)\n {2}modules\/reservations\/events\.json \/events\/ReservationValidee\/delivery\/retries/);
  });
});
