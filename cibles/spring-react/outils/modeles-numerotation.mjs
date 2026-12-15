// Modèles de test du socle pour les références séquentielles (docs/conception-documents.md, section 5 et relecture de
// l'étape 8), mêmes retouches que tests/numerotation.test.js, résolues dans socle/src/test/resources/defar/ :
//  - numerotation-creation : epreuve-documents sans l'action assign de « soumettre » (retirerAttributionDeReference) :
//    le numéro de sortie est attribué à la création ;
//  - numerotation-composition : epreuve-cloisonnement dont la ligne d'une demande de matériel (enfant de composition)
//    porte un code numéroté « L-{n:3} », écrit au nom du système mais jamais par le client.
// Appelé par outils/modeles-de-test.sh.
//
//   node cibles/spring-react/outils/modeles-numerotation.mjs <dossier des ressources de test>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../../../src/projet.js';
import { verifierProjet } from '../../../src/validateur.js';
import { resoudreProjet } from '../../../src/resolution.js';
import { formaterAnomalies } from '../../../src/anomalies.js';
import { ecrireRessourcesDuTransport } from '../../../src/ressources.js';

const depot = fileURLToPath(new URL('../../..', import.meta.url));
const sortie = process.argv[2];
if (!sortie) {
  console.error('Usage : node cibles/spring-react/outils/modeles-numerotation.mjs <dossier des ressources de test>');
  process.exit(2);
}
const catalogue = join(depot, 'examples/catalogue');
const ecrire = (v) => `${JSON.stringify(v, null, 2)}\n`;

async function resoudre(exemple, nom, retoucher) {
  const projet = await chargerProjet(join(depot, 'examples', exemple), { catalogue });
  retoucher(projet);
  const { valide, anomalies } = verifierProjet(projet);
  if (!valide) {
    console.error(formaterAnomalies(anomalies));
    process.exit(1);
  }
  const { modele, essai, ressources } = resoudreProjet(projet);
  const dossier = join(sortie, nom);
  mkdirSync(dossier, { recursive: true });
  writeFileSync(join(dossier, 'modele.json'), ecrire(modele));
  writeFileSync(join(dossier, 'essai.json'), ecrire(essai));
  ecrireRessourcesDuTransport(join(dossier, 'ressources'), ressources, { avecEssai: true });
  console.log(`Modèle résolu écrit dans ${dossier}`);
}

await resoudre('epreuve-documents', 'numerotation-creation', (projet) => {
  const workflow = projet.modules.get('materiel').features.get('demander-sortie').elements.get('workflow.json').document;
  const soumettre = workflow.transitions.find((t) => t.id === 'soumettre');
  soumettre.onComplete = (soumettre.onComplete ?? []).filter((a) => a.assign !== 'numero');
  if (!soumettre.onComplete.length) delete soumettre.onComplete;
});

await resoudre('epreuve-cloisonnement', 'numerotation-composition', (projet) => {
  projet.modules.get('acces').domain.entities.LigneMateriel.attributes.code = { label: 'Code de ligne', type: 'text', sequence: { format: 'L-{n:3}' } };
});
