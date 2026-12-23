// Thèmes d'une organisation (docs/conception-themes-organisation.md) : vecteurs communs, contrastes, démarrage,
// métadonnées publiques, relevé du validateur et opération typée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { choisirTheme, fautesDeContraste, lireThemes } from '../src/themes.js';
import { demarrer } from '../src/execution/demarrage.js';
import { formaterReleve } from '../src/capacites.js';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';

const chemin = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const json = (p) => JSON.parse(readFileSync(chemin(p), 'utf8'));
const vecteurs = json('tests/vecteurs/themes.json');
const { color } = json('docs/design/systeme-applications/tokens.json');
const LIVRE = chemin('deploiement/themes/themes.json');
const CATALOGUE = chemin('examples/catalogue');
const publique = (r) => r.api.traiter({ methode: 'GET', chemin: '/api/meta/public' }).corps;

for (const v of vecteurs.lectures) test(`lecture : ${v.nom}`, () => assert.deepEqual(lireThemes(v.texte).fautes, v.fautes));
for (const v of vecteurs.choix) {
  test(`choix : ${v.nom}`, () => assert.deepEqual(choisirTheme(v.fichier ? lireThemes(v.fichier) : null, v.demande ?? undefined), { theme: v.theme, remarque: v.remarque }));
}

test('le fichier livré tient les contrastes ; un texte trop clair est nommé avec son rapport', () => {
  const { themes, fautes } = lireThemes(readFileSync(LIVRE, 'utf8'));
  assert.deepEqual(fautes, []);
  for (const theme of Object.values(themes)) assert.deepEqual(fautesDeContraste(theme, color), []);
  assert.deepEqual(fautesDeContraste({}, color), [], 'le thème standard aussi');
  const pale = fautesDeContraste({ light: { ...themes.bceao.light, textMuted: '#667085' } }, color);
  assert.deepEqual(pale.filter((f) => f.includes('accentSoft')), ['clair : textMuted sur accentSoft (#667085 sur #F5EEE8) à 4,33:1, au moins 4,5:1 attendu']);
});

test('démarrage : sans DEFAR_THEMES rien n\'est servi ; avec lui, le thème par défaut et la remarque ; jamais un échec', async () => {
  const lancer = (environnement) => demarrer(chemin('examples/gestion-salles'), { catalogue: CATALOGUE, environnement });
  const sans = await lancer({});
  assert.equal('theme' in publique(sans), false);
  assert.match(sans.avertissements.join(), /« institutionnel » demandé par l'application n'est pas fourni par l'installation/);
  const avec = await lancer({ DEFAR_THEMES: LIVRE });
  assert.equal(publique(avec).theme.name, 'bceao');
  assert.equal(publique(avec).theme.light.accent, '#654331');
  assert.equal('label' in publique(avec).theme, false);
  assert.match(avec.avertissements.join(), /thème par défaut « bceao » appliqué/);
  const absent = await lancer({ DEFAR_THEMES: '/nulle/part.json' });
  assert.equal('theme' in publique(absent), false);
  assert.match(absent.avertissements.join(), /fichier illisible \(DEFAR_THEMES\)/);
});

test('le relevé du validateur dit que la marque du thème l\'emporte sur la couleur du projet', async () => {
  const { releve } = verifierProjet(await chargerProjet(chemin('examples/gestion-salles'), { catalogue: CATALOGUE }));
  assert.equal(releve.accentDuTheme, 'institutionnel');
  assert.match(formaterReleve(releve), /thème d'organisation « institutionnel »/);
});

test('modifierSystemeDeDesign nomme ou retire le thème, et la comparaison le dit', () => {
  const avant = ouvrirEspace(chemin('examples/gestion-salles'), { catalogue: CATALOGUE });
  const changer = (theme) => appliquerOperations(avant, [{ op: 'modifierSystemeDeDesign', changements: { theme } }]).espace;
  const resume = (apres) => comparer(avant, apres).map((c) => c.resume).join('\n');
  assert.match(resume(changer('bceao')), /thème d'organisation : « institutionnel » → « bceao »/);
  assert.match(resume(changer(null)), /thème d'organisation retiré/);
  assert.throws(() => changer(3), /nom d'un thème de l'organisation/);
});
