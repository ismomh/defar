// Une fabrication de la fabrique du Studio Web (./fabrique.js) : livre l'application pour la production, comme « npm run
// livrer » (cibles/spring-react/livraison.js), puis réunit la livraison en un fichier .zip. Un seul argument :
// { demande, travail, sortie }. Envoie chaque ligne de la vérification à son parent ; la dernière, « Paquet », est la sienne.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { livrer } from '../../cibles/spring-react/livraison.js';
import { ecrireJson } from './file-fabrique.js';

/** Rang de la réunion du paquet, après les six vérifications du bon. */
const PAQUET = 6;
const { demande, travail, sortie } = JSON.parse(process.argv[2]);
const catalogue = join(import.meta.dirname, '../../examples/catalogue');
mkdirSync(sortie, { recursive: true });
const dire = (ligne) => process.send?.(ligne);
const migrations = join(sortie, 'migrations');
if (existsSync(join(demande, 'migrations'))) cpSync(join(demande, 'migrations'), migrations, { recursive: true });

let bon = null;
let resultat;
try {
  const livraisons = join(travail, 'livraisons');
  const r = await livrer({
    dossierProjet: join(demande, 'projet'), catalogue, sortie: livraisons, travail: join(travail, 'atelier'), migrations,
    suivre: ({ rang, statut, resume, echecs }) => dire({ rang, statut, resume: resume ?? null, ...(echecs ? { echecs: echecs.length } : {}) }),
    dire: (texte) => { if (/^construction/.test(texte)) dire({ rang: PAQUET, statut: 'en cours', resume: null }); },
  });
  bon = r.bon;
  const nom = `${basename(r.dossier)}.zip`;
  // Les droits d'exécution des scripts d'installation sont gardés ; l'image est déjà comprimée.
  execFileSync('zip', ['-q', '-r', '-1', join(sortie, nom), basename(r.dossier)], { cwd: dirname(r.dossier) });
  resultat = { etat: 'prete', nom, taille: statSync(join(sortie, nom)).size, empreinte: r.empreinte, image: r.manifeste.image.digest };
} catch (e) {
  bon = e.bon ?? null;
  // Une vérification en échec est dite par le bon ; le reste concerne la fabrique, et va à son journal.
  if (!bon) console.error(e);
  resultat = { etat: 'echec', message: bon && !/^conforme/.test(bon.verdict) ? null : e.refus?.join(' ; ') ?? 'la fabrique n\'a pas pu construire l\'application' };
}
if (bon) writeFileSync(join(sortie, 'bon.json'), JSON.stringify(bon));
ecrireJson(join(sortie, 'resultat.json'), resultat);
process.disconnect?.();
