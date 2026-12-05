// Contrat de la cible spring-react vu de l'atelier : nom du fichier d'un îlot Java.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import cible, { classeDeLIlot } from '../cibles/spring-react/cible.js';

test("le fichier d'un îlot Java porte le nom de sa classe publique", () => {
  const attendus = {
    'reservations:rules.pasDeChevauchement': 'PasDeChevauchement',
    'reservations:subscriptions.liberer-salles-agent-parti': 'LibererSallesAgentParti',
    'achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin': 'JoursOuvresAvantBesoin',
    'achats:api.solder-demande': 'SolderDemande',
    'budget:subscriptions.engager-budget': 'EngagerBudget',
    'rh-socle:rules.managerOf': 'ManagerOf',
    'conges:entities.SoldeConge.attributes.joursPris': 'JoursPris',
  };
  for (const [element, classe] of Object.entries(attendus)) {
    assert.equal(classeDeLIlot(element), classe, element);
    assert.equal(cible.fichierIlot({ element, usage: 'computation' }), `${classe}.java`);
  }
  assert.match(classeDeLIlot('m:rules.2fois'), /^[A-Za-z]/, 'un nom de classe ne commence pas par un chiffre');
});

test('une partie fournie par le socle de la cible n\'est pas à écrire : ni l\'atelier ni le bon ne la réclament', async () => {
  const { fichiersDeLIlot } = await import('../src/fabrication/cibles.js');
  const { chargerProjet } = await import('../src/projet.js');
  const projet = await chargerProjet(new URL('../examples/conges', import.meta.url).pathname, { catalogue: new URL('../examples/catalogue', import.meta.url).pathname });
  assert.deepEqual(fichiersDeLIlot(projet, 'business-lifecycle:rules.awaitingDecision', cible), { integree: true, fichiers: [] });
  assert.equal(fichiersDeLIlot(projet, 'conges:rules.soldeSuffisant', cible).integree, false);
});
