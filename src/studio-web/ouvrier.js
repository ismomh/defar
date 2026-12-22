// Processus d'un projet ouvert (W1) : le studio d'un projet tel quel (src/studio/serveur.js), sur 127.0.0.1, avec un
// jeton que seule la passerelle connaît. Lancé par processus.js ; s'arrête avec la passerelle.
import { demarrerStudio } from '../studio/serveur.js';

const { dossier, catalogue, wf } = JSON.parse(process.argv[2]);

// Assistant éteint (W9) : le moteur existe pour l'interface du studio, et ne lance rien.
const moteur = {
  nom: 'absent',
  libelle: 'Assistant non activé',
  async disponibilite() { return { disponible: false, raison: 'l\'assistant n\'est pas activé sur ce studio' }; },
  async lancer() { throw new Error('l\'assistant n\'est pas activé sur ce studio'); },
};

const studio = await demarrerStudio(dossier, { catalogue, wf, moteur });
const arreter = () => { studio.fermer().finally(() => process.exit(0)); };
process.once('disconnect', arreter);
process.once('SIGTERM', arreter);
process.send({ port: studio.port, jeton: studio.jeton });
