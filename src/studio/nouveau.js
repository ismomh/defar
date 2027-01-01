// Client du studio (clients/studio, docs/refonte-studio-defar.md, section 7.1), servi par le studio local et par le Studio
// Web : sa page à l'adresse du studio ou du projet, ses fichiers sous « nouveau/ ». Seuls ceux que sa construction a listés
// (dist/fichiers.json) sont servis ; leur nom porte leur empreinte, un navigateur les garde donc sans les redemander.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ecranDeChargement } from './page.js';

/** Dossier des fichiers du client, sous l'adresse du studio ou du projet ; sa page y a répondu pendant la refonte. */
const DOSSIER_NOUVEAU = 'nouveau/';
const CLIENT = fileURLToPath(new URL('../../clients/studio/', import.meta.url));
const CONSTRUIT = join(CLIENT, 'dist');
/** Modules du studio que le client emporte : les changer le périme. */
const PARTAGES = ['adresses.js', 'etape-scenario.js', 'interface.js', 'plan-ecran.js', 'wf-statique-css.js', '../icones/dessin.js', '../icones/lire-svg.js', '../icones/recherche.js', '../icones/tabler.json'].map((f) => fileURLToPath(new URL(f, import.meta.url)));
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

/** Chemin des fichiers, sous l'adresse du studio ou d'un projet. */
export const PAGE_NOUVELLE = `/${DOSSIER_NOUVEAU}`;
/** Construit, donc servi. */
export const nouveauConstruit = (dossier = CONSTRUIT) => existsSync(join(dossier, 'index.html')) && existsSync(join(dossier, 'fichiers.json'));

/** L'application à côté : l'essai du studio local a son propre port ; la passerelle y met l'adresse d'essai du Studio Web. */
export const ESSAI_LOCAL = 'http://127.0.0.1:*';
/** Tout vient du studio, aucun script ni feuille d'ailleurs ; les attributs de style restent permis (schémas, listes). */
export const POLITIQUE_NOUVEAU = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'",
  `frame-src 'self' ${ESSAI_LOCAL}`, "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

/** Page du client, avec l'écran de chargement (page.js). */
export function pageNouveau(dossier = CONSTRUIT) {
  return readFileSync(join(dossier, 'index.html'), 'utf8')
    .replaceAll('="./assets/', `="${DOSSIER_NOUVEAU}assets/`)
    .replace('<!--defar-tete-->', '<link rel="stylesheet" href="/chargement.css">\n  <noscript><style>.chargement { display: none; }</style></noscript>')
    .replace('<!--defar-chargement-->', () => ecranDeChargement());
}

/** Fichier du client à `chemin` (« /nouveau/assets/… »), { octets, type, entetes }, ou null hors de la liste. */
export function fichierDuNouveau(chemin, dossier = CONSTRUIT) {
  if (!chemin.startsWith(`${PAGE_NOUVELLE}assets/`) || !nouveauConstruit(dossier)) return null;
  const nom = chemin.slice(PAGE_NOUVELLE.length);
  if (!JSON.parse(readFileSync(join(dossier, 'fichiers.json'), 'utf8')).includes(nom)) return null;
  return { octets: readFileSync(join(dossier, nom)), type: TYPES[extname(nom)] ?? 'application/octet-stream', entetes: { 'cache-control': 'public, max-age=31536000, immutable' } };
}

const plusRecent = (chemin) => {
  const s = statSync(chemin);
  return s.isDirectory() ? Math.max(0, ...readdirSync(chemin).map((f) => plusRecent(join(chemin, f)))) : s.mtimeMs;
};

/**
 * Construit le client s'il manque ou s'il est plus vieux que ses sources (npm run studio). Rend null quand il est prêt,
 * sinon la phrase à afficher : ses bibliothèques ne sont pas installées, ou sa construction échoue.
 */
export function preparerNouveau({ client = CLIENT, partages = PARTAGES, construire = construireNouveau } = {}) {
  const dossier = join(client, 'dist');
  const sources = ['src', 'index.html', 'vite.config.ts', 'package-lock.json'].map((f) => join(client, f)).filter(existsSync);
  const pret = nouveauConstruit(dossier);
  if (pret && Math.max(...[...sources, ...partages].map(plusRecent)) <= statSync(join(dossier, 'index.html')).mtimeMs) return null;
  const etat = pret ? 'périmé' : 'pas construit';
  if (!existsSync(join(client, 'node_modules'))) return `Studio ${etat} : lancez « npm --prefix clients/studio ci », puis relancez le studio.`;
  try { construire(client); return null; } catch (e) { return `Studio ${etat}, et sa construction échoue : ${String(e.stderr || e.message).trim().split('\n').at(-1)}`; }
}
function construireNouveau(client) {
  execFileSync(process.execPath, [join(client, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'error'], { cwd: client, stdio: ['ignore', 'ignore', 'pipe'] });
}
