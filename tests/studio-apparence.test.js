// Page « Application » du studio, onglets « Apparence » et « Connexion et courriels » (maquette UX-AP) : la fiche dit
// le logo, la police, les thèmes et les courriels sans jamais porter d'octets ; la route ne sert que ce que le thème
// cite ; un fichier remplacé ou retiré quitte le projet dans la même saisie.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAPACITES_DU_NOYAU } from '../src/capacites.js';
import { operationDansElement } from '../src/assistant/outils.js';
import { ouvrirEspace } from '../src/espace.js';
import { couleursDeLApercu, lisibleTelleQuelle } from '../src/studio/apercu-apparence.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { environnementDUnProjet } from '../src/studio-web/processus.js';
import { lireThemes } from '../src/themes.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const ASSETS = join(racine, 'examples/epreuve-documents/assets');
const APPLICATION = { sorte: 'application' };
let dossier;
let studio;
const appeler = async (chemin, corps) => {
  const r = await fetch(`${studio.base}${chemin}`, { method: corps ? 'POST' : 'GET', headers: { 'x-defar-jeton': studio.jeton, ...(corps && !(corps instanceof FormData) ? { 'content-type': 'application/json' } : {}) }, body: corps && !(corps instanceof FormData) ? JSON.stringify(corps) : corps });
  return { status: r.status, type: r.headers.get('content-type'), octets: Buffer.from(await r.arrayBuffer()), json() { return JSON.parse(this.octets); } };
};
const fiche = async () => (await appeler('/api/modele/element?sorte=application')).json();
const saisir = async (...operations) => appeler('/api/saisies', { operation: operations[0], suite: operations.slice(1), element: APPLICATION, empreinteElement: (await fiche()).empreinteElement });
const deposer = async (sorte, fichier, nom) => {
  const corps = new FormData();
  corps.append('fichier', new Blob([readFileSync(join(ASSETS, fichier))]), nom);
  corps.append('sorte', sorte);
  return (await appeler('/api/ressources', corps)).json();
};
const orphelines = async () => (await appeler('/api/anomalies')).json().anomalies.filter((a) => a.code === 'ressource-orpheline');

before(async () => {
  dossier = mkdtempSync(join(tmpdir(), 'defar-test-apparence-'));
  cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  studio = await demarrerStudio(dossier, { catalogue: join(racine, 'examples/catalogue'), moteur: 'simule' });
});
after(async () => { await studio?.fermer?.(); rmSync(dossier, { recursive: true, force: true }); });

test('logo : déposé, lu, remplacé sous un autre nom, puis retiré sans laisser de fichier', async () => {
  assert.equal((await fiche()).apparence.logo, null);
  assert.equal((await appeler('/api/apparence/logo')).status, 404);
  const un = await deposer('logo', 'logo.png', 'premier.png');
  assert.equal((await saisir({ op: 'deposerLogo', depot: un.depot, nom: 'premier.png' })).status, 200);
  const { logo } = (await fiche()).apparence;
  assert.equal(logo.nom, 'premier.png');
  assert.ok(logo.largeur > 0 && logo.hauteur > 0 && logo.taille > 0 && !('octets' in logo));
  const servi = await appeler('/api/apparence/logo');
  assert.equal(servi.type, 'image/png');
  assert.deepEqual(servi.octets, readFileSync(join(ASSETS, 'logo.png')));
  const deux = await deposer('logo', 'logo.png', 'second.png');
  assert.equal((await saisir({ op: 'deposerLogo', depot: deux.depot, nom: 'second.png' }, { op: 'retirerRessource', chemin: logo.chemin })).status, 200);
  assert.deepEqual(await orphelines(), []);
  const { chemin } = (await fiche()).apparence.logo;
  assert.equal((await saisir({ op: 'modifierSystemeDeDesign', changements: { logo: null } }, { op: 'retirerRessource', chemin })).status, 200);
  assert.equal((await fiche()).apparence.logo, null);
  assert.deepEqual(await orphelines(), []);
});

test('police : sa famille est lue ; la route demande le jeton', async () => {
  const { depot } = await deposer('police', 'polices/texte.ttf', 'texte.ttf');
  assert.equal((await saisir({ op: 'deposerPolice', depot, nom: 'texte.ttf' })).status, 200);
  assert.equal((await fiche()).apparence.police.famille, 'DejaVu Serif');
  assert.equal((await appeler('/api/apparence/police')).type, 'font/ttf');
  assert.equal((await fetch(`${studio.base}/api/apparence/police`)).status, 401);
  assert.equal((await appeler('/api/apparence/autre')).status, 404);
});

test('courriels : réglés depuis la page, le défaut se lit « full »', async () => {
  assert.equal((await fiche()).courriels, 'full');
  assert.equal((await saisir({ op: 'reglerCourriels', contenu: 'notice' })).status, 200);
  assert.equal((await fiche()).courriels, 'notice');
});

test('la page ne retire que les fichiers du thème', () => {
  const espace = ouvrirEspace(join(racine, 'examples/epreuve-documents'));
  assert.ok(operationDansElement({ op: 'retirerRessource', chemin: 'assets/logo.png' }, APPLICATION, espace));
  assert.ok(!operationDansElement({ op: 'retirerRessource', chemin: 'modules/materiel/templates/bon.pdf' }, APPLICATION, espace));
});

test('thèmes du studio en ligne : ceux du dépôt, aucun imposé, et l\'essai d\'un projet les reçoit', () => {
  const lu = lireThemes(readFileSync(join(racine, 'deploiement/studio-web/themes.json'), 'utf8'));
  assert.deepEqual(lu.fautes, []);
  assert.equal(lu.defaut, null);
  assert.deepEqual(lu.themes, lireThemes(readFileSync(join(racine, 'deploiement/themes/themes.json'), 'utf8')).themes);
  assert.deepEqual(environnementDUnProjet({ DEFAR_THEMES: '/themes.json', AUTRE: 'x' }), { DEFAR_THEMES: '/themes.json' });
});

test('aperçu : une couleur trop claire est foncée, et la marque du thème l\'emporte', () => {
  assert.ok(lisibleTelleQuelle('#14532d'));
  assert.ok(!lisibleTelleQuelle('#FFD400'));
  assert.equal(couleursDeLApercu('clair', '#14532D', { light: { accent: '#654331' }, band: '#E8AD19' }).accent, '#654331');
});

test('chaque capacité est dite à l\'analyste', () => {
  const source = readFileSync(join(racine, 'clients/studio/src/vues/application/commun.ts'), 'utf8');
  for (const nom of [...Object.keys(CAPACITES_DU_NOYAU), 'business-lifecycle', 'planification', 'integrations']) assert.match(source, new RegExp(`^  '?${nom}'?: '`, 'm'), nom);
});
