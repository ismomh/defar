// Modèles de départ d'un projet (maquette UX-E, « Nouveau projet ») : des projets complets, valides et fictifs, sous
// modeles/<id>/. Leur contenu est copié dans le premier brouillon du nouveau projet ; aucun lien ne reste ensuite.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOSSIER = fileURLToPath(new URL('./modeles/', import.meta.url));
export const MODELES = {
  'demande-a-valider': { libelle: 'Demande à valider', texte: 'Un agent demande, un responsable valide ou refuse. Un objet géré, un cycle de vie, deux écrans, deux rôles.' },
  'registre-a-tenir': { libelle: 'Registre à tenir', texte: 'Un gestionnaire tient une liste que les autres consultent. Un objet géré, deux écrans, deux rôles.' },
};
export const dossierDuModele = (id) => join(DOSSIER, id);

/** Copie un modèle de départ dans `cible`, au nom du projet. */
export function copierModele(id, cible, { nom, libelle }) {
  cpSync(dossierDuModele(id), cible, { recursive: true });
  nommerProjet(cible, { nom, libelle });
}

/** Met au nom d'un projet le contenu dont il part. */
export function nommerProjet(cible, { nom, libelle }) {
  const fichier = join(cible, 'app.json');
  writeFileSync(fichier, `${JSON.stringify({ ...JSON.parse(readFileSync(fichier, 'utf8')), name: nom, label: libelle }, null, 2)}\n`);
}
