// Les anomalies dans les mots du studio (src/studio/en-mots.js) : libellés de l'analyste, jamais un nom de fichier ni
// un mot de l'atelier ; le message du validateur reste disponible.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anomaliesEnMots } from '../src/studio/en-mots.js';
import { ouvrirEspace } from '../src/espace.js';
import { chargerProjet } from '../src/projet.js';
import { systemeDeFichiers } from '../src/espace.js';
import { verifierProjet } from '../src/validateur.js';

const CATALOGUE = 'examples/catalogue';
const lireEspace = () => ouvrirEspace('examples/gestion-salles', { catalogue: CATALOGUE });
const controler = async (espace) => anomaliesEnMots(espace, verifierProjet(await chargerProjet(espace.dossier, { catalogue: CATALOGUE, fs: systemeDeFichiers(espace) })).anomalies);
const INTERDITS = /entité|persona|manifeste|workflow|\.json|applicatif/i;

test('une anomalie dit l\'objet, la règle ou le rôle par son libellé, et garde le message d\'origine', async () => {
  const espace = lireEspace();
  const roles = espace.fichiers.get('modules/reservations/roles.json');
  roles.roles.visiteur = { label: 'Visiteur', features: [], entities: {} };
  const regles = espace.fichiers.get('modules/reservations/features/gerer-salles/rules.json') ?? null;
  if (regles) regles.rules.jamaisLue = { label: 'Jamais lue', usage: 'condition', entity: 'Salle', expression: { '==': [1, 1] } };
  const dites = await controler(espace);
  const role = dites.find((a) => a.code === 'role-inatteignable');
  assert.match(role.message, /^Personne ne peut encore avoir le rôle « Visiteur »/);
  assert.match(role.technique, /manifeste/);
  assert.equal(role.lieu, 'Rôle « Visiteur »');
  for (const a of dites) assert.doesNotMatch(`${a.message} ${a.lieu}`, INTERDITS);
});

test('une exigence se dit par son numéro, et mène à la page Besoin', () => {
  const espace = lireEspace();
  espace.fichiers.set('requirements.json', { requirements: [{ id: 'E1', text: 'Réserver' }] });
  const [a] = anomaliesEnMots(espace, [{ gravite: 'avertissement', code: 'exigence-sans-scenario', fichier: 'requirements.json', chemin: '/requirements/0', message: 'l\'exigence E1 n\'est vérifiée par aucun scénario : rien ne montre que l\'application la tient' }]);
  assert.deepEqual([a.message, a.lieu], ['Aucun scénario ne vérifie l\'exigence E1.', 'Besoin, exigence « E1 »']);
});

test('un nom du projet n\'est jamais réécrit : ce qui est entre guillemets reste tel quel', () => {
  const espace = lireEspace();
  const [a] = anomaliesEnMots(espace, [{ gravite: 'erreur', code: 'autre', fichier: 'modules/reservations/domain.json', chemin: '/entities/Salle', message: 'l\'entité « Une entité du manifeste » n\'existe pas' }]);
  assert.equal(a.message, 'L\'objet « Une entité du manifeste » n\'existe pas.');
});
