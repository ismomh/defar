// Archives d'essai de l'import du Studio Web, tirées de l'exemple « gestion-salles » : une acceptée, une avec du code,
// une qui demande un module absent. Contenu fictif.
import { join } from 'node:path';
import { archiverProjet } from '../../src/archive.js';
import { ecrireZip } from '../../src/tableur/ecrire-zip.js';
import { ouvrirZip } from '../../src/tableur/zip.js';
import { RACINE } from './banc.js';

export function archivesDEssai() {
  const { noms, lire } = ouvrirZip(archiverProjet(join(RACINE, 'examples/gestion-salles'), 'salles', { version: { date: '2026-12-19T10:00:00+00:00', phrase: 'Précise l\'étage des salles' } }));
  const contenu = noms.filter((n) => !n.includes('/implementations/')).map((n) => [n, lire(n)]);
  const changer = (fin, f) => contenu.map(([n, o]) => { if (!n.endsWith(fin)) return [n, o]; const doc = JSON.parse(o); f(doc); return [n, Buffer.from(JSON.stringify(doc))]; });
  return {
    accepte: { nom: 'salles-2026-12-19.zip', octets: ecrireZip(changer('/reservations/domain.json', (d) => { d.entities.Salle.label.singular = 'Salle de réunion'; })) },
    code: { nom: 'accueil-des-visiteurs-2026-12-14.zip', octets: ecrireZip([...changer('/features/reserver-salle/rules.json', (d) => { Object.values(d.rules)[0].label = 'Durée d\'une visite'; Object.values(d.rules)[0].toImplement = true; }), ['salles/modules/reservations/implementations/reference/rules.duree.js', Buffer.from('export {};')]]) },
    module: { nom: 'accueil-des-visiteurs-2026-12-12.zip', octets: ecrireZip(changer('salles/app.json', (a) => { a.modules.catalog.push({ name: 'controle-d-acces', version: '^1.2' }); })) },
  };
}
